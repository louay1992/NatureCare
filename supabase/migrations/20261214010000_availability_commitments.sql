-- Keep commitments in the same transaction as the priced order. No historical invoices are rewritten.
begin;

-- A transfer covers only promises from its own source to its own destination. Only the
-- remaining unreserved quantity is a claim against the source.
create function naturecare_private.supply_cover(src uuid, dest uuid, sku uuid, path text)
returns bigint language sql stable security definer set search_path='' as $$
 select case when path='shipping' then
   coalesce((select sum(i.remaining) from public.stock_transfers t join public.stock_transfer_items i on i.transfer_id=t.id
     where t.source_id=src and t.destination_id=dest and t.status in ('in_transit','partial')
       and i.product_id=sku and i.remaining>0),0)
   + coalesce((select sum(r.qty) from public.stock_reservations r join public.stock_transfers t on t.id=r.transfer_id
     where t.source_id=src and t.destination_id=dest and r.product_id=sku),0)
 when path='direct_peer' then
   coalesce((select sum(r.qty) from public.stock_reservations r join naturecare_private.peer_transfers t on t.id=r.peer_transfer_id
     where t.source_id=src and t.destination_id=dest and r.product_id=sku),0)
 else 0 end
$$;

create or replace function naturecare_private.claims_uncovered(p_source uuid,p_product uuid)
returns bigint language sql stable security definer set search_path='' as $$
 select coalesce(sum(greatest(0,c.qty-naturecare_private.supply_cover(p_source,c.warehouse_id,p_product,c.route))),0)
 from (select warehouse_id,route,sum(qty) qty from public.order_supply_claims
 where source_warehouse_id=p_source and product_id=p_product and status='open' group by warehouse_id,route) c
$$;

CREATE OR REPLACE FUNCTION naturecare_private.wait_supply_groups(p_captain uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select coalesce(jsonb_agg(g order by g ->> 'route', g ->> 'province_name', g ->> 'captain_name'), '[]'::jsonb) from (
    select jsonb_build_object('route', case when c.route = 'shipping' then 'shipping' else 'direct' end,
      'warehouse_id', c.warehouse_id, 'warehouse_name', w.name, 'captain_id', cap.id, 'captain_name', cap.name, 'captain_phone', cap.phone,
      'source_id', naturecare_private.main_warehouse(), 'source_name', (select name from public.warehouses where is_main limit 1),
      'province_name', (select string_agg(distinct v.name, '، ') from public.order_supply_claims k join public.delivery_provinces v on v.id = k.province_id
        where k.warehouse_id = c.warehouse_id and k.status = 'open'),
      'areas', (select jsonb_agg(distinct a.name) from public.delivery_areas a where a.captain_id = cap.id and a.active),
      'oldest', min(c.consent_at),
      'items', jsonb_agg(jsonb_build_object('product_id', c.product_id, 'name', p.name, 'barcode', p.barcode, 'route', c.route,
        'source_warehouse_id', c.source_warehouse_id,
        'source_captain', (select jsonb_build_object('id', x.id, 'name', x.name, 'phone', x.phone) from public.captains x
          where c.route = 'direct_peer' and x.warehouse_id = c.source_warehouse_id and x.active order by x.name limit 1),
        'waiting', c.qty,
        'covered', least(c.qty,naturecare_private.supply_cover(c.source_warehouse_id,c.warehouse_id,c.product_id,c.route)),
        'qty', greatest(0, c.qty - least(c.qty,naturecare_private.supply_cover(c.source_warehouse_id,c.warehouse_id,c.product_id,c.route))),
        'orders', c.orders) order by p.name)) g
    from (select k.warehouse_id, k.product_id, k.route, k.source_warehouse_id, sum(k.qty)::int qty, min(k.consent_at) consent_at,
        jsonb_agg(jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'qty', k.qty, 'since', k.consent_at,
          'marketer', (select mk.name from public.marketer_memberships m join public.marketers mk on mk.id = m.marketer_id where m.id = o.membership_id))
          order by k.consent_at) orders
      from public.order_supply_claims k join public.orders o on o.id = k.order_id
      where k.status = 'open' and (p_captain is null or o.captain_id = p_captain)
      group by k.warehouse_id, k.product_id, k.route, k.source_warehouse_id) c
    join public.warehouses w on w.id = c.warehouse_id join public.products p on p.id = c.product_id
    join lateral (select x.id, x.name, x.phone from public.captains x where x.warehouse_id = c.warehouse_id and x.active order by x.name limit 1) cap on true
    group by case when c.route = 'shipping' then 'shipping' else 'direct' end, c.warehouse_id, w.name, cap.id, cap.name, cap.phone) s
$function$;

