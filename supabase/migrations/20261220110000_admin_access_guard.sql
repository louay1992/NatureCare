-- Console accounts keep the exact scope the owner granted, change only through the owner's audited routines, and a
-- password is set only for an identity that belongs to the target account.
begin;
set local lock_timeout = '5s';

-- 1. Writes go through the owner's routines (SECURITY DEFINER, second factor, audit); the table takes none directly.
revoke insert, update, delete, truncate on public.admins from public, anon, authenticated;
drop policy if exists "admins_admin_all" on public.admins;
-- admins_admin_all was rewritten by 20261219130000 to evaluate is_admin() once per statement; the read-only policy that
-- replaces it keeps that form.
create policy "admins_admin_read" on public.admins for select to authenticated using ((select public.is_admin()));

-- 2. Every change to a console account is audited: who acted, through which channel, which operation, and only the
-- account fields that changed. Rows of one operation share a correlation id; the applications cannot read or rewrite them.
-- The correlation id lives for one transaction: a routine that spans several may name its own (audit_context).
create function owner_private.audit_context(p_actor uuid default null, p_correlation uuid default null) returns uuid
language plpgsql volatile set search_path = '' as $$
declare
  tx text := pg_catalog.pg_current_xact_id()::text;
  held text := pg_catalog.current_setting('naturecare.audit_context', true);
  correlation uuid;
  actor text;
begin
  if held is not null and pg_catalog.split_part(held, '/', 1) = tx then
    correlation := pg_catalog.split_part(held, '/', 2)::uuid;
    actor := pg_catalog.split_part(held, '/', 3);
  end if;
  correlation := coalesce(p_correlation, correlation, pg_catalog.gen_random_uuid());
  actor := coalesce(p_actor::text, nullif(actor, ''), '');
  perform pg_catalog.set_config('naturecare.audit_context', tx || '/' || correlation || '/' || actor, false);
  return correlation;
end $$;
create function owner_private.audit_actor() returns uuid
language plpgsql volatile set search_path = '' as $$
declare held text;
begin
  perform owner_private.audit_context();
  held := pg_catalog.current_setting('naturecare.audit_context', true);
  return coalesce(nullif(pg_catalog.split_part(held, '/', 3), '')::uuid,
    case when owner_private.audit_channel() = 'session' then auth.uid() end);
end $$;
create function owner_private.audit_channel() returns text
language sql stable set search_path = '' as $$
  select case
    when pg_catalog.current_setting('role', true) = 'service_role'
      or coalesce(auth.jwt()->>'role', '') = 'service_role' and pg_catalog.current_setting('role', true) <> 'authenticated' then 'service'
    when pg_catalog.current_setting('role', true) = 'authenticated' and auth.uid() is not null then 'session'
    else 'database'
  end
$$;
alter table owner_private.admin_audit add column correlation_id uuid, add column channel text;
alter table owner_private.admin_audit alter column correlation_id set default owner_private.audit_context(),
  alter column channel set default owner_private.audit_channel();
revoke insert, update, delete, truncate, references, trigger on owner_private.admin_audit from public, anon, authenticated, service_role;
revoke all on function owner_private.audit_context(uuid,uuid), owner_private.audit_actor(), owner_private.audit_channel()
  from public, anon, authenticated, service_role;

-- Audit rows are never rewritten or removed: only the completion of a pending cleanup is recorded on its row.
create function owner_private.keep_admin_audit() returns trigger
language plpgsql set search_path = '' as $$
begin
  if tg_op = 'UPDATE' and (pg_catalog.to_jsonb(new) - 'status' - 'finished_at') = (pg_catalog.to_jsonb(old) - 'status' - 'finished_at') then
    return new;
  end if;
  raise exception 'سجل التدقيق لا يُعدّل ولا يُحذف';
end $$;
create trigger admin_audit_kept before update or delete on owner_private.admin_audit
  for each row execute function owner_private.keep_admin_audit();
create trigger admin_audit_not_truncated before truncate on owner_private.admin_audit
  for each statement execute function owner_private.keep_admin_audit();

create function owner_private.audit_admin_row() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  before jsonb := case when tg_op <> 'INSERT' then pg_catalog.jsonb_build_object('email', old.email, 'name', old.name, 'perms', old.perms, 'auth_user_id', old.auth_user_id) end;
  after jsonb := case when tg_op <> 'DELETE' then pg_catalog.jsonb_build_object('email', new.email, 'name', new.name, 'perms', new.perms, 'auth_user_id', new.auth_user_id) end;
  field text;
  changed_before jsonb := '{}';
  changed_after jsonb := '{}';
