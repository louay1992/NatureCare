-- The customer app, phase 3 step 4 (docs/customer-app-plan.ar.md §5.2.1; the owner's ق16, ق19, ق20; acceptance A07):
-- the offers a seller published in her store reach the customer's quote and order, out of her own profit.
--
--   discount  her profit on each piece is lower by the discount, so the customer pays her store's offer price and the
--             snapshot keeps the profit she is left with. The company, the supervisor and the captain are untouched.
--   bundle    1+1, 2+1, 3+1 of one product: for every `buy_qty` pieces the customer pays, one more piece comes free.
--   gift      for every `buy_qty` pieces, one piece of another product comes free.
-- A free piece is its own order line at 0 for the customer, marked as a free piece of that offer (role 'free', with the
-- product it comes with), so the rules that already hold for free pieces hold for it: no points (ق19), no share for the
-- manager or deputy, returned whole with the pieces it came with, and counted for stock. Its company price (her own price
-- for it, after NatureCare's offer) comes out of her profit in the same order (ق20): the line's snapshot carries that
-- price as a negative profit, so what she earns from the order is her profit on the paid pieces less the free pieces.
-- When the order does not leave her that much, it is refused with the shortage, at the quote and again at confirmation,
-- and no order is written. Her offers never touch her points on the pieces she sells (ق19).
--
-- A customer order's price is the one its customer agreed to: a price-change request on it is refused.

-- 1. No price-change request on an order its customer confirmed.
create function naturecare_private.refuse_customer_price_request() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if exists (select 1 from public.orders o where o.id = new.order_id and o.entry_channel = 'customer') then
    raise exception 'سعر هذا الطلب أكّده الزبون؛ لا يُعدَّل بطلب تغيير سعر.';
  end if;
  return new;
end $$;
create trigger nc_refuse_customer_price_request before insert on public.price_requests
  for each row execute function naturecare_private.refuse_customer_price_request();

-- 2. Her cart as quote lines, with her published offers: a discount lowers the line's profit; a bundle or a gift adds
-- the free pieces it gives as an instruction (seller_free) that the customer quote turns into their own lines.
create or replace function naturecare_private.customer_quote_items(p_store uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sc public.seller_showcases; s public.seller_stores; lines jsonb; hidden jsonb; live jsonb := '{}'; l jsonb; sku jsonb; o jsonb; offers jsonb := '{}';
  cart jsonb := naturecare_private.customer_cart_items(p_items); items jsonb := '[]'; missing jsonb := '[]'; sku_id text;
  profit numeric; cut numeric; item jsonb; buy integer; free integer; title text;
begin
  if cart is null or pg_catalog.jsonb_array_length(cart) = 0 then
    raise exception 'CART_ITEMS' using errcode = '22023', detail = 'السلة فارغة أو غير صالحة.';
  end if;
  select * into sc from public.seller_showcases where store_id = p_store;
  select * into s from public.seller_stores where id = p_store;
  title := 'عرض ' || s.display_name;
  hidden := coalesce(sc.published -> 'hidden', '[]'::jsonb);
  lines := naturecare_private.showcase_lines(naturecare_private.storefront_catalog(), sc.prices, sc.prices, hidden, hidden, true);
  for l in select value from pg_catalog.jsonb_array_elements(lines) loop
    for sku in select value from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_array_length(l -> 'skus') > 0
      then l -> 'skus' else pg_catalog.jsonb_build_array(l) end) loop
      if (sku ->> 'live')::boolean then
        live := live || pg_catalog.jsonb_build_object(sku ->> 'id', pg_catalog.jsonb_build_object('product', l -> 'id',
          'profit', (sc.prices ->> (sku ->> 'id'))::numeric, 'live_price', (sku ->> 'live_price')::numeric));
      end if;
    end loop;
  end loop;
  -- Her published offers that hold now, as her store shows them (customer_store).
  for o in select x.o from pg_catalog.jsonb_array_elements(coalesce(sc.published -> 'offers', '[]'::jsonb)) x(o)
    join pg_catalog.jsonb_array_elements(naturecare_private.showcase_offer_checks(sc.published -> 'offers', lines)) c on c ->> 'id' = x.o ->> 'id'
    where c ->> 'status' in ('ok', 'needs_order_profit') loop
    offers := offers || pg_catalog.jsonb_build_object(o ->> 'product_id', o);
  end loop;
  for l in select value from pg_catalog.jsonb_array_elements(cart) loop
    sku_id := coalesce(l ->> 'option_id', l ->> 'product_id');
    if not (live ? sku_id and live -> sku_id ->> 'product' = l ->> 'product_id') then
      missing := missing || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('product_id', l -> 'product_id',
        'option_id', l -> 'option_id'));
      continue;
    end if;
    profit := (live -> sku_id ->> 'profit')::numeric;
    item := pg_catalog.jsonb_build_object('product_id', sku_id, 'qty', l -> 'qty');
    o := offers -> (l ->> 'product_id');
    if o ->> 'kind' = 'discount' then
      cut := naturecare_private.showcase_cut(o, (live -> sku_id ->> 'live_price')::numeric);
      item := item || pg_catalog.jsonb_build_object('seller_offer', pg_catalog.jsonb_build_object('id', o -> 'id', 'kind', 'seller_discount',
        'title', title, 'frozen', profit, 'ends_at', o -> 'ends_at'));
      profit := profit - cut;
    elsif o ->> 'kind' in ('bundle', 'gift') then
      buy := (o ->> 'buy_qty')::integer;
      free := (l ->> 'qty')::integer / buy;
      item := item || pg_catalog.jsonb_build_object('seller_offer', pg_catalog.jsonb_build_object('id', o -> 'id', 'kind', 'seller_' || (o ->> 'kind'),
        'title', title, 'buy_qty', buy, 'ends_at', o -> 'ends_at'));
      if free > 0 then
        item := item || pg_catalog.jsonb_build_object('seller_free', pg_catalog.jsonb_build_object('product_id',
          case when o ->> 'kind' = 'gift' then o ->> 'gift_product_id' else sku_id end, 'qty', free));
      end if;
    end if;
    items := items || pg_catalog.jsonb_build_array(item || pg_catalog.jsonb_build_object('profit', profit));
  end loop;
  if pg_catalog.jsonb_array_length(missing) > 0 then return pg_catalog.jsonb_build_object('unavailable', missing); end if;
  return pg_catalog.jsonb_build_object('items', items);
end $$;

-- 3. In a customer quote, the quote chain prices her paid pieces; her free pieces are then added at 0, each priced at
-- her own price for it (the chain itself, one piece of the free product at no profit) carried as a negative profit. The
-- quote says what the order leaves her when that is below zero (seller_shortage). Other quotes are unchanged.
alter function naturecare_private.quote_order_v2(uuid, uuid, uuid, jsonb, jsonb) rename to quote_order_v2_before_customer;
create function naturecare_private.quote_order_v2(p_member uuid, p_province uuid, p_area uuid, p_items jsonb, p_options jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q jsonb; it jsonb; paid jsonb := '[]'; marks jsonb := '{}'; frees jsonb := '[]'; f jsonb; fq jsonb; fl jsonb; lines jsonb := '[]';
  ln jsonb; left_profit numeric;
begin
  if not naturecare_private.customer_channel() or pg_catalog.jsonb_typeof(p_items) is distinct from 'array' then
    return naturecare_private.quote_order_v2_before_customer(p_member, p_province, p_area, p_items, p_options);
  end if;
  for it in select value from pg_catalog.jsonb_array_elements(p_items) loop
    paid := paid || pg_catalog.jsonb_build_array(it - 'seller_offer' - 'seller_free');
    if it ? 'seller_offer' then marks := marks || pg_catalog.jsonb_build_object(it ->> 'product_id', it -> 'seller_offer'); end if;
    if it ? 'seller_free' then
      frees := frees || pg_catalog.jsonb_build_array((it -> 'seller_free') || pg_catalog.jsonb_build_object('for_product', it -> 'product_id',
        'offer', it -> 'seller_offer'));
    end if;
  end loop;
  q := naturecare_private.quote_order_v2_before_customer(p_member, p_province, p_area, paid, p_options);
  for ln in select value from pg_catalog.jsonb_array_elements(q -> 'items') loop
    if marks ? (ln ->> 'product_id') and coalesce(ln -> 'offer' ->> 'role', '') not in ('free', 'gift') then
      ln := ln || pg_catalog.jsonb_build_object('seller_offer', marks -> (ln ->> 'product_id'));
    end if;
    lines := lines || pg_catalog.jsonb_build_array(ln);
  end loop;
  for f in select value from pg_catalog.jsonb_array_elements(frees) loop
    fq := naturecare_private.quote_order_v2_before_customer(p_member, p_province, p_area,
      pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('product_id', f -> 'product_id', 'qty', f -> 'qty', 'profit', 0)), p_options);
    select e into fl from pg_catalog.jsonb_array_elements(fq -> 'items') e
    where e ->> 'product_id' = f ->> 'product_id' and coalesce(e -> 'offer' ->> 'role', '') not in ('free', 'gift') limit 1;
    if fl is null then raise exception 'تعذّر تسعير القطعة المجانية من عرض البائعة.'; end if;
    lines := lines || pg_catalog.jsonb_build_array(fl || pg_catalog.jsonb_build_object('qty', (f ->> 'qty')::integer,
      'unit_price', 0, 'profit', -(fl ->> 'price')::numeric,
      -- Her offer's own id is text (not a NatureCare offer), kept apart from the id NatureCare's offer rules read.
      'offer', pg_catalog.jsonb_build_object('seller_offer_id', f -> 'offer' -> 'id', 'kind', f -> 'offer' -> 'kind',
        'title', f -> 'offer' -> 'title', 'role', 'free', 'for_product', f -> 'for_product', 'buy_qty', f -> 'offer' -> 'buy_qty',
        'get_qty', 1, 'funded_by', 'seller', 'regular_unit_price', (fl ->> 'unit_price')::numeric)));
  end loop;
  select sum((e ->> 'qty')::numeric * (e ->> 'profit')::numeric) into left_profit from pg_catalog.jsonb_array_elements(lines) e;
  q := q || pg_catalog.jsonb_build_object('items', lines);
  if left_profit < 0 then q := q || pg_catalog.jsonb_build_object('seller_shortage', -left_profit); end if;
  return q;
end $$;

-- 4. What she is shown: her seller's offer on a line (and NatureCare's when both apply), the regular price before both,
-- and her free pieces.
create or replace function naturecare_private.customer_quote_public(q jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'lines', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
        'product_id', i -> 'product_id', 'name', i -> 'name', 'qty', (i ->> 'qty')::integer,
        'unit_price', (i ->> 'unit_price')::numeric,
        'regular_unit_price', case
          when (i -> 'offer' ->> 'role') = 'free' then (i -> 'offer' ->> 'regular_unit_price')::numeric
          when (i -> 'offer' ->> 'regular_price') is not null or i ? 'seller_offer'
          then coalesce((i -> 'offer' ->> 'regular_price')::numeric, (i ->> 'price')::numeric)
            + coalesce((i -> 'seller_offer' ->> 'frozen')::numeric, (i ->> 'profit')::numeric, 0) end,
        'line_total', (i ->> 'unit_price')::numeric * (i ->> 'qty')::numeric - coalesce((i ->> 'reward_discount')::numeric, 0),
        'offer', case
          when pg_catalog.jsonb_typeof(i -> 'seller_offer') = 'object' then pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
            'id', i -> 'seller_offer' -> 'id', 'title', i -> 'seller_offer' -> 'title', 'kind', i -> 'seller_offer' -> 'kind',
            'buy_qty', i -> 'seller_offer' -> 'buy_qty', 'ends_at', i -> 'seller_offer' -> 'ends_at'))
          when pg_catalog.jsonb_typeof(i -> 'offer') = 'object' then pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
            'id', i -> 'offer' -> 'id', 'title', i -> 'offer' -> 'title', 'kind', i -> 'offer' -> 'kind', 'role', i -> 'offer' -> 'role')) end,
        'company_offer', case when pg_catalog.jsonb_typeof(i -> 'seller_offer') = 'object' and pg_catalog.jsonb_typeof(i -> 'offer') = 'object'
          then pg_catalog.jsonb_build_object('title', i -> 'offer' -> 'title', 'kind', i -> 'offer' -> 'kind') end,
        'free', (i ->> 'unit_price')::numeric = 0)) order by n)
      from pg_catalog.jsonb_array_elements(q -> 'items') with ordinality x(i, n)), '[]'::jsonb),
    'items_total', (q ->> 'items_total')::numeric,
    'discount', coalesce((q ->> 'discount')::numeric, 0),
    'delivery', pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'mode', q ->> 'delivery_mode', 'fulfillment', coalesce(q ->> 'fulfillment', 'delivery'),
      'area_fee', coalesce((q ->> 'area_fee')::numeric, 0), 'door_fee', coalesce((q ->> 'door_fee')::numeric, 0),
      'officer_fee', coalesce((q ->> 'officer_fee')::numeric, 0), 'collection_fee', coalesce((q ->> 'collection_fee')::numeric, 0),
      'discount', coalesce((q ->> 'delivery_discount')::numeric, 0), 'fee', coalesce((q ->> 'delivery_fee')::numeric, 0),
      'shipping_company', q -> 'shipping_company' -> 'name')),
    'total', (q ->> 'total')::numeric,
    'payment_method', q ->> 'payment_method')
