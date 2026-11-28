-- Access recovery with the administration's help, without SMS or WhatsApp.
--
-- A full administrator asks for recovery of a sales account (marketer, supervisor, manager, deputy) and must give a
-- reason. The staff-recover-access Edge Function then generates a random one-time password on the server, sets it,
-- and shows it once to that administrator, who hands it to the person directly. Nothing stores or reveals the old
-- password, there is no fixed default password, and the temporary one is never saved in the database.
--
-- Until the person picks her own password, her profile says must_change_password and the app asks for a new one
-- before anything else. "Changed" is proven by the database itself: the stored password hash no longer equals the
-- hash captured right after the temporary password was set. Every request, issue, failure and change is recorded.

create table naturecare_private.access_recoveries (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  actor uuid not null,
  reason text not null check (length(reason) between 5 and 300),
  outcome text not null default 'requested' check (outcome in ('requested', 'issued', 'failed')),
  issued_hash text,
  created_at timestamptz not null default now(),
  issued_at timestamptz,
  changed_at timestamptz
);
create index access_recoveries_user on naturecare_private.access_recoveries(user_id, created_at desc);
revoke all on naturecare_private.access_recoveries from public, anon, authenticated;

create function naturecare_private.recovery_audit(p_id uuid, p_action text, p_data jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into public.commerce_audit_log(actor_id, entity_kind, entity_id, action, before_data, after_data)
  values (public.current_business_auth_id(), 'access_recovery', p_id::text, p_action, null, p_data)
$$;
revoke all on function naturecare_private.recovery_audit(uuid, text, jsonb) from public, anon, authenticated;

-- Step 1, as the administrator (her session): record the request and name the account. Idempotent per request id.
create function public.staff_recovery_begin(p_request uuid, p_user uuid, p_reason text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts; actor uuid := public.current_business_auth_id(); r naturecare_private.access_recoveries;
 note text := regexp_replace(btrim(coalesce(p_reason, '')), '\s+', ' ', 'g');
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if p_request is null then raise exception 'طلب غير صالح'; end if;
  if length(note) not between 5 and 300 then raise exception 'اكتب سبب الاستعادة (5 أحرف على الأقل)'; end if;
  select * into a from naturecare_private.staff_accounts where user_id = p_user;
  if not found or a.role = 'captain' then raise exception 'الاستعادة هنا لحسابات فريق المبيعات فقط'; end if;
  if exists (select 1 from public.admins where auth_user_id = p_user) or exists (select 1 from public.subscription_owners where user_id = p_user)
  then raise exception 'لا يمكن استعادة هذا الحساب من هنا'; end if;
  select * into r from naturecare_private.access_recoveries where id = p_request;
  if found then
    if r.user_id <> p_user or r.actor <> actor then raise exception 'طلب غير صالح'; end if;
    if r.outcome <> 'requested' then raise exception 'استُخدم هذا الطلب، ابدأ استعادة جديدة'; end if;
  else
    insert into naturecare_private.access_recoveries(id, user_id, actor, reason) values (p_request, p_user, actor, note);
    perform naturecare_private.recovery_audit(p_request, 'INSERT', jsonb_build_object('event', 'requested', 'user_id', p_user, 'role', a.role, 'reason', note));
  end if;
  return jsonb_build_object('user_id', p_user, 'email', a.phone || '@sales.naturecare.local', 'name', a.name);
end $$;

-- Step 2, service role only: the function reports the outcome after setting (or failing to set) the password.
create function public.staff_recovery_finish(p_request uuid, p_ok boolean) returns void
language plpgsql security definer set search_path = '' as $$
declare r naturecare_private.access_recoveries; revoked boolean := false;
begin
  select * into r from naturecare_private.access_recoveries where id = p_request and outcome = 'requested' for update;
  if not found then raise exception 'طلب الاستعادة غير موجود'; end if;
  if p_ok then
    update naturecare_private.access_recoveries set outcome = 'issued', issued_at = now(),
      issued_hash = (select encrypted_password from auth.users where id = r.user_id) where id = p_request;
    -- Sign the account out everywhere: a lost or taken phone must not keep a valid session.
    begin
      delete from auth.sessions where user_id = r.user_id;
      revoked := true;
    exception when insufficient_privilege then revoked := false;
    end;
  else
    update naturecare_private.access_recoveries set outcome = 'failed' where id = p_request;
  end if;
  insert into public.commerce_audit_log(actor_id, entity_kind, entity_id, action, before_data, after_data)
  values (r.actor, 'access_recovery', p_request::text, 'UPDATE', null,
    jsonb_build_object('event', case when p_ok then 'issued' else 'failed' end, 'user_id', r.user_id, 'sessions_revoked', revoked));
end $$;

-- True while the account still has the temporary password of its latest recovery.
create function naturecare_private.must_change_password(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select r.outcome = 'issued' and r.changed_at is null
    and r.issued_hash is not distinct from (select u.encrypted_password from auth.users u where u.id = p_user)
    from naturecare_private.access_recoveries r where r.user_id = p_user and r.outcome <> 'requested'
    order by r.created_at desc limit 1), false)
$$;
revoke all on function naturecare_private.must_change_password(uuid) from public, anon, authenticated;

-- Step 3, as the person: after choosing her own password the app records it; the database checks it really changed.
create function public.staff_password_changed() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.current_business_auth_id(); r naturecare_private.access_recoveries;
begin
  if me is null then raise exception 'سجّلي الدخول'; end if;
  select * into r from naturecare_private.access_recoveries where user_id = me and outcome = 'issued' and changed_at is null
    order by created_at desc limit 1 for update;
  if found and r.issued_hash is distinct from (select encrypted_password from auth.users where id = me) then
    update naturecare_private.access_recoveries set changed_at = now() where id = r.id;
    perform naturecare_private.recovery_audit(r.id, 'UPDATE', jsonb_build_object('event', 'changed_by_user', 'user_id', me));
  end if;
  return jsonb_build_object('must_change_password', naturecare_private.must_change_password(me));
end $$;

-- The administrator's view of an account's recoveries (no secrets: there are none stored).
create function public.staff_recovery_history(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'outcome', r.outcome, 'created_at', r.created_at,
    'issued_at', r.issued_at, 'changed_at', r.changed_at, 'actor', coalesce(ad.email, r.actor::text)) order by r.created_at desc)
    from naturecare_private.access_recoveries r left join public.admins ad on ad.auth_user_id = r.actor where r.user_id = p_user), '[]'::jsonb);
end $$;

-- The profile tells the app when a new password is required.
create or replace function public.staff_my_profile() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('role',a.role,'name',a.name,'province',p.name,'team',t.name,'membership',m.status,
 'must_change_password',naturecare_private.must_change_password(a.user_id),
 'teams',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'margin',s.default_margin) order by s.name)
 from public.sales_teams s where s.supervisor_auth_id=a.user_id and s.active),'[]'::jsonb))
 from naturecare_private.staff_accounts a left join public.delivery_provinces p on p.id=a.province_id
 left join public.marketer_memberships m on m.auth_user_id=a.user_id left join public.sales_teams t on t.id=m.team_id
 where a.user_id=public.current_business_auth_id() and public.subscription_is_current() and public.owner_runtime_available()
$$;

revoke all on function public.staff_recovery_begin(uuid, uuid, text), public.staff_recovery_finish(uuid, boolean),
  public.staff_password_changed(), public.staff_recovery_history(uuid) from public, anon, authenticated;
grant execute on function public.staff_recovery_begin(uuid, uuid, text), public.staff_password_changed(),
  public.staff_recovery_history(uuid) to authenticated;
grant execute on function public.staff_recovery_finish(uuid, boolean) to service_role;
