-- Louay, 2026-12-07 (docs/offers-variants-plan.ar.md, phase 5): free-piece offers.
-- Two new kinds next to the discount:
--  * bundle: 1+1, 2+1 ... buy buy_qty pieces of a product, get get_qty more of the same product free;
--  * gift: buy buy_qty pieces of a product in the offer's scope, get get_qty pieces of gift_product_id free.
-- The owner's rules:
--  * the free pieces are added to the order automatically and leave the same stock as any piece;
--  * no share (supervisor, manager, deputy) and no marketer profit on the pieces of a 1+1 or 2+1 offer, nor on any free
--    piece: the paid pieces of a bundle sell at the console price;
--  * no points and no goals on a product with an offer;
--  * free offers never stack with 1+1 or 2+1: a line takes one free offer, and a bundle line takes no discount;
--  * the marketer may remove the offer ("offer": false on the item), and the line sells normally again;
--  * offer pieces return together or not at all; an edit never leaves an offer half applied.
-- A free piece is its own order line at price zero, stamped with role 'free' and the product that brought it
-- (for_product). The paid line of a bundle is stamped 'paid'; the product that brings a gift is stamped 'trigger'
-- unless it already sells with a discount.
begin;
set local lock_timeout = '5s';

-- 1) The offers ------------------------------------------------------------------------------------------------------
alter table public.product_offers drop constraint product_offers_kind_check;
alter table public.product_offers add constraint product_offers_kind_check check (kind in ('discount', 'bundle', 'gift'));
alter table public.product_offers alter column discount_type drop not null, alter column discount_value drop not null;
alter table public.product_offers
  add column buy_qty integer check (buy_qty between 1 and 100),
  add column get_qty integer check (get_qty between 1 and 100),
  add column gift_product_id uuid references public.products(id) on delete restrict;
alter table public.product_offers add constraint product_offers_kind_terms check (
  (kind = 'discount') = (discount_type is not null and discount_value is not null)
  and (kind in ('bundle', 'gift')) = (buy_qty is not null and get_qty is not null)
  and (kind = 'gift') = (gift_product_id is not null));

-- 2) The engine ------------------------------------------------------------------------------------------------------
-- An offer's used pieces: discounted pieces and free pieces; the paid pieces that bring free ones are not counted.
create or replace function naturecare_private.offer_used(p_offer uuid, p_except uuid default null) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(i.qty - i.wallet_returned_qty), 0)::bigint from public.order_items i join public.orders o on o.id = i.order_id
  where i.offer ->> 'id' = p_offer::text and coalesce(i.offer ->> 'role', '') not in ('paid', 'trigger')
    and o.status not in ('cancelled', 'returned') and i.id is distinct from p_except
$$;

-- The live free-piece offer a product brings now: the first by position among the bundles and gifts in their window,
-- switched on and not spent, whose free product can be sold.
create function naturecare_private.free_offer_for(p_product uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title, 'description', f.description,
    'buy_qty', f.buy_qty, 'get_qty', f.get_qty, 'gift_product_id', g.id, 'gift_name', g.name,
    'starts_at', f.starts_at, 'ends_at', f.ends_at, 'max_per_order', f.max_per_order,
    'remaining', case when f.total_limit is not null then f.total_limit - naturecare_private.offer_used(f.id) end)
  from public.products p
    join public.product_offers f on f.kind in ('bundle', 'gift') and f.active and f.starts_at <= now()
      and (f.ends_at is null or f.ends_at > now()) and naturecare_private.offer_covers(f, p)
    join public.products g on g.id = coalesce(f.gift_product_id, p.id) and g.active and g.archived_at is null
  where p.id = p_product and (f.total_limit is null or naturecare_private.offer_used(f.id) < f.total_limit)
  order by f.position, f.created_at, f.id limit 1
$$;

-- The free pieces a paid quantity brings, within the offer's limits.
create function naturecare_private.free_pieces(p_offer jsonb, p_qty integer) returns integer
language sql immutable set search_path = '' as $$
  select case when p_offer is null or p_qty < (p_offer ->> 'buy_qty')::int then 0 else
    least((p_qty / (p_offer ->> 'buy_qty')::int) * (p_offer ->> 'get_qty')::int,
      coalesce((p_offer ->> 'max_per_order')::int, 1000000), coalesce((p_offer ->> 'remaining')::int, 1000000)) end
$$;

-- The limits trigger guards discounted and free pieces only.
create or replace function naturecare_private.offer_line_limits() returns trigger
language plpgsql security definer set search_path = '' as $$
declare f public.product_offers; used bigint;
begin
  if coalesce(new.offer ->> 'role', '') in ('paid', 'trigger') then return new; end if;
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

