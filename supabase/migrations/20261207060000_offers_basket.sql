-- Louay, 2026-12-07 (docs/offers-variants-plan.ar.md, phase 6): basket-value gift tiers.
-- A new kind next to the discount, the bundle and the gift:
--  * basket: when the order reaches min_total, get_qty pieces of gift_product_id come free.
-- The owner's rules:
--  * the highest tier the order reaches applies: one gift per order;
--  * the threshold is counted on the console prices (products.price, never the marketer's addition, the delivery or any
--    other fee) of the lines that carry no other offer: a discounted line, the pieces of a 1+1 or 2+1 and the product that
--    brings a gift stay out, and the order stays eligible with its other lines. So the gift never combines with another
--    offer;
--  * the gift is its own line at price zero, held from the same stock, with no share, no marketer profit and no point;
--  * the lines counted toward the threshold are stamped role 'basket' (offer_counts() already keeps their points and
--    goals; their shares and profit stay normal);
--  * the gift and the lines counted toward it return together and whole, or stay; an edit never takes the counted lines
--    below the threshold, and products added to an order after it was placed take no gift;
--  * offers work in every sales channel: the marketer app (and the administration ordering for a marketer), the
--    administration's direct order, the personal balance order and the captain's private sale.
-- The personal balance tiers (commerce_settings.personal_offers) stay as they are for now; once a basket tier is reached
-- in a personal order its counted lines carry an offer, so those tiers no longer apply to them (no stacking). Merging
-- them into the engine is planned separately (docs/offers-basket.ar.md).
begin;
set local lock_timeout = '5s';

-- 1) The offers ------------------------------------------------------------------------------------------------------
alter table public.product_offers drop constraint product_offers_kind_check;
alter table public.product_offers add constraint product_offers_kind_check check (kind in ('discount', 'bundle', 'gift', 'basket'));
alter table public.product_offers add column min_total numeric(14,2) constraint product_offers_min_total check (min_total > 0);
alter table public.product_offers drop constraint product_offers_kind_terms;
alter table public.product_offers add constraint product_offers_kind_terms check (
  (kind = 'discount') = (discount_type is not null and discount_value is not null)
  and (kind in ('bundle', 'gift')) = (buy_qty is not null)
  and (kind in ('bundle', 'gift', 'basket')) = (get_qty is not null)
  and (kind in ('gift', 'basket')) = (gift_product_id is not null)
  and (kind = 'basket') = (min_total is not null)
  and (kind <> 'basket' or (scope = 'all' and max_per_order is null)));

-- 2) The engine ------------------------------------------------------------------------------------------------------
-- An offer's used pieces: discounted and free pieces. The lines that bring free pieces (paid, trigger, and the lines
-- counted toward a basket) are not counted.
create or replace function naturecare_private.offer_used(p_offer uuid, p_except uuid default null) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(i.qty - i.wallet_returned_qty), 0)::bigint from public.order_items i join public.orders o on o.id = i.order_id
  where i.offer ->> 'id' = p_offer::text and coalesce(i.offer ->> 'role', '') not in ('paid', 'trigger', 'basket')
    and o.status not in ('cancelled', 'returned') and i.id is distinct from p_except
$$;

-- The limits trigger guards discounted and free pieces only.
create or replace function naturecare_private.offer_line_limits() returns trigger
language plpgsql security definer set search_path = '' as $$
declare f public.product_offers; used bigint;
begin
  if coalesce(new.offer ->> 'role', '') in ('paid', 'trigger', 'basket') then return new; end if;
  if tg_op = 'UPDATE' and new.offer is not distinct from old.offer and new.qty <= old.qty then return new; end if;
  select * into f from public.product_offers where id = (new.offer ->> 'id')::uuid;
  if f.id is null then return new; end if;
  perform pg_advisory_xact_lock(61379, hashtext(f.id::text));
  if f.max_per_order is not null and new.qty > f.max_per_order then
    raise exception 'حد العرض «%» % قطع في الطلب الواحد', f.title, f.max_per_order;
  end if;
  if f.total_limit is not null then
    used := naturecare_private.offer_used(f.id, new.id);
    if used + new.qty > f.total_limit then
      raise exception 'بقي من العرض «%» % قطع فقط', f.title, greatest(f.total_limit - used, 0);
    end if;
  end if;
  return new;
