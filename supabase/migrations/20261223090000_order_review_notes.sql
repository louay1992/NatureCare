-- The migration-reviewer's notes on 20261222195000 and 20261222200000 (23 December 2026, before they were applied):
--   1) admin_order_reconciliation read `balanced` false for a full return through the console's older path
--      (return_order) of an order whose delivery an offer waived. The waived delivery stays the company's
--      (20261207150000, rule 7): the customer gets back every piece she paid for, the captain gives back what he owed for
--      them (the products less the discount and the waived delivery), so her net is the fees less the waived delivery.
--      The cash check now takes the waived delivery off the fees for that case; every other case is unchanged.
--   2) customer_reorder_preview compares a line at the pieces a new order takes (at most 99 of a line, as the quote
--      takes them), so a line of an older order above 99 pieces no longer reads cheaper now than it was.
--   3) Its «could not price it now» refusal (REORDER) carries an error code (55000) like the file's other refusals.
-- Both functions keep their signatures, so their grants stay as they are.
--
-- To undo: run the two definitions again from 20261222195000 (admin_order_reconciliation) and 20261222200000
-- (customer_reorder_preview) with `create or replace`. No begin/commit: the chain test (catalogue-sync-compat) runs
-- every migration after 20261222100000 in one transaction, and the apply wraps each in one.

