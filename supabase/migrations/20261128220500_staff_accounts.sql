-- Profile and operational records are created in the same transaction as the Auth identity.
create table naturecare_private.staff_accounts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  request_id uuid unique not null,
  created_by uuid not null,
  role text not null check (role in ('captain','marketer','supervisor','manager','deputy')),
  name text not null check (length(name) between 1 and 120),
  phone text unique not null check (phone ~ '^09[0-9]{8}$'),
  province_id uuid references public.delivery_provinces(id)
);
create table naturecare_private.staff_requests (
  id uuid primary key, actor uuid not null, details jsonb not null,
  expires_at timestamptz not null default now() + interval '5 minutes'
);
revoke all on naturecare_private.staff_accounts,naturecare_private.staff_requests from public,anon,authenticated;

create function public.staff_prepare(p_request uuid,p_role text,p_name text,p_phone text,
 p_province uuid default null,p_team uuid default null,p_warehouse uuid default null,
 p_areas uuid[] default '{}',p_margin numeric default null,p_team_name text default null,p_team_code text default null,
 p_previous_supervisor text default null,p_manager uuid default null,p_deputy uuid default null,p_previous_areas jsonb default '{}') returns jsonb language plpgsql security definer set search_path='' as $$
declare issuer uuid:=public.current_business_auth_id(); details jsonb; done naturecare_private.staff_accounts;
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
  if p_team is null and not exists(select 1 from naturecare_private.team_leaders where id=p_manager and role='manager')
  then raise exception 'اختر مديرة المبيعات للفريق الجديد'; end if;
  if p_deputy is not null and not exists(select 1 from naturecare_private.team_leaders where id=p_deputy and role='deputy')
  then raise exception 'اختر حساب نائبة مديرة مبيعات'; end if;
  if p_team is null and (coalesce(length(btrim(p_team_name)),0) not between 1 and 120 or coalesce(upper(btrim(p_team_code)),'') !~ '^[A-Z0-9]{6,24}$')
  then raise exception 'اختر الفريق أو أدخل اسم الفريق الجديد وكود الانضمام من 6 إلى 24 حرفاً أو رقماً'; end if;
 end if;
 details:=jsonb_build_object('role',p_role,'name',btrim(p_name),'phone',p_phone,'province',p_province,'team',p_team,
 'warehouse',p_warehouse,'areas',p_areas,'margin',p_margin,'team_name',btrim(p_team_name),'team_code',upper(btrim(p_team_code)),'previous',p_previous_supervisor,'previous_areas',p_previous_areas,'manager',p_manager,'deputy',p_deputy);
 delete from naturecare_private.staff_requests where expires_at<=now();
 insert into naturecare_private.staff_requests(id,actor,details) values(p_request,issuer,details)
 on conflict(id) do update set details=excluded.details,expires_at=excluded.expires_at where staff_requests.actor=issuer;
 if not found then raise exception 'طلب غير صالح'; end if;
 return jsonb_build_object('created',false,'email',p_phone||case when p_role='captain' then '@captain.local' else '@sales.naturecare.local' end);
end $$;

create function naturecare_private.activate_staff() returns trigger language plpgsql security definer set search_path='' as $$
declare ticket uuid:=(new.raw_app_meta_data->>'nc_staff_request')::uuid; r naturecare_private.staff_requests;
 d jsonb; role_name text; province uuid; team uuid; captain uuid; areas uuid[]; changed int; previous text;
begin
 if ticket is null then return new; end if;
 delete from naturecare_private.staff_requests where id=ticket and expires_at>now() returning * into r;
 if not found then raise exception 'انتهت مهلة الطلب'; end if;
 perform pg_advisory_xact_lock(61372,1);
 d:=r.details; role_name:=d->>'role'; province:=(d->>'province')::uuid; team:=(d->>'team')::uuid;
 if new.raw_app_meta_data->>'sales_role' is distinct from role_name or new.email is distinct from ((d->>'phone')||case when role_name='captain' then '@captain.local' else '@sales.naturecare.local' end)
 or not exists(select 1 from public.admins where auth_user_id=r.actor and perms is null)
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
   if not exists(select 1 from naturecare_private.team_leaders where id=(d->>'manager')::uuid and role='manager')
   or (d->>'deputy' is not null and not exists(select 1 from naturecare_private.team_leaders where id=(d->>'deputy')::uuid and role='deputy'))
   then raise exception 'تغيرت حسابات إدارة الفريق'; end if;
   insert into public.sales_teams(name,join_code,supervisor_auth_id,default_margin,manager_id,deputy_id)
   values(d->>'team_name',d->>'team_code',new.id,(d->>'margin')::numeric,(d->>'manager')::uuid,(d->>'deputy')::uuid);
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
revoke all on function naturecare_private.activate_staff() from public,anon,authenticated;
create trigger nc_staff_after_auth after insert on auth.users for each row
 when (new.raw_app_meta_data ? 'nc_staff_request') execute function naturecare_private.activate_staff();

