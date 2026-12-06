-- A scoped staff RPC can read ordinary user details. The Google identity
-- is reserved for the explicit full administrative role.
create or replace function public.admin_user_details(p_role text, p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  details jsonb := naturecare_private.admin_user_details(p_role, p_id);
  account_id uuid;
  linked boolean;
  linked_email text;
begin
  if p_role is distinct from 'marketer' or (public.my_access() ->> 'role') is distinct from 'full' then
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
