begin;

create table naturecare_private.ads_ad_accounts (
  account_id text primary key check (account_id ~ '^[0-9]{5,30}$'),
  name text check (length(name) between 1 and 160),
  currency text check (currency ~ '^[A-Z]{3}$'),
  timezone_name text check (length(timezone_name) between 1 and 100),
  status text not null default 'pending' check (status in ('pending','verified','failed')),
  verified_at timestamptz,
  error text check (length(error) between 1 and 300),
  created_at timestamptz not null default now(),
  check (status <> 'verified' or (name is not null and currency is not null
    and timezone_name is not null and verified_at is not null and error is null))
);

alter table naturecare_private.ads_settings add column primary_ad_account_id text
  references naturecare_private.ads_ad_accounts(account_id);
alter table naturecare_private.ads_quotes add column meta_ad_account_id text
  references naturecare_private.ads_ad_accounts(account_id);

create table naturecare_private.ads_ad_account_history (
  id bigint generated always as identity primary key,
  previous_account_id text references naturecare_private.ads_ad_accounts(account_id),
  account_id text not null references naturecare_private.ads_ad_accounts(account_id),
  actor_id uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  check (previous_account_id is distinct from account_id)
);

create table naturecare_private.ads_launch_verifications (
  quote_id uuid primary key references naturecare_private.ads_quotes(id),
  meta_campaign_id text not null check (meta_campaign_id ~ '^[0-9]{5,30}$'),
  verified_at timestamptz not null default now()
);

alter table naturecare_private.ads_ad_accounts enable row level security;
alter table naturecare_private.ads_ad_account_history enable row level security;
alter table naturecare_private.ads_launch_verifications enable row level security;
revoke all on naturecare_private.ads_ad_accounts, naturecare_private.ads_ad_account_history,
  naturecare_private.ads_launch_verifications from public, anon, authenticated, service_role;

create function public.ads_admin_accounts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare primary_id text;
begin
  if public.current_business_auth_id() is null or not coalesce(naturecare_private.ads_can_configure(), false) then
    raise exception 'إعدادات الحسابات الإعلانية لمالك النظام فقط';
  end if;
  select primary_ad_account_id into primary_id from naturecare_private.ads_settings where id;
  return jsonb_build_object(
    'primary_account_id', primary_id,
    'accounts', coalesce((select jsonb_agg(to_jsonb(a) - 'created_at'
      order by (a.account_id is not distinct from primary_id) desc, a.created_at, a.account_id)
      from naturecare_private.ads_ad_accounts a), '[]'::jsonb),
    'history', coalesce((select jsonb_agg((to_jsonb(h) - 'id') || jsonb_build_object(
      'actor_name', naturecare_private.person_name(h.actor_id)) order by h.id desc)
      from (select * from naturecare_private.ads_ad_account_history order by id desc limit 20) h), '[]'::jsonb));
end $$;