-- No share on the pieces of a bundle or on a free piece. fix_line stamps the line before it writes the snapshot.
create or replace function naturecare_private.snapshot_leader_shares() returns trigger
language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams; s public.commerce_settings;
begin
  select * into t from public.sales_teams where id = new.team_id;
  select * into s from public.commerce_settings where id;
  new.manager_auth_id := t.manager_id;
  new.deputy_auth_id := t.deputy_id;
  new.manager_share := case when t.manager_id is null then 0 else round(new.admin_price * coalesce(s.manager_rate, 0) / 100, 2) end;
  new.deputy_share := case when t.deputy_id is null then 0 else round(new.admin_price * coalesce(s.deputy_rate, 0) / 100, 2) end;
  if exists(select 1 from public.order_items i where i.id = new.item_id and i.offer ->> 'role' in ('paid', 'free')) then
    new.manager_share := 0; new.deputy_share := 0;
  end if;
  return new;
end $$;

-- What a quote line of a free piece looks like. The free line keeps the regular administration price of its product
-- (offer.regular_admin_price) for the cost of the offer; offer_public() strips it before anything reaches a marketer.
create function naturecare_private.free_line(p_offer jsonb, p_for uuid, p_qty integer, p_team jsonb, p_supervisor jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('product_id', g.id, 'name', g.name, 'qty', p_qty, 'profit', 0, 'price', 0, 'unit_price', 0,
    'admin_price', 0, 'supervisor_margin', 0, 'profit_cap', 0, 'cost', g.cost, 'team_id', p_team, 'supervisor_auth_id', p_supervisor,
    'offer', naturecare_private.offer_line(p_offer, 'free', 0)
      || jsonb_build_object('for_product', p_for, 'regular_admin_price', g.price, 'admin_price', 0))
  from public.products g where g.id = (p_offer ->> 'gift_product_id')::uuid
$$;

-- 3) The marketer quote ------------------------------------------------------------------------------------------------
-- An item with "free_offer": false takes no free offer: products added to an order after it was placed.
-- Lines that reach a free offer's condition: a bundle line is quoted without discount and without profit, then sells at
-- the console price with no share; a gift's product keeps its own price. The free lines follow the quoted lines.
alter function naturecare_private.quote_order_before_officer_fee(uuid, uuid, uuid, jsonb) rename to quote_order_before_free_pieces;
create function naturecare_private.quote_order_before_officer_fee(p_member uuid, p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare it jsonb; f jsonb; frees jsonb := '{}'; plain jsonb := '[]'; q jsonb; ln jsonb; lines jsonb := '[]'; extra jsonb := '[]';
  sub numeric := 0; n integer;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then
    return naturecare_private.quote_order_before_free_pieces(p_member, p_province, p_area, p_items);
  end if;
  for it in select value from jsonb_array_elements(p_items) loop
    f := null;
    if jsonb_typeof(it) = 'object' and it -> 'offer' is distinct from 'false'::jsonb and it -> 'free_offer' is distinct from 'false'::jsonb
      and it ->> 'product_id' ~* '^[0-9a-f-]{36}$'
      and coalesce(it ->> 'qty', '') ~ '^[0-9]{1,5}$' then
      f := naturecare_private.free_offer_for((it ->> 'product_id')::uuid);
      if naturecare_private.free_pieces(f, (it ->> 'qty')::int) = 0 then f := null; end if;
    end if;
    if f is null then
      plain := plain || jsonb_build_array(it);
    else
      frees := frees || jsonb_build_object(it ->> 'product_id', f);
      plain := plain || jsonb_build_array(case when f ->> 'kind' = 'bundle' then it || '{"offer":false,"profit":0}'::jsonb else it end);
    end if;
  end loop;
  q := naturecare_private.quote_order_before_free_pieces(p_member, p_province, p_area, plain);
  if frees = '{}'::jsonb then return q; end if;
  for ln in select value from jsonb_array_elements(q -> 'items') loop
    f := frees -> (ln ->> 'product_id');
    if f is not null then
      n := naturecare_private.free_pieces(f, (ln ->> 'qty')::int);
      if f ->> 'kind' = 'bundle' then
        ln := (ln - 'offer') || jsonb_build_object('profit', 0, 'price', ln -> 'admin_price', 'unit_price', ln -> 'admin_price',
          'supervisor_margin', 0, 'offer', naturecare_private.offer_line(f, 'paid', (ln ->> 'price')::numeric));
      elsif jsonb_typeof(ln -> 'offer') is distinct from 'object' then
        ln := ln || jsonb_build_object('offer', naturecare_private.offer_line(f, 'trigger', (ln ->> 'price')::numeric));
      end if;
      extra := extra || jsonb_build_array(naturecare_private.free_line(f, (ln ->> 'product_id')::uuid, n, ln -> 'team_id', ln -> 'supervisor_auth_id'));
    end if;
    lines := lines || jsonb_build_array(ln);
    sub := sub + (ln ->> 'unit_price')::numeric * (ln ->> 'qty')::numeric;
  end loop;
  return q || jsonb_build_object('items', lines || extra, 'items_total', sub, 'total', sub + (q ->> 'delivery_fee')::numeric);
end $$;

-- 4) The marketer catalogue -----------------------------------------------------------------------------------------------
-- A product that brings a free offer carries it as free_offer (with the price of each paid piece of a bundle), and no
-- points. The discount, if any, stays in offer: it applies below the free offer's condition.
create function naturecare_private.with_free_offer(p jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when f is null then p else p || jsonb_build_object('marketer_points', 0, 'point_campaigns', '[]'::jsonb,
      'free_offer', (f - 'remaining') || jsonb_build_object('remaining', f -> 'remaining',
        'unit_price', case when f ->> 'kind' = 'bundle' then (select pr.price from public.products pr where pr.id = (p ->> 'id')::uuid) end)) end
  from (select naturecare_private.free_offer_for((p ->> 'id')::uuid) f) x
$$;

alter function public.commerce_catalog() rename to commerce_catalog_before_free_pieces;
revoke all on function public.commerce_catalog_before_free_pieces() from public, anon, authenticated;
create function public.commerce_catalog() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.commerce_catalog_before_free_pieces();
begin
  return doc || jsonb_build_object('products', coalesce((select jsonb_agg(
      naturecare_private.with_free_offer(p) || case when jsonb_typeof(p -> 'options') = 'array' then jsonb_build_object('options',
        (select coalesce(jsonb_agg(naturecare_private.with_free_offer(o) order by k), '[]'::jsonb) from jsonb_array_elements(p -> 'options') with ordinality y(o, k)))
      else '{}'::jsonb end order by e.ord)
    from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) with ordinality e(p, ord)), '[]'::jsonb));
