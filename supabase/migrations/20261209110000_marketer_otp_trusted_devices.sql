-- «تذكّري هذا الجهاز» (owner, 9 December 2026): after a code has verified a sign-in, the marketer may ask this device
-- to be remembered. The device keeps a random token (64 hex characters) in its secure storage; the database keeps only
-- its salted hash, bound to the account. While the remembered device has not expired (otp_settings.trust_ttl, 30 days
-- by default), its token verifies a new session of the same account without a code. A password reset forgets every
-- remembered device of the account, and an account keeps at most five (the oldest is forgotten).
-- The marketer-otp Edge Function calls these with the user and session it read from the caller's verified JWT.

alter table naturecare_private.otp_settings add column trust_ttl interval not null default interval '30 days'
  check (trust_ttl between interval '1 day' and interval '180 days');

create table naturecare_private.otp_trusted_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  token_hash text not null unique,
  created_at timestamptz not null default now(),
  last_used_at timestamptz,
  expires_at timestamptz not null
);
create index otp_trusted_devices_user on naturecare_private.otp_trusted_devices(user_id, created_at desc);
alter table naturecare_private.otp_trusted_devices enable row level security;

-- Remember this device: only from a live session that has already passed the code.
create function public.marketer_otp_remember(p_user uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cfg naturecare_private.otp_settings;
  token text;
begin
  select * into cfg from naturecare_private.otp_settings where id;
  if not naturecare_private.otp_live_session(p_user, p_session) or naturecare_private.otp_sales_phone(p_user) is null
    or not exists (select 1 from naturecare_private.otp_verified_sessions v where v.session_id = p_session and v.user_id = p_user)
  then return pg_catalog.jsonb_build_object('ok', false, 'code', 'auth'); end if;
  token := pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '') || pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '');
  delete from naturecare_private.otp_trusted_devices where user_id = p_user and expires_at <= pg_catalog.now();
  insert into naturecare_private.otp_trusted_devices(user_id, token_hash, expires_at)
  values (p_user, naturecare_private.otp_hash(token), pg_catalog.now() + cfg.trust_ttl);
  delete from naturecare_private.otp_trusted_devices where id in (
    select id from naturecare_private.otp_trusted_devices where user_id = p_user order by created_at desc, id offset 5);
  return pg_catalog.jsonb_build_object('ok', true, 'token', token,
    'days', pg_catalog.ceil(extract(epoch from cfg.trust_ttl) / 86400)::int);
end $$;

-- A remembered device signs in again: its token verifies this new session of the same account.
create function public.marketer_otp_trust(p_token text, p_user uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare device naturecare_private.otp_trusted_devices;
begin
  if not naturecare_private.otp_live_session(p_user, p_session) then return pg_catalog.jsonb_build_object('ok', false, 'code', 'auth'); end if;
  if coalesce(p_token, '') !~ '^[0-9a-f]{64}$' or naturecare_private.otp_sales_phone(p_user) is null then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  select * into device from naturecare_private.otp_trusted_devices
  where token_hash = naturecare_private.otp_hash(p_token) and user_id = p_user and expires_at > pg_catalog.now() for update;
  if not found then return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  update naturecare_private.otp_trusted_devices set last_used_at = pg_catalog.now() where id = device.id;
  insert into naturecare_private.otp_verified_sessions(session_id, user_id) values (p_session, p_user)
  on conflict (session_id) do nothing;
  return pg_catalog.jsonb_build_object('ok', true);
end $$;

-- A password reset also forgets the remembered devices (the rest as in 20261209100000_marketer_otp.sql).
create or replace function public.marketer_otp_reset_done(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare revoked boolean := false;
begin
  if naturecare_private.otp_sales_phone(p_user) is null then return pg_catalog.jsonb_build_object('ok', false, 'code', 'unknown'); end if;
  update naturecare_private.access_recoveries set changed_at = pg_catalog.now()
  where user_id = p_user and outcome = 'issued' and changed_at is null;
  delete from naturecare_private.otp_trusted_devices where user_id = p_user;
  begin
    delete from auth.sessions where user_id = p_user;
    revoked := true;
  exception when insufficient_privilege then revoked := false;
  end;
  return pg_catalog.jsonb_build_object('ok', true, 'sessions_revoked', revoked);
end $$;

revoke all on function public.marketer_otp_remember(uuid, uuid), public.marketer_otp_trust(text, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.marketer_otp_remember(uuid, uuid), public.marketer_otp_trust(text, uuid, uuid) to service_role;
