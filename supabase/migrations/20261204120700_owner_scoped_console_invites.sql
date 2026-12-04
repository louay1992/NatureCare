begin;

-- Keep the scope on the service-only invitation record so the mailbox owner cannot change it at setup.
alter table public.subscription_admin_invites
  add column permissions text[],
  add constraint subscription_admin_invites_permissions_check check (
    permissions is null or permissions in (
      array['ads_operations'], array['ads_finance'], array['ads_operations', 'ads_finance']
    )
  );

create function public.reserve_scoped_subscription_admin_invite(
  p_owner uuid, p_email text, p_name text, p_permissions text[]
) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  em text := lower(btrim(p_email));
  approved_permissions text[];
  invitation public.subscription_admin_invites;
  reservation jsonb;
begin
  if not exists(select 1 from public.subscription_owners where user_id = p_owner and active) then
    raise exception 'غير مسموح: الدعوة لمالك النظام فقط';
  end if;
  if not public.subscription_is_current()
    or not exists(select 1 from owner_private.runtime_state where id and not maintenance) then
    raise sqlstate 'PT403' using message = 'الاشتراك غير متاح حالياً';
  end if;
  if p_permissions is null or pg_catalog.array_ndims(p_permissions) is distinct from 1
    or pg_catalog.cardinality(p_permissions) not between 1 and 2
    or exists (
      select 1 from pg_catalog.unnest(p_permissions) p
      where p is null or p not in ('ads_operations', 'ads_finance')
    )
    or pg_catalog.cardinality(p_permissions) <> (select count(distinct p) from pg_catalog.unnest(p_permissions) p) then
    raise sqlstate 'PT400' using message = 'اختر صلاحية واحدة أو أكثر من صلاحيات الإعلانات المتاحة';
  end if;
  select pg_catalog.array_agg(p order by p = 'ads_finance') into approved_permissions
  from pg_catalog.unnest(p_permissions) p;
  if em is null or char_length(em) > 254 or em !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$' then
    raise exception 'أدخل بريدًا إلكترونيًا صحيحًا';
  end if;

  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('owner-admin-accounts', 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('subscription-admin-invite:' || em, 0));
  if exists(select 1 from public.admins where lower(email) = em) then
    raise sqlstate 'PT409' using message = 'يوجد حساب إداري بهذا البريد';
  end if;
  select * into invitation from public.subscription_admin_invites where email = em for update;
  if found and (invitation.replaces_email is not null or invitation.permissions is distinct from approved_permissions) then
    raise sqlstate 'PT409' using message = 'توجد دعوة سابقة لهذا البريد بصلاحيات مختلفة أو لتغيير البريد';
  end if;

  reservation := public.reserve_subscription_admin_invite(p_owner, em, p_name);
  update public.subscription_admin_invites set permissions = approved_permissions where email = em;
  return reservation || pg_catalog.jsonb_build_object('permissions', approved_permissions);
end $$;

revoke all on function public.reserve_scoped_subscription_admin_invite(uuid, text, text, text[])
  from public, anon, authenticated;
grant execute on function public.reserve_scoped_subscription_admin_invite(uuid, text, text, text[])
  to service_role;

create or replace function public.complete_admin_setup() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  actor uuid := public.current_business_auth_id();
  setup_session uuid := nullif(auth.jwt()->>'session_id','')::uuid;
  em text;
  confirmed timestamptz;
  password_hash text;
  invitation public.subscription_admin_invites;
  replacement owner_private.email_changes;
  original public.admins;
