-- Choosing a captain with information (console finding 31).
--
-- Why: whoever gives an order to a captain chose from a list of names. Who is overloaded, whose area it is and who has the
-- goods came out only afterwards, as a refusal or as an order that waits.
--
-- What: admin_order_captains(orders) answers, for one order or up to 50 together, every captain who works and has a
-- warehouse: his open orders, how many of them are late (the rule of the filter «متأخر» of the list: no change of status for 24
-- hours), his oldest one, how many of the chosen orders are in his area or already with him, and whether his warehouse
-- holds all their products. What is free there is what the assignment gate itself counts (warehouse_net): the goods on the
-- shelf and in boxes that can be opened, less what is reserved, promised or waited for. The chosen orders' own share of it
-- is given back to them. No order: only what each one carries. It writes nothing.
-- warehouse_net answers for one product in one warehouse; 50 orders ask for a thousand such pairs, which took five seconds.
-- warehouses_net counts all the pairs in one pass, and tests/console-order-captains.test.cjs holds it to warehouse_net:
-- whoever changes one changes the other.
--
-- To go back:
--   delete from naturecare_private.console_rpc_access where rpc = 'admin_order_captains';
--   drop function public.admin_order_captains(uuid[]), naturecare_private.warehouses_net(uuid[], uuid[]);

create function naturecare_private.warehouses_net(p_warehouses uuid[], p_products uuid[]) returns table(warehouse_id uuid, product_id uuid, units bigint)
language sql stable security definer set search_path = '' as $$
  with skus as materialized (
    -- The products, the box a sachet can come from, and the sachets a box is promised to.
    select p.id, p.pack_of, p.pack_size from public.products p
    where p.id = any(p_products) or p.pack_of = any(p_products) or p.id in (select s.pack_of from public.products s where s.id = any(p_products))
  ), held as (
    select r.warehouse_id, r.product_id, sum(r.qty) qty from public.stock_reservations r
    where r.warehouse_id = any(p_warehouses) and r.product_id in (select k.id from skus k) group by r.warehouse_id, r.product_id
  ), waiting as (
    -- queued_units: what each waiting order still has to take from its captain's warehouse.
    select d.warehouse_id, d.product_id, sum(d.qty - d.held) qty from (
      select c.warehouse_id, i.product_id, sum(i.qty) qty, coalesce((select sum(r.qty) from public.stock_reservations r where r.warehouse_id = c.warehouse_id
          and r.product_id = i.product_id and (r.order_id = o.id or r.reward_order_id = o.id)), 0) held
      from public.orders o join public.captains c on c.id = o.captain_id join public.order_items i on i.order_id = o.id
      where o.status in ('new', 'assigned') and c.warehouse_id = any(p_warehouses) and i.product_id in (select k.id from skus k)
        and (o.order_source in ('marketer_app', 'personal_wallet') or (o.order_source = 'operations' and o.area_id is not null))
      group by o.id, c.warehouse_id, i.product_id) d
    where d.qty > d.held group by d.warehouse_id, d.product_id
  ), base as materialized (
    select w.id warehouse, k.id, k.pack_of, k.pack_size, coalesce(s.qty, 0) - coalesce(h.qty, 0) free, coalesce(q.qty, 0) queued,
      case when exists (select 1 from public.order_supply_claims c where c.source_warehouse_id = w.id and c.product_id = k.id and c.status = 'open')
        then naturecare_private.claims_uncovered(w.id, k.id) else 0 end claims
    from unnest(p_warehouses) w(id) cross join skus k left join public.stock s on s.warehouse_id = w.id and s.product_id = k.id
      left join held h on h.warehouse_id = w.id and h.product_id = k.id left join waiting q on q.warehouse_id = w.id and q.product_id = k.id
  )
  select b.warehouse, b.id, (b.free - b.queued - b.claims + coalesce(greatest(0, box.free - box.claims - box.queued) * b.pack_size, 0)
      - coalesce(promised.boxes, 0))::bigint
  from base b left join base box on box.warehouse = b.warehouse and box.id = b.pack_of
    left join (select s.warehouse, s.pack_of, sum(ceil(greatest(0, s.queued + s.claims - s.free)::numeric / s.pack_size)) boxes
      from base s where s.pack_size > 0 group by s.warehouse, s.pack_of) promised on promised.warehouse = b.warehouse and promised.pack_of = b.id
  where b.id = any(p_products)
$$;
revoke all on function naturecare_private.warehouses_net(uuid[], uuid[]) from public, anon, authenticated;