begin
  foreach field in array array['email', 'name', 'perms', 'auth_user_id'] loop
    if before is null or after is null or before->field is distinct from after->field then
      if before is not null then changed_before := changed_before || pg_catalog.jsonb_build_object(field, before->field); end if;
      if after is not null then changed_after := changed_after || pg_catalog.jsonb_build_object(field, after->field); end if;
    end if;
  end loop;
  if before is not null and after is not null and changed_after = '{}' then return null; end if;
  insert into owner_private.admin_audit(actor_id, action, email, auth_user_id, old_value, new_value)
  values (owner_private.audit_actor(),
    case tg_op when 'INSERT' then 'admin_row_inserted' when 'UPDATE' then 'admin_row_updated' else 'admin_row_deleted' end,
    lower(coalesce(new.email, old.email)), coalesce(new.auth_user_id, old.auth_user_id),
    nullif(changed_before, '{}'), nullif(changed_after, '{}'));
  return null;
end $$;
revoke all on function owner_private.audit_admin_row() from public, anon, authenticated;
create trigger admins_audit after insert or update or delete on public.admins
  for each row execute function owner_private.audit_admin_row();

-- 3. The kind of account an Auth identity already belongs to, other than the target. NULL when it is free.
create function public.business_identity_conflict(p_auth_user uuid, p_captain uuid default null, p_email text default null)
returns text language sql stable security definer set search_path = '' as $$
  select case
    when exists(select 1 from public.subscription_owners where user_id = p_auth_user) then 'owner'
    when exists(select 1 from public.customer_accounts where user_id = p_auth_user) then 'customer'
    when exists(select 1 from naturecare_private.staff_accounts s where s.user_id = p_auth_user
      and not (s.role = 'captain' and exists(select 1 from public.captains c where c.id = p_captain and c.auth_user_id = p_auth_user)))
      then 'staff'
    when exists(select 1 from public.marketer_memberships where auth_user_id = p_auth_user) then 'marketer'
    when exists(select 1 from naturecare_private.ads_partner_members where user_id = p_auth_user)
      or exists(select 1 from naturecare_private.ads_partner_invites where auth_user_id = p_auth_user) then 'ads_partner'
    when exists(select 1 from naturecare_private.telecom_members m where m.user_id = p_auth_user
      or m.email = (select lower(u.email) from auth.users u where u.id = p_auth_user)) then 'telecom'
    when exists(select 1 from public.admins a where a.auth_user_id = p_auth_user
      and (p_captain is not null or lower(a.email) is distinct from lower(pg_catalog.btrim(p_email)))) then 'admin'
    when p_captain is not null and exists(select 1 from public.subscription_admin_invites i where i.auth_user_id = p_auth_user) then 'admin'
    when exists(select 1 from public.captains c where c.auth_user_id = p_auth_user and c.id is distinct from p_captain) then 'captain'
  end
$$;
revoke all on function public.business_identity_conflict(uuid,uuid,text) from public, anon, authenticated;
grant execute on function public.business_identity_conflict(uuid,uuid,text) to service_role;

create or replace function public.bind_business_identity(p_auth_user uuid, p_captain uuid default null, p_email text default null)
returns boolean language plpgsql security definer set search_path = '' as $$
declare em text;
begin
  if (p_captain is null) = (p_email is null) then raise exception 'حدد حسابًا واحدًا'; end if;
  if exists(select 1 from public.subscription_owners where user_id = p_auth_user) then
    raise exception 'حساب مالك النظام مستقل عن حسابات الشركة';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('business-identity:'||p_auth_user, 0));
  select lower(u.email) into em from auth.users u where u.id = p_auth_user and u.email_confirmed_at is not null;
  if em is null then raise exception 'يلزم تأكيد هوية حساب الدخول'; end if;
  if public.business_identity_conflict(p_auth_user, p_captain, p_email) is not null then
    raise exception 'هوية حساب الدخول مرتبطة بحساب من نوع آخر';
  end if;
  if p_captain is not null then
    update public.captains c set auth_user_id = p_auth_user
    where c.id = p_captain and lower(c.email) = em and (c.auth_user_id is null or c.auth_user_id = p_auth_user);
  else
    update public.admins a set auth_user_id = p_auth_user
    where lower(a.email) = em and em = lower(btrim(p_email)) and (a.auth_user_id is null or a.auth_user_id = p_auth_user);
  end if;
  if not found then raise exception 'هوية حساب الدخول لا تطابق حساب الشركة'; end if;
  return true;