$$;

-- 5. A shortage refuses the quote and the order, before anything is kept or written. The two call sites are patched in
-- place: each replacement must hit exactly once.
create function naturecare_private.customer_shortage(q jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select case when q ? 'seller_shortage' then pg_catalog.jsonb_build_object('status', 'needs_order_profit',
    'shortage', (q ->> 'seller_shortage')::numeric,
    'offers', coalesce((select pg_catalog.jsonb_agg(distinct pg_catalog.jsonb_build_object('title', i -> 'offer' ->> 'title',
        'kind', i -> 'offer' ->> 'kind')) from pg_catalog.jsonb_array_elements(q -> 'items') i
      where i -> 'offer' ->> 'funded_by' = 'seller'), '[]'::jsonb)) end
$$;

do $$
declare
  def text; needle text;
  patches text[][] := array[
    ['public.customer_quote_order(text,uuid,uuid,jsonb,jsonb)',
     $a$  q := naturecare_private.quote_order_v2((seller ->> 'member')::uuid, p_province, p_area, priced -> 'items', options);
$a$,
     $a$  q := naturecare_private.quote_order_v2((seller ->> 'member')::uuid, p_province, p_area, priced -> 'items', options);
  if naturecare_private.customer_shortage(q) is not null then
    perform naturecare_private.customer_seller_end();
    return naturecare_private.customer_shortage(q);
  end if;
$a$],
    ['public.customer_submit_order(uuid,uuid,jsonb)',
     $a$  q := naturecare_private.quote_order_v2(member, province, area, priced -> 'items', options);
$a$,
     $a$  q := naturecare_private.quote_order_v2(member, province, area, priced -> 'items', options);
  if naturecare_private.customer_shortage(q) is not null then
    perform naturecare_private.customer_seller_end();
    return naturecare_private.customer_shortage(q);
  end if;
$a$]];
  i integer;
begin
  for i in 1 .. pg_catalog.array_length(patches, 1) loop
    def := pg_catalog.pg_get_functiondef(patches[i][1]::regprocedure);
    needle := patches[i][2];
    if (pg_catalog.length(def) - pg_catalog.length(pg_catalog.replace(def, needle, ''))) / pg_catalog.length(needle) <> 1 then
      raise exception 'customer seller offers: the text to patch in % was not found exactly once', patches[i][1];
    end if;
    execute pg_catalog.replace(def, needle, patches[i][3]);
  end loop;
end $$;

revoke all on function naturecare_private.refuse_customer_price_request(), naturecare_private.customer_shortage(jsonb),
  naturecare_private.quote_order_v2(uuid, uuid, uuid, jsonb, jsonb),
  naturecare_private.quote_order_v2_before_customer(uuid, uuid, uuid, jsonb, jsonb) from public, anon, authenticated;