-- Per-product residual (the voucher reservation has its own foreign key).
create function naturecare_private.queued_units(wh uuid,sku uuid,cutoff timestamptz default null,cutoff_id uuid default null)
returns table(oid uuid,created timestamptz,units integer)
language sql stable security definer set search_path='' as $$
 select x.id,x.created_at,x.leftover::integer from (
   select o.id,o.created_at,sum(i.qty)-coalesce((select sum(s.qty) from public.stock_reservations s
      where s.warehouse_id=wh and s.product_id=sku and (s.order_id=o.id or s.reward_order_id=o.id)),0) leftover
   from public.orders o join public.captains c on c.id=o.captain_id
   join public.order_items i on i.order_id=o.id and i.product_id=sku
   where o.status in ('new','assigned') and c.warehouse_id=wh
     and (o.order_source in ('marketer_app','personal_wallet') or (o.order_source='operations' and o.area_id is not null))
     and (cutoff is null or (o.created_at,o.id)<(cutoff,cutoff_id))
   group by o.id,o.created_at
 ) x where x.leftover>0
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
    'pending', coalesce((select sum(units) from naturecare_private.queued_units(p_warehouse,p_product,p_before_created,p_before_id)),0),
    'pending_orders', (select count(*) from naturecare_private.queued_units(p_warehouse,p_product,p_before_created,p_before_id)),
    'held_short', coalesce((select sum(h.short) from naturecare_private.stock_holds_open h where h.warehouse_id = p_warehouse and h.product_id = p_product), 0),
    'held_orders', (select count(*) from naturecare_private.stock_holds_open h where h.warehouse_id = p_warehouse and h.product_id = p_product),
    'incoming', coalesce((select sum(i.remaining) from public.stock_transfers t join public.stock_transfer_items i on i.transfer_id = t.id
      where t.destination_id = p_warehouse and t.status in ('in_transit', 'partial') and i.product_id = p_product and i.remaining > 0), 0),
    'transfer', (select jsonb_build_object('id', t.id, 'transfer_no', t.transfer_no, 'dispatched_at', t.dispatched_at,
        'remaining', i.remaining, 'status', t.status, 'reference', t.shipping_reference)
      from public.stock_transfers t join public.stock_transfer_items i on i.transfer_id = t.id
      where t.destination_id = p_warehouse and t.status in ('in_transit', 'partial') and i.product_id = p_product and i.remaining > 0
      order by t.dispatched_at, t.transfer_no limit 1))
$function$;

-- Openable packs must themselves be uncommitted.
create or replace function naturecare_private.openable_units(p_warehouse uuid,p_product uuid) returns bigint
language sql stable security definer set search_path='' as $$
 select coalesce((select greatest(0,naturecare_private.free_units(p_warehouse,p.pack_of)
    - naturecare_private.claims_uncovered(p_warehouse,p.pack_of)
    - coalesce((select sum(units) from naturecare_private.queued_units(p_warehouse,p.pack_of)),0))*p.pack_size
 from public.products p where p.id=p_product and p.pack_of is not null),0)
$$;

-- A promise for sachets may also consume unopened boxes. A box and its
-- contents cannot both be sold. stock_position_before_packs does not recurse.
create function naturecare_private.promised_packs(wh uuid,box uuid) returns bigint
language sql stable security definer set search_path='' as $$
 select coalesce(sum(ceil(greatest(0,coalesce((select sum(units) from naturecare_private.queued_units(wh,s.id)),0)
   + naturecare_private.claims_uncovered(wh,s.id)-naturecare_private.free_units(wh,s.id))::numeric/s.pack_size)),0)::bigint
 from public.products s where s.pack_of=box and s.pack_size>0
$$;

CREATE OR REPLACE FUNCTION naturecare_private.warehouse_net(p_warehouse uuid, p_product uuid)
 RETURNS bigint
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select (x.pos ->> 'on_hand')::bigint - (x.pos ->> 'reserved')::bigint - (x.pos ->> 'pending')::bigint
    - naturecare_private.claims_uncovered(p_warehouse, p_product)
    - naturecare_private.promised_packs(p_warehouse,p_product)
  from (select naturecare_private.stock_position(p_warehouse, p_product) pos) x
  join public.warehouses w on w.id = p_warehouse
$function$;

create or replace function naturecare_private.exchange_free(wh uuid,p uuid) returns integer
language sql stable security definer set search_path='' as $$
 select least(2147483647::bigint,greatest(0,naturecare_private.warehouse_net(wh,p)))::integer
$$;

