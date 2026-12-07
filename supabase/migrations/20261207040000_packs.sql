-- Louay, 2026-12-07 (docs/offers-variants-plan.ar.md, phase 4): packs that open.
-- The owner's rules: a box of sachets sells whole or by the sachet, and the marketer may sell by the sachet; opened
-- sachets return to a box when a whole box's worth is in one warehouse and free; the captain's stock section opens and
-- assembles with a clear preview; every opening and assembly is a stock movement in the trace.
-- The sachet is its own product (its own price, stock and barcode) linked to its box with the number of sachets in it.
-- When stock is reserved for an order of sachets and the warehouse lacks free opened sachets, enough boxes open in the
-- same transaction, before the usual check. Locks: lock_stock now takes each sachet's box in the same sorted pass, so a
-- box is always locked in order with the sachets that may open it.
begin;
set local lock_timeout = '5s';

alter table public.products
  add column pack_of uuid references public.products(id),
  add column pack_size integer constraint products_pack_size check (pack_size is null or pack_size between 2 and 1000);
alter table public.products add constraint products_pack_shape check ((pack_of is null) = (pack_size is null));
alter table public.products add constraint products_pack_not_self check (pack_of is distinct from id);
create unique index products_one_sachet_per_box on public.products(pack_of) where pack_of is not null;

