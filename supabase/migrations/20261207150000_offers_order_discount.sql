-- The order discount and free delivery of a basket tier on customer orders (owner, 7 December 2026; stage C2 of
-- docs/offers-basket.ar.md, after 20261207140000 brought them to the balance purchase).
--
-- The owner's rules:
--   * a basket tier may take a discount off the order (a percentage or an amount) and waive its delivery, in customer
--     orders as in the balance purchase («في الرصيد وطلبات الزبائن»);
--   * the threshold counts the console prices of the lines that carry no other offer, as for the gift (or the lines of
--     the tier whose gift was picked);
--   * the company bears both: the customer pays less, so the captain collects less, but the captain's wage (the delivery
--     fee of the order) and every share of the team stay as they were.
--
-- What this does:
--   1) lifts the temporary restriction of 20261207140000 on basket tiers (a discount from a quantity stays for the balance);
--   2) orders keep the discount, the waived delivery and the tier they took (discount, delivery_discount, offer);
--   3) every customer quote takes the reached tier with the largest benefit (order_benefit) and names the next one
--      (offer_next); the free delivery is for the captain's delivery, never a shipping company's fee;
--   4) the order is placed with them (the marketer's order, the administration's orders and the captain's private sale);
--   5) the total stays net through every later change (an edit, the shipping collection fee, a change of payment method,
--      a captain's price request); an edit keeps the order's own tier while the order still reaches its threshold and
--      drops it below, and never adds a tier;
--   6) at delivery the captain owes the products less the discount and the waived delivery (his wage is unchanged);
--   7) a return refunds the pieces net of their part of the discount, and the waived delivery stays the company's;
--   8) the order details, the offer usage and the catalogues show them.
begin;
set local lock_timeout = '5s';

-- 1) The restriction ----------------------------------------------------------------------------------------------
alter table public.product_offers drop constraint product_offers_balance_only;
alter table public.product_offers add constraint product_offers_balance_only check (
  min_qty is null or (kind = 'discount' and scope = 'products' and channels = '{personal}'::text[]));

create function naturecare_private.discount_patch(p_function regprocedure, p_from text, p_to text, p_all boolean default false) returns void
language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(p_function);
begin
  if position(p_from in d) = 0 then raise exception 'order discount: % does not contain the expected text', p_function; end if;
  if not p_all and position(p_from in substr(d, position(p_from in d) + 1)) > 0 then
    raise exception 'order discount: % contains the text twice', p_function; end if;
  execute replace(d, p_from, p_to);
end $$;

select naturecare_private.discount_patch('naturecare_private.offer_parse(jsonb,uuid)'::regprocedure,
$x$  if (dt is not null or fd) and ch <> '{personal}'::text[] then
    raise exception 'خصم السلة والتوصيل المجاني متاحان الآن في الشراء من الرصيد فقط: اختر قناة «الشراء من الرصيد» وحدها';
  end if;
$x$, '');

-- 2) The order keeps its benefit ------------------------------------------------------------------------------------
alter table public.orders
  add column discount numeric(12,2) not null default 0 constraint orders_discount_check check (discount >= 0),
  add column delivery_discount numeric(12,2) not null default 0 constraint orders_delivery_discount_check check (delivery_discount >= 0),
  add column offer jsonb constraint orders_offer_check check (offer is null or jsonb_typeof(offer) = 'object');
comment on column public.orders.discount is 'The order discount of the basket tier the order took; the company bears it.';
comment on column public.orders.delivery_discount is 'The delivery fee the tier waived: the customer does not pay it, the captain is still paid it.';
comment on column public.orders.offer is 'The basket tier the order took: id, title, min, kind, value, free_delivery, discount, delivery_discount.';

-- 3) The quote ------------------------------------------------------------------------------------------------------
-- A shipping company's fee is never waived: free delivery is the captain's delivery.
create function naturecare_private.area_ships(p_area uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce((select a.fulfillment_mode = 'shipping' from public.delivery_areas a where a.id = p_area), false)
$$;

-- What a tier takes off a counted total.
create function naturecare_private.tier_discount(p_kind text, p_value numeric, p_counted numeric) returns numeric
language sql immutable set search_path = '' as $$
  select case p_kind when 'amount' then least(p_value, p_counted) when 'percent' then round(p_counted * p_value / 100) else 0 end
$$;

-- The live tiers of a channel that take something off the order, lowest threshold first (for the catalogues).
create function naturecare_private.order_tiers(p_channel text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', f.id, 'title', f.title, 'description', f.description, 'min_total', f.min_total,
      'discount_type', f.discount_type, 'discount_value', f.discount_value, 'free_delivery', f.free_delivery,
      'starts_at', f.starts_at, 'ends_at', f.ends_at) order by f.min_total, f.position, f.created_at, f.id), '[]'::jsonb)
  from public.product_offers f
  where f.kind = 'basket' and p_channel = any(f.channels) and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())
    and (f.discount_type is not null or f.free_delivery)
    and (f.total_limit is null or naturecare_private.offer_used(f.id) < f.total_limit)