create function public.ads_admin_account_action(
  p_action text, p_account_id text, p_expected_primary_id text default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id();
  selected_id text := regexp_replace(btrim(p_account_id), '^act_', '');
  previous_id text;
begin
  if me is null or not coalesce(naturecare_private.ads_can_configure(), false) then
    raise exception 'إعدادات الحسابات الإعلانية لمالك النظام فقط';
  end if;
  if selected_id is null or selected_id !~ '^[0-9]{5,30}$' then
    raise exception 'أدخلي معرّف حساب إعلاني صالحاً في Meta';
  end if;

  if p_action = 'add' then
    insert into naturecare_private.ads_ad_accounts(account_id) values (selected_id) on conflict do nothing;
  elsif p_action = 'set_primary' then
    select s.primary_ad_account_id into strict previous_id from naturecare_private.ads_settings s where s.id for update;
    if previous_id = selected_id then return public.ads_admin_accounts(); end if;
    if previous_id is distinct from regexp_replace(btrim(p_expected_primary_id), '^act_', '') then
      raise exception 'تغيّر الحساب الرئيسي. حدّثي القائمة ثم حاولي مرة أخرى';
    end if;
    -- The account row remains locked until the selected primary and audit event commit together.
    perform 1 from naturecare_private.ads_ad_accounts a where a.account_id = selected_id
      and a.status = 'verified' and a.verified_at >= now() - interval '15 minutes' for share;
    if not found then raise exception 'تحققي من صلاحية الحساب مجدداً قبل تعيينه رئيسياً'; end if;
    update naturecare_private.ads_settings set primary_ad_account_id = selected_id where id;
    insert into naturecare_private.ads_ad_account_history(previous_account_id, account_id, actor_id)
      values (previous_id, selected_id, me);
  else
    raise exception 'إجراء حساب إعلاني غير معروف';
  end if;
  return public.ads_admin_accounts();
end $$;

create function public.ads_store_account_verification(
  p_account_id text, p_name text, p_currency text, p_timezone_name text, p_error text default null
) returns boolean language plpgsql security definer set search_path = '' as $$
declare selected_id text := regexp_replace(btrim(p_account_id), '^act_', '');
  account_name text := nullif(btrim(p_name), '');
  account_currency text := upper(btrim(p_currency));
  account_timezone text := nullif(btrim(p_timezone_name), '');
  failure text := left(nullif(btrim(p_error), ''), 300);
begin
  if selected_id is null or selected_id !~ '^[0-9]{5,30}$' then return false; end if;
  if failure is not null then
    update naturecare_private.ads_ad_accounts a set status = 'failed', error = failure
      where a.account_id = selected_id;
  else
    if account_name is null or length(account_name) > 160 or account_currency is null
      or account_currency !~ '^[A-Z]{3}$' or account_timezone is null or length(account_timezone) > 100 then
      raise exception 'بيانات تحقق الحساب الإعلاني غير صالحة';
    end if;
    update naturecare_private.ads_ad_accounts a set name = account_name, currency = account_currency,
      timezone_name = account_timezone, status = 'verified', verified_at = now(), error = null
      where a.account_id = selected_id;
  end if;
  return found;
end $$;

create function public.ads_primary_account() returns text
language sql stable security definer set search_path = '' as $$
  select primary_ad_account_id from naturecare_private.ads_settings where id
$$;

create or replace function naturecare_private.ads_settings_json() returns jsonb
language sql stable security definer set search_path = '' as $$
  select (to_jsonb(s) - 'id' - 'enabled' - 'primary_ad_account_id')
    || jsonb_build_object('currency', naturecare_private.currency_label())
    || case when naturecare_private.ads_can_operate() or naturecare_private.ads_can_configure() then
      jsonb_build_object('meta_ad_account', (select jsonb_build_object('account_id', a.account_id,
        'name', a.name, 'currency', a.currency, 'timezone_name', a.timezone_name, 'status', a.status)
        from naturecare_private.ads_ad_accounts a where a.account_id = s.primary_ad_account_id))
      else '{}'::jsonb end
  from naturecare_private.ads_settings s where s.id
$$;

-- Preserve existing role, wallet, idempotency and campaign transition logic.
-- The quote trigger validates the caller's observed primary under the existing
-- account settings lock, only when a fresh quote is actually being issued.
alter function public.ads_admin_action(text,uuid,jsonb,uuid) set schema naturecare_private;
alter function naturecare_private.ads_admin_action(text,uuid,jsonb,uuid) rename to ads_admin_action_before_accounts;
revoke all on function naturecare_private.ads_admin_action_before_accounts(text,uuid,jsonb,uuid)
  from public, anon, authenticated, service_role;

create function public.ads_admin_action(
  p_action text, p_id uuid default null, p_payload jsonb default '{}', p_request_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare expected_id text;
begin
  if p_action = 'quote' then
    if p_payload ? 'expected_meta_ad_account_id' then
      expected_id := coalesce(p_payload->>'expected_meta_ad_account_id', 'none');
    end if;
    perform set_config('naturecare.ads_quote_expected_account', coalesce(expected_id, ''), true);
  end if;
  return naturecare_private.ads_admin_action_before_accounts(p_action, p_id, p_payload, p_request_id);
end $$;

create function naturecare_private.ads_pin_quote_account() returns trigger
language plpgsql security definer set search_path = '' as $$
declare selected_id text; selected_currency text; selected_status text;
  expected_id text := nullif(current_setting('naturecare.ads_quote_expected_account', true), '');
begin
  select s.primary_ad_account_id into selected_id from naturecare_private.ads_settings s where s.id for share;
  if expected_id is not null and nullif(expected_id, 'none') is distinct from selected_id then
    raise exception 'تغيّر الحساب الإعلاني الرئيسي. أعيدي فتح عرض السعر';
  end if;
  new.meta_ad_account_id := selected_id;
  if selected_id is null then return new; end if;
  select a.currency, a.status into selected_currency, selected_status
    from naturecare_private.ads_ad_accounts a where a.account_id = selected_id for share;
  if selected_status is distinct from 'verified' then
    raise exception 'الحساب الإعلاني الرئيسي بحاجة إلى إعادة التحقق';
  end if;
  if new.currency is distinct from selected_currency then
    raise exception 'عملة العرض يجب أن تطابق عملة الحساب الإعلاني الرئيسي';
  end if;
  return new;
end $$;

create trigger ads_quote_pin_account before insert on naturecare_private.ads_quotes
  for each row execute function naturecare_private.ads_pin_quote_account();

create function public.ads_account_campaign_target(p_campaign uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare target jsonb;
begin
  if public.current_business_auth_id() is null or not coalesce(naturecare_private.ads_can_operate(), false) then
    raise exception 'يتطلب صلاحية تشغيل الإعلانات';
  end if;
  select jsonb_build_object('quote_id', q.id, 'account_id', q.meta_ad_account_id,
    'platform', p.platform, 'identity_id', q.meta_identity_id, 'meta_campaign_id', c.meta_campaign_id)
    into target
    from naturecare_private.ads_campaigns c
    join naturecare_private.ads_quotes q on q.id = c.accepted_quote_id
    join naturecare_private.ads_pages p on p.id = c.page_id
    where c.id = p_campaign and c.submitted_at is not null;
  if target is null then raise exception 'لا يوجد عرض مقبول لهذه الحملة'; end if;
  return target;
end $$;

create function public.ads_store_launch_verification(p_quote uuid, p_meta_campaign_id text) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  if p_meta_campaign_id is null or p_meta_campaign_id !~ '^[0-9]{5,30}$' then return false; end if;
  perform 1 from naturecare_private.ads_quotes q
    join naturecare_private.ads_campaigns c on c.accepted_quote_id = q.id
    join naturecare_private.ads_pages p on p.id = c.page_id
    where q.id = p_quote and q.meta_ad_account_id is not null
      and c.status in ('funded','meta_review','paused','active')
      and p.status = 'verified' and p.meta_page_id = q.meta_identity_id
      and (c.meta_campaign_id is null or c.meta_campaign_id = p_meta_campaign_id)
    for update of c;
  if not found then return false; end if;
  insert into naturecare_private.ads_launch_verifications(quote_id, meta_campaign_id)
    values (p_quote, p_meta_campaign_id)
    on conflict (quote_id) do update set meta_campaign_id = excluded.meta_campaign_id, verified_at = excluded.verified_at;
  return true;
end $$;

create function naturecare_private.ads_check_launch_account() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = old.status or new.status not in ('meta_review','active') then return new; end if;
  if not exists (select 1 from naturecare_private.ads_quotes q
    where q.id = new.accepted_quote_id and q.meta_ad_account_id is not null) then return new; end if;

  delete from naturecare_private.ads_launch_verifications v where v.quote_id = new.accepted_quote_id
    and v.meta_campaign_id = new.meta_campaign_id and v.verified_at >= now() - interval '5 minutes';
  if not found then raise exception 'تحققي من الحملة وهوية الصفحة على حساب الإعلان المثبّت أولاً'; end if;
  return new;
end $$;

create trigger ads_campaign_require_account_check before update of status on naturecare_private.ads_campaigns
  for each row execute function naturecare_private.ads_check_launch_account();

revoke all on function public.ads_admin_accounts(), public.ads_admin_account_action(text,text,text),
  public.ads_admin_action(text,uuid,jsonb,uuid), public.ads_account_campaign_target(uuid),
  public.ads_store_account_verification(text,text,text,text,text), public.ads_primary_account(),
  public.ads_store_launch_verification(uuid,text), naturecare_private.ads_pin_quote_account(),
  naturecare_private.ads_check_launch_account() from public, anon, authenticated, service_role;
grant execute on function public.ads_admin_accounts(), public.ads_admin_account_action(text,text,text),
  public.ads_admin_action(text,uuid,jsonb,uuid), public.ads_account_campaign_target(uuid) to authenticated;
grant execute on function public.ads_store_account_verification(text,text,text,text,text),
  public.ads_primary_account(), public.ads_store_launch_verification(uuid,text) to service_role;

notify pgrst, 'reload schema';
commit;
