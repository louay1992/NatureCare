-- Supervisor app, review round 1 on pull request #355, finding NC355-07: each home figure opens a list of exactly the
-- orders it counts, by the same date rule, with the same cutoff on every page (tests/supervisor-review-orders.test.cjs).
--   all        created in the period, not cancelled              = created_count / created_value   (paged by created_at)
--   delivered  delivered in the period, whenever created         = delivered_count                  (paged by delivered_at)
--   open       open now, whenever created                        = open_count                       (paged by created_at)
--   cancelled  cancelled or returned, created in the period                                          (paged by created_at)
-- The first page fixes the cutoff (`since`) and every later page passes it back; pages are keyed on (time, id), so an
-- order is neither skipped nor repeated when two share a time. The answer is an object: { since, days, state, rows }.

drop function if exists public.supervisor_team_orders(uuid, text, timestamptz, integer);

create index if not exists orders_origin_team_delivered on public.orders(origin_team_id, delivered_at desc, id desc)
  where origin_team_id is not null and seller_role = 'marketer' and status = 'delivered';

create or replace function public.supervisor_team_orders(p_team uuid, p_state text default 'all', p_days integer default 30,
  p_since timestamptz default null, p_before timestamptz default null, p_before_id uuid default null, p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team); me uuid := t.supervisor_auth_id;
  st text := coalesce(nullif(p_state, ''), 'all'); days integer := least(greatest(coalesce(p_days, 30), 1), 366);
  since timestamptz := coalesce(p_since, naturecare_private.team_period(p_days)); lim integer := least(greatest(coalesce(p_limit, 30), 1), 100);
  rows jsonb;
begin
  if st not in ('all', 'open', 'delivered', 'cancelled') then raise exception 'فلتر غير معروف'; end if;
  with picked as (
    select o.*, case when st = 'delivered' then o.delivered_at else o.created_at end as at
    from public.orders o
    where o.origin_team_id = t.id and o.seller_role = 'marketer'
      and case st
        when 'all' then o.created_at >= since and o.status <> 'cancelled'
        when 'delivered' then o.status = 'delivered' and o.delivered_at >= since
        when 'open' then o.status not in ('delivered', 'cancelled', 'returned')
        else o.status in ('cancelled', 'returned') and o.created_at >= since end
  ), page as (
    select p.* from picked p
    where p_before is null or p.at < p_before or (p.at = p_before and p_before_id is not null and p.id < p_before_id)
    order by p.at desc, p.id desc limit lim
  )
  select coalesce(jsonb_agg(jsonb_build_object('id', o.id, 'order_no', o.order_no, 'status', o.status, 'marketer', m.name,
      'customer', o.customer_name, 'items_total', o.items_total, 'total', o.total, 'created_at', o.created_at,
      'delivered_at', o.delivered_at, 'at', o.at,
      'my_share', (select coalesce(sum(coalesce(s.supervisor_net_share, s.marketer_price - s.admin_price) * (i.qty - i.wallet_returned_qty)), 0)
        from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = o.id and s.supervisor_auth_id = me))
      order by o.at desc, o.id desc), '[]'::jsonb)
  into rows from page o left join public.marketer_memberships m on m.id = o.membership_id;
  return jsonb_build_object('since', since, 'days', days, 'state', st, 'rows', rows);
end $$;

revoke all on function public.supervisor_team_orders from public, anon;
grant execute on function public.supervisor_team_orders to authenticated;
