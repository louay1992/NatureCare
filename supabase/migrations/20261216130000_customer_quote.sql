-- The customer app, phase 3 step 2 (docs/customer-app-plan.ar.md, section 4.3): the server prices a customer's cart.
--
-- customer_quote_order(code, province, area, items, options) prices her cart for the store she is linked to, in that
-- seller's own context: the same quote chain as the seller's own orders (quote_order_v2), with the seller's team and
-- margin, and each line at the profit the seller froze with her last publish (seller_showcases.prices). A profit she
-- saved after it, in a draft, changes nothing until she publishes it. The customer never gets a seller session: the
-- seller behind the call is named for this transaction only, in naturecare_private.store_views (20261216080000), as the
-- guest read does, and for a supervisor in the seller context of her own sale (naturecare.seller).
--
-- The answer is what she pays and why: each line at its unit price (and its regular price when an offer lowers it), the
-- delivery split into the area fee, the door fee and the shipping wage, the total, what each line's stock allows in her
-- area, and a quote with an id, a version and a validity. Never a cost, profit, ceiling, margin, team or seller account.
-- The quote is kept, so the order can later be checked against exactly what she agreed to.
--
-- The company's order-level offers (the basket gift, the order discount and free delivery) belong to the sellers' own
-- orders, at console prices (ق5, ق17): the customer app gets its own thresholds, set by the administration alone, in a
-- later step. In a customer quote they are skipped; the offers on a product apply as they do in her store.

-- 1. The channel of the current quote, for this transaction only.
create function naturecare_private.customer_channel() returns boolean
language sql stable set search_path = '' as $$
  select coalesce(pg_catalog.current_setting('naturecare.channel', true), '') = 'customer_app'
$$;

-- The company's order-level offers are not part of a customer quote (above). Unchanged otherwise from
-- 20261208130000_offers_gift_without_offers.sql.
create or replace function naturecare_private.quote_order_before_officer_fee(p_member uuid, p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when naturecare_private.customer_channel()
    then naturecare_private.quote_order_before_basket(p_member, p_province, p_area, naturecare_private.basket_strip(p_items))
    else naturecare_private.quote_order_before_gift_rule(p_member, p_province, p_area, p_items) end
$$;

-- 2. How long a quote holds, and the quotes themselves.
alter table public.customer_app_settings
  add column quote_minutes integer not null default 15 check (quote_minutes between 1 and 120);

create table public.customer_quotes (
  id uuid primary key default gen_random_uuid(),
  customer_id uuid not null references public.customer_accounts(id) on delete cascade,
  store_id uuid not null references public.seller_stores(id) on delete cascade,
  version text not null,
  request jsonb not null,
  answer jsonb not null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
create index customer_quotes_customer on public.customer_quotes(customer_id, created_at desc);
alter table public.customer_quotes enable row level security;
revoke all on public.customer_quotes from public, anon, authenticated;
create policy subscription_required on public.customer_quotes as restrictive for all to authenticated
  using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()));
create policy owner_runtime_required on public.customer_quotes as restrictive for all to authenticated
  using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()));

