-- Plus ad funding. Meta permissions and delivery are verified by an operator; this migration never calls Meta.
alter table naturecare_private.ledger_entries drop constraint ledger_entries_kind_check;
alter table naturecare_private.ledger_entries add constraint ledger_entries_kind_check check (kind in (
  'order_profit','order_return','admin_deduction','admin_reward','team_reward_out','team_reward_in','withdrawal','withdrawal_release',
  'personal_order_hold','personal_order_release','personal_order_refund','challenge_hold','challenge_release','challenge_share',
  'invest_transfer_out','invest_transfer_in','ad_campaign_hold','ad_campaign_release','ad_campaign_capture'));

create table naturecare_private.ads_settings (
  id boolean primary key default true check (id),
  enabled boolean not null default false,
  min_budget numeric(12,2) not null default 1 check (min_budget > 0),
  max_budget numeric(12,2) not null default 10000000 check (max_budget >= min_budget),
  max_duration_days int not null default 30 check (max_duration_days between 1 and 90)
);
insert into naturecare_private.ads_settings default values;

create table naturecare_private.ads_pages (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  platform text not null check (platform in ('facebook','instagram')),
  url text not null,
  label text not null,
  meta_page_id text,
  status text not null default 'pending' check (status in ('pending','awaiting_meta','verification','verified','rejected','revoked')),
  note text,
  approval_url text,
  verified_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, owner_id)
);
create unique index ads_verified_identity on naturecare_private.ads_pages(platform, meta_page_id) where status = 'verified';
create index ads_pages_owner on naturecare_private.ads_pages(owner_id, updated_at desc);
create unique index ads_pages_open_url on naturecare_private.ads_pages(owner_id, platform, lower(rtrim(url,'/')))
  where status in ('pending','awaiting_meta','verification','verified');

create table naturecare_private.ads_campaigns (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id),
  page_id uuid not null,
  title text not null,
  creative_url text not null default '',
  creative_type text not null default 'post' check (creative_type in ('post','image','video')),
  body text not null default '',
  headline text not null default '',
  objective text not null default 'messages' check (objective in ('messages','traffic')),
  destination text not null default '',
  region text not null default '',
  budget numeric(12,2) not null default 0,
  duration_days int not null default 1,
  mode text not null default 'quick' check (mode in ('quick','advanced')),
  placements text[] not null default '{}',
  start_at timestamptz,
  audience text not null default '',
  status text not null default 'draft' check (status in
    ('draft','submitted','changes_needed','quoted','funded','meta_review','active','pause_requested','paused',
     'stopped','settled','cancelled','rejected')),
  note text,
  current_quote_id uuid,
  accepted_quote_id uuid,
  meta_campaign_id text unique,
  meta_identity_id text,
  archived_at timestamptz,
  submitted_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (page_id, owner_id) references naturecare_private.ads_pages(id, owner_id)
);
create index ads_campaigns_owner on naturecare_private.ads_campaigns(owner_id, updated_at desc);
create index ads_campaigns_page on naturecare_private.ads_campaigns(page_id, status);

create table naturecare_private.ads_quotes (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references naturecare_private.ads_campaigns(id),
  version int not null,
  meta_identity_id text not null,
  wallet_currency text not null,
  media_budget numeric(12,2) not null check (media_budget > 0),
  fee numeric(12,2) not null check (fee >= 0),
  tax numeric(12,2) not null check (tax >= 0),
  total numeric(12,2) generated always as (media_budget + fee + tax) stored,
  currency text not null,
  fx_rate numeric(18,6) not null check (fx_rate > 0),
  expires_at timestamptz not null,
  note text,
  actor_id uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  unique (campaign_id, version),
  unique (id, campaign_id)
);
alter table naturecare_private.ads_campaigns
  add foreign key (current_quote_id, id) references naturecare_private.ads_quotes(id, campaign_id),
  add foreign key (accepted_quote_id, id) references naturecare_private.ads_quotes(id, campaign_id);