end $$;

-- 3b. A password is set only while the target identity is reserved for that reset. The reservation checks who may reset
-- which account, that the identity belongs to no other kind of account, and keeps every other link away from the identity
-- until the reset ends. Both ends are audited under one correlation id.
create table naturecare_private.identity_password_resets(
  auth_user_id uuid primary key references auth.users(id) on delete cascade,
  correlation_id uuid not null unique,
  actor_id uuid not null,
  captain_id uuid,
  admin_email text,
  target_email text not null,
  expires_at timestamptz not null,
  check ((captain_id is null) <> (admin_email is null))
);
alter table naturecare_private.identity_password_resets enable row level security;
revoke all on naturecare_private.identity_password_resets from public, anon, authenticated, service_role;

create function naturecare_private.guard_identity_link() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  linked uuid := (pg_catalog.to_jsonb(new)->>tg_argv[0])::uuid;
  previous uuid := case when tg_op = 'UPDATE' then (pg_catalog.to_jsonb(old)->>tg_argv[0])::uuid end;
  address text := case when tg_nargs > 1 then pg_catalog.lower(pg_catalog.to_jsonb(new)->>tg_argv[1]) end;
begin
  if linked is null and address is not null then
    select u.id into linked from auth.users u where pg_catalog.lower(u.email) = address;
  end if;
  if linked is null or (tg_op = 'UPDATE' and linked is not distinct from previous and address is null) then return new; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('business-identity:'||linked, 0));
  if exists(select 1 from naturecare_private.identity_password_resets r
    where r.auth_user_id = linked and r.expires_at > pg_catalog.clock_timestamp()) then
    raise exception 'هوية الدخول قيد تعيين كلمة المرور. أعد المحاولة بعد قليل' using errcode = 'PT409';
  end if;
  return new;
end $$;
revoke all on function naturecare_private.guard_identity_link() from public, anon, authenticated;
create trigger identity_link_guard before insert or update of auth_user_id on public.admins
  for each row execute function naturecare_private.guard_identity_link('auth_user_id');
create trigger identity_link_guard before insert or update of auth_user_id on public.captains
  for each row execute function naturecare_private.guard_identity_link('auth_user_id');
create trigger identity_link_guard before insert or update of user_id on public.customer_accounts
  for each row execute function naturecare_private.guard_identity_link('user_id');
create trigger identity_link_guard before insert or update of auth_user_id on public.marketer_memberships
  for each row execute function naturecare_private.guard_identity_link('auth_user_id');
create trigger identity_link_guard before insert or update of user_id on public.subscription_owners
  for each row execute function naturecare_private.guard_identity_link('user_id');
create trigger identity_link_guard before insert or update of auth_user_id on public.subscription_admin_invites
  for each row execute function naturecare_private.guard_identity_link('auth_user_id');
create trigger identity_link_guard before insert or update of user_id on naturecare_private.staff_accounts
  for each row execute function naturecare_private.guard_identity_link('user_id');
create trigger identity_link_guard before insert or update of user_id on naturecare_private.ads_partner_members
  for each row execute function naturecare_private.guard_identity_link('user_id');
create trigger identity_link_guard before insert or update of auth_user_id on naturecare_private.ads_partner_invites
  for each row execute function naturecare_private.guard_identity_link('auth_user_id');
create trigger identity_link_guard before insert or update of user_id, email on naturecare_private.telecom_members
  for each row execute function naturecare_private.guard_identity_link('user_id', 'email');

-- Refusals carry PT403 (who may reset this account) or PT409 (an identity this reset may not take now), which
-- PostgREST returns as HTTP 403 and 409, so the console tells them apart from a failure to try again.
create function public.password_reset_begin(p_actor uuid, p_auth_user uuid, p_captain uuid default null, p_email text default null)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  em text := pg_catalog.lower(pg_catalog.btrim(p_email));
  identity_email text;
  target_email text;
  correlation uuid := pg_catalog.gen_random_uuid();
  conflict text;