create function public.admin_order_captains(p_orders uuid[] default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare chosen uuid[] := array(select distinct x from unnest(p_orders) x where x is not null); answer jsonb;
begin
  -- For whoever may assign: the read of the section is not enough.
  if not public.is_admin() then raise sqlstate 'PT403' using message = 'غير مسموح'; end if;
  if cardinality(chosen) > 50 then raise sqlstate 'PT400' using message = 'الحد 50 طلبًا في المرة الواحدة'; end if;
  with picked as materialized (
    select o.id, o.captain_id, c.warehouse_id, a.captain_id area_captain,
      -- The orders a warehouse waits for (queued_units): their need is part of what warehouses_net has taken off.
      o.status in ('new', 'assigned') and (o.order_source in ('marketer_app', 'personal_wallet') or (o.order_source = 'operations' and o.area_id is not null)) waits
    from public.orders o left join public.captains c on c.id = o.captain_id left join public.delivery_areas a on a.id = o.area_id
    where o.id = any(chosen)
  ), lines as materialized (
    select p.id, p.warehouse_id, p.waits, i.product_id, sum(i.qty) qty from picked p join public.order_items i on i.order_id = p.id
    group by p.id, p.warehouse_id, p.waits, i.product_id
  ), needed as materialized (
    select l.product_id, pr.name product, sum(l.qty) qty from lines l join public.products pr on pr.id = l.product_id group by l.product_id, pr.name
  ), shelves as materialized (
    select n.product_id, n.product, n.qty, w.warehouse_id, greatest(0, w.units
      + coalesce((select sum(greatest(case when l.waits and l.warehouse_id = w.warehouse_id then l.qty else 0 end,
            coalesce((select sum(v.qty) from public.stock_reservations v where v.warehouse_id = w.warehouse_id and v.product_id = l.product_id
              and (v.order_id = l.id or v.reward_order_id = l.id)), 0))) from lines l where l.product_id = n.product_id), 0)) free
    from needed n join naturecare_private.warehouses_net(array(select distinct c.warehouse_id from public.captains c where c.active and c.warehouse_id is not null),
      array(select x.product_id from needed x)) w on w.product_id = n.product_id
  ), goods as (
    select s.warehouse_id, coalesce(jsonb_agg(jsonb_build_object('product_id', s.product_id, 'product', s.product, 'need', s.qty, 'free', s.free,
        'short', s.qty - s.free) order by s.product) filter (where s.free < s.qty), '[]'::jsonb) missing
    from shelves s group by s.warehouse_id
  ), load as (
    select o.captain_id, count(*) open, count(*) filter (where coalesce(o.status_at, o.created_at) < now() - interval '24 hours') late,
      (array_agg(o.id order by o.created_at, o.id))[1] oldest
    from public.orders o where o.status not in ('delivered', 'returned', 'cancelled') and o.captain_id is not null group by o.captain_id
  ), bare as (
    select count(*) n from picked p where not exists (select 1 from lines l where l.id = p.id)
  ), listed as (
    select c.id, c.name, c.phone, c.warehouse_id, w.name warehouse, coalesce(l.open, 0) open, coalesce(l.late, 0) late, o.id oldest_order,
      o.order_no oldest_no, o.created_at oldest_at, (select count(*) from picked p where p.area_captain = c.id) area_orders,
      (select count(*) from picked p where p.captain_id = c.id) with_him,
      case when jsonb_array_length(g.missing) > 0 then 'short' when g.missing is null or (select n from bare) > 0 then 'unknown' else 'enough' end stock,
      coalesce(g.missing, '[]'::jsonb) missing
    from public.captains c join public.warehouses w on w.id = c.warehouse_id left join load l on l.captain_id = c.id
      left join public.orders o on o.id = l.oldest left join goods g on g.warehouse_id = c.warehouse_id
    where c.active
  )
  select jsonb_build_object('orders', (select count(*) from picked), 'without_products', (select n from bare),
      'products', coalesce((select jsonb_agg(jsonb_build_object('product_id', n.product_id, 'product', n.product, 'qty', n.qty) order by n.product) from needed n), '[]'::jsonb),
      'captains', coalesce((select jsonb_agg(to_jsonb(x) order by x.area_orders desc, case x.stock when 'enough' then 0 when 'unknown' then 1 else 2 end, x.open, x.name, x.id)
        from listed x), '[]'::jsonb))
    into answer;
  return answer;
end $$;

revoke all on function public.admin_order_captains(uuid[]) from public, anon;
grant execute on function public.admin_order_captains(uuid[]) to authenticated;
insert into naturecare_private.console_rpc_access(rpc, section, write_required) values ('admin_order_captains', 'orders', true);

notify pgrst, 'reload schema';
