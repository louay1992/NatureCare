-- Customer app, phase 0 (docs/customer-app-plan.ar.md, sections 4.2 and 7): the customer identity, kept apart from
-- every seller, administrator, captain and owner path, and its one-time code.
--
-- A customer is an Auth user <phone>@customer.naturecare.local with a row in customer_accounts. The account is
-- created by Auth's insert from a sign-up that a verified code paid for (customer_otp_session), exactly like the
-- marketer self-registration. Customers have no password: every new device signs in with a code, and the
-- customer-auth Edge Function turns a spent ticket into a session.

-- 1. The one-time code for the purpose 'customer'. Its challenge has no user yet, like 'register', so the existing
-- verify and resend functions serve it unchanged and give a ticket.
do $$
declare c record;
begin
  for c in select conname from pg_constraint
    where conrelid = 'naturecare_private.otp_challenges'::regclass and contype = 'c'
      and pg_get_constraintdef(oid) ~ 'purpose'
  loop
    execute format('alter table naturecare_private.otp_challenges drop constraint %I', c.conname);
  end loop;
end $$;
alter table naturecare_private.otp_challenges
  add constraint otp_challenges_purpose_check check (purpose in ('register', 'login', 'reset', 'customer')),
  add constraint otp_challenges_user_check check ((purpose in ('register', 'customer')) = (user_id is null)),
  add constraint otp_challenges_session_check check ((purpose = 'login') = (session_id is not null));

