begin;
-- A title belongs to a person. Their supervisory and paid positions belong to each team.
create table naturecare_private.sales_profiles(
 user_id uuid primary key references naturecare_private.staff_accounts(user_id),
 general_id uuid references naturecare_private.sales_profiles(user_id),
 assignment_id uuid unique references naturecare_private.leader_assignments(id) deferrable initially deferred,
 assigned_by uuid not null references auth.users(id),
 assigned_at timestamptz not null default now(),
 check(general_id<>user_id)
);
create index sales_profile_parent on naturecare_private.sales_profiles(general_id);
create table naturecare_private.sales_titles_pending(
 request_id uuid primary key, actor uuid not null, phone text not null, general_id uuid,
 expires_at timestamptz not null default now()+interval '15 minutes'
);
revoke all on naturecare_private.sales_profiles,naturecare_private.sales_titles_pending from public,anon,authenticated,service_role;

create function naturecare_private.sales_owner() returns uuid language plpgsql stable security definer set search_path='' as $$
begin
 if not coalesce(public.is_admin() and public.is_subscription_owner(),false) then raise exception 'هذه العملية لمالك النظام فقط'; end if;
 return public.current_business_auth_id();
end $$;

-- A manager has one immutable referral, even if older assignment editors are used.
create function naturecare_private.guard_sales_code() returns trigger language plpgsql security definer set search_path='' as $$
declare p naturecare_private.sales_profiles;
begin
 if tg_op='UPDATE' and exists(select from naturecare_private.sales_profiles where assignment_id=old.id)
    and (new.id,new.code,new.manager_auth_id,new.deputy_auth_id,new.holder) is distinct from
        (old.id,old.code,old.manager_auth_id,old.deputy_auth_id,old.holder) then
    raise exception 'رمز المديرة ثابت وكذلك صاحبته'; end if;
 select * into p from naturecare_private.sales_profiles where user_id=case when new.holder='manager' then new.manager_auth_id else new.deputy_auth_id end;
 if found and (new.id is distinct from p.assignment_id or new.holder<>'manager' or new.deputy_auth_id is distinct from p.general_id)
 then raise exception 'حدّد الرمز الثابت من حساب المديرة'; end if;
 if exists(select from naturecare_private.sales_profiles where user_id=new.manager_auth_id and general_id is not null
    and (new.holder<>'manager' or general_id is distinct from new.deputy_auth_id))
 then raise exception 'راجعي ارتباط المديرة العامة'; end if;
 return new;
end $$;
create trigger sales_fixed_referral before insert or update on naturecare_private.leader_assignments
 for each row execute function naturecare_private.guard_sales_code();

-- The admin list, team counts and detail all read the same set. A single team can match several positions.
create or replace function naturecare_private.leader_teams(p_user uuid,p_role text) returns setof public.sales_teams
language sql stable security definer set search_path='' as $$
 select t.* from public.sales_teams t
 where (p_role='supervisor' and t.supervisor_auth_id=p_user)
    or (p_role='deputy' and t.deputy_id=p_user)
    or (p_role='manager' and (t.manager_id=p_user
      or (exists(select from naturecare_private.sales_profiles p where p.user_id=p_user)
       and (t.supervisor_auth_id=p_user or t.deputy_id=p_user))))
$$;

create function public.sales_titles() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 return coalesce((select jsonb_agg(jsonb_build_object('id',p.user_id,'name',a.name,'general',p.general_id,
   'parent',g.name,
   'supervised',array(select t.id from public.sales_teams t where t.supervisor_auth_id=p.user_id),
   'indirect',array(select t.id from public.sales_teams t where t.deputy_id=p.user_id),
   'direct',array(select t.id from public.sales_teams t where t.manager_id=p.user_id),
   'enabled',naturecare_private.leader_account_ok(p.user_id),'fixed',p.assignment_id is not null) order by a.name,p.user_id)
   from naturecare_private.sales_profiles p join naturecare_private.staff_accounts a on a.user_id=p.user_id
   left join naturecare_private.staff_accounts g on g.user_id=p.general_id),'[]'::jsonb);
end $$;

create function public.sales_fix_referral(p_user uuid,p_code text) returns void language plpgsql security definer set search_path='' as $$
declare actor uuid:=naturecare_private.sales_owner(); p naturecare_private.sales_profiles; a uuid:=gen_random_uuid();
 code text:=naturecare_private.code_norm(p_code);
