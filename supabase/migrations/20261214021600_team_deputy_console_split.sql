-- Supervisor app, deputy and profit shares (owner's brief section 6): one representation for the team deputy.
-- The ledger, the share participants and the snapshots only ever knew the role team_deputy (20261214000300); the old
-- name deputy_supervisor survived only in two ordering lists and a console label, so it is dropped here.
-- The console's order details and Excel export now split each line's supervision into the deputy's share, her rate and
-- name, and the supervisor's net, from the snapshot fixed when the order was created; nothing is recomputed afterwards.

-- 1. The profit rows of an order list the roles in their place, without the old name.
create or replace function naturecare_private.admin_order_profit_rows(o orders, p_allow_balances boolean)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $fn$
  with planned as (
    select * from naturecare_private.order_share_participants(o.id) where o.order_source = 'marketer_app'
    union all
    select (s ->> 'user_id')::uuid, s ->> 'role', sum((s ->> 'amount')::numeric * i.qty)
    from public.order_items i join naturecare_private.personal_order_lines l on l.item_id = i.id
      cross join lateral jsonb_array_elements(l.shares) s
    where i.order_id = o.id and o.order_source = 'personal_wallet' group by 1, 2
  ), credited as (
    select e.user_id, e.role, sum(e.amount) amount, min(e.id) first_id, max(e.id) last_id
    from naturecare_private.ledger_entries e where e.order_id = o.id and e.kind = 'order_profit'
    group by e.user_id, e.role
  ), bounds as (
    select c.user_id, min(c.first_id) first_id, max(c.last_id) last_id from credited c group by c.user_id
  ), people as (
    select coalesce(p.user_id, c.user_id) user_id, coalesce(p.role, c.role) role,
      coalesce(c.amount, round(p.amount, 2)) amount
    from planned p full join credited c on c.user_id = p.user_id and c.role = p.role
  ), history as (
    -- The prior journal uses the same per-person advisory lock before allocating its identity.
    select b.user_id, coalesce(sum(e.amount) filter (where e.id < b.first_id), 0) balance_before,
      coalesce(sum(e.amount), 0) balance_after
    from bounds b left join naturecare_private.ledger_entries e on e.user_id = b.user_id and e.id <= b.last_id
    where p_allow_balances and not exists (
      select 1 from naturecare_private.order_profit_balances s where s.order_id = o.id and s.user_id = b.user_id
    ) group by b.user_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('role', p.role, 'name',
    coalesce(case when p.role = 'marketer' then (select m.name from public.marketer_memberships m
      where m.id = o.membership_id and m.auth_user_id = p.user_id) end, naturecare_private.person_name(p.user_id)),
    'profit', p.amount, 'balance_before', coalesce(s.balance_before, h.balance_before),
    'balance_after', coalesce(s.balance_after, h.balance_after))
    order by array_position(array['marketer', 'supervisor_sale', 'supervisor', 'team_deputy', 'manager', 'deputy'], p.role), p.user_id), '[]')
  from people p
  left join naturecare_private.order_profit_balances s on p_allow_balances and s.order_id = o.id and s.user_id = p.user_id
  left join history h on h.user_id = p.user_id
$fn$;

-- 2. The deputy's share of one line, per piece, as fixed on its snapshot. Her name and phone are the membership she held
-- when she was promoted, so a later move or removal does not rename the deputy of an old order.
create function naturecare_private.line_team_deputy(s public.order_price_snapshots) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'team_deputy_share', coalesce(s.team_deputy_share, 0),
    'team_deputy_rate', case when coalesce(s.team_deputy_share, 0) > 0 then s.team_deputy_rate end,
    'supervisor_net_share', coalesce(s.supervisor_net_share,
      coalesce(s.marketer_price - s.admin_price, 0) - coalesce(s.team_deputy_share, 0)),
    'team_deputy', case when coalesce(s.team_deputy_share, 0) > 0 then (
      select m.name from naturecare_private.team_deputy_terms t join public.marketer_memberships m on m.id = t.member_id
      where t.deputy_auth_id = s.team_deputy_auth_id order by t.effective_at desc, t.id limit 1) end)
$$;

