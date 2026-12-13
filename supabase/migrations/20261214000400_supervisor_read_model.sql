-- Supervisor app, batch 4 (docs/supervisor-app-plan.ar.md section 4.4; owner's brief sections 4 and 6): what the
-- supervisor's app reads. Every function checks on the server that the team is hers and active; a supervisor of one
-- team never reads another's marketers, orders or money. Team sales are the orders created in the team by its
-- marketers (origin team); the supervisor's own sales stay out of them.

-- 1. Home: the team card, the period's figures (each with its date rule), «يحتاج تصرّفكِ» and the deputy.
create index if not exists orders_origin_team_status on public.orders(origin_team_id, status, created_at desc)
  where origin_team_id is not null and seller_role = 'marketer';

create or replace function naturecare_private.team_period(p_days integer) returns timestamptz
language sql stable set search_path = '' as $$
  select clock_timestamp() - make_interval(days => least(greatest(coalesce(p_days, 30), 1), 366))
$$;

create or replace function public.supervisor_home(p_team uuid, p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); me uuid := t.supervisor_auth_id;
  since timestamptz := naturecare_private.team_period(p_days); figures jsonb; inbox jsonb;
begin
  select jsonb_build_object(
    'created_count', count(*) filter (where o.created_at >= since and o.status <> 'cancelled'),
    'created_value', coalesce(sum(o.items_total) filter (where o.created_at >= since and o.status <> 'cancelled'), 0),
    'delivered_count', count(*) filter (where o.delivered_at >= since and o.status = 'delivered'),
    'delivered_value', coalesce(sum(o.items_total - o.wallet_refunded_total) filter (where o.delivered_at >= since and o.status = 'delivered'), 0),
    'open_count', count(*) filter (where o.status not in ('delivered', 'cancelled', 'returned')))
  into figures from public.orders o where o.origin_team_id = t.id and o.seller_role = 'marketer';
  figures := figures || jsonb_build_object(
    'my_share', (select coalesce(sum(e.amount), 0) from naturecare_private.ledger_entries e join public.orders o on o.id = e.order_id
      where e.user_id = me and e.role = 'supervisor' and o.origin_team_id = t.id and e.created_at >= since),
    'deputy_share', (select coalesce(sum(e.amount), 0) from naturecare_private.ledger_entries e join public.orders o on o.id = e.order_id
      where e.role = 'team_deputy' and o.origin_team_id = t.id and e.created_at >= since),
    'returned', (select coalesce(-sum(e.amount), 0) from naturecare_private.ledger_entries e join public.orders o on o.id = e.order_id
      where e.user_id = me and e.role = 'supervisor' and e.kind = 'order_return' and o.origin_team_id = t.id and e.created_at >= since),
    'expected', (select coalesce(sum(coalesce(s.supervisor_net_share, s.marketer_price - s.admin_price) * (i.qty - i.wallet_returned_qty)), 0)
      from public.orders o join public.order_items i on i.order_id = o.id join public.order_price_snapshots s on s.item_id = i.id
      where o.origin_team_id = t.id and o.seller_role = 'marketer' and s.supervisor_auth_id = me
        and o.status not in ('delivered', 'cancelled', 'returned')));
  -- Each item names who decides; only the supervisor's own decisions carry an action.
  select coalesce(jsonb_agg(x.item order by x.at), '[]'::jsonb) into inbox from (
    select m.requested_at at, jsonb_build_object('kind', 'join_request', 'owner', 'supervisor', 'member_id', m.id, 'name', m.name,
      'phone', m.phone, 'at', m.requested_at, 'age_hours', round(extract(epoch from clock_timestamp() - m.requested_at) / 3600)) item
    from public.marketer_memberships m where m.team_id = t.id and m.status = 'pending'
    union all
    select q.created_at, jsonb_build_object('kind', 'pricing', 'owner', 'marketer', 'id', q.id, 'order_id', q.order_id,
      'order_no', o.order_no, 'name', m.name, 'at', q.created_at, 'age_hours', round(extract(epoch from clock_timestamp() - q.created_at) / 3600))
    from naturecare_private.order_edit_requests q join public.marketer_memberships m on m.id = q.membership_id and m.team_id = t.id
      join public.orders o on o.id = q.order_id where q.status = 'pending'
    union all
    select o.created_at, jsonb_build_object('kind', 'late_order', 'owner', 'captain', 'order_id', o.id, 'order_no', o.order_no,
      'status', o.status, 'name', m.name, 'at', o.created_at, 'age_hours', round(extract(epoch from clock_timestamp() - o.created_at) / 3600))
    from public.orders o join public.marketer_memberships m on m.id = o.membership_id
    where o.origin_team_id = t.id and o.seller_role = 'marketer' and o.status in ('new', 'assigned', 'no_answer', 'closed', 'other')
      and o.created_at < clock_timestamp() - interval '48 hours'
    union all
    select x.created_at, jsonb_build_object('kind', 'deputy_waiting', 'owner', 'supervisor', 'term', naturecare_private.deputy_term_json(x),
      'at', x.created_at, 'age_hours', round(extract(epoch from clock_timestamp() - x.created_at) / 3600))
    from naturecare_private.team_deputy_terms x where x.team_id = t.id and x.cancelled_at is null and x.ended_at is null
      and x.effective_at > clock_timestamp()
    union all
    select q.created_at, jsonb_build_object('kind', 'team_request', 'owner', 'admin', 'id', q.id, 'name', q.name, 'at', q.created_at,
      'age_hours', round(extract(epoch from clock_timestamp() - q.created_at) / 3600))
    from naturecare_private.team_requests q where q.supervisor_auth_id = me and q.status = 'pending'
  ) x;
  return jsonb_build_object('team', (select x from jsonb_array_elements(naturecare_private.supervisor_teams_json(me)) x
      where x ->> 'id' = t.id::text), 'period_days', least(greatest(coalesce(p_days, 30), 1), 366), 'since', since,
    'figures', figures, 'inbox', inbox, 'deputy', public.supervisor_deputy_state(t.id));
end $$;

-- 2. The marketers of a team as short cards, filtered and paged on the server.
create or replace function public.supervisor_members(p_team uuid, p_filter text default 'all', p_search text default null,
  p_days integer default 30, p_limit integer default 30, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); since timestamptz := naturecare_private.team_period(p_days);
  f text := coalesce(nullif(p_filter, ''), 'all'); q text := nullif(btrim(coalesce(p_search, '')), ''); result jsonb;
  deputy uuid := (naturecare_private.team_deputy_at(p_team, clock_timestamp())).member_id;
  idle timestamptz := clock_timestamp() - interval '14 days'; recent timestamptz := clock_timestamp() - interval '7 days';
begin
  if f not in ('all', 'top', 'recent', 'idle', 'suspended', 'pending') then raise exception 'فلتر غير معروف'; end if;
  with base as (
    select m.id, m.name, m.status, max(o.created_at) last_order,
      count(o.id) filter (where o.created_at >= since and o.status <> 'cancelled') period_count,
      coalesce(sum(o.items_total) filter (where o.created_at >= since and o.status <> 'cancelled'), 0) period_value
    from public.marketer_memberships m left join public.orders o on o.membership_id = m.id and o.origin_team_id = t.id
    where m.team_id = t.id and m.status in ('approved', 'pending', 'suspended')
      and (q is null or strpos(lower(m.name), lower(q)) > 0 or strpos(m.phone, q) > 0)
    group by m.id
  ), picked as (
    select b.*, row_number() over (order by case when f = 'top' then -b.period_value end, case when f = 'idle' then b.last_order end nulls first,
      b.last_order desc nulls last, b.name, b.id) ord from base b where case f when 'all' then b.status = 'approved' when 'top' then b.status = 'approved' and b.period_count > 0
      when 'recent' then b.status = 'approved' and b.last_order >= recent
      when 'idle' then b.status = 'approved' and (b.last_order is null or b.last_order < idle) else b.status = f end
    order by ord
    offset greatest(coalesce(p_offset, 0), 0) limit least(greatest(coalesce(p_limit, 30), 1), 100)
  )
  select jsonb_build_object('team_id', t.id, 'filter', f,
    'counts', (select jsonb_build_object('all', count(*) filter (where status = 'approved'),
      'top', count(*) filter (where status = 'approved' and period_count > 0),
      'recent', count(*) filter (where status = 'approved' and last_order >= recent),
      'idle', count(*) filter (where status = 'approved' and (last_order is null or last_order < idle)),
      'suspended', count(*) filter (where status = 'suspended'), 'pending', count(*) filter (where status = 'pending')) from base),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'name', x.name, 'status', x.status, 'last_order', x.last_order,
      'period_count', x.period_count, 'period_value', x.period_value, 'deputy', x.id is not distinct from deputy) order by x.ord) from picked x), '[]'::jsonb))
  into result;
  return result;
