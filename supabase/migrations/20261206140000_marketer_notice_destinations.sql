-- Destinations for marketer notices beyond orders, pickups and Plus (owner's notification-centre audit, 6 December 2026):
-- «عرض إعلانكِ جاهز يطلب مراجعة الميزانية وهوية الصفحة، لكنه يظهر تحت النظام بلا إجراء يفتح العرض».
--
-- ads_member_notice (20261204120000) stored a title and a body only. Now each ad notice also records where it leads:
--   target 'ads_campaign'  the campaign it is about (ads_campaign_id), and for an offer the offer and its version
--                          (ads_quote_id, ads_quote_version), so a later offer never moves an earlier notice;
--   target 'ads_pages'     a decision about one of her advertising pages;
--   target 'ads'           an ad notice whose campaign cannot be told apart (her «إعلاناتي» list).
-- The admin entry point records which campaign or page the action is about (one transaction-local setting), and
-- ads_member_notice reads it, so none of the existing ad transitions is rewritten. A notice may only point at a
-- campaign of its own member, and an offer of that campaign. The app still checks ownership, state and expiry when it
-- opens the campaign: her workspace lists her own campaigns only.
--
-- «قراءة الجميع» marks what she saw: the app sends the time of the newest notice on her screen, so one that arrives while
-- she taps stays unread. Without it (an older app) every unread notice is marked, as before.
--
-- Older ad notices are linked once (ads_link_notices): an offer notice written in the same transaction as exactly one
-- offer of her campaigns takes that offer; any other ad notice is marked for her list or her pages.
begin;
set local lock_timeout = '5s';

alter table naturecare_private.marketer_notices
  add column target text check (target in ('ads_campaign', 'ads_pages', 'ads')),
  add column ads_campaign_id uuid references naturecare_private.ads_campaigns(id) on delete set null,
  add column ads_quote_id uuid references naturecare_private.ads_quotes(id) on delete set null,
  add column ads_quote_version int check (ads_quote_version > 0);

create function naturecare_private.ads_page_notice_titles() returns text[]
language sql immutable set search_path = '' as $$
  select array['صفحتكِ بانتظار الموافقة', 'صفحتكِ جاهزة للإعلان', 'تعذّر تفعيل صفحتكِ', 'تم سحب تفويض الصفحة']
$$;
create function naturecare_private.ads_campaign_notice_titles() returns text[]
language sql immutable set search_path = '' as $$
  select array['تعديل مطلوب لإعلانكِ', 'تعذّر قبول الإعلان', 'عرض إعلانكِ جاهز', 'تم تشغيل إعلانكِ', 'تم إيقاف الإعلان مؤقتًا',
    'انتهى التشغيل', 'إيصال تسوية الإعلان جاهز', 'رد على استفسار الإعلان', 'حُجز تمويل إعلانكِ', 'إعلانكِ يحتاج موافقة جديدة']
$$;

-- A notice points only at a campaign of its member, and only at an offer of that campaign.
create function naturecare_private.marketer_notice_destination_check() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.ads_campaign_id is not null and not exists (
    select 1 from naturecare_private.ads_campaigns c join public.marketer_memberships m on m.auth_user_id = c.owner_id
    where c.id = new.ads_campaign_id and m.id = new.member_id
  ) then raise exception 'الحملة لا تخص صاحبة الإشعار'; end if;
  if new.ads_quote_id is not null and not exists (
    select 1 from naturecare_private.ads_quotes q where q.id = new.ads_quote_id and q.campaign_id = new.ads_campaign_id
  ) then raise exception 'العرض لا يخص حملة الإشعار'; end if;
  if new.target = 'ads_campaign' and new.ads_campaign_id is null then raise exception 'وجهة الحملة بلا حملة'; end if;
  return new;
end $$;
create trigger nc_marketer_notice_destination before insert or update of target, ads_campaign_id, ads_quote_id
  on naturecare_private.marketer_notices for each row execute function naturecare_private.marketer_notice_destination_check();

create or replace function naturecare_private.ads_member_notice(p_owner uuid, p_title text, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  subject text := coalesce(current_setting('naturecare.ads_notice_subject', true), '');
  campaign naturecare_private.ads_campaigns;
  quote naturecare_private.ads_quotes;
  destination text := 'ads';
begin
  if p_title = any(naturecare_private.ads_page_notice_titles()) then
    destination := 'ads_pages';
  else
    if subject like 'campaign:%' then
      select * into campaign from naturecare_private.ads_campaigns where id = substr(subject, 10)::uuid and owner_id = p_owner;
    end if;
    -- No campaign named by the action (a hold resumed when her page was verified): the one campaign of hers that this
    -- transaction changed, when there is exactly one.
    if campaign.id is null then
      select * into campaign from naturecare_private.ads_campaigns c where c.owner_id = p_owner and c.updated_at = now()
        and (select count(*) from naturecare_private.ads_campaigns x where x.owner_id = p_owner and x.updated_at = now()) = 1;
    end if;
    if campaign.id is not null then
      destination := 'ads_campaign';
      if campaign.status = 'quoted' and campaign.current_quote_id is not null then
        select * into quote from naturecare_private.ads_quotes where id = campaign.current_quote_id;
      end if;
    end if;
  end if;
  insert into naturecare_private.marketer_notices(member_id, kind, title, body, target, ads_campaign_id, ads_quote_id, ads_quote_version)
  select m.id, 'system', p_title, p_body, destination, campaign.id, quote.id, quote.version from public.marketer_memberships m
  where m.auth_user_id = p_owner and m.status = 'approved' limit 1;
end $$;

-- The admin entry point (latest body from 20261204140000), now naming what the action is about for its notices.
create or replace function public.ads_admin_action(
  p_action text, p_id uuid default null, p_payload jsonb default '{}', p_request_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare expected_id text; payload jsonb := coalesce(p_payload, '{}'::jsonb); list text[];
begin
  perform set_config('naturecare.ads_notice_subject', case when p_id is null then ''
    when left(coalesce(p_action, ''), 5) = 'page_' then 'page:' || p_id else 'campaign:' || p_id end, true);
  if p_action = 'update_settings' and jsonb_typeof(payload) = 'object' and naturecare_private.ads_can_configure() then
    if payload ? 'fee_rate' or payload ? 'tax_rate' then
      if coalesce(payload->>'fee_rate', '0') !~ '^(0([.][0-9]{1,4})?|1([.]0{1,4})?)$' then raise exception 'نسبة الرسوم بين 0 و1'; end if;
      if coalesce(payload->>'tax_rate', '0') !~ '^(0([.][0-9]{1,4})?|1([.]0{1,4})?)$' then raise exception 'نسبة الضريبة بين 0 و1'; end if;
    end if;
    if payload ? 'fx_rate' and payload->>'fx_rate' is not null then
      if payload->>'fx_rate' !~ '^[0-9]{1,12}([.][0-9]{1,6})?$' or (payload->>'fx_rate')::numeric <= 0 then
        raise exception 'سعر الصرف يجب أن يكون رقمًا موجبًا';
      end if;
    end if;
    if payload ? 'provider_currency' and coalesce(payload->>'provider_currency', '') !~ '^[A-Z]{3}$' then
      raise exception 'رمز عملة الإعلان من ثلاثة أحرف لاتينية';
    end if;
    if payload ? 'objectives' then
      if jsonb_typeof(payload->'objectives') <> 'array' then raise exception 'قائمة الأهداف غير صالحة'; end if;
      select coalesce(array_agg(distinct v order by v), '{}') into list from jsonb_array_elements_text(payload->'objectives') v;
      if cardinality(list) = 0 or exists (select 1 from unnest(list) o where o not in
          ('messages','traffic','reach','engagement','leads','sales')) then
        raise exception 'قائمة الأهداف تحتوي قيمة غير معروفة';
      end if;
      select array_agg(o order by array_position(array['messages','traffic','reach','engagement','leads','sales'], o)) into list
        from unnest(list) o;
    end if;
    update naturecare_private.ads_settings set
      fee_rate = coalesce((payload->>'fee_rate')::numeric, fee_rate),
      tax_rate = coalesce((payload->>'tax_rate')::numeric, tax_rate),
      fx_rate = case when payload ? 'fx_rate' then (payload->>'fx_rate')::numeric else fx_rate end,
      provider_currency = coalesce(payload->>'provider_currency', provider_currency),
      min_daily_budget = naturecare_private.ads_money(payload->>'min_daily_budget', min_daily_budget),
      quote_minutes = coalesce(nullif(payload->>'quote_minutes','')::int, quote_minutes),
      objectives = coalesce(list, objectives),
      simulation = coalesce((payload->>'simulation')::boolean, simulation)
      where id;
  end if;
  if p_action = 'quote' then
    if exists (select 1 from naturecare_private.ads_campaigns where id = p_id and hold_pending) then
      raise exception 'الطلب يحمل موافقة صاحبته وينتظر اكتمال التفويض';
    end if;
    if payload ? 'expected_meta_ad_account_id' then
      expected_id := coalesce(payload->>'expected_meta_ad_account_id', 'none');
    end if;
    perform set_config('naturecare.ads_quote_expected_account', coalesce(expected_id, ''), true);
  end if;
  return naturecare_private.ads_admin_action_before_accounts(p_action, p_id, p_payload, p_request_id);
end $$;

drop function public.marketer_read_notice(uuid);
create function public.marketer_read_notice(p_notice uuid default null, p_until timestamptz default null) returns void
language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  update naturecare_private.marketer_notices set read_at = now()
    where member_id = member and read_at is null and (p_notice is null or id = p_notice)
      and (p_notice is not null or p_until is null or created_at <= p_until);
end $$;
revoke all on function public.marketer_read_notice(uuid, timestamptz) from public, anon;
grant execute on function public.marketer_read_notice(uuid, timestamptz) to authenticated;

-- Older ad notices, once: link what the record proves, mark the rest for her list or her pages.
create function naturecare_private.ads_link_notices() returns int
language plpgsql security definer set search_path = '' as $$
declare linked int; marked int;
begin
  update naturecare_private.marketer_notices n
    set target = 'ads_campaign', ads_campaign_id = q.campaign_id, ads_quote_id = q.id, ads_quote_version = q.version
  from public.marketer_memberships m, naturecare_private.ads_quotes q, naturecare_private.ads_campaigns c
  where n.target is null and n.kind = 'system' and n.title = 'عرض إعلانكِ جاهز' and m.id = n.member_id
    and c.id = q.campaign_id and c.owner_id = m.auth_user_id and q.created_at = n.created_at
    and (select count(*) from naturecare_private.ads_quotes q2 join naturecare_private.ads_campaigns c2 on c2.id = q2.campaign_id
      where c2.owner_id = m.auth_user_id and q2.created_at = n.created_at) = 1;
  get diagnostics linked = row_count;
  update naturecare_private.marketer_notices
    set target = case when title = any(naturecare_private.ads_page_notice_titles()) then 'ads_pages' else 'ads' end
  where target is null and kind = 'system'
    and (title = any(naturecare_private.ads_page_notice_titles()) or title = any(naturecare_private.ads_campaign_notice_titles()));
  get diagnostics marked = row_count;
  return linked + marked;
end $$;
select naturecare_private.ads_link_notices();

revoke all on function naturecare_private.ads_page_notice_titles(), naturecare_private.ads_campaign_notice_titles(),
  naturecare_private.marketer_notice_destination_check(), naturecare_private.ads_member_notice(uuid,text,text),
  naturecare_private.ads_link_notices() from public, anon, authenticated, service_role;
revoke all on function public.ads_admin_action(text,uuid,jsonb,uuid) from public, anon, authenticated, service_role;
grant execute on function public.ads_admin_action(text,uuid,jsonb,uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