-- Include wallet and area orders in the same FIFO. Reward reservations have
-- already been subtracted from the physical position.
drop trigger close_ready_balance_claims on public.stock;
CREATE OR REPLACE FUNCTION naturecare_private.refresh_order_stock_hold(p_order uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare wh uuid; v_products uuid[]; r record;
begin
  select c.warehouse_id into wh from public.orders o join public.captains c on c.id = o.captain_id where o.id = p_order and (o.order_source in ('marketer_app','personal_wallet') or (o.order_source='operations' and o.area_id is not null));
  select array_agg(distinct product_id) into v_products from public.order_items where order_id = p_order;
  if wh is not null and v_products is not null then perform naturecare_private.refresh_stock_holds(wh, v_products); end if;
  for r in select warehouse_id, array_agg(product_id) products from naturecare_private.stock_holds_open where order_id = p_order
    and warehouse_id is distinct from wh group by warehouse_id loop
    perform naturecare_private.refresh_stock_holds(r.warehouse_id, r.products);
  end loop;
end $function$;

CREATE OR REPLACE FUNCTION naturecare_private.stock_hold_on_line()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare target uuid := case when tg_op = 'DELETE' then old.order_id else new.order_id end; wh uuid; products uuid[];
begin
  select c.warehouse_id into wh from public.orders o join public.captains c on c.id = o.captain_id where o.id = target and (o.order_source in ('marketer_app','personal_wallet') or (o.order_source='operations' and o.area_id is not null));
  -- The whole order at once, so the first line's refresh already sees (and names) every short line.
  select array_agg(distinct x) into products from (select product_id x from public.order_items where order_id = target
    union select old.product_id where tg_op <> 'INSERT') l where x is not null;
  if wh is not null and products is not null then perform naturecare_private.refresh_stock_holds(wh, products); end if;
  if tg_op <> 'INSERT' then perform naturecare_private.refresh_order_stock_hold(old.order_id); end if;
  return null;
end $function$;

CREATE OR REPLACE FUNCTION naturecare_private.stock_hold_on_order()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare wh uuid; products uuid[];
begin
  if new.order_source not in ('marketer_app','personal_wallet','operations') then return null; end if;
  select array_agg(distinct product_id) into products from public.order_items where order_id = new.id;
  if products is null then return null; end if;
  select warehouse_id into wh from public.captains where id = old.captain_id;
  if wh is not null then perform naturecare_private.refresh_stock_holds(wh, products); end if;
  perform naturecare_private.refresh_order_stock_hold(new.id);
  return null;
end $function$;

CREATE OR REPLACE FUNCTION naturecare_private.refresh_stock_holds(p_warehouse uuid, p_products uuid[])
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  r record; product uuid := null; free integer; queue integer; incoming_queue integer; covered integer; missing integer;
  pos jsonb; v_eta jsonb; since timestamptz; candidates uuid[]; v_before jsonb := '{}'::jsonb; ord record; held_now boolean;
  lockable uuid[];
begin
  if p_warehouse is null or p_products is null or cardinality(p_products) = 0 then return; end if;
  -- The orders this refresh can change: waiting orders asking for the products, and orders holding them now.
  select coalesce(array_agg(distinct x.id), '{}') into candidates from (
    select o.id from public.orders o join public.captains c on c.id = o.captain_id
      join public.order_items i on i.order_id = o.id and i.product_id = any(p_products)
    where (o.order_source in ('marketer_app','personal_wallet') or (o.order_source='operations' and o.area_id is not null)) and o.status in ('new', 'assigned') and c.warehouse_id = p_warehouse
    union select h.order_id from naturecare_private.stock_holds_open h where h.warehouse_id = p_warehouse and h.product_id = any(p_products)) x;
  if cardinality(candidates) = 0 then return; end if;
  -- Writing a hold or a notice takes a key-share lock on its order (the foreign keys). An order another transaction is
  -- changing right now (a captain starting its delivery holds its row, then waits for this warehouse's delivery-stock
  -- lock, which this transaction may hold) is skipped instead of waited for: it still takes its place in the queue
  -- below, and its own transaction re-evaluates the warehouse when it commits (stock_hold_on_order), or leaves it as it
  -- was when it rolls back. Waiting here would deadlock with it.
  select coalesce(array_agg(l.id), '{}') into lockable from (
    select o.id from public.orders o where o.id = any(candidates) order by o.id for key share skip locked) l;
  select coalesce(jsonb_object_agg(c.id::text, exists (select 1 from naturecare_private.stock_holds_open h where h.order_id = c.id)), '{}'::jsonb)
    into v_before from unnest(candidates) c(id);

  for r in
    select u.oid order_id, u.created, p.product_id, u.units needed
    from (select distinct unnest(p_products) product_id) p
    cross join lateral naturecare_private.queued_units(p_warehouse,p.product_id) u
    order by p.product_id,u.created,u.oid
  loop
    if product is distinct from r.product_id then
      product := r.product_id;
      pos := naturecare_private.stock_position(p_warehouse, product);
      free := (pos->>'on_hand')::int - (pos->>'reserved')::int
        - naturecare_private.claims_uncovered(p_warehouse,product) - naturecare_private.promised_packs(p_warehouse,product);
      queue := 0; incoming_queue := 0;
    end if;
    covered := greatest(0, least(r.needed, free - queue));
    missing := r.needed - covered;
    queue := queue + r.needed;
    if not r.order_id = any(lockable) then
      incoming_queue := incoming_queue + missing;
    elsif missing > 0 then
      select h.created_at into since from public.order_stock_holds h where h.order_id = r.order_id and h.product_id = r.product_id and h.resolved_at is null;
      v_eta := naturecare_private.stock_eta(pos, missing, incoming_queue, since);
      incoming_queue := incoming_queue + missing;
      insert into public.order_stock_holds(order_id, product_id, warehouse_id, needed, short, state, eta, eta_basis, incoming, transfer_id)
      values (r.order_id, r.product_id, p_warehouse, r.needed, missing, case when covered = 0 then 'out' else 'low' end,
        (v_eta->>'eta')::timestamptz, v_eta->>'basis', (pos->>'incoming')::int, (v_eta->>'transfer_id')::uuid)
      on conflict (order_id, product_id) do update set warehouse_id = excluded.warehouse_id, needed = excluded.needed, short = excluded.short,
        state = excluded.state, eta = excluded.eta, eta_basis = excluded.eta_basis, incoming = excluded.incoming, transfer_id = excluded.transfer_id,
        updated_at = now(), created_at = case when public.order_stock_holds.resolved_at is null then public.order_stock_holds.created_at else now() end,
        resolved_at = null, resolution = null
      where row(public.order_stock_holds.warehouse_id, public.order_stock_holds.needed, public.order_stock_holds.short, public.order_stock_holds.state,
          public.order_stock_holds.eta, public.order_stock_holds.eta_basis, public.order_stock_holds.incoming, public.order_stock_holds.transfer_id,
          public.order_stock_holds.resolved_at)
        is distinct from row(excluded.warehouse_id, excluded.needed, excluded.short, excluded.state, excluded.eta, excluded.eta_basis,
          excluded.incoming, excluded.transfer_id, null::timestamptz);
    else
      update public.order_stock_holds set resolved_at = now(), resolution = 'covered', updated_at = now()
        where order_id = r.order_id and product_id = r.product_id and resolved_at is null;
    end if;
  end loop;

  -- Holds of lines that are no longer waiting here (reserved, cancelled, moved, removed from the order) close.
  update public.order_stock_holds h set resolved_at = now(), resolution = 'closed', updated_at = now()
  where h.resolved_at is null and h.warehouse_id = p_warehouse and h.product_id = any(p_products)
    and h.order_id = any(lockable)
    and not exists (select 1 from public.orders o join public.captains c on c.id = o.captain_id
      join public.order_items i on i.order_id = o.id and i.product_id = h.product_id
      where o.id = h.order_id and (o.order_source in ('marketer_app','personal_wallet') or (o.order_source='operations' and o.area_id is not null)) and o.status in ('new', 'assigned') and c.warehouse_id = p_warehouse
        and exists (select 1 from naturecare_private.queued_units(p_warehouse,h.product_id) u where u.oid=o.id));

  for ord in select x.id, x.order_no, x.captain_id, x.status, x.membership_id,
      exists (select 1 from public.stock_reservations s where s.order_id = x.id) reserved
    from public.orders x where x.id = any(lockable) loop
    held_now := exists (select 1 from naturecare_private.stock_holds_open h where h.order_id = ord.id);
    if held_now and not coalesce((v_before->>ord.id::text)::boolean, false) then
      perform public.notify('captain', ord.captain_id, 'stock_hold', 'warning', 'طلب بحاجة إجراء توفر',
        'الطلب #' || ord.order_no || ' ينتظر مخزوناً: ' || (select string_agg(p.name || ' (ينقص ' || h.short || ')', '، ' order by p.name)
          from naturecare_private.stock_holds_open h join public.products p on p.id = h.product_id where h.order_id = ord.id), ord.id);
    elsif not held_now and coalesce((v_before->>ord.id::text)::boolean, false) and ord.status in ('new', 'assigned') and not ord.reserved
      and exists (select 1 from public.order_stock_holds h where h.order_id = ord.id and h.resolution = 'covered' and h.resolved_at = now()) then
      perform public.notify('captain', ord.captain_id, 'stock_ready', 'success', 'اكتمل مخزون طلب',
        'الطلب #' || ord.order_no || ' صار مخزونه متوفراً في مستودعك. يمكنك بدء التوصيل.', ord.id);
      if ord.membership_id is not null then
        insert into naturecare_private.marketer_notices(member_id, kind, order_id, title, body)
        values (ord.membership_id, 'order', ord.id, 'توفّر مخزون طلبك', 'الطلب #' || ord.order_no || ' اكتمل مخزونه، وسيتابعه الكابتن للتوصيل.');
        perform naturecare_private.push_marketer_order(ord.id, 'اكتمل مخزون طلبك، وسيتابعه الكابتن للتوصيل.');
      end if;
    end if;
  end loop;
end $function$;

-- Only a movement to the promised destination may consume a source commitment.
create function naturecare_private.allocatable_units(wh uuid,sku uuid,own_order uuid default null,dest uuid default null,path text default null)
returns bigint language plpgsql stable security definer set search_path='' as $$
declare cutoff timestamptz; credit bigint:=0; queued bigint;
begin
 if own_order is not null then
   select created_at into cutoff from public.orders where id=own_order and status in ('new','assigned');
 end if;
 select coalesce(sum(units),0) into queued from naturecare_private.queued_units(wh,sku,cutoff,own_order);
 if dest is not null then
   select greatest(0,coalesce(sum(qty),0)-naturecare_private.supply_cover(wh,dest,sku,path)) into credit
     from public.order_supply_claims where source_warehouse_id=wh and warehouse_id=dest and product_id=sku
       and route=path and status='open';
 end if;
 return naturecare_private.free_units(wh,sku)-queued-naturecare_private.claims_uncovered(wh,sku)
   -naturecare_private.promised_packs(wh,sku)+credit;
end $$;

create function naturecare_private.check_allocation() returns trigger
language plpgsql security definer set search_path='' as $$
declare wh uuid:=new.warehouse_id; sku uuid:=new.product_id; dest uuid; path text;
 delta bigint:=new.qty; owner_id uuid:=coalesce(new.order_id,new.reward_order_id);
begin
 if not (select availability_gate from public.commerce_settings where id) then return new; end if;
 if tg_op='UPDATE' and (old.warehouse_id,old.product_id)=(wh,sku) then delta:=delta-old.qty; end if;
 -- sync_order_reservation upserts the full quantity. A conflicting INSERT
 -- is checked by the UPDATE trigger using its actual delta.
 if tg_op='INSERT' and new.order_id is not null and exists(select 1 from public.stock_reservations
    where order_id=new.order_id and product_id=sku) then return new; end if;
 if delta<=0 then return new; end if;
 perform public.lock_stock(array[wh],array[sku]);
 if new.transfer_id is not null then
   select destination_id into dest from public.stock_transfers where id=new.transfer_id and source_id=wh;
   path:='shipping';
 elsif new.peer_transfer_id is not null then
   select destination_id into dest from naturecare_private.peer_transfers where id=new.peer_transfer_id and source_id=wh;
   path:='direct_peer';
 elsif new.order_id is not null and exists(select 1 from public.orders where id=new.order_id and order_source='captain_sale')
   and exists(select 1 from public.product_availability where product_id=sku and mode='manual' and state in ('out','unavailable')) then
   raise exception 'أوقفت الإدارة طلب هذا المنتج أو هديته. راجع السلة.';
 end if;
 if delta>naturecare_private.allocatable_units(wh,sku,owner_id,dest,path) then
   raise exception 'المتاح لا يكفي بعد التزامات الطلبات السابقة. راجع المخزون قبل التأكيد.';
 end if;
 return new;
end $$;
create trigger check_allocation before insert or update on public.stock_reservations
 for each row execute function naturecare_private.check_allocation();

-- Inventory corrections and reassignment must not strand an already accepted order.
do $apply$
declare sig regprocedure; body text; anchor text; guard text;
begin
 for sig,anchor,guard in values
  ('public.create_stock_invoice(uuid,text,jsonb,boolean)'::regprocedure,'select name into pn from products where id = pid;',
   $check$q>naturecare_private.allocatable_units(mw,pid,null,p_warehouse,
     case when exists(select 1 from public.order_supply_claims where product_id=pid and warehouse_id=p_warehouse
       and source_warehouse_id=mw and route='direct_main' and status='open') then 'direct_main' else 'shipping' end)$check$),
  ('naturecare_private.pack_move(uuid,uuid,integer,uuid,text)'::regprocedure,'if s.pack_of is null or p_boxes = 0 then return; end if;',
   $check$(p_boxes>0 and k>naturecare_private.allocatable_units(p_warehouse,s.pack_of)
       +naturecare_private.promised_packs(p_warehouse,s.pack_of))
     or (p_boxes<0 and k::bigint*s.pack_size>naturecare_private.allocatable_units(p_warehouse,p_sachet))$check$),
  ('naturecare_private.peer_transfer_action(uuid,uuid,integer,text,jsonb)'::regprocedure,
   'perform public.lock_stock(array[t.source_id,t.destination_id],ids);',
   $check$sign=-1 and exists(select 1 from naturecare_private.peer_items i where i.transfer_id=p_id
        and i.qty>naturecare_private.allocatable_units(t.destination_id,i.product_id))$check$),
  ('naturecare_private.deliver_order(uuid,text)'::regprocedure,
   'perform naturecare_private.open_packs(wh, r.product_id, r.q, null, p_order);',
   $check$r.q>naturecare_private.allocatable_units(wh,r.product_id,case when o.area_id is not null then p_order end)$check$),
  ('public.set_shipment_status(uuid,text,text,boolean)'::regprocedure,
   'perform public.lock_stock(array[wh], array(select product_id from order_items where order_id=p_order));',
   $check$p_status in ('handed','in_transit','at_branch','delivered') and not o.stock_out and wh is not null
     and exists(select 1 from public.order_items i where i.order_id=p_order group by i.product_id
        having sum(i.qty)>naturecare_private.allocatable_units(wh,i.product_id,p_order))$check$),
  ('public.adjust_stock(uuid,uuid,integer,text)'::regprocedure,'if cur = p_new_qty then return; end if;',
   'cur>p_new_qty and cur-p_new_qty>naturecare_private.allocatable_units(p_warehouse,p_product)'),
  ('public.admin_decide_inventory_invoice(uuid,boolean,text,jsonb)'::regprocedure,'after_qty := before_qty::bigint + line.qty;',
   'line.qty<0 and -line.qty::bigint>naturecare_private.allocatable_units(invoice.warehouse_id,line.product_id)')
 loop
  body:=pg_get_functiondef(sig);
  if cardinality(string_to_array(body,anchor))<>2 then raise exception 'Unexpected inventory body %',sig; end if;
  execute replace(body,anchor,anchor||format($guard$
    if (select availability_gate from public.commerce_settings where id) and (%s) then
      raise exception 'الكمية محجوزة لطلبات سابقة. عالج الالتزامات قبل التخفيض.';
    end if;$guard$,guard));
 end loop;
end $apply$;

create function naturecare_private.check_supply_reassignment() returns trigger
language plpgsql security definer set search_path='' as $$
declare wh uuid; prev uuid; ids uuid[];
begin
 if new.status not in ('new','assigned') or not (select availability_gate from public.commerce_settings where id)
    or not (new.order_source in ('marketer_app','personal_wallet') or (new.order_source='operations' and new.area_id is not null)) then return new; end if;
 select warehouse_id into wh from public.captains where id=new.captain_id;
 select warehouse_id into prev from public.captains where id=old.captain_id;
 if wh is not distinct from prev then return new; end if;
 select array_agg(distinct product_id) into ids from public.order_items where order_id=old.id;
 if ids is null then return new; end if;
 perform public.lock_stock(array_remove(array[wh,prev],null),ids);
 if wh is null or exists(select 1 from public.order_items i where i.order_id=old.id group by i.product_id
    having sum(i.qty)>naturecare_private.warehouse_net(wh,i.product_id)) then
   raise exception 'مستودع الكابتن الجديد لا يغطي كامل الطلب. أكمل التوريد قبل إعادة الإسناد.';
 end if;
 return new;
end $$;
create trigger check_supply_reassignment before update of captain_id on public.orders
 for each row when (new.captain_id is distinct from old.captain_id)
 execute function naturecare_private.check_supply_reassignment();
revoke all on function naturecare_private.check_supply_reassignment() from public,anon,authenticated;

-- Moving to another captain in the same warehouse preserves existing promises.
create or replace function naturecare_private.close_supply_claims_on_order() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update public.order_supply_claims set status='closed',closed_at=now(),
    closed_reason=case when new.status in ('new','assigned') then 'reassigned' else new.status end
 where order_id=new.id and status='open' and (new.status not in ('new','assigned')
   or warehouse_id is distinct from (select warehouse_id from public.captains where id=new.captain_id));
 return null;
end $$;

-- Keep the original consent for auditing. The working quantity follows FIFO shortages.
alter table public.order_supply_claims add column consent_qty integer check(consent_qty>0);
update public.order_supply_claims set consent_qty=qty;
-- Reconcile pre-existing partial receipts, preserving the original consent.
update public.order_supply_claims c set qty=h.short
from naturecare_private.stock_holds_open h where c.status='open' and c.order_id=h.order_id
 and c.product_id=h.product_id and c.warehouse_id=h.warehouse_id and h.short between 1 and c.qty-1;
create function naturecare_private.sync_claim_short() returns trigger
language plpgsql security definer set search_path='' as $$
declare c public.order_supply_claims;
begin
 if new.resolved_at is not null then return null; end if;
 select * into c from public.order_supply_claims where order_id=new.order_id and product_id=new.product_id and status='open' for update;
 if not found or c.qty=new.short then return null; end if;
 if new.short>coalesce(c.consent_qty,c.qty) then
   raise exception 'زاد العجز عن الكمية المتفق عليها. راجع موافقة الانتظار قبل التعديل.';
 end if;
 update public.order_supply_claims set qty=new.short where order_id=new.order_id and product_id=new.product_id;
 if new.short>c.qty then
   perform public.lock_stock(array[c.source_warehouse_id],array[c.product_id]);
   if naturecare_private.warehouse_net(c.source_warehouse_id,c.product_id)<0 then
     raise exception 'الكمية الإضافية غير متاحة من مصدر التوريد.';
   end if;
 end if;
 return null;
end $$;
create trigger sync_claim_short after insert or update of short on public.order_stock_holds
 for each row execute function naturecare_private.sync_claim_short();

-- Enqueue rechecks only for actually watched products. A cancelled queued order
-- can release inventory without deleting a reservation or updating stock.
create function naturecare_private.recheck_released() returns trigger
language plpgsql security definer set search_path='' as $$
declare sku uuid;
begin
 if tg_table_name='orders' then
   for sku in select distinct product_id from public.order_items where order_id=old.id order by product_id loop
     if exists(select 1 from public.availability_watches where product_id=sku and notified_at is null and cancelled_at is null) then
       perform naturecare_private.refresh_product_availability(sku);
     end if;
   end loop;
 elsif exists(select 1 from public.availability_watches where product_id=old.product_id and notified_at is null and cancelled_at is null) then
   perform naturecare_private.refresh_product_availability(old.product_id);
 end if;
 return null;
end $$;
create constraint trigger availability_order_release after update of status,captain_id on public.orders
 deferrable initially deferred for each row when (old.status in ('assigned','new') and
  (old.status is distinct from new.status or old.captain_id is distinct from new.captain_id))
 execute function naturecare_private.recheck_released();
create constraint trigger availability_line_release after delete or update of qty,product_id on public.order_items
 deferrable initially deferred for each row execute function naturecare_private.recheck_released();
create constraint trigger availability_source_release after delete or update of qty,status on public.order_supply_claims
 deferrable initially deferred for each row execute function naturecare_private.recheck_released();

-- Only the server quote determines what leaves the warehouse. Never trust a client
-- gift flag or let a paid line's consent cover extra units silently.
create function naturecare_private.check_priced_lines(province uuid,area uuid,cart jsonb,priced jsonb,channel text)
returns jsonb language plpgsql security definer set search_path='' as $$
declare lines jsonb; problems_text text; problems jsonb; commitments jsonb; item record;
begin
 if not (select availability_gate from public.commerce_settings where id) then return '[]'; end if;
 if jsonb_typeof(priced) is distinct from 'array' or jsonb_array_length(priced)=0 then
    raise exception 'تعذر التحقق من المنتجات النهائية. أعيدي التسعير.';
 end if;
 with input as (
  select product_id,sum(qty)::int qty,(jsonb_agg(wait) filter(where wait is not null))->0 consent
    from jsonb_to_recordset(cart) x(product_id uuid,qty numeric,wait jsonb) group by product_id
 ), final as (
  select product_id,sum(qty)::int qty from jsonb_to_recordset(priced) x(product_id uuid,qty numeric) group by product_id
 )
 select jsonb_agg(jsonb_build_object('product_id',f.product_id,'qty',f.qty,
   'wait',case when f.qty=i.qty then i.consent end,'extra',f.qty>coalesce(i.qty,0)) order by f.product_id)
 into lines from final f left join input i using(product_id);
 begin
   commitments:=naturecare_private.availability_gate(province,area,lines,channel);
 exception when raise_exception then
   get stacked diagnostics problems_text=pg_exception_detail;
   if nullif(problems_text,'') is null then raise; end if;
   problems:=problems_text::jsonb;
   if exists(select 1 from jsonb_array_elements(problems) r join jsonb_array_elements(lines) l
        on l->>'product_id'=r->>'product_id' where (l->>'extra')::boolean) then
     raise exception 'تعذّر توفير الهدية أو كامل كمية العرض. راجعي العرض أو اختاري هدية أخرى قبل التأكيد. لم تُستهلك القسيمة.'
       using detail=problems_text,hint='availability_benefit';
   end if;
   if channel='admin' then
     raise exception 'تعذّر توفير كامل الطلب فوراً. اختَر بديلاً أو اطلب من المسوّقة تأكيد الانتظار من تطبيقها.'
       using detail=problems_text,hint='availability';
   end if;
   raise;
 end;
 -- Check combined demand for a box and its sachets in the same cart.
 for item in select p.pack_of box,p.pack_size,x.product_id,x.qty,b.qty boxes
   from jsonb_to_recordset(lines) x(product_id uuid,qty int) join public.products p on p.id=x.product_id
   join jsonb_to_recordset(lines) b(product_id uuid,qty int) on b.product_id=p.pack_of loop
   if naturecare_private.warehouse_net(naturecare_private.area_warehouse(area),item.product_id)
       - item.boxes*item.pack_size < item.qty then
     raise exception 'العلب والظروف المطلوبة تتشارك المخزون. راجعي الكمية المتاحة.';
   end if;
 end loop;
 return commitments;
end $$;

-- Existing submitters own the actor/request lock, payload comparison and replay.
-- Insert the final check *after* that lock and quote, before order or balance writes.
-- Fail closed if a subsequent migration has changed an insertion point.
do $apply$
declare sig regprocedure; body text; prev text; prov text; channel text; anchor text;
begin
 foreach sig in array array[
  'naturecare_private.commerce_submit_order_before_availability(uuid,text,uuid,uuid,jsonb,jsonb)'::regprocedure,
  'naturecare_private.commerce_submit_order_v2_before_availability(uuid,text,uuid,uuid,jsonb,jsonb,jsonb)'::regprocedure,
  'naturecare_private.personal_order_submit_before_availability(uuid,text,uuid,uuid,jsonb,jsonb)'::regprocedure,
  'naturecare_private.create_admin_area_order(uuid,text,uuid,uuid,uuid,jsonb,jsonb)'::regprocedure
 ] loop
  body:=pg_get_functiondef(sig);
  prov:=case when body like '%personal_order_submit_before_availability%' then 'null' else 'p_province' end;
  channel:=case when body like '%create_admin_area_order%' then 'admin' when prov='null' then 'wallet' else 'sale' end;
  anchor:='insert into public.orders(';
  if position('declare ' in body)=0 or position(anchor in body)=0 or position('return oid;' in body)=0
     or position('pg_advisory_xact_lock' in body)=0 or position('supply_checked' in body)>0 then
    raise exception 'Unexpected submit body %',sig;
  end if;
  body:=replace(body,'declare ','declare supply_checked jsonb; ');
  body:=replace(body,anchor,format('supply_checked:=naturecare_private.check_priced_lines(%s,p_area,p_items,q->''items'',%L); ',prov,channel)||anchor);
  body:=replace(body,'return oid;',format('perform naturecare_private.record_supply_claims(oid,%s,p_area,supply_checked); return oid;',prov));
  execute body;
 end loop;
end $apply$;
CREATE OR REPLACE FUNCTION public.commerce_submit_order(p_request uuid, p_revision text, p_province uuid, p_area uuid, p_customer jsonb, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  return naturecare_private.commerce_submit_order_before_availability(p_request, p_revision, p_province, p_area, p_customer, p_items);
end $function$;

CREATE OR REPLACE FUNCTION public.commerce_submit_order_v2(p_request uuid, p_revision text, p_province uuid, p_area uuid, p_customer jsonb, p_items jsonb, p_options jsonb DEFAULT '{}'::jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  return naturecare_private.commerce_submit_order_v2_before_availability(p_request, p_revision, p_province, p_area, p_customer, p_items, p_options);
end $function$;

CREATE OR REPLACE FUNCTION public.personal_order_submit(p_request uuid, p_revision text, p_team uuid, p_area uuid, p_customer jsonb, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  return naturecare_private.personal_order_submit_before_availability(p_request, p_revision, p_team, p_area, p_customer, p_items);
end $function$;

CREATE OR REPLACE FUNCTION public.commerce_admin_submit_order(p_request uuid, p_revision text, p_member uuid, p_province uuid, p_area uuid, p_customer jsonb, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  return naturecare_private.commerce_admin_submit_order_before_availability(p_request, p_revision, p_member, p_province, p_area, p_customer, p_items);
end $function$;

CREATE OR REPLACE FUNCTION public.commerce_admin_submit_direct_order(p_request uuid, p_revision text, p_province uuid, p_area uuid, p_customer jsonb, p_items jsonb)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  return naturecare_private.commerce_admin_submit_direct_order_before_availability(p_request, p_revision, p_province, p_area, p_customer, p_items);
end $function$;

CREATE OR REPLACE FUNCTION public.captain_sale_submit(p_request uuid, p_items jsonb, p_note text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  perform pg_advisory_xact_lock(hashtextextended('captain-sale:'||public.current_business_auth_id()::text||':'||p_request::text,0));
  if not naturecare_private.submission_seen(p_request) then
    perform naturecare_private.availability_gate(null, null, p_items, 'captain');
  end if;
  return naturecare_private.captain_sale_submit_before_availability(p_request, p_items, p_note);
end $function$;

CREATE OR REPLACE FUNCTION naturecare_private.availability_gate(p_province uuid, p_area uuid, p_items jsonb, p_channel text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare province uuid := p_province; wh uuid; main uuid := naturecare_private.main_warehouse(); ids uuid[]; it record; line jsonb;
  problems jsonb := '[]'::jsonb; claims jsonb := '[]'::jsonb; consent jsonb; ok boolean;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then return claims; end if;
  if not coalesce((select availability_gate from public.commerce_settings where id), true) then return claims; end if;
  if p_area is not null then select d.province_id into province from public.delivery_areas d where d.id = p_area; end if;
  select array_agg(distinct x.product_id order by x.product_id) into ids from jsonb_to_recordset(p_items) x(product_id uuid) where x.product_id is not null;
  if ids is null then return claims; end if;
  wh := case when p_area is not null then naturecare_private.area_warehouse(p_area) end;
  -- The destination, the main warehouse and, in a direct-supply governorate, its other captains' warehouses.
  perform public.lock_stock(array_remove(array[wh, main], null) || coalesce((select array_agg(distinct sa.warehouse_id)
    from naturecare_private.served_areas() sa where sa.province_id = province and province = any(naturecare_private.direct_provinces())), '{}'), ids);
  for it in select x.product_id, sum(x.qty)::int qty,
      (array_agg(x.wait) filter (where x.wait is not null and x.wait <> 'false'::jsonb))[1] wait
    from jsonb_to_recordset(p_items) x(product_id uuid, qty numeric, wait jsonb) where x.product_id is not null
    group by x.product_id order by x.product_id loop
    if p_channel = 'captain' then
      if exists (select 1 from public.product_availability a where a.product_id = it.product_id and a.mode = 'manual' and a.state in ('out', 'unavailable')) then
        problems := problems || jsonb_build_array(jsonb_build_object('product_id', it.product_id, 'state', 'blocked',
          'name', (select name from public.products where id = it.product_id)));
      end if;
      continue;
    end if;
    if province is null then continue; end if;
    line := naturecare_private.availability_line(it.product_id, coalesce(it.qty, 0), province, p_area);
    if line ->> 'state' = 'immediate' then continue; end if;
    -- A regular order may enter the established unassigned queue. It is not
    -- an immediate promise. Do not debit a wallet or allocate gifts here.
    if line ->> 'state'='no_coverage' and p_channel<>'wallet'
       and not exists(select 1 from jsonb_array_elements(p_items) e where coalesce((e->>'extra')::boolean,false))
       and exists(select 1 from public.delivery_areas where id=p_area and active) then continue; end if;
    if line ->> 'state' = 'on_request' then
      consent := it.wait;
      ok := p_channel<>'admin' and jsonb_typeof(consent)='object' and (
        (consent ->> 'province_id')::uuid is not distinct from province
        and (consent ->> 'area_id')::uuid is not distinct from p_area
        and (consent ->> 'qty')::int is not distinct from it.qty
        and (not (consent ? 'short') or (consent->>'short')::int >= (line->>'short')::int)
        and (not (consent ? 'hours') or (consent->>'hours')::int >= coalesce((line->>'direct_hours')::int,(line->>'transit_hours')::int,24*(line->>'lead_days')::int)));
      if ok then
        claims := claims || jsonb_build_array(jsonb_build_object('product_id', it.product_id, 'warehouse_id', line ->> 'warehouse_id',
          'source_warehouse_id', line ->> 'source_warehouse_id', 'route', line ->> 'route', 'qty', (line ->> 'short')::int));
        continue;
      end if;
      problems := problems || jsonb_build_array(naturecare_private.availability_public(line)
        || jsonb_build_object('reason', case when consent is null then 'needs_consent' else 'consent_changed' end));
      continue;
    end if;
    problems := problems || jsonb_build_array(naturecare_private.availability_public(line));
  end loop;
  if jsonb_array_length(problems) > 0 then
    raise exception 'بعض المنتجات تحتاج مراجعة قبل الإرسال' using detail = problems::text, hint = 'availability';
  end if;
  return claims;
end $function$;

CREATE OR REPLACE FUNCTION naturecare_private.record_supply_claims(p_order uuid, p_province uuid, p_area uuid, p_claims jsonb)
 RETURNS void
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
  insert into public.order_supply_claims(order_id, product_id, warehouse_id, source_warehouse_id, route, qty, consent_qty, province_id, area_id)
  select p_order, x.product_id, x.warehouse_id, x.source_warehouse_id, x.route, x.qty, x.qty,
    coalesce(p_province, (select province_id from public.delivery_areas where id = p_area)), p_area
  from jsonb_to_recordset(coalesce(p_claims, '[]'::jsonb)) x(product_id uuid, warehouse_id uuid, source_warehouse_id uuid, route text, qty integer)
  where p_order is not null and x.qty > 0
  on conflict (order_id, product_id) do nothing
$function$;

CREATE OR REPLACE FUNCTION public.transfer_stock(p_from uuid, p_to uuid, p_product uuid, p_qty integer, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public'
AS $function$
declare cur integer;
begin
  if not is_admin() then raise exception 'غير مسموح'; end if;
  if p_from = p_to then raise exception 'اختر مستودعين مختلفين'; end if;
  if p_qty <= 0 then raise exception 'الكمية يجب أن تكون أكبر من صفر'; end if;
  perform guard_once('tr|'||auth.uid()||'|'||p_from||'|'||p_to||'|'||p_product||'|'||p_qty||'|'||coalesce(p_note,''), 10);
  perform public.lock_stock(array[p_from,p_to],array[p_product]);
  select qty into cur from stock where warehouse_id = p_from and product_id = p_product for update;
  if coalesce(cur, 0) < p_qty then raise exception 'الكمية غير متوفرة في المستودع المصدر (المتوفر %)', coalesce(cur, 0); end if;
  if (select availability_gate from public.commerce_settings where id) and p_qty>naturecare_private.allocatable_units(p_from,p_product,null,p_to,
     case when p_from=naturecare_private.main_warehouse() then 'direct_main' else 'direct_peer' end) then
    raise exception 'الكمية محجوزة لطلبات سابقة. اختر الوجهة المخصصة لها.';
  end if;
  update stock set qty = qty - p_qty where warehouse_id = p_from and product_id = p_product;
  insert into stock(warehouse_id, product_id, qty) values (p_to, p_product, p_qty)
  on conflict (warehouse_id, product_id) do update set qty = stock.qty + excluded.qty;
  insert into stock_movements(warehouse_id, product_id, qty, kind, note) values
    (p_from, p_product, -p_qty, 'transfer_out', p_note),
    (p_to, p_product, p_qty, 'transfer_in', p_note);
end $function$;

revoke all on function naturecare_private.supply_cover(uuid,uuid,uuid,text),
 naturecare_private.queued_units(uuid,uuid,timestamptz,uuid),naturecare_private.promised_packs(uuid,uuid),
 naturecare_private.allocatable_units(uuid,uuid,uuid,uuid,text),naturecare_private.check_allocation(),
 naturecare_private.sync_claim_short(),naturecare_private.recheck_released(),
 naturecare_private.check_priced_lines(uuid,uuid,jsonb,jsonb,text)
 from public,anon,authenticated;
commit;