end $$;

-- The live basket tiers, lowest threshold first: switched on, in their window, not spent (the total limit counts gift
-- pieces), with a gift that can be sold. A tier near its limit gives what is left of it.
create function naturecare_private.basket_tiers() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.e order by x.min_total, x.position, x.created_at, x.id), '[]'::jsonb) from (
    select f.min_total, f.position, f.created_at, f.id, jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title,
      'description', f.description, 'min_total', f.min_total, 'get_qty', least(f.get_qty, coalesce(f.total_limit - u.used, f.get_qty)),
      'gift_product_id', g.id, 'gift_name', g.name,
      'gift_image', (select coalesce(v.thumb_url, v.url) from public.product_media v where v.product_id = g.id and v.kind = 'image'
        order by (v.role = 'card') desc, v.position, v.id limit 1),
      'starts_at', f.starts_at, 'ends_at', f.ends_at,
      'remaining', case when f.total_limit is not null then f.total_limit - u.used end) e
    from public.product_offers f
      join public.products g on g.id = f.gift_product_id and g.active and g.archived_at is null
      cross join lateral (select case when f.total_limit is null then 0 else naturecare_private.offer_used(f.id) end used) u
    where f.kind = 'basket' and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())
      and (f.total_limit is null or u.used < f.total_limit)) x
$$;

-- Where a basket worth p_total (the console prices of its lines without an offer) stands: the highest tier it reaches,
-- and the next tier with what it still misses. Null when no tier is live. Only what the marketer may see.
create function naturecare_private.basket_progress(p_total numeric) returns jsonb
language sql stable security definer set search_path = '' as $$
  with v as (
    select jsonb_build_object('id', e -> 'id', 'title', e -> 'title', 'min_total', e -> 'min_total', 'get_qty', e -> 'get_qty',
      'gift_product_id', e -> 'gift_product_id', 'gift_name', e -> 'gift_name') e, (e ->> 'min_total')::numeric m, n
    from jsonb_array_elements(naturecare_private.basket_tiers()) with ordinality x(e, n))
  select case when exists(select 1 from v) then jsonb_build_object('counted_total', p_total,
    'reached', (select e from v where m <= p_total order by m desc, n limit 1),
    'next', (select e || jsonb_build_object('missing', m - p_total) from v where m > p_total order by n limit 1)) end
$$;

-- What an order line keeps of a basket tier. A counted line keeps the console price of its product (regular_admin_price,
-- equal to admin_price: the tier costs nothing on it); the gift keeps the console price of its product for the cost of
-- the offer. offer_public() strips both before anything reaches a marketer.
create function naturecare_private.basket_stamp(p_tier jsonb, p_role text, p_console numeric, p_unit numeric) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object('id', p_tier -> 'id', 'kind', 'basket', 'role', p_role, 'title', p_tier -> 'title',
      'min_total', p_tier -> 'min_total', 'regular_unit_price', p_unit, 'regular_admin_price', p_console,
      'admin_price', case when p_role = 'free' then 0 else p_console end)
    || case when p_role = 'free' then jsonb_build_object('get_qty', p_tier -> 'get_qty', 'gift_product_id', p_tier -> 'gift_product_id')
       else '{}'::jsonb end
$$;

