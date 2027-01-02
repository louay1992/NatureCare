-- Read-only seller availability. Batch a cart, a province filter or one SKU in
-- several provinces. The order gate and its transactional stock locks stay intact.
begin;
set local lock_timeout = '5s';

-- Set equivalent of stock_position, queued_units, supply_cover and warehouse_net.
-- Use only the requested SKU/warehouse pairs and their box/sachet dependencies.
-- The delivery path remains the authority. See the parity tests for both paths.
create function naturecare_private.availability_positions(p_warehouses uuid[], p_products uuid[])
returns table(warehouse_id uuid, product_id uuid, on_hand bigint, reserved bigint, pending bigint,
  pending_orders bigint, held_short bigint, incoming bigint, dispatched_at timestamptz, net bigint)
language sql stable set search_path = '' as $$
  with wanted as materialized (
    select p.id sku, p.pack_of box, p.pack_size size
    from public.products p where p.id = any(p_products)
  ), skus as materialized (
    select sku from wanted union select box from wanted where box is not null
    union select p.id from public.products p join wanted w on p.pack_of = w.sku and p.pack_size > 0
  ), wh as materialized (
    select id wh from public.warehouses where id = any(p_warehouses)
  ), reservations as materialized (
    select r.warehouse_id wh, r.product_id sku, r.order_id, r.reward_order_id,
      r.transfer_id, r.peer_transfer_id, r.qty
    from public.stock_reservations r join skus k on k.sku = r.product_id
  ), reserved_units as (
    select wh, sku, sum(qty) units from reservations group by wh, sku
  ), reserved_orders as (
    select wh, sku, o.id, sum(qty) units from reservations r
    cross join lateral (select r.order_id id union select r.reward_order_id) o
    where o.id is not null group by wh, sku, o.id
  ), demand as (
    select c.warehouse_id wh, i.product_id sku, o.id, sum(i.qty) units
    from public.orders o join public.captains c on c.id = o.captain_id
      join public.order_items i on i.order_id = o.id join skus k on k.sku = i.product_id
    where o.status in ('new','assigned') and c.warehouse_id = any(p_warehouses)
      and (o.order_source in ('marketer_app','personal_wallet') or (o.order_source = 'operations' and o.area_id is not null))
    group by c.warehouse_id, i.product_id, o.id
  ), queued as (
    select wh, sku, sum(d.units - coalesce(r.units,0)) units, count(*) orders
    from demand d left join reserved_orders r using(wh,sku,id)
    where d.units > coalesce(r.units,0) group by wh, sku
  ), transit as materialized (
    select t.source_id src, t.destination_id dest, i.product_id sku,
      t.dispatched_at, t.transfer_no, i.remaining units
    from public.stock_transfers t join public.stock_transfer_items i on i.transfer_id = t.id
      join skus k on k.sku = i.product_id
    where t.status in ('in_transit','partial') and i.remaining > 0
  ), arriving as (
    select dest wh, sku, sum(units) units,
      (array_agg(dispatched_at order by dispatched_at, transfer_no))[1] dispatched_at
    from transit group by dest, sku
  ), covers as (
    select src, dest, sku, route, sum(units) units from (
      select src, dest, sku, 'shipping' route, units from transit
      union all
      select t.source_id, t.destination_id, r.sku, 'shipping', r.qty
        from reservations r join public.stock_transfers t on t.id = r.transfer_id
      union all
      select t.source_id, t.destination_id, r.sku, 'direct_peer', r.qty
        from reservations r join naturecare_private.peer_transfers t on t.id = r.peer_transfer_id
    ) u group by src, dest, sku, route
  ), claims as (
    select c.source_warehouse_id src, c.warehouse_id dest, c.product_id sku, c.route, sum(c.qty) units
    from public.order_supply_claims c join skus k on k.sku = c.product_id
    where c.status = 'open' and c.source_warehouse_id = any(p_warehouses)
    group by c.source_warehouse_id, c.warehouse_id, c.product_id, c.route
  ), promised as (
    select src wh, sku, sum(greatest(0, c.units - coalesce(b.units,0))) units
    from claims c left join covers b using(src,dest,sku,route) group by src, sku
  ), held as (
    select h.warehouse_id wh, h.product_id sku, sum(h.short) units
    from naturecare_private.stock_holds_open h join wanted w on w.sku = h.product_id
    where h.warehouse_id = any(p_warehouses) group by h.warehouse_id, h.product_id
  ), balance as materialized (
    select w.wh, k.sku, coalesce(s.qty,0)::bigint hand, coalesce(r.units,0)::bigint reserved,
      coalesce(q.units,0)::bigint pending, coalesce(q.orders,0) orders,
      (coalesce(s.qty,0) - coalesce(r.units,0) - coalesce(q.units,0) - coalesce(c.units,0))::bigint free
    from wh w cross join skus k
    left join public.stock s on s.warehouse_id = w.wh and s.product_id = k.sku
    left join reserved_units r on r.wh = w.wh and r.sku = k.sku
    left join queued q on q.wh = w.wh and q.sku = k.sku
    left join promised c on c.wh = w.wh and c.sku = k.sku
  ), boxes as (
    select b.wh, p.pack_of sku, sum(ceil(greatest(0,-b.free)::numeric / p.pack_size))::bigint units
    from balance b join public.products p on p.id = b.sku and p.pack_of is not null and p.pack_size > 0
    group by b.wh, p.pack_of
  ), result as (
    select b.*, coalesce(greatest(0,parent.free) * w.size,0)::bigint openable
    from balance b join wanted w on w.sku = b.sku
    left join balance parent on parent.sku = w.box and parent.wh = b.wh
  )
  select r.wh, r.sku, r.hand + r.openable, r.reserved, r.pending, r.orders,
    coalesce(h.units,0)::bigint, coalesce(i.units,0)::bigint, i.dispatched_at,
    r.free + r.openable - coalesce(b.units,0)
  from result r left join boxes b using(wh,sku) left join arriving i using(wh,sku) left join held h using(wh,sku)
