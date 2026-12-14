begin;
set local lock_timeout = '5s';

-- The owner authorizes a specific test client across accounts. Never switch
-- otp_settings.provider to 'fixed': that provider also exposes a demo code.
create table naturecare_private.otp_test_window (
  singleton boolean primary key default true check (singleton),
  revision integer not null default 0,
  window_id uuid,
  device_tag text,
  pin_hash text,
  ends_at timestamptz,
  actor uuid,
  check ((window_id is null and device_tag is null and pin_hash is null and ends_at is null and actor is null)
      or (window_id is not null and device_tag is not null and pin_hash is not null and ends_at is not null and actor is not null))
);
alter table naturecare_private.otp_test_window enable row level security;
revoke all on naturecare_private.otp_test_window from public, anon, authenticated, service_role;
insert into naturecare_private.otp_test_window default values;

alter table naturecare_private.otp_challenges add column test_window uuid,
  add constraint otp_test_no_reset check (test_window is null or purpose in ('register','login'));
alter table naturecare_private.otp_verified_sessions add column test_window uuid;

-- Even a previously verified test session must reverify through Rasel after stop/expiry.
create function naturecare_private.otp_test_active(p_window uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from naturecare_private.otp_test_window w
    join public.subscription_owners o on o.user_id = w.actor and o.active
    where w.window_id = p_window and w.ends_at > pg_catalog.statement_timestamp()
  )
$$;
revoke all on function naturecare_private.otp_test_active(uuid) from public, anon, authenticated, service_role;

create function public.owner_otp_window() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare w naturecare_private.otp_test_window;
begin
  if not coalesce(public.is_admin() and public.is_subscription_owner(),false) then
    raise sqlstate 'PT403' using message = 'OWNER_ONLY';
  end if;
  select * into strict w from naturecare_private.otp_test_window;
  return pg_catalog.jsonb_build_object('revision',w.revision,'checked_at',pg_catalog.statement_timestamp(),
    'provider',(select provider from naturecare_private.otp_settings where id),
    'ends_at',case when naturecare_private.otp_test_active(w.window_id) then w.ends_at end);
end $$;

