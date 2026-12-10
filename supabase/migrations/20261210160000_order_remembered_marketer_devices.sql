begin;
set local lock_timeout = '5s';

-- Same-timestamp registrations and concurrent requests must retain the five most recently issued devices.
-- Rows already issued before this migration retain their original ordering and remain valid.
create sequence naturecare_private.otp_trusted_device_issued_seq;
alter table naturecare_private.otp_trusted_devices add column issued_sequence bigint;
alter sequence naturecare_private.otp_trusted_device_issued_seq
  owned by naturecare_private.otp_trusted_devices.issued_sequence;
alter table naturecare_private.otp_trusted_devices alter column issued_sequence
  set default nextval('naturecare_private.otp_trusted_device_issued_seq'::regclass);
revoke all on sequence naturecare_private.otp_trusted_device_issued_seq from public, anon, authenticated;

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
    or not exists (select 1 from naturecare_private.otp_verified_sessions v where v.session_id = p_session and v.user_id = p_user)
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

commit;