create function naturecare_private.order_team_deputy_person(p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select (select jsonb_build_object('name', m.name, 'phone', m.phone)
    from naturecare_private.team_deputy_terms t join public.marketer_memberships m on m.id = t.member_id
    where t.deputy_auth_id = d.who order by t.effective_at desc, t.id limit 1)
  from (select s.team_deputy_auth_id who from public.order_items i join public.order_price_snapshots s on s.item_id = i.id
    where i.order_id = p_order and coalesce(s.team_deputy_share, 0) > 0 and s.team_deputy_auth_id is not null
    order by i.id limit 1) d
$$;

-- 3. Order details: each line and the breakdown carry the split; the order names its deputy.
alter function public.admin_order_details(uuid) rename to admin_order_details_before_team_deputy;
alter function public.admin_order_details_before_team_deputy(uuid) set schema naturecare_private;
create function public.admin_order_details(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := naturecare_private.admin_order_details_before_team_deputy(p_order); deputy numeric; gross numeric;
begin
  if r is null then return r; end if;
  r := r || jsonb_build_object('items', coalesce((
    select jsonb_agg(case when s.item_id is null then e.v else e.v || naturecare_private.line_team_deputy(s) end order by e.n)
    from jsonb_array_elements(r -> 'items') with ordinality e(v, n)
    left join public.order_price_snapshots s on s.item_id = (e.v ->> 'id')::uuid), '[]'::jsonb),
    'team_deputy', naturecare_private.order_team_deputy_person(p_order));
  if r ? 'breakdown' then
    select coalesce(sum(i.qty * coalesce(s.team_deputy_share, 0)), 0) into deputy
    from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = p_order;
    gross := coalesce((r -> 'breakdown' ->> 'supervisor')::numeric, 0);
    r := r || jsonb_build_object('breakdown', (r -> 'breakdown') || jsonb_build_object('team_deputy', deputy,
      'supervisor_net', gross - deputy));
  end if;
  return r;
end $$;
revoke all on function naturecare_private.admin_order_details_before_team_deputy(uuid) from public, anon, authenticated, service_role;
revoke all on function public.admin_order_details(uuid) from public, anon;
grant execute on function public.admin_order_details(uuid) to authenticated;

-- 4. The Excel export: the same split on every line of the same orders, in the same order.
alter function public.admin_order_export(jsonb, integer) rename to admin_order_export_before_team_deputy;
alter function public.admin_order_export_before_team_deputy(jsonb, integer) set schema naturecare_private;
create function public.admin_order_export(p_filters jsonb default '{}'::jsonb, p_limit integer default 5000) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := naturecare_private.admin_order_export_before_team_deputy(p_filters, p_limit);
begin
  return r || jsonb_build_object('items', coalesce((
    select jsonb_agg(jsonb_build_object('order_no', o.order_no, 'product', coalesce(s.product_name, pr.name, 'منتج'),
        'qty', i.qty, 'unit_price', i.unit_price, 'line_total', round(i.qty * i.unit_price, 2), 'admin_price', s.admin_price,
        'supervisor_share', s.marketer_price - s.admin_price, 'marketer_profit', s.marketer_profit, 'cost', coalesce(s.cost, pr.cost),
        'manager_share', s.manager_share, 'deputy_share', s.deputy_share)
        || case when s.item_id is null then '{}'::jsonb else naturecare_private.line_team_deputy(s) end
      order by e.n, coalesce(s.product_name, pr.name))
    from jsonb_array_elements(r -> 'orders') with ordinality e(v, n)
    join public.orders o on o.id = (e.v ->> 'id')::uuid
    join public.order_items i on i.order_id = o.id
    left join public.order_price_snapshots s on s.item_id = i.id
    left join public.products pr on pr.id = i.product_id), '[]'::jsonb));
end $$;
revoke all on function naturecare_private.admin_order_export_before_team_deputy(jsonb, integer) from public, anon, authenticated, service_role;
revoke all on function public.admin_order_export(jsonb, integer) from public, anon;
grant execute on function public.admin_order_export(jsonb, integer) to authenticated;

revoke all on function naturecare_private.line_team_deputy(public.order_price_snapshots),
  naturecare_private.order_team_deputy_person(uuid) from public, anon, authenticated;