end $$;

-- 3. A marketer's profile: contact, figures by period, her orders with their customers, the supervisor's share of them,
-- and the actions the supervisor can take (decide, stop or restart, move to another of her teams, promote as deputy).
create or replace function public.supervisor_member_profile(p_member uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare m public.marketer_memberships; t public.sales_teams; me uuid;
begin
  select * into m from public.marketer_memberships where id = p_member;
  t := naturecare_private.my_team(m.team_id); me := t.supervisor_auth_id;
  return jsonb_build_object('id', m.id, 'name', m.name, 'phone', m.phone, 'status', m.status, 'team_id', t.id, 'team', t.name,
    'province', (select p.name from public.delivery_provinces p where p.id = m.province_id),
    'requested_at', m.requested_at, 'joined_at', m.decided_at,
    'balance', case when m.auth_user_id is not null then naturecare_private.ledger_balance(m.auth_user_id) end,
    'periods', (select jsonb_object_agg(d::text, jsonb_build_object(
        'count', (select count(*) from public.orders o where o.membership_id = m.id and o.origin_team_id = t.id and o.status <> 'cancelled'
          and o.created_at >= naturecare_private.team_period(d)),
        'value', (select coalesce(sum(o.items_total), 0) from public.orders o where o.membership_id = m.id and o.origin_team_id = t.id
          and o.status <> 'cancelled' and o.created_at >= naturecare_private.team_period(d))))
      from unnest(array[7, 30, 90]) d),
    'my_share', (select coalesce(sum(e.amount), 0) from naturecare_private.ledger_entries e join public.orders o on o.id = e.order_id
      where e.user_id = me and e.role = 'supervisor' and o.membership_id = m.id and o.origin_team_id = t.id),
    'orders', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status,
        'customer', o.customer_name, 'customer_phone', o.customer_phone, 'items_total', o.items_total, 'created_at', o.created_at,
        'my_share', (select coalesce(sum(coalesce(s.supervisor_net_share, s.marketer_price - s.admin_price) * (i.qty - i.wallet_returned_qty)), 0)
          from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = o.id and s.supervisor_auth_id = me))
        order by o.created_at desc)
      from (select * from public.orders where membership_id = m.id and origin_team_id = t.id order by created_at desc limit 20) o), '[]'::jsonb),
    'deputy', (select naturecare_private.deputy_term_json(x) from naturecare_private.team_deputy_terms x where x.member_id = m.id
      and x.team_id = t.id and x.cancelled_at is null and x.ended_at is null order by x.created_at desc limit 1),
    'move_to', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'name', o.name) order by o.name) from public.sales_teams o
      where o.supervisor_auth_id = me and o.active and o.id <> t.id), '[]'::jsonb),
    'open_orders', naturecare_private.account_open_orders(m.auth_user_id));