-- The basket on a quote of any channel: the lines without an offer count at the console price of their product. When a
-- tier is reached they are stamped 'basket' and its gift follows them as its own line at price zero. The quote carries
-- `basket` (counted_total, reached, next with missing) whenever a tier is live.
create function naturecare_private.basket_apply(q jsonb, p_personal boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare total numeric; prog jsonb; reached jsonb; lines jsonb := '[]'; ln jsonb; g public.products; first jsonb := q -> 'items' -> 0;
begin
  if jsonb_typeof(q -> 'items') is distinct from 'array' then return q; end if;
  select coalesce(sum(p.price * (e ->> 'qty')::numeric), 0) into total
  from jsonb_array_elements(q -> 'items') e join public.products p on p.id = (e ->> 'product_id')::uuid
  where jsonb_typeof(e -> 'offer') is distinct from 'object';
  prog := naturecare_private.basket_progress(total);
  if prog is null then return q; end if;
  reached := prog -> 'reached';
  if jsonb_typeof(reached) is distinct from 'object' then return q || jsonb_build_object('basket', prog); end if;
  select * into g from public.products where id = (reached ->> 'gift_product_id')::uuid;
  for ln in select value from jsonb_array_elements(q -> 'items') loop
    if jsonb_typeof(ln -> 'offer') is distinct from 'object' then
      ln := ln || jsonb_build_object('offer', naturecare_private.basket_stamp(reached, 'basket',
        (select p.price from public.products p where p.id = (ln ->> 'product_id')::uuid), (ln ->> 'unit_price')::numeric));
    end if;
    lines := lines || jsonb_build_array(ln);
  end loop;
  lines := lines || jsonb_build_array(jsonb_build_object('product_id', g.id, 'name', g.name, 'qty', (reached ->> 'get_qty')::int,
      'unit_price', 0, 'admin_price', 0, 'cost', g.cost, 'offer', naturecare_private.basket_stamp(reached, 'free', g.price, 0))
    || case when p_personal then jsonb_build_object('shares', '[]'::jsonb) else jsonb_build_object('profit', 0, 'price', 0,
      'supervisor_margin', 0, 'profit_cap', 0, 'team_id', first -> 'team_id', 'supervisor_auth_id', first -> 'supervisor_auth_id') end);
  return q || jsonb_build_object('items', lines, 'basket', prog);
end $$;

-- 3) The marketer quote (marketer app, administration ordering for a marketer) ----------------------------------------
-- An edit names the products it adds with "free_offer": false: they take no gift, so such a quote skips the basket.
alter function naturecare_private.quote_order_before_officer_fee(uuid, uuid, uuid, jsonb) rename to quote_order_before_basket;
create function naturecare_private.quote_order_before_officer_fee(p_member uuid, p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q jsonb := naturecare_private.quote_order_before_basket(p_member, p_province, p_area, p_items);
begin
  if jsonb_typeof(p_items) is distinct from 'array' or exists(select 1 from jsonb_array_elements(p_items) e
      where jsonb_typeof(e) = 'object' and e -> 'free_offer' = 'false'::jsonb) then
    return q;
  end if;
  return naturecare_private.basket_apply(q);
end $$;

-- 4) The other channels ---------------------------------------------------------------------------------------------
-- The administration's direct order: its lines sell at the console price; the gift follows them at zero.
alter function naturecare_private.quote_direct_order_before_officer_fee(uuid, uuid, jsonb) rename to quote_direct_order_before_basket;
create function naturecare_private.quote_direct_order_before_officer_fee(p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.basket_apply(naturecare_private.quote_direct_order_before_basket(p_province, p_area, p_items))
$$;

-- The personal balance order. The balance tiers (commerce_settings.personal_offers) count the lines without an offer;
-- once a basket tier is reached its counted lines carry it, so the balance tiers leave the order: no stacking.
alter function naturecare_private.personal_quote_before_officer_fee(uuid, uuid, jsonb) rename to personal_quote_before_basket;
create function naturecare_private.personal_quote_before_officer_fee(p_team uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q jsonb := naturecare_private.basket_apply(naturecare_private.personal_quote_before_basket(p_team, p_area, p_items), true);
begin
  if jsonb_typeof(q -> 'basket' -> 'reached') = 'object' then
    q := q || jsonb_build_object('discount', 0, 'delivery_discount', 0, 'offer', null, 'offers_applied', '[]'::jsonb,
      'total', (q ->> 'items_total')::numeric + (q ->> 'delivery_fee')::numeric);
  end if;
  return q;
end $$;

create function naturecare_private.basket_patch(p_function regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(p_function);
begin
  if position(p_from in d) = 0 then raise exception 'basket: % does not contain the expected text', p_function; end if;
  if position(p_from in substr(d, position(p_from in d) + 1)) > 0 then raise exception 'basket: % contains the text twice', p_function; end if;
  execute replace(d, p_from, p_to);
end $$;

-- The captain's private sale: once its lines are written, those without an offer count at their console price; the
-- gift joins the free pieces, held from his warehouse like any piece (boxes open for it too). The answer carries `basket`.
select naturecare_private.basket_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$frees jsonb := '[]'; fl jsonb; fp public.products;$x$,
$x$frees jsonb := '[]'; fl jsonb; fp public.products; bp jsonb; bt numeric;$x$);
select naturecare_private.basket_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$ for fl in select value from jsonb_array_elements(frees) loop$x$,
$x$ select coalesce(sum(p.price*i.qty),0) into bt from public.order_items i join public.products p on p.id=i.product_id where i.order_id=oid and i.offer is null;
 bp := naturecare_private.basket_progress(bt);
 if jsonb_typeof(bp->'reached')='object' then
  update public.order_items i set offer=naturecare_private.basket_stamp(bp->'reached','basket',p.price,i.unit_price)
  from public.products p where p.id=i.product_id and i.order_id=oid and i.offer is null;
  frees := frees || jsonb_build_array(jsonb_build_object('offer', bp->'reached', 'qty', (bp->'reached'->>'get_qty')::int, 'basket', true));
 end if;
 for fl in select value from jsonb_array_elements(frees) loop$x$);
select naturecare_private.basket_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$   naturecare_private.offer_line(fl->'offer','free',0)||jsonb_build_object('for_product',fl->>'for','regular_admin_price',fp.price,'admin_price',0)) returning id into line;$x$,
$x$   case when (fl->>'basket')::boolean then naturecare_private.basket_stamp(fl->'offer','free',fp.price,0)
   else naturecare_private.offer_line(fl->'offer','free',0)||jsonb_build_object('for_product',fl->>'for','regular_admin_price',fp.price,'admin_price',0) end) returning id into line;$x$);