create table naturecare_private.ads_campaign_events (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references naturecare_private.ads_campaigns(id),
  kind text not null,
  note text,
  actor_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index ads_events_campaign on naturecare_private.ads_campaign_events(campaign_id, id desc);

create table naturecare_private.ads_reports (
  id bigint generated always as identity primary key,
  campaign_id uuid not null references naturecare_private.ads_campaigns(id),
  spent numeric(12,2) not null check (spent >= 0),
  impressions integer check (impressions >= 0),
  clicks integer check (clicks >= 0),
  messages integer check (messages >= 0),
  provider_spent numeric(16,6) check (provider_spent >= 0),
  provider_currency text check ((provider_spent is null) = (provider_currency is null)),
  note text not null,
  evidence_url text,
  actor_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index ads_reports_campaign on naturecare_private.ads_reports(campaign_id, id desc);

create table naturecare_private.ads_receipts (
  campaign_id uuid primary key references naturecare_private.ads_campaigns(id),
  quote_id uuid not null,
  reserved numeric(12,2) not null check (reserved > 0),
  spent numeric(12,2) not null check (spent >= 0),
  fee numeric(12,2) not null check (fee >= 0),
  tax numeric(12,2) not null check (tax >= 0),
  total numeric(12,2) generated always as (spent + fee + tax) stored,
  released numeric(12,2) generated always as (reserved - spent - fee - tax) stored,
  actual_media_spent numeric(12,2),
  company_covered_amount numeric(12,2) generated always as (coalesce(actual_media_spent - spent, 0)) stored,
  provider_spent numeric(16,6) check (provider_spent >= 0),
  provider_currency text check ((provider_spent is null) = (provider_currency is null)),
  note text not null,
  evidence_url text,
  actor_id uuid not null references auth.users(id),
  settled_at timestamptz not null default now(),
  foreign key (quote_id, campaign_id) references naturecare_private.ads_quotes(id, campaign_id),
  check (spent + fee + tax <= reserved),
  check (actual_media_spent is null or (actual_media_spent > spent and evidence_url is not null))
);

create table naturecare_private.ads_action_requests (
  actor_id uuid not null references auth.users(id),
  request_id uuid not null,
  fingerprint jsonb not null,
  created_at timestamptz not null default now(),
  primary key (actor_id, request_id)
);

create table naturecare_private.ads_page_events (
  id bigint generated always as identity primary key,
  page_id uuid not null references naturecare_private.ads_pages(id),
  kind text not null,
  note text,
  actor_id uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
create index ads_page_events_page on naturecare_private.ads_page_events(page_id, id desc);

alter table naturecare_private.ads_settings enable row level security;
alter table naturecare_private.ads_pages enable row level security;
alter table naturecare_private.ads_campaigns enable row level security;
alter table naturecare_private.ads_quotes enable row level security;
alter table naturecare_private.ads_campaign_events enable row level security;
alter table naturecare_private.ads_reports enable row level security;
alter table naturecare_private.ads_receipts enable row level security;
alter table naturecare_private.ads_action_requests enable row level security;
alter table naturecare_private.ads_page_events enable row level security;
revoke all on naturecare_private.ads_settings, naturecare_private.ads_pages, naturecare_private.ads_campaigns,
  naturecare_private.ads_quotes, naturecare_private.ads_campaign_events, naturecare_private.ads_reports,
  naturecare_private.ads_receipts, naturecare_private.ads_action_requests, naturecare_private.ads_page_events
  from public, anon, authenticated;

-- RPC-only access. Reuse association and subscription/availability checks used by the investment wallet.
create function naturecare_private.ads_member_role(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when public.subscription_is_current() and public.owner_runtime_available()
    then naturecare_private.invest_role(p_user) end
$$;

create function naturecare_private.ads_can_operate() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.has_perm('ads_operations')
$$;

create function naturecare_private.ads_can_finance() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.has_perm('ads_finance')
$$;

create function naturecare_private.ads_can_configure() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_subscription_owner() and public.subscription_is_current() and public.owner_runtime_available()
$$;

create function naturecare_private.ads_is_enabled() returns boolean
language sql stable security definer set search_path = '' as $$
  select enabled from naturecare_private.ads_settings where id
$$;

create function naturecare_private.ads_money(p_value text, p_default numeric default null) returns numeric
language plpgsql immutable set search_path = '' as $$
declare v numeric;
begin
  if p_value is null or p_value = '' then
    v := p_default;
  elsif length(p_value) <= 16 and p_value ~ '^[0-9]+([.][0-9]{1,2})?$' then
    v := p_value::numeric;
  end if;
  if v is null or v < 0 or v > 9999999999.99 then raise exception 'أدخلي مبلغًا صحيحًا'; end if;
  return v;
end $$;

create function naturecare_private.ads_https(p_url text) returns boolean
language sql immutable set search_path = '' as $$
  select coalesce(length(p_url) <= 1500 and
    p_url ~ '^https://[A-Za-z0-9-]+([.][A-Za-z0-9-]+)+([/?#][^[:space:][:cntrl:]]*)?$'
    and strpos(p_url, chr(92)) = 0, false)
$$;

create function naturecare_private.ads_platform_url(p_url text, p_platform text) returns boolean
language sql immutable set search_path = '' as $$
  select naturecare_private.ads_https(p_url) and coalesce(case p_platform
    when 'facebook' then p_url ~ '^https://((www|m|web|business)[.])?facebook[.]com/[^/?#]'
    when 'instagram' then p_url ~ '^https://(www[.])?instagram[.]com/[^/?#]'
    else false end, false)
$$;

create function naturecare_private.ads_storage_creative(p_owner uuid, p_url text, p_type text) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare object_name text; object_exists boolean;
begin
  if p_type not in ('image','video') or length(coalesce(p_url,'')) > 240
    or p_url !~ ('^ads-creatives/' || p_owner::text || '/[A-Za-z0-9_-]+[.][A-Za-z0-9]+$')
    or to_regclass('storage.objects') is null then return false; end if;
  object_name := substr(p_url, length('ads-creatives/') + 1);
  execute $q$select exists(select 1 from storage.objects where bucket_id = 'ads-creatives' and name = $1
    and metadata->>'mimetype' = any(case when $2 = 'image' then array['image/jpeg','image/png','image/webp']
      else array['video/mp4','video/quicktime'] end))$q$ into object_exists using object_name, p_type;
  return object_exists;
end $$;

create function naturecare_private.ads_request_once(
  p_actor uuid, p_request uuid, p_action text, p_id uuid, p_payload jsonb
) returns boolean
language plpgsql security definer set search_path = '' as $$
declare f jsonb; previous jsonb;
begin
  if p_request is null then return true; end if;
  f := jsonb_build_array(p_action, p_id, p_payload);
  insert into naturecare_private.ads_action_requests(actor_id, request_id, fingerprint)
    values (p_actor, p_request, f) on conflict do nothing;
  if found then return true; end if;
  select fingerprint into previous from naturecare_private.ads_action_requests
    where actor_id = p_actor and request_id = p_request;
  if previous is distinct from f then raise exception 'معرّف العملية مستخدم بطلب مختلف'; end if;
  return false;
end $$;

create function naturecare_private.ads_requires_provider_spent(p_quote naturecare_private.ads_quotes)
returns boolean language sql immutable set search_path = '' as $$
  select p_quote.fx_rate <> 1 or p_quote.currency is distinct from
    case regexp_replace(p_quote.wallet_currency, '[.[:space:]]', '', 'g')
      when 'لس' then 'SYP' when 'لسج' then 'SYP' when 'ليرةسورية' then 'SYP'
      when 'دأ' then 'JOD' else upper(btrim(p_quote.wallet_currency)) end
$$;

create function naturecare_private.ads_report_spend(p_payload jsonb, p_quote naturecare_private.ads_quotes)
returns table (spent numeric, provider_spent numeric)
language plpgsql immutable set search_path = '' as $$
declare v_source text := nullif(p_payload->>'provider_spent',''); v_wallet text := nullif(p_payload->>'spent','');
begin
  if v_source is null then
    if naturecare_private.ads_requires_provider_spent(p_quote) then
      raise exception 'أدخلي مصروف Meta المثبت بعملة الإعلان';
    end if;
    spent := naturecare_private.ads_money(v_wallet);
  else
    if length(v_source) > 17 or v_source !~ '^[0-9]{1,10}([.][0-9]{1,6})?$' then
      raise exception 'أدخلي مصروف Meta بعملة الإعلان بشكل صحيح';
    end if;
    provider_spent := v_source::numeric;
    spent := round(provider_spent * p_quote.fx_rate, 2);
    if spent > 9999999999.99 then raise exception 'المصروف المحوّل أكبر من الحد المسموح'; end if;
    if v_wallet is not null and spent is distinct from naturecare_private.ads_money(v_wallet) then
      raise exception 'المصروف بالرصيد لا يطابق سعر الصرف المعتمد';
    end if;
  end if;
  return next;
end $$;

create function naturecare_private.ads_campaign_json(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select (to_jsonb(c) - 'current_quote_id' - 'accepted_quote_id') || jsonb_build_object(
    'owner_name', naturecare_private.person_name(c.owner_id),
    'page_label', p.label, 'platform', p.platform,
    'quote', (select (to_jsonb(q) - 'actor_id') || jsonb_build_object('requires_provider_spent',
      naturecare_private.ads_requires_provider_spent(q)) from naturecare_private.ads_quotes q
      where q.id = coalesce(c.accepted_quote_id, c.current_quote_id)),
    'report', (select to_jsonb(r) - 'actor_id' from naturecare_private.ads_reports r
      where r.campaign_id = c.id order by r.id desc limit 1),
    'receipt', (select to_jsonb(r) - 'actor_id' from naturecare_private.ads_receipts r where r.campaign_id = c.id),
    'events', coalesce((select jsonb_agg(to_jsonb(e) - 'actor_id' - 'campaign_id' order by e.id desc)
       from (select * from naturecare_private.ads_campaign_events where campaign_id = c.id order by id desc limit 100) e), '[]'::jsonb))
  from naturecare_private.ads_campaigns c join naturecare_private.ads_pages p on p.id = c.page_id
  where c.id = p_id
$$;

create function naturecare_private.ads_settings_json() returns jsonb
language sql stable security definer set search_path = '' as $$
  select (to_jsonb(s) - 'id' - 'enabled') || jsonb_build_object('currency', naturecare_private.currency_label())
  from naturecare_private.ads_settings s where s.id
$$;

create function public.ads_member_workspace() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id(); enabled boolean := naturecare_private.ads_is_enabled();
begin
  if naturecare_private.ads_member_role(me) is null then
    return jsonb_build_object('enabled', false, 'pages', '[]'::jsonb, 'campaigns', '[]'::jsonb);
  end if;
  return jsonb_build_object(
    'enabled', enabled,
    'settings', naturecare_private.ads_settings_json(),
    'wallet', jsonb_build_object('available', naturecare_private.ledger_balance(me), 'reserved',
      coalesce((select sum(q.total) from naturecare_private.ads_campaigns c
        join naturecare_private.ads_quotes q on q.id = c.accepted_quote_id
        where c.owner_id = me and not exists
        (select 1 from naturecare_private.ads_receipts r where r.campaign_id = c.id)), 0)),
    'pages', coalesce((select jsonb_agg(to_jsonb(p) order by p.updated_at desc, p.id)
      from naturecare_private.ads_pages p where p.owner_id = me), '[]'::jsonb),
    'campaigns', coalesce((select jsonb_agg(naturecare_private.ads_campaign_json(c.id)
      order by c.updated_at desc, c.id) from naturecare_private.ads_campaigns c where c.owner_id = me), '[]'::jsonb));
end $$;

create function public.ads_admin_workspace() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare operation boolean := naturecare_private.ads_can_operate();
  finance boolean := naturecare_private.ads_can_finance(); config boolean := naturecare_private.ads_can_configure();
begin
  if not (operation or finance or config) then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('enabled', naturecare_private.ads_is_enabled(), 'can_operate', operation,
    'can_finance', finance, 'can_settings', config, 'can_reconcile_overrun', finance and config,
    'settings', naturecare_private.ads_settings_json(),
    'pages', coalesce((select jsonb_agg(case when operation then to_jsonb(p) || jsonb_build_object('owner_name',
      naturecare_private.person_name(p.owner_id)) else jsonb_build_object('id', p.id, 'label', p.label,
        'platform', p.platform, 'status', p.status) end order by p.updated_at desc, p.id)
      from naturecare_private.ads_pages p where operation or (finance and exists (
        select 1 from naturecare_private.ads_campaigns c where c.page_id = p.id and c.accepted_quote_id is not null
      ))), '[]'::jsonb),
    'campaigns', coalesce((select jsonb_agg(case when operation then naturecare_private.ads_campaign_json(c.id)
      else (naturecare_private.ads_campaign_json(c.id) - array['creative_url','body','headline','destination','region',
        'audience','product_id','tracking_code','events','note']) #- '{quote,note}' end
      order by c.updated_at desc, c.id) from naturecare_private.ads_campaigns c
      where c.submitted_at is not null and (operation or (finance and c.accepted_quote_id is not null))), '[]'::jsonb));
end $$;

create function naturecare_private.ads_validate_creative(p_campaign naturecare_private.ads_campaigns, p_page naturecare_private.ads_pages)
returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_campaign.creative_type = 'post' then
    if not naturecare_private.ads_platform_url(p_campaign.creative_url, p_page.platform) then
      raise exception 'أضيفي رابط منشور صحيح على المنصّة المختارة';
    end if;
  elsif not naturecare_private.ads_storage_creative(p_campaign.owner_id, p_campaign.creative_url, p_campaign.creative_type) then
    raise exception 'اختاري ملف إعلان صالحًا من ملفاتك';
  end if;
end $$;

create function naturecare_private.ads_settlement(
  p_campaign naturecare_private.ads_campaigns, p_actor uuid, p_spent numeric, p_fee numeric, p_tax numeric,
  p_note text, p_evidence text default null, p_provider_spent numeric default null,
  p_actual_media_spent numeric default null
) returns void language plpgsql security definer set search_path = '' as $$
declare q naturecare_private.ads_quotes; total_spent numeric := p_spent + p_fee + p_tax;
begin
  select * into strict q from naturecare_private.ads_quotes where id = p_campaign.accepted_quote_id;
  if p_spent > q.media_budget or p_fee > q.fee or p_tax > q.tax or total_spent > q.total then
    raise exception 'المصروف يتجاوز العرض المعتمد، راجعي المطابقة المالية';
  end if;
  if p_actual_media_spent is not null and
    (p_spent <> q.media_budget or p_actual_media_spent <= p_spent or not naturecare_private.ads_https(p_evidence)) then
    raise exception 'بيانات تغطية فرق الإعلان غير صالحة';
  end if;
  -- Same per-person lock as other wallet spending; both entries and the receipt commit together.
  perform pg_advisory_xact_lock(61372, hashtext(p_campaign.owner_id::text));
  if exists (select 1 from naturecare_private.ads_receipts where campaign_id = p_campaign.id) then
    raise exception 'تم إقفال هذا الإعلان';
  end if;
  insert into naturecare_private.ads_receipts
    (campaign_id, quote_id, reserved, spent, fee, tax, note, evidence_url, actor_id,
     provider_spent, provider_currency, actual_media_spent)
    values (p_campaign.id, q.id, q.total, p_spent, p_fee, p_tax, p_note, p_evidence, p_actor,
      p_provider_spent, case when p_provider_spent is not null then q.currency end, p_actual_media_spent);
  if not naturecare_private.ledger_add(p_campaign.owner_id, null, 'ad_campaign_release', q.total, null, p_campaign.id,
    'إقفال حجز إعلان: ' || left(p_campaign.title, 180), p_actor, 'ads:release:' || p_campaign.id) then
    raise exception 'تعذر تحرير الحجز';
  end if;
  if total_spent > 0 and not naturecare_private.ledger_add(p_campaign.owner_id, null, 'ad_campaign_capture', -total_spent,
    null, p_campaign.id, 'تسوية مصروف إعلان: ' || left(p_campaign.title, 180), p_actor, 'ads:capture:' || p_campaign.id) then
    raise exception 'تعذرت تسوية مصروف الإعلان';
  end if;
end $$;

create function naturecare_private.ads_revoke_page(p_id uuid, p_actor uuid, p_note text)
returns void language plpgsql security definer set search_path = '' as $$
declare c naturecare_private.ads_campaigns;
begin
  update naturecare_private.ads_pages set status = 'revoked', note = p_note, approval_url = null, updated_at = now()
    where id = p_id;
  for c in select * from naturecare_private.ads_campaigns
    where page_id = p_id and status in ('funded','meta_review','active','paused') order by id for update loop
    if c.status = 'funded' and c.meta_campaign_id is null then
      perform naturecare_private.ads_settlement(c, p_actor, 0, 0, 0, p_note);
      update naturecare_private.ads_campaigns set status = 'cancelled', note = p_note, updated_at = now() where id = c.id;
    else
      update naturecare_private.ads_campaigns set status = 'pause_requested', note = p_note, updated_at = now() where id = c.id;
    end if;
    insert into naturecare_private.ads_campaign_events(campaign_id, kind, note, actor_id)
      values (c.id, 'page_revoked', p_note, p_actor);
  end loop;
end $$;

alter table naturecare_private.ads_campaigns add column product_id uuid references public.products(id);

create function naturecare_private.ads_validate_product(p_id uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if p_id is not null and not exists (
    select 1 from public.products where id = p_id and app_published and active and archived_at is null
  ) then raise exception 'المنتج المختار غير متاح حاليًا'; end if;
end $$;

create function naturecare_private.ads_member_notice(p_owner uuid, p_title text, p_body text) returns void
language sql security definer set search_path = '' as $$
  insert into naturecare_private.marketer_notices(member_id, kind, title, body)
  select m.id, 'system', p_title, p_body from public.marketer_memberships m
  where m.auth_user_id = p_owner and m.status = 'approved' limit 1
$$;

create function naturecare_private.ads_check_campaign(p_campaign naturecare_private.ads_campaigns,
  p_page naturecare_private.ads_pages, p_settings naturecare_private.ads_settings
) returns void language plpgsql stable security definer set search_path = '' as $$
begin
  if p_page.status is distinct from 'verified' or p_page.meta_page_id is null then
    raise exception 'الصفحة غير جاهزة للإعلان';
  end if;
  if p_campaign.budget not between p_settings.min_budget and p_settings.max_budget
    or p_campaign.duration_days not between 1 and p_settings.max_duration_days
    or p_campaign.region = '' or p_campaign.destination = '' then
    raise exception 'راجعي المنطقة والوجهة والميزانية والمدة ضمن الحدود المتاحة';
  end if;
  if p_campaign.objective = 'traffic' and not naturecare_private.ads_https(p_campaign.destination) then
    raise exception 'أضيفي رابط وجهة صالحًا يبدأ بـ HTTPS';
  end if;
  if p_campaign.start_at is not null and p_campaign.start_at <= now() then
    raise exception 'تاريخ جدولة الحملة أصبح في الماضي';
  end if;
  perform naturecare_private.ads_validate_product(p_campaign.product_id);
  perform naturecare_private.ads_validate_creative(p_campaign, p_page);
end $$;

create function public.ads_member_action(
  p_action text, p_id uuid default null, p_payload jsonb default '{}', p_request_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.current_business_auth_id();
  member_role text := naturecare_private.ads_member_role(me);
  payload jsonb := coalesce(p_payload, '{}'::jsonb);
  config naturecare_private.ads_settings;
  page naturecare_private.ads_pages;
  campaign naturecare_private.ads_campaigns;
  quote naturecare_private.ads_quotes;
  record_id uuid := coalesce(p_id, p_request_id);
  platform text;
  label text;
  url text;
  note text;
  event_kind text;
  creative_type text;
  placements text[];
  product_id uuid;
begin
  if member_role is null then raise exception 'يتطلب حساب مسوّقة أو مشرفة مفعّلًا'; end if;
  if jsonb_typeof(payload) is distinct from 'object' or length(payload::text) > 16000 then
    raise exception 'بيانات الإعلان غير صالحة';
  end if;
  if p_action is null or p_action not in ('request_page','page_confirm','disconnect_page','save_draft','submit',
      'accept_quote','cancel','pause','support','duplicate','archive','restore_archive') then
    raise exception 'إجراء إعلان غير معروف';
  end if;
  if p_request_id is null and (p_action in ('request_page','duplicate','support') or (p_action = 'save_draft' and p_id is null)) then
    raise exception 'يلزم معرّف العملية';
  end if;
  -- Authorize before acquiring a lock. Every balance check and every page/change/settlement for one
  -- owner shares the existing per-user ledger lock, including withdrawal and investment operations.
  perform pg_advisory_xact_lock(61372, hashtext(me::text));
  if not naturecare_private.ads_request_once(me, p_request_id, 'member:' || p_action, p_id, payload) then
    return public.ads_member_workspace() || jsonb_build_object('selected_id',
      case when p_action = 'duplicate' then p_request_id else record_id end);
  end if;
  select * into config from naturecare_private.ads_settings where id for share;
  if not config.enabled and p_action in ('request_page','save_draft','submit','accept_quote','duplicate') then
    raise exception 'قسم تمويل الإعلانات غير مفعّل حاليًا';
  end if;

  if p_action = 'request_page' then
    platform := payload->>'platform';
    label := btrim(coalesce(payload->>'label',''));
    url := btrim(coalesce(payload->>'url',''));
    if length(label) not between 2 and 120 or not naturecare_private.ads_platform_url(url, platform) then
      raise exception 'أضيفي اسم الصفحة ورابطها الصحيح على المنصّة المختارة';
    end if;
    insert into naturecare_private.ads_pages(id, owner_id, platform, url, label)
      values (p_request_id, me, platform, url, label);
    insert into naturecare_private.ads_page_events(page_id, kind, actor_id)
      values (p_request_id, 'requested', me);
    return public.ads_member_workspace() || jsonb_build_object('selected_id', p_request_id);
  elsif p_action in ('page_confirm','disconnect_page') then
    select * into page from naturecare_private.ads_pages where id = p_id and owner_id = me for update;
    if not found then raise exception 'الصفحة غير موجودة'; end if;
    if p_action = 'page_confirm' then
      if page.status not in ('awaiting_meta','verification') then raise exception 'الصفحة لا تنتظر تأكيد التفويض'; end if;
      if page.status = 'awaiting_meta' then
        update naturecare_private.ads_pages set status = 'verification', updated_at = now() where id = p_id;
        insert into naturecare_private.ads_page_events(page_id, kind, actor_id) values (p_id, 'member_confirmed', me);
      end if;
    elsif page.status <> 'revoked' then
      note := 'طلبت صاحبة الصفحة فصل التفويض';
      perform naturecare_private.ads_revoke_page(p_id, me, note);
      insert into naturecare_private.ads_page_events(page_id, kind, note, actor_id) values (p_id, 'member_disconnected', note, me);
    end if;
    return public.ads_member_workspace() || jsonb_build_object('selected_id', p_id);
  end if;

  if p_id is not null then
    select * into campaign from naturecare_private.ads_campaigns where id = p_id and owner_id = me for update;
    if not found then raise exception 'الحملة غير موجودة'; end if;
    select * into strict page from naturecare_private.ads_pages where id = campaign.page_id and owner_id = me;
  elsif p_action <> 'save_draft' then
    raise exception 'معرّف الحملة مطلوب';
  end if;

  case p_action
  when 'save_draft' then
    if p_id is not null and campaign.status not in ('draft','changes_needed') then
      raise exception 'الحملة لا تقبل تعديل المسودة';
    end if;
    select * into page from naturecare_private.ads_pages
      where id = nullif(payload->>'page_id','')::uuid and owner_id = me and status = 'verified';
    if not found then raise exception 'اختاري صفحتك المفوّضة'; end if;
    label := btrim(coalesce(payload->>'title',''));
    creative_type := coalesce(payload->>'creative_type','post');
    url := btrim(coalesce(payload->>'creative_url',''));
    if length(label) not between 2 and 160 or creative_type not in ('post','image','video')
      or coalesce(payload->>'objective','messages') not in ('messages','traffic')
      or coalesce(payload->>'mode','quick') not in ('quick','advanced') then
      raise exception 'راجعي اسم الإعلان ونوعه وهدفه';
    end if;
    if length(coalesce(payload->>'body','')) > 3500 or length(coalesce(payload->>'headline','')) > 180
      or length(coalesce(payload->>'destination','')) > 1000 or length(coalesce(payload->>'region','')) > 220
      or length(coalesce(payload->>'audience','')) > 600 then raise exception 'حقول الإعلان أطول من المسموح'; end if;
    if url <> '' and not (case when creative_type = 'post' then naturecare_private.ads_platform_url(url, page.platform)
         else naturecare_private.ads_storage_creative(me, url, creative_type) end) then
      raise exception 'راجعي رابط المنشور أو ارفعي مادة الإعلان من حسابك';
    end if;
    if jsonb_typeof(coalesce(payload->'placements','[]'::jsonb)) <> 'array' then raise exception 'مواضع الإعلان غير صالحة'; end if;
    select coalesce(array_agg(distinct placement order by placement), '{}') into placements
      from jsonb_array_elements_text(coalesce(payload->'placements','[]'::jsonb)) as v(placement);
    if cardinality(placements) > 3 or exists (select 1 from unnest(placements) as pl(code)
        where code is null or code not in
          (page.platform || '_feed', page.platform || '_stories', page.platform || '_reels')) then
      raise exception 'اختاري مواضع من المنصّة المحددة';
    end if;
    product_id := nullif(payload->>'product_id','')::uuid;
    perform naturecare_private.ads_validate_product(product_id);
    insert into naturecare_private.ads_campaigns(id, owner_id, page_id, title, creative_url, creative_type,
      body, headline, objective, destination, region, budget, duration_days, mode, placements, start_at, audience, product_id)
    values (record_id, me, page.id, label, url, creative_type, btrim(coalesce(payload->>'body','')),
      btrim(coalesce(payload->>'headline','')), coalesce(payload->>'objective','messages'),
      btrim(coalesce(payload->>'destination','')), btrim(coalesce(payload->>'region','')),
      naturecare_private.ads_money(payload->>'budget', 0), coalesce(nullif(payload->>'duration_days','')::int,1),
      coalesce(payload->>'mode','quick'), placements, nullif(payload->>'start_at','')::timestamptz,
      btrim(coalesce(payload->>'audience','')), product_id)
    on conflict (id) do update set page_id = excluded.page_id, title = excluded.title, creative_url = excluded.creative_url,
      creative_type = excluded.creative_type, body = excluded.body, headline = excluded.headline, objective = excluded.objective,
      destination = excluded.destination, region = excluded.region, budget = excluded.budget, duration_days = excluded.duration_days,
      mode = excluded.mode, placements = excluded.placements, start_at = excluded.start_at,
      audience = excluded.audience, product_id = excluded.product_id, current_quote_id = null, submitted_at = null, updated_at = now()
      where p_id is not null and ads_campaigns.owner_id = me and ads_campaigns.status in ('draft','changes_needed')
    returning * into campaign;
    if not found then raise exception 'معرّف الحملة مستخدم مسبقًا'; end if;
    event_kind := 'draft_saved';
  when 'duplicate' then
    if page.status <> 'verified' then raise exception 'جدّدي تفويض الصفحة قبل إنشاء نسخة'; end if;
    insert into naturecare_private.ads_campaigns(id, owner_id, page_id, title, creative_url, creative_type, body, headline,
      objective, destination, region, budget, duration_days, mode, placements, audience, product_id)
    values (p_request_id, me, page.id, left('نسخة من ' || campaign.title, 160), campaign.creative_url, campaign.creative_type,
      campaign.body, campaign.headline, campaign.objective, campaign.destination, campaign.region, campaign.budget, campaign.duration_days,
      campaign.mode, campaign.placements, campaign.audience, campaign.product_id) returning * into campaign;
    record_id := campaign.id;
    event_kind := 'draft_duplicated';
  when 'submit' then
    if campaign.status not in ('draft','changes_needed') then raise exception 'الحملة غير قابلة للإرسال'; end if;
    perform naturecare_private.ads_check_campaign(campaign, page, config);
    update naturecare_private.ads_campaigns set status = 'submitted', current_quote_id = null, note = null,
      submitted_at = now(), updated_at = now() where id = p_id;
    event_kind := 'submitted';
  when 'accept_quote' then
    if campaign.accepted_quote_id is not null and campaign.accepted_quote_id = nullif(payload->>'quote_id','')::uuid then
      return public.ads_member_workspace() || jsonb_build_object('selected_id', p_id);
    end if;
    if campaign.status <> 'quoted' or campaign.current_quote_id is distinct from nullif(payload->>'quote_id','')::uuid then
      raise exception 'تغيّر عرض السعر، راجعيه قبل التأكيد';
    end if;
    select * into strict quote from naturecare_private.ads_quotes where id = campaign.current_quote_id;
    if quote.expires_at <= now() then raise exception 'انتهت صلاحية عرض السعر'; end if;
    if quote.wallet_currency is distinct from naturecare_private.currency_label() then
      raise exception 'تغيّرت عملة الرصيد، اطلبي عرض سعر جديدًا';
    end if;
    perform naturecare_private.ads_check_campaign(campaign, page, config);
    if page.meta_page_id is distinct from quote.meta_identity_id then raise exception 'تغيّرت هوية الصفحة، اطلبي عرضًا جديدًا'; end if;
    if quote.total > naturecare_private.ledger_balance(me) then raise exception 'الرصيد المتاح لا يكفي للحجز'; end if;
    if not naturecare_private.ledger_add(me, member_role, 'ad_campaign_hold', -quote.total, null, p_id,
      'حجز تمويل إعلان: ' || left(campaign.title, 180), me, 'ads:hold:' || p_id) then raise exception 'تعذر حجز المبلغ'; end if;
    update naturecare_private.ads_campaigns set status = 'funded', accepted_quote_id = quote.id, updated_at = now()
      where id = p_id;
    event_kind := 'funded';
  when 'cancel' then
    if campaign.status in ('draft','submitted','changes_needed','quoted','funded') and campaign.meta_campaign_id is null then
      if campaign.accepted_quote_id is not null then
        perform naturecare_private.ads_settlement(campaign, me, 0, 0, 0, 'ألغت صاحبة الإعلان الطلب قبل إطلاقه');
      end if;
      update naturecare_private.ads_campaigns set status = 'cancelled', updated_at = now() where id = p_id;
      event_kind := 'cancelled';
    else raise exception 'استخدمي طلب الإيقاف إذا أرسلت الحملة إلى Meta';
    end if;
  when 'pause' then
    if campaign.status not in ('active','meta_review') then raise exception 'الحملة ليست في حالة تسمح بطلب الإيقاف'; end if;
    update naturecare_private.ads_campaigns set status = 'pause_requested', updated_at = now() where id = p_id;
    event_kind := 'pause_requested';
  when 'archive','restore_archive' then
    if campaign.status not in ('settled','cancelled','rejected') then
      raise exception 'يمكن أرشفة الحملات المقفلة فقط';
    end if;
    if (p_action = 'archive') = (campaign.archived_at is not null) then
      return public.ads_member_workspace() || jsonb_build_object('selected_id', p_id);
    end if;
    update naturecare_private.ads_campaigns set archived_at = case when p_action = 'archive' then now() else null end,
      updated_at = now() where id = p_id;
    event_kind := case when p_action = 'archive' then 'archived' else 'archive_restored' end;
  when 'support' then
    if campaign.submitted_at is null then raise exception 'أرسلي الحملة للمراجعة أولاً'; end if;
    note := btrim(coalesce(payload->>'message',''));
    if length(note) not between 3 and 1000 then raise exception 'اكتبي رسالة دعم من 3 إلى 1000 حرف'; end if;
    update naturecare_private.ads_campaigns set updated_at = now() where id = p_id;
    event_kind := 'support';
  else raise exception 'إجراء إعلان غير معروف';
  end case;
  insert into naturecare_private.ads_campaign_events(campaign_id, kind, note, actor_id)
    values (campaign.id, event_kind, note, me);
  return public.ads_member_workspace() || jsonb_build_object('selected_id', record_id);
end $$;

create function public.ads_admin_action(
  p_action text, p_id uuid default null, p_payload jsonb default '{}', p_request_id uuid default null
) returns jsonb language plpgsql security definer set search_path = '' as $$
<<action_args>>
declare
  me uuid := public.current_business_auth_id();
  payload jsonb := coalesce(p_payload, '{}'::jsonb);
  config naturecare_private.ads_settings;
  page naturecare_private.ads_pages;
  campaign naturecare_private.ads_campaigns;
  quote naturecare_private.ads_quotes;
  owner uuid;
  note text;
  label text;
  url text;
  identity_id text;
  campaign_id text;
  provider_currency text;
  fx_rate numeric;
  expires timestamptz;
  spent numeric;
  provider_spent numeric;
  fee numeric;
  tax numeric;
  quote_id uuid;
begin
  if p_action in ('update_settings') then
    if not naturecare_private.ads_can_configure() then raise exception 'إعدادات التمويل لمالك النظام فقط'; end if;
  elsif p_action = 'settle_overrun' then
    if not (naturecare_private.ads_can_configure() and naturecare_private.ads_can_finance()) then
      raise exception 'تغطية فرق الإعلان تتطلب مالك النظام وصلاحية محاسبة الإعلانات';
    end if;
  elsif p_action = 'settle' then
    if not naturecare_private.ads_can_finance() then raise exception 'التسوية تتطلب صلاحية محاسبة الإعلانات'; end if;
  elsif p_action in ('page_awaiting_meta','page_verify','page_reject','page_revoke','request_changes','reject',
      'quote','meta_review','activate','pause_confirm','stop_confirm','report','support_reply') then
    if not naturecare_private.ads_can_operate() then raise exception 'يتطلب صلاحية تشغيل الإعلانات'; end if;
  else
    raise exception 'إجراء إعلان غير معروف';
  end if;
  if me is null then raise exception 'غير مسموح'; end if;
  if jsonb_typeof(payload) is distinct from 'object' or length(payload::text) > 16000 then
    raise exception 'بيانات الإعلان غير صالحة';
  end if;
  if p_action in ('support_reply','settle_overrun') and p_request_id is null then raise exception 'يلزم معرّف العملية'; end if;

  if p_action = 'update_settings' then
    if not naturecare_private.ads_request_once(me, p_request_id, 'admin:' || p_action, p_id, payload) then
      return public.ads_admin_workspace();
    end if;
    update naturecare_private.ads_settings set enabled = coalesce((payload->>'enabled')::boolean, enabled),
      min_budget = naturecare_private.ads_money(payload->>'min_budget', min_budget),
      max_budget = naturecare_private.ads_money(payload->>'max_budget', max_budget),
      max_duration_days = coalesce((payload->>'max_duration_days')::int, max_duration_days) where id;
    return public.ads_admin_workspace();
  end if;

  if left(p_action, 5) = 'page_' then
    select owner_id into owner from naturecare_private.ads_pages where id = p_id;
  else
    select owner_id into owner from naturecare_private.ads_campaigns where id = p_id and submitted_at is not null;
  end if;
  if owner is null then raise exception 'الطلب غير موجود'; end if;
  perform pg_advisory_xact_lock(61372, hashtext(owner::text));
  if not naturecare_private.ads_request_once(me, p_request_id, 'admin:' || p_action, p_id, payload) then
    return public.ads_admin_workspace();
  end if;
  select * into config from naturecare_private.ads_settings where id for share;
  if not config.enabled and p_action in ('quote','meta_review','activate') then
    raise exception 'قسم تمويل الإعلانات غير مفعّل حاليًا';
  end if;
  note := nullif(btrim(coalesce(payload->>'note','')), '');
  if length(note) > 1000 then raise exception 'الملاحظة أطول من المسموح'; end if;

  if left(p_action, 5) = 'page_' then
    select * into strict page from naturecare_private.ads_pages where id = p_id for update;
    if note is null then raise exception 'أضيفي سبب القرار أو مرجع التأكيد'; end if;
    case p_action
    when 'page_awaiting_meta' then
      if page.status not in ('pending','verification','awaiting_meta') then raise exception 'الصفحة ليست قيد المراجعة'; end if;
      url := nullif(btrim(coalesce(payload->>'approval_url','')), '');
      if url is not null and (not naturecare_private.ads_platform_url(url, 'facebook')
        or url !~ '^https://(business|www)[.]facebook[.]com/(settings|business|pages|page|profile[.]php|[0-9])') then
        raise exception 'أضيفي رابط موافقة رسميًا من Meta';
      end if;
      update naturecare_private.ads_pages set status = 'awaiting_meta', note = action_args.note,
        approval_url = action_args.url, updated_at = now() where id = p_id;
      perform naturecare_private.ads_member_notice(owner, 'صفحتكِ بانتظار الموافقة', 'أكملي تفويض الإعلان في Meta ثم عودي إلى صفحاتي الإعلانية.');
    when 'page_verify' then
      if page.status not in ('awaiting_meta','verification') then raise exception 'الصفحة لا تنتظر التحقق'; end if;
      identity_id := btrim(coalesce(payload->>'meta_page_id',''));
      label := btrim(coalesce(payload->>'label',page.label));
      if identity_id !~ '^[0-9]{5,30}$' or length(label) not between 2 and 120 then
        raise exception 'أضيفي معرّف Meta والاسم الذي ظهر في معاينة الهوية';
      end if;
      update naturecare_private.ads_pages set status = 'verified', note = action_args.note, meta_page_id = identity_id,
        label = action_args.label, approval_url = null, verified_at = now(), updated_at = now() where id = p_id;
      perform naturecare_private.ads_member_notice(owner, 'صفحتكِ جاهزة للإعلان', 'تستطيعين اختيارها عند إعداد حملة جديدة.');
    when 'page_reject' then
      if page.status not in ('pending','awaiting_meta','verification') then raise exception 'الصفحة لا تقبل الرفض'; end if;
      update naturecare_private.ads_pages set status = 'rejected', note = action_args.note,
        approval_url = null, updated_at = now() where id = p_id;
      perform naturecare_private.ads_member_notice(owner, 'تعذّر تفعيل صفحتكِ', action_args.note);
    when 'page_revoke' then
      if page.status <> 'verified' then raise exception 'الصفحة غير مفوّضة حاليًا'; end if;
      perform naturecare_private.ads_revoke_page(p_id, me, note);
      perform naturecare_private.ads_member_notice(owner, 'تم سحب تفويض الصفحة', action_args.note);
    else raise exception 'إجراء صفحة غير معروف';
    end case;
    insert into naturecare_private.ads_page_events(page_id, kind, note, actor_id) values (p_id, p_action, note, me);
    return public.ads_admin_workspace();
  end if;

  select * into campaign from naturecare_private.ads_campaigns where id = p_id and submitted_at is not null for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  select * into strict page from naturecare_private.ads_pages where id = campaign.page_id;
  url := nullif(btrim(coalesce(payload->>'evidence_url','')), '');
  if url is not null and not naturecare_private.ads_https(url) then raise exception 'رابط الإثبات غير صالح'; end if;
  if p_action in ('request_changes','reject','meta_review','activate','pause_confirm','stop_confirm','report','settle','settle_overrun')
    and note is null then raise exception 'أضيفي سبب القرار أو إثباته'; end if;
  case p_action
  when 'request_changes' then
    if campaign.status not in ('submitted','quoted') then raise exception 'الطلب ليس قيد المراجعة'; end if;
    update naturecare_private.ads_campaigns set status = 'changes_needed', current_quote_id = null,
      note = action_args.note, updated_at = now() where id = p_id;
    perform naturecare_private.ads_member_notice(owner, 'تعديل مطلوب لإعلانكِ', action_args.note);
  when 'reject' then
    if campaign.status not in ('submitted','quoted','funded') or campaign.meta_campaign_id is not null then
      raise exception 'الطلب لا يقبل الرفض المباشر';
    end if;
    if campaign.accepted_quote_id is not null then
      perform naturecare_private.ads_settlement(campaign, me, 0, 0, 0, note);
    end if;
    update naturecare_private.ads_campaigns set status = 'rejected', note = action_args.note, updated_at = now()
      where id = p_id;
    perform naturecare_private.ads_member_notice(owner, 'تعذّر قبول الإعلان', action_args.note);
  when 'quote' then
    if campaign.status not in ('submitted','quoted') then raise exception 'الطلب ليس قيد المراجعة'; end if;
    perform naturecare_private.ads_check_campaign(campaign, page, config);
    provider_currency := upper(btrim(coalesce(payload->>'currency','')));
    spent := naturecare_private.ads_money(payload->>'media_budget');
    fee := naturecare_private.ads_money(payload->>'fee', 0);
    tax := naturecare_private.ads_money(payload->>'tax', 0);
    if provider_currency !~ '^[A-Z]{3}$' or spent not between config.min_budget and config.max_budget
      or spent + fee + tax > 9999999999.99 then raise exception 'راجعي تفاصيل الميزانية والعملة'; end if;
    if coalesce(payload->>'fx_rate','') !~ '^[0-9]{1,12}([.][0-9]{1,6})?$' then
      raise exception 'أضيفي سعر صرف صالحًا، أو 1 عند تطابق العملتين';
    end if;
    fx_rate := (payload->>'fx_rate')::numeric;
    if fx_rate <= 0 then raise exception 'سعر الصرف يجب أن يكون موجبًا'; end if;
    expires := nullif(payload->>'expires_at','')::timestamptz;
    if expires is null or expires <= now() or expires > now() + interval '30 days' then
      raise exception 'حددي صلاحية عرض بين الآن وثلاثين يومًا';
    end if;
    insert into naturecare_private.ads_quotes(campaign_id, version, meta_identity_id, wallet_currency,
      media_budget, fee, tax, currency, fx_rate, expires_at, note, actor_id)
    values (p_id, (select coalesce(max(version),0) + 1 from naturecare_private.ads_quotes qv where qv.campaign_id = p_id),
      page.meta_page_id, naturecare_private.currency_label(), spent, fee, tax, provider_currency,
      fx_rate, expires, note, me) returning id into quote_id;
    update naturecare_private.ads_campaigns set status = 'quoted', current_quote_id = quote_id, note = action_args.note,
      updated_at = now() where id = p_id;
    perform naturecare_private.ads_member_notice(owner, 'عرض إعلانكِ جاهز', 'راجعي الميزانية وهوية الصفحة قبل تأكيد الحجز.');
  when 'meta_review' then
    if campaign.status not in ('funded','paused') or page.status <> 'verified' then
      raise exception 'الحملة تحتاج حجزًا وتفويضًا ساريين';
    end if;
    select * into strict quote from naturecare_private.ads_quotes where id = campaign.accepted_quote_id;
    identity_id := btrim(coalesce(payload->>'meta_identity_id',''));
    campaign_id := btrim(coalesce(payload->>'meta_campaign_id',''));
    if identity_id is distinct from quote.meta_identity_id or identity_id is distinct from page.meta_page_id then
      raise exception 'هوية الإعلان في Meta مختلفة عن الصفحة المعتمدة';
    end if;
    if campaign_id !~ '^[0-9]{5,30}$' or (campaign.meta_campaign_id is not null and campaign.meta_campaign_id <> campaign_id) then
      raise exception 'معرّف حملة Meta غير صالح أو مختلف عن الحملة الأصلية';
    end if;
    perform naturecare_private.ads_validate_product(campaign.product_id);
    perform naturecare_private.ads_validate_creative(campaign, page);
    update naturecare_private.ads_campaigns set status = 'meta_review', meta_campaign_id = action_args.campaign_id,
      meta_identity_id = identity_id, note = action_args.note, updated_at = now() where id = p_id;
  when 'activate' then
    if campaign.status not in ('meta_review','paused') or page.status <> 'verified' or campaign.meta_campaign_id is null
      or campaign.meta_identity_id is distinct from page.meta_page_id then raise exception 'الحملة غير جاهزة للتشغيل'; end if;
    perform naturecare_private.ads_validate_product(campaign.product_id);
    perform naturecare_private.ads_validate_creative(campaign, page);
    update naturecare_private.ads_campaigns set status = 'active', note = action_args.note, updated_at = now()
      where id = p_id;
    perform naturecare_private.ads_member_notice(owner, 'تم تشغيل إعلانكِ', 'أكّدت الإدارة ظهور حملتكِ في Meta.');
  when 'pause_confirm' then
    if campaign.status <> 'pause_requested' then raise exception 'لا يوجد طلب إيقاف معلّق'; end if;
    update naturecare_private.ads_campaigns set status = 'paused', note = action_args.note, updated_at = now()
      where id = p_id;
    perform naturecare_private.ads_member_notice(owner, 'تم إيقاف الإعلان مؤقتًا', 'تجدين الحالة المحدثة في تفاصيل الحملة.');
  when 'stop_confirm' then
    if campaign.status not in ('meta_review','active','pause_requested','paused') then
      raise exception 'الحملة لا تنتظر تأكيد الإنهاء';
    end if;
    update naturecare_private.ads_campaigns set status = 'stopped', note = action_args.note, updated_at = now()
      where id = p_id;
    perform naturecare_private.ads_member_notice(owner, 'انتهى التشغيل', 'ستظهر التسوية النهائية بعد مطابقة مصروف الإعلان.');
  when 'report' then
    if campaign.status not in ('active','pause_requested','paused','stopped') then raise exception 'الحملة غير جاهزة للتقرير'; end if;
    select * into strict quote from naturecare_private.ads_quotes where id = campaign.accepted_quote_id;
    select m.spent, m.provider_spent into spent, provider_spent
      from naturecare_private.ads_report_spend(payload, quote) m;
    insert into naturecare_private.ads_reports(campaign_id, spent, impressions, clicks, messages, note, evidence_url,
      actor_id, provider_spent, provider_currency)
    values (p_id, spent, nullif(payload->>'impressions','')::int, nullif(payload->>'clicks','')::int,
      nullif(payload->>'messages','')::int, note, url, me, provider_spent,
      case when provider_spent is not null then quote.currency end);
    update naturecare_private.ads_campaigns set updated_at = now() where id = p_id;
  when 'settle','settle_overrun' then
    if campaign.status <> 'stopped' then raise exception 'أكّدي انتهاء التشغيل قبل التسوية'; end if;
    select * into strict quote from naturecare_private.ads_quotes where id = campaign.accepted_quote_id;
    select m.spent, m.provider_spent into spent, provider_spent
      from naturecare_private.ads_report_spend(payload, quote) m;
    fee := naturecare_private.ads_money(payload->>'fee', 0);
    tax := naturecare_private.ads_money(payload->>'tax', 0);
    if p_action = 'settle_overrun' then
      if payload->'cover_company_variance' is distinct from 'true'::jsonb or url is null then
        raise exception 'أكّدي تحمّل الشركة للفرق وأرفقي رابط الإثبات';
      end if;
      if spent <= quote.media_budget then raise exception 'مصروف الحملة لا يتجاوز السقف المعتمد'; end if;
      -- A finance-only override is never used. The recorded owner decision reconciles an expense
      -- already proven in Meta; it posts no extra company movement and never increases the member charge.
      perform naturecare_private.ads_settlement(campaign, me, quote.media_budget, fee, tax, note, url, provider_spent, spent);
    else
      if (select r.spent from naturecare_private.ads_reports r where r.campaign_id = p_id order by r.id desc limit 1) > quote.media_budget then
        raise exception 'آخر تقرير يتجاوز السقف المعتمد. حدّثي التقرير المثبت أو اطلبي مطابقة الفرق من المالك';
      end if;
      perform naturecare_private.ads_settlement(campaign, me, spent, fee, tax, note, url, provider_spent);
    end if;
    update naturecare_private.ads_campaigns set status = 'settled', note = action_args.note, updated_at = now()
      where id = p_id;
    perform naturecare_private.ads_member_notice(owner, 'إيصال تسوية الإعلان جاهز', 'يمكنكِ مراجعة المصروف والفرق العائد للرصيد.');
  when 'support_reply' then
    note := btrim(coalesce(payload->>'message',''));
    if length(note) not between 3 and 1000 then raise exception 'اكتبي ردًا من 3 إلى 1000 حرف'; end if;
    update naturecare_private.ads_campaigns set updated_at = now() where id = p_id;
    perform naturecare_private.ads_member_notice(owner, 'رد على استفسار الإعلان', 'افتحي الحملة لقراءة الرد.');
  else raise exception 'إجراء إعلان غير معروف';
  end case;
  insert into naturecare_private.ads_campaign_events(campaign_id, kind, note, actor_id) values (p_id, p_action, note, me);
  return public.ads_admin_workspace();
end $$;

revoke all on function naturecare_private.ads_member_role(uuid), naturecare_private.ads_can_operate(),
  naturecare_private.ads_can_finance(), naturecare_private.ads_can_configure(), naturecare_private.ads_is_enabled(),
  naturecare_private.ads_money(text,numeric), naturecare_private.ads_https(text),
  naturecare_private.ads_platform_url(text,text), naturecare_private.ads_storage_creative(uuid,text,text),
  naturecare_private.ads_request_once(uuid,uuid,text,uuid,jsonb), naturecare_private.ads_campaign_json(uuid),
  naturecare_private.ads_requires_provider_spent(naturecare_private.ads_quotes),
  naturecare_private.ads_report_spend(jsonb,naturecare_private.ads_quotes),
  naturecare_private.ads_settings_json(), naturecare_private.ads_validate_creative(naturecare_private.ads_campaigns,naturecare_private.ads_pages),
  naturecare_private.ads_settlement(naturecare_private.ads_campaigns,uuid,numeric,numeric,numeric,text,text,numeric,numeric),
  naturecare_private.ads_revoke_page(uuid,uuid,text), naturecare_private.ads_validate_product(uuid),
  naturecare_private.ads_member_notice(uuid,text,text),
  naturecare_private.ads_check_campaign(naturecare_private.ads_campaigns,naturecare_private.ads_pages,naturecare_private.ads_settings)
  from public, anon, authenticated;
revoke all on function public.ads_member_workspace(), public.ads_admin_workspace(),
  public.ads_member_action(text,uuid,jsonb,uuid), public.ads_admin_action(text,uuid,jsonb,uuid) from public, anon, authenticated;
grant execute on function public.ads_member_workspace(), public.ads_admin_workspace(),
  public.ads_member_action(text,uuid,jsonb,uuid), public.ads_admin_action(text,uuid,jsonb,uuid) to authenticated;


create function naturecare_private.ads_immutable_record() returns trigger
language plpgsql set search_path = '' as $$
begin
  raise exception 'العروض والتسويات المسجلة تُراجع عبر إصدار أو قيد جديد';
end $$;
create trigger ads_quote_immutable before update or delete on naturecare_private.ads_quotes
  for each row execute function naturecare_private.ads_immutable_record();
create trigger ads_receipt_immutable before update or delete on naturecare_private.ads_receipts
  for each row execute function naturecare_private.ads_immutable_record();
revoke all on function naturecare_private.ads_immutable_record() from public, anon, authenticated;

notify pgrst, 'reload schema';
