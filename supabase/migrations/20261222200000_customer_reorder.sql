-- «أعد الطلب» (docs/customer-app-plan.ar.md, sections 4.3 and 5.1; phase 4; acceptance A25, its reorder part): one of
-- her orders, priced again today, shown to her before anything is created.
--
-- customer_reorder_preview(order, options) takes the pieces she paid for and kept (a piece she sent back is not bought
-- again by default), in the same quantities, to the
-- store her account follows now, for the order's area unless she names another one (options.area). A free piece of an
-- offer (role 'free' or 'gift', or a line at 0) is left out: it comes back only if an offer gives it today. A piece at
-- a lower price of a «third at a lower price» offer (role 'half') is a piece she paid for, so it counts in its line.
-- The pieces are priced by customer_quote_order in the same call, so every rule of a new order holds: today's profits,
-- today's offers (an ended campaign is never reused), the thresholds and the fees. The door delivery of the old order
-- is kept when the area still offers it.
--
-- Nothing is dropped or swapped quietly. A line the store no longer shows, or that her area's stock cannot cover now,
-- is named with its reason (not_in_store, unavailable, or short with the pieces there are) and left out of the quote,
-- and the rest is priced again without it. When nothing is left, the answer is `nothing`, with the reasons.
--
-- The answer: each line then and now (same, up, down, or missing), the area then and now, the totals then and now, the
-- store (and whether it is another one than the order's), the old order's recipient and address (hers already, to fill
-- her confirmation), and the fresh quote. No order is created: she confirms that
-- quote with customer_submit_order, as any other quote, and a price that moves before she does shows her before and
-- after again there. Statuses: ok, nothing, not_found (not her order: exactly as customer_order_view), not_linked (her
-- account follows no store), paused or closed (her store), area_unserved (nobody delivers to the area now),
-- intake_paused (new customer orders paused, everywhere or in the area), and the quote's own refusals
-- (needs_order_profit, without the seller's shortage). Only her last quote of a preview is kept.
--
-- To undo: drop the two functions below; nothing else is created or changed. No begin/commit: the chain test
-- (catalogue-sync-compat) runs every migration after 20261222100000 in one transaction, and the apply wraps each in one.

-- An area as she reads it.
create function naturecare_private.customer_reorder_place(p_area uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('id', a.id, 'name', a.name, 'province_id', p.id, 'province', p.name)
  from public.delivery_areas a join public.delivery_provinces p on p.id = a.province_id where a.id = p_area
$$;

create function public.customer_reorder_preview(p_order uuid, p_options jsonb default '{}'::jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.customer_required();
  options jsonb := coalesce(p_options, '{}'::jsonb);
  o public.orders; cs public.commerce_settings; cfg public.customer_app_settings; then_store uuid; now_store uuid; shown jsonb; store jsonb;
  area uuid; province uuid; place jsonb; mode text := 'street'; door jsonb; quote_options jsonb;
  wanted jsonb; w jsonb; a jsonb; gone jsonb := '{}'::jsonb; items jsonb; q jsonb; previous uuid; more boolean; tries integer := 0;
  sku text; now_unit numeric; now_total numeric; change text; line jsonb; lines jsonb := '[]'::jsonb; missing jsonb := '[]'::jsonb;
begin
  if p_order is null then raise exception 'ORDER' using errcode = '22023', detail = 'رقم الطلب مطلوب.'; end if;
  if pg_catalog.jsonb_typeof(options) <> 'object' then
    raise exception 'OPTIONS' using errcode = '22023', detail = 'خيارات إعادة الطلب غير صالحة.';
  end if;
  select * into o from public.orders where id = p_order and customer_account_id = me and entry_channel = 'customer';
  if o.id is null then return '{"status":"not_found"}'::jsonb; end if;

  -- Her store now, and the one that took the order.
  now_store := naturecare_private.customer_link_store(me);
  if now_store is null then return '{"status":"not_linked"}'::jsonb; end if;
  select q0.store_id into then_store from public.customer_order_contacts k join public.customer_quotes q0 on q0.id = k.quote_id
    where k.order_id = o.id;
  shown := naturecare_private.store_public(now_store);
  store := pg_catalog.jsonb_build_object('name', shown ->> 'display_name', 'code', shown ->> 'code',
    'changed', then_store is distinct from now_store,
    'then_name', (select s.display_name from public.seller_stores s where s.id = then_store));
  if shown is null or shown ->> 'status' <> 'open' then
    return pg_catalog.jsonb_build_object('status', coalesce(shown ->> 'status', 'closed'), 'store', store);
  end if;

  -- Where it goes: the order's area, or the one she names now.
  if nullif(options ->> 'area', '') is not null then
    if (options ->> 'area') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
      or not exists (select 1 from public.delivery_areas d where d.id = (options ->> 'area')::uuid and d.active) then
      raise exception 'AREA' using errcode = '22023', detail = 'اختر منطقة من القائمة.';
    end if;
    area := (options ->> 'area')::uuid;
  else
    area := o.area_id;
  end if;
  place := pg_catalog.jsonb_build_object('then', naturecare_private.customer_reorder_place(o.area_id),
    'now', naturecare_private.customer_reorder_place(area), 'changed', area is distinct from o.area_id);
  if area is null or not naturecare_private.area_served(area) then
    return pg_catalog.jsonb_build_object('status', 'area_unserved', 'area', place, 'store', store);
  end if;
  province := (place -> 'now' ->> 'province_id')::uuid;
  -- New customer orders paused, everywhere or in this area: nothing to confirm, so nothing is priced or kept (tracking,
  -- delivery and returns go on, as customer_submit_order says).
  select * into cfg from public.customer_app_settings where id;
  if cfg.intake_paused or area = any(cfg.paused_areas) then
    return pg_catalog.jsonb_build_object('status', 'intake_paused', 'area', place, 'store', store);
  end if;

  -- Door delivery again when the area still offers it and the old door address is whole.
  select * into cs from public.commerce_settings where id;
  door := o.door_address;
  if o.delivery_mode = 'door' and coalesce(cs.door_delivery_enabled, false)
    and exists (select 1 from public.delivery_areas d where d.id = area and coalesce(d.fulfillment_mode, 'delivery') <> 'shipping')
    and pg_catalog.jsonb_typeof(door) = 'object' and char_length(pg_catalog.btrim(coalesce(door ->> 'street', ''))) >= 3
    and nullif(pg_catalog.btrim(coalesce(door ->> 'building', '')), '') is not null
    and nullif(pg_catalog.btrim(coalesce(door ->> 'floor', '')), '') is not null then
    mode := 'door';
  end if;
  quote_options := pg_catalog.jsonb_build_object('delivery_mode', mode, 'payment_method', 'cash')
    || case when mode = 'door' then pg_catalog.jsonb_build_object('door_address', door) else '{}'::jsonb end;

  -- The pieces she paid for, one line per product (or option), as her store sells them: a product of a family is its
  -- family's card with the option chosen.
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'sku', x.product_id, 'product_id', coalesce(p.family_id, x.product_id),
      'option_id', case when p.option_value is not null then p.id end,
      'name', p.name, 'image', (select coalesce(v.thumb_url, v.url) from public.product_media v where v.product_id = x.product_id
        and v.kind = 'image' order by (v.role = 'card') desc, v.position, v.id limit 1),
      'qty', x.qty, 'then_unit_price', x.unit, 'then_line_total', x.total)) order by p.name, x.product_id), '[]'::jsonb)
    into wanted
  from (select i.product_id, sum(i.qty - coalesce(i.wallet_returned_qty, 0))::integer qty, max(i.unit_price) unit,
        sum((i.qty - coalesce(i.wallet_returned_qty, 0)) * i.unit_price) total
      from public.order_items i
      where i.order_id = o.id and i.product_id is not null and i.unit_price > 0
        and coalesce(i.offer ->> 'role', '') not in ('free', 'gift')
      group by i.product_id
      having sum(i.qty - coalesce(i.wallet_returned_qty, 0)) > 0) x
    left join public.products p on p.id = x.product_id;
  if pg_catalog.jsonb_array_length(wanted) = 0 then
    return pg_catalog.jsonb_build_object('status', 'nothing', 'missing', '[]'::jsonb, 'area', place, 'store', store);
  end if;

  -- Priced as a new order would be. What cannot be ordered now leaves the request, named, and the rest is priced again.
  loop
    tries := tries + 1;
    if tries > 4 then raise exception 'REORDER' using detail = 'تعذّر تسعير الطلب الآن. أعد المحاولة بعد قليل.'; end if;
    select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('product_id', e -> 'product_id',
        'option_id', e -> 'option_id', 'qty', least((e ->> 'qty')::integer, 99)))), '[]'::jsonb)
      into items from pg_catalog.jsonb_array_elements(wanted) e where not gone ? (e ->> 'sku');
    if pg_catalog.jsonb_array_length(items) = 0 then q := null; exit; end if;
    q := public.customer_quote_order(shown ->> 'code', province, area, items, quote_options);
    if previous is not null then delete from public.customer_quotes where id = previous and customer_id = me; previous := null; end if;
    if q ->> 'status' = 'unavailable' then
      for a in select value from pg_catalog.jsonb_array_elements(q -> 'lines') loop
        gone := gone || pg_catalog.jsonb_build_object(coalesce(a ->> 'option_id', a ->> 'product_id'),
          pg_catalog.jsonb_build_object('reason', 'not_in_store'));
      end loop;
      continue;
    end if;
    if q ->> 'status' <> 'ok' then
      -- The quote's own refusal, without the seller's figures (a needs_order_profit shortage is hers, not the customer's),
      -- and with what was already left out.
      select coalesce(pg_catalog.jsonb_agg((e - 'sku') || pg_catalog.jsonb_build_object('change', 'missing') || (gone -> (e ->> 'sku'))), '[]'::jsonb)
        into missing from pg_catalog.jsonb_array_elements(wanted) e where gone ? (e ->> 'sku');
      return (q - 'status' - 'shortage') || pg_catalog.jsonb_build_object('status', q ->> 'status', 'missing', missing, 'area', place, 'store', store);
    end if;
    more := false;
    for a in select value from pg_catalog.jsonb_array_elements(q -> 'availability') loop
      if a ->> 'state' in ('unavailable', 'blocked', 'hidden', 'no_coverage') and not gone ? (a ->> 'product_id')
        and exists (select 1 from pg_catalog.jsonb_array_elements(wanted) e where e ->> 'sku' = a ->> 'product_id') then
        gone := gone || pg_catalog.jsonb_build_object(a ->> 'product_id',
          case when a ->> 'state' = 'unavailable' and coalesce((a ->> 'short')::integer, 0) between 1 and (a ->> 'qty')::integer - 1
            then pg_catalog.jsonb_build_object('reason', 'short', 'available', (a ->> 'qty')::integer - (a ->> 'short')::integer)
            else pg_catalog.jsonb_build_object('reason', 'unavailable') end);
        more := true;
      end if;
    end loop;
    if not more then exit; end if;
    previous := (q -> 'quote' ->> 'id')::uuid;
  end loop;
  if previous is not null then delete from public.customer_quotes where id = previous and customer_id = me; end if;

  -- Line by line, then and now.
  for w in select value from pg_catalog.jsonb_array_elements(wanted) loop
    sku := w ->> 'sku';
    now_unit := null; now_total := null;
    if q is not null and not gone ? sku then
      select max((l ->> 'unit_price')::numeric), sum((l ->> 'line_total')::numeric) into now_unit, now_total
        from pg_catalog.jsonb_array_elements(q -> 'lines') l
        where l ->> 'product_id' = sku and not coalesce((l ->> 'free')::boolean, false);
    end if;
    if now_total is null then
      line := (w - 'sku') || pg_catalog.jsonb_build_object('change', 'missing')
        || coalesce(gone -> sku, pg_catalog.jsonb_build_object('reason', 'not_in_store'));
      missing := missing || pg_catalog.jsonb_build_array(line);
    else
      change := case when now_total > (w ->> 'then_line_total')::numeric then 'up'
        when now_total < (w ->> 'then_line_total')::numeric then 'down' else 'same' end;
      line := (w - 'sku') || pg_catalog.jsonb_build_object('now_unit_price', now_unit, 'now_line_total', now_total, 'change', change);
    end if;
    lines := lines || pg_catalog.jsonb_build_array(line);
  end loop;
  if q is null then
    return pg_catalog.jsonb_build_object('status', 'nothing', 'missing', missing, 'area', place, 'store', store);
  end if;

  return pg_catalog.jsonb_build_object('status', 'ok', 'order', pg_catalog.jsonb_build_object('order_no', o.order_no, 'created_at', o.created_at),
    'lines', lines, 'missing', missing, 'area', place, 'store', store,
    'delivery', pg_catalog.jsonb_build_object('then', coalesce(o.delivery_mode, 'street'), 'now', mode),
    'totals', pg_catalog.jsonb_build_object(
      'then_total', o.total, 'now_total', (q ->> 'total')::numeric,
      'then_items', o.items_total - coalesce(o.discount, 0), 'now_items', (q ->> 'items_total')::numeric - coalesce((q ->> 'discount')::numeric, 0),
      'then_delivery', o.total - o.items_total + coalesce(o.discount, 0),
      'now_delivery', (q ->> 'total')::numeric - (q ->> 'items_total')::numeric + coalesce((q ->> 'discount')::numeric, 0)),
    'request', pg_catalog.jsonb_build_object('province', province, 'area', area, 'items', items, 'options', quote_options),
    -- Who received the old order and where, to fill her confirmation (she may change any of it there).
    'contact', pg_catalog.jsonb_build_object('name', o.customer_name, 'phone', o.customer_phone, 'address', o.customer_address,
      'contact_phone', (select k.contact_phone from public.customer_order_contacts k where k.order_id = o.id)),
    'quote', q);
end $$;

revoke all on function naturecare_private.customer_reorder_place(uuid) from public, anon, authenticated;
revoke all on function public.customer_reorder_preview(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.customer_reorder_preview(uuid, jsonb) to authenticated, service_role;

notify pgrst, 'reload schema';