select naturecare_private.basket_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$'total',sub,'owed',base,'profit',gain);$x$,
$x$'total',sub,'owed',base,'profit',gain)||case when bp is null then '{}'::jsonb else jsonb_build_object('basket',bp) end;$x$);

-- 5) Returns ----------------------------------------------------------------------------------------------------------
-- The pieces of an offer return together and whole, or stay: a free piece with the lines of the product that brought it
-- (phase 5), and a basket gift with every line counted toward its threshold. The personal balance returns check it too.
create or replace function naturecare_private.offer_return_check(p_order uuid, p_items jsonb) returns void
language plpgsql stable security definer set search_path = '' as $$
declare g record;
begin
  for g in
    select f.offer ->> 'title' title, f.offer ->> 'kind' kind, f.qty - f.wallet_returned_qty f_rest, coalesce(kf.qty, 0) f_back, t.rest t_rest, t.back t_back
    from public.order_items f
      left join naturecare_private.order_return_pick(p_items) kf on kf.item_id = f.id
      cross join lateral (select coalesce(sum(i.qty - i.wallet_returned_qty), 0) rest, coalesce(sum(k.qty), 0) back
        from public.order_items i left join naturecare_private.order_return_pick(p_items) k on k.item_id = i.id
        where i.order_id = p_order and case when f.offer ->> 'kind' = 'basket'
          then i.offer ->> 'id' = f.offer ->> 'id' and i.offer ->> 'role' = 'basket'
          else i.product_id = (f.offer ->> 'for_product')::uuid and coalesce(i.offer ->> 'role', '') <> 'free' end) t
    where f.order_id = p_order and f.offer ->> 'role' = 'free'
  loop
    if (g.f_back > 0 or g.t_back > 0) and not (g.f_back = g.f_rest and g.t_back = g.t_rest) then
      if g.kind = 'basket' then
        raise exception 'هدية السلة «%» والمنتجات التي حُسب عليها حدها تُسترجع معاً كاملة، ولا يُسترجع جزء منها وحده. أرجع العرض كاملاً: الهدية وكل منتجاتها', g.title;
      end if;
      raise exception 'قطع العرض «%» المدفوعة والمجانية تُسترجع معاً كاملة، ولا تُسترجع قطعة منها وحدها. أرجع العرض كاملاً', g.title;
    end if;
  end loop;