$$;

-- Group like the previous checks, before validating the per-product total.
create function naturecare_private.availability_items(p_items jsonb)
returns jsonb language plpgsql immutable set search_path = '' as $$
declare items jsonb; valid boolean;
begin
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'أضيفي من منتج إلى 100 منتج';
  end if;
  select coalesce(jsonb_agg(x order by x.product_id),'[]'::jsonb),
    bool_and(x.qty is not null and x.qty between 1 and 10000) into items, valid
  from (select d.product_id, sum(d.qty)::integer qty from jsonb_to_recordset(p_items) d(product_id uuid, qty numeric)
    where d.product_id is not null group by d.product_id) x;
  if not valid then raise exception 'الكمية يجب أن تكون عدداً صحيحاً من 1 إلى 10000'; end if;
  return items;
end $$;

-- Place decisions use the same province/area restrictions as availability_line.
-- A cart may explicitly target an active area even if its parent is no longer
-- listed. Province-only results, by contrast, use served_areas exclusively.
create function naturecare_private.availability_places(p_products uuid[], p_provinces uuid[], p_area uuid)
returns table(product_id uuid, province_id uuid, area_id uuid, area_name text, local_net bigint,
  main_net bigint, peer_net bigint, direct boolean, incoming bigint, dispatched_at timestamptz)