end $$;

-- 5) The administration's tools ------------------------------------------------------------------------------------------
-- A free-piece offer is read with the shared checks of an offer (title, scope, dates, limits), then its own terms.
alter function naturecare_private.offer_parse(jsonb, uuid) rename to offer_parse_before_free_pieces;
create function naturecare_private.offer_parse(p jsonb, p_id uuid default null) returns public.product_offers
language plpgsql stable security definer set search_path = '' as $$
declare f public.product_offers; kind text := coalesce(nullif(p ->> 'kind', ''), 'discount'); buy numeric; got numeric; gift uuid;
begin
  if jsonb_typeof(p) is distinct from 'object' or kind not in ('bundle', 'gift') then
    return naturecare_private.offer_parse_before_free_pieces(p, p_id);
  end if;
  f := naturecare_private.offer_parse_before_free_pieces(p || '{"kind":"discount","discount_type":"percent","discount_value":1}'::jsonb, p_id);
  begin
    buy := (p ->> 'buy_qty')::numeric; got := (p ->> 'get_qty')::numeric; gift := nullif(p ->> 'gift_product_id', '')::uuid;
  exception when others then raise exception 'قيمة غير صالحة في العرض';
  end;
  if buy is null or buy <> trunc(buy) or buy not between 1 and 100 then raise exception 'عدد القطع المدفوعة من 1 إلى 100'; end if;
  if got is null or got <> trunc(got) or got not between 1 and 100 then raise exception 'عدد القطع المجانية من 1 إلى 100'; end if;
  if kind = 'gift' then
    if gift is null or not exists(select 1 from public.products g where g.id = gift and g.active and g.archived_at is null) then
      raise exception 'اختر المنتج المجاني من المنتجات المتاحة';
    end if;
  else
    gift := null;
  end if;
  f.kind := kind; f.discount_type := null; f.discount_value := null;
  f.buy_qty := buy; f.get_qty := got; f.gift_product_id := gift;
  return f;
end $$;

