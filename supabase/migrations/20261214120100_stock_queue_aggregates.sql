-- Group reservations once per warehouse/SKU, independently of repeated order lines.
-- A voucher may use reward_order_id. A reservation must contribute at most once to each order.
create or replace function naturecare_private.queued_units(wh uuid,sku uuid,cutoff timestamptz default null,cutoff_id uuid default null)
returns table(oid uuid,created timestamptz,units integer)
language sql stable security definer set search_path='' as $$
 with demand as (
   select o.id,o.created_at,sum(i.qty) qty
   from public.orders o join public.captains c on c.id=o.captain_id
   join public.order_items i on i.order_id=o.id and i.product_id=sku
   where o.status in ('new','assigned') and c.warehouse_id=wh
     and (o.order_source in ('marketer_app','personal_wallet') or (o.order_source='operations' and o.area_id is not null))
     and (cutoff is null or (o.created_at,o.id)<(cutoff,cutoff_id))
   group by o.id,o.created_at
 ), reserved as (
   select k.id,sum(s.qty) qty from public.stock_reservations s
   cross join lateral (select s.order_id id union select s.reward_order_id) k
   where s.warehouse_id=wh and s.product_id=sku and k.id is not null
   group by k.id
 )
 select d.id,d.created_at,(d.qty-coalesce(r.qty,0))::integer
 from demand d left join reserved r on r.id=d.id
 where d.qty>coalesce(r.qty,0)
$$;

CREATE OR REPLACE FUNCTION naturecare_private.stock_position_before_packs(p_warehouse uuid, p_product uuid, p_before_created timestamp with time zone DEFAULT NULL::timestamp with time zone, p_before_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object(
    'on_hand', coalesce((select s.qty from public.stock s where s.warehouse_id = p_warehouse and s.product_id = p_product), 0),
    'reserved', coalesce((select sum(r.qty) from public.stock_reservations r where r.warehouse_id = p_warehouse and r.product_id = p_product), 0),
    'pending', pending.units, 'pending_orders', pending.orders,
    'held_short', held.short, 'held_orders', held.orders,
    'incoming', coalesce((select sum(i.remaining) from public.stock_transfers t join public.stock_transfer_items i on i.transfer_id = t.id
      where t.destination_id = p_warehouse and t.status in ('in_transit', 'partial') and i.product_id = p_product and i.remaining > 0), 0),
    'transfer', (select jsonb_build_object('id', t.id, 'transfer_no', t.transfer_no, 'dispatched_at', t.dispatched_at,
        'remaining', i.remaining, 'status', t.status, 'reference', t.shipping_reference)
      from public.stock_transfers t join public.stock_transfer_items i on i.transfer_id = t.id
      where t.destination_id = p_warehouse and t.status in ('in_transit', 'partial') and i.product_id = p_product and i.remaining > 0
      order by t.dispatched_at, t.transfer_no limit 1))
  from (select coalesce(sum(u.units),0) as units,count(*) as orders
        from naturecare_private.queued_units(p_warehouse,p_product,p_before_created,p_before_id) u) pending
  cross join (select coalesce(sum(h.short),0) as short,count(*) as orders
              from naturecare_private.stock_holds_open h where h.warehouse_id=p_warehouse and h.product_id=p_product) held
$function$;