language sql stable set search_path = '' as $$
  with settings as materialized (
    select naturecare_private.main_warehouse() main, naturecare_private.direct_provinces() direct
  ), served as materialized (
    select s.area_id, s.area_name, s.province_id, s.warehouse_id from naturecare_private.served_areas() s
      where s.province_id = any(p_provinces)
  ), destinations as materialized (
    select * from served where p_area is null
    union all
    select a.id, a.name, a.province_id, naturecare_private.area_warehouse(p_area)
    from public.delivery_areas a where a.id = p_area
  ), positions as materialized (
    select * from naturecare_private.availability_positions(array(
      select warehouse_id from served union select warehouse_id from destinations union select main from settings
    ), p_products)
  ), peers as (
    select s.province_id, b.product_id, b.warehouse_id, b.net
    from (select distinct province_id, warehouse_id from served) s join positions b using(warehouse_id)
    cross join settings t where s.warehouse_id is distinct from t.main and s.province_id = any(t.direct)
  ), alternatives as (
    select p.province_id, p.product_id, (array_agg(p.warehouse_id order by p.net desc, p.warehouse_id))[1] first_wh,
      (array_agg(p.net order by p.net desc, p.warehouse_id))[1:2] nets
    from peers p group by p.province_id, p.product_id
  ), scope as (
    select a.product_id, d.province_id, array_agg(a.area_id) areas
    from public.product_availability_areas a join public.delivery_areas d on d.id = a.area_id
    where a.product_id = any(p_products) group by a.product_id, d.province_id
  )
  select b.product_id, d.province_id, d.area_id, d.area_name::text,
    case when a.product_id is null or a.mode = 'auto' or a.state <> 'provinces'
      or (p.province_id is not null and (x.areas is null or d.area_id = any(x.areas)))
      then greatest(b.net,0) else 0 end,
    case when t.main <> d.warehouse_id then m.net end,
    case when e.first_wh = d.warehouse_id then e.nets[2] else e.nets[1] end,
    d.province_id = any(t.direct), b.incoming - b.held_short, b.dispatched_at
  from destinations d join positions b on b.warehouse_id = d.warehouse_id cross join settings t
    left join positions m on m.warehouse_id = t.main and m.product_id = b.product_id
    left join alternatives e on e.province_id = d.province_id and e.product_id = b.product_id
    left join public.product_availability a on a.product_id = b.product_id
    left join public.product_availability_provinces p on p.product_id = b.product_id and p.province_id = d.province_id
    left join scope x on x.product_id = b.product_id and x.province_id = d.province_id
$$;

-- Return one check per requested province, in request order. No internal IDs
-- from the stock snapshot are exposed. A split province only lists area states.
create function naturecare_private.availability_checks(p_items jsonb, p_provinces uuid[], p_area uuid)
returns jsonb language sql stable set search_path = '' as $$
  with requests as materialized (
    select u.province_id, u.ord, p.name from unnest(p_provinces) with ordinality u(province_id, ord)
    left join public.delivery_provinces p on p.id = u.province_id
  ), items as materialized (
    select d.product_id, d.qty, p.name,
      p.id is null or not (p.active and p.app_published and p.archived_at is null) hidden,
      a.mode = 'manual' and a.state in ('out','unavailable') blocked, a.state decision, a.soon_line
    from jsonb_to_recordset(p_items) d(product_id uuid, qty integer)
    left join public.products p on p.id = d.product_id
    left join public.product_availability a on a.product_id = d.product_id
  ), settings as materialized (
    select s.stock_lead_days, s.stock_transit_hours, s.direct_supply_hours
    from (values (true)) v(id) left join public.commerce_settings s using(id)
  ), matches as (
    select p.*, i.qty - p.local_net shortage from naturecare_private.availability_places(
      array(select product_id from items where not hidden and blocked is not true),p_provinces,p_area) p
    join items i using(product_id)
  ), routes as (
    select m.*, case
      when shortage <= 0 then 'local'
      when main_net >= shortage then case when direct then 'direct_main' else 'shipping' end
      when direct and peer_net >= shortage then 'direct_peer'
    end route, (incoming >= shortage and dispatched_at is not null) transit
    from matches m
  ), lines as (
    select r.*, case when route = 'local' then 'immediate'
      when route is null then 'unavailable' else 'on_request' end state,
      case when route = 'local' then '{}'::jsonb else
        jsonb_build_object('short',shortage,'local_free',local_net) ||
        case when route is null then '{}'::jsonb
          when direct then jsonb_build_object('route',route,'eta_basis','direct','direct_hours',s.direct_supply_hours,
            'eta',now() + make_interval(hours => s.direct_supply_hours))
          when transit then jsonb_build_object('route',route,'in_transit',true,'eta_basis','transit','transit_hours',s.stock_transit_hours,
            'eta',greatest(now(),dispatched_at + make_interval(hours => s.stock_transit_hours)))
          else jsonb_build_object('route',route,'in_transit',false,'eta_basis','lead','lead_days',s.stock_lead_days,
            'eta',now() + make_interval(days => s.stock_lead_days)) end end details
    from routes r cross join settings s
  ), grouped as (
    select province_id, product_id, case when min(state) = max(state) then
      (array_agg(details order by area_name))[1] || jsonb_build_object('state',min(state)) ||
      case when p_area is null then jsonb_build_object('area_name',min(area_name)) else '{}'::jsonb end
      else jsonb_build_object('state','needs_area','areas',
        jsonb_agg(jsonb_build_object('id',area_id,'name',area_name,'state',state) order by area_name)) end details
    from lines group by province_id, product_id
  ), by_province as (
    -- Whitelist the same public fields directly. A shortage can override local_free.
    select p.province_id, jsonb_agg(
      jsonb_build_object('product_id',i.product_id,'name',i.name,'qty',i.qty,'province_id',p.province_id,
        'area_id',p_area,'local_free',0) ||
      case when i.hidden then '{"state":"hidden"}'::jsonb
        when i.blocked then jsonb_build_object('state','blocked','decision',i.decision,'soon',i.soon_line)
        else coalesce(g.details,'{"state":"no_coverage"}'::jsonb) end
      order by i.product_id) items
    from (select distinct province_id from requests) p cross join items i left join grouped g using(province_id,product_id)
    group by p.province_id
  )
  select jsonb_agg(jsonb_build_object('checked_at',now(),'province_id',p.province_id,'area_id',p_area,
    'province_name',p.name,'area_name',d.name,'lead_days',s.stock_lead_days,
    'transit_hours',s.stock_transit_hours,'items',coalesce(b.items,'[]'::jsonb)) order by p.ord)
  from requests p left join by_province b using(province_id) cross join settings s
  left join public.delivery_areas d on d.id = p_area
