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

-- 1) The kinds ---------------------------------------------------------------------------------------------------------
-- A bundle's console price for one set; its products and their quantities are its parts.
alter table public.product_offers add column bundle_price numeric check (bundle_price > 0);
create table public.product_offer_parts (
  offer_id uuid not null references public.product_offers(id) on delete cascade,
  product_id uuid not null references public.products(id) on delete restrict,
  qty integer not null check (qty between 1 and 100),
  position integer not null check (position between 0 and 11),
  primary key (offer_id, product_id)
);
create index product_offer_parts_product on public.product_offer_parts (product_id);
alter table public.product_offer_parts enable row level security;
revoke all on public.product_offer_parts from public, anon, authenticated;
create policy subscription_required on public.product_offer_parts as restrictive for all to authenticated
  using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()));
create policy owner_runtime_required on public.product_offer_parts as restrictive for all to authenticated
  using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()));

alter table public.product_offers drop constraint product_offers_kind_check;
alter table public.product_offers add constraint product_offers_kind_check
  check (kind in ('discount', 'bundle', 'gift', 'basket', 'multibuy', 'combo', 'delivery'));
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
  when 'combo' then discount_type is null and discount_value is null and buy_qty is null and get_qty is null and gift_product_id is null
    and min_total is null and min_qty is null and not free_delivery and scope = 'products' and bundle_price is not null
  when 'delivery' then discount_type is null and discount_value is null and buy_qty is null and get_qty is null and gift_product_id is null
    and min_total is null and min_qty is null and free_delivery and max_per_order is null and total_limit is null
  else false end);
alter table public.product_offers add constraint product_offers_bundle_price check ((kind = 'combo') = (bundle_price is not null));
alter table public.product_offers add constraint product_offers_deal_channels
  check (kind not in ('multibuy', 'combo', 'delivery') or channels = '{customer}');

alter function naturecare_private.offer_parse(jsonb, uuid) rename to offer_parse_before_deals;
create function naturecare_private.offer_parse(p jsonb, p_id uuid) returns public.product_offers
language plpgsql stable security definer set search_path = '' as $$
declare f public.product_offers; kind text; buy numeric; got numeric; parts jsonb; price numeric; regular numeric;
begin
  if jsonb_typeof(p) is distinct from 'object' then raise exception 'قيمة غير صالحة في العرض'; end if;
  kind := coalesce(nullif(p ->> 'kind', ''), 'discount');
  if kind not in ('multibuy', 'combo', 'delivery') then return naturecare_private.offer_parse_before_deals(p, p_id); end if;
  if coalesce(nullif(p ->> 'style', ''), 'regular') <> 'regular' then raise exception 'عرض اليوم والتصفية خصم على منتج'; end if;
  if nullif(p ->> 'min_qty', '') is not null then raise exception 'الحد الأدنى للكمية لعروض الخصم فقط'; end if;
  if jsonb_typeof(p -> 'channels') = 'array' and naturecare_private.offer_channels(p -> 'channels') <> '{customer}'::text[] then
    raise exception 'هذا العرض لطلبات الزبائن فقط: اختر قناة «طلبات الزبائن»';
  end if;
  if kind = 'delivery' then
    if nullif(p ->> 'max_per_order', '') is not null or nullif(p ->> 'total_limit', '') is not null then
      raise exception 'التوصيل المجاني للطلب كله: بلا حد للقطع';
    end if;
    f := naturecare_private.offer_parse_before_deals((p - 'style' - 'province_ids' - 'channels' - 'free_delivery')
      || jsonb_build_object('kind', 'discount', 'discount_type', 'percent', 'discount_value', 1, 'channels', jsonb_build_array('customer')), p_id);
    f.kind := 'delivery'; f.discount_type := null; f.discount_value := null; f.free_delivery := true;
    return f;
  end if;
  if kind = 'combo' then
    parts := naturecare_private.combo_parts_parse(p -> 'parts');
    begin price := (p ->> 'bundle_price')::numeric; exception when others then raise exception 'قيمة غير صالحة في العرض'; end;
    if price is null or price <= 0 or price <> round(price, 2) then raise exception 'سعر الباقة مبلغ موجب'; end if;
    select sum(g.price * (k ->> 'qty')::int) into regular from jsonb_array_elements(parts) k join public.products g on g.id = (k ->> 'product_id')::uuid;
    if price >= regular then raise exception 'سعر الباقة يجب أن يكون أقل من مجموع أسعار منتجاتها (%)', trim_scale(regular); end if;
    f := naturecare_private.offer_parse_before_deals((p - 'style' - 'province_ids' - 'channels' - 'parts' - 'bundle_price' - 'scope' - 'product_ids')
      || jsonb_build_object('kind', 'discount', 'scope', 'products', 'discount_type', 'percent', 'discount_value', 1,
        'product_ids', (select jsonb_agg(k -> 'product_id') from jsonb_array_elements(parts) k), 'channels', jsonb_build_array('customer')), p_id);
    f.kind := 'combo'; f.discount_type := null; f.discount_value := null; f.bundle_price := price;
    return f;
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
  $x$product_id=it.product_id and coalesce(offer->>'role','') not in ('free','half') order by coalesce(offer->>'role','')='combo', id limit 1;$x$);