-- The usage of an offer: its orders, the discounted and free pieces still sold, and what they cost the administration
-- (the discount, or the console value of the free pieces).
create or replace function naturecare_private.offer_usage(p_offer uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('orders', count(distinct i.order_id),
    'units', coalesce(sum(i.qty - i.wallet_returned_qty) filter (where coalesce(i.offer ->> 'role', '') not in ('paid', 'trigger')), 0),
    'discount_total', coalesce(sum(((i.offer ->> 'regular_admin_price')::numeric - (i.offer ->> 'admin_price')::numeric) * (i.qty - i.wallet_returned_qty)), 0))
  from public.order_items i join public.orders o on o.id = i.order_id
  where i.offer ->> 'id' = p_offer::text and o.status not in ('cancelled', 'returned')
$$;

-- What a free-piece offer does to each product before it is saved: the paid pieces of one set at the console price, the
-- cost of the set with its free pieces, and the company's margin on it; other live offers reaching the product.
alter function public.admin_offer_preview(jsonb) rename to admin_offer_preview_before_free_pieces;
revoke all on function public.admin_offer_preview_before_free_pieces(jsonb) from public, anon, authenticated;
create function public.admin_offer_preview(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f public.product_offers;
begin
  if not public.is_admin() then raise exception 'غير مسموح: العروض للإدارة'; end if;
  if jsonb_typeof(p) is distinct from 'object' or coalesce(p ->> 'kind', 'discount') not in ('bundle', 'gift') then
    return public.admin_offer_preview_before_free_pieces(p);
  end if;
  f := naturecare_private.offer_parse(p, nullif(p ->> 'id', '')::uuid);
  return jsonb_build_object('status', naturecare_private.offer_status(f), 'products', coalesce((select jsonb_agg(jsonb_build_object(
      'product_id', x.id, 'name', x.name, 'regular_price', x.price, 'price', x.price, 'cost', x.cost, 'buy_qty', f.buy_qty, 'get_qty', f.get_qty,
      'gift', jsonb_build_object('id', g.id, 'name', g.name, 'price', g.price, 'cost', g.cost),
      'set_price', y.set_price, 'set_cost', y.set_cost, 'margin', y.set_price - y.set_cost, 'below_cost', y.set_price < y.set_cost,
      'other_offers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title, 'kind', o.kind, 'status', naturecare_private.offer_status(o),
          'price', naturecare_private.offer_price(o.discount_type, o.discount_value, x.price)) order by o.position, o.created_at)
        from public.product_offers o where o.id <> f.id and naturecare_private.offer_status(o) in ('active', 'scheduled')
          and naturecare_private.offer_covers(o, x)), '[]'::jsonb)) order by x.name, x.id)
    from naturecare_private.offer_scope_products(f) x
      join public.products g on g.id = coalesce(f.gift_product_id, x.id)
      cross join lateral (select f.buy_qty * x.price set_price, f.buy_qty * coalesce(x.cost, 0) + f.get_qty * coalesce(g.cost, 0) set_cost) y), '[]'::jsonb));
end $$;
revoke all on function public.admin_offer_preview(jsonb) from public, anon;
grant execute on function public.admin_offer_preview(jsonb) to authenticated;

create function naturecare_private.free_patch(p_function regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(p_function);
begin
  if position(p_from in d) = 0 then raise exception 'free pieces: % does not contain the expected text', p_function; end if;
  if position(p_from in substr(d, position(p_from in d) + 1)) > 0 then raise exception 'free pieces: % contains the text twice', p_function; end if;
  execute replace(d, p_from, p_to);
end $$;

select naturecare_private.free_patch('public.admin_save_offer(uuid,jsonb)'::regprocedure,
$x$  f := naturecare_private.offer_parse(p, p_id);$x$,
$x$  f := naturecare_private.offer_parse(p, p_id);
  if previous.id is not null and previous.kind <> f.kind then raise exception 'لا يتغير نوع العرض بعد إنشائه؛ أنشئ عرضاً جديداً'; end if;$x$);
select naturecare_private.free_patch('public.admin_save_offer(uuid,jsonb)'::regprocedure,
$x$collection_id, discount_type, discount_value,
      starts_at,$x$,
$x$collection_id, discount_type, discount_value, buy_qty, get_qty, gift_product_id,
      starts_at,$x$);
select naturecare_private.free_patch('public.admin_save_offer(uuid,jsonb)'::regprocedure,
$x$f.collection_id, f.discount_type, f.discount_value,
      f.starts_at,$x$,
$x$f.collection_id, f.discount_type, f.discount_value, f.buy_qty, f.get_qty, f.gift_product_id,
      f.starts_at,$x$);
select naturecare_private.free_patch('public.admin_save_offer(uuid,jsonb)'::regprocedure,
$x$discount_type = f.discount_type, discount_value = f.discount_value,$x$,
$x$discount_type = f.discount_type, discount_value = f.discount_value,
      buy_qty = f.buy_qty, get_qty = f.get_qty, gift_product_id = f.gift_product_id,$x$);
select naturecare_private.free_patch('public.admin_offer_action(uuid,text)'::regprocedure,
$x$collection_id, discount_type, discount_value,
      starts_at,$x$,
$x$collection_id, discount_type, discount_value, buy_qty, get_qty, gift_product_id,
      starts_at,$x$);
select naturecare_private.free_patch('public.admin_offer_action(uuid,text)'::regprocedure,
$x$f.discount_type,
      f.discount_value,$x$,
$x$f.discount_type,
      f.discount_value, f.buy_qty, f.get_qty, f.gift_product_id,$x$);

-- 6) Returns ----------------------------------------------------------------------------------------------------------
-- The pieces of an offer (a free line and the lines of the product that brought it) return together and whole, or stay.
create function naturecare_private.offer_return_check(p_order uuid, p_items jsonb) returns void
language plpgsql stable security definer set search_path = '' as $$
declare g record;
begin
  for g in
    select f.offer ->> 'title' title, f.qty - f.wallet_returned_qty f_rest, coalesce(kf.qty, 0) f_back, t.rest t_rest, t.back t_back
    from public.order_items f
      left join naturecare_private.order_return_pick(p_items) kf on kf.item_id = f.id
      cross join lateral (select coalesce(sum(i.qty - i.wallet_returned_qty), 0) rest, coalesce(sum(k.qty), 0) back
        from public.order_items i left join naturecare_private.order_return_pick(p_items) k on k.item_id = i.id
        where i.order_id = p_order and i.product_id = (f.offer ->> 'for_product')::uuid and coalesce(i.offer ->> 'role', '') <> 'free') t
    where f.order_id = p_order and f.offer ->> 'role' = 'free'
  loop
    if (g.f_back > 0 or g.t_back > 0) and not (g.f_back = g.f_rest and g.t_back = g.t_rest) then
      raise exception 'قطع العرض «%» المدفوعة والمجانية تُسترجع معاً كاملة، ولا تُسترجع قطعة منها وحدها. أرجع العرض كاملاً', g.title;
    end if;
  end loop;
