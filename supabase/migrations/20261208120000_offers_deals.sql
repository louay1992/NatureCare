-- Offers, 8 December 2026: «اشترِ ٢ وخذ الثالثة بنصف السعر» (multibuy), the bundle of several products at one price
-- (combo) and free delivery for a product (delivery). All three are offers on customer orders.
--
-- Multibuy (owner's choice «مثل الخصم»): the marketer enters the whole quantity and the system splits it into full-price
-- pieces (role «paid», a normal sale that earns points) and pieces at the offer's percentage off the console price
-- (role «half»). A half piece is priced like a discount: the company bears it, the supervisor's margin and the marketer's
-- profit (within the cap) come from the reduced price, and it earns no points. The half line follows its product like the
-- free line of «1+1»: it stays with the product on an edit, it never outgrows its full-price pieces and they are returned
-- together. A free-piece offer on the same product wins over it; it wins over a plain discount.

create function naturecare_private.deal_patch(p_function regprocedure, p_from text, p_to text) returns void
language plpgsql set search_path = '' as $$
declare d text := pg_get_functiondef(p_function);
begin
  if position(p_from in d) = 0 then raise exception 'offers deals: % does not contain the expected text', p_function; end if;
  if position(p_from in substr(d, position(p_from in d) + 1)) > 0 then raise exception 'offers deals: % contains the text twice', p_function; end if;
  execute replace(d, p_from, p_to);
end $$;

-- 1) The kind ----------------------------------------------------------------------------------------------------------
alter table public.product_offers drop constraint product_offers_kind_check;
alter table public.product_offers add constraint product_offers_kind_check
  check (kind in ('discount', 'bundle', 'gift', 'basket', 'multibuy'));
alter table public.product_offers drop constraint product_offers_kind_terms;
alter table public.product_offers add constraint product_offers_kind_terms check (case kind
  when 'discount' then discount_type is not null and discount_value is not null and buy_qty is null and get_qty is null
    and gift_product_id is null and min_total is null and not free_delivery
  when 'bundle' then discount_type is null and discount_value is null and buy_qty is not null and get_qty is not null
    and gift_product_id is null and min_total is null and min_qty is null and not free_delivery
  when 'gift' then discount_type is null and discount_value is null and buy_qty is not null and get_qty is not null
    and gift_product_id is not null and min_total is null and min_qty is null and not free_delivery
  when 'basket' then (discount_type is null) = (discount_value is null) and buy_qty is null and (get_qty is null) = (gift_product_id is null)
    and min_total is not null and min_qty is null and scope = 'all' and max_per_order is null
    and (gift_product_id is not null or discount_type is not null or free_delivery)
    and (discount_type is distinct from 'amount' or discount_value < min_total) and (gift_product_id is not null or total_limit is null)
  when 'multibuy' then discount_type = 'percent' and discount_value is not null and buy_qty is not null and get_qty is not null
    and gift_product_id is null and min_total is null and min_qty is null and not free_delivery
  else false end);
alter table public.product_offers add constraint product_offers_deal_channels
  check (kind <> 'multibuy' or channels = '{customer}');

