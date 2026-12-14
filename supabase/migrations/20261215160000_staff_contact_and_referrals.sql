-- Show only codes held by this account. Its role can differ from one assignment to another.
begin;
insert into naturecare_private.console_rpc_access(rpc,section,write_required) values
 ('admin_user_referrals','leadership',false),('admin_rotate_referral','leadership',true),
 ('admin_prepare_staff_phone','staff',true);

create function public.admin_user_referrals(p_user uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.console_can_access('leadership',false) then raise exception 'غير مسموح'; end if;
 return coalesce((select jsonb_agg(naturecare_private.assignment_parties(a) ||
   jsonb_build_object('label',a.label,'revision',a.updated_at) order by a.active desc,a.created_at desc)
   from naturecare_private.leader_assignments a
   where (a.manager_auth_id=p_user and a.holder='manager') or (a.deputy_auth_id=p_user and a.holder='deputy')), '[]'::jsonb);
end $$;

-- Keep the existing code history, uniqueness checks and pinned applications. Never send editable parties from the client.
create function public.admin_rotate_referral(p_id uuid,p_user uuid,p_revision timestamptz,p_code text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a naturecare_private.leader_assignments;
begin
 if not public.console_can_access('leadership',true) then raise exception 'غير مسموح'; end if;
 perform pg_advisory_xact_lock(61374,1);
 select * into a from naturecare_private.leader_assignments where id=p_id for update;
 if not found or not a.active or a.updated_at is distinct from p_revision
   or (case a.holder when 'manager' then a.manager_auth_id else a.deputy_auth_id end) is distinct from p_user
 then raise exception 'تغيّر التعيين. افتح تفاصيل الحساب مجدداً.'; end if;
 if coalesce(naturecare_private.code_norm(p_code),'') !~ '^[A-Z][A-Z0-9]{7}$'
 then raise exception 'رمز الإحالة 8 خانات تبدأ بحرف إنكليزي.'; end if;
 return public.admin_leader_assignment_save(a.id,jsonb_build_object('manager_auth_id',a.manager_auth_id,
   'deputy_auth_id',a.deputy_auth_id,'holder',a.holder,'label',a.label,'code',p_code));
end $$;

-- Share the existing unique, expiring reservation with the marketer's own phone-change flow.
alter table naturecare_private.marketer_phone_changes add column admin_actor uuid;
create function naturecare_private.check_staff_phone(p_user uuid,p_phone text) returns void
language plpgsql security definer set search_path='' as $$
declare canonical text := public.canonical_syrian_mobile(p_phone);
begin
 if canonical is null then raise exception 'أدخل رقم موبايل سورياً صالحاً.'; end if;
 if exists(select from naturecare_private.staff_accounts where phone=p_phone and user_id<>p_user)
   or exists(select from public.captains where public.canonical_syrian_mobile(phone,true,true)=canonical or auth_user_id=p_user)
   or exists(select from public.marketer_memberships where public.canonical_syrian_mobile(phone,true,true)=canonical and auth_user_id is distinct from p_user)
   or exists(select from auth.users where id<>p_user and ((split_part(lower(email),'@',2) in ('sales.naturecare.local','captain.local')
      and public.canonical_syrian_mobile(split_part(email,'@',1),true,true)=canonical)
      or public.canonical_syrian_mobile(phone,true,true)=canonical))
   or exists(select from naturecare_private.self_registrations where phone=p_phone and expires_at>now())
   or exists(select from naturecare_private.supervisor_registrations where phone=p_phone and expires_at>now())
 then raise exception 'رقم الموبايل مستخدم أو قيد التسجيل. اختر رقماً آخر.'; end if;
end $$;

create function public.admin_prepare_staff_phone(p_user uuid,p_old text,p_new text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a naturecare_private.staff_accounts; actor uuid := public.current_business_auth_id();
 checked jsonb := public.syrian_mobile_result(p_new); wanted text := checked->>'local';
begin
 if actor is null or not public.console_can_access('staff',true) then raise exception 'غير مسموح'; end if;
 if wanted is null or not (checked->>'valid')::boolean then raise exception 'أدخل رقم موبايل سورياً صالحاً.'; end if;
 select * into a from naturecare_private.staff_accounts where user_id=p_user for update;
 if not found or a.role not in ('marketer','supervisor','manager','deputy')
   or exists(select from public.admins where auth_user_id=p_user)
   or exists(select from public.subscription_owners where user_id=p_user)
 then raise exception 'هذا الحساب غير قابل لتغيير الموبايل من هنا.'; end if;
 if a.phone is distinct from p_old or not exists(select from auth.users where id=p_user and email=a.phone||'@sales.naturecare.local')
 then raise exception 'تغيّر رقم الدخول أو لا يطابق الحساب. حدّث التفاصيل.'; end if;
 if a.phone=wanted then raise exception 'أدخل رقماً مختلفاً عن الرقم الحالي.'; end if;
 perform pg_advisory_xact_lock(hashtextextended('marketer-phone:'||wanted,0));
 perform naturecare_private.check_staff_phone(p_user,wanted);
 delete from naturecare_private.marketer_phone_changes where expires_at<=now() and (user_id=p_user or new_phone=wanted);
 insert into naturecare_private.marketer_phone_changes(user_id,old_phone,new_phone,expires_at,admin_actor)
 values(p_user,a.phone,wanted,now()+interval '2 minutes',actor)
 on conflict do nothing;
 if not found and not exists(select from naturecare_private.marketer_phone_changes
     where user_id=p_user and admin_actor=actor and old_phone=p_old and new_phone=wanted and expires_at>now())
 then raise exception 'هناك تغيير آخر قيد التنفيذ. أعد المحاولة بعد دقيقتين.'; end if;
 return jsonb_build_object('user_id',p_user,'email',wanted||'@sales.naturecare.local');
end $$;

-- Run before marketer_sync_login_phone, in the Auth transaction. That trigger still owns marketer membership sync.
create function naturecare_private.sync_admin_staff_phone() returns trigger
language plpgsql security definer set search_path='' as $$
declare a naturecare_private.staff_accounts; ticket naturecare_private.marketer_phone_changes;
begin
 if new.email is not distinct from old.email or coalesce(new.email,'') !~ '^09[0-9]{8}@sales\.naturecare\.local$'
   or coalesce(old.email,'') !~ '^09[0-9]{8}@sales\.naturecare\.local$' then return new; end if;
 select * into a from naturecare_private.staff_accounts where user_id=new.id for update;
 if not found or a.role='captain' then return new; end if;
 select * into ticket from naturecare_private.marketer_phone_changes where user_id=new.id for update;
 if not found or ticket.old_phone<>a.phone or ticket.expires_at<=clock_timestamp()
   or old.email is distinct from a.phone||'@sales.naturecare.local'
   or new.email is distinct from ticket.new_phone||'@sales.naturecare.local'
 then raise exception 'يلزم طلب صالح لتغيير رقم الدخول.'; end if;
 if ticket.admin_actor is null and a.role='marketer' then return new; end if;
 if ticket.admin_actor is null then raise exception 'يلزم طلب إداري.'; end if;
 perform pg_advisory_xact_lock(61372,1);
 perform pg_advisory_xact_lock(61372,2);
 perform naturecare_private.check_staff_phone(new.id,ticket.new_phone);
 if a.role<>'marketer' then
   update naturecare_private.staff_accounts set phone=ticket.new_phone where user_id=new.id;
   update naturecare_private.supervisor_applications set phone=ticket.new_phone where user_id=new.id and status='pending';
   delete from naturecare_private.marketer_phone_changes where user_id=new.id;
 end if;
 update naturecare_private.otp_challenges set expires_at=least(expires_at,now()),ticket_expires_at=now()
 where (user_id=new.id or phone in (ticket.old_phone,ticket.new_phone)) and used_at is null;
 delete from naturecare_private.otp_trusted_devices where user_id=new.id;
 insert into public.commerce_audit_log(actor_id,entity_kind,entity_id,action,before_data,after_data)
 values(ticket.admin_actor,'user_'||a.role,new.id::text,'UPDATE',jsonb_build_object('phone',a.phone),jsonb_build_object('phone',ticket.new_phone));
 return new;
end $$;
create trigger admin_staff_phone_sync before update of email on auth.users
 for each row execute function naturecare_private.sync_admin_staff_phone();
revoke all on function naturecare_private.check_staff_phone(uuid,text),naturecare_private.sync_admin_staff_phone() from public,anon,authenticated;
revoke all on function public.admin_user_referrals(uuid),public.admin_rotate_referral(uuid,uuid,timestamptz,text),
 public.admin_prepare_staff_phone(uuid,text,text) from public,anon;
grant execute on function public.admin_user_referrals(uuid),public.admin_rotate_referral(uuid,uuid,timestamptz,text),
 public.admin_prepare_staff_phone(uuid,text,text) to authenticated;
-- A staff writer can check one supplied code, without access to the full assignments directory.
insert into naturecare_private.console_rpc_access(rpc,section,write_required) values ('staff_referral_preview','staff',true);
create function public.staff_referral_preview(p_code text) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare a naturecare_private.leader_assignments;
begin
 if not public.console_can_access('staff',true) then raise exception 'غير مسموح'; end if;
 if naturecare_private.code_norm(p_code) !~ '^[A-Z][A-Z0-9]{7}$' then
  raise exception 'أدخل رمز إحالة المديرة أو النائبة من 8 خانات تبدأ بحرف إنكليزي.';
 end if;
 select * into a from naturecare_private.leader_assignments where code=naturecare_private.code_norm(p_code) and active;
 if not found or not naturecare_private.leader_account_ok(a.manager_auth_id)
    or (a.deputy_auth_id is not null and not naturecare_private.leader_account_ok(a.deputy_auth_id))
 then raise exception 'رمز الإحالة غير صحيح أو التعيين غير فعّال.'; end if;
 return naturecare_private.assignment_parties(a) || jsonb_build_object('revision',a.updated_at);
end $$;

-- Replace the old signature so direct RPC calls cannot bypass referral validation.
drop function public.staff_prepare(uuid,text,text,text,uuid,uuid,uuid,uuid[],numeric,text,text,text,uuid,uuid,jsonb);
create function public.staff_prepare(p_request uuid,p_role text,p_name text,p_phone text,
 p_province uuid default null,p_team uuid default null,p_warehouse uuid default null,
 p_areas uuid[] default '{}',p_margin numeric default null,p_team_name text default null,p_team_code text default null,
 p_previous_supervisor text default null,p_manager uuid default null,p_deputy uuid default null,p_previous_areas jsonb default '{}',
 p_referral_code text default null,p_referral_revision timestamptz default null) returns jsonb language plpgsql security definer set search_path='' as $$
declare issuer uuid:=public.current_business_auth_id(); details jsonb; done naturecare_private.staff_accounts; referral jsonb;
begin
 if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 if p_request is null or p_role is null or p_role not in ('captain','marketer','supervisor','manager','deputy')
 or coalesce(length(btrim(p_name)),0) not between 1 and 120 or coalesce(p_phone,'') !~ '^09[0-9]{8}$'
 then raise exception 'تحقق من نوع الحساب والاسم ورقم الموبايل'; end if;
 perform pg_advisory_xact_lock(hashtextextended(p_request::text,0));
 select * into done from naturecare_private.staff_accounts where request_id=p_request;
 if found then
  if done.created_by<>issuer or done.phone<>p_phone or done.role<>p_role then raise exception 'حدّث قائمة الحسابات'; end if;
  return jsonb_build_object('created',true);
 end if;
 if exists(select 1 from naturecare_private.staff_accounts where phone=p_phone)
 or exists(select 1 from public.captains where email=p_phone||'@captain.local' or phone=p_phone)
 then raise exception 'رقم الموبايل مستخدم في حساب آخر'; end if;
 if p_role in ('captain','marketer','supervisor') and not exists(select 1 from public.delivery_provinces where id=p_province and active)
 then raise exception 'اختر محافظة فعالة'; end if;
 if p_role='captain' and (not exists(select 1 from public.warehouses where id=p_warehouse)
 or coalesce(cardinality(p_areas),0)=0 or cardinality(p_areas) <>
 (select count(*) from public.delivery_areas where id=any(p_areas) and active and province_id=p_province and captain_id is not distinct from (p_previous_areas->>id::text)::uuid))
 then raise exception 'اختر المستودع ومناطق متاحة من المحافظة المحددة'; end if;
 if p_team is not null and not exists(select 1 from public.sales_teams where id=p_team and active)
 then raise exception 'الفريق غير متاح'; end if;
 if p_role='supervisor' then
  if not exists(select 1 from public.commerce_settings where p_margin between supervisor_min and supervisor_max and round(p_margin,2)=p_margin)
  then raise exception 'حدد النسبة ضمن حدود ربح المشرفة المعتمدة في الإعدادات'; end if;
  if p_team is null then
   referral:=public.staff_referral_preview(p_referral_code);
   if p_referral_revision is not null and (referral->>'revision')::timestamptz<>p_referral_revision then
    raise exception 'تغيّر التعيين، تحقق من رمز الإحالة مجدداً.';
   end if;
   if (p_manager is not null and p_manager is distinct from (referral->>'manager_auth_id')::uuid)
    or (p_deputy is not null and p_deputy is distinct from (referral->>'deputy_auth_id')::uuid)
   then raise exception 'لا يطابق التعيين رمز الإحالة.'; end if;
   p_manager:=(referral->>'manager_auth_id')::uuid;
   p_deputy:=(referral->>'deputy_auth_id')::uuid;
   if naturecare_private.code_taken(upper(btrim(p_team_code))) then raise exception 'كود الفريق مستخدم. اختر كود انضمام مختلفاً للمسوّقات.'; end if;
  end if;
  if p_team is null and (coalesce(length(btrim(p_team_name)),0) not between 1 and 120 or coalesce(upper(btrim(p_team_code)),'') !~ '^[A-Z0-9]{6,24}$')
  then raise exception 'اختر الفريق أو أدخل اسم الفريق الجديد وكود الانضمام من 6 إلى 24 حرفاً أو رقماً'; end if;
 end if;
 details:=jsonb_build_object('role',p_role,'name',btrim(p_name),'phone',p_phone,'province',p_province,'team',p_team,
 'warehouse',p_warehouse,'areas',p_areas,'margin',p_margin,'team_name',btrim(p_team_name),'team_code',upper(btrim(p_team_code)),'previous',p_previous_supervisor,'previous_areas',p_previous_areas,'manager',p_manager,'deputy',p_deputy,'referral',referral);
 delete from naturecare_private.staff_requests where expires_at<=now();
 insert into naturecare_private.staff_requests(id,actor,details) values(p_request,issuer,details)
 on conflict(id) do update set details=excluded.details,expires_at=excluded.expires_at where staff_requests.actor=issuer;
 if not found then raise exception 'طلب غير صالح'; end if;
 return jsonb_build_object('created',false,'email',p_phone||case when p_role='captain' then '@captain.local' else '@sales.naturecare.local' end);
end $$;
revoke all on function public.staff_prepare(uuid,text,text,text,uuid,uuid,uuid,uuid[],numeric,text,text,text,uuid,uuid,jsonb,text,timestamptz),public.staff_referral_preview(text) from public,anon;
grant execute on function public.staff_prepare(uuid,text,text,text,uuid,uuid,uuid,uuid[],numeric,text,text,text,uuid,uuid,jsonb,text,timestamptz),public.staff_referral_preview(text) to authenticated;

create or replace function naturecare_private.activate_staff() returns trigger language plpgsql security definer set search_path='' as $$
declare ticket uuid:=(new.raw_app_meta_data->>'nc_staff_request')::uuid; r naturecare_private.staff_requests;
 d jsonb; role_name text; province uuid; team uuid; captain uuid; areas uuid[]; changed int; previous text; assignment naturecare_private.leader_assignments;
begin
 if ticket is null then return new; end if;
 delete from naturecare_private.staff_requests where id=ticket and expires_at>now() returning * into r;
 if not found then raise exception 'انتهت مهلة الطلب'; end if;
 perform pg_advisory_xact_lock(61372,1);
 d:=r.details; role_name:=d->>'role'; province:=(d->>'province')::uuid; team:=(d->>'team')::uuid;
 if new.raw_app_meta_data->>'sales_role' is distinct from role_name or new.email is distinct from ((d->>'phone')||case when role_name='captain' then '@captain.local' else '@sales.naturecare.local' end)
 or not (
  exists(select 1 from public.admins where auth_user_id=r.actor and perms is null)
  or (
   public.subscription_is_current()
   and exists(select 1 from owner_private.runtime_state where id and not maintenance)
   and (
    exists(select 1 from public.subscription_owners where user_id=r.actor and active)
    or exists(select 1 from public.admins where auth_user_id=r.actor and 'console:staff:write'=any(perms))
   )
  )
 )
 then raise exception 'تعذر مطابقة طلب الحساب'; end if;
 if role_name in ('marketer','captain','supervisor') and not exists(select 1 from public.delivery_provinces where id=province and active for share)
 then raise exception 'المحافظة غير متاحة'; end if;
 insert into naturecare_private.staff_accounts values(new.id,ticket,r.actor,role_name,d->>'name',d->>'phone',province);
 if role_name='captain' then
  insert into public.captains(name,phone,email,auth_user_id,warehouse_id)
  values(d->>'name',d->>'phone',new.email,new.id,(d->>'warehouse')::uuid) returning id into captain;
  select array_agg(val::uuid) into areas from jsonb_array_elements_text(d->'areas') val;
  update public.delivery_areas set captain_id=captain where id=any(areas) and active and province_id=province and captain_id is not distinct from ((d->'previous_areas')->>id::text)::uuid;
  get diagnostics changed=row_count;
  if changed<>cardinality(areas) or changed=0 then raise exception 'تغير إسناد المناطق، حدّث القائمة'; end if;
 elsif role_name='supervisor' then
  if not exists(select 1 from public.commerce_settings where (d->>'margin')::numeric between supervisor_min and supervisor_max)
  then raise exception 'تغيرت حدود النسبة'; end if;
  if team is null then
   -- Resolve again under lock: a rotation, stop or reassignment between preparation and Auth must abort the whole creation.
   perform pg_advisory_xact_lock(61374,1);
   select * into assignment from naturecare_private.leader_assignments
     where id=(d->'referral'->>'assignment_id')::uuid and active for share;
   if not found or assignment.code is distinct from d->'referral'->>'code'
    or assignment.updated_at is distinct from (d->'referral'->>'revision')::timestamptz
    or not naturecare_private.leader_account_ok(assignment.manager_auth_id)
    or (assignment.deputy_auth_id is not null and not naturecare_private.leader_account_ok(assignment.deputy_auth_id))
   then raise exception 'تغيّر رمز الإحالة أو التعيين، تحقق منه مجدداً.'; end if;
   team:=naturecare_private.create_led_team(new.id,d->>'team_name',d->>'team_code',(d->>'margin')::numeric,
     naturecare_private.assignment_parties(assignment),false);
   insert into naturecare_private.supervisor_profiles(user_id,primary_team_id) values(new.id,team);
  else
   select u.email into previous from public.sales_teams t left join auth.users u on u.id=t.supervisor_auth_id where t.id=team and t.active for update of t;
   if not found or previous is distinct from d->>'previous' then raise exception 'تغيرت مشرفة الفريق'; end if;
   update public.sales_teams set supervisor_auth_id=new.id,default_margin=(d->>'margin')::numeric where id=team;
  end if;
 elsif role_name='marketer' and team is not null then
  if not exists(select 1 from public.sales_teams where id=team and active for share) then raise exception 'الفريق غير متاح'; end if;
  insert into public.marketer_memberships(auth_user_id,team_id,name,phone,province_id)
  values(new.id,team,d->>'name',d->>'phone',province);
 end if;
 return new;
end $$;

notify pgrst,'reload schema';
commit;