select naturecare_private.deal_patch('naturecare_private.captain_edit_order_before_gifts(uuid,jsonb,text)'::regprocedure,
  $x$not (coalesce(i.offer->>'role','')='free' and exists$x$,
  $x$not (coalesce(i.offer->>'role','')='combo' and exists(select 1 from public.order_items k where k.order_id=p_order and k.id=any(kept)
   and k.product_id=i.product_id)) and not (coalesce(i.offer->>'role','') in ('free','half') and exists$x$);
select naturecare_private.deal_patch('naturecare_private.captain_edit_order_before_gifts(uuid,jsonb,text)'::regprocedure,
  $x$else t.product_id=(i.offer->>'for_product')::uuid and coalesce(t.offer->>'role','')<>'free' end)) loop$x$,
  $x$else t.product_id=(i.offer->>'for_product')::uuid and coalesce(t.offer->>'role','') not in ('free','half') end)) loop$x$);

select naturecare_private.deal_patch('public.marketer_edit_order(uuid,uuid,text,jsonb,jsonb)'::regprocedure,
  $x$product_id = it.product_id and coalesce(offer ->> 'role', '') <> 'free' order by id limit 1;$x$,
  $x$product_id = it.product_id and coalesce(offer ->> 'role', '') not in ('free', 'half') order by coalesce(offer ->> 'role', '') = 'combo', id limit 1;$x$);
select naturecare_private.deal_patch('public.marketer_edit_order(uuid,uuid,text,jsonb,jsonb)'::regprocedure,
  $x$not (coalesce(i.offer ->> 'role', '') = 'free' and exists($x$,
  $x$not (coalesce(i.offer ->> 'role', '') = 'combo' and exists(select 1 from public.order_items k where k.order_id = p_order
      and k.id = any(kept) and k.product_id = i.product_id)) and not (coalesce(i.offer ->> 'role', '') in ('free', 'half') and exists($x$);
select naturecare_private.deal_patch('public.marketer_edit_order(uuid,uuid,text,jsonb,jsonb)'::regprocedure,
  $x$else t.product_id = (i.offer ->> 'for_product')::uuid and coalesce(t.offer ->> 'role', '') <> 'free' end)) loop$x$,
  $x$else t.product_id = (i.offer ->> 'for_product')::uuid and coalesce(t.offer ->> 'role', '') not in ('free', 'half') end)) loop$x$);

select naturecare_private.deal_patch('naturecare_private.edit_order(uuid,jsonb,jsonb)'::regprocedure,
  $x$order by (coalesce(offer->>'role','')='free'), $x$,
  $x$order by (coalesce(offer->>'role','') in ('free','half')), (coalesce(offer->>'role','')='combo'), $x$);
select naturecare_private.deal_patch('naturecare_private.edit_order(uuid,jsonb,jsonb)'::regprocedure,
  $x$and not (i.id=any(kept)) and i.offer->>'role'='free'));$x$,
  $x$and not (i.id=any(kept)) and i.offer->>'role' in ('free','half')));$x$);

select naturecare_private.deal_patch('public.edit_order(uuid,jsonb,jsonb)'::regprocedure,
  $x$f.id::text=x.value->>'item_id' and f.offer->>'role'='free')<>$x$,
  $x$f.id::text=x.value->>'item_id' and f.offer->>'role' in ('free','half','combo'))<>$x$);
select naturecare_private.deal_patch('public.edit_order(uuid,jsonb,jsonb)'::regprocedure,
  $x$f.id::text=it->>'item_id' and f.offer->>'role'='free')
    then id::text=it->>'item_id' else coalesce(offer->>'role','')<>'free' end order by id limit 1;$x$,
  $x$f.id::text=it->>'item_id' and f.offer->>'role' in ('free','half','combo'))
    then id::text=it->>'item_id' else coalesce(offer->>'role','') not in ('free','half') end order by coalesce(offer->>'role','')='combo', id limit 1;$x$);