create function public.staff_assign_marketer(p_user uuid,p_team uuid) returns void language plpgsql security definer set search_path='' as $$
declare a naturecare_private.staff_accounts;
begin
 if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 select * into strict a from naturecare_private.staff_accounts where user_id=p_user and role='marketer' for update;
 if not exists(select 1 from public.sales_teams where id=p_team and active for share) then raise exception 'الفريق غير متاح'; end if;
 insert into public.marketer_memberships(auth_user_id,team_id,name,phone,province_id)
 values(a.user_id,p_team,a.name,a.phone,a.province_id);
end $$;

create function public.staff_directory() returns table(id uuid,role text,name text,phone text,province_id uuid,team_id uuid)
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 return query select a.user_id,a.role,a.name,a.phone,a.province_id,m.team_id from naturecare_private.staff_accounts a
 left join public.marketer_memberships m on m.auth_user_id=a.user_id order by a.name,a.user_id;
end $$;

create function public.staff_my_profile() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('role',a.role,'name',a.name,'province',p.name,'team',t.name,'membership',m.status,
 'teams',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'margin',s.default_margin) order by s.name)
 from public.sales_teams s where s.supervisor_auth_id=a.user_id and s.active),'[]'::jsonb))
 from naturecare_private.staff_accounts a left join public.delivery_provinces p on p.id=a.province_id
 left join public.marketer_memberships m on m.auth_user_id=a.user_id left join public.sales_teams t on t.id=m.team_id
 where a.user_id=public.current_business_auth_id() and public.subscription_is_current() and public.owner_runtime_available()
$$;

-- A managed sales manager or supervisor cannot self-enrol as a marketer.
create function naturecare_private.enforce_marketer_role() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if exists(select 1 from naturecare_private.staff_accounts where user_id=new.auth_user_id and role<>'marketer')
 then raise exception 'يلزم حساب مسوّقة'; end if;
 return new;
end $$;
create trigger nc_membership_role before insert or update of auth_user_id on public.marketer_memberships
for each row execute function naturecare_private.enforce_marketer_role();
revoke all on function naturecare_private.enforce_marketer_role() from public,anon,authenticated;
revoke all on function public.staff_prepare(uuid,text,text,text,uuid,uuid,uuid,uuid[],numeric,text,text,text,uuid,uuid,jsonb),public.staff_assign_marketer(uuid,uuid),public.staff_directory(),public.staff_my_profile() from public,anon,authenticated;
grant execute on function public.staff_prepare(uuid,text,text,text,uuid,uuid,uuid,uuid[],numeric,text,text,text,uuid,uuid,jsonb),public.staff_assign_marketer(uuid,uuid),public.staff_directory(),public.staff_my_profile() to authenticated;

create function public.staff_set_default_margin(p_team uuid,p_margin numeric) returns void language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(61372,1);
 if not public.subscription_is_current() or not public.owner_runtime_available() then raise exception 'الاشتراك غير متاح'; end if;
 if not exists(select 1 from public.commerce_settings where p_margin between supervisor_min and supervisor_max and round(p_margin,2)=p_margin)
 then raise exception 'النسبة خارج حدود ربح المشرفة'; end if;
 update public.sales_teams set default_margin=p_margin where id=p_team and active and supervisor_auth_id=naturecare_private.sales_actor();
 if not found then raise exception 'غير مسموح'; end if;
end $$;
revoke all on function public.staff_set_default_margin(uuid,numeric) from public,anon,authenticated;
grant execute on function public.staff_set_default_margin(uuid,numeric) to authenticated;
