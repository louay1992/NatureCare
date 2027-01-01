-- A guest can check a published shop at one served destination. Return the number of
-- *paid* pieces a customer may select (bounded by the purchase limit), never the
-- warehouse, its balance, its reservations, unfilled claims or a source of supply.
-- This read cannot reserve stock. customer_quote_order and customer_submit_order
-- still price and check the actual combined paid + free lines under their own locks.
create function public.customer_store_stock(p_code text, p_area uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  shop jsonb;
  wh uuid;
  province uuid;
  limits jsonb;
  terms jsonb;
begin
  if p_code is null or p_code !~ '^[A-Z0-9]{5,12}$' then
    raise exception 'STORE_CLOSED' using errcode = '55000';
  end if;
  -- The same publication, seller, subscription, hidden lines and option gates as the public catalogue.
  shop := public.customer_store(p_code);
  if shop ->> 'status' is distinct from 'open' then
    raise exception 'STORE_CLOSED' using errcode = '55000';
  end if;
  select a.province_id, naturecare_private.area_warehouse(a.id)
    into province, wh from public.delivery_areas a
    join public.delivery_provinces p on p.id = a.province_id and p.active
    where a.id = p_area and a.active and naturecare_private.area_served(a.id);
  if wh is null then return '{"status":"no_coverage"}'::jsonb; end if;

  with published as materialized (
    select (sku ->> 'id')::uuid id, item ->> 'id' parent,
      least(99, coalesce(nullif((item ->> 'max_order_qty')::int, 0), 20)) cap
    from pg_catalog.jsonb_array_elements(shop -> 'products') item
    cross join lateral pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_array_length(item -> 'options') > 0 then item -> 'options'
      else pg_catalog.jsonb_build_array(item) end) sku
    where sku ->> 'price' is not null and item ->> 'is_demo' is distinct from 'true'
  ), benefits as materialized (
    -- A seller can hide a company badge, not the gift the quote will add.
    select x.*, o as seller, naturecare_private.free_offer_for(x.id, 'customer') as company
    from published x left join pg_catalog.jsonb_array_elements(shop -> 'offers') o
      on o ->> 'product_id' = x.parent and o ->> 'kind' in ('bundle','gift')
        and (o ->> 'ends_at' is null or (o ->> 'ends_at')::timestamptz > pg_catalog.now())
  ), needs as (
    select id from published
    union select (seller ->> 'gift_product_id')::uuid from benefits where seller ->> 'kind' = 'gift'
    union select (company ->> 'gift_product_id')::uuid from benefits where company ->> 'kind' = 'gift'
  ), capacity as materialized (
    -- One net lookup for each distinct SKU, not one per tested quantity. Keep
    -- explicit admin restrictions: neither the title nor a regional suffix is a rule.
    select n.id, case
      when not (p.active and p.app_published and p.archived_at is null) then 0
      when a.mode = 'manual' and naturecare_private.availability_line(n.id, 1, province, p_area) ->> 'state' is distinct from 'immediate' then 0
      else greatest(0, naturecare_private.warehouse_net(wh, n.id)) end room
    from needs n join public.products p on p.id = n.id
    left join public.product_availability a on a.product_id = n.id
  ), combined as (
    select b.*, paid.room, coalesce(sg.room,0) seller_room, coalesce(cg.room,0) company_room,
      b.seller ->> 'kind' = 'gift' and b.company ->> 'kind' = 'gift' and sg.id = cg.id as shared_gift
    from benefits b join capacity paid using (id)
    left join capacity sg on sg.id = (b.seller ->> 'gift_product_id')::uuid
    left join capacity cg on cg.id = (b.company ->> 'gift_product_id')::uuid
  )
  select coalesce(pg_catalog.jsonb_object_agg(c.id, case when c.company is null and c.seller is null
    then least(c.cap, c.room) else coalesce((
      select max(q) from pg_catalog.generate_series(1, least(c.cap, c.room)::int) q
      cross join lateral (select coalesce(q / nullif((c.seller ->> 'buy_qty')::int,0),0) sg,
        naturecare_private.free_pieces(c.company,q) cg) f
      where q + case when c.seller ->> 'kind' = 'bundle' then f.sg else 0 end
        + case when c.company ->> 'kind' = 'bundle' then f.cg else 0 end <= c.room
        -- Both gifts are owed. Apply each offer's thresholds and caps first,
        -- then check their combined demand once if they share a warehouse SKU.
        and case when c.shared_gift then f.sg + f.cg <= c.seller_room
          else (c.seller ->> 'kind' is distinct from 'gift' or f.sg <= c.seller_room)
            and (c.company ->> 'kind' is distinct from 'gift' or f.cg <= c.company_room)
        end
    ),0) end), '{}'::jsonb) into limits from combined c;
  -- For a multibuy, discounting the customer's retail price would also discount the
  -- seller's earnings. Use the same reduced base and rounding as multibuy_lines.
  -- Release only the two final public unit prices, only on advertised products.
  -- No rates, raw caps, product costs, hidden deal IDs or seller amounts leave here.
  with advertised as materialized (
    select (sku ->> 'id')::uuid id, (sku ->> 'price')::numeric price, d, own,
      (limits ->> (sku ->> 'id'))::int cap
    from pg_catalog.jsonb_array_elements(shop -> 'products') item
    cross join lateral pg_catalog.jsonb_array_elements(item -> 'deals') d
    cross join lateral pg_catalog.jsonb_array_elements(
      case when pg_catalog.jsonb_array_length(item -> 'options') > 0 then item -> 'options'
      else pg_catalog.jsonb_build_array(item) end) sku
    left join pg_catalog.jsonb_array_elements(shop -> 'offers') own
      on own ->> 'product_id' = item ->> 'id' and own ->> 'kind' = 'discount'
    where d ->> 'kind' in ('multibuy','bundle','gift') and limits ? (sku ->> 'id')
  ), seller as materialized (
    select sc.prices, naturecare_private.store_seller(s.seller_auth_id) kind
    from public.seller_stores s join public.seller_showcases sc on s.id = sc.store_id
    where s.code = p_code
  ), deals as materialized (
    select a.*, case when a.d ->> 'kind' = 'multibuy'
      then naturecare_private.multibuy_for(a.id, 'customer')
      else naturecare_private.free_offer_for(a.id, 'customer') end details
    from advertised a
  ), units as (
    select d.*, p.price base,
      (s.prices ->> d.id::text)::numeric - coalesce(naturecare_private.showcase_cut(d.own, d.price),0) adj,
      case when s.kind ? 'member' then naturecare_private.team_margin(m.team_id,d.id) end margin,
      s.kind ? 'member' member
    from deals d join public.products p on p.id = d.id cross join seller s
    left join public.marketer_memberships m on m.id = (s.kind ->> 'member')::uuid
    where d.details ->> 'id' = d.d ->> 'id'
  ), retail as (
    select u.*, naturecare_private.offer_price('percent',(u.d ->> 'discount_value')::numeric,u.base) reduced
    from units u
  ), offers as (
    select id, d ->> 'kind' kind, pg_catalog.jsonb_strip_nulls(
      case when d ->> 'kind' = 'multibuy' then pg_catalog.jsonb_build_object(
        'id',d -> 'id','pieces',naturecare_private.multibuy_pieces(details,cap),
        'ordinary',adj + case when member then naturecare_private.supervisor_unit_price(base,margin) else base end,
        'reduced',adj + case when member then naturecare_private.supervisor_unit_price(reduced,margin) else reduced end)
      else pg_catalog.jsonb_build_object('id',d -> 'id','pieces',naturecare_private.free_pieces(details,cap),
        'gift',case when d ->> 'kind' = 'gift' and limits ? (details ->> 'gift_product_id') then details -> 'gift_product_id' end)
      end) as terms
    from retail
  )
  select pg_catalog.jsonb_object_agg(id, per_sku)
    into terms from (select id, pg_catalog.jsonb_object_agg(kind, x.terms) per_sku from offers x group by id) u;
  return pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object(
    'status','ok','area',p_area,'revision',shop -> 'store' -> 'revision','limits',limits,'terms',terms));
end $$;

revoke all on function public.customer_store_stock(text, uuid) from public, anon, authenticated;
grant execute on function public.customer_store_stock(text, uuid) to anon, authenticated, service_role;
notify pgrst, 'reload schema';
