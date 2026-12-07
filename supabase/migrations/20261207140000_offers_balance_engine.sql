-- Louay, 2026-12-07 (docs/offers-basket.ar.md): the balance-purchase offers move into the offers engine (task C, first
-- stage). The tiers of commerce_settings.personal_offers become offers of the engine, managed on the console's offers page:
--  * every offer names its sales channels: customer orders (the marketer app, the administration's orders and the captain's
--    private sale) and the balance purchase (personal_order_*); by default both;
--  * a basket tier may give, besides or instead of a gift, an order discount (amount or percentage) and free delivery;
--  * a discount offer may start from a quantity of a product (min_qty), replacing the product tiers of the old policy.
-- The owner's decisions:
--  * the threshold of the balance purchase is counted at the buyer's price (a marketer's supervisor price; the
--    administration price for the other roles), on the lines that carry no other offer (no stacking);
--  * one basket benefit per order: the tier of the gift she picks, or, without a pick, the reached tier with the largest
--    benefit (discount plus waived delivery, then the higher threshold);
--  * the company bears the discount and the waived delivery: the captain's wage, the supervisor margin and every share stay.
-- This stage keeps the order discount, the free delivery and the quantity discount on the balance purchase: the parse and a
-- constraint refuse them on customer orders until the second stage carries them through the customer-order money path.
begin;
set local lock_timeout = '5s';

-- 1) The offers ------------------------------------------------------------------------------------------------------
alter table public.product_offers
  add column channels text[] not null default '{customer,personal}'
    constraint product_offers_channels check (cardinality(channels) between 1 and 2 and channels <@ '{customer,personal}'::text[]),
  add column min_qty integer constraint product_offers_min_qty check (min_qty between 2 and 10000),
  add column free_delivery boolean not null default false;
alter table public.product_offers drop constraint product_offers_kind_terms;
alter table public.product_offers add constraint product_offers_kind_terms check (case kind
  when 'discount' then discount_type is not null and discount_value is not null and buy_qty is null and get_qty is null
    and gift_product_id is null and min_total is null and not free_delivery
  when 'bundle' then discount_type is null and discount_value is null and buy_qty is not null and get_qty is not null
    and gift_product_id is null and min_total is null and min_qty is null and not free_delivery
  when 'gift' then discount_type is null and discount_value is null and buy_qty is not null and get_qty is not null
    and gift_product_id is not null and min_total is null and min_qty is null and not free_delivery
  when 'basket' then (discount_type is null) = (discount_value is null) and buy_qty is null
    and (get_qty is null) = (gift_product_id is null) and min_total is not null and min_qty is null
    and scope = 'all' and max_per_order is null
    and (gift_product_id is not null or discount_type is not null or free_delivery)
    and (discount_type is distinct from 'amount' or discount_value < min_total)
    and (gift_product_id is not null or total_limit is null)
  else false end);
-- First stage only (lifted with the customer-order money path).
alter table public.product_offers add constraint product_offers_balance_only check (
  (min_qty is null or (kind = 'discount' and scope = 'products' and channels = '{personal}'::text[]))
  and (kind <> 'basket' or (discount_type is null and not free_delivery) or channels = '{personal}'::text[]));

-- The old tiers become offers of the engine (both databases hold none on 7 December 2026), then the setting stays empty.
do $convert$
declare e jsonb;
begin
  for e in select x.value from public.commerce_settings cs cross join lateral jsonb_array_elements(cs.personal_offers) x where cs.id loop
    if coalesce(e ->> 'scope', 'order') = 'order' then
      insert into public.product_offers(title, kind, scope, discount_type, discount_value, free_delivery, min_total, channels, active, starts_at)
      values (coalesce(nullif(btrim(e ->> 'label'), ''), 'عرض الشراء من الرصيد ' || (e ->> 'min')), 'basket', 'all',
        nullif(e ->> 'kind', 'none'), case when e ->> 'kind' <> 'none' then (e ->> 'value')::numeric end,
        coalesce((e ->> 'free_delivery')::boolean, false), (e ->> 'min')::numeric, '{personal}', true, now());
    elsif e ->> 'kind' in ('amount', 'percent') and not coalesce((e ->> 'free_delivery')::boolean, false) then
      insert into public.product_offers(title, kind, scope, product_ids, discount_type, discount_value, min_qty, channels, active, starts_at)
      values (coalesce(nullif(btrim(e ->> 'label'), ''), 'خصم الكمية'), 'discount', 'products', array[(e ->> 'product_id')::uuid],
        e ->> 'kind', (e ->> 'value')::numeric, nullif((e ->> 'min_qty')::integer, 1), '{personal}', true, now());
    else
      raise exception 'balance offers: a product tier with free delivery has no place in the offers engine; remove it first';
    end if;
  end loop;
  update public.commerce_settings set personal_offers = '[]'::jsonb where id and personal_offers <> '[]'::jsonb;
end $convert$;
alter table public.commerce_settings add constraint commerce_settings_personal_offers_moved check (personal_offers = '[]'::jsonb);

