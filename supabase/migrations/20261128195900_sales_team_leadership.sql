alter table public.sales_teams
  add column manager_id uuid references auth.users(id) on delete set null,
  add column deputy_id uuid references auth.users(id) on delete set null;
create index sales_teams_manager on public.sales_teams(manager_id);
create index sales_teams_deputy on public.sales_teams(deputy_id);

-- Role assignments come from administrator-owned metadata or an established supervisor assignment.
create view naturecare_private.team_leaders as
select u.id, coalesce(nullif(u.raw_user_meta_data->>'name',''),u.email,u.phone) as name,
  coalesce(nullif(u.raw_app_meta_data->>'sales_role',''),
    case when exists(select from public.sales_teams t where t.supervisor_auth_id=u.id) then 'supervisor' end) as role
from auth.users u
where coalesce(u.email_confirmed_at,u.phone_confirmed_at) is not null
  and (u.banned_until is null or u.banned_until<=now())
  and not exists(select from public.admins a where a.auth_user_id=u.id)
  and not exists(select from public.captains c where c.auth_user_id=u.id)
  and not exists(select from public.subscription_owners o where o.user_id=u.id)
  and not exists(select from public.marketer_memberships m where m.auth_user_id=u.id);

create function public.team_directory() returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object(
    'accounts',coalesce((select jsonb_agg(l order by l.name,l.id) from naturecare_private.team_leaders l where role in ('supervisor','manager','deputy')),'[]'::jsonb),
    'teams',coalesce((select jsonb_agg(to_jsonb(t)||jsonb_build_object('supervisor_id',t.supervisor_auth_id) order by t.name,t.id) from public.sales_teams t),'[]'::jsonb));
end $$;

create function public.save_sales_team(p_id uuid,p_data jsonb) returns uuid language plpgsql security definer set search_path='' as $$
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
  if not exists(select from naturecare_private.team_leaders where id=supervisor and role='supervisor') then raise exception 'اختر مشرفة فعالة'; end if;
  if manager is null and not exists(select from public.sales_teams where id=p_id and manager_id is null) then raise exception 'اختر مديرة المبيعات'; end if;
  if manager is not null and not exists(select from naturecare_private.team_leaders where id=manager and role='manager') then raise exception 'اختر حساب مديرة مبيعات فعالاً'; end if;
  if deputy is not null and not exists(select from naturecare_private.team_leaders where id=deputy and role='deputy') then raise exception 'اختر حساب نائبة فعالاً'; end if;
  if exists(select from public.sales_teams where join_code=code and id<>p_id) then raise exception 'كود الانضمام مستخدم لفريق آخر'; end if;
  if nullif(p_data->>'default_margin','') is not null and not exists(select from public.commerce_settings
    where (p_data->>'default_margin')::numeric between supervisor_min and supervisor_max) then raise exception 'راجع حدود نسبة المشرفة'; end if;
  insert into public.sales_teams(id,name,join_code,supervisor_auth_id,manager_id,deputy_id,default_margin,active)
  values(p_id,team_name,code,supervisor,manager,deputy,coalesce((select supervisor_min from public.commerce_settings where id),0),coalesce((p_data->>'active')::boolean,true))
  on conflict(id) do update set name=excluded.name,join_code=excluded.join_code,supervisor_auth_id=excluded.supervisor_auth_id,
    manager_id=excluded.manager_id,deputy_id=excluded.deputy_id,active=excluded.active,
    default_margin=coalesce(nullif(p_data->>'default_margin','')::numeric,public.sales_teams.default_margin);
  return p_id;
end $$;
revoke all on function public.team_directory(),public.save_sales_team(uuid,jsonb) from public,anon;
grant execute on function public.team_directory(),public.save_sales_team(uuid,jsonb) to authenticated;
