-- Private sales only. Editing an assigned order keeps its own catalogue and team pricing.
-- Read small inventory rows for counts/sorting. Never materialize every product's card, media or offers.
create function naturecare_private.captain_sale_index(
  wh uuid, cat text, q text, scan text, ids uuid[]
) returns table(id uuid, name text, category text, available bigint, box uuid)
language sql stable set search_path = '' as $$
  with reserved as (
    select r.product_id, sum(r.qty) qty from public.stock_reservations r
    where r.warehouse_id = wh group by r.product_id
  )
  select p.id, p.name, coalesce(nullif(btrim(c.name), ''), 'دون تصنيف'),
    greatest(0, coalesce(s.qty, 0) - coalesce(r.qty, 0))::bigint
      + case when p.pack_of is null then 0 else naturecare_private.openable_units(wh, p.id) end,
    p.pack_of
  from public.products p
    left join public.product_categories c on c.id = p.category_id
    left join public.stock s on s.warehouse_id = wh and s.product_id = p.id
    left join reserved r on r.product_id = p.id
  where p.active and p.archived_at is null
    and (ids is null or p.id = any(ids))
    and (cat is null or coalesce(nullif(btrim(c.name), ''), 'دون تصنيف') = cat)
    and (scan is null or p.barcode = scan or left(p.id::text, 8) = lower(scan))
    and (q is null or strpos(lower(p.name), q) > 0
      or strpos(left(p.id::text, 8), q) > 0
      or strpos(lower(p.barcode), naturecare_private.clean_barcode(q)) > 0)
$$;

-- Same customer pricing and product shape as captain_catalog(null). Restrict the offer engine
-- to the requested IDs, including the boxes needed to explain opening a sachet.
create function naturecare_private.captain_sale_cards(wh uuid, ids uuid[])
returns table(id uuid, card jsonb) language sql stable set search_path = '' as $$
  with offers as materialized (
    select * from naturecare_private.offer_map('customer', ids)
  )
  select p.id, naturecare_private.attach_deal_offers(
    jsonb_build_object('id', p.id, 'name', p.name, 'category', c.name, 'code', left(p.id::text, 8),
      'barcode', p.barcode, 'unit', p.sales_unit,
      'image', coalesce((select coalesce(v.thumb_url, v.url) from public.product_media v
        where v.product_id = p.id and v.kind = 'image' order by (v.role = 'card') desc, v.position, v.id limit 1), c.image_url),
      'admin_price', coalesce((o.discount ->> 'admin_price')::numeric, p.price), 'max_order_qty', p.max_order_qty,
      'profit_cap', p.marketer_profit_cap, 'marketer', null,
      'available', greatest(0, naturecare_private.free_units(wh, p.id))
        + case when p.pack_of is null then 0 else naturecare_private.openable_units(wh, p.id) end)
      || case when p.pack_of is null then '{}'::jsonb else
        jsonb_build_object('pack', jsonb_build_object('box_id', p.pack_of, 'size', p.pack_size)) end
      || case when o.discount is null then '{}'::jsonb else
        jsonb_build_object('regular_admin_price', p.price, 'offer', naturecare_private.offer_public(o.discount)) end
      || case when o.free is null then '{}'::jsonb else
        jsonb_build_object('free_offer', o.free || jsonb_build_object('remaining', o.free -> 'remaining')) end,
    o.multibuy, o.delivery, null)
  from public.products p
    left join public.product_categories c on c.id = p.category_id
    left join offers o on o.product_id = p.id
  where p.id = any(ids) and p.active and p.archived_at is null
$$;

revoke all on function naturecare_private.captain_sale_index(uuid, text, text, text, uuid[]),
  naturecare_private.captain_sale_cards(uuid, uuid[]) from public, anon, authenticated;

create function public.captain_sale_directory(p_cart uuid[] default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.my_captain_id(); wh uuid; daily jsonb; ids uuid[]; products jsonb := '[]';
begin
  if me is null then raise exception 'غير مسموح'; end if;
  select warehouse_id into wh from public.captains where id = me;
  -- Same line limit as captain_sale_submit. Include only today's card on a cold open.
  if cardinality(p_cart) > 100 then raise exception 'الحد الأقصى 100 صنف في البيع الواحد'; end if;
  daily := naturecare_private.daily_deals('customer');
  ids := array(select distinct item from unnest(coalesce(p_cart, '{}') ||
    array[(daily #>> '{live,product_id}')::uuid]) a(item) where item is not null);
  if cardinality(ids) > 0 then
    select coalesce(jsonb_agg(x.card order by x.card ->> 'name', x.id), '[]') into products
    from naturecare_private.captain_sale_cards(wh, ids) x;
  end if;
  return jsonb_build_object('schema', 1, 'products', products,
    'basket_offers', naturecare_private.basket_tiers(), 'order_offers', naturecare_private.order_tiers('customer'),
    'daily_deals', daily, 'categories', coalesce((
      select jsonb_agg(g order by g.name) from (
        select category as name, count(*) as total, count(*) filter (where available > 0) as available
        from naturecare_private.captain_sale_index(wh, null, null, null, null) group by category
      ) g), '[]'));
end $$;

create function public.captain_sale_selection(p_filter jsonb, p_offset integer default 0, p_limit integer default 32)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.my_captain_id(); wh uuid;
  cat text := nullif(btrim(p_filter ->> 'category'), '');
  q text := nullif(translate(lower(btrim(p_filter ->> 'search')), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'), '');
  scan text := naturecare_private.clean_barcode(p_filter ->> 'barcode');
  in_stock boolean := coalesce(p_filter ->> 'available', 'false') = 'true';
  ids uuid[];
  empty_page constant jsonb := '{"schema":1,"total":0,"products":[],"boxes":[]}';
begin
  if me is null then raise exception 'غير مسموح'; end if;
  select warehouse_id into wh from public.captains where id = me;
  if p_filter ? 'ids' then
    if jsonb_typeof(p_filter -> 'ids') is distinct from 'array' then return empty_page; end if;
    ids := array(select value::uuid from jsonb_array_elements_text(p_filter -> 'ids'));
  end if;
  if cat is null and q is null and scan is null and coalesce(cardinality(ids), 0) = 0 then return empty_page; end if;
  return (
    with matches as materialized (
      select * from naturecare_private.captain_sale_index(wh, cat, q, scan, ids)
      where not in_stock or available > 0
    ), page as materialized (
      select * from matches order by (available > 0) desc, name, id
      limit least(32, greatest(1, coalesce(p_limit, 32))) offset greatest(0, p_offset)
    ), cards as materialized (
      select * from naturecare_private.captain_sale_cards(wh, array(
        select id from page union select box from page where box is not null))
    )
    select jsonb_build_object('schema', 1, 'total', (select count(*) from matches),
      'products', coalesce((select jsonb_agg(c.card order by (p.available > 0) desc, p.name, p.id)
        from page p join cards c on c.id = p.id), '[]'),
      'boxes', coalesce((select jsonb_agg(c.card order by c.id) from cards c
        where c.id in (select box from page)), '[]'))
  );
end $$;

revoke all on function public.captain_sale_directory(uuid[]), public.captain_sale_selection(jsonb, integer, integer)
  from public, anon;
grant execute on function public.captain_sale_directory(uuid[]), public.captain_sale_selection(jsonb, integer, integer)
  to authenticated;
