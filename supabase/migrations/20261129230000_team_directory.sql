-- Sales teams for the console at scale (thousands of teams): a short team number, one paginated list computed on the
-- server with search and filters by supervisor, sales manager and deputy, the filter choices, and one team's details.
-- Editing stays in save_sales_team (name, code, supervisor, sales manager, deputy, margin, active).

alter table public.sales_teams add column team_no bigint generated always as identity;
create unique index sales_teams_team_no on public.sales_teams (team_no);
create index if not exists sales_teams_name on public.sales_teams (name, id);

-- Leader filter: null = any, 'none' = no one assigned, otherwise a user id.
create function naturecare_private.leader_matches(p_value uuid, p_filter text) returns boolean
language sql immutable set search_path = '' as $$
  select case when nullif(p_filter, '') is null then true when p_filter = 'none' then p_value is null
    else p_value is not distinct from p_filter::uuid end
$$;
revoke all on function naturecare_private.leader_matches(uuid, text) from public, anon, authenticated;

create function public.admin_team_directory(p_filters jsonb default '{}'::jsonb, p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'::jsonb);
  pat text := naturecare_private.like_pattern(f ->> 'search');
  num bigint := case when btrim(coalesce(f ->> 'search', '')) ~ '^[0-9]{1,18}$' then btrim(f ->> 'search')::bigint end;
  sup text := f ->> 'supervisor'; mgr text := f ->> 'manager'; dep text := f ->> 'deputy';
  st text := coalesce(nullif(f ->> 'status', ''), 'all');
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 100); off integer := greatest(coalesce(p_offset, 0), 0);
  total bigint; rows jsonb;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if st not in ('all', 'active', 'inactive') then raise exception 'حالة غير معروفة'; end if;
  for sup in select unnest(array[f ->> 'supervisor', f ->> 'manager', f ->> 'deputy']) loop
    if nullif(sup, '') is not null and sup <> 'none' and sup !~ '^[0-9a-f-]{36}$' then raise exception 'فلتر غير صالح'; end if;
  end loop;
  sup := f ->> 'supervisor';
  select count(*) into total from public.sales_teams t
  where (pat is null or lower(t.name) like pat or lower(t.join_code) like pat or t.team_no = num)
    and naturecare_private.leader_matches(t.supervisor_auth_id, sup) and naturecare_private.leader_matches(t.manager_id, mgr)
    and naturecare_private.leader_matches(t.deputy_id, dep) and (st = 'all' or t.active = (st = 'active'));
  select coalesce(jsonb_agg(r order by r.team_no), '[]'::jsonb) into rows from (
    select t.id, t.team_no, t.name, t.join_code code, t.active, t.default_margin margin,
      t.supervisor_auth_id supervisor_id, case when t.supervisor_auth_id is null then null else naturecare_private.person_name(t.supervisor_auth_id) end supervisor,
      t.manager_id, case when t.manager_id is null then null else naturecare_private.person_name(t.manager_id) end manager,
      t.deputy_id, case when t.deputy_id is null then null else naturecare_private.person_name(t.deputy_id) end deputy,
      (select count(*) from public.marketer_memberships m where m.team_id = t.id and m.status = 'approved') marketers,
      (select count(*) from public.marketer_memberships m where m.team_id = t.id and m.status = 'pending') pending
    from public.sales_teams t
    where (pat is null or lower(t.name) like pat or lower(t.join_code) like pat or t.team_no = num)
      and naturecare_private.leader_matches(t.supervisor_auth_id, sup) and naturecare_private.leader_matches(t.manager_id, mgr)
      and naturecare_private.leader_matches(t.deputy_id, dep) and (st = 'all' or t.active = (st = 'active'))
    order by t.team_no limit lim offset off) r;
  return jsonb_build_object('total', total, 'offset', off, 'limit', lim, 'rows', rows,
    'summary', jsonb_build_object('teams', (select count(*) from public.sales_teams), 'active', (select count(*) from public.sales_teams where active),
      'approved', (select count(*) from public.marketer_memberships where status = 'approved'),
      'pending', (select count(*) from public.marketer_memberships where status = 'pending')));
end $$;

-- The people who lead at least one team, for the three filters, with how many teams each leads.
create function public.admin_team_filters() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  return jsonb_build_object(
    'supervisors', coalesce((select jsonb_agg(x order by x.name, x.id) from (select l id, naturecare_private.person_name(l) name, count(*) teams
      from (select supervisor_auth_id l from public.sales_teams where supervisor_auth_id is not null) s group by l) x), '[]'::jsonb),
    'managers', coalesce((select jsonb_agg(x order by x.name, x.id) from (select l id, naturecare_private.person_name(l) name, count(*) teams
      from (select manager_id l from public.sales_teams where manager_id is not null) s group by l) x), '[]'::jsonb),
    'deputies', coalesce((select jsonb_agg(x order by x.name, x.id) from (select l id, naturecare_private.person_name(l) name, count(*) teams
      from (select deputy_id l from public.sales_teams where deputy_id is not null) s group by l) x), '[]'::jsonb));
end $$;

create function public.admin_team_details(p_team uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  select * into t from public.sales_teams where id = p_team;
  if not found then raise exception 'الفريق غير موجود'; end if;
  return jsonb_build_object('id', t.id, 'team_no', t.team_no, 'name', t.name, 'code', t.join_code, 'active', t.active, 'margin', t.default_margin,
    'supervisor', case when t.supervisor_auth_id is null then null else jsonb_build_object('id', t.supervisor_auth_id,
      'name', naturecare_private.person_name(t.supervisor_auth_id), 'phone', naturecare_private.login_phone(t.supervisor_auth_id)) end,
    'manager', case when t.manager_id is null then null else jsonb_build_object('id', t.manager_id,
      'name', naturecare_private.person_name(t.manager_id), 'phone', naturecare_private.login_phone(t.manager_id)) end,
    'deputy', case when t.deputy_id is null then null else jsonb_build_object('id', t.deputy_id,
      'name', naturecare_private.person_name(t.deputy_id), 'phone', naturecare_private.login_phone(t.deputy_id)) end,
    'members', (select jsonb_build_object('approved', count(*) filter (where status = 'approved'), 'pending', count(*) filter (where status = 'pending'),
        'suspended', count(*) filter (where status = 'suspended'), 'rejected', count(*) filter (where status = 'rejected'))
      from public.marketer_memberships where team_id = t.id),
    'product_margins', (select count(*) from public.team_product_margins where team_id = t.id),
    'orders', (select jsonb_build_object('delivered', count(*) filter (where o.status = 'delivered'), 'returned', count(*) filter (where o.status = 'returned'),
        'open', count(*) filter (where o.status not in ('delivered', 'cancelled', 'returned')))
      from public.orders o join public.marketer_memberships m on m.id = o.membership_id where m.team_id = t.id));
end $$;

revoke all on function public.admin_team_directory(jsonb, integer, integer), public.admin_team_filters(), public.admin_team_details(uuid) from public, anon;
grant execute on function public.admin_team_directory(jsonb, integer, integer), public.admin_team_filters(), public.admin_team_details(uuid) to authenticated;