create function public.owner_set_otp_window(p_revision integer, p_minutes integer, p_device_tag text, p_pin text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare w naturecare_private.otp_test_window; wid uuid; deadline timestamptz;
begin
  perform owner_private.require_owner_mfa();
  if not coalesce(public.is_admin(),false) then raise sqlstate 'PT403' using message = 'OWNER_ONLY'; end if;
  select * into strict w from naturecare_private.otp_test_window where singleton for update;
  if w.revision is distinct from p_revision then raise sqlstate 'PT409' using message = 'OTP_WINDOW_CHANGED'; end if;
  if p_minutes = 0 and p_pin is null and p_device_tag is null then
    update naturecare_private.otp_test_window set revision=revision+1,window_id=null,
      pin_hash=null,device_tag=null,ends_at=null,actor=null where singleton;
  elsif p_minutes in (5,15,30) and p_pin ~ '^[0-9]{6}$' and p_device_tag ~ '^[a-f0-9]{20}$' then
    wid := pg_catalog.gen_random_uuid();
    deadline := pg_catalog.clock_timestamp() + pg_catalog.make_interval(mins => p_minutes);
    update naturecare_private.otp_test_window set revision=revision+1,window_id=wid,
      pin_hash=naturecare_private.otp_hash(wid::text || p_pin),device_tag=p_device_tag,
      ends_at=deadline,actor=auth.uid() where singleton;
  else
    raise sqlstate 'PT400' using message = 'OTP_WINDOW_INPUT';
  end if;
  insert into owner_private.admin_audit(actor_id,action,email,new_value)
  values(auth.uid(),case when wid is null then 'otp_test_stopped' else 'otp_test_started' end,
    coalesce(auth.jwt()->>'email',''),pg_catalog.jsonb_build_object('minutes',p_minutes,'ends_at',deadline,'revision',w.revision+1));
  return public.owner_otp_window();
end $$;
revoke all on function public.owner_otp_window(),public.owner_set_otp_window(integer,integer,text,text) from public, anon;
grant execute on function public.owner_otp_window(),public.owner_set_otp_window(integer,integer,text,text) to authenticated;

-- Only the fingerprint is displayed. The proof stays in the client process.
-- Reuse the normal validation, rate limits, phone uniqueness and live login binding.
create function public.marketer_otp_test_start(p_device text, p_purpose text, p_phone text, p_user uuid, p_session uuid, p_client text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare w naturecare_private.otp_test_window; r jsonb; ch naturecare_private.otp_challenges;
begin
  if p_purpose is null or p_purpose not in ('register','login') or p_device is null or p_device !~ '^[a-f0-9]{64}$' then
    return '{"ok":false,"code":"invalid"}'::jsonb;
  end if;
  select * into w from naturecare_private.otp_test_window where singleton
    and device_tag=pg_catalog.left(naturecare_private.otp_hash(p_device),20) for share;
  if not found or not naturecare_private.otp_test_active(w.window_id) then
    return '{"ok":false,"code":"test_inactive"}'::jsonb;
  end if;
  r := public.marketer_otp_start(p_purpose,p_phone,p_user,p_session,p_client);
  if r->>'ok' is distinct from 'true' then return r; end if;
  update naturecare_private.otp_challenges set test_window=w.window_id,code_hash=w.pin_hash,
    expires_at=least(expires_at,w.ends_at) where id=(r->>'challenge')::uuid returning * into strict ch;
  return pg_catalog.jsonb_build_object('ok',true,'challenge',ch.id,'phone',r->>'phone',
    'purpose',ch.purpose,'provider','owner_test','channel','owner_test','resend_in',r->'resend_in',
    'expires_in',greatest(0,pg_catalog.ceil(extract(epoch from ch.expires_at-pg_catalog.clock_timestamp()))::int));
end $$;
revoke all on function public.marketer_otp_test_start(text,text,text,uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.marketer_otp_test_start(text,text,text,uuid,uuid,text) to service_role;

create or replace function public.marketer_otp_resend(p_challenge uuid, p_user uuid, p_session uuid) returns jsonb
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
  if ch.test_window is not null then
    if not naturecare_private.otp_test_active(ch.test_window) then
      return '{"ok":false,"code":"expired"}'::jsonb;
    end if;
    update naturecare_private.otp_challenges set sends=sends+1,last_sent_at=pg_catalog.now(),
      expires_at=least(pg_catalog.now()+cfg.code_ttl,(select ends_at from naturecare_private.otp_test_window where singleton))
      where id=ch.id returning * into ch;
    return pg_catalog.jsonb_build_object('ok',true,'challenge',ch.id,'phone',naturecare_private.otp_mask(ch.phone),
      'purpose',ch.purpose,'provider','owner_test','channel','owner_test',
      'resend_in',pg_catalog.ceil(extract(epoch from cfg.resend_after))::int,
      'expires_in',greatest(0,pg_catalog.ceil(extract(epoch from ch.expires_at-pg_catalog.clock_timestamp()))::int));
  end if;
  code := naturecare_private.otp_new_code(cfg);
  update naturecare_private.otp_challenges set code_hash = naturecare_private.otp_hash(ch.id::text || code), attempts = 0,
    sends = sends + 1, last_sent_at = pg_catalog.now(), expires_at = pg_catalog.now() + cfg.code_ttl,
    channel = case when cfg.provider = 'whatsapp' then 'whatsapp' else 'sms' end
  where id = ch.id returning * into ch;
  return naturecare_private.otp_reply(ch, cfg, code);
end $$;

create or replace function public.marketer_otp_verify(p_challenge uuid, p_code text, p_user uuid, p_session uuid) returns jsonb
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
  if ch.expires_at <= pg_catalog.clock_timestamp()
    or (ch.test_window is not null and not naturecare_private.otp_test_active(ch.test_window)) then return pg_catalog.jsonb_build_object('ok', false, 'code', 'expired'); end if;
  if coalesce(p_code, '') !~ '^[0-9]{6}$' or naturecare_private.otp_hash(coalesce(ch.test_window,ch.id)::text || p_code) <> ch.code_hash then
    update naturecare_private.otp_challenges set attempts = attempts + 1 where id = ch.id returning * into ch;
    if ch.attempts >= cfg.max_attempts then return pg_catalog.jsonb_build_object('ok', false, 'code', 'locked'); end if;
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'mismatch', 'left', cfg.max_attempts - ch.attempts);
  end if;
  if ch.purpose = 'login' then
    update naturecare_private.otp_challenges set verified_at = pg_catalog.now() where id = ch.id;
    insert into naturecare_private.otp_verified_sessions as old(session_id, user_id, challenge_id, test_window) values (ch.session_id, ch.user_id, ch.id,ch.test_window)
    on conflict (session_id) do update set test_window=excluded.test_window,challenge_id=excluded.challenge_id,verified_at=pg_catalog.now()
      where old.test_window is not null;
    return pg_catalog.jsonb_build_object('ok', true);
  end if;
  ticket := pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '') || pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '');
  update naturecare_private.otp_challenges set verified_at = pg_catalog.now(), ticket_hash = naturecare_private.otp_hash(ticket),
    ticket_expires_at = case when ch.test_window is not null then least(ch.expires_at,pg_catalog.now() + cfg.ticket_ttl) else pg_catalog.now() + cfg.ticket_ttl end
  where id = ch.id;
  return pg_catalog.jsonb_build_object('ok', true, 'ticket', ticket);
end $$;