-- 5) The bundle --------------------------------------------------------------------------------------------------------
-- Its parts as entered: two products or more, each once, with its quantity in one set.
create function naturecare_private.combo_parts_parse(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare k jsonb; out jsonb := '[]'; pid uuid; q numeric;
begin
  if jsonb_typeof(p) is distinct from 'array' then raise exception 'الباقة من منتجين على الأقل: أضف منتجاتها وكمياتها'; end if;
  for k in select value from jsonb_array_elements(p) loop
    begin
      pid := (k ->> 'product_id')::uuid; q := coalesce(nullif(k ->> 'qty', '')::numeric, 1);
    exception when others then raise exception 'قيمة غير صالحة في العرض';
    end;
    if pid is null or not exists(select 1 from public.products g where g.id = pid and g.active and g.archived_at is null) then
      raise exception 'اختر منتجات الباقة من المنتجات المتاحة';
    end if;
    if q <> trunc(q) or q not between 1 and 100 then raise exception 'كمية كل منتج في الباقة من 1 إلى 100'; end if;
    if exists(select 1 from jsonb_array_elements(out) e where e ->> 'product_id' = pid::text) then raise exception 'كل منتج يرد في الباقة مرة واحدة: اجمع كميته'; end if;
    out := out || jsonb_build_array(jsonb_build_object('product_id', pid, 'qty', q::int));
  end loop;
  if jsonb_array_length(out) < 2 then raise exception 'الباقة من منتجين على الأقل: أضف منتجاً آخر'; end if;
  if jsonb_array_length(out) > 12 then raise exception 'الباقة 12 منتجاً على الأكثر'; end if;
  return out;
end $$;

create function naturecare_private.combo_parts_save(f public.product_offers, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from public.product_offer_parts where offer_id = f.id;
  if f.kind = 'combo' then
    insert into public.product_offer_parts (offer_id, product_id, qty, position)
    select f.id, (k ->> 'product_id')::uuid, (k ->> 'qty')::int, n::int - 1
    from jsonb_array_elements(naturecare_private.combo_parts_parse(p -> 'parts')) with ordinality x(k, n);
  end if;
end $$;

-- Whole sets of a bundle sold and not returned.
create function naturecare_private.combo_used(p_offer uuid) returns bigint
language sql stable security definer set search_path = '' as $$
  select coalesce(floor(sum((i.qty - i.wallet_returned_qty)::numeric / (i.offer ->> 'part_qty')::int) / max((i.offer ->> 'parts')::int)), 0)::bigint
  from public.order_items i join public.orders o on o.id = i.order_id
  where i.offer ->> 'id' = p_offer::text and i.offer ->> 'role' = 'combo' and o.status not in ('cancelled', 'returned')
$$;

-- The bundles on sale now, each with its parts and the console price of each part: its share of the bundle price.
create function naturecare_private.combo_offers(p_channel text default 'customer') returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(x.j order by x.position, x.created_at, x.id), '[]'::jsonb) from (
    select f.position, f.created_at, f.id, jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title, 'description', f.description,
      'starts_at', f.starts_at, 'ends_at', f.ends_at, 'max_per_order', f.max_per_order, 'bundle_price', f.bundle_price,
      'remaining', case when f.total_limit is not null then f.total_limit - naturecare_private.combo_used(f.id) end,
      'parts', (select jsonb_agg(jsonb_build_object('product_id', g.id, 'name', g.name, 'qty', k.qty,
          'image', (select coalesce(v.thumb_url, v.url) from public.product_media v where v.product_id = g.id and v.kind = 'image'
            order by (v.role = 'card') desc, v.position, v.id limit 1),
          'regular_admin_price', g.price, 'admin_price', round(g.price * f.bundle_price / r.total, 2)) order by k.position)
        from public.product_offer_parts k join public.products g on g.id = k.product_id where k.offer_id = f.id)) j
    from public.product_offers f
      cross join lateral (select sum(g.price * k.qty) total, bool_and(g.active and g.archived_at is null) ok, count(*) n
        from public.product_offer_parts k join public.products g on g.id = k.product_id where k.offer_id = f.id) r
    where f.kind = 'combo' and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now()) and p_channel = any(f.channels)
      and r.n >= 2 and r.ok and r.total > f.bundle_price
      and (f.total_limit is null or naturecare_private.combo_used(f.id) < f.total_limit)) x
$$;

-- The bundles for the catalogue, at the marketer's prices (a team's margin on each part; none for a captain).
create function naturecare_private.combo_list(p_team uuid, p_channel text default 'customer') returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(c.j || jsonb_build_object('price', t.price, 'regular_price', t.regular, 'saving', t.regular - t.price) order by c.n), '[]'::jsonb)
  from jsonb_array_elements(naturecare_private.combo_offers(p_channel)) with ordinality o(f, n)
    cross join lateral (select jsonb_agg(jsonb_build_object('product_id', k ->> 'product_id', 'name', k ->> 'name', 'image', k -> 'image',
        'qty', (k ->> 'qty')::int, 'price', m.price, 'regular_price', m.regular) order by y.i) parts,
        sum(m.price * (k ->> 'qty')::int) price, sum(m.regular * (k ->> 'qty')::int) regular
      from jsonb_array_elements(o.f -> 'parts') with ordinality y(k, i)
        cross join lateral (select coalesce(case when p_team is null then 0 else naturecare_private.team_margin(p_team, (k ->> 'product_id')::uuid) end, 0) mg) g
        cross join lateral (select round((k ->> 'admin_price')::numeric * (1 + g.mg / 100), 2) price,
          round((k ->> 'regular_admin_price')::numeric * (1 + g.mg / 100), 2) regular) m) t
    cross join lateral (select (o.f - 'parts' - 'bundle_price' - 'starts_at' - 'max_per_order') || jsonb_build_object('parts', t.parts) j, o.n) c
$$;