$$;

-- The console value a customer order counts toward a tier: the lines of the tier whose gift was picked, otherwise the
-- lines without another offer, at the console price of their product.
create function naturecare_private.order_counted(q jsonb, p_tier uuid) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(coalesce((e -> 'offer' ->> 'regular_admin_price')::numeric, p.price) * (e ->> 'qty')::numeric), 0)
  from jsonb_array_elements(case when jsonb_typeof(q -> 'items') = 'array' then q -> 'items' else '[]'::jsonb end) e
    join public.products p on p.id = (e ->> 'product_id')::uuid
  where case when p_tier is null then jsonb_typeof(e -> 'offer') is distinct from 'object'
    else e -> 'offer' ->> 'id' = p_tier::text and e -> 'offer' ->> 'role' = 'basket' end
$$;

-- The benefit of a customer quote: the tier of the gift she picked, otherwise the reached tier with the largest benefit.
-- The quote gains discount, delivery_discount, offer (the tier and what it took off), offers_applied, offer_next (the
-- next tier with what is missing) and its net total.
create function naturecare_private.order_benefit(q jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare tier uuid; counted numeric; fee numeric; ships boolean; b public.product_offers; n public.product_offers;
  d numeric := 0; dd numeric := 0; o jsonb; nx jsonb;
begin
  if jsonb_typeof(q -> 'items') is distinct from 'array' then return q; end if;
  ships := naturecare_private.area_ships(nullif(q ->> 'area_id', '')::uuid);
  fee := case when ships then 0 else coalesce((q ->> 'delivery_fee')::numeric, 0) end;
  select (e -> 'offer' ->> 'id')::uuid into tier from jsonb_array_elements(q -> 'items') e
  where e -> 'offer' ->> 'kind' = 'basket' and e -> 'offer' ->> 'role' = 'free' limit 1;
  counted := naturecare_private.order_counted(q, tier);
  select f.* into b from public.product_offers f
    cross join lateral (select naturecare_private.tier_discount(f.discount_type, f.discount_value, counted)
      + case when f.free_delivery then fee else 0 end benefit) x
  where f.kind = 'basket' and 'customer' = any(f.channels) and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())
    and f.min_total <= counted and (tier is null or f.id = tier) and x.benefit > 0
    and (f.total_limit is null or naturecare_private.offer_used(f.id) < f.total_limit)
  order by x.benefit desc, f.min_total desc, f.position, f.created_at, f.id limit 1;
  if b.id is not null then
    d := naturecare_private.tier_discount(b.discount_type, b.discount_value, counted); dd := case when b.free_delivery then fee else 0 end;
    o := jsonb_build_object('id', b.id, 'title', b.title, 'label', b.title, 'scope', 'order', 'min', b.min_total,
      'kind', coalesce(b.discount_type, 'none'), 'value', coalesce(b.discount_value, 0), 'free_delivery', b.free_delivery,
      'counted', counted, 'discount', d, 'delivery_discount', dd);
  end if;
  if tier is null then
    select f.* into n from public.product_offers f
    where f.kind = 'basket' and 'customer' = any(f.channels) and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())
      and (f.discount_type is not null or f.free_delivery) and f.min_total > counted
      and naturecare_private.tier_discount(f.discount_type, f.discount_value, f.min_total) + case when f.free_delivery then fee else 0 end > d + dd
      and (f.total_limit is null or naturecare_private.offer_used(f.id) < f.total_limit)
    order by f.min_total, f.position, f.created_at, f.id limit 1;
    if n.id is not null then
      nx := jsonb_build_object('id', n.id, 'title', n.title, 'min_total', n.min_total, 'missing', n.min_total - counted,
        'discount_type', n.discount_type, 'discount_value', n.discount_value, 'free_delivery', n.free_delivery and not ships);
    end if;
  end if;
  return q || jsonb_build_object('discount', d, 'delivery_discount', dd, 'offer', o, 'offer_next', nx,
    'offers_applied', case when o is null then '[]'::jsonb else jsonb_build_array(o) end,
    'total', (q ->> 'items_total')::numeric + coalesce((q ->> 'delivery_fee')::numeric, 0) - d - dd);