-- One order across the roles. `balanced` says whether the figures agree with each other:
--   - each share's net (earned on the delivery and by exchanges, less what returns reversed) is what the ledger owes
--     that person for the pieces kept (order_share_participants, or the lines of a purchase from the seller's balance);
--     the seller's part of an exchange wage is charged apart (`fees`) and stays out of this equality;
--   - the points kept are the points of the pieces kept, moved by exchanges;
--   - for a delivery order collected in cash, the customer's net is what the captain owes plus the delivery fee.
--     A shipping order is left out: the shipping company collects the total and keeps the fees, and what the captain
--     owes follows the console's price mode, so the two are shown (`carrier`, `captain`) but not equated.
create or replace function public.admin_order_reconciliation(p_order uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare o public.orders; pieces jsonb; shares jsonb; points jsonb; collected numeric; given_back numeric;
  fee_total numeric; balanced boolean; sold boolean; paid numeric; refunded numeric; whole boolean; shipping boolean;
  personal boolean; credited boolean; swaps integer; moved integer; swap_cash numeric; swap_fee numeric;
  seller_fee numeric;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل' using errcode = '42501'; end if;
  select * into o from public.orders where id = p_order;
  if o.id is null then raise exception 'ORDER' using errcode = '22023', detail = 'الطلب غير موجود.'; end if;
  -- Nothing is paid, sold or earned before the delivery: a cancelled or open order reads zero.
  sold := o.status in ('delivered','returned');
  whole := naturecare_private.order_returned_unmarked(o);
  shipping := o.fulfillment_type = 'shipping';
  personal := o.order_source = 'personal_wallet';
  paid := case when sold then o.total else 0 end;
  refunded := case when sold then naturecare_private.order_customer_returned(o) else 0 end;
  -- The shares are credited at the delivery; a shipping order's once its amount is on the captain.
  credited := sold and not whole and (not shipping or o.cod_state = 'settled');

  select pg_catalog.jsonb_build_object('sold', coalesce(sum(i.qty) filter (where sold), 0)::integer,
      'returned', coalesce(sum(case when whole then i.qty else coalesce(i.wallet_returned_qty, 0) end) filter (where sold), 0)::integer,
      'kept', coalesce(sum(case when whole then 0 else i.qty - coalesce(i.wallet_returned_qty, 0) end) filter (where sold), 0)::integer)
    into pieces from public.order_items i where i.order_id = o.id;

  -- The exchanges settled on the order: how many, the points they moved, and the captain's cash and wage for them.
  select count(*)::integer, coalesce(sum((r.terms ->> 'points_delta')::bigint), 0)::integer
    into swaps, moved from naturecare_private.exchange_receipts r where r.order_id = o.id;
  if o.membership_id is null then moved := 0; end if;
  select coalesce(sum(e.amount) filter (where e.kind = 'exchange_cash'), 0),
      -coalesce(sum(e.amount) filter (where e.kind = 'exchange_fee'), 0)
    into swap_cash, swap_fee
    from naturecare_private.custody_entries e join naturecare_private.exchange_receipts r on r.exchange_id = e.exchange_id
    where r.order_id = o.id and e.kind in ('exchange_cash','exchange_fee');

  -- The seller's points: earned on the delivery as the order's lines fixed them, moved by exchanges, what the lot still
  -- holds, and what the pieces kept should hold.
  select pg_catalog.jsonb_build_object('earned', e.earned, 'reversed', e.earned + moved - k.kept, 'kept', k.kept,
      'due', e.due + case when e.due_any then moved else 0 end)
    into points
    from (select coalesce(sum(i.qty * c.marketer_points) filter (where lot.order_id is not null), 0)::integer earned,
        coalesce(sum((i.qty - coalesce(i.wallet_returned_qty, 0)) * c.marketer_points)
          filter (where sold and not whole and o.membership_id is not null), 0)::integer due,
        sold and not whole and o.membership_id is not null due_any
      from public.order_items i join public.order_item_capital c on c.item_id = i.id
      left join lateral (select l.order_id from naturecare_private.marketer_point_lots l where l.order_id = o.id limit 1) lot on true
      where i.order_id = o.id) e
    cross join (select coalesce(sum(l.earned) filter (where l.reversed_at is null), 0)::integer kept
      from naturecare_private.marketer_point_lots l where l.order_id = o.id) k;

  -- Each role's share as the ledger holds it, and what the ledger owes it for the pieces kept.
  with ledger as (
    select l.role, l.user_id, count(*)::integer entries,
      coalesce(sum(l.amount) filter (where l.kind in ('order_profit','exchange_profit')), 0) earned,
      -coalesce(sum(l.amount) filter (where l.kind = 'order_return'), 0) reversed,
      -coalesce(sum(l.amount) filter (where l.kind = 'exchange_fee'), 0) fees
    from naturecare_private.ledger_entries l
    where l.order_id = o.id and l.kind in ('order_profit','exchange_profit','order_return','exchange_fee')
    group by l.role, l.user_id
  ), due as (
    select p.role, p.user_id who, round(p.amount, 2) amount
    from naturecare_private.order_share_participants(o.id) p where credited and not personal
    union all
    select s ->> 'role', (s ->> 'user_id')::uuid, round(sum((s ->> 'amount')::numeric * (i.qty - coalesce(i.wallet_returned_qty, 0))), 2)
    from public.order_items i join naturecare_private.personal_order_lines l on l.item_id = i.id
      cross join lateral pg_catalog.jsonb_array_elements(l.shares) s
    where i.order_id = o.id and credited and personal group by 1, 2
  ), side as (
    select coalesce(l.role, d.role) role, coalesce(l.user_id, d.who) user_id, coalesce(l.entries, 0) entries,
      coalesce(l.earned, 0) earned, coalesce(l.reversed, 0) reversed, coalesce(l.fees, 0) fees, coalesce(d.amount, 0) due
    from ledger l full join due d on d.role = l.role and d.who = l.user_id
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('role', role, 'user', user_id, 'entries', entries,
      'earned', earned, 'reversed', reversed, 'net', earned - reversed, 'fees', fees, 'due', due)
      order by pg_catalog.array_position(array['marketer','supervisor_sale','supervisor','team_deputy','manager','deputy'], role),
        role, user_id), '[]'::jsonb),
    coalesce(bool_and(earned - reversed = due), true), coalesce(sum(fees), 0)
    into shares, balanced, seller_fee from side where earned <> 0 or reversed <> 0 or fees <> 0 or due <> 0;

  -- What the captain owes for the order, from his custody: collected, less what returns gave back.
  select coalesce(sum(e.amount) filter (where e.kind = 'collection'), 0),
      -coalesce(sum(e.amount) filter (where e.kind in ('collection_adjust','collection_reversal')), 0)
    into collected, given_back from naturecare_private.custody_entries e where e.order_id = o.id;

  fee_total := o.delivery_fee + coalesce(o.collection_fee, 0);
  -- A full return through the older path refunds every piece at its price, and the captain gives back what he owed for
  -- them, which the waived delivery had lowered: the waived delivery stays the company's.
  balanced := balanced and (points ->> 'kept')::integer = (points ->> 'due')::integer
    and (not sold or shipping or personal or o.payment_method is distinct from 'cash'
      or paid - refunded = collected - given_back + fee_total
        - case when whole then coalesce(o.delivery_discount, 0) else 0 end);

  return pg_catalog.jsonb_build_object('order_no', o.order_no, 'status', o.status, 'channel', o.entry_channel,
    'customer', pg_catalog.jsonb_build_object('paid', paid, 'returned', refunded, 'net', paid - refunded),
    'points', points,
    'fees', pg_catalog.jsonb_build_object('area', o.delivery_fee - o.door_fee, 'door', o.door_fee, 'total', fee_total)
      || case when shipping then pg_catalog.jsonb_build_object('collection', coalesce(o.collection_fee, 0)) else '{}'::jsonb end,
    'carrier', case when shipping then pg_catalog.jsonb_build_object('collects', case when sold then coalesce(o.cod_amount, 0) else 0 end,
      'keeps', case when sold then fee_total else 0 end, 'state', o.cod_state) end,
    'captain', pg_catalog.jsonb_build_object('collected', collected, 'returned', given_back, 'owes', collected - given_back),
    'exchange', pg_catalog.jsonb_build_object('count', swaps, 'cash', swap_cash, 'fee', swap_fee, 'seller_fee', seller_fee,
      'points', moved),
    'pieces', pieces,
    'shares', shares, 'balanced', balanced);
end $$;

-- «أعد الطلب», as 20261222200000 with the notes above.
create or replace function public.customer_reorder_preview(p_order uuid, p_options jsonb default '{}'::jsonb)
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
  -- At most 99 of a line, as a new order takes them; the line's then-total follows the pieces compared.
  from (select y.product_id, least(y.qty, 99) qty, y.unit,
        case when y.qty > 99 then pg_catalog.round(y.total * 99 / y.qty, 2) else y.total end total
    from (select i.product_id, sum(i.qty - coalesce(i.wallet_returned_qty, 0))::integer qty, max(i.unit_price) unit,
        sum((i.qty - coalesce(i.wallet_returned_qty, 0)) * i.unit_price) total
      from public.order_items i
      where i.order_id = o.id and i.product_id is not null and i.unit_price > 0
        and coalesce(i.offer ->> 'role', '') not in ('free', 'gift')
      group by i.product_id
      having sum(i.qty - coalesce(i.wallet_returned_qty, 0)) > 0) y) x
    left join public.products p on p.id = x.product_id;
  if pg_catalog.jsonb_array_length(wanted) = 0 then
    return pg_catalog.jsonb_build_object('status', 'nothing', 'missing', '[]'::jsonb, 'area', place, 'store', store);
  end if;

  -- Priced as a new order would be. What cannot be ordered now leaves the request, named, and the rest is priced again.
  loop
    tries := tries + 1;
    if tries > 4 then raise exception 'REORDER' using errcode = '55000', detail = 'تعذّر تسعير الطلب الآن. أعد المحاولة بعد قليل.'; end if;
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