end $$;

select naturecare_private.free_patch('naturecare_private.order_return_compute(public.orders,jsonb)'::regprocedure,
$x$ select sum(i.qty*i.unit_price),sum(coalesce(k.qty,0)*i.unit_price)$x$,
$x$ perform naturecare_private.offer_return_check(o.id,packet);
 select sum(i.qty*i.unit_price),sum(coalesce(k.qty,0)*i.unit_price)$x$);

-- 7) Edits -------------------------------------------------------------------------------------------------------------
-- Free offers apply when an order is placed. Products added to it later sell without them.
select naturecare_private.free_patch('public.captain_edit_order(uuid,jsonb,text)'::regprocedure,
$x$'qty',it.qty::int,'profit',(terms->>'saved_profit')::numeric)$x$,
$x$'qty',it.qty::int,'profit',(terms->>'saved_profit')::numeric,'free_offer',false)$x$);
select naturecare_private.free_patch('naturecare_private.order_product_terms(public.orders,uuid)'::regprocedure,
$x$jsonb_build_object('product_id',p_product,'qty',1,'profit',0)$x$,
$x$jsonb_build_object('product_id',p_product,'qty',1,'profit',0,'free_offer',false)$x$);
select naturecare_private.free_patch('public.edit_order(uuid,jsonb,jsonb)'::regprocedure,
$x$jsonb_build_object('product_id',it->>'product_id','qty',it->'qty','profit',0)$x$,
$x$jsonb_build_object('product_id',it->>'product_id','qty',it->'qty','profit',0,'free_offer',false)$x$);
select naturecare_private.free_patch('public.edit_order(uuid,jsonb,jsonb)'::regprocedure,
$x$'profit',coalesce(nullif(it->>'unit_price','')::numeric,b)-b)$x$,
$x$'profit',coalesce(nullif(it->>'unit_price','')::numeric,b)-b,'free_offer',false)$x$);
select naturecare_private.free_patch('naturecare_private.decide_order_edit(uuid,boolean,jsonb,text,boolean,text)'::regprocedure,
$x$jsonb_build_object('product_id',x->>'product_id','qty',(x->>'qty')::int,'profit',amount)$x$,
$x$jsonb_build_object('product_id',x->>'product_id','qty',(x->>'qty')::int,'profit',amount,'free_offer',false)$x$);