end $$;

select naturecare_private.basket_patch('public.personal_return_submit(uuid,uuid,text,jsonb,text,boolean)'::regprocedure,
$x$ select sum(l.unit_price*x.qty) into refund from jsonb_to_recordset(packet) as x(item_id uuid,qty integer)$x$,
$x$ perform naturecare_private.offer_return_check(o.id,packet);
 select sum(l.unit_price*x.qty) into refund from jsonb_to_recordset(packet) as x(item_id uuid,qty integer)$x$);

-- 6) Edits -------------------------------------------------------------------------------------------------------------
-- A basket gift whose counted lines (what is left of them, at the console price each kept) fall below its threshold.
create function naturecare_private.basket_short(p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('title', g.offer ->> 'title', 'min_total', g.offer -> 'min_total', 'counted', t.counted)
  from public.order_items g
    cross join lateral (select coalesce(sum((c.qty - c.wallet_returned_qty) * (c.offer ->> 'regular_admin_price')::numeric), 0) counted
      from public.order_items c where c.order_id = p_order and c.offer ->> 'id' = g.offer ->> 'id' and c.offer ->> 'role' = 'basket') t
  where g.order_id = p_order and g.offer ->> 'role' = 'free' and g.offer ->> 'kind' = 'basket' and g.qty > g.wallet_returned_qty
    and t.counted < (g.offer ->> 'min_total')::numeric
  order by g.id limit 1
$$;

create function naturecare_private.basket_check(p_order uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
declare s jsonb := naturecare_private.basket_short(p_order);
begin
  if s is not null then
    raise exception 'لا تنزل قيمة المنتجات المحسوبة في هدية السلة «%» عن حدها (% بأسعار اللوحة)؛ لإزالة الهدية أزل منتجاتها كلها',
      s ->> 'title', s ->> 'min_total';
  end if;
end $$;

-- The captain's edit sends the paid lines only: the gift keeps its place while any of its counted lines stays, and
-- leaves with the last of them; the counted lines never drop below the threshold.
select naturecare_private.basket_patch('public.captain_edit_order(uuid,jsonb,text)'::regprocedure,
$x$t.product_id=(i.offer->>'for_product')::uuid and coalesce(t.offer->>'role','')<>'free')) loop$x$,
$x$case when i.offer->>'kind'='basket' then t.offer->>'id'=i.offer->>'id' and t.offer->>'role'='basket'
    else t.product_id=(i.offer->>'for_product')::uuid and coalesce(t.offer->>'role','')<>'free' end)) loop$x$);
select naturecare_private.basket_patch('public.captain_edit_order(uuid,jsonb,text)'::regprocedure,
$x$ perform naturecare_private.sync_free_lines(p_order);$x$,
$x$ perform naturecare_private.sync_free_lines(p_order);
 perform naturecare_private.basket_check(p_order);$x$);

