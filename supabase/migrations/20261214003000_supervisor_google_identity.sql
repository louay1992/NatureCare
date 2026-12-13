-- NC355-GOOGLE-01: the supervisor app («مشرفة NatureCare») shares the Google sign-in of the marketer app. A Google identity
-- now also attaches to the supervisor of an active team, with or without a marketer membership. A team still waiting for
-- the administration (inactive) does not open it, and every other account stays refused, as before.
create or replace function naturecare_private.guard_google_identity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.provider = 'google'
    and not exists (
      select 1 from public.marketer_memberships m where m.auth_user_id = new.user_id and m.status = 'approved'
    )
    and not exists (
      select 1 from public.sales_teams t where t.supervisor_auth_id = new.user_id and t.active
    )
    and not naturecare_private.pending_marketer_google_signup(new.user_id)
  then
    raise exception 'google_marketers_only'
      using errcode = 'P0001',
            hint = 'يتطلب ربط Google حساب مسوّقة معتمدًا، أو مشرفة فريق فعّال، أو طلب تسجيل مع Google قيد المراجعة.';
  end if;
  return new;
end
$$;
revoke all on function naturecare_private.guard_google_identity() from public, anon, authenticated;
grant execute on function naturecare_private.guard_google_identity() to supabase_auth_admin;
