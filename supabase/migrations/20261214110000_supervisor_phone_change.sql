-- marketer-change-phone verifies the bearer and current password against the same
-- Auth user. The service reserves a number, then Auth changes that user's alias.
-- A supervisor has no marketer membership. Never reuse an administrator's ticket.
begin;
alter table naturecare_private.marketer_phone_changes
  add column supervisor_self boolean not null default false;

create function naturecare_private.check_supervisor_phone_change(p_user uuid, p_phone text)
returns void language plpgsql security definer set search_path = '' as $$
declare canonical text := public.canonical_syrian_mobile(p_phone);
begin
  if not naturecare_private.supervisor_storefront_enabled(p_user) then
    raise exception 'يلزم حساب مشرفة فعّال';
  end if;
  if naturecare_private.must_change_password(p_user) then
    raise exception 'غيّري كلمة المرور المؤقتة أولاً';
  end if;
  if canonical is null or p_phone !~ '^09[0-9]{8}$' then
    raise exception 'أدخلي رقم موبايل سورياً صالحاً';
  end if;
  if exists (select from naturecare_private.staff_accounts where phone=p_phone and user_id<>p_user)
    or exists (select from public.captains where public.canonical_syrian_mobile(phone,true,true)=canonical
      or (split_part(lower(email),'@',2)='captain.local'
        and public.canonical_syrian_mobile(split_part(email,'@',1),true,true)=canonical))
    or exists (select from public.marketer_memberships where public.canonical_syrian_mobile(phone,true,true)=canonical)
    or exists (select from auth.users where id<>p_user and (public.canonical_syrian_mobile(phone,true,true)=canonical
      or (split_part(lower(email),'@',2) in ('sales.naturecare.local','captain.local')
        and public.canonical_syrian_mobile(split_part(email,'@',1),true,true)=canonical)))
    or exists (select from naturecare_private.staff_requests where details->>'phone'=p_phone and expires_at>now())
    or exists (select from naturecare_private.self_registrations where phone=p_phone and expires_at>now())
    or exists (select from naturecare_private.supervisor_registrations where phone=p_phone and expires_at>now())
  then raise exception 'رقم الموبايل مستخدم أو قيد التسجيل'; end if;
end $$;

-- Keep the existing approved-membership checks and the marketer's AFTER trigger.
alter function public.marketer_prepare_phone_change(uuid,text) set schema naturecare_private;
create function public.marketer_prepare_phone_change(p_user uuid, p_new text)
returns void language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts;
begin
  select * into a from naturecare_private.staff_accounts where user_id=p_user for update;
  if not found or a.role not in ('marketer','supervisor') then raise exception 'غير مسموح'; end if;
  if exists (select from naturecare_private.marketer_phone_changes t where t.user_id=p_user and t.expires_at>now()
    and (to_jsonb(t)->>'admin_actor' is not null or t.supervisor_self<>(a.role='supervisor')))
  then raise exception 'هناك تغيير آخر قيد التنفيذ. حاولي بعد قليل'; end if;
  if a.role='marketer' then
    perform naturecare_private.marketer_prepare_phone_change(p_user,p_new);
    return;
  end if;

  if not exists (select from auth.users where id=p_user and email=a.phone||'@sales.naturecare.local') then
    raise exception 'هوية الدخول غير مطابقة لحساب المشرفة';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('marketer-phone:'||p_new,0));
  perform naturecare_private.check_supervisor_phone_change(p_user,p_new);
  if p_new=a.phone then return; end if;
  delete from naturecare_private.marketer_phone_changes
    where expires_at<=now() and (user_id=p_user or new_phone=p_new);
  insert into naturecare_private.marketer_phone_changes as t(user_id,old_phone,new_phone,expires_at,supervisor_self)
    values(p_user,a.phone,p_new,now()+interval '2 minutes',true)
    on conflict (user_id) do update set expires_at=excluded.expires_at
      where t.supervisor_self and t.old_phone=a.phone and t.new_phone=p_new;
  if not found then raise exception 'هناك تغيير آخر قيد التنفيذ. حاولي بعد قليل'; end if;
end $$;
revoke all on function naturecare_private.marketer_prepare_phone_change(uuid,text),
  naturecare_private.check_supervisor_phone_change(uuid,text),
  public.marketer_prepare_phone_change(uuid,text) from public, anon, authenticated, service_role;
grant execute on function public.marketer_prepare_phone_change(uuid,text) to service_role;

-- When the staff-contact migration is present, let the earlier admin trigger pass
-- a tagged self-service ticket through to the supervisor trigger below. All admin
-- tickets still run through the original audit, OTP and application updates.
do $compat$
declare
  fn regprocedure := to_regprocedure('naturecare_private.sync_admin_staff_phone()');
  src text;
  guard text := 'if ticket.admin_actor is null and a.role=''marketer'' then return new; end if;';
begin
  if fn is null then return; end if;
  src := pg_get_functiondef(fn);
  if strpos(src,guard)=0 then raise exception 'Unexpected staff phone self-service guard'; end if;
  execute replace(src,guard,
    'if ticket.admin_actor is null and (a.role=''marketer'' or (a.role=''supervisor'' and ticket.supervisor_self)) then return new; end if;');
end $compat$;

create function naturecare_private.sync_supervisor_phone() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts; ticket naturecare_private.marketer_phone_changes;
begin
  if new.email is not distinct from old.email or coalesce(new.email,'') !~ '^09[0-9]{8}@sales\.naturecare\.local$'
  then return new; end if;
  select * into a from naturecare_private.staff_accounts where user_id=new.id for update;
  select * into ticket from naturecare_private.marketer_phone_changes where user_id=new.id for update;
  if not found or not ticket.supervisor_self then
    -- Admin already synchronised the staff row. Initial provisioning can only
    -- attach the login that matches the staff record.
    if a.role='supervisor' and new.email<>a.phone||'@sales.naturecare.local' then
      raise exception 'يلزم طلب صالح لتغيير رقم الدخول';
    end if;
    return new;
  end if;
  if a.role is distinct from 'supervisor' or to_jsonb(ticket)->>'admin_actor' is not null
    or ticket.old_phone<>a.phone or old.email is distinct from a.phone||'@sales.naturecare.local'
    or new.email is distinct from ticket.new_phone||'@sales.naturecare.local'
  then raise exception 'يلزم طلب صالح لتغيير رقم الدخول'; end if;

  -- Use the same lock order as staff activation and registration. Check eligibility
  -- and collisions again, inside the transaction that changes the login.
  perform pg_advisory_xact_lock(61372,1);
  perform pg_advisory_xact_lock(61372,2);
  if ticket.expires_at<=clock_timestamp() then raise exception 'يلزم طلب صالح لتغيير رقم الدخول'; end if;
  perform naturecare_private.check_supervisor_phone_change(new.id,ticket.new_phone);
  update naturecare_private.staff_accounts set phone=ticket.new_phone where user_id=new.id;
  update naturecare_private.supervisor_applications set phone=ticket.new_phone where user_id=new.id and status='pending';
  update naturecare_private.otp_challenges set expires_at=least(expires_at,now()),ticket_expires_at=now()
    where (user_id=new.id or phone in (ticket.old_phone,ticket.new_phone)) and used_at is null;
  delete from naturecare_private.otp_trusted_devices where user_id=new.id;
  delete from naturecare_private.marketer_phone_changes where user_id=new.id;
  return new;
end $$;
revoke all on function naturecare_private.sync_supervisor_phone() from public, anon, authenticated, service_role;
create trigger supervisor_phone_sync before update of email on auth.users
  for each row execute function naturecare_private.sync_supervisor_phone();
commit;