begin
  if (p_captain is null) = (em is null) or p_actor is null or p_auth_user is null then raise exception 'حدد حسابًا واحدًا'; end if;
  if em is not null and not exists(select 1 from public.subscription_owners o where o.user_id = p_actor and o.active) then
    raise exception 'يقتصر تعيين كلمة مرور الحسابات الإدارية على المالك' using errcode = 'PT403';
  end if;
  if p_captain is not null and not exists(select 1 from public.subscription_owners o where o.user_id = p_actor and o.active)
    and not exists(select 1 from public.admins a where a.auth_user_id = p_actor
      and (a.perms is null or 'console:staff:write' = any(a.perms))) then
    raise exception 'غير مسموح بتعيين كلمة مرور هذا الحساب' using errcode = 'PT403';
  end if;
  if exists(select 1 from public.subscription_owners o where o.user_id = p_auth_user) then
    raise exception 'حساب المالك لا يُعدّل من هذه الأداة' using errcode = 'PT403';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('business-identity:'||p_auth_user, 0));
  select pg_catalog.lower(u.email) into identity_email from auth.users u where u.id = p_auth_user for update;
  if identity_email is null then raise exception 'حساب الدخول غير موجود'; end if;
  conflict := public.business_identity_conflict(p_auth_user, p_captain, em);
  if conflict is not null then raise exception 'هوية تسجيل الدخول مرتبطة بحساب من نوع آخر' using errcode = 'PT409'; end if;
  if p_captain is not null then
    select pg_catalog.lower(c.email) into target_email from public.captains c where c.id = p_captain
      and (c.auth_user_id = p_auth_user or (c.auth_user_id is null and pg_catalog.lower(c.email) = identity_email)) for update;
  else
    select pg_catalog.lower(a.email) into target_email from public.admins a where pg_catalog.lower(a.email) = em and em = identity_email
      and (a.auth_user_id is null or a.auth_user_id = p_auth_user) for update;
  end if;
  if target_email is null then raise exception 'هوية الدخول لا تطابق الحساب المطلوب' using errcode = 'PT409'; end if;
  delete from naturecare_private.identity_password_resets r where r.auth_user_id = p_auth_user and r.expires_at <= pg_catalog.clock_timestamp();
  if exists(select 1 from naturecare_private.identity_password_resets r where r.auth_user_id = p_auth_user) then
    raise exception 'هوية الدخول قيد تعيين كلمة المرور. أعد المحاولة بعد قليل' using errcode = 'PT409';
  end if;
  insert into naturecare_private.identity_password_resets(auth_user_id, correlation_id, actor_id, captain_id, admin_email, target_email, expires_at)
  values (p_auth_user, correlation, p_actor, p_captain, em, target_email, pg_catalog.clock_timestamp() + interval '2 minutes');
  perform owner_private.audit_context(p_actor, correlation);
  insert into owner_private.admin_audit(actor_id, action, email, auth_user_id, new_value)
  values (p_actor, 'password_reset_started', target_email, p_auth_user,
    pg_catalog.jsonb_build_object('kind', case when p_captain is null then 'admin' else 'captain' end));
  return correlation;
end $$;

create function public.password_reset_finish(p_correlation uuid, p_ok boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare
  reset naturecare_private.identity_password_resets;
  bound boolean := false;
begin
  select * into reset from naturecare_private.identity_password_resets r where r.correlation_id = p_correlation;
  if reset.auth_user_id is null then return false; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('business-identity:'||reset.auth_user_id, 0));
  delete from naturecare_private.identity_password_resets r where r.correlation_id = p_correlation;
  if not found then return false; end if;
  perform owner_private.audit_context(reset.actor_id, reset.correlation_id);
  if p_ok then
    begin
      bound := public.bind_business_identity(reset.auth_user_id, reset.captain_id, reset.admin_email);
    exception when others then bound := false;
    end;
  end if;
  insert into owner_private.admin_audit(actor_id, action, email, auth_user_id, new_value)
  values (reset.actor_id, case when p_ok then 'password_reset_completed' else 'password_reset_failed' end, reset.target_email,
    reset.auth_user_id, case when p_ok then pg_catalog.jsonb_build_object('linked', bound) end);
  return case when p_ok then bound else true end;
end $$;
revoke all on function public.password_reset_begin(uuid,uuid,uuid,text), public.password_reset_finish(uuid,boolean) from public, anon, authenticated;
grant execute on function public.password_reset_begin(uuid,uuid,uuid,text), public.password_reset_finish(uuid,boolean) to service_role;