begin
 perform pg_advisory_xact_lock(61374,1);
 select * into p from naturecare_private.sales_profiles where user_id=p_user for update;
 if not found or p.assignment_id is not null then raise exception 'تم تثبيت الرمز أو تغيّر الحساب'; end if;
 if coalesce(code,'') !~ '^[A-Z][A-Z0-9]{7}$' then raise exception 'أدخل ٨ خانات تبدأ بحرف لاتيني'; end if;
 update naturecare_private.sales_profiles set assignment_id=a where user_id=p_user;
 perform public.admin_leader_assignment_save(a,jsonb_build_object('manager_auth_id',p_user,'deputy_auth_id',p.general_id,
   'holder','manager','code',code));
 update public.sales_teams set leader_assignment_id=a where manager_id=p_user and deputy_id is not distinct from p.general_id
   and leader_assignment_id is null and not leader_shares_swapped;
end $$;

-- Bind an owner-selected title to the existing staff-create transaction. A failed Auth insert grants nothing.
create function public.sales_prepare_title(p_request uuid,p_phone text,p_general uuid) returns void
language plpgsql security definer set search_path='' as $$
declare actor uuid:=naturecare_private.sales_owner();
begin
 perform pg_advisory_xact_lock(hashtextextended(p_request::text,0));
 if p_general is not null and not exists(select from naturecare_private.sales_profiles where user_id=p_general
    and general_id is null and naturecare_private.leader_account_ok(user_id)) then raise exception 'اختر مديرة مبيعات عامة مفعّلة'; end if;
 if coalesce(p_phone,'') !~ '^09[0-9]{8}$' then raise exception 'رقم غير صالح'; end if;
 delete from naturecare_private.sales_titles_pending where expires_at<now();
 if exists(select from naturecare_private.staff_accounts where request_id=p_request) then return; end if;
 insert into naturecare_private.sales_titles_pending(request_id,actor,phone,general_id) values(p_request,actor,p_phone,p_general)
 on conflict(request_id) do update set phone=excluded.phone,general_id=excluded.general_id where sales_titles_pending.actor=excluded.actor;
end $$;
create function naturecare_private.apply_sales_title() returns trigger language plpgsql security definer set search_path='' as $$
declare a naturecare_private.sales_titles_pending;
begin
 delete from naturecare_private.sales_titles_pending where request_id=new.request_id returning * into a;
 if found then
  if new.role<>'manager' or a.actor<>new.created_by or a.phone<>new.phone or a.expires_at<=now()
   or (a.general_id is not null and not naturecare_private.leader_account_ok(a.general_id))
   then raise exception 'تغيّرت بيانات المديرة، أعِد فتح النموذج'; end if;
  insert into naturecare_private.sales_profiles(user_id,general_id,assigned_by) values(new.user_id,a.general_id,new.created_by);
 end if;
 return new;
end $$;
create trigger sales_title_for_staff after insert on naturecare_private.staff_accounts for each row execute function naturecare_private.apply_sales_title();

-- Promotion keeps the same login and team. Only the general directly responsible for the supervisor may initiate it.
create function public.sales_promote_supervisor(p_team uuid,p_supervisor uuid) returns uuid language plpgsql security definer set search_path='' as $$
declare me uuid:=naturecare_private.sales_actor();
begin
 perform pg_advisory_xact_lock(61372,1);
 if me is null or not public.subscription_is_current() or not public.owner_runtime_available()
  or not exists(select from naturecare_private.sales_profiles where user_id=me and general_id is null)
  or not naturecare_private.leader_account_ok(me) or not naturecare_private.leader_account_ok(p_supervisor)
  or not exists(select from public.sales_teams t where id=p_team and active and supervisor_auth_id=p_supervisor
    and (manager_id=me or deputy_id=me) for update)
  or exists(select from naturecare_private.leader_assignments where manager_auth_id=p_supervisor or deputy_auth_id=p_supervisor)
 then raise exception 'الترقية متاحة للمديرة العامة ضمن فرقها فقط'; end if;
 update naturecare_private.staff_accounts set role='manager' where user_id=p_supervisor and role='supervisor';
 if not found then raise exception 'يلزم حساب مشرفة فريق'; end if;
 update auth.users set raw_app_meta_data=jsonb_set(coalesce(raw_app_meta_data,'{}'::jsonb),'{sales_role}','"manager"') where id=p_supervisor;
 insert into naturecare_private.sales_profiles(user_id,general_id,assigned_by) values(p_supervisor,me,me);
 return p_supervisor;