-- The items of a quote with the pieces of every whole set taken out, and the sets: the first bundle takes its sets first.
create function naturecare_private.combo_split(p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare it jsonb; f jsonb; k jsonb; avail jsonb := '{}'; used jsonb := '{}'; sets integer; combos jsonb := '[]'; out jsonb := '[]'; rest integer;
begin
  if jsonb_typeof(p_items) is distinct from 'array' then return jsonb_build_object('items', p_items, 'combos', '[]'::jsonb); end if;
  for it in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(it) = 'object' and it -> 'offer' is distinct from 'false'::jsonb and it -> 'free_offer' is distinct from 'false'::jsonb
      and it ->> 'product_id' ~* '^[0-9a-f-]{36}$' and coalesce(it ->> 'qty', '') ~ '^[0-9]{1,5}$' and not avail ? (it ->> 'product_id') then
      avail := avail || jsonb_build_object(it ->> 'product_id', (it ->> 'qty')::int);
    end if;
  end loop;
  if avail = '{}'::jsonb then return jsonb_build_object('items', p_items, 'combos', '[]'::jsonb); end if;
  for f in select value from jsonb_array_elements(naturecare_private.combo_offers('customer')) loop
    select min(coalesce((avail ->> (x.e ->> 'product_id'))::int, 0) / (x.e ->> 'qty')::int) into sets from jsonb_array_elements(f -> 'parts') x(e);
    sets := least(sets, coalesce((f ->> 'max_per_order')::int, 1000000), coalesce((f ->> 'remaining')::int, 1000000));
    if sets > 0 then
      for k in select value from jsonb_array_elements(f -> 'parts') loop
        avail := avail || jsonb_build_object(k ->> 'product_id', (avail ->> (k ->> 'product_id'))::int - sets * (k ->> 'qty')::int);
        used := used || jsonb_build_object(k ->> 'product_id', coalesce((used ->> (k ->> 'product_id'))::int, 0) + sets * (k ->> 'qty')::int);
      end loop;
      combos := combos || jsonb_build_array(f || jsonb_build_object('sets', sets));
    end if;
  end loop;
  if combos = '[]'::jsonb then return jsonb_build_object('items', p_items, 'combos', '[]'::jsonb); end if;
  for it in select value from jsonb_array_elements(p_items) loop
    if jsonb_typeof(it) = 'object' and used ? (it ->> 'product_id') then
      rest := (it ->> 'qty')::int - (used ->> (it ->> 'product_id'))::int;
      used := used - (it ->> 'product_id');
      if rest > 0 then out := out || jsonb_build_array(it || jsonb_build_object('qty', rest)); end if;
    else
      out := out || jsonb_build_array(it);
    end if;
  end loop;
  return jsonb_build_object('items', out, 'combos', combos);
end $$;

-- The items of one bundle's sets, to quote at the regular price before the bundle prices them.
create function naturecare_private.combo_items(p_combo jsonb, p_items jsonb) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_agg(jsonb_build_object('product_id', k ->> 'product_id', 'qty', (k ->> 'qty')::int * (p_combo ->> 'sets')::int, 'offer', false, 'free_offer', false)
      || coalesce((select jsonb_build_object('profit', e -> 'profit') from jsonb_array_elements(p_items) e
        where jsonb_typeof(e) = 'object' and e ->> 'product_id' = k ->> 'product_id' and e ? 'profit' limit 1), '{}'::jsonb) order by y.i)
  from jsonb_array_elements(p_combo -> 'parts') with ordinality y(k, i)
$$;

-- A quoted line of a bundle's set at its share of the bundle price.
create function naturecare_private.combo_line(ln jsonb, p_combo jsonb, p_direct boolean) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare k jsonb; a numeric; b numeric; x numeric; mx numeric; o jsonb;
begin
  select x.e into k from jsonb_array_elements(p_combo -> 'parts') x(e) where x.e ->> 'product_id' = ln ->> 'product_id';
  a := (k ->> 'admin_price')::numeric;
  o := naturecare_private.offer_line(p_combo - 'parts' - 'bundle_price' - 'sets', 'combo', (ln ->> 'unit_price')::numeric)
    || jsonb_build_object('for_product', ln -> 'product_id', 'sets', (p_combo ->> 'sets')::int, 'part_qty', (k ->> 'qty')::int,
      'parts', jsonb_array_length(p_combo -> 'parts'), 'admin_price', a);
  if p_direct then
    return ln || jsonb_build_object('unit_price', a, 'offer', o || jsonb_build_object('regular_price', (ln ->> 'unit_price')::numeric,
      'regular_admin_price', (ln ->> 'unit_price')::numeric));
  end if;
  x := coalesce((ln ->> 'profit')::numeric, 0);
  b := round(a * (1 + (ln ->> 'supervisor_margin')::numeric / 100), 2);
  mx := trunc(b * (ln ->> 'profit_cap')::numeric / 100, 2);
  if x > mx then raise exception 'مبلغ الربح يتجاوز السقف المسموح للمنتج % بسعر الباقة (الحد %)', ln ->> 'name', mx; end if;
  return ln || jsonb_build_object('price', b, 'unit_price', b + x, 'admin_price', a,
    'offer', o || jsonb_build_object('regular_price', (ln ->> 'price')::numeric, 'regular_admin_price', (ln ->> 'admin_price')::numeric));
end $$;

-- A quote with its bundles: the pieces apart go down the other offers, each bundle's sets are quoted on their own.
create function naturecare_private.combo_settle(q jsonb, p_lines jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select q || jsonb_build_object('items', p_lines, 'items_total', t.sub, 'total', t.sub + coalesce((q ->> 'delivery_fee')::numeric, 0))
  from (select coalesce(sum((e ->> 'unit_price')::numeric * (e ->> 'qty')::numeric), 0) sub from jsonb_array_elements(p_lines) e) t
$$;

-- The bundle layer sits above the free pieces: a whole set takes its pieces first.
alter function naturecare_private.quote_order_before_basket(uuid, uuid, uuid, jsonb) rename to quote_order_before_combo;
create function naturecare_private.quote_order_before_basket(p_member uuid, p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s jsonb := naturecare_private.combo_split(p_items); c jsonb; q jsonb; qc jsonb; ln jsonb; lines jsonb := '[]';
begin
  if s -> 'combos' = '[]'::jsonb then return naturecare_private.quote_order_before_combo(p_member, p_province, p_area, p_items); end if;
  if jsonb_array_length(s -> 'items') > 0 then
    q := naturecare_private.quote_order_before_combo(p_member, p_province, p_area, s -> 'items'); lines := q -> 'items';
  end if;
  for c in select value from jsonb_array_elements(s -> 'combos') loop
    qc := naturecare_private.quote_order_before_combo(p_member, p_province, p_area, naturecare_private.combo_items(c, p_items));
    q := coalesce(q, qc);
    for ln in select value from jsonb_array_elements(qc -> 'items') loop
      lines := lines || jsonb_build_array(naturecare_private.combo_line(ln, c, false));
    end loop;
  end loop;
  return naturecare_private.combo_settle(q, lines);
end $$;

alter function naturecare_private.quote_direct_order_before_basket(uuid, uuid, jsonb) rename to quote_direct_order_before_combo;
create function naturecare_private.quote_direct_order_before_basket(p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s jsonb := naturecare_private.combo_split(p_items); c jsonb; q jsonb; qc jsonb; ln jsonb; lines jsonb := '[]';
begin
  if s -> 'combos' = '[]'::jsonb then return naturecare_private.quote_direct_order_before_combo(p_province, p_area, p_items); end if;
  if jsonb_array_length(s -> 'items') > 0 then
    q := naturecare_private.quote_direct_order_before_combo(p_province, p_area, s -> 'items'); lines := q -> 'items';
  end if;
  for c in select value from jsonb_array_elements(s -> 'combos') loop
    qc := naturecare_private.quote_direct_order_before_combo(p_province, p_area, naturecare_private.combo_items(c, p_items));
    q := coalesce(q, qc);
    for ln in select value from jsonb_array_elements(qc -> 'items') loop
      lines := lines || jsonb_build_array(naturecare_private.combo_line(ln, c, true));
    end loop;
  end loop;
  return naturecare_private.combo_settle(q, lines);
end $$;

-- The catalogue lists the bundles at the marketer's prices.
create or replace function public.commerce_catalog() returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.with_deal_offers(public.commerce_catalog_before_basket(), 'customer') || jsonb_build_object('basket_offers', naturecare_private.basket_tiers(),
    'order_offers', naturecare_private.order_tiers('customer'), 'daily_deals', naturecare_private.daily_deals('customer'),
    'combos', naturecare_private.combo_list((select m.team_id from public.marketer_memberships m where m.id = naturecare_private.member_id())))
$$;

create or replace function public.captain_catalog(p_order uuid default null) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.with_deal_offers(naturecare_private.with_free_offers(public.captain_catalog_before_free_offers(p_order)), 'customer')
    || jsonb_build_object('order_offers', naturecare_private.order_tiers('customer'), 'daily_deals', naturecare_private.daily_deals('customer'),
      'combos', naturecare_private.combo_list(null))
$$;

-- Saving, duplicating and showing a bundle.
select naturecare_private.deal_patch('public.admin_save_offer(uuid,jsonb)'::regprocedure,
  $x$min_total, channels, min_qty, free_delivery,
      style,$x$, $x$min_total, channels, min_qty, free_delivery, bundle_price,
      style,$x$);
select naturecare_private.deal_patch('public.admin_save_offer(uuid,jsonb)'::regprocedure,
  $x$f.min_total, f.channels, f.min_qty, f.free_delivery,
      f.style,$x$, $x$f.min_total, f.channels, f.min_qty, f.free_delivery, f.bundle_price,
      f.style,$x$);
select naturecare_private.deal_patch('public.admin_save_offer(uuid,jsonb)'::regprocedure,
  $x$free_delivery = f.free_delivery, province_ids$x$, $x$free_delivery = f.free_delivery, bundle_price = f.bundle_price, province_ids$x$);
select naturecare_private.deal_patch('public.admin_save_offer(uuid,jsonb)'::regprocedure,
  $x$  perform naturecare_private.basket_gifts_save(f, p);$x$,
  $x$  perform naturecare_private.basket_gifts_save(f, p);
  perform naturecare_private.combo_parts_save(f, p);$x$);

select naturecare_private.deal_patch('public.admin_offer_action(uuid,text)'::regprocedure,
  $x$min_total, channels, min_qty, free_delivery,
      starts_at,$x$, $x$min_total, channels, min_qty, free_delivery, bundle_price,
      starts_at,$x$);
select naturecare_private.deal_patch('public.admin_offer_action(uuid,text)'::regprocedure,
  $x$f.min_qty, f.free_delivery, case when$x$, $x$f.min_qty, f.free_delivery, f.bundle_price, case when$x$);
select naturecare_private.deal_patch('public.admin_offer_action(uuid,text)'::regprocedure,
  $x$    select copy.id, k.product_id, k.position from public.product_offer_gifts k where k.offer_id = f.id;$x$,
  $x$    select copy.id, k.product_id, k.position from public.product_offer_gifts k where k.offer_id = f.id;
    insert into public.product_offer_parts (offer_id, product_id, qty, position)
    select copy.id, k.product_id, k.qty, k.position from public.product_offer_parts k where k.offer_id = f.id;$x$);

select naturecare_private.deal_patch('naturecare_private.offer_json(public.product_offers)'::regprocedure,
  $x$'gifts', case when f.kind = 'basket'$x$,
  $x$'parts', coalesce((select jsonb_agg(jsonb_build_object('product_id', g.id, 'name', g.name, 'price', g.price, 'qty', k.qty) order by k.position)
      from public.product_offer_parts k join public.products g on g.id = k.product_id where k.offer_id = f.id), '[]'::jsonb),
    'gifts', case when f.kind = 'basket'$x$);

-- Bundle lines: no per-line limit (the limits count whole sets, at the quote), and they stay whole.
select naturecare_private.deal_patch('naturecare_private.offer_line_limits()'::regprocedure,
  $x$in ('paid', 'trigger', 'basket') then return new; end if;$x$, $x$in ('paid', 'trigger', 'basket', 'combo') then return new; end if;$x$);
select naturecare_private.deal_patch('naturecare_private.offer_used(uuid,uuid)'::regprocedure,
  $x$not in ('paid', 'trigger', 'basket')$x$, $x$not in ('paid', 'trigger', 'basket', 'combo')$x$);

create function naturecare_private.combo_whole() returns trigger
language plpgsql security definer set search_path = '' as $$
declare oid uuid := case when tg_op = 'DELETE' then old.order_id else new.order_id end; bad text;
begin
  if not exists(select 1 from public.orders where id = oid) then return null; end if;
  select min(c.offer ->> 'title') into bad from public.order_items c
  where c.order_id = oid and c.offer ->> 'role' = 'combo' and c.qty > c.wallet_returned_qty
  group by c.offer ->> 'id'
  having count(*) <> min((c.offer ->> 'parts')::int)
    or bool_or((c.qty - c.wallet_returned_qty) % (c.offer ->> 'part_qty')::int <> 0)
    or count(distinct (c.qty - c.wallet_returned_qty) / (c.offer ->> 'part_qty')::int) > 1
  limit 1;
  if bad is not null then
    raise exception 'الباقة «%» تبقى كاملة: منتجاتها بكمياتها معاً، أو أزل منتجاتها كلها', bad;
  end if;
  return null;
end $$;
create constraint trigger nc_combo_whole after insert or update of qty, wallet_returned_qty, offer, product_id or delete
  on public.order_items deferrable initially deferred for each row execute function naturecare_private.combo_whole();

alter function naturecare_private.offer_return_check(uuid, jsonb) rename to offer_return_check_before_combo;
create function naturecare_private.offer_return_check(p_order uuid, p_items jsonb) returns void
language plpgsql stable security definer set search_path = '' as $$
declare bad text;
begin
  perform naturecare_private.offer_return_check_before_combo(p_order, p_items);
  select min(i.offer ->> 'title') into bad
  from public.order_items i left join naturecare_private.order_return_pick(p_items) k on k.item_id = i.id
  where i.order_id = p_order and i.offer ->> 'role' = 'combo'
  group by i.offer ->> 'id'
  having bool_or(coalesce(k.qty, 0) > 0) and bool_or(coalesce(k.qty, 0) <> i.qty - i.wallet_returned_qty)
  limit 1;
  if bad is not null then
    raise exception 'الباقة «%» تُسترجع معاً كاملة بكل منتجاتها، ولا يُسترجع جزء منها وحده', bad;
  end if;
end $$;

-- 6) Free delivery for a product ---------------------------------------------------------------------------------------
-- The free-delivery offer of a product now.
create function naturecare_private.delivery_offer_for(p_product uuid, p_channel text default 'customer') returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title, 'description', f.description, 'ends_at', f.ends_at)
  from public.products p
    join public.product_offers f on f.kind = 'delivery' and f.active and f.starts_at <= now()
      and (f.ends_at is null or f.ends_at > now()) and p_channel = any(f.channels) and naturecare_private.offer_covers(f, p)
  where p.id = p_product
  order by f.position, f.created_at, f.id limit 1
$$;

-- The free-delivery offer that the lines of a quote reach, with the products of the order it covers.
create function naturecare_private.delivery_offer_in(p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'title', f.title, 'products', jsonb_agg(distinct p.id))
  from public.product_offers f
    join public.products p on p.id in (select (e ->> 'product_id')::uuid from jsonb_array_elements(p_items) e
      where e ->> 'product_id' ~* '^[0-9a-f-]{36}$' and coalesce(e -> 'offer' ->> 'role', '') <> 'free') and naturecare_private.offer_covers(f, p)
  where f.kind = 'delivery' and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now()) and 'customer' = any(f.channels)
  group by f.id, f.title, f.position, f.created_at
  order by f.position, f.created_at, f.id limit 1
$$;

-- The order's offer with the free delivery of a product: alone, or added to a basket tier that gives no free delivery.
-- A picked basket gift cancels it like every other offer.
alter function naturecare_private.order_benefit(jsonb) rename to order_benefit_before_delivery;
create function naturecare_private.order_benefit(q jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := naturecare_private.order_benefit_before_delivery(q); f jsonb; fee numeric; o jsonb;
begin
  if jsonb_typeof(r -> 'items') is distinct from 'array' or coalesce((r -> 'offer' ->> 'free_delivery')::boolean, false)
    or exists(select 1 from jsonb_array_elements(r -> 'items') e where e -> 'offer' ->> 'kind' = 'basket' and e -> 'offer' ->> 'role' = 'free') then
    return r;
  end if;
  fee := case when naturecare_private.area_ships(nullif(r ->> 'area_id', '')::uuid) then 0 else coalesce((r ->> 'delivery_fee')::numeric, 0) end;
  if fee <= 0 then return r; end if;
  f := naturecare_private.delivery_offer_in(r -> 'items');
  if f is null then return r; end if;
  if jsonb_typeof(r -> 'offer') = 'object' then
    o := (r -> 'offer') || jsonb_build_object('free_delivery', true, 'delivery_discount', fee, 'delivery_offer', f);
  else
    o := jsonb_build_object('id', f -> 'id', 'title', f -> 'title', 'label', f -> 'title', 'scope', 'product', 'kind', 'none', 'value', 0,
      'free_delivery', true, 'products', f -> 'products', 'discount', 0, 'delivery_discount', fee);
  end if;
  return r || jsonb_build_object('delivery_discount', fee, 'offer', o, 'offers_applied', jsonb_build_array(o),
    'total', (r ->> 'total')::numeric - fee);
end $$;

-- On an edit the free delivery stays while one of its products stays, and goes with the last one.
alter function naturecare_private.order_offer_now(uuid) rename to order_offer_now_before_delivery;
create function naturecare_private.order_offer_now(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders; f jsonb; d jsonb; r jsonb; keep boolean;
begin
  select * into o from public.orders where id = p_order;
  f := o.offer;
  if jsonb_typeof(f) is distinct from 'object' then return null; end if;
  d := case when f ->> 'scope' = 'product' then f else f -> 'delivery_offer' end;
  if jsonb_typeof(d) is distinct from 'object' then return naturecare_private.order_offer_now_before_delivery(p_order); end if;
  keep := exists(select 1 from public.order_items i where i.order_id = p_order and coalesce(i.offer ->> 'role', '') <> 'free'
    and d -> 'products' ? i.product_id::text);
  if f ->> 'scope' = 'product' then
    if not keep then return null; end if;
    return f || jsonb_build_object('delivery_discount', case when o.fulfillment_type is distinct from 'shipping' then coalesce(o.delivery_fee, 0) else 0 end);
  end if;
  r := naturecare_private.order_offer_now_before_delivery(p_order);
  if r is null then
    if not keep then return null; end if;
    return jsonb_build_object('id', d -> 'id', 'title', d -> 'title', 'label', d -> 'title', 'scope', 'product', 'kind', 'none', 'value', 0,
      'free_delivery', true, 'products', d -> 'products', 'discount', 0,
      'delivery_discount', case when o.fulfillment_type is distinct from 'shipping' then coalesce(o.delivery_fee, 0) else 0 end);
  end if;
  if not keep then return (r - 'delivery_offer') || jsonb_build_object('free_delivery', false, 'delivery_discount', 0); end if;
  return r;
end $$;

-- The catalogue names each product's free-delivery offer.
create or replace function naturecare_private.with_deal_offer(p jsonb, p_channel text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select p || case when x.f is null then '{}'::jsonb else jsonb_build_object('deal_offer', x.f) end
    || case when x.d is null then '{}'::jsonb else jsonb_build_object('delivery_offer', x.d) end
  from (select naturecare_private.multibuy_for((p ->> 'id')::uuid, p_channel) f, naturecare_private.delivery_offer_for((p ->> 'id')::uuid, p_channel) d) x
$$;

-- 7) The console's preview of the three kinds --------------------------------------------------------------------------
alter function public.admin_offer_preview(jsonb) rename to admin_offer_preview_before_deals;
create function public.admin_offer_preview(p jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f public.product_offers; k text; parts jsonb; regular numeric; cost numeric; costed boolean;
begin
  if not public.is_admin() then raise exception 'غير مسموح: العروض للإدارة'; end if;
  k := case when jsonb_typeof(p) = 'object' then coalesce(p ->> 'kind', '') else '' end;
  if k not in ('multibuy', 'combo', 'delivery') then return public.admin_offer_preview_before_deals(p); end if;
  f := naturecare_private.offer_parse(p, nullif(p ->> 'id', '')::uuid);
  if k = 'combo' then
    select jsonb_agg(jsonb_build_object('product_id', g.id, 'name', g.name, 'qty', (e ->> 'qty')::int, 'regular_price', g.price,
        'price', round(g.price * f.bundle_price / t.total, 2), 'cost', g.cost) order by x.n),
      sum(g.price * (e ->> 'qty')::int), sum(g.cost * (e ->> 'qty')::int), bool_and(g.cost is not null)
      into parts, regular, cost, costed
    from jsonb_array_elements(naturecare_private.combo_parts_parse(p -> 'parts')) with ordinality x(e, n)
      join public.products g on g.id = (e ->> 'product_id')::uuid
      cross join lateral (select sum(h.price * (y.value ->> 'qty')::int) total from jsonb_array_elements(naturecare_private.combo_parts_parse(p -> 'parts')) y
        join public.products h on h.id = (y.value ->> 'product_id')::uuid) t;
    return jsonb_build_object('status', naturecare_private.offer_status(f), 'products', '[]'::jsonb, 'combo', jsonb_build_object(
      'parts', parts, 'regular_total', regular, 'bundle_price', f.bundle_price, 'saving', regular - f.bundle_price,
      'saving_rate', round((regular - f.bundle_price) * 100 / regular, 2),
      'cost_total', case when costed then cost end, 'margin', case when costed then f.bundle_price - cost end,
      'below_cost', costed and f.bundle_price < cost));
  end if;
  return jsonb_build_object('status', naturecare_private.offer_status(f), 'products', coalesce((select jsonb_agg(jsonb_build_object(
      'product_id', x.id, 'name', x.name, 'regular_price', x.price, 'price', y.price, 'cost', x.cost,
      'margin', case when x.cost is null then null else y.price - x.cost end,
      'group_margin', case when k = 'multibuy' and x.cost is not null then f.buy_qty * x.price + f.get_qty * y.price - (f.buy_qty + f.get_qty) * x.cost end,
      'below_cost', x.cost is not null and y.price < x.cost, 'invalid', y.price <= 0,
      'other_offers', coalesce((select jsonb_agg(jsonb_build_object('id', o.id, 'title', o.title, 'kind', o.kind, 'status', naturecare_private.offer_status(o)) order by o.created_at)
        from public.product_offers o where o.id <> f.id and o.kind = f.kind and naturecare_private.offer_status(o) in ('active', 'scheduled')
          and naturecare_private.offer_covers(o, x)), '[]'::jsonb)) order by x.name, x.id)
    from naturecare_private.offer_scope_products(f) x
      cross join lateral (select case when k = 'multibuy' then naturecare_private.offer_price('percent', f.discount_value, x.price) else x.price end price) y), '[]'::jsonb),
    k, jsonb_build_object('buy_qty', f.buy_qty, 'get_qty', f.get_qty, 'discount_value', f.discount_value));
end $$;
revoke all on function public.admin_offer_preview_before_deals(jsonb) from public, anon, authenticated;
revoke all on function public.admin_offer_preview(jsonb) from public, anon;
grant execute on function public.admin_offer_preview(jsonb) to authenticated;

-- 8) The console's list carries the governorates a clearance may name.
create or replace function public.admin_offers() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح: العروض للإدارة'; end if;
  perform naturecare_private.daily_deals_schedule();
  return jsonb_build_object('offers', coalesce((select jsonb_agg(naturecare_private.offer_json(f)
    order by array_position(array['active', 'scheduled', 'draft', 'ended'], naturecare_private.offer_status(f)),
      f.style = 'daily' desc, f.queue_position, f.position, f.created_at desc, f.id)
    from public.product_offers f), '[]'::jsonb),
    'provinces', coalesce((select jsonb_agg(jsonb_build_object('id', d.id, 'name', d.name) order by d.name) from public.delivery_provinces d), '[]'::jsonb));
end $$;

revoke all on function naturecare_private.multibuy_for(uuid, text), naturecare_private.multibuy_pieces(jsonb, integer),
  naturecare_private.multibuy_split(jsonb), naturecare_private.multibuy_lines(jsonb, jsonb, boolean),
  naturecare_private.quote_order_before_free_pieces(uuid, uuid, uuid, jsonb), naturecare_private.quote_direct_order_before_free_pieces(uuid, uuid, jsonb),
  naturecare_private.with_deal_offer(jsonb, text), naturecare_private.with_deal_offers(jsonb, text),
  naturecare_private.offer_parse(jsonb, uuid), naturecare_private.combo_parts_parse(jsonb),
  naturecare_private.combo_parts_save(public.product_offers, jsonb), naturecare_private.combo_used(uuid), naturecare_private.combo_offers(text),
  naturecare_private.combo_list(uuid, text), naturecare_private.combo_split(jsonb), naturecare_private.combo_items(jsonb, jsonb),
  naturecare_private.combo_line(jsonb, jsonb, boolean), naturecare_private.combo_settle(jsonb, jsonb), naturecare_private.combo_whole(),
  naturecare_private.offer_return_check(uuid, jsonb),
  naturecare_private.quote_order_before_basket(uuid, uuid, uuid, jsonb), naturecare_private.quote_direct_order_before_basket(uuid, uuid, jsonb),
  naturecare_private.delivery_offer_for(uuid, text), naturecare_private.delivery_offer_in(jsonb), naturecare_private.order_benefit(jsonb),
  naturecare_private.order_offer_now(uuid) from public, anon, authenticated;

-- 9) The offers cost report counts what a half-price piece and a bundle's lines took off the console prices, and lists
-- the new kinds after the older ones.
select naturecare_private.deal_patch('public.admin_offer_report(jsonb)'::regprocedure,
$x$case when coalesce(l.offer ->> 'role', '') = 'discount' then$x$,
$x$case when coalesce(l.offer ->> 'role', '') in ('discount', 'half', 'combo') then$x$);
select naturecare_private.deal_patch('public.admin_offer_report(jsonb)'::regprocedure,
$x$array['discount', 'bundle', 'gift', 'basket']$x$,
$x$array['discount', 'multibuy', 'bundle', 'gift', 'combo', 'basket']$x$);

drop function naturecare_private.deal_patch(regprocedure, text, text);