-- 2) The engine: each lookup names its channel -----------------------------------------------------------------------
-- The live discount a product sells with now in a channel: the lowest price among the offers in their window, switched
-- on, not spent, and reached by the quantity (an offer from a quantity never shows on a catalogue: p_qty is null there).
create function naturecare_private.offer_for(p_product uuid, p_channel text, p_qty integer) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title, 'description', f.description,
    'discount_type', f.discount_type, 'discount_value', f.discount_value, 'starts_at', f.starts_at, 'ends_at', f.ends_at,
    'max_per_order', f.max_per_order, 'remaining', case when f.total_limit is not null then f.total_limit - u.used end,
    'regular_admin_price', p.price, 'admin_price', x.price)
    || case when f.min_qty is not null then jsonb_build_object('min_qty', f.min_qty) else '{}'::jsonb end
  from public.products p
    join public.product_offers f on f.kind = 'discount' and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())
      and p_channel = any(f.channels) and (f.min_qty is null or f.min_qty <= coalesce(p_qty, 0))
      and naturecare_private.offer_covers(f, p)
    cross join lateral (select naturecare_private.offer_price(f.discount_type, f.discount_value, p.price) price) x
    cross join lateral (select case when f.total_limit is null then 0 else naturecare_private.offer_used(f.id) end used) u
  where p.id = p_product and x.price > 0 and x.price < p.price and (f.total_limit is null or u.used < f.total_limit)
  order by x.price, f.position, f.created_at, f.id limit 1