-- 4. An email change carries the scope of the account or invitation it replaces.
create or replace function owner_private.owner_begin_admin_email_change(p_email text,p_new_email text,p_name text) returns jsonb
language plpgsql security definer set search_path=public,owner_private,pg_temp as $$
declare em text:=owner_assert_account_target(p_email); target text:=owner_assert_account_target(p_new_email); registered boolean; prior record;
begin
 if em=target then raise exception 'البريد الجديد مطابق للحالي'; end if;
 if char_length(coalesce(p_name,''))>100 then raise exception 'الاسم طويل جدًا'; end if;
 perform pg_advisory_xact_lock(hashtextextended('owner-admin-accounts',0));
 if exists(select 1 from captains where lower(email) in (em,target)) then raise exception 'البريد مرتبط بحساب كابتن. استخدم حسابًا إداريًا مستقلًا'; end if;
 registered:=exists(select 1 from admins where lower(email)=em);
 if not registered and not exists(select 1 from subscription_admin_invites where email=em) then raise exception 'الحساب غير موجود'; end if;
 if exists(select 1 from admins where lower(email)=target) or exists(select 1 from subscription_admin_invites where email=target) then
  if exists(select 1 from email_changes where old_email=em and new_email=target and status='pending') then return jsonb_build_object('ok',true,'email',target); end if;
  raise exception 'البريد الجديد مرتبط بحساب أو دعوة أخرى';
 end if;
 select * into prior from email_changes where old_email=em and status='pending';
 if found then update subscription_admin_invites set approved_by=null,email_sent_at=null where email=prior.new_email and replaces_email=em; end if;
 insert into email_changes(old_email,new_email,actor_id,was_admin)values(em,target,auth.uid(),registered)
 on conflict(old_email) do update set new_email=excluded.new_email,actor_id=excluded.actor_id,was_admin=excluded.was_admin,status='pending',created_at=now(),activated_at=null;
 insert into subscription_admin_invites(email,name,approved_by,send_requested_at,replaces_email,permissions)
 values(target,nullif(btrim(p_name),''),auth.uid(),clock_timestamp()-interval '2 minutes',em,
  case when not registered then (select permissions from subscription_admin_invites where email=em) end);
 insert into admin_audit(actor_id,action,email,new_value)values(auth.uid(),'email_change_requested',em,jsonb_build_object('new_email',target));
 return jsonb_build_object('ok',true,'email',target);
end $$;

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
  previous_invite public.subscription_admin_invites;
  grants text[];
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
    if original.email is not null then
      grants := original.perms;
    else
      select * into previous_invite from public.subscription_admin_invites where email = replacement.old_email for update;
      if previous_invite.email is null then raise exception 'الدعوة القديمة أزيلت؛ يلزم دعوة جديدة من المالك'; end if;
      grants := previous_invite.permissions;
    end if;
    if grants is not null and not public.subscription_is_current() then raise exception 'الاشتراك غير متاح'; end if;
    insert into public.admins(email,name,perms,auth_user_id) values(em,invitation.name,grants,actor);
    delete from public.admins where lower(email) = replacement.old_email;
    delete from public.subscription_admin_invites where email = replacement.old_email;
    update owner_private.email_changes set status = 'activated', activated_at = pg_catalog.now() where old_email = replacement.old_email;
    insert into owner_private.admin_audit(actor_id,action,email,new_value)
    values(replacement.actor_id,'email_changed',replacement.old_email,pg_catalog.jsonb_build_object('email',em));
  else
    -- An invitation the owner is moving to a new address activates only there.
    if exists(select 1 from owner_private.email_changes c where c.old_email = em and c.status = 'pending') then
      raise exception 'البريد قيد التغيير إلى عنوان جديد. فعّل الحساب من رابط البريد الجديد';
    end if;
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
  left join subscription_admin_invites previous on previous.email=i.replaces_email
  cross join lateral (select case
    when a.email is not null then a.perms
    when original.email is not null then original.perms
    when previous.email is not null then previous.permissions
    else i.permissions end as permissions) scope
  where not exists(select 1 from auth.users u join subscription_owners o on o.user_id=u.id where lower(u.email)=ems.email))
 select coalesce(jsonb_agg(to_jsonb(rows) order by email),'[]'::jsonb) from rows);
end $$;


notify pgrst, 'reload schema';
commit;