-- Whatever path changes an order's lines, an offer stays whole when the transaction ends: a free piece needs enough paid
-- pieces of its product behind it, the paid line of a bundle needs its free line, and a basket gift needs its counted
-- lines at its threshold or above.
create or replace function naturecare_private.offer_lines_whole() returns trigger
language plpgsql security definer set search_path = '' as $$
declare oid uuid := case when tg_op = 'DELETE' then old.order_id else new.order_id end; bad text;
begin
  if not exists(select 1 from public.orders where id = oid) then return null; end if;
  select x.title into bad from (
    select f.offer ->> 'title' title from public.order_items f
      cross join lateral (select coalesce(sum(t.qty - t.wallet_returned_qty), 0) paid from public.order_items t where t.order_id = oid
        and t.product_id = (f.offer ->> 'for_product')::uuid and coalesce(t.offer ->> 'role', '') <> 'free') t
    where f.order_id = oid and f.offer ->> 'role' = 'free' and coalesce(f.offer ->> 'kind', '') <> 'basket' and f.qty > f.wallet_returned_qty
      and f.qty - f.wallet_returned_qty > (t.paid / (f.offer ->> 'buy_qty')::int) * (f.offer ->> 'get_qty')::int
    union all
    select p.offer ->> 'title' from public.order_items p where p.order_id = oid and p.offer ->> 'role' = 'paid' and p.qty > p.wallet_returned_qty
      and not exists(select 1 from public.order_items f where f.order_id = oid and f.offer ->> 'role' = 'free'
        and f.offer ->> 'for_product' = p.product_id::text and f.qty > f.wallet_returned_qty)
  ) x limit 1;
  if bad is not null then
    raise exception 'عرض «%» يحتاج قطعه المدفوعة والمجانية معاً؛ أبقِ قطع العرض كاملة أو أزل المنتج كله', bad;
  end if;
  perform naturecare_private.basket_check(oid);
  return null;
end $$;

-- 7) Catalogues: the live tiers at the document level, for the progress bar --------------------------------------------
-- Title, threshold (console prices), gift product, number of gift pieces and end; never an administration price.
alter function public.commerce_catalog() rename to commerce_catalog_before_basket;
revoke all on function public.commerce_catalog_before_basket() from public, anon, authenticated;
create function public.commerce_catalog() returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.commerce_catalog_before_basket() || jsonb_build_object('basket_offers', naturecare_private.basket_tiers())
$$;