end $$;

-- After a later step of the quote changes the delivery or adds a fee: the waived delivery follows the final delivery fee
-- of a captain's delivery, and the total stays net. A quote without a tier is left as it is.
create function naturecare_private.quote_settle(q jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare dd numeric; d numeric;
begin
  if jsonb_typeof(q -> 'offer') is distinct from 'object' then return q; end if;
  d := coalesce((q ->> 'discount')::numeric, 0);
  dd := case when (q -> 'offer' ->> 'free_delivery')::boolean and q ->> 'fulfillment' is distinct from 'shipping'
      and not naturecare_private.area_ships(nullif(q ->> 'area_id', '')::uuid)
    then coalesce((q ->> 'delivery_fee')::numeric, 0) else 0 end;
  return q || jsonb_build_object('delivery_discount', dd, 'offer', (q -> 'offer') || jsonb_build_object('delivery_discount', dd),
    'offers_applied', jsonb_build_array((q -> 'offer') || jsonb_build_object('delivery_discount', dd)),
    'total', (q ->> 'items_total')::numeric + coalesce((q ->> 'delivery_fee')::numeric, 0) + coalesce((q ->> 'collection_fee')::numeric, 0) - d - dd);
end $$;

create or replace function naturecare_private.quote_order_before_officer_fee(p_member uuid, p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q jsonb := naturecare_private.quote_order_before_basket(p_member, p_province, p_area, naturecare_private.basket_strip(p_items));
begin
  if jsonb_typeof(p_items) is distinct from 'array' or exists(select 1 from jsonb_array_elements(p_items) e
      where jsonb_typeof(e) = 'object' and e -> 'free_offer' = 'false'::jsonb) then
    return q;
  end if;
  return naturecare_private.order_benefit(naturecare_private.basket_apply(q, false, naturecare_private.basket_choice(p_items)));
end $$;

create or replace function naturecare_private.quote_direct_order_before_officer_fee(p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.order_benefit(naturecare_private.basket_apply(
    naturecare_private.quote_direct_order_before_basket(p_province, p_area, naturecare_private.basket_strip(p_items)),
    false, naturecare_private.basket_choice(p_items)))
$$;

create or replace function naturecare_private.quote_order(p_member uuid, p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.quote_settle(naturecare_private.with_officer_fee(
    naturecare_private.quote_order_before_officer_fee(p_member, p_province, p_area, p_items), p_area))
$$;

create or replace function naturecare_private.quote_direct_order(p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.quote_settle(naturecare_private.with_officer_fee(
    naturecare_private.quote_direct_order_before_officer_fee(p_province, p_area, p_items), p_area))
$$;

select naturecare_private.discount_patch('naturecare_private.quote_order_v2(uuid,uuid,uuid,jsonb,jsonb)'::regprocedure,
$x$  return q || jsonb_build_object('area_fee', fee,$x$, $x$  q := q || jsonb_build_object('area_fee', fee,$x$);
select naturecare_private.discount_patch('naturecare_private.quote_order_v2(uuid,uuid,uuid,jsonb,jsonb)'::regprocedure,
$x$|| extra;
end$x$, $x$|| extra;
  return naturecare_private.quote_settle(q);
end$x$);

-- The administration's quote: the collection bands count the products and the delivery before any discount, as the
-- order's own bands do (shipping_collection_for), and the total stays net.
select naturecare_private.discount_patch('naturecare_private.admin_area_quote(jsonb,uuid)'::regprocedure,
$x$naturecare_private.shipping_fee_for(band_rule->'tiers', (q->>'total')::numeric)$x$,
$x$naturecare_private.shipping_fee_for(band_rule->'tiers', (q->>'items_total')::numeric + (q->>'delivery_fee')::numeric)$x$);
select naturecare_private.discount_patch('naturecare_private.admin_area_quote(jsonb,uuid)'::regprocedure,
$x$  return q;
end$x$, $x$  return naturecare_private.quote_settle(q);
end$x$);

-- 4) Placing the order ----------------------------------------------------------------------------------------------
select naturecare_private.discount_patch('public.commerce_submit_order_v2(uuid,text,uuid,uuid,jsonb,jsonb,jsonb)'::regprocedure,
$x$total = (q ->> 'total')::numeric where id = oid;$x$,
$x$total = (q ->> 'total')::numeric, discount = coalesce((q ->> 'discount')::numeric, 0),
    delivery_discount = coalesce((q ->> 'delivery_discount')::numeric, 0),
    offer = case when jsonb_typeof(q -> 'offer') = 'object' then q -> 'offer' end where id = oid;$x$);
select naturecare_private.discount_patch('public.commerce_submit_order(uuid,text,uuid,uuid,jsonb,jsonb)'::regprocedure,
$x$total=(q->>'total')::numeric where id=oid;$x$,
$x$total=(q->>'total')::numeric,discount=coalesce((q->>'discount')::numeric,0),
  delivery_discount=coalesce((q->>'delivery_discount')::numeric,0),offer=case when jsonb_typeof(q->'offer')='object' then q->'offer' end where id=oid;$x$);
select naturecare_private.discount_patch('naturecare_private.create_admin_area_order(uuid,text,uuid,uuid,uuid,jsonb,jsonb)'::regprocedure,
$x$total=(q->>'total')::numeric where id=oid;$x$,
$x$total=(q->>'total')::numeric,discount=coalesce((q->>'discount')::numeric,0),
  delivery_discount=coalesce((q->>'delivery_discount')::numeric,0),offer=case when jsonb_typeof(q->'offer')='object' then q->'offer' end where id=oid;$x$);

-- The captain's private sale: no delivery fee, so only the discount; it comes off what the customer pays and what he owes.
select naturecare_private.discount_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$declare me uuid := public.my_captain_id();$x$, $x$declare bq jsonb; me uuid := public.my_captain_id();$x$);
select naturecare_private.discount_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$ update public.orders set items_total=sub, list_total=base, total=sub where id=oid;$x$,
$x$ bq := naturecare_private.order_benefit(jsonb_build_object('items_total', sub, 'delivery_fee', 0,
   'items', (select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'qty', i.qty, 'offer', i.offer)) from public.order_items i where i.order_id = oid)));
 update public.orders set items_total=sub, list_total=base, total=sub-(bq->>'discount')::numeric, discount=(bq->>'discount')::numeric,
  offer=case when jsonb_typeof(bq->'offer')='object' then bq->'offer' end where id=oid;$x$);
select naturecare_private.discount_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$'total',sub,'owed',base,'profit',gain)$x$,
$x$'total',sub-(bq->>'discount')::numeric,'owed',base-(bq->>'discount')::numeric,'profit',gain,
  'discount',(bq->>'discount')::numeric,'offer',bq->'offer')$x$);