$$;
create or replace function naturecare_private.offer_for(p_product uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.offer_for(p_product, 'customer', null)
$$;

create function naturecare_private.free_offer_for(p_product uuid, p_channel text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title, 'description', f.description,
    'buy_qty', f.buy_qty, 'get_qty', f.get_qty, 'gift_product_id', g.id, 'gift_name', g.name,
    'starts_at', f.starts_at, 'ends_at', f.ends_at, 'max_per_order', f.max_per_order,
    'remaining', case when f.total_limit is not null then f.total_limit - naturecare_private.offer_used(f.id) end)
  from public.products p
    join public.product_offers f on f.kind in ('bundle', 'gift') and f.active and f.starts_at <= now()
      and (f.ends_at is null or f.ends_at > now()) and p_channel = any(f.channels) and naturecare_private.offer_covers(f, p)
    join public.products g on g.id = coalesce(f.gift_product_id, p.id) and g.active and g.archived_at is null
  where p.id = p_product and (f.total_limit is null or naturecare_private.offer_used(f.id) < f.total_limit)
  order by f.position, f.created_at, f.id limit 1
$$;
create or replace function naturecare_private.free_offer_for(p_product uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.free_offer_for(p_product, 'customer')
$$;

create function naturecare_private.with_free_offer(p jsonb, p_channel text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when f is null then p else p || jsonb_build_object('free_offer', (f - 'remaining') || jsonb_build_object('remaining', f -> 'remaining')) end
  from (select naturecare_private.free_offer_for((p ->> 'id')::uuid, p_channel) f) x
$$;
create or replace function naturecare_private.with_free_offer(p jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.with_free_offer(p, 'customer')
$$;

create function naturecare_private.with_free_offers(p_doc jsonb, p_channel text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when jsonb_typeof(p_doc -> 'products') is distinct from 'array' then p_doc
    else p_doc || jsonb_build_object('products', coalesce((select jsonb_agg(case when x.f is null then e.p else e.p || jsonb_build_object('free_offer', x.f) end
        order by e.ord)
      from jsonb_array_elements(p_doc -> 'products') with ordinality e(p, ord)
        cross join lateral (select naturecare_private.with_free_offer(e.p, p_channel) -> 'free_offer' f) x), '[]'::jsonb)) end
$$;
create or replace function naturecare_private.with_free_offers(p_doc jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.with_free_offers(p_doc, 'customer')
$$;

-- The live gift tiers of a channel (a tier without a gift gives its discount or free delivery, never a gift).
create function naturecare_private.basket_tiers(p_channel text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.e order by x.min_total, x.position, x.created_at, x.id), '[]'::jsonb) from (
    select f.min_total, f.position, f.created_at, f.id, jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title,
      'description', f.description, 'min_total', f.min_total, 'get_qty', least(f.get_qty, coalesce(f.total_limit - u.used, f.get_qty)),
      'gift_product_id', gl.gifts -> 0 -> 'product_id', 'gift_name', gl.gifts -> 0 -> 'name', 'gift_image', gl.gifts -> 0 -> 'image',
      'gifts', gl.gifts, 'starts_at', f.starts_at, 'ends_at', f.ends_at,
      'remaining', case when f.total_limit is not null then f.total_limit - u.used end) e
    from public.product_offers f
      cross join lateral (select jsonb_agg(jsonb_build_object('product_id', g.id, 'name', g.name,
          'image', (select coalesce(v.thumb_url, v.url) from public.product_media v where v.product_id = g.id and v.kind = 'image'
            order by (v.role = 'card') desc, v.position, v.id limit 1)) order by k.pos, k.product_id) gifts
        from naturecare_private.basket_gift_list(f.id, f.gift_product_id) k
          join public.products g on g.id = k.product_id and g.active and g.archived_at is null) gl
      cross join lateral (select case when f.total_limit is null then 0 else naturecare_private.offer_used(f.id) end used) u
    where f.kind = 'basket' and p_channel = any(f.channels) and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())
      and gl.gifts is not null and (f.total_limit is null or u.used < f.total_limit)) x
$$;
create or replace function naturecare_private.basket_tiers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.basket_tiers('customer')
$$;

create function naturecare_private.basket_progress(p_total numeric, p_channel text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with v as (
    select jsonb_build_object('id', e -> 'id', 'title', e -> 'title', 'min_total', e -> 'min_total', 'get_qty', e -> 'get_qty',
      'gift_product_id', e -> 'gift_product_id', 'gift_name', e -> 'gift_name') t, e -> 'gifts' gifts, (e ->> 'min_total')::numeric m, n
    from jsonb_array_elements(naturecare_private.basket_tiers(p_channel)) with ordinality x(e, n)),
  g as (
    select distinct on (gi ->> 'product_id') jsonb_build_object('tier_id', v.t -> 'id', 'title', v.t -> 'title',
      'min_total', v.t -> 'min_total', 'get_qty', v.t -> 'get_qty', 'product_id', gi -> 'product_id', 'name', gi -> 'name',
      'image', gi -> 'image') e, v.m, v.n, k
    from v cross join lateral jsonb_array_elements(v.gifts) with ordinality y(gi, k)
    where v.m <= p_total
    order by gi ->> 'product_id', v.m desc, v.n, k)
  select case when exists(select 1 from v) then jsonb_build_object('counted_total', p_total,
    'reached', (select t from v where m <= p_total order by m desc, n limit 1),
    'next', (select t || jsonb_build_object('missing', m - p_total) from v where m > p_total order by n limit 1),
    'gifts', coalesce((select jsonb_agg(e order by m desc, n, k) from g), '[]'::jsonb)) end
$$;
create or replace function naturecare_private.basket_progress(p_total numeric) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.basket_progress(p_total, 'customer')
$$;

-- The basket on a quote. A customer order counts its lines at the console price of their product; the balance purchase at
-- the buyer's price, which each counted line keeps (counted_price) so an edit or a return checks the same threshold.
create or replace function naturecare_private.basket_apply(q jsonb, p_personal boolean default false, p_choice uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare total numeric; prog jsonb; pick jsonb; lines jsonb := '[]'; ln jsonb; g public.products; first jsonb := q -> 'items' -> 0;
begin
  if jsonb_typeof(q -> 'items') is distinct from 'array' then return q; end if;
  if p_personal then
    select coalesce(sum((e ->> 'unit_price')::numeric * (e ->> 'qty')::numeric), 0) into total
    from jsonb_array_elements(q -> 'items') e where jsonb_typeof(e -> 'offer') is distinct from 'object';
  else
    select coalesce(sum(p.price * (e ->> 'qty')::numeric), 0) into total
    from jsonb_array_elements(q -> 'items') e join public.products p on p.id = (e ->> 'product_id')::uuid
    where jsonb_typeof(e -> 'offer') is distinct from 'object';
  end if;
  prog := naturecare_private.basket_progress(total, case when p_personal then 'personal' else 'customer' end);
  if prog is null then return q; end if;
  pick := naturecare_private.basket_pick(prog, p_choice);
  prog := prog || jsonb_build_object('chosen', pick -> 'gift_product_id', 'dropped', p_choice is not null and pick is null);
  if pick is null then return q || jsonb_build_object('basket', prog); end if;
  select * into g from public.products where id = (pick ->> 'gift_product_id')::uuid;
  for ln in select value from jsonb_array_elements(q -> 'items') loop
    if jsonb_typeof(ln -> 'offer') is distinct from 'object' then
      ln := ln || jsonb_build_object('offer', naturecare_private.basket_stamp(pick, 'basket',
        (select p.price from public.products p where p.id = (ln ->> 'product_id')::uuid), (ln ->> 'unit_price')::numeric)
        || case when p_personal then jsonb_build_object('counted_price', (ln ->> 'unit_price')::numeric) else '{}'::jsonb end);
    end if;
    lines := lines || jsonb_build_array(ln);
  end loop;
  lines := lines || jsonb_build_array(jsonb_build_object('product_id', g.id, 'name', g.name, 'qty', (pick ->> 'get_qty')::int,
      'unit_price', 0, 'admin_price', 0, 'cost', g.cost, 'offer', naturecare_private.basket_stamp(pick, 'free', g.price, 0))
    || case when p_personal then jsonb_build_object('shares', '[]'::jsonb) else jsonb_build_object('profit', 0, 'price', 0,
      'supervisor_margin', 0, 'profit_cap', 0, 'team_id', first -> 'team_id', 'supervisor_auth_id', first -> 'supervisor_auth_id') end);
  return q || jsonb_build_object('items', lines, 'basket', prog);
end $$;

create or replace function naturecare_private.basket_short(p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', g.offer ->> 'title', 'min_total', g.offer -> 'min_total', 'counted', t.counted)
  from public.order_items g
    cross join lateral (select coalesce(sum((c.qty - c.wallet_returned_qty)
        * coalesce((c.offer ->> 'counted_price')::numeric, (c.offer ->> 'regular_admin_price')::numeric)), 0) counted
      from public.order_items c where c.order_id = p_order and c.offer ->> 'id' = g.offer ->> 'id' and c.offer ->> 'role' = 'basket') t
  where g.order_id = p_order and g.offer ->> 'role' = 'free' and g.offer ->> 'kind' = 'basket' and g.qty > g.wallet_returned_qty
    and t.counted < (g.offer ->> 'min_total')::numeric
  order by g.id limit 1
$$;

-- What a basket tier takes off the counted lines.
create function naturecare_private.basket_discount(f public.product_offers, p_counted numeric) returns numeric
language sql immutable set search_path = '' as $$
  select case f.discount_type when 'amount' then least(f.discount_value, p_counted)
    when 'percent' then round(p_counted * f.discount_value / 100) else 0 end
$$;

-- 3) The balance purchase -------------------------------------------------------------------------------------------
-- One basket benefit: the tier of the gift she picked (its discount and free delivery on the lines it counted), otherwise
-- the reached tier with the largest benefit on the lines without an offer. The quote keeps the old fields: discount,
-- delivery_discount, offer (scope order, min, kind, value, free_delivery and what it took off) and offers_applied.
create function naturecare_private.personal_benefit(q jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare tier uuid; counted numeric; fee numeric; b public.product_offers; d numeric := 0; dd numeric := 0; o jsonb;
begin
  if jsonb_typeof(q -> 'items') is distinct from 'array' then return q; end if;
  fee := coalesce((q ->> 'delivery_fee')::numeric, 0);
  select (e -> 'offer' ->> 'id')::uuid into tier from jsonb_array_elements(q -> 'items') e
  where e -> 'offer' ->> 'kind' = 'basket' and e -> 'offer' ->> 'role' = 'free' limit 1;
  select coalesce(sum((e ->> 'unit_price')::numeric * (e ->> 'qty')::numeric), 0) into counted from jsonb_array_elements(q -> 'items') e
  where case when tier is null then jsonb_typeof(e -> 'offer') is distinct from 'object'
    else e -> 'offer' ->> 'id' = tier::text and e -> 'offer' ->> 'role' = 'basket' end;
  if counted > 0 then
    select f.* into b from public.product_offers f
      cross join lateral (select naturecare_private.basket_discount(f, counted) + case when f.free_delivery then fee else 0 end benefit) x
    where f.kind = 'basket' and 'personal' = any(f.channels) and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())
      and f.min_total <= counted and (tier is null or f.id = tier) and x.benefit > 0
      and (f.total_limit is null or naturecare_private.offer_used(f.id) < f.total_limit)
    order by x.benefit desc, f.min_total desc, f.position, f.created_at, f.id limit 1;
  end if;
  if b.id is not null then
    d := naturecare_private.basket_discount(b, counted); dd := case when b.free_delivery then fee else 0 end;
    o := jsonb_build_object('id', b.id, 'title', b.title, 'label', b.title, 'scope', 'order', 'min', b.min_total,
      'kind', coalesce(b.discount_type, 'none'), 'value', coalesce(b.discount_value, 0), 'free_delivery', b.free_delivery,
      'discount', d, 'delivery_discount', dd);
  end if;
  return q || jsonb_build_object('discount', d, 'delivery_discount', dd, 'offer', o,
    'offers_applied', case when o is null then '[]'::jsonb else jsonb_build_array(o) end,
    'total', (q ->> 'items_total')::numeric + fee - d - dd);
end $$;

create or replace function naturecare_private.personal_quote_before_officer_fee(p_team uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  return naturecare_private.personal_benefit(naturecare_private.basket_apply(
    naturecare_private.personal_quote_before_basket(p_team, p_area, naturecare_private.basket_strip(p_items)),
    true, naturecare_private.basket_choice(p_items)));
end $$;

create function naturecare_private.balance_patch(p_function regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(p_function);
begin
  if position(p_from in d) = 0 then raise exception 'balance engine: % does not contain the expected text', p_function; end if;
  if position(p_from in substr(d, position(p_from in d) + 1)) > 0 then raise exception 'balance engine: % contains the text twice', p_function; end if;
  execute replace(d, p_from, p_to);
end $$;

-- The lines of the balance purchase take the offers of its channel; a discount from a quantity counts the line's pieces.
select naturecare_private.balance_patch('naturecare_private.personal_quote_before_free_pieces(uuid,uuid,jsonb)'::regprocedure,
$x$naturecare_private.offer_for(pr.id) end;$x$,
$x$naturecare_private.offer_for(pr.id,'personal',qty::int) end;$x$);
select naturecare_private.balance_patch('naturecare_private.personal_quote_before_basket(uuid,uuid,jsonb)'::regprocedure,
$x$f := naturecare_private.free_offer_for((it ->> 'product_id')::uuid);$x$,
$x$f := naturecare_private.free_offer_for((it ->> 'product_id')::uuid, 'personal');$x$);

-- The shop of the balance purchase: the prices of its channel; the order tiers and the quantity discounts in the shape of
-- the old policy (a quantity discount names the buyer's unit price with it); the gift tiers of its channel.
select naturecare_private.balance_patch('public.personal_order_context_before_basket(uuid)'::regprocedure,
$x$o := naturecare_private.offer_for((p ->> 'id')::uuid);$x$,
$x$o := naturecare_private.offer_for((p ->> 'id')::uuid, 'personal', null);$x$);
create or replace function public.personal_order_context(p_team uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := naturecare_private.with_free_offers(public.personal_order_context_before_free_offers(p_team), 'personal');
  team uuid := nullif(doc ->> 'team_id', '')::uuid; marketer boolean := doc ->> 'role' = 'marketer';
begin
  return doc || jsonb_build_object('basket_offers', naturecare_private.basket_tiers('personal'), 'offers', coalesce((
    select jsonb_agg(x.e order by x.k, x.name, x.n, x.created_at, x.id) from (
      select 1 k, ''::text name, f.min_total n, f.created_at, f.id, jsonb_build_object('id', f.id, 'title', f.title, 'label', f.title,
          'scope', 'order', 'min', f.min_total, 'kind', coalesce(f.discount_type, 'none'), 'value', coalesce(f.discount_value, 0),
          'free_delivery', f.free_delivery, 'gift', f.gift_product_id is not null, 'ends_at', f.ends_at) e
        from public.product_offers f
        where f.kind = 'basket' and 'personal' = any(f.channels) and (f.discount_type is not null or f.free_delivery)
          and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())
          and (f.total_limit is null or naturecare_private.offer_used(f.id) < f.total_limit)
      union all
      select 2, p.name, f.min_qty, f.created_at, f.id, jsonb_build_object('id', f.id, 'title', f.title, 'label', f.title,
          'scope', 'product', 'product_id', p.id, 'product_name', p.name, 'min_qty', f.min_qty, 'kind', f.discount_type,
          'value', f.discount_value, 'free_delivery', false, 'ends_at', f.ends_at,
          'price', case when marketer then round(y.price * (1 + naturecare_private.team_margin(team, p.id) / 100), 2) else y.price end,
          'regular_price', case when marketer then round(p.price * (1 + naturecare_private.team_margin(team, p.id) / 100), 2) else p.price end)
        from public.product_offers f
          join public.products p on p.id = any(f.product_ids) and p.active and p.app_published and p.archived_at is null
          cross join lateral (select naturecare_private.offer_price(f.discount_type, f.discount_value, p.price) price) y
        where f.kind = 'discount' and f.min_qty is not null and 'personal' = any(f.channels)
          and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now()) and y.price > 0
          and (f.total_limit is null or naturecare_private.offer_used(f.id) < f.total_limit)
          and (not marketer or team is not null)) x), '[]'::jsonb));
end $$;

-- The policy setting is retired: its tiers live on the offers page.
select naturecare_private.balance_patch('public.earnings_save_settings(jsonb)'::regprocedure,
$x$  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;$x$,
$x$  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if jsonb_typeof(p_data -> 'personal_offers') = 'array' and jsonb_array_length(p_data -> 'personal_offers') > 0 then
    raise exception 'عروض الشراء من الرصيد صارت في صفحة العروض: أضف حداً للسلة أو خصم كمية بقناة «الشراء من الرصيد»';
  end if;$x$);
select naturecare_private.balance_patch('public.earnings_save_settings(jsonb)'::regprocedure,
$x$    personal_offers=coalesce(naturecare_private.personal_offer_normalize(p_data->'personal_offers'),personal_offers),
$x$,
'');

-- The order details name the tier a balance purchase took.
select naturecare_private.balance_patch('naturecare_private.admin_order_details_before_order_returns(uuid)'::regprocedure,
$x$'label',w.offer->0->>'label',$x$,
$x$'id',w.offer->0->>'id','title',w.offer->0->>'title','label',w.offer->0->>'label',$x$);

-- 4) The administration's tools ------------------------------------------------------------------------------------------
-- The channels a form names: a list of customer and personal; none named means both.
create function naturecare_private.offer_channels(p jsonb) returns text[]
language plpgsql immutable set search_path = '' as $$
declare ch text[];
begin
  if p is null or jsonb_typeof(p) = 'null' then return '{customer,personal}'; end if;
  if jsonb_typeof(p) <> 'array' or exists(select 1 from jsonb_array_elements(p) e where jsonb_typeof(e) <> 'string') then
    raise exception 'اختر قناة العرض: طلبات الزبائن أو الشراء من الرصيد أو كلتيهما';
  end if;
  select coalesce(array_agg(distinct e order by e), '{}') into ch from jsonb_array_elements_text(p) e;
  if cardinality(ch) = 0 or not ch <@ '{customer,personal}'::text[] then
    raise exception 'اختر قناة العرض: طلبات الزبائن أو الشراء من الرصيد أو كلتيهما';
  end if;
  return ch;
end $$;

-- Every offer is read with its channels. A discount may start from a quantity; a basket tier gives a gift, an order discount,
-- free delivery, or several of them. The shared checks (title, scope, dates, limits) stay those of each kind.
create or replace function naturecare_private.offer_parse(p jsonb, p_id uuid default null) returns public.product_offers
language plpgsql stable security definer set search_path = '' as $$
declare f public.product_offers; kind text; ch text[]; fd boolean; mq numeric; total numeric; got numeric; ids uuid[] := '{}';
  dt text; dv numeric; has_gift boolean;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'قيمة غير صالحة في العرض'; end if;
  kind := coalesce(nullif(p ->> 'kind', ''), 'discount');
  ch := naturecare_private.offer_channels(p -> 'channels');
  begin
    fd := coalesce((p ->> 'free_delivery')::boolean, false);
    mq := nullif(p ->> 'min_qty', '')::numeric;
  exception when others then raise exception 'قيمة غير صالحة في العرض';
  end;
  if mq is not null and kind <> 'discount' then raise exception 'الحد الأدنى للكمية لعروض الخصم فقط'; end if;
  if kind <> 'basket' then
    if fd then raise exception 'التوصيل المجاني من مزايا حدود السلة'; end if;
    f := naturecare_private.offer_parse_before_basket(p, p_id);
    if mq is not null then
      if mq <> trunc(mq) or mq not between 1 and 10000 then raise exception 'الحد الأدنى للكمية من 1 إلى 10000 قطعة'; end if;
      if mq = 1 then mq := null; end if;
    end if;
    if mq is not null then
      if f.scope <> 'products' then raise exception 'خصم الكمية على منتجات محددة: اختر نطاق «منتجات محددة»'; end if;
      if ch <> '{personal}'::text[] then
        raise exception 'خصم الكمية متاح الآن في الشراء من الرصيد فقط: اختر قناة «الشراء من الرصيد» وحدها';
      end if;
    end if;
    f.channels := ch; f.min_qty := mq; f.free_delivery := false;
    return f;
  end if;
  f := naturecare_private.offer_parse_before_basket((p - 'max_per_order')
    || '{"kind":"discount","scope":"all","discount_type":"percent","discount_value":1}'::jsonb, p_id);
  begin
    total := (p ->> 'min_total')::numeric; got := nullif(p ->> 'get_qty', '')::numeric;
    dt := nullif(p ->> 'discount_type', ''); dv := nullif(p ->> 'discount_value', '')::numeric;
  exception when others then raise exception 'قيمة غير صالحة في العرض';
  end;
  if total is null or total <= 0 or total > 1000000000 or total <> round(total, 2) then raise exception 'حد قيمة السلة مبلغ موجب'; end if;
  has_gift := case when jsonb_typeof(p -> 'gift_product_ids') = 'array' then jsonb_array_length(p -> 'gift_product_ids') > 0
    else nullif(p ->> 'gift_product_id', '') is not null end;
  if has_gift then
    if got is null or got <> trunc(got) or got not between 1 and 100 then raise exception 'عدد قطع الهدية من 1 إلى 100'; end if;
    ids := naturecare_private.basket_gift_ids(p);
  else
    got := null;
  end if;
  if dt is null then
    dv := null;
  else
    if dt not in ('percent', 'amount') then raise exception 'اختر نوع خصم السلة: نسبة أو مبلغ'; end if;
    if dv is null or dv <> round(dv, 2) then raise exception 'راجع قيمة خصم السلة'; end if;
    if dt = 'percent' and dv not between 1 and 90 then raise exception 'نسبة خصم السلة بين 1 و90'; end if;
    if dt = 'amount' and (dv <= 0 or dv >= total) then raise exception 'مبلغ خصم السلة أكبر من صفر وأقل من حد السلة'; end if;
  end if;
  if not has_gift and dt is null and not fd then
    raise exception 'حد السلة يعطي هدية أو خصماً أو توصيلاً مجانياً: اختر واحداً منها على الأقل';
  end if;
  if (dt is not null or fd) and ch <> '{personal}'::text[] then
    raise exception 'خصم السلة والتوصيل المجاني متاحان الآن في الشراء من الرصيد فقط: اختر قناة «الشراء من الرصيد» وحدها';
  end if;
  if not has_gift and f.total_limit is not null then
    raise exception 'الحد الكلي يعدّ قطع الهدية؛ حد السلة بلا هدية لا يأخذ حداً كلياً';
  end if;
  f.kind := 'basket'; f.discount_type := dt; f.discount_value := dv; f.buy_qty := null; f.max_per_order := null;
  f.get_qty := got; f.gift_product_id := ids[1]; f.min_total := total;
  f.channels := ch; f.min_qty := null; f.free_delivery := fd;
  return f;
end $$;

create or replace function naturecare_private.basket_gifts_save(f public.product_offers, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.product_offer_gifts where offer_id = f.id;
  if f.kind = 'basket' and f.gift_product_id is not null then
    insert into public.product_offer_gifts (offer_id, product_id, position)
    select f.id, x.i, x.n::int - 1 from unnest(naturecare_private.basket_gift_ids(p)) with ordinality x(i, n);
  end if;
end $$;

select naturecare_private.balance_patch('public.admin_save_offer(uuid,jsonb)'::regprocedure,
$x$gift_product_id, min_total,
      starts_at,$x$,
$x$gift_product_id, min_total, channels, min_qty, free_delivery,
      starts_at,$x$);
select naturecare_private.balance_patch('public.admin_save_offer(uuid,jsonb)'::regprocedure,
$x$f.gift_product_id, f.min_total,
      f.starts_at,$x$,
$x$f.gift_product_id, f.min_total, f.channels, f.min_qty, f.free_delivery,
      f.starts_at,$x$);
select naturecare_private.balance_patch('public.admin_save_offer(uuid,jsonb)'::regprocedure,
$x$gift_product_id = f.gift_product_id, min_total = f.min_total,$x$,
$x$gift_product_id = f.gift_product_id, min_total = f.min_total,
      channels = f.channels, min_qty = f.min_qty, free_delivery = f.free_delivery,$x$);
select naturecare_private.balance_patch('public.admin_offer_action(uuid,text)'::regprocedure,
$x$gift_product_id, min_total,
      starts_at,$x$,
$x$gift_product_id, min_total, channels, min_qty, free_delivery,
      starts_at,$x$);
select naturecare_private.balance_patch('public.admin_offer_action(uuid,text)'::regprocedure,
$x$f.gift_product_id, f.min_total, case$x$,
$x$f.gift_product_id, f.min_total, f.channels, f.min_qty, f.free_delivery, case$x$);
-- A tier a balance purchase took stays: it is ended, never deleted.
select naturecare_private.balance_patch('public.admin_offer_action(uuid,text)'::regprocedure,
$x$    if exists(select 1 from public.order_items i where i.offer ->> 'id' = f.id::text) then$x$,
$x$    if exists(select 1 from public.order_items i where i.offer ->> 'id' = f.id::text)
      or exists(select 1 from naturecare_private.personal_orders w where w.offer @> jsonb_build_array(jsonb_build_object('id', f.id::text))) then$x$);

drop function naturecare_private.balance_patch(regprocedure, text, text);

-- The usage of an offer adds the balance purchases that took a tier: their orders and the discount and delivery they waived.
create or replace function naturecare_private.offer_usage(p_offer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with l as (
    select coalesce(sum(i.qty - i.wallet_returned_qty) filter (where coalesce(i.offer ->> 'role', '') not in ('paid', 'trigger', 'basket')), 0) units,
      coalesce(sum(((i.offer ->> 'regular_admin_price')::numeric - (i.offer ->> 'admin_price')::numeric) * (i.qty - i.wallet_returned_qty)), 0) amount
    from public.order_items i join public.orders o on o.id = i.order_id
    where i.offer ->> 'id' = p_offer::text and o.status not in ('cancelled', 'returned')),
  w as (
    select w.order_id, w.discount + w.delivery_discount amount from naturecare_private.personal_orders w join public.orders o on o.id = w.order_id
    where o.status not in ('cancelled', 'returned') and w.offer @> jsonb_build_array(jsonb_build_object('id', p_offer::text)))
  select jsonb_build_object(
    'orders', (select count(distinct x.order_id) from (
        select i.order_id from public.order_items i join public.orders o on o.id = i.order_id
        where i.offer ->> 'id' = p_offer::text and coalesce(i.offer ->> 'role', '') <> 'basket' and o.status not in ('cancelled', 'returned')
        union select order_id from w) x),
    'units', l.units, 'discount_total', l.amount + coalesce((select sum(amount) from w), 0))
  from l
$$;

create or replace function naturecare_private.offer_json(f public.product_offers) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(f) || jsonb_build_object('status', naturecare_private.offer_status(f), 'usage', naturecare_private.offer_usage(f.id),
    'used', exists(select 1 from public.order_items i where i.offer ->> 'id' = f.id::text)
      or exists(select 1 from naturecare_private.personal_orders w where w.offer @> jsonb_build_array(jsonb_build_object('id', f.id::text))),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price', p.price) order by p.name, p.id)
      from public.products p where p.id = any(f.product_ids)), '[]'::jsonb),
    'gift', (select jsonb_build_object('id', g.id, 'name', g.name, 'price', g.price) from public.products g where g.id = f.gift_product_id),
    'gifts', case when f.kind = 'basket' then coalesce((select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'price', g.price)
        order by k.pos, k.product_id)
      from naturecare_private.basket_gift_list(f.id, f.gift_product_id) k join public.products g on g.id = k.product_id), '[]'::jsonb)
      else '[]'::jsonb end)
$$;

-- What a basket tier costs before it is saved: its discount at the threshold, whether it waives the delivery, and its
-- dearest gift (the worst case) with its value and cost as a share of the threshold; the other tiers of the ladder.
create or replace function public.admin_offer_preview(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f public.product_offers; gifts jsonb := '[]'; top public.products; worst_value numeric; worst_cost numeric;
begin
  if not public.is_admin() then raise exception 'غير مسموح: العروض للإدارة'; end if;
  if jsonb_typeof(p) is distinct from 'object' or coalesce(p ->> 'kind', '') <> 'basket' then
    return public.admin_offer_preview_before_basket(p);
  end if;
  f := naturecare_private.offer_parse(p, nullif(p ->> 'id', '')::uuid);
  if f.gift_product_id is not null then
    select jsonb_agg(jsonb_build_object('id', g.id, 'name', g.name, 'value', f.get_qty * g.price, 'cost', f.get_qty * g.cost) order by x.n)
      into gifts from unnest(naturecare_private.basket_gift_ids(p)) with ordinality x(i, n) join public.products g on g.id = x.i;
    select g.* into top from unnest(naturecare_private.basket_gift_ids(p)) with ordinality x(i, n) join public.products g on g.id = x.i
      order by g.price desc, g.cost desc, x.n limit 1;
    select max((e ->> 'value')::numeric), max((e ->> 'cost')::numeric) into worst_value, worst_cost from jsonb_array_elements(gifts) e;
  end if;
  return jsonb_build_object('status', naturecare_private.offer_status(f), 'products', '[]'::jsonb, 'basket', jsonb_build_object(
    'min_total', f.min_total, 'get_qty', f.get_qty, 'channels', f.channels,
    'discount_type', f.discount_type, 'discount_value', f.discount_value, 'free_delivery', f.free_delivery,
    'discount_at_min', naturecare_private.basket_discount(f, f.min_total),
    'gift', case when top.id is not null then jsonb_build_object('id', top.id, 'name', top.name, 'price', top.price, 'cost', top.cost) end,
    'gifts', coalesce(gifts, '[]'::jsonb),
    'gift_value', worst_value, 'gift_cost', worst_cost,
    'value_rate', round(worst_value * 100 / f.min_total, 2), 'cost_rate', round(worst_cost * 100 / f.min_total, 2),
    'tiers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title, 'status', naturecare_private.offer_status(o),
        'min_total', o.min_total, 'get_qty', o.get_qty, 'gift_name', x.name, 'channels', o.channels,
        'discount_type', o.discount_type, 'discount_value', o.discount_value, 'free_delivery', o.free_delivery,
        'gift_count', (select count(*) from naturecare_private.basket_gift_list(o.id, o.gift_product_id))) order by o.min_total, o.position, o.created_at)
      from public.product_offers o left join public.products x on x.id = o.gift_product_id
      where o.kind = 'basket' and o.id <> f.id and naturecare_private.offer_status(o) in ('active', 'scheduled')
        and o.channels && f.channels), '[]'::jsonb)));
end $$;

revoke all on function naturecare_private.offer_for(uuid, text, integer), naturecare_private.offer_for(uuid),
  naturecare_private.free_offer_for(uuid, text), naturecare_private.free_offer_for(uuid),
  naturecare_private.with_free_offer(jsonb, text), naturecare_private.with_free_offer(jsonb),
  naturecare_private.with_free_offers(jsonb, text), naturecare_private.with_free_offers(jsonb),
  naturecare_private.basket_tiers(text), naturecare_private.basket_tiers(), naturecare_private.basket_progress(numeric, text),
  naturecare_private.basket_progress(numeric), naturecare_private.basket_apply(jsonb, boolean, uuid), naturecare_private.basket_short(uuid),
  naturecare_private.basket_discount(public.product_offers, numeric), naturecare_private.personal_benefit(jsonb),
  naturecare_private.personal_quote_before_officer_fee(uuid, uuid, jsonb), naturecare_private.offer_channels(jsonb),
  naturecare_private.offer_parse(jsonb, uuid), naturecare_private.basket_gifts_save(public.product_offers, jsonb),
  naturecare_private.offer_usage(uuid), naturecare_private.offer_json(public.product_offers)
  from public, anon, authenticated;
revoke all on function public.personal_order_context(uuid), public.admin_offer_preview(jsonb) from public, anon;
grant execute on function public.personal_order_context(uuid), public.admin_offer_preview(jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
