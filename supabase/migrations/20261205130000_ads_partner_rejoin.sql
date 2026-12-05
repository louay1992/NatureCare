-- A representative whose membership the owner revoked can be invited again. The member row is kept on revoke (the
-- auth account stays, and the row is keyed by it), so completing setup refused every later invite with "this account
-- is linked to another agency". A revoked row is now reactivated for the new invite's agency; an active or suspended
-- membership still refuses: a suspended representative returns only through the owner's restore.
create or replace function public.ads_partner_complete_setup() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.current_business_auth_id(); session uuid := nullif(auth.jwt()->>'session_id', '')::uuid;
  invite naturecare_private.ads_partner_invites := naturecare_private.ads_partner_setup_invite();
  password_hash text; partner naturecare_private.ads_partners;
begin
  if invite.id is null then raise exception 'لا توجد دعوة صالحة لهذا الحساب'; end if;
  perform 1 from naturecare_private.ads_partner_invites where id = invite.id and status = 'pending' for update;
  perform 1 from naturecare_private.ads_partner_members where user_id = actor for update;
  select u.encrypted_password into password_hash from auth.users u where u.id = actor;
  if not exists (select 1 from naturecare_private.ads_partner_setup_sessions s where s.invite_id = invite.id
      and s.session_id = session and s.requested_at = invite.verification_requested_at
      and s.password_version <> md5(coalesce(password_hash, ''))) then
    raise exception 'عيّن كلمة المرور الجديدة أولًا';
  end if;
  if naturecare_private.ads_partner_email_conflict(invite.email, invite.partner_id) is not null
      or exists (select 1 from naturecare_private.ads_partner_members m where m.user_id = actor and m.status <> 'revoked') then
    raise exception 'هذا الحساب مرتبط بجهة أو حساب آخر. تواصل مع NatureCare';
  end if;
  insert into naturecare_private.ads_partner_members(user_id, partner_id, email, invite_id)
    values (actor, invite.partner_id, invite.email, invite.id)
    on conflict (user_id) do update set partner_id = excluded.partner_id, email = excluded.email,
      invite_id = excluded.invite_id, status = 'active', updated_by = actor, updated_at = now();
  update naturecare_private.ads_partner_invites set status = 'accepted', auth_user_id = actor, updated_at = now()
    where id = invite.id;
  delete from naturecare_private.ads_partner_setup_sessions where invite_id = invite.id;
  delete from auth.sessions where user_id = actor and id <> session;
  select * into partner from naturecare_private.ads_partners where id = invite.partner_id;
  return jsonb_build_object('active', true, 'partner', jsonb_build_object('id', partner.id, 'name', partner.name));
end $$;
revoke all on function public.ads_partner_complete_setup() from public, anon, service_role;
grant execute on function public.ads_partner_complete_setup() to authenticated;