-- 5) The total stays net --------------------------------------------------------------------------------------------
-- The order's own tier, on the order's lines as they stand: its discount on what it counts now, or nothing below its
-- threshold. The terms are the ones the order took, whatever the tier became since.
create function naturecare_private.order_offer_now(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders; f jsonb; counted numeric; tier uuid; d numeric; dd numeric;
begin
  select * into o from public.orders where id = p_order;
  f := o.offer;
  if jsonb_typeof(f) is distinct from 'object' then return null; end if;
  select (i.offer ->> 'id')::uuid into tier from public.order_items i
  where i.order_id = p_order and i.offer ->> 'kind' = 'basket' and i.offer ->> 'role' = 'free' and i.offer ->> 'id' = f ->> 'id' limit 1;
  counted := naturecare_private.order_counted(jsonb_build_object('items', (select jsonb_agg(jsonb_build_object('product_id', i.product_id,
    'qty', i.qty, 'offer', i.offer)) from public.order_items i where i.order_id = p_order)), tier);
  if counted < (f ->> 'min')::numeric then return null; end if;
  d := naturecare_private.tier_discount(f ->> 'kind', (f ->> 'value')::numeric, counted);
  dd := case when (f ->> 'free_delivery')::boolean and o.fulfillment_type is distinct from 'shipping' then coalesce(o.delivery_fee, 0) else 0 end;
  return f || jsonb_build_object('counted', counted, 'discount', d, 'delivery_discount', dd);
end $$;

create or replace function naturecare_private.retotal_order(p_order uuid) returns numeric
language plpgsql security definer set search_path = '' as $$
declare subtotal numeric; baseline numeric; t numeric; f jsonb;
begin
 select sum(qty*unit_price), sum(qty*list_price) into subtotal, baseline from public.order_items where order_id=p_order;
 f := naturecare_private.order_offer_now(p_order);
 update public.orders set price_adjust=0, items_total=coalesce(subtotal,0), list_total=coalesce(baseline,0),
   discount=coalesce((f->>'discount')::numeric,0), delivery_discount=coalesce((f->>'delivery_discount')::numeric,0), offer=f,
   total=coalesce(subtotal,0)+coalesce(delivery_fee,0)-coalesce((f->>'discount')::numeric,0)-coalesce((f->>'delivery_discount')::numeric,0)
  where id=p_order returning total into t;
 return t;
end $$;

select naturecare_private.discount_patch('naturecare_private.trg_shipping_collection_fee()'::regprocedure,
$x$new.total := new.items_total + new.delivery_fee + coalesce(new.collection_fee, 0);$x$,
$x$new.total := new.items_total + new.delivery_fee + coalesce(new.collection_fee, 0) - new.discount - new.delivery_discount;$x$);
select naturecare_private.discount_patch('public.captain_payment_method_quote(uuid,text)'::regprocedure,
$x$o.items_total + o.delivery_fee + coalesce(after, 0)$x$,
$x$o.items_total + o.delivery_fee + coalesce(after, 0) - o.discount - o.delivery_discount$x$);

-- A captain's price request names what the customer pays: the products take it with the order's discount added back.
select naturecare_private.discount_patch('public.decide_price_request(uuid,boolean,text)'::regprocedure,
$x$target := pr.new_total - o.delivery_fee;$x$, $x$target := pr.new_total - o.delivery_fee + o.discount + o.delivery_discount;$x$, true);
select naturecare_private.discount_patch('public.request_price_change(uuid,numeric,text)'::regprocedure,
$x$if p_new_total < o.delivery_fee then$x$, $x$if p_new_total < o.delivery_fee - o.delivery_discount then$x$);

-- 6) Delivery -------------------------------------------------------------------------------------------------------
-- Every delivery path fixes what the captain owes as the order is delivered; he owes it less the order's discount and
-- the waived delivery (he collected that much less, and his wage stays the delivery fee).
create function naturecare_private.trg_order_offer_owed() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.owed_amount is not null and new.owed_amount <> 0 then
    new.owed_amount := new.owed_amount - new.discount - new.delivery_discount;
  end if;
  return new;