-- The free pieces follow the paid quantity of their product when the captain edits an order: the paid line is the line
-- an edit names, the free line keeps its place while its product stays, and leaves with it.
create function naturecare_private.sync_free_lines(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare f record; n integer;
begin
  for f in select i.id, i.qty, i.offer, p.name, po.max_per_order,
      coalesce((select sum(t.qty - t.wallet_returned_qty) from public.order_items t where t.order_id = p_order
        and t.product_id = (i.offer ->> 'for_product')::uuid and coalesce(t.offer ->> 'role', '') <> 'free'), 0)::integer paid
    from public.order_items i join public.products p on p.id = (i.offer ->> 'for_product')::uuid
      left join public.product_offers po on po.id = (i.offer ->> 'id')::uuid
    where i.order_id = p_order and i.offer ->> 'role' = 'free' and i.wallet_returned_qty = 0 order by i.id loop
    n := least((f.paid / (f.offer ->> 'buy_qty')::int) * (f.offer ->> 'get_qty')::int, coalesce(f.max_per_order, 1000000));
    if n = 0 then
      raise exception 'لا تنزل كمية «%» عن شرط العرض «%» (% قطع على الأقل)؛ لإزالة العرض أزل المنتج كله',
        f.name, f.offer ->> 'title', f.offer ->> 'buy_qty';
    end if;
    if n <> f.qty then update public.order_items set qty = n where id = f.id; end if;
  end loop;
end $$;

select naturecare_private.free_patch('public.captain_edit_order(uuid,jsonb,text)'::regprocedure,
$x$where order_id=p_order and product_id=it.product_id order by id limit 1;$x$,
$x$where order_id=p_order and product_id=it.product_id and coalesce(offer->>'role','')<>'free' order by id limit 1;$x$);
select naturecare_private.free_patch('public.captain_edit_order(uuid,jsonb,text)'::regprocedure,
$x$  where i.order_id=p_order and not (i.id=any(kept)) loop$x$,
$x$  where i.order_id=p_order and not (i.id=any(kept)) and not (coalesce(i.offer->>'role','')='free' and exists(select 1 from public.order_items t
   where t.order_id=p_order and t.id=any(kept) and t.product_id=(i.offer->>'for_product')::uuid and coalesce(t.offer->>'role','')<>'free')) loop$x$);
select naturecare_private.free_patch('public.captain_edit_order(uuid,jsonb,text)'::regprocedure,
$x$ perform naturecare_private.sync_order_reservation(p_order);$x$,
$x$ perform naturecare_private.sync_free_lines(p_order);
 perform naturecare_private.sync_order_reservation(p_order);$x$);

-- Whatever path changes an order's lines, an offer stays whole when the transaction ends: a free line needs enough paid
-- pieces of its product behind it, and the paid line of a bundle needs its free line.
create function naturecare_private.offer_lines_whole() returns trigger
language plpgsql security definer set search_path = '' as $$
declare oid uuid := case when tg_op = 'DELETE' then old.order_id else new.order_id end; bad text;
begin
  if not exists(select 1 from public.orders where id = oid) then return null; end if;
  select x.title into bad from (
    select f.offer ->> 'title' title from public.order_items f
      cross join lateral (select coalesce(sum(t.qty - t.wallet_returned_qty), 0) paid from public.order_items t where t.order_id = oid
        and t.product_id = (f.offer ->> 'for_product')::uuid and coalesce(t.offer ->> 'role', '') <> 'free') t
    where f.order_id = oid and f.offer ->> 'role' = 'free' and f.qty > f.wallet_returned_qty
      and f.qty - f.wallet_returned_qty > (t.paid / (f.offer ->> 'buy_qty')::int) * (f.offer ->> 'get_qty')::int
    union all
    select p.offer ->> 'title' from public.order_items p where p.order_id = oid and p.offer ->> 'role' = 'paid' and p.qty > p.wallet_returned_qty
      and not exists(select 1 from public.order_items f where f.order_id = oid and f.offer ->> 'role' = 'free'
        and f.offer ->> 'for_product' = p.product_id::text and f.qty > f.wallet_returned_qty)
  ) x limit 1;
  if bad is not null then
    raise exception 'عرض «%» يحتاج قطعه المدفوعة والمجانية معاً؛ أبقِ قطع العرض كاملة أو أزل المنتج كله', bad;
  end if;
  return null;
end $$;
create constraint trigger nc_offer_lines_whole after insert or update of qty, wallet_returned_qty, offer, product_id or delete
  on public.order_items deferrable initially deferred for each row execute function naturecare_private.offer_lines_whole();

-- 8) The captain's order lists name what each line sells with (never an administration price).
select naturecare_private.free_patch('public.working_orders(integer,uuid)'::regprocedure,
$x$'unit_price',i.unit_price,'list_price',i.list_price,'products',jsonb_build_object('name',p.name))$x$,
$x$'unit_price',i.unit_price,'list_price',i.list_price,'products',jsonb_build_object('name',p.name),
     'offer',i.offer-'regular_admin_price'-'admin_price')$x$);