$$;

revoke all on function naturecare_private.availability_positions(uuid[],uuid[]),
  naturecare_private.availability_places(uuid[],uuid[],uuid),
  naturecare_private.availability_checks(jsonb,uuid[],uuid),
  naturecare_private.availability_items(jsonb) from public, anon, authenticated;

create function public.marketer_availability_provinces(p_product uuid, p_qty integer, p_provinces uuid[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  if naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null then
    raise exception 'يتطلب عضوية فعالة';
  end if;
  if p_product is null or p_qty is null or p_qty not between 1 and 10000 then
    raise exception 'اختاري منتجاً وكمية من 1 إلى 10000';
  end if;
  if p_provinces is null or cardinality(p_provinces) not between 1 and 100
    or array_ndims(p_provinces) <> 1 or array_position(p_provinces,null) is not null then
    raise exception 'اختاري من محافظة إلى 100 محافظة';
  end if;
  return naturecare_private.availability_checks(
    jsonb_build_array(jsonb_build_object('product_id',p_product,'qty',p_qty)),p_provinces,null);
end $$;
revoke all on function public.marketer_availability_provinces(uuid,integer,uuid[]) from public, anon, authenticated;
grant execute on function public.marketer_availability_provinces(uuid,integer,uuid[]) to authenticated;

create or replace function public.marketer_availability_check(p_province uuid, p_area uuid, p_items jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare province uuid := p_province; items jsonb; s public.commerce_settings;
begin
  if naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null then
    raise exception 'يتطلب عضوية فعالة';
  end if;
  if p_area is not null then select d.province_id into province from public.delivery_areas d where d.id = p_area and d.active; end if;
  if province is null then raise exception 'اختاري محافظة الزبون'; end if;
  items := naturecare_private.availability_items(p_items);
  -- A single distinct item has no fan-out. Avoid planning the multi-SKU joins.
  if jsonb_array_length(items) = 1 then
    select * into s from public.commerce_settings where id;
    return jsonb_build_object('checked_at',now(),'province_id',province,'area_id',p_area,
      'province_name',(select name from public.delivery_provinces where id = province),
      'area_name',(select name from public.delivery_areas where id = p_area),
      'lead_days',s.stock_lead_days,'transit_hours',s.stock_transit_hours,
      'items',jsonb_build_array(naturecare_private.availability_public(naturecare_private.availability_line(
        (items->0->>'product_id')::uuid,(items->0->>'qty')::integer,province,p_area))));
  end if;
  return naturecare_private.availability_checks(items,array[province],p_area) -> 0;
end $$;

create or replace function public.marketer_province_availability(p_province uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare province_name text; products jsonb;
begin
  if naturecare_private.member_id() is null and naturecare_private.supervisor_storefront_user() is null then
    raise exception 'يتطلب عضوية فعالة';
  end if;
  select d.name into province_name from public.delivery_provinces d where d.id = p_province and d.active;
  if not found then raise exception 'اختاري محافظة'; end if;
  -- The filter only needs immediately sellable stock. A mixed province returns
  -- exactly its qualifying areas, not information about the rest of the stock.
  with areas as (
    select * from naturecare_private.availability_places(array(
      select p.id from public.products p join public.product_categories c on c.id = p.category_id and c.active
        left join public.product_availability a on a.product_id = p.id
      where p.active and p.app_published and p.archived_at is null
        and (a.mode = 'manual' and a.state in ('out','unavailable')) is not true
    ),array[p_province],null)
  ), covered as (
    select product_id, case when bool_and(local_net > 0) then '{"scope":"all"}'::jsonb
      else jsonb_build_object('scope','areas','areas',jsonb_agg(jsonb_build_object('id',area_id,'name',area_name)
        order by area_name) filter(where local_net > 0)) end coverage
    from areas group by product_id having bool_or(local_net > 0)
  )
  select coalesce(jsonb_object_agg(product_id,coverage),'{}'::jsonb) into products from covered;
  return jsonb_build_object('checked_at',now(),'province_id',p_province,'province_name',province_name,'products',products);
end $$;

-- The older stock-only check reports physical availability before the
-- province-specific policy. Preserve the member/supervisor visibility split.
create or replace function public.marketer_stock_check(p_area uuid, p_items jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); wh uuid; result jsonb; s public.commerce_settings;
  low integer; items jsonb;
begin
  if member is null and naturecare_private.supervisor_storefront_user() is null then raise exception 'يتطلب عضوية فعالة'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'أضيفي من منتج إلى 100 منتج';
  end if;
  select * into s from public.commerce_settings where id;
  wh := naturecare_private.area_warehouse(p_area);
  if wh is null then
    return jsonb_build_object('covered',false,'items','[]'::jsonb,'any_short',false,
      'lead_days',s.stock_lead_days,'transit_hours',s.stock_transit_hours);
  end if;
  items := naturecare_private.availability_items(p_items);
  low := naturecare_private.inventory_threshold();
  with visible as materialized (
    select i.product_id, i.qty, p.name from jsonb_to_recordset(items) i(product_id uuid,qty integer)
      join public.products p on p.id = i.product_id and p.active and p.archived_at is null
      left join public.product_categories c on c.id = p.category_id
    where member is not null or (p.app_published and c.active)
  ), stock as (
    select v.*, b.pending, b.pending_orders, b.held_short, b.incoming, b.dispatched_at,
      greatest(0,b.on_hand - b.reserved) available
    from visible v join naturecare_private.availability_positions(array[wh],array(select product_id from visible)) b using(product_id)
  ), units as (
    select x.*, greatest(0,available - pending) free, greatest(0,qty - greatest(0,available - pending)) missing
    from stock x
  ), advice as (
    select u.*, incoming - held_short >= missing and dispatched_at is not null transit from units u
  )
  select coalesce(jsonb_agg(jsonb_build_object('product_id',product_id,'requested',qty,'name',name,
    'available',available,'pending',pending,'pending_orders',pending_orders,'free',free,'short',missing,
    'state',case when missing = 0 and free - qty > low then 'ok' when missing = 0 then 'tight' when available = 0 then 'out' else 'low' end,
    'incoming',incoming,'incoming_at',dispatched_at,
    'eta',case when missing > 0 then case when transit then greatest(now(),dispatched_at + make_interval(hours => s.stock_transit_hours))
      else now() + make_interval(days => s.stock_lead_days) end end,
    'eta_basis',case when missing > 0 then case when transit then 'transit' else 'lead' end end
  ) order by product_id),'[]'::jsonb) into result from advice;
  return jsonb_build_object('covered',true,'items',result,'any_short',exists (select 1 from jsonb_array_elements(result) x where (x->>'short')::int > 0),
    'lead_days',s.stock_lead_days,'transit_hours',s.stock_transit_hours,'checked_at',now());
end $$;
commit;