end $$;
create trigger nc_order_offer_owed before update of status on public.orders
  for each row when (new.status = 'delivered' and old.status is distinct from 'delivered' and (new.discount > 0 or new.delivery_discount > 0))
  execute function naturecare_private.trg_order_offer_owed();

-- 7) Returns --------------------------------------------------------------------------------------------------------
-- The customer gets back what she paid for the pieces: their price less their part of the discount. The waived delivery
-- stays the company's: the captain who refunds her owes that much less, down to his wage.
select naturecare_private.discount_patch('naturecare_private.order_return_compute(public.orders,jsonb)'::regprocedure,
$x$refund:=case when all_back then o.items_total-o.wallet_refunded_total when gross>0 then round(picked*o.items_total/gross,2) else 0 end;
 refund:=greatest(0,least(refund,o.items_total-o.wallet_refunded_total));
 if coalesce(o.owed_amount,0)>0 then$x$,
$x$refund:=case when all_back then o.items_total-o.discount-o.wallet_refunded_total when gross>0 then round(picked*(o.items_total-o.discount)/gross,2) else 0 end;
 refund:=greatest(0,least(refund,o.items_total-o.discount-o.wallet_refunded_total));
 if coalesce(o.owed_amount,0)>0 or (o.owed_amount is not null and o.delivery_discount>0) then$x$);
select naturecare_private.discount_patch('naturecare_private.order_return_compute(public.orders,jsonb)'::regprocedure,
$x$   original:=o.owed_amount+prev_owed;
   list_basis:=o.order_source='captain_sale' or (original=o.list_total and o.list_total<>o.items_total);$x$,
$x$   original:=o.owed_amount+prev_owed+o.delivery_discount;
   list_basis:=o.order_source='captain_sale' or (original+o.discount=o.list_total and o.list_total<>o.items_total);$x$);
select naturecare_private.discount_patch('naturecare_private.order_return_compute(public.orders,jsonb)'::regprocedure,
$x$  owed_red:=case when all_back then o.owed_amount when basis_gross>0 then round(basis_picked*original/basis_gross,2) else 0 end;
  owed_red:=greatest(0,least(owed_red,o.owed_amount));$x$,
$x$  owed_red:=case when all_back then o.owed_amount+o.delivery_discount when basis_gross>0 then round(basis_picked*original/basis_gross,2) else 0 end;
  owed_red:=greatest(0,least(owed_red,o.owed_amount+o.delivery_discount));$x$);