-- 9) The other channels ---------------------------------------------------------------------------------------------
-- The administration's direct order: the paid pieces of a bundle sell at the console price, without the discount.
alter function naturecare_private.quote_direct_order_before_officer_fee(uuid, uuid, jsonb) rename to quote_direct_order_before_free_pieces;
create function naturecare_private.quote_direct_order_before_officer_fee(p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q jsonb; ln jsonb; f jsonb; lines jsonb := '[]'; extra jsonb := '[]'; sub numeric := 0; skip text[] := '{}'; n integer; regular numeric;
begin
  if jsonb_typeof(p_items) = 'array' then
    select coalesce(array_agg(value ->> 'product_id'), '{}') into skip from jsonb_array_elements(p_items)
    where jsonb_typeof(value) = 'object' and (value -> 'offer' = 'false'::jsonb or value -> 'free_offer' = 'false'::jsonb);
  end if;
  q := naturecare_private.quote_direct_order_before_free_pieces(p_province, p_area, p_items);
  for ln in select value from jsonb_array_elements(q -> 'items') loop
    f := case when not (ln ->> 'product_id' = any(skip)) then naturecare_private.free_offer_for((ln ->> 'product_id')::uuid) end;
    n := naturecare_private.free_pieces(f, (ln ->> 'qty')::int);
    if n > 0 then
      if f ->> 'kind' = 'bundle' then
        regular := coalesce((ln -> 'offer' ->> 'regular_admin_price')::numeric, (ln ->> 'unit_price')::numeric);
        ln := (ln - 'offer') || jsonb_build_object('unit_price', regular, 'offer', naturecare_private.offer_line(f, 'paid', regular));
      elsif jsonb_typeof(ln -> 'offer') is distinct from 'object' then
        ln := ln || jsonb_build_object('offer', naturecare_private.offer_line(f, 'trigger', (ln ->> 'unit_price')::numeric));
      end if;
      extra := extra || jsonb_build_array(naturecare_private.free_line(f, (ln ->> 'product_id')::uuid, n, null, null));
    end if;
    lines := lines || jsonb_build_array(ln);
    sub := sub + (ln ->> 'unit_price')::numeric * (ln ->> 'qty')::numeric;
  end loop;
  if extra = '[]'::jsonb then return q; end if;
  return q || jsonb_build_object('items', lines || extra, 'items_total', sub, 'total', sub + (q ->> 'delivery_fee')::numeric);
end $$;

-- The personal balance order: the pieces of a bundle at the console price with no share; the free pieces at zero. The
-- personal policy's own offers and order tier count the lines without an offer only.
alter function naturecare_private.personal_quote_before_officer_fee(uuid, uuid, jsonb) rename to personal_quote_before_free_pieces;
create function naturecare_private.personal_quote_before_officer_fee(p_team uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare it jsonb; f jsonb; frees jsonb := '{}'; plain jsonb := '[]'; q jsonb; ln jsonb; lines jsonb := '[]'; extra jsonb := '[]';
  sub numeric := 0; n integer; rest jsonb := '[]'; rest_sub numeric := 0; res jsonb; fee numeric;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then
    return naturecare_private.personal_quote_before_free_pieces(p_team, p_area, p_items);
  end if;
  for it in select value from jsonb_array_elements(p_items) loop
    f := null;
    if jsonb_typeof(it) = 'object' and it -> 'offer' is distinct from 'false'::jsonb and it -> 'free_offer' is distinct from 'false'::jsonb
      and it ->> 'product_id' ~* '^[0-9a-f-]{36}$' and coalesce(it ->> 'qty', '') ~ '^[0-9]{1,5}$' then
      f := naturecare_private.free_offer_for((it ->> 'product_id')::uuid);
      if naturecare_private.free_pieces(f, (it ->> 'qty')::int) = 0 then f := null; end if;
    end if;
    if f is not null then frees := frees || jsonb_build_object(it ->> 'product_id', f); end if;
    plain := plain || jsonb_build_array(case when f ->> 'kind' = 'bundle' then it || '{"offer":false}'::jsonb else it end);
  end loop;
  q := naturecare_private.personal_quote_before_free_pieces(p_team, p_area, plain);
  if frees = '{}'::jsonb then return q; end if;
  for ln in select value from jsonb_array_elements(q -> 'items') loop
    f := frees -> (ln ->> 'product_id');
    if f is not null then
      n := naturecare_private.free_pieces(f, (ln ->> 'qty')::int);
      if f ->> 'kind' = 'bundle' then
        ln := (ln - 'offer') || jsonb_build_object('unit_price', ln -> 'admin_price', 'shares', '[]'::jsonb,
          'offer', naturecare_private.offer_line(f, 'paid', (ln ->> 'unit_price')::numeric));
      elsif jsonb_typeof(ln -> 'offer') is distinct from 'object' then
        ln := ln || jsonb_build_object('offer', naturecare_private.offer_line(f, 'trigger', (ln ->> 'unit_price')::numeric));
      end if;
      extra := extra || jsonb_build_array(jsonb_build_object('product_id', g.id, 'name', g.name, 'qty', n, 'unit_price', 0, 'admin_price', 0,
        'cost', g.cost, 'shares', '[]'::jsonb, 'offer', naturecare_private.offer_line(f, 'free', 0)
          || jsonb_build_object('for_product', ln ->> 'product_id', 'regular_admin_price', g.price, 'admin_price', 0)))
        from public.products g where g.id = (f ->> 'gift_product_id')::uuid;
    end if;
    lines := lines || jsonb_build_array(ln);
    sub := sub + (ln ->> 'unit_price')::numeric * (ln ->> 'qty')::numeric;
    if jsonb_typeof(ln -> 'offer') is distinct from 'object' then
      rest := rest || jsonb_build_array(ln); rest_sub := rest_sub + (ln ->> 'unit_price')::numeric * (ln ->> 'qty')::numeric;
    end if;
  end loop;
  fee := (q ->> 'delivery_fee')::numeric;
  res := case when rest_sub > 0 then naturecare_private.personal_offer_apply((select personal_offers from public.commerce_settings where id), rest, rest_sub, fee)
    else jsonb_build_object('discount', 0, 'delivery_discount', 0, 'order_offer', null, 'applied', '[]'::jsonb) end;
  return q || jsonb_build_object('items', lines || extra, 'items_total', sub, 'discount', res -> 'discount', 'delivery_discount', res -> 'delivery_discount',
    'offer', nullif(res -> 'order_offer', 'null'::jsonb), 'offers_applied', res -> 'applied',
    'total', sub + fee - (res ->> 'discount')::numeric - (res ->> 'delivery_discount')::numeric);
end $$;

-- The captain's private sale: the pieces of a bundle at the console price with no profit, then the free pieces, held from
-- his warehouse like any piece (boxes open for them too).
select naturecare_private.free_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$province text; ofr jsonb;$x$,
$x$province text; ofr jsonb; fre jsonb; fn integer; frees jsonb := '[]'; fl jsonb; fp public.products;$x$);
select naturecare_private.free_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$  ofr := naturecare_private.offer_for(pr.id);
$x$,
$x$  ofr := naturecare_private.offer_for(pr.id);
  fre := naturecare_private.free_offer_for(pr.id); fn := naturecare_private.free_pieces(fre, it.qty::int);
  if fn = 0 then fre := null; end if;
  if fre ->> 'kind' = 'bundle' then ofr := null; it.profit := 0; end if;
$x$);
select naturecare_private.free_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$   naturecare_private.offer_line(ofr,'discount',(ofr->>'regular_admin_price')::numeric+it.profit)) returning id into line;$x$,
$x$   coalesce(naturecare_private.offer_line(ofr,'discount',(ofr->>'regular_admin_price')::numeric+it.profit),
    naturecare_private.offer_line(fre,case when fre->>'kind'='bundle' then 'paid' else 'trigger' end,pr.price+it.profit))) returning id into line;$x$);
