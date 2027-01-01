-- Sales 8.0. Read-only manager views. Team metrics use today's active assignments and origin_team_id.
-- Never use this scope to calculate an entitlement: money belongs to the payee on the historical ledger.
begin;

create function naturecare_private.sales_workspace_role(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when a.role = 'manager' and p.user_id is not null
      then case when p.general_id is null then 'general' else 'manager' end
    when a.role = 'supervisor' and exists (
      select 1 from public.sales_teams t where t.active and t.supervisor_auth_id = a.user_id
    ) then 'supervisor'
  end
  from naturecare_private.staff_accounts a left join naturecare_private.sales_profiles p on p.user_id = a.user_id
  where a.user_id = p_user and p_user = naturecare_private.sales_actor()
    and public.subscription_is_current() and public.owner_runtime_available()
    and naturecare_private.leader_account_ok(p_user) and not naturecare_private.must_change_password(p_user)
$$;

-- The current sales profile links a team manager to her general manager. An old paid deputy slot,
-- a supervisor's delegated team deputy, or a referral code by itself does not grant access.
create function naturecare_private.sales_workspace_teams(p_user uuid, p_role text)
returns table(team_id uuid, team_no bigint, team_name text, kind text, supervisor_id uuid, manager_id uuid)
language sql stable set search_path = '' as $$
  select t.id, t.team_no, t.name,
    case when t.supervisor_auth_id = p_user then 'own' when t.manager_id = p_user then 'direct' else 'via' end,
    t.supervisor_auth_id, t.manager_id
  from public.sales_teams t
  left join naturecare_private.sales_profiles sub on sub.user_id = t.manager_id
  where t.active and p_role is not null and (
    t.supervisor_auth_id = p_user
    or (p_role in ('manager','general') and t.manager_id = p_user)
    or (p_role = 'general' and t.deputy_id = p_user and sub.general_id = p_user)
  )
$$;

revoke all on function naturecare_private.sales_workspace_role(uuid),
  naturecare_private.sales_workspace_teams(uuid,text) from public, anon, authenticated, service_role;

-- The account card only needs this inexpensive lookup. No orders or item totals on app startup.
create function public.sales_workspace_identity() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.current_business_auth_id();
  access_role text := naturecare_private.sales_workspace_role(me);
  own public.sales_teams;
begin
  if access_role is null then return null; end if;
  own := naturecare_private.my_primary_team(me);
  return (select jsonb_build_object(
      'userId', a.user_id, 'role', access_role, 'name', a.name,
      'ownTeam', case when own.id is not null then jsonb_build_object('id',own.id,'number',own.team_no,'name',own.name) end,
      'teamCount', (select count(*) from naturecare_private.sales_workspace_teams(me,access_role)),
      'referralCode', l.code)
    from naturecare_private.staff_accounts a
    left join naturecare_private.sales_profiles p on p.user_id = a.user_id
    left join naturecare_private.leader_assignments l on l.id = p.assignment_id
      and l.manager_auth_id = a.user_id and l.holder = 'manager' and l.active
    where a.user_id = me);
end $$;

-- Two equally long Damascus calendar windows in a single read. Team value matches supervisor_home:
-- delivered items minus actual refunds, excluding delivery fees. Group before joining products,
-- challenges or members, so units, orders and sellers cannot multiply each other.
create function public.sales_workspace_metrics(p_days integer default 30) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.current_business_auth_id();
  access_role text := naturecare_private.sales_workspace_role(me);
  as_of timestamptz := now();
  today date := (as_of at time zone 'Asia/Damascus')::date;
  first_day date;
  result jsonb;
begin
  if access_role is null then return null; end if;
  if p_days is null or p_days not between 1 and 90 then raise exception 'اختاري فترة من يوم إلى ٩٠ يوماً'; end if;
  first_day := today + 1 - p_days;
  with teams as materialized (
    select * from naturecare_private.sales_workspace_teams(me,access_role)
  ), windows as (
    select true as recent, first_day::timestamp at time zone 'Asia/Damascus' as since, as_of as until
    union all
    select false, (first_day - p_days)::timestamp at time zone 'Asia/Damascus',
      first_day::timestamp at time zone 'Asia/Damascus'
  ), members as (
    select m.team_id, count(*) as n
    from teams t join public.marketer_memberships m on m.team_id = t.team_id and m.status = 'approved'
    join public.marketers mk on mk.id = m.marketer_id and mk.active
    group by m.team_id
  ), pointed as (
    select o.origin_team_id as team_id,
      max(o.delivered_at) filter (where o.status = 'delivered' and o.delivered_at < as_of) as last_delivery,
      count(*) filter (where o.status not in ('delivered','cancelled','returned')) as open_now,
      count(*) filter (where o.status not in ('delivered','cancelled','returned')
        and o.created_at < as_of - interval '48 hours') as late_now
    from teams t join public.orders o on o.origin_team_id = t.team_id
    where o.seller_role = 'marketer' and o.created_at < as_of
    group by o.origin_team_id
  ), created as (
    select o.origin_team_id as team_id, w.recent, count(*) as n
    from teams t join public.orders o on o.origin_team_id = t.team_id
    join windows w on o.created_at >= w.since and o.created_at < w.until
    where o.seller_role = 'marketer' and o.status <> 'cancelled'
    group by o.origin_team_id, w.recent
  ), delivered as materialized (
    select o.origin_team_id as team_id, o.id, w.recent, o.seller_role = 'supervisor' as personal,
      o.membership_id, o.items_total - o.wallet_refunded_total as net
    from teams t join public.orders o on o.origin_team_id = t.team_id
    join windows w on o.delivered_at >= w.since and o.delivered_at < w.until
    where o.status = 'delivered' and (o.seller_role = 'marketer'
      or (o.seller_role = 'supervisor' and o.seller_auth_id = t.supervisor_id and o.membership_id is null))
  ), totals as (
    select d.team_id, d.recent, count(*) filter (where not d.personal) as delivered,
      count(distinct d.membership_id) filter (where not d.personal) as active,
      sum(d.net) filter (where not d.personal) as sales,
      count(*) filter (where d.personal) as private_delivered, sum(d.net) filter (where d.personal) as personal
    from delivered d group by d.team_id, d.recent
  ), contests as (
    select c.team_id, w.recent, count(*) as n
    from teams t join naturecare_private.team_challenges c on c.team_id = t.team_id
    join windows w on c.published_at >= w.since and c.published_at < w.until
    where c.state not in ('draft','cancelled') group by c.team_id, w.recent
  ), lines as (
    select d.*, i.product_id, sum(i.qty - i.wallet_returned_qty) as units,
      sum((i.qty - i.wallet_returned_qty) * i.unit_price) as gross
    from delivered d join public.order_items i on i.order_id = d.id
    where i.qty > i.wallet_returned_qty
    group by d.id, d.team_id, d.recent, d.personal, d.membership_id, d.net, i.product_id
  ), valued as (
    select l.*, sum(gross) over (partition by id) as base,
      sum(gross) over (partition by id order by product_id) as running
    from lines l
  ), allocated as (
    -- Apportion a basket discount across retained items. Rounding cumulative totals rather than
    -- isolated lines preserves the exact order net, down to the last cent. A gift contributes no money.
    select v.*, case when base > 0 then
      round(net * running / base,2) - round(net * (running - gross) / base,2) else 0 end as amount
    from valued v
  ), units as (
    select team_id, recent, product_id,
      sum(units) filter (where not personal) as qty, sum(amount) filter (where not personal) as sales,
      sum(units) filter (where personal) as personal_qty, sum(amount) filter (where personal) as personal_sales
    from allocated group by team_id, recent, product_id
  ), products as (
    select u.team_id, u.recent, jsonb_agg(jsonb_build_object(
      'id', p.id, 'name', p.name, 'quantity', coalesce(u.qty,0), 'sales', coalesce(u.sales,0),
      'personalQuantity',coalesce(u.personal_qty,0),'personalSales',coalesce(u.personal_sales,0)
    ) order by p.name, p.id) as products
    from units u join public.products p on p.id = u.product_id group by u.team_id, u.recent
  ), periods as (
    select t.team_id, jsonb_object_agg(case when w.recent then 'current' else 'previous' end, jsonb_build_object(
      'sales',coalesce(d.sales,0), 'delivered',coalesce(d.delivered,0), 'orders',coalesce(c.n,0),
      'active',coalesce(d.active,0), 'contests',coalesce(g.n,0), 'personal',coalesce(d.personal,0),
      'privateDelivered',coalesce(d.private_delivered,0), 'products', coalesce(p.products,'[]'::jsonb)
    )) as data
    from teams t cross join windows w
    left join totals d on d.team_id = t.team_id and d.recent = w.recent
    left join created c on c.team_id = t.team_id and c.recent = w.recent
    left join contests g on g.team_id = t.team_id and g.recent = w.recent
    left join products p on p.team_id = t.team_id and p.recent = w.recent
    group by t.team_id
  )
  select coalesce(jsonb_agg(jsonb_build_object(
    'id', t.team_id, 'number', t.team_no, 'name', t.team_name, 'kind', t.kind,
    'supervisorId', t.supervisor_id, 'supervisorName', supervisor.name,
    'managerId', t.manager_id, 'managerName', manager.name,
    'members', coalesce(m.n,0), 'open',coalesce(a.open_now,0), 'late',coalesce(a.late_now,0),
    'lastDelivery', a.last_delivery
  ) || p.data order by t.team_no), '[]'::jsonb) into result
  from teams t join periods p on p.team_id = t.team_id
  left join naturecare_private.staff_accounts supervisor on supervisor.user_id = t.supervisor_id
  left join naturecare_private.staff_accounts manager on manager.user_id = t.manager_id
  left join members m on m.team_id = t.team_id left join pointed a on a.team_id = t.team_id;
  return jsonb_build_object('userId',me,'role',access_role,
    'name',(select a.name from naturecare_private.staff_accounts a where a.user_id = me),
    'days',p_days, 'from',first_day, 'to',today,'teams',result);
end $$;

-- Page current scope afresh on every call. A cursor fixes the clock, not authorization.
-- No address, phone, customer, referral or personal ledger details cross this boundary.
create function public.sales_workspace_orders(
  p_days integer default 30, p_state text default 'all', p_team uuid default null,
  p_search text default null, p_as_of timestamptz default null, p_before timestamptz default null,
  p_before_id uuid default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.current_business_auth_id();
  access_role text := naturecare_private.sales_workspace_role(me);
  as_of timestamptz := coalesce(p_as_of,now());
  since timestamptz;
  term text := nullif(lower(translate(btrim(p_search),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789')),'');
  explicit_order boolean := coalesce(term ~ '^(رقم *)?(ال)?طلب *(رقم *)?#? *[0-9]+$',false);
  result jsonb;
begin
  if access_role is null then raise exception 'لا صلاحية لقراءة طلبات الفرق' using errcode = '42501'; end if;
  if p_days is null or p_days not between 1 and 90 or p_state is null
    or p_state not in ('all','open','late','delivered','cancelled') or length(term) > 120
    then raise exception 'راجعي الفترة وشروط البحث'; end if;
  if (p_before is null) <> (p_before_id is null) or (p_before is null) <> (p_as_of is null)
    or as_of > now() or as_of < now() - interval '24 hours' or p_before > as_of
    then raise exception 'حدّثي قائمة الطلبات أولاً'; end if;
  if explicit_order then term := regexp_replace(term,'[^0-9]','','g'); end if;
  since := ((as_of at time zone 'Asia/Damascus')::date + 1 - p_days)::timestamp at time zone 'Asia/Damascus';

  with teams as (
    select * from naturecare_private.sales_workspace_teams(me,access_role) t
    where p_team is null or t.team_id = p_team
  ), candidates as materialized (
    select o.id, o.order_no, o.status, o.created_at, o.delivered_at, m.name as marketer,
      t.team_id, t.team_name, o.items_total - o.wallet_refunded_total as amount,
      o.status not in ('delivered','cancelled','returned') and o.created_at < as_of - interval '48 hours' as late,
      case when p_state = 'delivered' then o.delivered_at else o.created_at end as sort_at
    from teams t join public.orders o on o.origin_team_id = t.team_id and o.seller_role = 'marketer'
    left join public.marketer_memberships m on m.id = o.membership_id and m.team_id = t.team_id
    where o.created_at < as_of and case p_state
      when 'delivered' then o.status = 'delivered' and o.delivered_at >= since and o.delivered_at < as_of
      when 'open' then o.status not in ('delivered','cancelled','returned')
      when 'late' then o.status not in ('delivered','cancelled','returned') and o.created_at < as_of - interval '48 hours'
      when 'cancelled' then o.status in ('cancelled','returned') and o.created_at >= since
      else o.created_at >= since and o.status <> 'cancelled' end
    and (term is null or case
      when explicit_order then o.order_no::text=term
      when term ~ '^[0-9]+$' then strpos(o.order_no::text,term)>0
      else strpos(lower(m.name),term)>0
      or strpos(lower(t.team_name),term)>0 or exists (
        select 1 from public.order_items i join public.products pr on pr.id = i.product_id
        where i.order_id = o.id and strpos(lower(pr.name),term)>0
      ) end)
  ), matches as materialized (
    -- Prioritise an exact full order number without probing for orders outside the authorized set.
    select * from candidates c
    where term is null or c.order_no::text=term
      or not exists (select 1 from candidates where order_no::text=term)
  ), chosen as materialized (
    select * from matches m where p_before is null or (m.sort_at,m.id) < (p_before,p_before_id)
    order by m.sort_at desc, m.id desc limit 41
  ), page as materialized (
    select * from chosen order by sort_at desc, id desc limit 40
  ), items as (
    select i.order_id, pr.id, pr.name, sum(i.qty - i.wallet_returned_qty) as quantity
    from page p join public.order_items i on i.order_id = p.id join public.products pr on pr.id = i.product_id
    group by i.order_id, pr.id, pr.name
  ), products as (
    select order_id, jsonb_agg(jsonb_build_object('id',id,'name',name,'quantity',quantity) order by name,id) as items
    from items group by order_id
  )
  select jsonb_build_object(
    'total', (select count(*) from matches),
    'sales', (select coalesce(sum(amount) filter (where status = 'delivered'),0) from matches),
    'next', case when (select count(*) from chosen)>40 then (
      select jsonb_build_object('asOf',as_of,'at',sort_at,'id',id) from page order by sort_at,id limit 1
    ) end,
    'rows', coalesce(jsonb_agg(jsonb_build_object(
      'id',p.id,'number',p.order_no,'teamId',p.team_id,'teamName',p.team_name,'marketer',p.marketer,
      'createdAt',p.created_at,'deliveredAt',p.delivered_at,'status',p.status,'amount',p.amount,
      'late',p.late,'products',coalesce(i.items,'[]'::jsonb)
    ) order by p.sort_at desc,p.id desc),'[]'::jsonb)
  ) into result from page p left join products i on i.order_id = p.id;
  return result;
end $$;

revoke all on function public.sales_workspace_identity(), public.sales_workspace_metrics(integer),
  public.sales_workspace_orders(integer,text,uuid,text,timestamptz,timestamptz,uuid) from public, anon;
grant execute on function public.sales_workspace_identity(), public.sales_workspace_metrics(integer),
  public.sales_workspace_orders(integer,text,uuid,text,timestamptz,timestamptz,uuid) to authenticated;

notify pgrst,'reload schema';
commit;