-- 8) What the console and the apps read -----------------------------------------------------------------------------
alter function public.admin_order_details(uuid) rename to admin_order_details_before_order_offer;
alter function public.admin_order_details_before_order_offer(uuid) set schema naturecare_private;
create function public.admin_order_details(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := naturecare_private.admin_order_details_before_order_offer(p_order); o public.orders;
begin
  if r is null or r ->> 'order_source' = 'personal_wallet' then return r; end if;
  select * into o from public.orders where id = p_order;
  if o.discount = 0 and o.delivery_discount = 0 then return r; end if;
  -- The company bears the offer: it comes off the company's net, never off anyone's share.
  return r || jsonb_build_object('offer', jsonb_build_object('discount', o.discount, 'delivery_discount', o.delivery_discount,
      'label', o.offer ->> 'title', 'applied', jsonb_build_array(o.offer), 'paid', o.total),
    'breakdown', (r -> 'breakdown') || jsonb_build_object('offer_discount', o.discount + o.delivery_discount,
      'company_net', coalesce((r -> 'breakdown' ->> 'company_net')::numeric, 0) - o.discount - o.delivery_discount));
end $$;

create or replace function naturecare_private.offer_usage(p_offer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with l as (
    select coalesce(sum(i.qty - i.wallet_returned_qty) filter (where coalesce(i.offer ->> 'role', '') not in ('paid', 'trigger', 'basket')), 0) units,
      coalesce(sum(((i.offer ->> 'regular_admin_price')::numeric - (i.offer ->> 'admin_price')::numeric) * (i.qty - i.wallet_returned_qty)), 0) amount
    from public.order_items i join public.orders o on o.id = i.order_id
    where i.offer ->> 'id' = p_offer::text and o.status not in ('cancelled', 'returned')),
  w as (
    select w.order_id, w.discount + w.delivery_discount amount from naturecare_private.personal_orders w join public.orders o on o.id = w.order_id
    where o.status not in ('cancelled', 'returned') and w.offer @> jsonb_build_array(jsonb_build_object('id', p_offer::text))
    union all
    select o.id, o.discount + o.delivery_discount from public.orders o
    where o.offer ->> 'id' = p_offer::text and o.status not in ('cancelled', 'returned'))
  select jsonb_build_object(
    'orders', (select count(distinct x.order_id) from (
        select i.order_id from public.order_items i join public.orders o on o.id = i.order_id
        where i.offer ->> 'id' = p_offer::text and coalesce(i.offer ->> 'role', '') <> 'basket' and o.status not in ('cancelled', 'returned')
        union select order_id from w) x),
    'units', l.units, 'discount_total', l.amount + coalesce((select sum(amount) from w), 0))
  from l
$$;

create or replace function public.commerce_catalog() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.commerce_catalog_before_basket() || jsonb_build_object('basket_offers', naturecare_private.basket_tiers(),
    'order_offers', naturecare_private.order_tiers('customer'))
$$;
create or replace function public.captain_catalog(p_order uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.with_free_offers(public.captain_catalog_before_free_offers(p_order))
    || jsonb_build_object('order_offers', naturecare_private.order_tiers('customer'))
$$;

-- Her order history names the offer and what it took off.
select naturecare_private.discount_patch('public.marketer_order_history(timestamptz,uuid)'::regprocedure,
$x$'total',q.total,'assignment_reason'$x$,
$x$'total',q.total,'discount',q.discount,'delivery_discount',q.delivery_discount,'offer',q.offer,'assignment_reason'$x$);

drop function naturecare_private.discount_patch(regprocedure, text, text, boolean);

revoke all on function naturecare_private.area_ships(uuid), naturecare_private.tier_discount(text, numeric, numeric),
  naturecare_private.order_tiers(text), naturecare_private.order_counted(jsonb, uuid), naturecare_private.order_benefit(jsonb),
  naturecare_private.quote_settle(jsonb), naturecare_private.order_offer_now(uuid), naturecare_private.trg_order_offer_owed(),
  naturecare_private.admin_order_details_before_order_offer(uuid)
  from public, anon, authenticated;
revoke all on function public.admin_order_details(uuid) from public, anon;
grant execute on function public.admin_order_details(uuid) to authenticated;

notify pgrst, 'reload schema';
commit;
