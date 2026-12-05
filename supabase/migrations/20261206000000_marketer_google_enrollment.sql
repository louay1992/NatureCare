-- Google enrollment is available to a new self-registered marketer who opted in
-- and already has a NatureCare password. Membership still controls business access.
create function naturecare_private.pending_marketer_google_signup(p_user uuid) returns boolean
language sql stable set search_path = '' as $$
  select public.subscription_is_current() and exists (
    select 1
      from naturecare_private.staff_accounts a
      join auth.users u on u.id = a.user_id
      join public.marketer_memberships m on m.auth_user_id = a.user_id
      join public.sales_teams t on t.id = m.team_id and t.active
      where a.user_id = p_user and a.role = 'marketer' and a.created_by = a.user_id
        and m.status = 'pending'
        and u.raw_app_meta_data ->> 'nc_self_registration' = a.request_id::text
        and u.raw_app_meta_data -> 'nc_google_registration' = 'true'::jsonb
        and nullif(u.encrypted_password, '') is not null
        and (u.banned_until is null or u.banned_until <= now())
  )
$$;
revoke all on function naturecare_private.pending_marketer_google_signup(uuid) from public, anon, authenticated;

create or replace function naturecare_private.guard_google_identity() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.provider = 'google'
    and not exists (
      select 1 from public.marketer_memberships m where m.auth_user_id = new.user_id and m.status = 'approved'
    )
    and not naturecare_private.pending_marketer_google_signup(new.user_id)
  then
    raise exception 'google_marketers_only'
      using errcode = 'P0001', hint = 'يتطلب ربط Google حساب مسوّقة معتمدًا أو طلب تسجيل مع Google قيد المراجعة.';
  end if;
  return new;
end
$$;

-- Clients use this before showing signup and to check the signed-in user's own eligibility.
create function public.marketer_google_signup_status() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'available', public.subscription_is_current(),
    'eligible', public.owner_runtime_available()
      and naturecare_private.pending_marketer_google_signup(auth.uid())
  )
$$;
revoke all on function public.marketer_google_signup_status() from public, anon, authenticated;
grant execute on function public.marketer_google_signup_status() to anon, authenticated;

-- Keep the existing directory checks and payload. The extra identity data is only
-- returned to full administrators and is read from the current Google identity.
alter function public.admin_user_details(text, uuid) set schema naturecare_private;
revoke all on function naturecare_private.admin_user_details(text, uuid) from public, anon, authenticated;

create function public.admin_user_details(p_role text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  details jsonb := naturecare_private.admin_user_details(p_role, p_id);
  account_id uuid;
  linked boolean;
  linked_email text;
begin
  if p_role is distinct from 'marketer' or not public.is_admin() then
    return details;
  end if;

  account_id := (details ->> 'user_id')::uuid;
  select true, nullif(i.identity_data ->> 'email', '') into linked, linked_email
    from auth.identities i where i.user_id = account_id and i.provider = 'google'
    order by i.created_at desc limit 1;

  return details || jsonb_build_object(
    'google_signup', exists (
      select 1 from auth.users u where u.id = account_id
        and u.raw_app_meta_data -> 'nc_google_registration' = 'true'::jsonb
    ),
    'google_linked', coalesce(linked, false),
    'google_email', linked_email
  );
end
$$;
revoke all on function public.admin_user_details(text, uuid) from public, anon, authenticated;
grant execute on function public.admin_user_details(text, uuid) to authenticated;
