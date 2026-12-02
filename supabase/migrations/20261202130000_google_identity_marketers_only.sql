-- Google sign-in is for marketers only (docs/google-sign-in.ar.md).
--
-- Public sign-up is off, so an unknown Google account cannot create a user. But Supabase links a Google identity
-- automatically to an existing user whose confirmed email matches it. Marketer logins use synthetic
-- @sales.naturecare.local emails, so that can only ever match staff or owner accounts that use a real mailbox. This
-- guard refuses any Google identity for a user who is not an approved marketer, whether it was linked by hand
-- («حسابي ← ربط Google») or automatically, so a staff or owner account can never gain a Google login (and never
-- bypass its own sign-in path) through the marketer app.
begin;

create or replace function naturecare_private.guard_google_identity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.provider = 'google' and not exists (
    select 1 from public.marketer_memberships m where m.auth_user_id = new.user_id and m.status = 'approved'
  ) then
    raise exception 'google_marketers_only'
      using errcode = 'P0001', hint = 'الدخول بحساب Google متاح لحسابات المسوّقات المعتمدة فقط.';
  end if;
  return new;
end $$;

revoke all on function naturecare_private.guard_google_identity() from public, anon, authenticated;
grant execute on function naturecare_private.guard_google_identity() to supabase_auth_admin;

drop trigger if exists guard_google_identity on auth.identities;
create trigger guard_google_identity before insert or update of user_id, provider on auth.identities
  for each row execute function naturecare_private.guard_google_identity();

commit;