alter function naturecare_private.offer_parse(jsonb, uuid) rename to offer_parse_before_deals;
create function naturecare_private.offer_parse(p jsonb, p_id uuid) returns public.product_offers
language plpgsql stable security definer set search_path = '' as $$
declare f public.product_offers; kind text; buy numeric; got numeric;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'قيمة غير صالحة في العرض'; end if;
  kind := coalesce(nullif(p ->> 'kind', ''), 'discount');
  if kind <> 'multibuy' then return naturecare_private.offer_parse_before_deals(p, p_id); end if;
  if coalesce(nullif(p ->> 'style', ''), 'regular') <> 'regular' then raise exception 'عرض اليوم والتصفية خصم على منتج'; end if;
  if nullif(p ->> 'min_qty', '') is not null then raise exception 'الحد الأدنى للكمية لعروض الخصم فقط'; end if;
  if jsonb_typeof(p -> 'channels') = 'array' and naturecare_private.offer_channels(p -> 'channels') <> '{customer}'::text[] then
    raise exception 'هذا العرض لطلبات الزبائن فقط: اختر قناة «طلبات الزبائن»';
  end if;
  begin
    buy := (p ->> 'buy_qty')::numeric; got := coalesce(nullif(p ->> 'get_qty', '')::numeric, 1);
  exception when others then raise exception 'قيمة غير صالحة في العرض';
  end;
  if buy is null or buy <> trunc(buy) or buy not between 1 and 100 then raise exception 'عدد القطع بالسعر الكامل من 1 إلى 100'; end if;
  if got <> trunc(got) or got not between 1 and 100 then raise exception 'عدد القطع المخفضة من 1 إلى 100'; end if;
  f := naturecare_private.offer_parse_before_deals((p - 'style' - 'province_ids' - 'channels')
    || jsonb_build_object('kind', 'discount', 'discount_type', 'percent', 'channels', jsonb_build_array('customer')), p_id);
  f.kind := 'multibuy'; f.buy_qty := buy; f.get_qty := got;
  return f;
end $$;

-- 2) Pricing -----------------------------------------------------------------------------------------------------------
-- The multibuy offer of a product now, the one that takes the most off when several cover it.
create function naturecare_private.multibuy_for(p_product uuid, p_channel text default 'customer') returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title, 'description', f.description,
    'buy_qty', f.buy_qty, 'get_qty', f.get_qty, 'discount_type', f.discount_type, 'discount_value', f.discount_value,
    'starts_at', f.starts_at, 'ends_at', f.ends_at, 'max_per_order', f.max_per_order,
    'remaining', case when f.total_limit is not null then f.total_limit - naturecare_private.offer_used(f.id) end)
  from public.products p
    join public.product_offers f on f.kind = 'multibuy' and f.active and f.starts_at <= now()
      and (f.ends_at is null or f.ends_at > now()) and p_channel = any(f.channels) and naturecare_private.offer_covers(f, p)
  where p.id = p_product and (f.total_limit is null or naturecare_private.offer_used(f.id) < f.total_limit)
  order by f.discount_value desc, f.position, f.created_at, f.id limit 1
$$;

-- How many of p_qty pieces sell reduced: get_qty in every group of buy_qty + get_qty, within the offer's limits.
create function naturecare_private.multibuy_pieces(p_offer jsonb, p_qty integer) returns integer
language sql immutable set search_path = '' as $$
  select case when p_offer is null or p_qty is null or p_qty < 1 then 0 else
    least((p_qty / ((p_offer ->> 'buy_qty')::int + (p_offer ->> 'get_qty')::int)) * (p_offer ->> 'get_qty')::int,
      coalesce((p_offer ->> 'max_per_order')::int, 1000000), coalesce((p_offer ->> 'remaining')::int, 1000000)) end
$$;