create function public.customer_otp_start(p_phone text, p_client text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cfg naturecare_private.otp_settings;
  checked jsonb := public.syrian_mobile_result(p_phone);
  v_phone text := checked->>'local';
  code text;
  ch naturecare_private.otp_challenges;
begin
  if p_client is null or length(p_client) not between 16 and 128 then raise exception 'client key required'; end if;
  if not (checked->>'valid')::boolean then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid', 'error', checked->>'message');
  end if;
  select * into cfg from naturecare_private.otp_settings where id;

  -- The same limits and lock as the marketer codes: they share one table and one provider.
  perform pg_catalog.pg_advisory_xact_lock(61372, 9);
  delete from naturecare_private.otp_challenges where created_at < pg_catalog.now() - interval '2 days';
  if (select count(*) from naturecare_private.otp_challenges where phone = v_phone and created_at > pg_catalog.now() - interval '1 hour') >= cfg.phone_hourly
    or (select count(*) from naturecare_private.otp_challenges where client_key = p_client and created_at > pg_catalog.now() - interval '1 hour') >= cfg.client_hourly
  then return pg_catalog.jsonb_build_object('ok', false, 'code', 'limit'); end if;

  update naturecare_private.otp_challenges set expires_at = least(expires_at, pg_catalog.now())
  where phone = v_phone and purpose = 'customer' and verified_at is null and expires_at > pg_catalog.now();

  code := naturecare_private.otp_new_code(cfg);
  insert into naturecare_private.otp_challenges(purpose, phone, code_hash, channel, client_key, expires_at)
  values ('customer', v_phone, '', case when cfg.provider = 'whatsapp' then 'whatsapp' else 'sms' end,
    p_client, pg_catalog.now() + cfg.code_ttl)
  returning * into ch;
  update naturecare_private.otp_challenges set code_hash = naturecare_private.otp_hash(ch.id::text || code) where id = ch.id;
  return naturecare_private.otp_reply(ch, cfg, code);
end $$;

revoke all on function public.customer_otp_start(text, text) from public, anon, authenticated;
grant execute on function public.customer_otp_start(text, text) to service_role;

-- 2. The customer and her sign-up. Customers keep their own table, apart from the operational customers table (a
-- phone book of orders that stays as it is).
create table public.customer_accounts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  phone text not null unique check (phone ~ '^09[0-9]{8}$'),
  name text not null check (char_length(name) between 2 and 80 and name = pg_catalog.btrim(name)),
  province_id uuid references public.delivery_provinces(id),
  status text not null default 'active' check (status in ('active', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customer_accounts_province on public.customer_accounts(province_id);

create table naturecare_private.customer_signups (
  id uuid primary key default gen_random_uuid(),
  challenge_id uuid not null unique references naturecare_private.otp_challenges(id) on delete cascade,
  phone text not null check (phone ~ '^09[0-9]{8}$'),
  name text not null,
  expires_at timestamptz not null default now() + interval '15 minutes'
);
alter table naturecare_private.customer_signups enable row level security;
revoke all on naturecare_private.customer_signups from public, anon, authenticated;

create function naturecare_private.customer_name(p_name text) returns text
language sql immutable set search_path = '' as $$
  select case when char_length(v) between 2 and 80 then v end
  from (select pg_catalog.regexp_replace(pg_catalog.btrim(coalesce(p_name, '')), '\s+', ' ', 'g') v) s
$$;

-- Spend a verified 'customer' ticket. A known phone gets its account's address to sign in; a new phone needs a name
-- and gets a sign-up that Auth's insert redeems. A name problem or a suspended account leaves the ticket unspent.
create function public.customer_otp_session(p_ticket text, p_name text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  ch naturecare_private.otp_challenges;
  acc public.customer_accounts;
  v_name text := naturecare_private.customer_name(p_name);
  signup uuid;
begin
  select * into ch from naturecare_private.otp_challenges
  where ticket_hash = naturecare_private.otp_hash(coalesce(p_ticket, '')) for update;
  if not found or ch.purpose <> 'customer' or ch.used_at is not null then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if ch.ticket_expires_at <= pg_catalog.now() then return pg_catalog.jsonb_build_object('ok', false, 'code', 'expired'); end if;
  select * into acc from public.customer_accounts where phone = ch.phone;
  if found and acc.status <> 'active' then return pg_catalog.jsonb_build_object('ok', false, 'code', 'suspended'); end if;
  if not found and v_name is null then return pg_catalog.jsonb_build_object('ok', false, 'code', 'name'); end if;
  update naturecare_private.otp_challenges set used_at = pg_catalog.now(), claimed_at = pg_catalog.now() where id = ch.id;
  if acc.id is not null then
    return pg_catalog.jsonb_build_object('ok', true, 'created', false, 'email', acc.phone || '@customer.naturecare.local',
      'user_id', acc.user_id);
  end if;
  delete from naturecare_private.customer_signups where expires_at <= pg_catalog.now();
  insert into naturecare_private.customer_signups(challenge_id, phone, name) values (ch.id, ch.phone, v_name)
  returning id into signup;
  return pg_catalog.jsonb_build_object('ok', true, 'created', true, 'email', ch.phone || '@customer.naturecare.local',
    'signup', signup);
end $$;

-- Auth's insert (or its app_metadata update right after) redeems the sign-up, once, for the matching address only.
create function naturecare_private.activate_customer_signup() returns trigger
language plpgsql security definer set search_path = '' as $$
declare s naturecare_private.customer_signups;
begin
  delete from naturecare_private.customer_signups
  where id::text = new.raw_app_meta_data->>'nc_customer_signup' and expires_at > pg_catalog.now()
  returning * into s;
  if not found then
    raise exception 'CUSTOMER_SIGNUP' using detail = 'انتهت مهلة التسجيل. اطلب رمزاً جديداً.';
  end if;
  if pg_catalog.lower(coalesce(new.email, '')) <> s.phone || '@customer.naturecare.local'
    or new.raw_app_meta_data ?| array['nc_staff_request', 'nc_self_registration', 'nc_supervisor_registration', 'sales_role'] then
    raise exception 'CUSTOMER_SIGNUP' using detail = 'تعذر مطابقة طلب التسجيل.';
  end if;
  insert into public.customer_accounts(user_id, phone, name) values (new.id, s.phone, s.name);
  return new;
end $$;
create trigger nc_customer_signup_after_insert after insert on auth.users for each row
  when (new.raw_app_meta_data ? 'nc_customer_signup') execute function naturecare_private.activate_customer_signup();
create trigger nc_customer_signup_after_update after update of raw_app_meta_data on auth.users for each row
  when (new.raw_app_meta_data ? 'nc_customer_signup' and not (coalesce(old.raw_app_meta_data, '{}'::jsonb) ? 'nc_customer_signup'))
  execute function naturecare_private.activate_customer_signup();


-- 3. One person, one side: a customer account never becomes staff, an administrator, a captain, an owner or a team
-- member, and none of those becomes a customer account.
create function naturecare_private.refuse_customer_identity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if naturecare_private.is_customer_user((pg_catalog.to_jsonb(new)->>tg_argv[0])::uuid) then
    raise exception 'CUSTOMER_IDENTITY' using detail = 'حساب الزبون لا يصبح حساب عمل.';
  end if;
  return new;
end $$;
create trigger nc_refuse_customer_identity before insert or update of user_id on naturecare_private.staff_accounts
  for each row execute function naturecare_private.refuse_customer_identity('user_id');
create trigger nc_refuse_customer_identity before insert or update of auth_user_id on public.admins
  for each row execute function naturecare_private.refuse_customer_identity('auth_user_id');
create trigger nc_refuse_customer_identity before insert or update of auth_user_id on public.captains
  for each row execute function naturecare_private.refuse_customer_identity('auth_user_id');
create trigger nc_refuse_customer_identity before insert or update of user_id on public.subscription_owners
  for each row execute function naturecare_private.refuse_customer_identity('user_id');
create trigger nc_refuse_customer_identity before insert or update of auth_user_id on public.marketer_memberships
  for each row execute function naturecare_private.refuse_customer_identity('auth_user_id');


create function naturecare_private.refuse_business_customer() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from naturecare_private.staff_accounts where user_id = new.user_id)
    or exists (select 1 from public.admins where auth_user_id = new.user_id)
    or exists (select 1 from public.captains where auth_user_id = new.user_id)
    or exists (select 1 from public.subscription_owners where user_id = new.user_id)
    or exists (select 1 from public.marketer_memberships where auth_user_id = new.user_id) then
    raise exception 'CUSTOMER_IDENTITY' using detail = 'حساب العمل لا يصبح حساب زبون.';
  end if;
  return new;
end $$;
create trigger nc_refuse_business_customer before insert or update of user_id on public.customer_accounts
  for each row execute function naturecare_private.refuse_business_customer();

-- 4. The business identity of a request is never a customer. Every seller, team, administrator, captain and owner
-- function and policy reads it (sales_actor() included), so a customer session is refused there without its own
-- check. The other conditions are unchanged from 20261209100000_marketer_otp.sql.
create or replace function public.current_business_auth_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.user_id from auth.sessions s
  where s.id = nullif(auth.jwt()->>'session_id', '')::uuid and s.user_id = auth.uid()
    and (s.not_after is null or s.not_after > pg_catalog.now())
    and (exists (select 1 from naturecare_private.otp_verified_sessions v where v.session_id = s.id and v.user_id = s.user_id)
      or naturecare_private.otp_sales_phone(s.user_id) is null)
    and not exists (select 1 from public.customer_accounts c where c.user_id = s.user_id)
$$;

-- 5. The API gate: a customer's request reaches the customer_* functions only, whatever a function or policy says.
-- The rest is unchanged from 20261127223020_account_access_hardening.sql.
create function naturecare_private.is_customer_user(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is not null and exists (select 1 from public.customer_accounts where user_id = p_user)
$$;

create function public.is_customer_session() returns boolean
language sql stable security definer set search_path = '' as $$
  select naturecare_private.is_customer_user(auth.uid())
$$;

create or replace function public.enforce_subscription_request() returns void
language plpgsql stable security invoker set search_path = '' as $$
declare request_path text := pg_catalog.current_setting('request.path',true);
begin
  if current_user <> 'authenticated' then return; end if;
  if public.is_customer_session() and coalesce(request_path, '') !~ '^/rpc/customer_[a-z0-9_]+$' then
    raise sqlstate 'PT403' using message = 'CUSTOMER_SCOPE', detail = 'هذا الطلب غير متاح لحساب الزبون';
  end if;
  if request_path = any(array['/rpc/subscription_access','/rpc/get_subscription','/rpc/is_subscription_owner',
    '/rpc/owner_subscription','/rpc/save_subscription','/rpc/owner_admin_invites','/rpc/owner_has_strong_session',
    '/rpc/admin_setup_access','/rpc/complete_admin_setup'])
    or (left(request_path,11) = '/rpc/owner_' and public.is_subscription_owner()) then return; end if;
  if not public.subscription_has_started() then
    raise sqlstate 'PT402' using message = 'SUBSCRIPTION_NOT_STARTED', detail = 'اشتراك الشركة يبدأ في التاريخ المتفق عليه';
  end if;
  if not public.subscription_is_current() then
    raise sqlstate 'PT402' using message = 'SUBSCRIPTION_EXPIRED', detail = 'انتهى اشتراك الشركة. تواصل مع المالك';
  end if;
  if not public.owner_runtime_available() then
    raise sqlstate 'PT503' using message = 'PROJECT_MAINTENANCE', detail = 'التطبيق متوقف مؤقتًا لتحديث البيانات أو استعادتها. أعد تسجيل الدخول بعد انتهاء العملية';
  end if;
end $$;

alter table public.customer_accounts enable row level security;
revoke all on public.customer_accounts from public, anon, authenticated;
revoke all on function naturecare_private.customer_name(text), naturecare_private.activate_customer_signup(),
  naturecare_private.is_customer_user(uuid), naturecare_private.refuse_customer_identity(),
  naturecare_private.refuse_business_customer() from public, anon, authenticated;
revoke all on function public.customer_otp_session(text, text) from public, anon, authenticated;
grant execute on function public.customer_otp_session(text, text) to service_role;
revoke all on function public.current_business_auth_id() from public, anon;
grant execute on function public.current_business_auth_id() to authenticated, service_role;
revoke all on function public.is_customer_session() from public, anon;
grant execute on function public.is_customer_session() to authenticated, service_role;
revoke all on function public.enforce_subscription_request() from public;
grant execute on function public.enforce_subscription_request() to anon, authenticated, service_role;

-- 6. The seller's store, the customer's link to it, and her addresses. Filled and read through functions only, from
-- phase 1 on; the browser roles have no direct access.
create table public.seller_stores (
  id uuid primary key default gen_random_uuid(),
  seller_auth_id uuid not null unique references auth.users(id) on delete cascade,
  -- Public and stable; never the phone (at least one letter).
  code text not null unique check (code ~ '^[A-Z0-9]{5,12}$' and code ~ '[A-Z]'),
  display_name text not null check (char_length(pg_catalog.btrim(display_name)) between 2 and 80),
  photo_path text,
  bio text not null default '' check (char_length(bio) <= 500),
  reply_hours jsonb not null default '{}' check (pg_catalog.jsonb_typeof(reply_hours) = 'object'),
  status text not null default 'draft' check (status in ('draft', 'active', 'paused')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);


create function naturecare_private.check_store_seller() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if not exists (select 1 from naturecare_private.staff_accounts a where a.user_id = new.seller_auth_id
      and a.role in ('marketer', 'supervisor'))
    or exists (select 1 from public.admins where auth_user_id = new.seller_auth_id)
    or exists (select 1 from public.captains where auth_user_id = new.seller_auth_id) then
    raise exception 'STORE_SELLER' using detail = 'المعرض لمسوّقة أو مشرفة فقط.';
  end if;
  return new;
end $$;
create trigger nc_store_seller before insert or update of seller_auth_id on public.seller_stores
  for each row execute function naturecare_private.check_store_seller();

create table public.customer_links (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customer_accounts(id) on delete cascade,
  store_id uuid not null references public.seller_stores(id),
  started_at timestamptz not null default now(),
  ended_at timestamptz,
  end_reason text check (end_reason in ('customer_request', 'transfer', 'store_closed', 'admin')),
  check ((ended_at is null) = (end_reason is null)),
  check (ended_at is null or ended_at >= started_at)
);
create unique index customer_links_active on public.customer_links(customer_id) where ended_at is null;
create index customer_links_store on public.customer_links(store_id) where ended_at is null;


-- A seller is never her own customer: her bonus and team goals must come from other people.
create function naturecare_private.check_customer_link() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.seller_stores st
      join naturecare_private.staff_accounts a on a.user_id = st.seller_auth_id
      join public.customer_accounts c on c.id = new.customer_id
      where st.id = new.store_id
        and public.canonical_syrian_mobile(a.phone, true, true) = public.canonical_syrian_mobile(c.phone, true, true)) then
    raise exception 'STORE_SELF' using detail = 'لا ترتبط البائعة بمعرضها كزبونة.';
  end if;
  return new;
end $$;
create trigger nc_customer_link before insert or update of customer_id, store_id on public.customer_links
  for each row execute function naturecare_private.check_customer_link();

create table public.customer_addresses (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customer_accounts(id) on delete cascade,
  label text not null default '' check (char_length(label) <= 40),
  province_id uuid not null references public.delivery_provinces(id),
  area_id uuid references public.delivery_areas(id),
  address text not null check (char_length(pg_catalog.btrim(address)) between 3 and 300),
  details text not null default '' check (char_length(details) <= 300),
  is_default boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index customer_addresses_customer on public.customer_addresses(customer_id);
create unique index customer_addresses_default on public.customer_addresses(customer_id) where is_default;

alter table public.seller_stores enable row level security;
alter table public.customer_links enable row level security;
alter table public.customer_addresses enable row level security;
-- Supabase grants the browser roles every new public table by default; these are reached through functions only.
revoke all on public.seller_stores, public.customer_links, public.customer_addresses from public, anon, authenticated;

-- Like every business table: stopped when the company's subscription lapses or the owner turns the runtime off.
do $$
declare t text;
begin
  foreach t in array array['customer_accounts', 'seller_stores', 'customer_links', 'customer_addresses'] loop
    execute format('create policy subscription_required on public.%I as restrictive for all to authenticated '
      'using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()))', t);
    execute format('create policy owner_runtime_required on public.%I as restrictive for all to authenticated '
      'using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()))', t);
  end loop;
end $$;

-- A console restore keeps these tables current (scripts/backup/operations.py, OPTIONAL_PRESERVE) while it rewinds
-- provinces and areas; this repair runs in replica mode before the restore validates foreign keys.
create function naturecare_private.customer_restore_repair() returns void
language plpgsql security definer set search_path = '' as $$
begin
  update public.customer_accounts c set province_id = null
  where c.province_id is not null and not exists (select 1 from public.delivery_provinces p where p.id = c.province_id);
  -- An address needs its province: without it the address goes; without its area it keeps the rest.
  delete from public.customer_addresses a
  where not exists (select 1 from public.delivery_provinces p where p.id = a.province_id);
  update public.customer_addresses a set area_id = null
  where a.area_id is not null and not exists (select 1 from public.delivery_areas r where r.id = a.area_id);
end $$;
revoke all on function naturecare_private.customer_restore_repair() from public, anon, authenticated;

-- 7. The customer's own functions. The actor is the active customer account of the live session.
create function naturecare_private.customer_actor() returns uuid
language sql stable security definer set search_path = '' as $$
  select c.id from public.customer_accounts c
  join auth.sessions s on s.user_id = c.user_id
  where c.user_id = auth.uid() and c.status = 'active'
    and s.id = nullif(auth.jwt()->>'session_id', '')::uuid
    and (s.not_after is null or s.not_after > pg_catalog.now())
$$;

create function naturecare_private.customer_profile(p_customer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('name', c.name, 'phone', c.phone, 'province_id', c.province_id,
    'created_at', c.created_at)
  from public.customer_accounts c where c.id = p_customer
$$;

create function public.customer_me() returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.customer_profile(naturecare_private.customer_actor())
$$;

revoke all on function naturecare_private.customer_actor(), naturecare_private.customer_profile(uuid) from public, anon, authenticated;
revoke all on function public.customer_me() from public, anon;
grant execute on function public.customer_me() to authenticated, service_role;

create function public.customer_save_profile(p_name text, p_province uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.customer_actor();
  v_name text := naturecare_private.customer_name(p_name);
begin
  if me is null then raise exception 'CUSTOMER_REQUIRED' using errcode = '42501', detail = 'سجّل الدخول بحساب الزبون.'; end if;
  if v_name is null then raise exception 'الاسم من حرفين إلى 80 حرفاً.' using errcode = '22023'; end if;
  if p_province is not null and not exists (select 1 from public.delivery_provinces where id = p_province and active) then
    raise exception 'المحافظة غير متاحة.' using errcode = '22023';
  end if;
  update public.customer_accounts set name = v_name, province_id = p_province, updated_at = pg_catalog.now() where id = me;
  return naturecare_private.customer_profile(me);
end $$;

revoke all on function public.customer_save_profile(text, uuid) from public, anon;
grant execute on function public.customer_save_profile(text, uuid) to authenticated, service_role;
revoke all on function naturecare_private.check_store_seller() from public, anon, authenticated;
revoke all on function naturecare_private.check_customer_link() from public, anon, authenticated;
