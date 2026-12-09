-- One-time codes for the marketer app (sales accounts that sign in as <phone>@sales.naturecare.local), at three
-- moments: the last step of self-registration, two-factor at every new session (password, Google, anything), and
-- forgot password -> verify the phone -> set a new password.
--
-- No SMS or WhatsApp provider is connected yet. The provider setting defaults to 'fixed', whose code is always the
-- fixed code (123456) and which the server may show to the app as a demo code. A real provider ('sms', 'whatsapp')
-- gets six random digits per send; the database returns the plain code to the service role only, and the
-- marketer-otp Edge Function sends it. Only a salted hash of each code and ticket is kept.
--
-- Enforcement: current_business_auth_id() answers null for a sales account's session until that session is in
-- otp_verified_sessions, so every business RPC and policy refuses an unverified session without its own check.
-- Captains (staff role 'captain', @captain.local) and console administrators are unaffected.

create table naturecare_private.otp_settings (
  id boolean primary key default true check (id),
  provider text not null default 'fixed' check (provider in ('fixed', 'sms', 'whatsapp')),
  fixed_code text not null default '123456' check (fixed_code ~ '^[0-9]{6}$'),
  code_ttl interval not null default interval '300 seconds',
  resend_after interval not null default interval '30 seconds',
  max_attempts integer not null default 5 check (max_attempts between 1 and 20),
  max_sends integer not null default 5 check (max_sends between 1 and 20),
  ticket_ttl interval not null default interval '15 minutes',
  phone_hourly integer not null default 5 check (phone_hourly between 1 and 1000),
  client_hourly integer not null default 20 check (client_hourly between 1 and 10000)
);
insert into naturecare_private.otp_settings default values;

create table naturecare_private.otp_challenges (
  id uuid primary key default gen_random_uuid(),
  purpose text not null check (purpose in ('register', 'login', 'reset')),
  phone text not null check (phone ~ '^09[0-9]{8}$'),
  user_id uuid references auth.users(id) on delete cascade,
  session_id uuid references auth.sessions(id) on delete cascade,
  code_hash text not null,
  channel text not null check (channel in ('sms', 'whatsapp')),
  client_key text not null check (length(client_key) between 16 and 128),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  attempts integer not null default 0,
  sends integer not null default 1,
  last_sent_at timestamptz not null default now(),
  verified_at timestamptz,
  ticket_hash text unique,
  ticket_expires_at timestamptz,
  used_at timestamptz,
  claimed_at timestamptz,
  check ((purpose = 'register') = (user_id is null)),
  check ((purpose = 'login') = (session_id is not null))
);
create index otp_challenges_phone on naturecare_private.otp_challenges(phone, created_at desc);
create index otp_challenges_client on naturecare_private.otp_challenges(client_key, created_at desc);
create index otp_challenges_user on naturecare_private.otp_challenges(user_id);
create index otp_challenges_session on naturecare_private.otp_challenges(session_id);