-- The items of a quote with each multibuy product sent out of the offers below it, and the offers by product. A line sent
-- with offer=false or free_offer=false (an edit adds no derived lines), or that takes free pieces, is left as it is.
create function naturecare_private.multibuy_split(p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare it jsonb; m jsonb; out jsonb := '[]'; deals jsonb := '{}';
begin
  if jsonb_typeof(p_items) is distinct from 'array' then return jsonb_build_object('items', p_items, 'deals', '{}'::jsonb); end if;
  for it in select value from jsonb_array_elements(p_items) loop
    m := null;
    if jsonb_typeof(it) = 'object' and it -> 'offer' is distinct from 'false'::jsonb and it -> 'free_offer' is distinct from 'false'::jsonb
      and it ->> 'product_id' ~* '^[0-9a-f-]{36}$' and coalesce(it ->> 'qty', '') ~ '^[0-9]{1,5}$' and not deals ? (it ->> 'product_id') then
      m := naturecare_private.multibuy_for((it ->> 'product_id')::uuid);
      if naturecare_private.multibuy_pieces(m, (it ->> 'qty')::int) = 0
        or naturecare_private.free_pieces(naturecare_private.free_offer_for((it ->> 'product_id')::uuid), (it ->> 'qty')::int) > 0 then
        m := null;
      end if;
    end if;
    if m is null then
      out := out || jsonb_build_array(it);
    else
      deals := deals || jsonb_build_object(it ->> 'product_id', m);
      out := out || jsonb_build_array(it || '{"offer":false}'::jsonb);
    end if;
  end loop;
  return jsonb_build_object('items', out, 'deals', deals);
end $$;

-- Splits each multibuy line of a quote into its full-price pieces and its reduced pieces. A marketer's line keeps her
-- profit on the reduced piece too (within the cap at the reduced price); a direct order sells at the console price.
create function naturecare_private.multibuy_lines(q jsonb, p_deals jsonb, p_direct boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare ln jsonb; m jsonb; lines jsonb := '[]'; sub numeric := 0; n integer; a numeric; b numeric; x numeric; mx numeric; half jsonb;
begin
  if coalesce(p_deals, '{}'::jsonb) = '{}'::jsonb or jsonb_typeof(q -> 'items') is distinct from 'array' then return q; end if;
  for ln in select value from jsonb_array_elements(q -> 'items') loop
    m := p_deals -> (ln ->> 'product_id');
    n := case when m is null or jsonb_typeof(ln -> 'offer') = 'object' then 0 else naturecare_private.multibuy_pieces(m, (ln ->> 'qty')::int) end;
    if n > 0 then
      if p_direct then
        a := naturecare_private.offer_price('percent', (m ->> 'discount_value')::numeric, (ln ->> 'unit_price')::numeric);
        half := ln || jsonb_build_object('qty', n, 'unit_price', a,
          'offer', naturecare_private.offer_line(m, 'half', (ln ->> 'unit_price')::numeric)
            || jsonb_build_object('for_product', ln -> 'product_id', 'regular_price', (ln ->> 'unit_price')::numeric,
              'regular_admin_price', (ln ->> 'unit_price')::numeric, 'admin_price', a));
      else
        a := naturecare_private.offer_price('percent', (m ->> 'discount_value')::numeric, (ln ->> 'admin_price')::numeric);
        x := coalesce((ln ->> 'profit')::numeric, 0);
        b := round(a * (1 + (ln ->> 'supervisor_margin')::numeric / 100), 2);
        mx := trunc(b * (ln ->> 'profit_cap')::numeric / 100, 2);
        if x > mx then raise exception 'مبلغ الربح يتجاوز السقف المسموح للمنتج % بسعر القطعة المخفضة (الحد %)', ln ->> 'name', mx; end if;
        half := ln || jsonb_build_object('qty', n, 'price', b, 'unit_price', b + x, 'admin_price', a,
          'offer', naturecare_private.offer_line(m, 'half', (ln ->> 'unit_price')::numeric)
            || jsonb_build_object('for_product', ln -> 'product_id', 'regular_price', (ln ->> 'price')::numeric,
              'regular_admin_price', (ln ->> 'admin_price')::numeric, 'admin_price', a));
      end if;
      ln := ln || jsonb_build_object('qty', (ln ->> 'qty')::int - n,
        'offer', naturecare_private.offer_line(m, 'paid', (ln ->> 'unit_price')::numeric));
      lines := lines || jsonb_build_array(ln, half);
      sub := sub + (ln ->> 'unit_price')::numeric * (ln ->> 'qty')::numeric + (half ->> 'unit_price')::numeric * n;
    else
      lines := lines || jsonb_build_array(ln);
      sub := sub + (ln ->> 'unit_price')::numeric * (ln ->> 'qty')::numeric;
    end if;
  end loop;
  return q || jsonb_build_object('items', lines, 'items_total', sub, 'total', sub + coalesce((q ->> 'delivery_fee')::numeric, 0));
end $$;

-- The layer sits between the free pieces (above, they win) and the discount (below, it loses).
alter function naturecare_private.quote_order_before_free_pieces(uuid, uuid, uuid, jsonb) rename to quote_order_before_multibuy;
create function naturecare_private.quote_order_before_free_pieces(p_member uuid, p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s jsonb := naturecare_private.multibuy_split(p_items);
begin
  return naturecare_private.multibuy_lines(
    naturecare_private.quote_order_before_multibuy(p_member, p_province, p_area, s -> 'items'), s -> 'deals', false);
end $$;

alter function naturecare_private.quote_direct_order_before_free_pieces(uuid, uuid, jsonb) rename to quote_direct_order_before_multibuy;
create function naturecare_private.quote_direct_order_before_free_pieces(p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s jsonb := naturecare_private.multibuy_split(p_items);
begin
  return naturecare_private.multibuy_lines(
    naturecare_private.quote_direct_order_before_multibuy(p_province, p_area, s -> 'items'), s -> 'deals', true);
end $$;

-- 3) The catalogue: each product carries its multibuy offer -------------------------------------------------------------
create function naturecare_private.with_deal_offer(p jsonb, p_channel text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when f is null then p else p || jsonb_build_object('deal_offer', f) end
  from (select naturecare_private.multibuy_for((p ->> 'id')::uuid, p_channel) f) x
$$;

create function naturecare_private.with_deal_offers(p_doc jsonb, p_channel text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when jsonb_typeof(p_doc -> 'products') is distinct from 'array' then p_doc
    else p_doc || jsonb_build_object('products', coalesce((select jsonb_agg(
        naturecare_private.with_deal_offer(e.p, p_channel) || case when jsonb_typeof(e.p -> 'options') = 'array' then jsonb_build_object('options',
          (select coalesce(jsonb_agg(naturecare_private.with_deal_offer(o, p_channel) order by k), '[]'::jsonb)
           from jsonb_array_elements(e.p -> 'options') with ordinality y(o, k)))
        else '{}'::jsonb end order by e.ord)
      from jsonb_array_elements(p_doc -> 'products') with ordinality e(p, ord)), '[]'::jsonb)) end
$$;

create or replace function public.commerce_catalog() returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.with_deal_offers(public.commerce_catalog_before_basket(), 'customer') || jsonb_build_object('basket_offers', naturecare_private.basket_tiers(),
    'order_offers', naturecare_private.order_tiers('customer'), 'daily_deals', naturecare_private.daily_deals('customer'))
$$;

create or replace function public.captain_catalog(p_order uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.with_deal_offers(naturecare_private.with_free_offers(public.captain_catalog_before_free_offers(p_order)), 'customer')
    || jsonb_build_object('order_offers', naturecare_private.order_tiers('customer'), 'daily_deals', naturecare_private.daily_deals('customer'))
$$;

-- 4) The half line follows its product like a free line -----------------------------------------------------------------
-- Whole: the reduced pieces never outgrow their full-price pieces, and a «paid» line keeps its free or reduced line.
create or replace function naturecare_private.offer_lines_whole() returns trigger
language plpgsql security definer set search_path = '' as $$
declare oid uuid := case when tg_op = 'DELETE' then old.order_id else new.order_id end; bad text;
begin
  if not exists(select 1 from public.orders where id = oid) then return null; end if;
  select x.title into bad from (
    select f.offer ->> 'title' title from public.order_items f
      cross join lateral (select coalesce(sum(t.qty - t.wallet_returned_qty), 0) paid from public.order_items t where t.order_id = oid
        and t.product_id = (f.offer ->> 'for_product')::uuid and coalesce(t.offer ->> 'role', '') not in ('free', 'half')) t
    where f.order_id = oid and f.offer ->> 'role' in ('free', 'half') and coalesce(f.offer ->> 'kind', '') <> 'basket' and f.qty > f.wallet_returned_qty
      and f.qty - f.wallet_returned_qty > (t.paid / (f.offer ->> 'buy_qty')::int) * (f.offer ->> 'get_qty')::int
    union all
    select p.offer ->> 'title' from public.order_items p where p.order_id = oid and p.offer ->> 'role' = 'paid' and p.offer ->> 'gift_removed' is null and p.qty > p.wallet_returned_qty
      and not exists(select 1 from public.order_items f where f.order_id = oid and f.offer ->> 'role' in ('free', 'half')
        and f.offer ->> 'for_product' = p.product_id::text and f.qty > f.wallet_returned_qty)
  ) x limit 1;
  if bad is not null then
    raise exception 'عرض «%» يحتاج قطعه المدفوعة والمجانية معاً؛ أبقِ قطع العرض كاملة أو أزل المنتج كله', bad;
  end if;
  perform naturecare_private.basket_check(oid);
  return null;
end $$;

-- Returns: the full-price and reduced pieces of a multibuy come back together, like «1+1».
select naturecare_private.deal_patch('naturecare_private.offer_return_check(uuid,jsonb)'::regprocedure,
  $x$else i.product_id = (f.offer ->> 'for_product')::uuid and coalesce(i.offer ->> 'role', '') <> 'free' end) t
    where f.order_id = p_order and f.offer ->> 'role' = 'free'$x$,
  $x$else i.product_id = (f.offer ->> 'for_product')::uuid and coalesce(i.offer ->> 'role', '') not in ('free', 'half') end) t
    where f.order_id = p_order and f.offer ->> 'role' in ('free', 'half')$x$);

-- Edits: a reduced line shrinks with its full-price pieces and never grows; below one group it goes, and the full-price
-- pieces stay a normal sale.
create or replace function naturecare_private.sync_free_lines(p_order uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare f record; n integer;
begin
  for f in select i.id, i.qty, i.offer, p.name, po.max_per_order,
      coalesce((select sum(t.qty - t.wallet_returned_qty) from public.order_items t where t.order_id = p_order
        and t.product_id = (i.offer ->> 'for_product')::uuid and coalesce(t.offer ->> 'role', '') not in ('free', 'half')), 0)::integer paid
    from public.order_items i join public.products p on p.id = (i.offer ->> 'for_product')::uuid
      left join public.product_offers po on po.id = (i.offer ->> 'id')::uuid
    where i.order_id = p_order and i.offer ->> 'role' in ('free', 'half') and i.wallet_returned_qty = 0 order by i.id loop
    n := least((f.paid / (f.offer ->> 'buy_qty')::int) * (f.offer ->> 'get_qty')::int, coalesce(f.max_per_order, 1000000));
    if f.offer ->> 'role' = 'half' then
      if n = 0 then
        perform naturecare_private.drop_free_lines(p_order, array[f.id]);
      elsif n < f.qty then
        update public.order_items set qty = n where id = f.id;
      end if;
      continue;
    end if;
    if n = 0 then
      raise exception 'لا تنزل كمية «%» عن شرط العرض «%» (% قطع على الأقل)؛ لإزالة العرض أزل المنتج كله',
        f.name, f.offer ->> 'title', f.offer ->> 'buy_qty';
    end if;
    if n <> f.qty then update public.order_items set qty = n where id = f.id; end if;
  end loop;
end $$;

select naturecare_private.deal_patch('naturecare_private.drop_free_lines(uuid,uuid[])'::regprocedure,
  $x$i.id = any(coalesce(p_lines, '{}')) and i.offer ->> 'role' = 'free'$x$,
  $x$i.id = any(coalesce(p_lines, '{}')) and i.offer ->> 'role' in ('free', 'half')$x$);
select naturecare_private.deal_patch('naturecare_private.drop_free_lines(uuid,uuid[])'::regprocedure,
  $x$t.offer ->> 'id' = f.offer ->> 'id' and coalesce(t.offer ->> 'role', '') <> 'free'$x$,
  $x$t.offer ->> 'id' = f.offer ->> 'id' and coalesce(t.offer ->> 'role', '') not in ('free', 'half')$x$);

-- The edit functions match a product to its full-price line and keep a reduced line while its product stays.
select naturecare_private.deal_patch('naturecare_private.captain_edit_order_before_gifts(uuid,jsonb,text)'::regprocedure,
  $x$product_id=it.product_id and coalesce(offer->>'role','')<>'free' order by id limit 1;$x$,
  $x$product_id=it.product_id and coalesce(offer->>'role','') not in ('free','half') order by id limit 1;$x$);
select naturecare_private.deal_patch('naturecare_private.captain_edit_order_before_gifts(uuid,jsonb,text)'::regprocedure,
  $x$not (coalesce(i.offer->>'role','')='free' and exists$x$,
  $x$not (coalesce(i.offer->>'role','') in ('free','half') and exists$x$);
select naturecare_private.deal_patch('naturecare_private.captain_edit_order_before_gifts(uuid,jsonb,text)'::regprocedure,
  $x$else t.product_id=(i.offer->>'for_product')::uuid and coalesce(t.offer->>'role','')<>'free' end)) loop$x$,
  $x$else t.product_id=(i.offer->>'for_product')::uuid and coalesce(t.offer->>'role','') not in ('free','half') end)) loop$x$);

select naturecare_private.deal_patch('public.marketer_edit_order(uuid,uuid,text,jsonb,jsonb)'::regprocedure,
  $x$product_id = it.product_id and coalesce(offer ->> 'role', '') <> 'free' order by id limit 1;$x$,
  $x$product_id = it.product_id and coalesce(offer ->> 'role', '') not in ('free', 'half') order by id limit 1;$x$);
select naturecare_private.deal_patch('public.marketer_edit_order(uuid,uuid,text,jsonb,jsonb)'::regprocedure,
  $x$not (coalesce(i.offer ->> 'role', '') = 'free' and exists($x$,
  $x$not (coalesce(i.offer ->> 'role', '') in ('free', 'half') and exists($x$);
select naturecare_private.deal_patch('public.marketer_edit_order(uuid,uuid,text,jsonb,jsonb)'::regprocedure,
  $x$else t.product_id = (i.offer ->> 'for_product')::uuid and coalesce(t.offer ->> 'role', '') <> 'free' end)) loop$x$,
  $x$else t.product_id = (i.offer ->> 'for_product')::uuid and coalesce(t.offer ->> 'role', '') not in ('free', 'half') end)) loop$x$);

select naturecare_private.deal_patch('naturecare_private.edit_order(uuid,jsonb,jsonb)'::regprocedure,
  $x$order by (coalesce(offer->>'role','')='free'), $x$,
  $x$order by (coalesce(offer->>'role','') in ('free','half')), $x$);
select naturecare_private.deal_patch('naturecare_private.edit_order(uuid,jsonb,jsonb)'::regprocedure,
  $x$and not (i.id=any(kept)) and i.offer->>'role'='free'));$x$,
  $x$and not (i.id=any(kept)) and i.offer->>'role' in ('free','half')));$x$);

