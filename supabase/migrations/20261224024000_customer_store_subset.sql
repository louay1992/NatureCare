-- A customer's visit reads the products of that store only (load test of 23 December 2026,
-- docs/perf/scale-review-2026-12.ar.md). Every visit, and every price of a cart, built the seller's whole catalogue and then
-- kept what she shows: 3.6 seconds at 2,000 products for a store of 20. It is the one read anybody with a link can ask for.
--
-- A product reaches the store only with a published price, and the server can already build the catalogue of some families
-- (naturecare.catalogue_fams, 20261222101000), the same cards as a full read. So the store asks for the products that have
-- a price, and a cart for its own products and the gifts of her offers: 0.16 seconds for that store, 0.75 for one of 200.
-- A store that shows the whole catalogue still costs a whole catalogue.
-- tests/customer-store-subset.test.cjs compares both with the definitions this file replaces.
create function naturecare_private.storefront_catalog_of(p_products uuid[]) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare was text := coalesce(pg_catalog.current_setting('naturecare.offer_audience', true), ''); r jsonb;
begin
  perform pg_catalog.set_config('naturecare.offer_audience', 'customer_app', true),
    -- With the keys beside the products: the store shows the names of its sections.
    pg_catalog.set_config('naturecare.catalogue_top', 'on', true),
    pg_catalog.set_config('naturecare.catalogue_fams', coalesce((select pg_catalog.array_agg(distinct coalesce(p.family_id, p.id))
      from public.products p where p.id = any(p_products)), '{}')::text, true);
  r := naturecare_private.seller_catalog();
  perform pg_catalog.set_config('naturecare.catalogue_fams', '', true), pg_catalog.set_config('naturecare.catalogue_top', '', true),
    pg_catalog.set_config('naturecare.offer_audience', was, true);
  return r;