select naturecare_private.free_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$  insert into public.stock_reservations(order_id,warehouse_id,product_id,qty) values(oid,cap.warehouse_id,pr.id,it.qty::int);$x$,
$x$  insert into public.stock_reservations(order_id,warehouse_id,product_id,qty) values(oid,cap.warehouse_id,pr.id,it.qty::int);
  if fre is not null then frees := frees || jsonb_build_array(jsonb_build_object('offer', fre, 'for', pr.id, 'qty', fn)); end if;$x$);
select naturecare_private.free_patch('public.captain_sale_submit(uuid,jsonb,text)'::regprocedure,
$x$ update public.orders set items_total=sub, list_total=base, total=sub where id=oid;$x$,
$x$ for fl in select value from jsonb_array_elements(frees) loop
  select * into fp from public.products where id=(fl->'offer'->>'gift_product_id')::uuid;
  perform public.lock_stock(array[cap.warehouse_id],array[fp.id]);
  perform naturecare_private.open_packs(cap.warehouse_id, fp.id, (fl->>'qty')::int, null, oid);
  if naturecare_private.free_units(cap.warehouse_id, fp.id) < (fl->>'qty')::int then
   raise exception 'المتاح من % في مستودعك لا يكفي القطع المجانية (%)', fp.name, fl->>'qty'; end if;
  insert into public.order_items(order_id,product_id,qty,unit_price,list_price,offer) values(oid,fp.id,(fl->>'qty')::int,0,0,
   naturecare_private.offer_line(fl->'offer','free',0)||jsonb_build_object('for_product',fl->>'for','regular_admin_price',fp.price,'admin_price',0)) returning id into line;
  insert into naturecare_private.captain_sale_lines(item_id,admin_price,profit,profit_cap) values(line,0,0,fp.marketer_profit_cap);
  update public.stock_reservations set qty=qty+(fl->>'qty')::int where order_id=oid and product_id=fp.id;
  if not found then insert into public.stock_reservations(order_id,warehouse_id,product_id,qty) values(oid,cap.warehouse_id,fp.id,(fl->>'qty')::int); end if;
 end loop;
 update public.orders set items_total=sub, list_total=base, total=sub where id=oid;$x$);

drop function naturecare_private.free_patch(regprocedure, text, text);

revoke all on function naturecare_private.free_offer_for(uuid), naturecare_private.free_pieces(jsonb, integer),
  naturecare_private.free_line(jsonb, uuid, integer, jsonb, jsonb), naturecare_private.quote_order_before_free_pieces(uuid, uuid, uuid, jsonb),
  naturecare_private.quote_order_before_officer_fee(uuid, uuid, uuid, jsonb), naturecare_private.with_free_offer(jsonb),
  naturecare_private.offer_parse(jsonb, uuid), naturecare_private.offer_parse_before_free_pieces(jsonb, uuid),
  naturecare_private.offer_return_check(uuid, jsonb), naturecare_private.sync_free_lines(uuid), naturecare_private.offer_lines_whole(),
  naturecare_private.quote_direct_order_before_officer_fee(uuid, uuid, jsonb), naturecare_private.quote_direct_order_before_free_pieces(uuid, uuid, jsonb),
  naturecare_private.personal_quote_before_officer_fee(uuid, uuid, jsonb), naturecare_private.personal_quote_before_free_pieces(uuid, uuid, jsonb)
  from public, anon, authenticated;
revoke all on function public.commerce_catalog() from public, anon;
grant execute on function public.commerce_catalog() to authenticated;

notify pgrst, 'reload schema';
commit;