begin
  if exists(select 1 from owner_private.runtime_state where maintenance) then
    raise exception 'انتظر انتهاء استعادة البيانات قبل تفعيل الحساب';
  end if;
  if actor is null then raise exception 'الدعوة تتطلب جلسة دخول فعالة وتأكيد البريد'; end if;
  select lower(u.email), u.email_confirmed_at, u.encrypted_password into em, confirmed, password_hash
  from auth.users u where u.id = actor;
  if em is null or confirmed is null or coalesce(password_hash,'') = ''
    or exists(select 1 from public.subscription_owners where user_id = actor) then
    raise exception 'يلزم تأكيد البريد وتعيين كلمة المرور لحساب المشترك';
  end if;
  if exists(select 1 from public.admins a where a.auth_user_id = actor) then
    return '{"active":true}'::jsonb;
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('owner-admin-accounts',0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('subscription-admin-invite:'||em,0));
  select * into invitation from public.subscription_admin_invites where email = em for update;
  if invitation.email is null or invitation.activated_at is not null or invitation.email_sent_at is null
    or not exists(select 1 from owner_private.admin_setup_sessions setup where setup.email = em
      and setup.session_id = setup_session and setup.invite_requested_at = invitation.send_requested_at
      and setup.password_version <> pg_catalog.md5(password_hash))
    or (invitation.auth_user_id is not null and invitation.auth_user_id <> actor)
    or not owner_private.session_proves_mailbox(invitation.send_requested_at)
    or not exists(select 1 from public.subscription_owners where user_id = invitation.approved_by and active)
    or exists(select 1 from public.captains where lower(email) = em or auth_user_id = actor) then
    raise exception 'الدعوة غير جاهزة أو لم تعد معتمدة. افتح رابط الدعوة الجديد وعيّن كلمة المرور';
  end if;
  if invitation.permissions is not null and not public.subscription_is_current() then
    raise exception 'الاشتراك غير متاح';
  end if;
  if invitation.replaces_email is not null then
    select * into replacement from owner_private.email_changes
    where new_email = em and old_email = invitation.replaces_email and status = 'pending' and actor_id = invitation.approved_by for update;
    if replacement.old_email is null then raise exception 'طلب تغيير البريد لم يعد معتمدًا'; end if;
    select * into original from public.admins where lower(email) = replacement.old_email for update;
    if replacement.was_admin and original.email is null then raise exception 'الحساب القديم أزيل؛ يلزم دعوة جديدة من المالك'; end if;
    if exists(select 1 from auth.users u join public.subscription_owners o on o.user_id = u.id where lower(u.email) = replacement.old_email) then
      raise exception 'حساب المالك محمي';
    end if;
    insert into public.admins(email,name,perms,auth_user_id) values(em,invitation.name,original.perms,actor);
    delete from public.admins where lower(email) = replacement.old_email;
    delete from public.subscription_admin_invites where email = replacement.old_email;
    update owner_private.email_changes set status = 'activated', activated_at = pg_catalog.now() where old_email = replacement.old_email;
    insert into owner_private.admin_audit(actor_id,action,email,new_value)
    values(replacement.actor_id,'email_changed',replacement.old_email,pg_catalog.jsonb_build_object('email',em));
  else
    insert into public.admins(email,name,perms,auth_user_id) values(em,invitation.name,invitation.permissions,actor)
    on conflict(email) do update set name = coalesce(excluded.name,public.admins.name), auth_user_id = actor
      where public.admins.auth_user_id is null and invitation.permissions is null;
    if not found then raise exception 'البريد مرتبط بهوية إدارية أخرى'; end if;
  end if;
  delete from auth.sessions where user_id = actor and id <> setup_session;
  delete from owner_private.admin_setup_sessions where email = em;
  update public.subscription_admin_invites set activated_at = pg_catalog.clock_timestamp(), auth_user_id = actor where email = em;
  return '{"active":true}'::jsonb;
end $$;

create or replace function public.owner_admin_invites() returns jsonb
language plpgsql stable security definer set search_path=public,owner_private,pg_temp as $$
begin
 if not is_subscription_owner() then raise exception 'غير مسموح'; end if;
 return (with ems as (select lower(email) email from admins union select email from subscription_admin_invites
  union select email from admin_audit where action='deleted' and status='cleanup_pending'),
 rows as(select ems.email,coalesce(a.name,i.name) as name,i.email_sent_at,i.send_requested_at,i.send_error,
  case when a.email is not null then 'active' when exists(select 1 from admin_audit x where x.email=ems.email and x.action='deleted' and x.status='cleanup_pending') then 'deleting'
   when i.send_error then 'failed' when i.email_sent_at is not null then 'pending' else 'sending' end status,
  a.email is not null as registered,
  case when scope.permissions is not null then 'staff' else 'full' end role,
  scope.permissions,
  exists(select 1 from auth.users u where lower(u.email)=ems.email and u.email_confirmed_at is not null) as email_confirmed,
  i.replaces_email,(select new_email from email_changes c where c.old_email=ems.email and c.status='pending') as pending_email
  from ems left join admins a on lower(a.email)=ems.email left join subscription_admin_invites i on i.email=ems.email
  left join admins original on lower(original.email)=i.replaces_email
  cross join lateral (select case
    when a.email is not null then a.perms
    when original.email is not null then original.perms
    else i.permissions end as permissions) scope
  where not exists(select 1 from auth.users u join subscription_owners o on o.user_id=u.id where lower(u.email)=ems.email))
 select coalesce(jsonb_agg(to_jsonb(rows) order by email),'[]'::jsonb) from rows);
end $$;

commit;