end $$;
revoke all on function naturecare_private.storefront_catalog_of(uuid[]) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION naturecare_private.customer_store_before_threshold(p_code text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  s public.seller_stores; sc public.seller_showcases; seller jsonb; catalog jsonb; lines jsonb; hidden jsonb;
  products jsonb; ids jsonb; arrangement jsonb; offers jsonb; checks jsonb; hidden_offers jsonb;
  not_found constant jsonb := '{"status":"not_found"}';
begin
  if p_code is null or p_code !~ '^[A-Z0-9]{5,12}$' then return not_found; end if;
  select * into s from public.seller_stores where code = p_code;
  if s.id is null or s.published_revision = 0 then return not_found; end if;
  select * into sc from public.seller_showcases where store_id = s.id;
  if sc.store_id is null or sc.published is null then return not_found; end if;
  seller := naturecare_private.store_seller(s.seller_auth_id);
  if seller is null then return '{"status":"closed"}'; end if;
  if s.status = 'paused' then
    return pg_catalog.jsonb_build_object('status', 'paused', 'store', pg_catalog.jsonb_build_object('code', s.code, 'display_name', s.display_name));
  end if;
  if s.status <> 'active' then return not_found; end if;

  insert into naturecare_private.store_views(xact, member, supervisor)
    values (pg_catalog.pg_current_xact_id(), (seller ->> 'member')::uuid, (seller ->> 'supervisor')::uuid);
  catalog := naturecare_private.storefront_catalog_of(array(select p.id from public.products p where sc.prices ? p.id::text));
  delete from naturecare_private.store_views where xact = pg_catalog.pg_current_xact_id();

  arrangement := sc.published;
  hidden := coalesce(arrangement -> 'hidden', '[]'::jsonb);
  hidden_offers := coalesce(arrangement -> 'hidden_offers', '[]'::jsonb);
  lines := naturecare_private.showcase_lines(catalog, sc.prices, sc.prices, hidden, hidden, true);
  select coalesce(pg_catalog.jsonb_agg(naturecare_private.store_card(card, l, hidden_offers) order by n), '[]'::jsonb)
    into products
  from pg_catalog.jsonb_array_elements(coalesce(catalog -> 'products', '[]'::jsonb)) with ordinality x(card, n)
  join pg_catalog.jsonb_array_elements(lines) l on l ->> 'id' = card ->> 'id'
  where (l ->> 'live')::boolean;
  select coalesce(pg_catalog.jsonb_agg(p -> 'id'), '[]'::jsonb) into ids from pg_catalog.jsonb_array_elements(products) p;

  -- Her offers that hold now on what customers see: the offer itself, never what it leaves her.
  checks := naturecare_private.showcase_offer_checks(arrangement -> 'offers', lines);
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('id', o -> 'id', 'kind', o -> 'kind',
      'product_id', o -> 'product_id', 'discount_type', o -> 'discount_type', 'discount_value', o -> 'discount_value',
      'buy_qty', o -> 'buy_qty', 'gift_product_id', o -> 'gift_product_id', 'gift_qty', o -> 'gift_qty', 'ends_at', o -> 'ends_at',
      'offer_price', c -> 'offer_price', 'pieces', c -> 'pieces')) order by n), '[]'::jsonb) into offers
  from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'offers', '[]'::jsonb)) with ordinality x(o, n)
  join pg_catalog.jsonb_array_elements(checks) c on c ->> 'id' = o ->> 'id'
  where c ->> 'status' in ('ok', 'needs_order_profit') and ids @> pg_catalog.jsonb_build_array(o -> 'product_id')
    and (o ->> 'gift_product_id' is null or ids @> pg_catalog.jsonb_build_array(o -> 'gift_product_id'));

  return pg_catalog.jsonb_build_object('status', 'open',
    'store', pg_catalog.jsonb_build_object('code', s.code, 'display_name', s.display_name, 'bio', s.bio, 'welcome', s.welcome,
      'cover', s.cover, 'reply_hours', s.reply_hours, 'photo', s.photo_path, 'cover_photo', s.cover_path,
      'revision', s.published_revision, 'published_at', s.published_at),
    'sections', coalesce(arrangement -> 'sections', '[]'::jsonb),
    'pins', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', p -> 'id', 'note', p -> 'note') order by n)
      from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'pins', '[]'::jsonb)) with ordinality x(p, n)
      where ids @> pg_catalog.jsonb_build_array(p -> 'id')), '[]'::jsonb),
    'picks', coalesce((select pg_catalog.jsonb_agg(p order by n)
      from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'picks', '[]'::jsonb)) with ordinality x(p, n)
      where ids @> pg_catalog.jsonb_build_array(p)), '[]'::jsonb),
    'collections', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', col -> 'id', 'name', col -> 'name',
        'product_ids', visible) order by n)
      from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'collections', '[]'::jsonb)) with ordinality x(col, n)
      cross join lateral (select pg_catalog.jsonb_agg(p order by k) visible
        from pg_catalog.jsonb_array_elements(col -> 'product_ids') with ordinality y(p, k) where ids @> pg_catalog.jsonb_build_array(p)) v
      where visible is not null), '[]'::jsonb),
    'routines', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', r -> 'id', 'name', r -> 'name',
        'note', r -> 'note', 'steps', steps) order by n)
      from pg_catalog.jsonb_array_elements(coalesce(arrangement -> 'routines', '[]'::jsonb)) with ordinality x(r, n)
      cross join lateral (select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('product_id', st -> 'product_id', 'label', st -> 'label')
          order by k) steps
        from pg_catalog.jsonb_array_elements(r -> 'steps') with ordinality y(st, k)
        where ids @> pg_catalog.jsonb_build_array(st -> 'product_id')) v
      where pg_catalog.jsonb_array_length(coalesce(steps, '[]'::jsonb)) >= 2), '[]'::jsonb),
    'category_order', coalesce(arrangement -> 'category_order', '[]'::jsonb),
    'categories', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', c -> 'id', 'name', c -> 'name',
        'image_url', c -> 'image_url') order by (c ->> 'position')::integer nulls last, c ->> 'name')
      from pg_catalog.jsonb_array_elements(coalesce(catalog -> 'categories', '[]'::jsonb)) c
      where exists (select 1 from pg_catalog.jsonb_array_elements(products) p where p -> 'category_id' = c -> 'id')), '[]'::jsonb),
    'products', products,
    'offers', offers);
end $function$;

CREATE OR REPLACE FUNCTION naturecare_private.customer_quote_items(p_store uuid, p_items jsonb)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
  lines := naturecare_private.showcase_lines(naturecare_private.storefront_catalog_of(array(
      select p.id from public.products p where p.id::text in (select x ->> 'product_id' from pg_catalog.jsonb_array_elements(cart) x
        union all select x ->> 'gift_product_id' from pg_catalog.jsonb_array_elements(coalesce(sc.published -> 'offers', '[]'::jsonb)) x))), sc.prices, sc.prices, hidden, hidden, true);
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
end $function$;