end $$;

-- 4. Team orders, newest first, by state, paged by time.
create or replace function public.supervisor_team_orders(p_team uuid, p_state text default 'all', p_before timestamptz default null,
  p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); me uuid := t.supervisor_auth_id; st text := coalesce(nullif(p_state, ''), 'all');
begin
  if st not in ('all', 'open', 'delivered', 'cancelled') then raise exception 'فلتر غير معروف'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status, 'marketer', m.name,
      'customer', o.customer_name, 'items_total', o.items_total, 'total', o.total, 'created_at', o.created_at,
      'my_share', (select coalesce(sum(coalesce(s.supervisor_net_share, s.marketer_price - s.admin_price) * (i.qty - i.wallet_returned_qty)), 0)
        from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = o.id and s.supervisor_auth_id = me))
      order by o.created_at desc, o.id desc)
    from (select * from public.orders where origin_team_id = t.id and seller_role = 'marketer'
      and (p_before is null or created_at < p_before)
      and case st when 'open' then status not in ('delivered', 'cancelled', 'returned') when 'delivered' then status = 'delivered'
        when 'cancelled' then status in ('cancelled', 'returned') else true end
      order by created_at desc, id desc limit least(greatest(coalesce(p_limit, 30), 1), 100)) o
    left join public.marketer_memberships m on m.id = o.membership_id), '[]'::jsonb);