-- 3. Acting in the seller's context for the rest of this transaction's call, and leaving it.
-- Returns {member} or {supervisor, team}; null when she can no longer sell.
create function naturecare_private.customer_seller_begin(p_store uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s public.seller_stores; seller jsonb; t public.sales_teams;
begin
  select * into s from public.seller_stores where id = p_store;
  seller := naturecare_private.store_seller(s.seller_auth_id);
  if seller is null then return null; end if;
  delete from naturecare_private.store_views where xact = pg_catalog.pg_current_xact_id();
  insert into naturecare_private.store_views(xact, member, supervisor)
    values (pg_catalog.pg_current_xact_id(), (seller ->> 'member')::uuid, (seller ->> 'supervisor')::uuid);
  perform pg_catalog.set_config('naturecare.channel', 'customer_app', true);
  if seller ? 'supervisor' then
    t := naturecare_private.supervisor_sale_context();
    seller := seller || pg_catalog.jsonb_build_object('team', t.id);
  else
    seller := seller || pg_catalog.jsonb_build_object('team',
      (select m.team_id from public.marketer_memberships m where m.id = (seller ->> 'member')::uuid));
  end if;
  return seller;
end $$;

create function naturecare_private.customer_seller_end() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from naturecare_private.store_views where xact = pg_catalog.pg_current_xact_id_if_assigned();
  perform pg_catalog.set_config('naturecare.channel', '', true);
  perform pg_catalog.set_config('naturecare.seller', '', true);
end $$;

-- 4. Her cart as quote lines: each SKU she chose, at the profit the seller published for it, if the store shows it now.
-- Called in the seller's context. Returns {items} or {unavailable: [{product_id, option_id}]}.
create function naturecare_private.customer_quote_items(p_store uuid, p_items jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  sc public.seller_showcases; lines jsonb; hidden jsonb; live jsonb := '{}'; l jsonb; sku jsonb;
  cart jsonb := naturecare_private.customer_cart_items(p_items); items jsonb := '[]'; missing jsonb := '[]'; sku_id text;
begin
  if cart is null or pg_catalog.jsonb_array_length(cart) = 0 then
    raise exception 'CART_ITEMS' using errcode = '22023', detail = 'السلة فارغة أو غير صالحة.';
  end if;
  select * into sc from public.seller_showcases where store_id = p_store;
  hidden := coalesce(sc.published -> 'hidden', '[]'::jsonb);
  lines := naturecare_private.showcase_lines(naturecare_private.storefront_catalog(), sc.prices, sc.prices, hidden, hidden, true);
  for l in select value from pg_catalog.jsonb_array_elements(lines) loop
    for sku in select value from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_array_length(l -> 'skus') > 0
      then l -> 'skus' else pg_catalog.jsonb_build_array(l) end) loop
      if (sku ->> 'live')::boolean then
        live := live || pg_catalog.jsonb_build_object(sku ->> 'id', pg_catalog.jsonb_build_object('product', l -> 'id',
          'profit', (sc.prices ->> (sku ->> 'id'))::numeric));
      end if;
    end loop;
  end loop;
  for l in select value from pg_catalog.jsonb_array_elements(cart) loop
    sku_id := coalesce(l ->> 'option_id', l ->> 'product_id');
    if live ? sku_id and live -> sku_id ->> 'product' = l ->> 'product_id' then
      items := items || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('product_id', sku_id, 'qty', l -> 'qty',
        'profit', live -> sku_id -> 'profit'));
    else
      missing := missing || pg_catalog.jsonb_build_array(pg_catalog.jsonb_build_object('product_id', l -> 'product_id',
        'option_id', l -> 'option_id'));
    end if;
  end loop;
  if pg_catalog.jsonb_array_length(missing) > 0 then return pg_catalog.jsonb_build_object('unavailable', missing); end if;
  return pg_catalog.jsonb_build_object('items', items);
end $$;

-- 5. What she is shown of a quote.
create function naturecare_private.customer_quote_public(q jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select pg_catalog.jsonb_build_object(
    'lines', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
        'product_id', i -> 'product_id', 'name', i -> 'name', 'qty', (i ->> 'qty')::integer,
        'unit_price', (i ->> 'unit_price')::numeric,
        'regular_unit_price', case when (i -> 'offer' ->> 'regular_price') is not null
          then (i -> 'offer' ->> 'regular_price')::numeric + coalesce((i ->> 'profit')::numeric, 0) end,
        'line_total', (i ->> 'unit_price')::numeric * (i ->> 'qty')::numeric - coalesce((i ->> 'reward_discount')::numeric, 0),
        'offer', case when pg_catalog.jsonb_typeof(i -> 'offer') = 'object' then pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
          'id', i -> 'offer' -> 'id', 'title', i -> 'offer' -> 'title', 'kind', i -> 'offer' -> 'kind', 'role', i -> 'offer' -> 'role')) end,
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

