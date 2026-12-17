-- NatureCare's other offers in the customer app (docs/customer-app-plan.ar.md, phase 3: «عروض الإدارة الأخرى على قناة
-- الزبون»). The customer's quote already runs the sellers' offers engine, so a free piece (1+1), a gift and a third at a
-- lower price were applied to her cart, but her store never named them; free delivery with a product was neither named
-- nor applied (the order-level offers are left out of her quote, 20261216130000).
--
-- * The store names each product's NatureCare offers (store_card.deals): kind, title and the numbers she needs to read
--   it, never a team price or a stock counter. An offer her seller hides from her store (ق18) loses its badge only; the
--   quote still applies it.
-- * Her seller's list of NatureCare offers (showcase_company_offers) names the third-at-a-lower-price and the free
--   delivery offers too, so she can hide them like the others.
-- * Free delivery with a product applies in her quote, before the customer thresholds (20261217130000). A product under
--   it carries an offer, so it does not count toward a threshold (ق17), and a threshold's free delivery adds nothing to a
--   delivery that is already free. When both apply, the order keeps the threshold with the free delivery inside it
--   (offer.delivery_offer), as the sellers' basket tiers do, and an edit re-measures each.

-- 1. What her store names on a product.
create function naturecare_private.store_deals(p_card jsonb, p_hidden jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
      'id', o -> 'id', 'kind', o -> 'kind', 'title', o -> 'title',
      'buy_qty', case when o ->> 'kind' in ('bundle', 'gift', 'multibuy') then o -> 'buy_qty' end,
      'get_qty', case when o ->> 'kind' in ('bundle', 'gift', 'multibuy') then o -> 'get_qty' end,
      'gift_name', case when o ->> 'kind' in ('bundle', 'gift') then o -> 'gift_name' end,
      'discount_value', case when o ->> 'kind' = 'multibuy' then o -> 'discount_value' end,
      'ends_at', o -> 'ends_at')) order by n), '[]'::jsonb)
  from (values (1, p_card -> 'free_offer'), (2, p_card -> 'deal_offer'), (3, p_card -> 'delivery_offer')) v(n, o)
  where pg_catalog.jsonb_typeof(o) = 'object' and o ->> 'id' is not null
    and not coalesce(p_hidden, '[]'::jsonb) @> pg_catalog.jsonb_build_array(o -> 'id')
$$;