end $$;

revoke all on function naturecare_private.sales_owner(),naturecare_private.guard_sales_code(),naturecare_private.apply_sales_title(),
 public.sales_titles(),public.sales_fix_referral(uuid,text),public.sales_prepare_title(uuid,text,uuid),
 public.sales_promote_supervisor(uuid,uuid) from public,anon,authenticated;
grant execute on function public.sales_titles(),public.sales_fix_referral(uuid,text),public.sales_prepare_title(uuid,text,uuid),
 public.sales_promote_supervisor(uuid,uuid) to authenticated;
insert into naturecare_private.console_rpc_access(rpc,section,write_required) values ('sales_titles','staff',false);
create or replace function public.save_sales_team(p_id uuid,p_data jsonb) returns uuid language plpgsql security definer set search_path='' as $$
declare
  supervisor uuid := nullif(p_data->>'supervisor_id','')::uuid;
  manager uuid := nullif(p_data->>'manager_id','')::uuid;
  deputy uuid := nullif(p_data->>'deputy_id','')::uuid;
  code text := upper(btrim(p_data->>'join_code'));
  team_name text := btrim(p_data->>'name');
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  perform pg_advisory_xact_lock(61372,1);
  if p_id is null or coalesce(length(team_name),0) not between 1 and 120 then raise exception 'أدخل اسم الفريق'; end if;
  if coalesce(code,'') !~ '^[A-Z0-9]{6,24}$' then raise exception 'أدخل كوداً من 6 إلى 24 حرفاً إنكليزياً أو رقماً'; end if;
  perform id from auth.users where id in (supervisor,manager,deputy) order by id for share;
  if not exists(select from naturecare_private.team_leaders where id=supervisor and
      (role='supervisor' or (role='manager' and exists(select from naturecare_private.sales_profiles where user_id=supervisor)))) then raise exception 'اختر مشرفة فعالة'; end if;
  if manager is null and not exists(select from public.sales_teams where id=p_id and manager_id is null) then raise exception 'اختر مديرة المبيعات'; end if;
  if manager is not null and not exists(select from naturecare_private.team_leaders where id=manager and role='manager') then raise exception 'اختر حساب مديرة مبيعات فعالاً'; end if;
  if exists(select from naturecare_private.sales_profiles where user_id=manager) then
    if deputy is not null and not exists(select from naturecare_private.sales_profiles where user_id=manager and general_id=deputy)
     then raise exception 'لا تطابق المديرة العامة ارتباط الحساب'; end if;
    select general_id into deputy from naturecare_private.sales_profiles where user_id=manager;
    if deputy is not null and not naturecare_private.leader_account_ok(deputy) then raise exception 'المديرة العامة غير متاحة'; end if;
  elsif deputy is not null and not exists(select from naturecare_private.team_leaders where id=deputy and role='deputy') then raise exception 'اختر حساب نائبة فعالاً'; end if;
  if (supervisor=manager or supervisor=deputy) and exists(select from naturecare_private.sales_profiles where user_id=supervisor)
    then raise exception 'لا تجمع المشرفة حصة مبيعات على فريقها الشخصي'; end if;
  if exists(select from public.sales_teams where join_code=code and id<>p_id) then raise exception 'كود الانضمام مستخدم لفريق آخر'; end if;
  if nullif(p_data->>'default_margin','') is not null and not exists(select from public.commerce_settings
    where (p_data->>'default_margin')::numeric between supervisor_min and supervisor_max) then raise exception 'راجع حدود نسبة المشرفة'; end if;
  insert into public.sales_teams(id,name,join_code,supervisor_auth_id,manager_id,deputy_id,default_margin,active)
  values(p_id,team_name,code,supervisor,manager,deputy,coalesce((select supervisor_min from public.commerce_settings where id),0),coalesce((p_data->>'active')::boolean,true))
  on conflict(id) do update set name=excluded.name,join_code=excluded.join_code,supervisor_auth_id=excluded.supervisor_auth_id,
    manager_id=excluded.manager_id,deputy_id=excluded.deputy_id,active=excluded.active,
    default_margin=coalesce(nullif(p_data->>'default_margin','')::numeric,public.sales_teams.default_margin);
  update public.sales_teams t set leader_assignment_id=p.assignment_id,leader_shares_swapped=false
    from naturecare_private.sales_profiles p where t.id=p_id and p.user_id=manager;
  return p_id;