-- 6. The quote. Statuses: ok, unavailable (lines the store no longer shows), and the store's own state (paused, closed).
create function public.customer_quote_order(p_code text, p_province uuid, p_area uuid, p_items jsonb, p_options jsonb)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.customer_required();
  target uuid := naturecare_private.store_by_code(p_code);
  shown jsonb; seller jsonb; priced jsonb; q jsonb; answer jsonb; lines jsonb := '[]'; it record; province uuid := p_province;
  cfg public.customer_app_settings; quote public.customer_quotes; options jsonb := coalesce(p_options, '{}'::jsonb);
begin
  if target is null or target is distinct from naturecare_private.customer_link_store(me) then
    raise exception 'NOT_LINKED' using errcode = '42501', detail = 'هذا المعرض غير معرضك.';
  end if;
  shown := naturecare_private.store_public(target);
  if shown ->> 'status' <> 'open' then return pg_catalog.jsonb_build_object('status', shown ->> 'status'); end if;
  -- Payment is on delivery only until the owner opens electronic payment for customers.
  if coalesce(options ->> 'payment_method', 'cash') <> 'cash' then
    raise exception 'PAYMENT_METHOD' using errcode = '22023', detail = 'الدفع عند الاستلام فقط.';
  end if;
  seller := naturecare_private.customer_seller_begin(target);
  priced := naturecare_private.customer_quote_items(target, p_items);
  if priced ? 'unavailable' then
    perform naturecare_private.customer_seller_end();
    return pg_catalog.jsonb_build_object('status', 'unavailable', 'lines', priced -> 'unavailable');
  end if;
  q := naturecare_private.quote_order_v2((seller ->> 'member')::uuid, p_province, p_area, priced -> 'items', options);
  if p_area is not null then select d.province_id into province from public.delivery_areas d where d.id = p_area; end if;
  for it in select x.product_id, sum(x.qty)::integer qty from pg_catalog.jsonb_to_recordset(q -> 'items') x(product_id uuid, qty numeric)
    where x.product_id is not null group by x.product_id order by x.product_id loop
    -- What her area's stock allows, never how much stock there is.
    lines := lines || pg_catalog.jsonb_build_array(naturecare_private.availability_public(
      naturecare_private.availability_line(it.product_id, it.qty, province, p_area)) - 'local_free' - 'area_id' - 'province_id');
  end loop;
  perform naturecare_private.customer_seller_end();

  select * into cfg from public.customer_app_settings where id;
  answer := naturecare_private.customer_quote_public(q) || pg_catalog.jsonb_build_object('availability', lines);
  insert into public.customer_quotes(customer_id, store_id, version, request, answer, expires_at)
  values (me, target,
    pg_catalog.md5((naturecare_private.present_quote(q) ->> 'revision') || ':' || coalesce(seller ->> 'member', seller ->> 'supervisor')
      || ':' || coalesce(seller ->> 'team', '')),
    pg_catalog.jsonb_build_object('province', p_province, 'area', p_area, 'items', p_items, 'options', options),
    answer, pg_catalog.now() + pg_catalog.make_interval(mins => cfg.quote_minutes))
  returning * into quote;
  return pg_catalog.jsonb_build_object('status', 'ok') || answer || pg_catalog.jsonb_build_object('quote',
    pg_catalog.jsonb_build_object('id', quote.id, 'version', quote.version, 'issued_at', quote.created_at, 'expires_at', quote.expires_at));
end $$;

revoke all on function naturecare_private.customer_channel(), naturecare_private.customer_seller_begin(uuid),
  naturecare_private.customer_seller_end(), naturecare_private.customer_quote_items(uuid, jsonb),
  naturecare_private.customer_quote_public(jsonb) from public, anon, authenticated;
revoke all on function public.customer_quote_order(text, uuid, uuid, jsonb, jsonb) from public, anon;
grant execute on function public.customer_quote_order(text, uuid, uuid, jsonb, jsonb) to authenticated, service_role;