alter function naturecare_private.store_card(jsonb, jsonb, jsonb) rename to store_card_before_deals;
create function naturecare_private.store_card(p_card jsonb, p_line jsonb, p_hidden_offers jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select naturecare_private.store_card_before_deals(p_card, p_line, p_hidden_offers)
    || pg_catalog.jsonb_build_object('deals', naturecare_private.store_deals(p_card, p_hidden_offers))
$$;

-- 2. Her list of NatureCare offers: the third-at-a-lower-price and the free delivery too. Unchanged otherwise from
-- 20261216000000_showcase_offers.sql.
create or replace function naturecare_private.showcase_company_offers(p_catalog jsonb, p_hidden jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  with seen as (
    select o.value offer, (e ->> 'id') product_id
    from pg_catalog.jsonb_array_elements(coalesce(p_catalog -> 'products', '[]')) e
    cross join lateral (select e -> 'offer' value union all select e -> 'free_offer' union all select e -> 'deal_offer'
      union all select e -> 'delivery_offer') o
    where pg_catalog.jsonb_typeof(o.value) = 'object' and o.value ->> 'id' is not null),
  grouped as (
    select offer ->> 'id' id, (pg_catalog.array_agg(offer))[1] offer,
      pg_catalog.jsonb_agg(distinct product_id) product_ids
    from seen group by offer ->> 'id')
  select coalesce(pg_catalog.jsonb_agg(g.offer || pg_catalog.jsonb_build_object('product_ids', g.product_ids,
      'everywhere', coalesce(f.everywhere, false),
      'hidden', not coalesce(f.everywhere, false) and coalesce(p_hidden, '[]'::jsonb) @> pg_catalog.jsonb_build_array(g.id))
    order by g.offer ->> 'title', g.id), '[]'::jsonb)
  from grouped g left join public.product_offers f on f.id::text = g.id
$$;

-- 3. Free delivery with a product, in her quote: as the sellers' orders get it (order_benefit, 20261208120000), when the
-- area does not ship and the delivery has a fee.
create function naturecare_private.customer_delivery_apply(q jsonb, p_area uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare fee numeric; f jsonb; o jsonb;
begin
  if pg_catalog.jsonb_typeof(q -> 'items') is distinct from 'array' or pg_catalog.jsonb_typeof(q -> 'offer') = 'object' then return q; end if;
  fee := case when naturecare_private.area_ships(p_area) then 0
    else coalesce((q ->> 'delivery_fee')::numeric, 0) - coalesce((q ->> 'delivery_discount')::numeric, 0) end;
  if fee <= 0 then return q; end if;
  f := naturecare_private.delivery_offer_in(q -> 'items');
  if f is null then return q; end if;
  o := pg_catalog.jsonb_build_object('id', f -> 'id', 'title', f -> 'title', 'label', f -> 'title', 'scope', 'product', 'kind', 'none',
    'value', 0, 'free_delivery', true, 'products', f -> 'products', 'discount', 0, 'delivery_discount', fee);
  return q || pg_catalog.jsonb_build_object('delivery_discount', coalesce((q ->> 'delivery_discount')::numeric, 0) + fee, 'offer', o,
    'offers_applied', pg_catalog.jsonb_build_array(o), 'total', (q ->> 'total')::numeric - fee);
end $$;

-- 4. The thresholds with it. A product under the free delivery carries an offer: it does not count (ق17). Unchanged
-- otherwise from 20261217130000_customer_thresholds.sql.
create or replace function naturecare_private.customer_threshold_counted(q jsonb) returns numeric
language sql immutable set search_path = '' as $$
  select coalesce(sum((e ->> 'unit_price')::numeric * (e ->> 'qty')::numeric - coalesce((e ->> 'reward_discount')::numeric, 0)), 0)
  from pg_catalog.jsonb_array_elements(case when pg_catalog.jsonb_typeof(q -> 'items') = 'array' then q -> 'items' else '[]'::jsonb end) e
  where pg_catalog.jsonb_typeof(e -> 'offer') is distinct from 'object' and pg_catalog.jsonb_typeof(e -> 'seller_offer') is distinct from 'object'
    and (e ->> 'unit_price')::numeric > 0
    and not (q -> 'offer' ->> 'scope' is not distinct from 'product' and coalesce(q -> 'offer' -> 'products', '[]'::jsonb) ? (e ->> 'product_id'))
$$;

-- The threshold over a free delivery: the delivery left to pay is what a threshold's free delivery may still take, and
-- the order keeps the free delivery inside the threshold (delivery_offer).
create or replace function naturecare_private.customer_threshold_apply(q jsonb, p_area uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare counted numeric; fee numeric; b public.customer_thresholds; n public.customer_thresholds; d numeric := 0; dd numeric := 0;
  o jsonb; nx jsonb; free jsonb;
begin
  if pg_catalog.jsonb_typeof(q -> 'items') is distinct from 'array' then return q; end if;
  if pg_catalog.jsonb_typeof(q -> 'offer') = 'object' then
    if q -> 'offer' ->> 'scope' is distinct from 'product' then return q; end if;
    free := q -> 'offer';
  end if;
  counted := naturecare_private.customer_threshold_counted(q);
  fee := case when naturecare_private.area_ships(p_area) then 0
    else greatest(coalesce((q ->> 'delivery_fee')::numeric, 0) - coalesce((q ->> 'delivery_discount')::numeric, 0), 0) end;
  select t.* into b from public.customer_thresholds t
    cross join lateral (select naturecare_private.tier_discount(t.discount_type, t.discount_value, counted)
      + case when t.free_delivery then fee else 0 end benefit) x
  where t.active and t.starts_at <= now() and (t.ends_at is null or t.ends_at > now()) and t.min_total <= counted and x.benefit > 0
  order by x.benefit desc, t.min_total desc, t.created_at, t.id limit 1;
  if b.id is not null then
    d := naturecare_private.tier_discount(b.discount_type, b.discount_value, counted);
    dd := case when b.free_delivery then fee else 0 end;
  end if;
  -- The next threshold worth reaching: the nearest one above that gives more than what she has now.
  select t.* into n from public.customer_thresholds t
  where t.active and t.starts_at <= now() and (t.ends_at is null or t.ends_at > now()) and t.min_total > counted
    and naturecare_private.tier_discount(t.discount_type, t.discount_value, t.min_total) + case when t.free_delivery then fee else 0 end > d + dd
  order by t.min_total, t.created_at, t.id limit 1;
  if n.id is not null then
    nx := pg_catalog.jsonb_build_object('id', n.id, 'title', n.title, 'min', n.min_total, 'missing', n.min_total - counted,
      'kind', coalesce(n.discount_type, 'none'), 'value', coalesce(n.discount_value, 0), 'free_delivery', n.free_delivery and fee > 0,
      'counted', counted);
  end if;
  if b.id is null then
    return case when nx is null then q else q || pg_catalog.jsonb_build_object('offer_next', nx) end;
  end if;
  o := pg_catalog.jsonb_build_object('id', b.id, 'title', b.title, 'label', b.title, 'scope', 'customer', 'min', b.min_total,
    'kind', coalesce(b.discount_type, 'none'), 'value', coalesce(b.discount_value, 0), 'free_delivery', b.free_delivery,
    'counted', counted, 'discount', d, 'delivery_discount', dd,
    'products', coalesce((select pg_catalog.jsonb_agg(distinct e -> 'product_id') from pg_catalog.jsonb_array_elements(q -> 'items') e
      where pg_catalog.jsonb_typeof(e -> 'offer') is distinct from 'object' and pg_catalog.jsonb_typeof(e -> 'seller_offer') is distinct from 'object'
        and (e ->> 'unit_price')::numeric > 0
        and not coalesce(free -> 'products', '[]'::jsonb) ? (e ->> 'product_id')), '[]'::jsonb));
  if free is not null then
    o := o || pg_catalog.jsonb_build_object('delivery_offer', pg_catalog.jsonb_build_object('id', free -> 'id', 'title', free -> 'title',
      'products', free -> 'products', 'delivery_discount', free -> 'delivery_discount'));
  end if;
  return q || pg_catalog.jsonb_build_object('discount', coalesce((q ->> 'discount')::numeric, 0) + d,
    'delivery_discount', coalesce((q ->> 'delivery_discount')::numeric, 0) + dd, 'offer', o, 'offer_next', nx,
    'offers_applied', pg_catalog.jsonb_build_array(o), 'total', (q ->> 'total')::numeric - d - dd);
end $$;

-- Her quote: NatureCare's line offers and her seller's are on the lines by now; then the free delivery, then the
-- threshold. Unchanged otherwise from 20261217130000_customer_thresholds.sql.
create or replace function naturecare_private.quote_order_v2(p_member uuid, p_province uuid, p_area uuid, p_items jsonb, p_options jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q jsonb := naturecare_private.quote_order_v2_before_threshold(p_member, p_province, p_area, p_items, p_options);
begin
  if not naturecare_private.customer_channel() then return q; end if;
  return naturecare_private.customer_threshold_apply(naturecare_private.customer_delivery_apply(q, p_area), p_area);
end $$;

-- 5. After the order: the threshold is re-measured as before (20261217130000), and the free delivery inside it stays
-- while one of its products stays, as a free delivery alone does (20261208120000). The threshold lapsing leaves the
-- free delivery as the order's offer.
create or replace function naturecare_private.order_offer_now(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders; f jsonb; free jsonb; counted numeric; d numeric; fee numeric; keep boolean := false;
begin
  select * into o from public.orders where id = p_order;
  f := o.offer;
  if pg_catalog.jsonb_typeof(f) is distinct from 'object' or f ->> 'scope' is distinct from 'customer' or o.reward_voucher is not null then
    return naturecare_private.order_offer_now_before_customer(p_order);
  end if;
  free := f -> 'delivery_offer';
  fee := case when o.fulfillment_type is distinct from 'shipping' then coalesce(o.delivery_fee, 0) else 0 end;
  if pg_catalog.jsonb_typeof(free) = 'object' then
    keep := exists(select 1 from public.order_items i where i.order_id = p_order and coalesce(i.offer ->> 'role', '') <> 'free'
      and coalesce(free -> 'products', '[]'::jsonb) ? i.product_id::text);
  end if;
  select coalesce(sum(i.unit_price * i.qty), 0) into counted from public.order_items i
  where i.order_id = p_order and i.unit_price > 0 and pg_catalog.jsonb_typeof(i.offer) is distinct from 'object'
    and coalesce(f -> 'products', '[]'::jsonb) ? i.product_id::text;
  if counted < (f ->> 'min')::numeric then
    if not keep then return null; end if;
    return pg_catalog.jsonb_build_object('id', free -> 'id', 'title', free -> 'title', 'label', free -> 'title', 'scope', 'product',
      'kind', 'none', 'value', 0, 'free_delivery', true, 'products', free -> 'products', 'discount', 0, 'delivery_discount', fee);
  end if;
  d := naturecare_private.tier_discount(f ->> 'kind', (f ->> 'value')::numeric, counted);
  return case when keep then f else f - 'delivery_offer' end || pg_catalog.jsonb_build_object('counted', counted, 'discount', d,
    'delivery_discount', case when keep or (f ->> 'free_delivery')::boolean then fee else 0 end);
end $$;

-- 6. What she is shown: the free delivery she got, by its name.
alter function naturecare_private.customer_quote_public(jsonb) rename to customer_quote_public_before_delivery;
create function naturecare_private.customer_quote_public(q jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select naturecare_private.customer_quote_public_before_delivery(q) || pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'delivery_offer', case
      when q -> 'offer' ->> 'scope' = 'product' then pg_catalog.jsonb_build_object('title', q -> 'offer' -> 'title')
      when pg_catalog.jsonb_typeof(q -> 'offer' -> 'delivery_offer') = 'object'
        then pg_catalog.jsonb_build_object('title', q -> 'offer' -> 'delivery_offer' -> 'title') end))
$$;

revoke all on function naturecare_private.store_deals(jsonb, jsonb), naturecare_private.store_card(jsonb, jsonb, jsonb),
  naturecare_private.store_card_before_deals(jsonb, jsonb, jsonb), naturecare_private.customer_delivery_apply(jsonb, uuid),
  naturecare_private.customer_quote_public(jsonb), naturecare_private.customer_quote_public_before_delivery(jsonb)
  from public, anon, authenticated;