end $$;

-- 5. «أرباحي من الفريق»: the supervision of the team by period, what went to the team deputy, the returns, by marketer,
-- and the latest entries of her statement for this team.
create or replace function public.supervisor_team_earnings(p_team uuid, p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); me uuid := t.supervisor_auth_id; since timestamptz := naturecare_private.team_period(p_days);
begin
  return jsonb_build_object('team_id', t.id, 'since', since,
    'credited', (select coalesce(sum(e.amount), 0) from naturecare_private.ledger_entries e join public.orders o on o.id = e.order_id
      where e.user_id = me and e.role = 'supervisor' and e.kind in ('order_profit', 'exchange_profit') and o.origin_team_id = t.id and e.created_at >= since),
    'returned', (select coalesce(-sum(e.amount), 0) from naturecare_private.ledger_entries e join public.orders o on o.id = e.order_id
      where e.user_id = me and e.role = 'supervisor' and e.kind = 'order_return' and o.origin_team_id = t.id and e.created_at >= since),
    'to_deputy', (select coalesce(sum(e.amount), 0) from naturecare_private.ledger_entries e join public.orders o on o.id = e.order_id
      where e.role = 'team_deputy' and o.origin_team_id = t.id and e.created_at >= since),
    'expected', (select coalesce(sum(coalesce(s.supervisor_net_share, s.marketer_price - s.admin_price) * (i.qty - i.wallet_returned_qty)), 0)
      from public.orders o join public.order_items i on i.order_id = o.id join public.order_price_snapshots s on s.item_id = i.id
      where o.origin_team_id = t.id and o.seller_role = 'marketer' and s.supervisor_auth_id = me and o.status not in ('delivered', 'cancelled', 'returned')),
    'by_marketer', coalesce((select jsonb_agg(jsonb_build_object('member_id', x.member_id, 'name', x.name, 'amount', x.amount, 'orders', x.orders)
        order by x.amount desc)
      from (select m.id member_id, m.name, sum(e.amount) amount, count(distinct e.order_id) orders
        from naturecare_private.ledger_entries e join public.orders o on o.id = e.order_id join public.marketer_memberships m on m.id = o.membership_id
        where e.user_id = me and e.role = 'supervisor' and o.origin_team_id = t.id and e.created_at >= since group by m.id, m.name) x), '[]'::jsonb),
    'entries', coalesce((select jsonb_agg(jsonb_build_object('id', e.id, 'kind', e.kind, 'amount', e.amount, 'order_no', o.order_no,
        'reason', e.reason, 'at', e.created_at) order by e.id desc)
      from (select * from naturecare_private.ledger_entries x where x.user_id = me and x.role = 'supervisor' and x.created_at >= since
        and exists (select 1 from public.orders y where y.id = x.order_id and y.origin_team_id = t.id) order by x.id desc limit 50) e
      join public.orders o on o.id = e.order_id), '[]'::jsonb));
end $$;

-- Execution: signed-in accounts call the public functions; each checks on the server that the team is the caller's.
revoke all on function public.supervisor_home from public, anon;
grant execute on function public.supervisor_home to authenticated;
revoke all on function public.supervisor_members from public, anon;
grant execute on function public.supervisor_members to authenticated;
revoke all on function public.supervisor_member_profile from public, anon;
grant execute on function public.supervisor_member_profile to authenticated;
revoke all on function public.supervisor_team_orders from public, anon;
grant execute on function public.supervisor_team_orders to authenticated;
revoke all on function public.supervisor_team_earnings from public, anon;
grant execute on function public.supervisor_team_earnings to authenticated;
revoke all on all functions in schema naturecare_private from public, anon, authenticated;