alter function public.personal_order_context(uuid) rename to personal_order_context_before_basket;
revoke all on function public.personal_order_context_before_basket(uuid) from public, anon, authenticated;
create function public.personal_order_context(p_team uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.personal_order_context_before_basket(p_team) || jsonb_build_object('basket_offers', naturecare_private.basket_tiers())
$$;

alter function public.captain_catalog(uuid) rename to captain_catalog_before_basket;
revoke all on function public.captain_catalog_before_basket(uuid) from public, anon, authenticated;
create function public.captain_catalog(p_order uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.captain_catalog_before_basket(p_order) || jsonb_build_object('basket_offers', naturecare_private.basket_tiers())
$$;

-- 8) The administration's tools ------------------------------------------------------------------------------------------
-- A basket tier is read with the shared checks of an offer (title, dates, total limit), then its own terms. It covers the
-- whole basket (scope all) and has no per-order limit: one gift per order.
alter function naturecare_private.offer_parse(jsonb, uuid) rename to offer_parse_before_basket;
create function naturecare_private.offer_parse(p jsonb, p_id uuid default null) returns public.product_offers
language plpgsql stable security definer set search_path = '' as $$
declare f public.product_offers; total numeric; got numeric; gift uuid;
begin
  if jsonb_typeof(p) is distinct from 'object' or coalesce(p ->> 'kind', '') <> 'basket' then
    return naturecare_private.offer_parse_before_basket(p, p_id);
  end if;
  f := naturecare_private.offer_parse_before_basket((p - 'max_per_order')
    || '{"kind":"discount","scope":"all","discount_type":"percent","discount_value":1}'::jsonb, p_id);
  begin
    total := (p ->> 'min_total')::numeric; got := (p ->> 'get_qty')::numeric; gift := nullif(p ->> 'gift_product_id', '')::uuid;
  exception when others then raise exception 'قيمة غير صالحة في العرض';
  end;
  if total is null or total <= 0 or total > 1000000000 or total <> round(total, 2) then
    raise exception 'حد قيمة السلة مبلغ موجب بأسعار اللوحة';
  end if;
  if got is null or got <> trunc(got) or got not between 1 and 100 then raise exception 'عدد قطع الهدية من 1 إلى 100'; end if;
  if gift is null or not exists(select 1 from public.products g where g.id = gift and g.active and g.archived_at is null) then
    raise exception 'اختر منتج الهدية من المنتجات المتاحة';
  end if;
  f.kind := 'basket'; f.discount_type := null; f.discount_value := null; f.buy_qty := null; f.max_per_order := null;
  f.get_qty := got; f.gift_product_id := gift; f.min_total := total;
  return f;
end $$;

select naturecare_private.basket_patch('public.admin_save_offer(uuid,jsonb)'::regprocedure,
$x$buy_qty, get_qty, gift_product_id,
      starts_at,$x$,
$x$buy_qty, get_qty, gift_product_id, min_total,
      starts_at,$x$);
select naturecare_private.basket_patch('public.admin_save_offer(uuid,jsonb)'::regprocedure,
$x$f.gift_product_id,
      f.starts_at,$x$,
$x$f.gift_product_id, f.min_total,
      f.starts_at,$x$);
select naturecare_private.basket_patch('public.admin_save_offer(uuid,jsonb)'::regprocedure,
$x$gift_product_id = f.gift_product_id,$x$,
$x$gift_product_id = f.gift_product_id, min_total = f.min_total,$x$);
select naturecare_private.basket_patch('public.admin_offer_action(uuid,text)'::regprocedure,
$x$buy_qty, get_qty, gift_product_id,
      starts_at,$x$,
$x$buy_qty, get_qty, gift_product_id, min_total,
      starts_at,$x$);
select naturecare_private.basket_patch('public.admin_offer_action(uuid,text)'::regprocedure,
$x$f.buy_qty, f.get_qty, f.gift_product_id, case$x$,
$x$f.buy_qty, f.get_qty, f.gift_product_id, f.min_total, case$x$);

-- The usage of an offer: its orders, the discounted and free pieces still sold, and what they cost the administration
-- (the discount, or the console value of the free pieces). The lines counted toward a basket cost nothing and are not
-- pieces of the offer.
create or replace function naturecare_private.offer_usage(p_offer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('orders', count(distinct i.order_id) filter (where coalesce(i.offer ->> 'role', '') <> 'basket'),
    'units', coalesce(sum(i.qty - i.wallet_returned_qty) filter (where coalesce(i.offer ->> 'role', '') not in ('paid', 'trigger', 'basket')), 0),
    'discount_total', coalesce(sum(((i.offer ->> 'regular_admin_price')::numeric - (i.offer ->> 'admin_price')::numeric) * (i.qty - i.wallet_returned_qty)), 0))
  from public.order_items i join public.orders o on o.id = i.order_id
  where i.offer ->> 'id' = p_offer::text and o.status not in ('cancelled', 'returned')
$$;

-- An offer as the console reads it names its free product (gift or basket) with its console price.
create or replace function naturecare_private.offer_json(f public.product_offers) returns jsonb
language sql stable security definer set search_path = '' as $$
  select to_jsonb(f) || jsonb_build_object('status', naturecare_private.offer_status(f), 'usage', naturecare_private.offer_usage(f.id),
    'used', exists(select 1 from public.order_items i where i.offer ->> 'id' = f.id::text),
    'products', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'price', p.price) order by p.name, p.id)
      from public.products p where p.id = any(f.product_ids)), '[]'::jsonb),
    'gift', (select jsonb_build_object('id', g.id, 'name', g.name, 'price', g.price) from public.products g where g.id = f.gift_product_id))