end $$;

-- The supervision workspace follows the actual active assignment, not just the directory title.
create or replace function naturecare_private.supervisor_storefront_enabled(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is not null and public.subscription_is_current() and public.owner_runtime_available()
    and exists (select 1 from naturecare_private.staff_accounts a where a.user_id=p_user and (a.role='supervisor'
      or (a.role='manager' and exists(select from naturecare_private.sales_profiles sp where sp.user_id=p_user))))
    and naturecare_private.leader_account_ok(p_user)
    and not exists (select 1 from public.subscription_owners s where s.user_id=p_user)
    and exists (select 1 from public.sales_teams t where t.supervisor_auth_id=p_user and t.active)
$$;
create or replace function public.staff_my_profile() returns jsonb language sql stable security definer set search_path='' as $$
 select jsonb_build_object('role',case when sp.user_id is not null and naturecare_private.supervisor_storefront_enabled(a.user_id)
   then 'supervisor' else a.role end,'sales_title',case when sp.user_id is null then null when sp.general_id is null then 'general' else 'team' end,'name',a.name,'province',p.name,'team',t.name,'membership',m.status,
 'must_change_password',naturecare_private.must_change_password(a.user_id),
 'teams',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'margin',s.default_margin) order by s.name)
 from public.sales_teams s where s.supervisor_auth_id=a.user_id and s.active),'[]'::jsonb))
 from naturecare_private.staff_accounts a left join naturecare_private.sales_profiles sp on sp.user_id=a.user_id left join public.delivery_provinces p on p.id=a.province_id
 left join public.marketer_memberships m on m.auth_user_id=a.user_id left join public.sales_teams t on t.id=m.team_id
 where a.user_id=public.current_business_auth_id() and public.subscription_is_current() and public.owner_runtime_available()
$$;
create or replace function public.marketer_account() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); me uuid;
begin
  if member is null then
    me := naturecare_private.supervisor_storefront_user();
    if me is null then raise exception 'يتطلب عضوية نشطة'; end if;
    return (select jsonb_build_object('id',a.user_id,'name',a.name,'phone',a.phone,'avatar_path',a.supervisor_avatar_path)
      from naturecare_private.staff_accounts a where a.user_id=me and a.role in ('supervisor','manager'));
  end if;
  return (select jsonb_build_object('id',m.auth_user_id,'name',coalesce(a.name,m.name),
    'phone',coalesce(a.phone,m.phone),'avatar_path',m.avatar_path)
    from public.marketer_memberships m
    left join naturecare_private.staff_accounts a on a.user_id=m.auth_user_id and a.role='marketer' where m.id=member);
end $$;

create or replace function public.marketer_update_profile(p_name text default null, p_avatar boolean default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare uid uuid := public.current_business_auth_id(); member uuid := naturecare_private.member_id();
  clean text := nullif(regexp_replace(btrim(p_name),'[[:space:]]+',' ','g'),'');
  picture text := case when p_avatar then uid::text || '/avatar.jpg' else null end;
begin
  if uid is null or (member is null and naturecare_private.supervisor_storefront_user() is distinct from uid) then
    raise exception 'يتطلب عضوية نشطة';
  end if;
  if p_name is not null and coalesce(char_length(clean),0) not between 2 and 120 then
    raise exception 'اكتبي اسماً من حرفين إلى 120 حرفاً';
  end if;
  if member is null then
    update naturecare_private.staff_accounts set name=coalesce(clean,name),
      supervisor_avatar_path=case when p_avatar is null then supervisor_avatar_path else picture end
    where user_id=uid and role in ('supervisor','manager');
  else
    if p_name is not null then
      update naturecare_private.staff_accounts set name=clean where user_id=uid and role='marketer';
    end if;
    update public.marketer_memberships set name=coalesce(clean,name),
      avatar_path=case when p_avatar is null then avatar_path else picture end where id=member;
    if p_name is not null then
      update public.marketers set name=clean where id=(select marketer_id from public.marketer_memberships where id=member);
    end if;
  end if;
  return public.marketer_account();
end $$;

notify pgrst,'reload schema';
commit;