-- Openings and assemblies are movements of their own kind, never 'sale' (returns find an order's warehouse from its sale).
alter table public.stock_movements drop constraint stock_movements_kind_check;
alter table public.stock_movements add constraint stock_movements_kind_check
  check (kind in ('invoice', 'sale', 'return', 'adjust', 'transfer_in', 'transfer_out', 'unpack', 'pack'));

create or replace function public.lock_stock(p_warehouses uuid[], p_products uuid[])
returns void language plpgsql security definer set search_path = public as $$
declare r record;
begin
 for r in select distinct w, p from unnest(p_warehouses) w
          cross join (select unnest(p_products) p union select pr.pack_of from products pr where pr.id = any(p_products) and pr.pack_of is not null) x
          where w is not null and p is not null order by w, p loop
  perform pg_advisory_xact_lock(hashtextextended('delivery-stock:'||r.w::text||':'||r.p::text,0));
  perform 1 from stock where warehouse_id = r.w and product_id = r.p for update;
 end loop;
end $$;

-- Free units of a product in a warehouse (on hand less every reservation, or all but one order's).
create function naturecare_private.free_units(p_warehouse uuid, p_product uuid, p_except uuid default null) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((select qty from public.stock where warehouse_id = p_warehouse and product_id = p_product), 0)
    - coalesce((select sum(qty) from public.stock_reservations where warehouse_id = p_warehouse and product_id = p_product
        and order_id is distinct from p_except), 0)
$$;

-- Sachets a warehouse could open from its free boxes.
create function naturecare_private.openable_units(p_warehouse uuid, p_product uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce((select greatest(0, naturecare_private.free_units(p_warehouse, p.pack_of)) * p.pack_size
    from public.products p where p.id = p_product and p.pack_of is not null), 0)
$$;

-- Opens (p_boxes > 0) or assembles (p_boxes < 0) boxes of a sachet in a warehouse. The caller holds the stock locks and
-- has checked what is free. Stock changes first, then each movement reads its before and after.
create function naturecare_private.pack_move(p_warehouse uuid, p_sachet uuid, p_boxes integer, p_order uuid, p_note text) returns void
language plpgsql security definer set search_path = '' as $$
declare s public.products; k integer := abs(p_boxes); kind text := case when p_boxes > 0 then 'unpack' else 'pack' end;
begin
  select * into s from public.products where id = p_sachet;
  if s.pack_of is null or p_boxes = 0 then return; end if;
  if p_boxes > 0 then
    update public.stock set qty = qty - k where warehouse_id = p_warehouse and product_id = s.pack_of;
    if not found then raise exception 'لا علب في المستودع'; end if;
    insert into public.stock(warehouse_id, product_id, qty) values (p_warehouse, p_sachet, k * s.pack_size)
      on conflict (warehouse_id, product_id) do update set qty = public.stock.qty + excluded.qty;
    insert into public.stock_movements(warehouse_id, product_id, qty, kind, order_id, note) values
      (p_warehouse, s.pack_of, -k, kind, p_order, p_note), (p_warehouse, p_sachet, k * s.pack_size, kind, p_order, p_note);
  else
    update public.stock set qty = qty - k * s.pack_size where warehouse_id = p_warehouse and product_id = p_sachet;
    if not found then raise exception 'لا ظروف مفتوحة في المستودع'; end if;
    insert into public.stock(warehouse_id, product_id, qty) values (p_warehouse, s.pack_of, k)
      on conflict (warehouse_id, product_id) do update set qty = public.stock.qty + excluded.qty;
    insert into public.stock_movements(warehouse_id, product_id, qty, kind, order_id, note) values
      (p_warehouse, p_sachet, -k * s.pack_size, kind, p_order, p_note), (p_warehouse, s.pack_of, k, kind, p_order, p_note);
  end if;
end $$;

-- Before stock is reserved or taken for an order: opens just enough boxes for the sachets it needs, when the boxes are
-- there. Otherwise it opens nothing and the caller reports the shortage as before. Returns the boxes opened.
create function naturecare_private.open_packs(p_warehouse uuid, p_product uuid, p_need integer, p_except uuid, p_order uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare s public.products; free bigint; k integer; ono text;
begin
  select * into s from public.products where id = p_product;
  if s.pack_of is null or p_warehouse is null or coalesce(p_need, 0) <= 0 then return 0; end if;
  perform public.lock_stock(array[p_warehouse], array[p_product]);
  free := naturecare_private.free_units(p_warehouse, p_product, p_except);
  if free >= p_need then return 0; end if;
  k := ceil((p_need - greatest(free, 0))::numeric / s.pack_size);
  if naturecare_private.free_units(p_warehouse, s.pack_of) < k then return 0; end if;
  select order_no::text into ono from public.orders where id = p_order;
  perform naturecare_private.pack_move(p_warehouse, p_product, k, p_order,
    case when ono is null then 'فتح علبة تلقائياً' else 'فتح علبة تلقائياً للطلب #' || ono end);
  return k;
end $$;

-- Orders reserved when delivery starts (marketer orders and personal balance purchases): this trigger fires before the
-- reservation triggers (names sort first) and opens boxes in the captain's warehouse.
create function naturecare_private.order_open_packs() returns trigger
language plpgsql security definer set search_path = '' as $$
declare wh uuid; need record;
begin
  if new.status = 'in_delivery' and old.status is distinct from 'in_delivery' and old.order_source in ('marketer_app', 'personal_wallet')
    and not exists(select 1 from public.stock_reservations where order_id = old.id)
    and exists(select 1 from public.order_items i join public.products p on p.id = i.product_id where i.order_id = old.id and p.pack_of is not null) then
    select warehouse_id into wh from public.captains where id = new.captain_id and active;
    if wh is null then return new; end if;
    perform public.lock_stock(array[wh], array(select product_id from public.order_items where order_id = old.id));
    for need in select i.product_id, sum(i.qty)::integer qty from public.order_items i join public.products p on p.id = i.product_id
        where i.order_id = old.id and p.pack_of is not null group by i.product_id order by i.product_id loop
      perform naturecare_private.open_packs(wh, need.product_id, need.qty, old.id, old.id);
    end loop;
  end if;
  return new;
end $$;
create trigger aa_open_packs before update of status on public.orders
  for each row execute function naturecare_private.order_open_packs();

-- The other places that take stock open boxes the same way, just before their own check.
create function naturecare_private.packs_patch(p_function regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(p_function);
begin
  if position(p_from in d) = 0 then raise exception 'packs: % does not contain the expected text', p_function; end if;
  if position(p_from in substr(d, position(p_from in d) + 1)) > 0 then raise exception 'packs: % holds the text twice', p_function; end if;
  execute replace(d, p_from, p_to);
end $$;

-- The captain's private sale.
select naturecare_private.packs_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$  select coalesce(s.qty,0)-coalesce((select sum(r.qty) from public.stock_reservations r where r.warehouse_id=cap.warehouse_id and r.product_id=pr.id),0)$x$,
$x$  perform naturecare_private.open_packs(cap.warehouse_id, pr.id, it.qty::int, null, oid);
  select coalesce(s.qty,0)-coalesce((select sum(r.qty) from public.stock_reservations r where r.warehouse_id=cap.warehouse_id and r.product_id=pr.id),0)$x$);
-- Edits of a reserved order.
select naturecare_private.packs_patch('naturecare_private.sync_order_reservation(uuid)'::regprocedure,
$x$  select coalesce(sum(qty),0) into others from public.stock_reservations where warehouse_id=wh and product_id=need.product_id and order_id is distinct from p_order;$x$,
$x$  perform naturecare_private.open_packs(wh, need.product_id, need.qty, p_order, p_order);
  select coalesce(sum(qty),0) into others from public.stock_reservations where warehouse_id=wh and product_id=need.product_id and order_id is distinct from p_order;$x$);
-- Direct administration orders, which take stock at delivery without a reservation.
select naturecare_private.packs_patch('naturecare_private.deliver_order(uuid,text)'::regprocedure,
$x$
  for r in
    select p.name, need.qty as needed, coalesce(s.qty, 0) as available$x$,
$x$
  for r in select product_id, sum(qty)::int q from order_items where order_id = p_order group by product_id loop
    perform naturecare_private.open_packs(wh, r.product_id, r.q, null, p_order);
  end loop;
  for r in
    select p.name, need.qty as needed, coalesce(s.qty, 0) as available$x$);
drop function naturecare_private.packs_patch(regprocedure, text, text);

-- Availability counts the sachets a warehouse could open: stock holds, the marketer's stock check and the captain's sale
-- list would otherwise report a shortage that opening a box removes.
alter function naturecare_private.stock_position(uuid, uuid, timestamptz, uuid) rename to stock_position_before_packs;
create function naturecare_private.stock_position(p_warehouse uuid, p_product uuid, p_before_created timestamptz default null,
  p_before_id uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select x || jsonb_build_object('on_hand', (x ->> 'on_hand')::bigint + o, 'openable', o)
  from (select naturecare_private.stock_position_before_packs(p_warehouse, p_product, p_before_created, p_before_id) x,
    naturecare_private.openable_units(p_warehouse, p_product) o) s
$$;

alter function public.captain_catalog(uuid) rename to captain_catalog_before_packs;
revoke all on function public.captain_catalog_before_packs(uuid) from public, anon, authenticated;
create function public.captain_catalog(p_order uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.captain_catalog_before_packs(p_order); wh uuid;
begin
  select warehouse_id into wh from public.captains where id = public.my_captain_id();
  return doc || jsonb_build_object('products', coalesce((select jsonb_agg(case when pr.pack_of is null then p
      else p || jsonb_build_object('available', (p ->> 'available')::bigint + naturecare_private.openable_units(wh, pr.id),
        'pack', jsonb_build_object('box_id', pr.pack_of, 'size', pr.pack_size)) end order by e.ord)
    from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) with ordinality e(p, ord)
      left join public.products pr on pr.id = (p ->> 'id')::uuid), '[]'::jsonb));
end $$;

-- A box and its sachets as one pair in a warehouse.
create function naturecare_private.pack_state(p_warehouse uuid, p_sachet uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('warehouse_id', p_warehouse, 'size', s.pack_size,
    'box', jsonb_build_object('id', b.id, 'name', b.name,
      'on_hand', coalesce((select qty from public.stock where warehouse_id = p_warehouse and product_id = b.id), 0),
      'free', greatest(0, naturecare_private.free_units(p_warehouse, b.id))),
    'sachet', jsonb_build_object('id', s.id, 'name', s.name,
      'on_hand', coalesce((select qty from public.stock where warehouse_id = p_warehouse and product_id = s.id), 0),
      'free', greatest(0, naturecare_private.free_units(p_warehouse, s.id))),
    'can_open', greatest(0, naturecare_private.free_units(p_warehouse, b.id)),
    'can_assemble', greatest(0, naturecare_private.free_units(p_warehouse, s.id)) / s.pack_size)
  from public.products s join public.products b on b.id = s.pack_of where s.id = p_sachet
$$;

-- The pair a product belongs to: the product itself when it is a sachet, its sachet when it is a box.
create function naturecare_private.pack_sachet(p_product uuid) returns uuid
language sql stable security definer set search_path = '' as $$
  select coalesce((select id from public.products where id = p_product and pack_of is not null),
    (select id from public.products where pack_of = p_product))
$$;

-- Stock lists say which rows are boxes and which are sachets, with the pair's numbers.
create function naturecare_private.with_pack_rows(p_doc jsonb, p_warehouse uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select p_doc || jsonb_build_object('rows', coalesce((select jsonb_agg(case when k.sachet is null then r
      else r || jsonb_build_object('pack', naturecare_private.pack_state(p_warehouse, k.sachet)
        || jsonb_build_object('role', case when k.sachet = (r ->> 'product_id')::uuid then 'sachet' else 'box' end)) end order by e.ord)
    from jsonb_array_elements(coalesce(p_doc -> 'rows', '[]'::jsonb)) with ordinality e(r, ord)
      cross join lateral (select naturecare_private.pack_sachet((r ->> 'product_id')::uuid) sachet) k), '[]'::jsonb))
$$;

alter function public.captain_stock_page(jsonb, integer) rename to captain_stock_page_before_packs;
revoke all on function public.captain_stock_page_before_packs(jsonb, integer) from public, anon, authenticated;
create function public.captain_stock_page(p_filters jsonb default '{}'::jsonb, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.captain_stock_page_before_packs(p_filters, p_offset);
begin
  return naturecare_private.with_pack_rows(doc, (select warehouse_id from public.captains where id = public.my_captain_id()));
end $$;

alter function public.admin_inventory_page(uuid, text, uuid, text, text, integer, integer) rename to admin_inventory_page_before_packs;
revoke all on function public.admin_inventory_page_before_packs(uuid, text, uuid, text, text, integer, integer) from public, anon, authenticated;
create function public.admin_inventory_page(p_warehouse uuid, p_search text default '', p_category uuid default null,
  p_state text default 'all', p_sort text default 'name', p_offset integer default 0, p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  return naturecare_private.with_pack_rows(
    public.admin_inventory_page_before_packs(p_warehouse, p_search, p_category, p_state, p_sort, p_offset, p_limit), p_warehouse);
end $$;

-- Opening or assembling by hand, in one warehouse.
create function naturecare_private.pack_action(p_warehouse uuid, p_product uuid, p_action text, p_boxes integer, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare sachet uuid := naturecare_private.pack_sachet(p_product); s public.products; free bigint;
begin
  if sachet is null then raise exception 'هذا المنتج ليس علبة ظروف ولا ظرفاً من علبة'; end if;
  if p_action not in ('open', 'assemble') then raise exception 'إجراء غير معروف على العلب'; end if;
  if p_boxes is null or p_boxes not between 1 and 1000 then raise exception 'عدد العلب من 1 إلى 1000'; end if;
  select * into s from public.products where id = sachet;
  perform public.lock_stock(array[p_warehouse], array[sachet]);
  if p_action = 'open' then
    free := naturecare_private.free_units(p_warehouse, s.pack_of);
    if free < p_boxes then raise exception 'العلب المغلقة المتاحة % فقط', greatest(free, 0); end if;
    perform naturecare_private.pack_move(p_warehouse, sachet, p_boxes, null, coalesce(p_note, 'تفكيك'));
  else
    free := naturecare_private.free_units(p_warehouse, sachet);
    if free < p_boxes::bigint * s.pack_size then
      raise exception 'الظروف المفتوحة المتاحة % فقط، والعلبة تحتاج % ظروف', greatest(free, 0), s.pack_size;
    end if;
    perform naturecare_private.pack_move(p_warehouse, sachet, -p_boxes, null, coalesce(p_note, 'تجميع'));
  end if;
  return naturecare_private.pack_state(p_warehouse, sachet);
end $$;

create function public.captain_pack_state(p_product uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare wh uuid; sachet uuid := naturecare_private.pack_sachet(p_product);
begin
  select warehouse_id into wh from public.captains where id = public.my_captain_id() and active;
  if wh is null then raise exception 'غير مسموح'; end if;
  if sachet is null then raise exception 'هذا المنتج ليس علبة ظروف ولا ظرفاً من علبة'; end if;
  return naturecare_private.pack_state(wh, sachet);
end $$;

create function public.captain_pack_action(p_product uuid, p_action text, p_boxes integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare wh uuid;
begin
  select warehouse_id into wh from public.captains where id = public.my_captain_id() and active;
  if wh is null then raise exception 'اربط حسابك بمستودع فعال أولًا'; end if;
  return naturecare_private.pack_action(wh, p_product, p_action, p_boxes, null);
end $$;

create function public.admin_pack_action(p_warehouse uuid, p_product uuid, p_action text, p_boxes integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح: المخزون للإدارة'; end if;
  if not exists(select 1 from public.warehouses where id = p_warehouse) then raise exception 'المستودع غير موجود'; end if;
  return naturecare_private.pack_action(p_warehouse, p_product, p_action, p_boxes,
    case p_action when 'open' then 'تفكيك من الإدارة' when 'assemble' then 'تجميع من الإدارة' end);
end $$;

-- Links a sachet to its box and the number of sachets in it; an empty box_id removes the link.
create function public.admin_save_product_pack(p_sachet uuid, p jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.products; b public.products; box uuid; n integer;
begin
  if not public.is_admin() then raise exception 'غير مسموح: الكتالوج للإدارة'; end if;
  perform pg_advisory_xact_lock(61371, 1);
  select * into s from public.products where id = p_sachet for update;
  if s.id is null then raise exception 'المنتج غير موجود'; end if;
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'قيمة غير صالحة في ربط العلبة'; end if;
  begin
    box := nullif(p ->> 'box_id', '')::uuid; n := nullif(p ->> 'size', '')::integer;
  exception when others then raise exception 'قيمة غير صالحة في ربط العلبة';
  end;
  if box is null then
    update public.products set pack_of = null, pack_size = null where id = s.id;
    return jsonb_build_object('sachet_id', s.id, 'box_id', null, 'size', null);
  end if;
  select * into b from public.products where id = box for update;
  if b.id is null or b.archived_at is not null then raise exception 'اختر علبة من المنتجات المتاحة'; end if;
  if s.archived_at is not null then raise exception 'المنتج المؤرشف لا يُربط بعلبة'; end if;
  if b.id = s.id then raise exception 'الظرف والعلبة منتجان مختلفان'; end if;
  if b.pack_of is not null then raise exception 'العلبة «%» ظرف من علبة أخرى', b.name; end if;
  if exists(select 1 from public.products where pack_of = s.id) then raise exception '«%» علبة لظروف أخرى، فلا يكون ظرفاً', s.name; end if;
  if exists(select 1 from public.products where pack_of = b.id and id <> s.id) then raise exception 'العلبة «%» مربوطة بظرف آخر', b.name; end if;
  if n is null or n not between 2 and 1000 then raise exception 'عدد الظروف في العلبة من 2 إلى 1000'; end if;
  update public.products set pack_of = b.id, pack_size = n where id = s.id;
  return jsonb_build_object('sachet_id', s.id, 'sachet_name', s.name, 'box_id', b.id, 'box_name', b.name, 'size', n);
end $$;

revoke all on function naturecare_private.free_units(uuid, uuid, uuid), naturecare_private.openable_units(uuid, uuid),
  naturecare_private.pack_move(uuid, uuid, integer, uuid, text), naturecare_private.open_packs(uuid, uuid, integer, uuid, uuid),
  naturecare_private.order_open_packs(), naturecare_private.stock_position(uuid, uuid, timestamptz, uuid),
  naturecare_private.pack_state(uuid, uuid), naturecare_private.pack_sachet(uuid), naturecare_private.with_pack_rows(jsonb, uuid),
  naturecare_private.pack_action(uuid, uuid, text, integer, text) from public, anon, authenticated;
revoke all on function public.captain_catalog(uuid), public.captain_stock_page(jsonb, integer),
  public.admin_inventory_page(uuid, text, uuid, text, text, integer, integer), public.captain_pack_state(uuid),
  public.captain_pack_action(uuid, text, integer), public.admin_pack_action(uuid, uuid, text, integer),
  public.admin_save_product_pack(uuid, jsonb) from public, anon;
grant execute on function public.captain_catalog(uuid), public.captain_stock_page(jsonb, integer),
  public.admin_inventory_page(uuid, text, uuid, text, text, integer, integer), public.captain_pack_state(uuid),
  public.captain_pack_action(uuid, text, integer), public.admin_pack_action(uuid, uuid, text, integer),
  public.admin_save_product_pack(uuid, jsonb) to authenticated;

do $section$
begin
  if to_regclass('naturecare_private.console_rpc_access') is null then return; end if;
  insert into naturecare_private.console_rpc_access(rpc, section, write_required) values
    ('admin_save_product_pack', 'catalogue', true), ('admin_pack_action', 'stock', true);
end $section$;

notify pgrst, 'reload schema';
commit;