create or replace function public.marketer_otp_ticket_check(p_ticket text, p_purpose text, p_phone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare ch naturecare_private.otp_challenges;
begin
  select * into ch from naturecare_private.otp_challenges where ticket_hash = naturecare_private.otp_hash(coalesce(p_ticket, ''));
  if not found or ch.purpose is distinct from p_purpose or ch.used_at is not null
    or (p_phone is not null and public.canonical_syrian_mobile(ch.phone,true) is distinct from public.canonical_syrian_mobile(p_phone,p_purpose = 'reset')) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  if ch.ticket_expires_at <= pg_catalog.now()
    or (ch.test_window is not null and not naturecare_private.otp_test_active(ch.test_window)) then return pg_catalog.jsonb_build_object('ok', false, 'code', 'expired'); end if;
  return pg_catalog.jsonb_build_object('ok', true, 'challenge', ch.id, 'phone', ch.phone, 'user_id', ch.user_id);
end $$;

create or replace function public.marketer_otp_claim(p_ticket text, p_user uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cfg naturecare_private.otp_settings;
  ch naturecare_private.otp_challenges;
begin
  select * into cfg from naturecare_private.otp_settings where id;
  if not naturecare_private.otp_live_session(p_user, p_session) then return pg_catalog.jsonb_build_object('ok', false, 'code', 'auth'); end if;
  select * into ch from naturecare_private.otp_challenges where ticket_hash = naturecare_private.otp_hash(coalesce(p_ticket, '')) for update;
  if not found or ch.purpose not in ('register', 'reset') or ch.used_at is null or ch.claimed_at is not null
    or (ch.test_window is not null and not naturecare_private.otp_test_active(ch.test_window))
    or ch.used_at + cfg.ticket_ttl <= pg_catalog.now() or ch.phone is distinct from naturecare_private.otp_sales_phone(p_user) then
    return pg_catalog.jsonb_build_object('ok', false, 'code', 'invalid');
  end if;
  update naturecare_private.otp_challenges set claimed_at = pg_catalog.now() where id = ch.id;
  insert into naturecare_private.otp_verified_sessions as old(session_id, user_id, challenge_id, test_window) values (p_session, p_user, ch.id,ch.test_window)
  on conflict (session_id) do update set test_window=excluded.test_window,challenge_id=excluded.challenge_id,verified_at=pg_catalog.now()
    where old.test_window is not null;
  return pg_catalog.jsonb_build_object('ok', true);
end $$;

create or replace function public.marketer_session_check() returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'otp_required', p.phone is not null and not exists (
      select 1 from naturecare_private.otp_verified_sessions v
      where v.session_id = nullif(auth.jwt()->>'session_id', '')::uuid and v.user_id = auth.uid()
        and (v.test_window is null or naturecare_private.otp_test_active(v.test_window))),
    'phone', naturecare_private.otp_mask(p.phone))
  from (select naturecare_private.otp_sales_phone(auth.uid()) as phone) p
$$;

create or replace function public.current_business_auth_id() returns uuid
language sql stable security definer set search_path = '' as $$
  select s.user_id from auth.sessions s
  where s.id = nullif(auth.jwt()->>'session_id', '')::uuid and s.user_id = auth.uid()
    and (s.not_after is null or s.not_after > pg_catalog.now())
    and (exists (select 1 from naturecare_private.otp_verified_sessions v where v.session_id = s.id and v.user_id = s.user_id
        and (v.test_window is null or naturecare_private.otp_test_active(v.test_window)))
      or naturecare_private.otp_sales_phone(s.user_id) is null)
    and not exists (select 1 from public.customer_accounts c where c.user_id = s.user_id)
$$;

create or replace function public.marketer_otp_remember(p_user uuid, p_session uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  cfg naturecare_private.otp_settings;
  token text;
begin
  -- One registration at a time for this account, including the cap enforcement.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('naturecare:otp-device:' || p_user::text, 0));
  select * into cfg from naturecare_private.otp_settings where id;
  if not naturecare_private.otp_live_session(p_user, p_session) or naturecare_private.otp_sales_phone(p_user) is null
    or not exists (select 1 from naturecare_private.otp_verified_sessions v where v.session_id = p_session and v.user_id = p_user and v.test_window is null)
  then return pg_catalog.jsonb_build_object('ok', false, 'code', 'auth'); end if;
  token := pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '') || pg_catalog.replace(pg_catalog.gen_random_uuid()::text, '-', '');
  delete from naturecare_private.otp_trusted_devices where user_id = p_user and expires_at <= pg_catalog.now();
  insert into naturecare_private.otp_trusted_devices(user_id, token_hash, expires_at)
  values (p_user, naturecare_private.otp_hash(token), pg_catalog.now() + cfg.trust_ttl);
  delete from naturecare_private.otp_trusted_devices where id in (
    select id from naturecare_private.otp_trusted_devices where user_id = p_user order by issued_sequence desc nulls last, created_at desc, id offset 5);
  return pg_catalog.jsonb_build_object('ok', true, 'token', token,
    'days', pg_catalog.ceil(extract(epoch from cfg.trust_ttl) / 86400)::int);
end $$;

create or replace function public.marketer_otp_trust(p_token text, p_user uuid, p_session uuid) returns jsonb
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
  insert into naturecare_private.otp_verified_sessions as old(session_id, user_id) values (p_session, p_user)
  on conflict (session_id) do update set test_window=null,challenge_id=null,verified_at=pg_catalog.now()
    where old.test_window is not null;
  return pg_catalog.jsonb_build_object('ok', true);
end $$;

commit;