$$;

-- What a basket tier costs before it is saved: the console value and the cost of its gift, each as a share of the
-- threshold, and the other live or scheduled tiers of the ladder.
alter function public.admin_offer_preview(jsonb) rename to admin_offer_preview_before_basket;
revoke all on function public.admin_offer_preview_before_basket(jsonb) from public, anon, authenticated;
create function public.admin_offer_preview(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f public.product_offers; g public.products;
begin
  if not public.is_admin() then raise exception 'غير مسموح: العروض للإدارة'; end if;
  if jsonb_typeof(p) is distinct from 'object' or coalesce(p ->> 'kind', '') <> 'basket' then
    return public.admin_offer_preview_before_basket(p);
  end if;
  f := naturecare_private.offer_parse(p, nullif(p ->> 'id', '')::uuid);
  select * into g from public.products where id = f.gift_product_id;
  return jsonb_build_object('status', naturecare_private.offer_status(f), 'products', '[]'::jsonb, 'basket', jsonb_build_object(
    'min_total', f.min_total, 'get_qty', f.get_qty,
    'gift', jsonb_build_object('id', g.id, 'name', g.name, 'price', g.price, 'cost', g.cost),
    'gift_value', f.get_qty * g.price, 'gift_cost', f.get_qty * g.cost,
    'value_rate', round(f.get_qty * g.price * 100 / f.min_total, 2), 'cost_rate', round(f.get_qty * g.cost * 100 / f.min_total, 2),
    'tiers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title, 'status', naturecare_private.offer_status(o),
        'min_total', o.min_total, 'get_qty', o.get_qty, 'gift_name', x.name) order by o.min_total, o.position, o.created_at)
      from public.product_offers o join public.products x on x.id = o.gift_product_id
      where o.kind = 'basket' and o.id <> f.id and naturecare_private.offer_status(o) in ('active', 'scheduled')), '[]'::jsonb)));
end $$;

drop function naturecare_private.basket_patch(regprocedure, text, text);

revoke all on function naturecare_private.basket_tiers(), naturecare_private.basket_progress(numeric),
  naturecare_private.basket_stamp(jsonb, text, numeric, numeric), naturecare_private.basket_apply(jsonb, boolean),
  naturecare_private.basket_short(uuid), naturecare_private.basket_check(uuid),
  naturecare_private.quote_order_before_basket(uuid, uuid, uuid, jsonb), naturecare_private.quote_order_before_officer_fee(uuid, uuid, uuid, jsonb),
  naturecare_private.quote_direct_order_before_basket(uuid, uuid, jsonb), naturecare_private.quote_direct_order_before_officer_fee(uuid, uuid, jsonb),
  naturecare_private.personal_quote_before_basket(uuid, uuid, jsonb), naturecare_private.personal_quote_before_officer_fee(uuid, uuid, jsonb),
  naturecare_private.offer_parse(jsonb, uuid), naturecare_private.offer_parse_before_basket(jsonb, uuid),
  naturecare_private.offer_used(uuid, uuid), naturecare_private.offer_line_limits(), naturecare_private.offer_return_check(uuid, jsonb),
  naturecare_private.offer_lines_whole(), naturecare_private.offer_usage(uuid), naturecare_private.offer_json(public.product_offers)
  from public, anon, authenticated;
revoke all on function public.commerce_catalog(), public.personal_order_context(uuid), public.captain_catalog(uuid),
  public.admin_offer_preview(jsonb) from public, anon;
grant execute on function public.commerce_catalog(), public.personal_order_context(uuid), public.captain_catalog(uuid),
  public.admin_offer_preview(jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