create table naturecare_private.otp_verified_sessions (
  session_id uuid primary key references auth.sessions(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  verified_at timestamptz not null default now(),
  challenge_id uuid references naturecare_private.otp_challenges(id) on delete set null
);
create index otp_verified_sessions_user on naturecare_private.otp_verified_sessions(user_id);
create index otp_verified_sessions_challenge on naturecare_private.otp_verified_sessions(challenge_id);

alter table naturecare_private.otp_settings enable row level security;
alter table naturecare_private.otp_challenges enable row level security;
alter table naturecare_private.otp_verified_sessions enable row level security;
revoke all on naturecare_private.otp_settings, naturecare_private.otp_challenges,
  naturecare_private.otp_verified_sessions from public, anon, authenticated;

-- Sessions already open when this runs were signed in before the second step existed: they stay signed in (and
-- data restored or seeded before this migration keeps working). Every session opened from now on needs a code.
insert into naturecare_private.otp_verified_sessions(session_id, user_id)
select s.id, s.user_id from auth.sessions s
join naturecare_private.staff_accounts a on a.user_id = s.user_id and a.role <> 'captain'
on conflict do nothing;

-- A sales-app account: a staff profile that is not a captain, and not a console administrator or captain record.
create function naturecare_private.otp_sales_phone(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select a.phone from naturecare_private.staff_accounts a
  where a.user_id = p_user and a.role in ('marketer', 'supervisor', 'manager', 'deputy')
    and not exists (select 1 from public.admins d where d.auth_user_id = p_user)
    and not exists (select 1 from public.captains c where c.auth_user_id = p_user)
$$;

create function naturecare_private.otp_mask(p_phone text) returns text
language sql immutable set search_path = '' as $$
  select case when p_phone is null then null else pg_catalog.left(p_phone, 2) || '•• ••• ' || pg_catalog.right(p_phone, 3) end
$$;

create function naturecare_private.otp_hash(p_value text) returns text
language sql immutable set search_path = '' as $$
  select pg_catalog.encode(pg_catalog.sha256(pg_catalog.convert_to(p_value, 'UTF8')), 'hex')
$$;

create function naturecare_private.otp_live_session(p_user uuid, p_session uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is not null and p_session is not null and exists (
    select 1 from auth.sessions s where s.id = p_session and s.user_id = p_user
      and (s.not_after is null or s.not_after > pg_catalog.now()))
$$;

-- Six digits from the strong random source behind gen_random_uuid() (the first 32 bits of a v4 UUID are random).
create function naturecare_private.otp_new_code(p_settings naturecare_private.otp_settings) returns text
language sql volatile set search_path = '' as $$
  select case when p_settings.provider = 'fixed' then p_settings.fixed_code
    else pg_catalog.lpad((('x' || pg_catalog.left(pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', ''), 8))::bit(32)::bigint
      % 1000000)::text, 6, '0') end
$$;

create function naturecare_private.otp_reply(p_challenge naturecare_private.otp_challenges,
  p_settings naturecare_private.otp_settings, p_code text) returns jsonb
language sql stable set search_path = '' as $$
  select pg_catalog.jsonb_build_object('ok', true, 'challenge', p_challenge.id, 'phone', naturecare_private.otp_mask(p_challenge.phone),
    'to', p_challenge.phone, 'channel', p_challenge.channel, 'provider', p_settings.provider, 'code', p_code, 'purpose', p_challenge.purpose,
    'expires_in', pg_catalog.ceil(extract(epoch from p_challenge.expires_at - pg_catalog.now()))::int,
    'resend_in', pg_catalog.ceil(extract(epoch from p_settings.resend_after))::int)
$$;

-- Start a challenge. register/reset take the phone (no session yet); login takes the user and session the Edge
-- Function read from the caller's verified JWT and finds the phone itself. Errors are returned, not raised, so the
-- rate-limit history survives.
create function public.marketer_otp_start(p_purpose text, p_phone text, p_user uuid, p_session uuid, p_client text)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cfg naturecare_private.otp_settings;
  v_phone text := pg_catalog.btrim(coalesce(p_phone, ''));
  v_user uuid;
  v_session uuid;
  code text;
  ch naturecare_private.otp_challenges;
begin
  if p_client is null or length(p_client) not between 16 and 128 then raise exception 'client key required'; end if;
  select * into cfg from naturecare_private.otp_settings where id;
  if p_purpose = 'login' then
    if not naturecare_private.otp_live_session(p_user, p_session) then
      return pg_catalog.jsonb_build_object('ok', false, 'code', 'auth');
    end if;
    v_phone := naturecare_private.otp_sales_phone(p_user);
    if v_phone is null then return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid'); end if;
    v_user := p_user; v_session := p_session;
  elsif p_purpose in ('register', 'reset') then
    if v_phone !~ '^09[0-9]{8}$' then return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid'); end if;
    if p_purpose = 'register' then
      if exists (select 1 from naturecare_private.staff_accounts where phone = v_phone)
        or exists (select 1 from public.captains c where c.phone = v_phone or c.email = v_phone || '@captain.local')
        or exists (select 1 from auth.users u where pg_catalog.lower(u.email) in (v_phone || '@sales.naturecare.local', v_phone || '@captain.local'))
      then return pg_catalog.jsonb_build_object('ok', false, 'code', 'registered'); end if;
    else
      select a.user_id into v_user from naturecare_private.staff_accounts a where a.phone = v_phone;
      if v_user is null or naturecare_private.otp_sales_phone(v_user) is null then
        return pg_catalog.jsonb_build_object('ok', false, 'code', 'unknown');
      end if;
    end if;
  else
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid');
  end if;

  perform pg_catalog.pg_advisory_xact_lock(61372, 9);
  delete from naturecare_private.otp_challenges where created_at < pg_catalog.now() - interval '2 days';
  if (select count(*) from naturecare_private.otp_challenges where phone = v_phone and created_at > pg_catalog.now() - interval '1 hour') >= cfg.phone_hourly
    or (select count(*) from naturecare_private.otp_challenges where client_key = p_client and created_at > pg_catalog.now() - interval '1 hour') >= cfg.client_hourly
  then return pg_catalog.jsonb_build_object('ok', false, 'code', 'limit'); end if;

  -- A new code closes the earlier open ones for the same phone and purpose.
  update naturecare_private.otp_challenges set expires_at = least(expires_at, pg_catalog.now())
  where phone = v_phone and purpose = p_purpose and verified_at is null and expires_at > pg_catalog.now();

  code := naturecare_private.otp_new_code(cfg);
  insert into naturecare_private.otp_challenges(purpose, phone, user_id, session_id, code_hash, channel, client_key, expires_at)
  values (p_purpose, v_phone, v_user, v_session, '', case when cfg.provider = 'whatsapp' then 'whatsapp' else 'sms' end,
    p_client, pg_catalog.now() + cfg.code_ttl)
  returning * into ch;
  update naturecare_private.otp_challenges set code_hash = naturecare_private.otp_hash(ch.id::text || code) where id = ch.id;
  return naturecare_private.otp_reply(ch, cfg, code);
end $$;

-- A new code for the same challenge, after the resend wait and within the send limit. Login challenges need the
-- same user and session.
create function public.marketer_otp_resend(p_challenge uuid, p_user uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cfg naturecare_private.otp_settings;
  ch naturecare_private.otp_challenges;
  code text;
  wait_for interval;
begin
  select * into cfg from naturecare_private.otp_settings where id;
  select * into ch from naturecare_private.otp_challenges where id = p_challenge for update;
  if not found or ch.verified_at is not null then return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  if ch.purpose = 'login' and (ch.user_id is distinct from p_user or ch.session_id is distinct from p_session
    or not naturecare_private.otp_live_session(p_user, p_session)) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'auth');
  end if;
  wait_for := ch.last_sent_at + cfg.resend_after - pg_catalog.now();
  if wait_for > interval '0' then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'wait', 'resend_in', pg_catalog.ceil(extract(epoch from wait_for))::int);
  end if;
  if ch.sends >= cfg.max_sends then return pg_catalog.jsonb_build_object('ok', false, 'code', 'limit'); end if;
  code := naturecare_private.otp_new_code(cfg);
  update naturecare_private.otp_challenges set code_hash = naturecare_private.otp_hash(ch.id::text || code), attempts = 0,
    sends = sends + 1, last_sent_at = pg_catalog.now(), expires_at = pg_catalog.now() + cfg.code_ttl,
    channel = case when cfg.provider = 'whatsapp' then 'whatsapp' else 'sms' end
  where id = ch.id returning * into ch;
  return naturecare_private.otp_reply(ch, cfg, code);
end $$;

-- Check a code. Login: the session becomes verified. Register/reset: a one-time ticket (only its hash is kept).
create function public.marketer_otp_verify(p_challenge uuid, p_code text, p_user uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cfg naturecare_private.otp_settings;
  ch naturecare_private.otp_challenges;
  ticket text;
begin
  select * into cfg from naturecare_private.otp_settings where id;
  select * into ch from naturecare_private.otp_challenges where id = p_challenge for update;
  if not found or ch.verified_at is not null then return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  if ch.purpose = 'login' and (ch.user_id is distinct from p_user or ch.session_id is distinct from p_session
    or not naturecare_private.otp_live_session(p_user, p_session)) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'auth');
  end if;
  if ch.attempts >= cfg.max_attempts then return pg_catalog.jsonb_build_object('ok', false, 'code', 'locked'); end if;
  if ch.expires_at <= pg_catalog.now() then return pg_catalog.jsonb_build_object('ok', false, 'code', 'expired'); end if;
  if coalesce(p_code, '') !~ '^[0-9]{6}$' or naturecare_private.otp_hash(ch.id::text || p_code) <> ch.code_hash then
    update naturecare_private.otp_challenges set attempts = attempts + 1 where id = ch.id returning * into ch;
    if ch.attempts >= cfg.max_attempts then return pg_catalog.jsonb_build_object('ok', false, 'code', 'locked'); end if;
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'mismatch', 'left', cfg.max_attempts - ch.attempts);
  end if;
  if ch.purpose = 'login' then
    update naturecare_private.otp_challenges set verified_at = pg_catalog.now() where id = ch.id;
    insert into naturecare_private.otp_verified_sessions(session_id, user_id, challenge_id) values (ch.session_id, ch.user_id, ch.id)
    on conflict (session_id) do nothing;
    return pg_catalog.jsonb_build_object('ok', true);
  end if;
  ticket := pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '') || pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '');
  update naturecare_private.otp_challenges set verified_at = pg_catalog.now(), ticket_hash = naturecare_private.otp_hash(ticket),
    ticket_expires_at = pg_catalog.now() + cfg.ticket_ttl
  where id = ch.id;
  return pg_catalog.jsonb_build_object('ok', true, 'ticket', ticket);
end $$;

-- Is this ticket good for this purpose (and phone, when given)? Nothing changes.
create function public.marketer_otp_ticket_check(p_ticket text, p_purpose text, p_phone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare ch naturecare_private.otp_challenges;
begin
  select * into ch from naturecare_private.otp_challenges where ticket_hash = naturecare_private.otp_hash(coalesce(p_ticket, ''));
  if not found or ch.purpose is distinct from p_purpose or ch.used_at is not null
    or (p_phone is not null and ch.phone <> pg_catalog.btrim(p_phone)) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if ch.ticket_expires_at <= pg_catalog.now() then return pg_catalog.jsonb_build_object('ok', false, 'code', 'expired'); end if;
  return pg_catalog.jsonb_build_object('ok', true, 'challenge', ch.id, 'phone', ch.phone, 'user_id', ch.user_id);
end $$;

-- Spend the ticket once (atomically). Returns the account it belongs to.
create function public.marketer_otp_ticket_use(p_ticket text, p_purpose text, p_phone text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  checked jsonb := public.marketer_otp_ticket_check(p_ticket, p_purpose, p_phone);
  ch naturecare_private.otp_challenges;
begin
  if not (checked->>'ok')::boolean then return checked; end if;
  update naturecare_private.otp_challenges set used_at = pg_catalog.now()
  where id = (checked->>'challenge')::uuid and used_at is null returning * into ch;
  if not found then return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid'); end if;
  return pg_catalog.jsonb_build_object('ok', true, 'challenge', ch.id, 'phone', ch.phone, 'user_id', ch.user_id);
end $$;

-- Give a spent ticket back when the step it paid for failed (the password could not be set), before it is claimed.
create function public.marketer_otp_ticket_release(p_ticket text) returns void
language sql security definer set search_path = '' as $$
  update naturecare_private.otp_challenges set used_at = null
  where ticket_hash = naturecare_private.otp_hash(coalesce(p_ticket, '')) and claimed_at is null
$$;

-- After a reset: sign the account out everywhere and clear the temporary-password flag of an access recovery.
create function public.marketer_otp_reset_done(p_user uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare revoked boolean := false;
begin
  if naturecare_private.otp_sales_phone(p_user) is null then return pg_catalog.jsonb_build_object('ok', false, 'code', 'unknown'); end if;
  update naturecare_private.access_recoveries set changed_at = pg_catalog.now()
  where user_id = p_user and outcome = 'issued' and changed_at is null;
  begin
    delete from auth.sessions where user_id = p_user;
    revoked := true;
  exception when insufficient_privilege then revoked := false;
  end;
  return pg_catalog.jsonb_build_object('ok', true, 'sessions_revoked', revoked);
end $$;

-- Right after registering or resetting, the new session claims the spent ticket instead of a second code: the
-- ticket must be used, unclaimed, recent, and for this account's phone.
create function public.marketer_otp_claim(p_ticket text, p_user uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cfg naturecare_private.otp_settings;
  ch naturecare_private.otp_challenges;
begin
  select * into cfg from naturecare_private.otp_settings where id;
  if not naturecare_private.otp_live_session(p_user, p_session) then return pg_catalog.jsonb_build_object('ok', false, 'code', 'auth'); end if;
  select * into ch from naturecare_private.otp_challenges where ticket_hash = naturecare_private.otp_hash(coalesce(p_ticket, '')) for update;
  if not found or ch.purpose not in ('register', 'reset') or ch.used_at is null or ch.claimed_at is not null
    or ch.used_at + cfg.ticket_ttl <= pg_catalog.now() or ch.phone is distinct from naturecare_private.otp_sales_phone(p_user) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  update naturecare_private.otp_challenges set claimed_at = pg_catalog.now() where id = ch.id;
  insert into naturecare_private.otp_verified_sessions(session_id, user_id, challenge_id) values (p_session, p_user, ch.id)
  on conflict (session_id) do nothing;
  return pg_catalog.jsonb_build_object('ok', true);
end $$;

-- For the Edge Function: who is this caller, and which live session? PostgREST has verified the JWT signature.
create function public.marketer_otp_session() returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('user_id', s.user_id, 'session_id', s.id) from auth.sessions s
  where s.id = nullif(auth.jwt()->>'session_id', '')::uuid and s.user_id = auth.uid()
    and (s.not_after is null or s.not_after > pg_catalog.now())
$$;

-- For the app: does the current session still need a code? (Not via current_business_auth_id, which is null then.)
create function public.marketer_session_check() returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'otp_required', p.phone is not null and not exists (
      select 1 from naturecare_private.otp_verified_sessions v
      where v.session_id = nullif(auth.jwt()->>'session_id', '')::uuid and v.user_id = auth.uid()),
    'phone', naturecare_private.otp_mask(p.phone))
  from (select naturecare_private.otp_sales_phone(auth.uid()) as phone) p
$$;

-- The business identity of the request: the live session's user, and for sales-app accounts only once that session
-- has passed the code. Both extra checks are primary-key lookups.
create or replace function public.current_business_auth_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.user_id from auth.sessions s
  where s.id = nullif(auth.jwt()->>'session_id', '')::uuid and s.user_id = auth.uid()
    and (s.not_after is null or s.not_after > pg_catalog.now())
    and (exists (select 1 from naturecare_private.otp_verified_sessions v where v.session_id = s.id and v.user_id = s.user_id)
      or naturecare_private.otp_sales_phone(s.user_id) is null)
$$;

revoke all on function naturecare_private.otp_sales_phone(uuid), naturecare_private.otp_mask(text), naturecare_private.otp_hash(text),
  naturecare_private.otp_live_session(uuid, uuid), naturecare_private.otp_new_code(naturecare_private.otp_settings),
  naturecare_private.otp_reply(naturecare_private.otp_challenges, naturecare_private.otp_settings, text)
  from public, anon, authenticated;
revoke all on function public.marketer_otp_start(text, text, uuid, uuid, text), public.marketer_otp_resend(uuid, uuid, uuid),
  public.marketer_otp_verify(uuid, text, uuid, uuid), public.marketer_otp_ticket_check(text, text, text),
  public.marketer_otp_ticket_use(text, text, text), public.marketer_otp_ticket_release(text),
  public.marketer_otp_reset_done(uuid), public.marketer_otp_claim(text, uuid, uuid)
  from public, anon, authenticated;
grant execute on function public.marketer_otp_start(text, text, uuid, uuid, text), public.marketer_otp_resend(uuid, uuid, uuid),
  public.marketer_otp_verify(uuid, text, uuid, uuid), public.marketer_otp_ticket_check(text, text, text),
  public.marketer_otp_ticket_use(text, text, text), public.marketer_otp_ticket_release(text),
  public.marketer_otp_reset_done(uuid), public.marketer_otp_claim(text, uuid, uuid)
  to service_role;
revoke all on function public.marketer_otp_session(), public.marketer_session_check() from public, anon;
grant execute on function public.marketer_otp_session(), public.marketer_session_check() to authenticated, service_role;
revoke all on function public.current_business_auth_id() from public, anon;
grant execute on function public.current_business_auth_id() to authenticated, service_role;