select naturecare_private.deal_patch('public.edit_order(uuid,jsonb,jsonb)'::regprocedure,
  $x$f.id::text=x.value->>'item_id' and f.offer->>'role'='free')<>$x$,
  $x$f.id::text=x.value->>'item_id' and f.offer->>'role' in ('free','half'))<>$x$);
select naturecare_private.deal_patch('public.edit_order(uuid,jsonb,jsonb)'::regprocedure,
  $x$f.id::text=it->>'item_id' and f.offer->>'role'='free')
    then id::text=it->>'item_id' else coalesce(offer->>'role','')<>'free' end$x$,
  $x$f.id::text=it->>'item_id' and f.offer->>'role' in ('free','half'))
    then id::text=it->>'item_id' else coalesce(offer->>'role','') not in ('free','half') end$x$);

revoke all on function naturecare_private.multibuy_for(uuid, text), naturecare_private.multibuy_pieces(jsonb, integer),
  naturecare_private.multibuy_split(jsonb), naturecare_private.multibuy_lines(jsonb, jsonb, boolean),
  naturecare_private.quote_order_before_free_pieces(uuid, uuid, uuid, jsonb), naturecare_private.quote_direct_order_before_free_pieces(uuid, uuid, jsonb),
  naturecare_private.with_deal_offer(jsonb, text), naturecare_private.with_deal_offers(jsonb, text),
  naturecare_private.offer_parse(jsonb, uuid) from public, anon, authenticated;

drop function naturecare_private.deal_patch(regprocedure, text, text);
