-- Set-based offer engine (docs/offer-engine-performance.ar.md).
--
-- Every catalogue asked the per-product offer functions (offer_for, free_offer_for, multibuy_for, delivery_offer_for)
-- once per product, and each of them walked every live offer, asked offer_covers for each one and counted the sold
-- pieces of each limited offer again (offer_used). With 5,200 products and 206 offers one catalogue made 185,520
-- offer_used and 991,524 offer_covers calls (449 s; 3.6 s after this file). Here the same answers come from one pass
-- over the live offers: offer_map counts each limited offer once and joins the offers to the products they cover.
--
-- Nothing a caller sees changes: same RPCs, same arguments, same JSON byte for byte, same errors, same grants. The
-- per-product functions stay as they are for quotes, orders and the other single-product callers; offer_map repeats
-- their rules and their ORDER BY exactly, and tests/catalogue-offer-map.test.cjs compares the two on every product.
-- Rollback: docs/verification/set-based-offers-rollback.sql.

-- One row per product that has at least one live offer of the kinds asked for, with exactly what
--   offer_for(product, channel, null)  -> discount
--   free_offer_for(product, channel)   -> free      (bundle or gift)
--   multibuy_for(product, channel)     -> multibuy
--   delivery_offer_for(product, channel) -> delivery
-- return for it. p_ids limits the products (null: all products); p_kinds limits the columns that are computed
-- (null: all four), so a caller that reads one column does not count the sold pieces of the other kinds' offers.
create or replace function naturecare_private.offer_map(p_channel text, p_ids uuid[] default null, p_kinds text[] default null)
returns table(product_id uuid, discount jsonb, free jsonb, multibuy jsonb, delivery jsonb)
language sql stable security definer set search_path = '' as $$
  with live as materialized (
    -- The offers that hold now on this channel for this audience (offer_covers' customer_app rule).
    select f.* from public.product_offers f
    where f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())
      and p_channel = any(f.channels) and (f.customer_app or not naturecare_private.customer_app_offers())
      and ((f.kind = 'discount' and (p_kinds is null or 'discount' = any(p_kinds)))
        or (f.kind in ('bundle', 'gift') and (p_kinds is null or 'free' = any(p_kinds)))
        or (f.kind = 'multibuy' and (p_kinds is null or 'multibuy' = any(p_kinds)))
        or (f.kind = 'delivery' and (p_kinds is null or 'delivery' = any(p_kinds))))
  ), used as materialized (
    -- Sold pieces, counted once per limited offer (delivery offers have no limit and never ask).
    select l.id, case when l.total_limit is null or l.kind = 'delivery' then 0 else naturecare_private.offer_used(l.id) end used
    from live l
  ), heads as materialized (
    select p.id, coalesce(p.family_id, p.id) fam, p.category_id, p.price from public.products p
  ), targets as materialized (
    select h.* from heads h where p_ids is null or h.id = any(p_ids)
  ), cover as materialized (
    -- offer_covers_before_customer_app, as a join: all, the category, the listed products' families, the collection's.
    select l.id offer_id, t.id product_id from live l join targets t on l.scope = 'all'
    union
    select l.id, t.id from live l join targets t on l.scope = 'category' and t.category_id = l.category_id
    union
    select l.id, t.id from live l cross join lateral pg_catalog.unnest(l.product_ids) x(pid)
      join heads xh on xh.id = x.pid join targets t on t.fam = xh.fam
    where l.scope = 'products'
    union
    select l.id, t.id from live l join public.product_collection_items c on c.collection_id = l.collection_id
      join heads xh on xh.id = c.product_id join targets t on t.fam = xh.fam
    where l.scope = 'collection'
  ), d as (
    -- offer_for (20261207140000_offers_balance_engine.sql): the lowest price, then position, created_at, id.
    select distinct on (c.product_id) c.product_id, jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title,
        'description', f.description, 'discount_type', f.discount_type, 'discount_value', f.discount_value,
        'starts_at', f.starts_at, 'ends_at', f.ends_at, 'max_per_order', f.max_per_order,
        'remaining', case when f.total_limit is not null then f.total_limit - u.used end,
        'style', f.style, 'total_limit', f.total_limit,
        'provinces', case when f.style = 'clearance' then coalesce((select jsonb_agg(dp.name order by dp.name)
          from public.delivery_provinces dp where dp.id = any(f.province_ids)), '[]'::jsonb) end,
        'regular_admin_price', h.price, 'admin_price', x.price)
      || case when f.min_qty is not null then jsonb_build_object('min_qty', f.min_qty) else '{}'::jsonb end v
    from cover c join live f on f.id = c.offer_id and f.kind = 'discount' and (f.min_qty is null or f.min_qty <= 0)
      join heads h on h.id = c.product_id join used u on u.id = f.id
      cross join lateral (select naturecare_private.offer_price(f.discount_type, f.discount_value, h.price) price) x
    where x.price > 0 and x.price < h.price and (f.total_limit is null or u.used < f.total_limit)
    order by c.product_id, x.price, f.position, f.created_at, f.id
  ), fr as (
    -- free_offer_for (20261207140000_offers_balance_engine.sql): position, created_at, id; a gift must be on sale.
    select distinct on (c.product_id) c.product_id, jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title,
        'description', f.description, 'buy_qty', f.buy_qty, 'get_qty', f.get_qty, 'gift_product_id', g.id, 'gift_name', g.name,
        'starts_at', f.starts_at, 'ends_at', f.ends_at, 'max_per_order', f.max_per_order,
        'remaining', case when f.total_limit is not null then f.total_limit - u.used end) v
    from cover c join live f on f.id = c.offer_id and f.kind in ('bundle', 'gift') join used u on u.id = f.id
      join public.products g on g.id = coalesce(f.gift_product_id, c.product_id) and g.active and g.archived_at is null
    where f.total_limit is null or u.used < f.total_limit
    order by c.product_id, f.position, f.created_at, f.id
  ), mb as (
    -- multibuy_for (20261208120000_offers_deals.sql): the largest discount, then position, created_at, id.
    select distinct on (c.product_id) c.product_id, jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title,
        'description', f.description, 'buy_qty', f.buy_qty, 'get_qty', f.get_qty, 'discount_type', f.discount_type,
        'discount_value', f.discount_value, 'starts_at', f.starts_at, 'ends_at', f.ends_at, 'max_per_order', f.max_per_order,
        'remaining', case when f.total_limit is not null then f.total_limit - u.used end) v
    from cover c join live f on f.id = c.offer_id and f.kind = 'multibuy' join used u on u.id = f.id
    where f.total_limit is null or u.used < f.total_limit
    order by c.product_id, f.discount_value desc, f.position, f.created_at, f.id
  ), dl as (
    -- delivery_offer_for (20261208120000_offers_deals.sql): position, created_at, id.
    select distinct on (c.product_id) c.product_id, jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title,
        'description', f.description, 'ends_at', f.ends_at) v
    from cover c join live f on f.id = c.offer_id and f.kind = 'delivery'
    order by c.product_id, f.position, f.created_at, f.id
  )
  select t.id, d.v, fr.v, mb.v, dl.v from targets t
    left join d on d.product_id = t.id left join fr on fr.product_id = t.id
    left join mb on mb.product_id = t.id left join dl on dl.product_id = t.id
  where d.v is not null or fr.v is not null or mb.v is not null or dl.v is not null
$$;
revoke all on function naturecare_private.offer_map(text, uuid[], text[]) from public, anon, authenticated;

-- with_deal_offer's deal and delivery, for one product or option that offer_map already priced.
create or replace function naturecare_private.attach_deal_offers(p jsonb, p_deal jsonb, p_delivery jsonb, p_team uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select p || case when deal.v is null then '{}'::jsonb else jsonb_build_object('deal_offer', deal.v) end
    || case when p_delivery is null then '{}'::jsonb else jsonb_build_object('delivery_offer', p_delivery) end
  from (select case when p_deal is null or p_team is null then p_deal else (
      select case when offered.price is not null then p_deal || jsonb_build_object('team_price', offered.price) end
      from (select (select naturecare_private.supervisor_unit_price(
          naturecare_private.offer_price('percent', (p_deal ->> 'discount_value')::numeric, product.price),
          naturecare_private.team_margin(p_team, product.id))
        from public.products product where product.id = (p ->> 'id')::uuid) price) offered) end v) deal
$$;
revoke all on function naturecare_private.attach_deal_offers(jsonb, jsonb, jsonb, uuid) from public, anon, authenticated;

-- Layer: the catalogue's discount (20261214100000_supervisor_storefront_catalog.sql:90).
create or replace function public.commerce_catalog_before_options() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.commerce_catalog_before_offers(); team uuid;
begin
  select team_id into team from public.marketer_memberships where id = naturecare_private.member_id();
  return doc || jsonb_build_object('products', coalesce((
    with m as materialized (
      select o.product_id, o.discount from naturecare_private.offer_map('customer', null, array['discount']) o
    ), e as (
      select e.p, e.ord, m.discount o
      from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) with ordinality e(p, ord)
        left join m on m.product_id = (e.p ->> 'id')::uuid
    ), priced as (
      select e.*, case when e.o is not null then case when team is null then (e.o ->> 'admin_price')::numeric else
        naturecare_private.supervisor_unit_price((e.o ->> 'admin_price')::numeric,
          naturecare_private.team_margin(team, (e.p ->> 'id')::uuid)) end end b
      from e
    )
    select jsonb_agg(case when o is null then p else p || jsonb_build_object('price', b, 'regular_price', p -> 'price',
        'max_profit', naturecare_private.marketer_ceiling(b, (p ->> 'profit_cap')::numeric, (p ->> 'id')::uuid),
        'marketer_points', 0, 'point_campaigns', '[]'::jsonb, 'offer', naturecare_private.offer_public(o)) end order by ord)
    from priced where o is null or b is not null), '[]'::jsonb));
end $$;

-- Layer: bundle and gift offers on products and their options (20261207060000_offers_basket.sql).
create or replace function public.commerce_catalog_before_basket() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.commerce_catalog_before_free_pieces();
begin
  return doc || jsonb_build_object('products', coalesce((
    with m as materialized (
      select o.product_id, o.free f from naturecare_private.offer_map('customer', null, array['free']) o
    )
    select jsonb_agg(case when m.f is null then e.p else e.p || jsonb_build_object('free_offer',
        (m.f - 'remaining') || jsonb_build_object('remaining', m.f -> 'remaining')) end
      || case when jsonb_typeof(e.p -> 'options') = 'array' then jsonb_build_object('options', (
        select coalesce(jsonb_agg(case when m2.f is null then y.o else y.o || jsonb_build_object('free_offer',
            (m2.f - 'remaining') || jsonb_build_object('remaining', m2.f -> 'remaining')) end order by y.k), '[]'::jsonb)
        from jsonb_array_elements(e.p -> 'options') with ordinality y(o, k) left join m m2 on m2.product_id = (y.o ->> 'id')::uuid))
      else '{}'::jsonb end order by e.ord)
    from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) with ordinality e(p, ord)
      left join m on m.product_id = (e.p ->> 'id')::uuid), '[]'::jsonb));
end $$;

-- Multibuy and delivery offers on products and their options (20261208120000_offers_deals.sql).
create or replace function naturecare_private.with_deal_offers(p_doc jsonb, p_channel text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare team uuid;
begin
  if jsonb_typeof(p_doc -> 'products') is distinct from 'array' then return p_doc; end if;
  select m.team_id into team from public.marketer_memberships m where m.id = naturecare_private.member_id();
  return p_doc || jsonb_build_object('products', coalesce((
    with m as materialized (
      select o.product_id, o.multibuy, o.delivery from naturecare_private.offer_map(p_channel, null, array['multibuy', 'delivery']) o
    )
    select jsonb_agg(naturecare_private.attach_deal_offers(e.p, m.multibuy, m.delivery, team)
      || case when jsonb_typeof(e.p -> 'options') = 'array' then jsonb_build_object('options', (
        select coalesce(jsonb_agg(naturecare_private.attach_deal_offers(y.o, m2.multibuy, m2.delivery, team) order by y.k), '[]'::jsonb)
        from jsonb_array_elements(e.p -> 'options') with ordinality y(o, k) left join m m2 on m2.product_id = (y.o ->> 'id')::uuid))
      else '{}'::jsonb end order by e.ord)
    from jsonb_array_elements(p_doc -> 'products') with ordinality e(p, ord)
      left join m on m.product_id = (e.p ->> 'id')::uuid), '[]'::jsonb));
end $$;

-- Bundle and gift offers on products only (captain catalogue, personal orders).
create or replace function naturecare_private.with_free_offers(p_doc jsonb, p_channel text)
returns jsonb language sql stable security definer set search_path = '' as $$
  select case when jsonb_typeof(p_doc -> 'products') is distinct from 'array' then p_doc
    else p_doc || jsonb_build_object('products', coalesce((
      with m as materialized (
        select o.product_id, o.free f from naturecare_private.offer_map(p_channel, null, array['free']) o
      )
      select jsonb_agg(case when m.f is null then e.p else e.p || jsonb_build_object('free_offer',
          (m.f - 'remaining') || jsonb_build_object('remaining', m.f -> 'remaining')) end order by e.ord)
      from jsonb_array_elements(p_doc -> 'products') with ordinality e(p, ord)
        left join m on m.product_id = (e.p ->> 'id')::uuid), '[]'::jsonb)) end
$$;

-- Layer: the club's point campaigns of the seller's team (20261214102600_supervisor_campaigns.sql:22), one pass over
-- the live campaigns instead of club_campaigns_for_team per product.
create or replace function public.commerce_catalog_before_rankings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.commerce_catalog_before_club(); member uuid := naturecare_private.member_id(); team uuid;
begin
  if member is null then
    team := (naturecare_private.supervisor_sale_team()).id;
  else
    select m.team_id into team from public.marketer_memberships m where m.id = member;
  end if;
  return doc || jsonb_build_object('products', coalesce((
    with camp as materialized (
      select x.product_id, jsonb_agg(jsonb_build_object('id', c.id, 'title', c.title, 'extra_points', c.extra_points,
          'ends_at', c.ends_at) order by c.id) j
      from public.marketer_point_campaigns c cross join lateral (
        select c.product_id where c.product_id is not null
        union
        select i.product_id from public.product_collection_items i where i.collection_id = c.collection_id) x
      where team is not null and c.active and c.starts_at <= now() and c.ends_at > now()
        and (c.team_id is null or c.team_id = team)
      group by x.product_id
    )
    select jsonb_agg(e.p || jsonb_build_object('point_campaigns', coalesce(camp.j, '[]'::jsonb)) order by e.ord)
    from jsonb_array_elements(doc -> 'products') with ordinality e(p, ord)
      left join camp on camp.product_id = (e.p ->> 'id')::uuid), '[]'));
end $$;

-- Layer: the console catalogue's product rows (20261207010000_catalogue_rankings.sql), product_issues once per product
-- (product_status asked it a second time): same status rule as naturecare_private.product_status.
create or replace function public.admin_catalogue_before_rankings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  return jsonb_build_object(
    'products', coalesce((with uses as (
      select url,count(distinct product_id) as n from public.product_media group by url
    ), photos as (
      select m.product_id,jsonb_agg(to_jsonb(m) || jsonb_build_object('shared',coalesce(u.n-1,0))
        order by m.position,m.id) media
      from public.product_media m left join uses u on u.url=m.url group by m.product_id
    ) select jsonb_agg(x order by x->>'name', x->>'id') from (
      select to_jsonb(p) || jsonb_build_object(
        'category', (select name from public.product_categories where id = p.category_id),
        'issues', to_jsonb(q.issues),
        'status', case when p.archived_at is not null then 'archived' when not p.active then 'stopped'
          when p.app_published and cardinality(q.issues) = 0 then 'published'
          when p.app_published then 'published_issues' else 'draft' end,
        'media', coalesce(v.media,'[]'::jsonb),
        'collections', coalesce((select jsonb_agg(i.collection_id) from public.product_collection_items i where i.product_id = p.id), '[]'::jsonb),
        'complements', coalesce((select jsonb_agg(r.related_id order by r.position) from public.product_relations r where r.product_id = p.id and r.kind = 'complement'), '[]'::jsonb),
        'alternatives', coalesce((select jsonb_agg(r.related_id order by r.position) from public.product_relations r where r.product_id = p.id and r.kind = 'alternative'), '[]'::jsonb),
        'stock', jsonb_build_object('on_hand', (select coalesce(sum(s.qty), 0) from public.stock s where s.product_id = p.id),
          'reserved', (select coalesce(sum(r.qty), 0) from public.stock_reservations r where r.product_id = p.id))) x
      from public.products p left join photos v on v.product_id=p.id
        cross join lateral (select naturecare_private.product_issues(p) issues offset 0) q offset 0) y), '[]'::jsonb),
    'collections', coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('status', naturecare_private.collection_status(c),
        'product_ids', coalesce((select jsonb_agg(i.product_id order by i.position, i.product_id) from public.product_collection_items i where i.collection_id = c.id), '[]'::jsonb))
      order by c.position, c.name) from public.product_collections c), '[]'::jsonb),
    'tags', coalesce((select jsonb_agg(t order by t) from (select distinct unnest(tags) t from public.products) x), '[]'::jsonb));
end $$;

-- The console catalogue's discount column (20261207020000_offers_discounts.sql:500).
create or replace function public.admin_catalogue() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.admin_catalogue_before_offers();
begin
  return doc || jsonb_build_object('price_guidance',naturecare_private.price_guidance(),'marketer_tiers',naturecare_private.marketer_tier_settings(),'products', coalesce((
    with m as materialized (
      select o.product_id, o.discount from naturecare_private.offer_map('customer', null, array['discount']) o
    )
    select jsonb_agg(e.p || jsonb_build_object('offer', m.discount) order by e.ord)
    from jsonb_array_elements(doc -> 'products') with ordinality e(p, ord)
      left join m on m.product_id = (e.p ->> 'id')::uuid), '[]'::jsonb));
end $$;

-- Layer: the captain's discount and the marketer's price (20261207040000_packs.sql:161), without rebuilding the
-- product list once per product.
create or replace function public.captain_catalog_before_packs(p_order uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.captain_catalog_before_offers(p_order); team uuid;
begin
  select m.team_id into team from public.orders x join public.marketer_memberships m on m.id = x.membership_id
  where x.id = p_order and x.order_source = 'marketer_app';
  return doc || jsonb_build_object('products', coalesce((
    with m as materialized (
      select o.product_id, o.discount from naturecare_private.offer_map('customer', null, array['discount']) o
    ), e as (
      select e.p, e.ord, m.discount o, (jsonb_typeof(e.p -> 'marketer') = 'object' and team is not null) mk
      from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) with ordinality e(p, ord)
        left join m on m.product_id = (e.p ->> 'id')::uuid
    ), priced as (
      select e.*, case when o is not null and mk then naturecare_private.supervisor_unit_price((o ->> 'admin_price')::numeric,
        naturecare_private.team_margin(team, (p ->> 'id')::uuid)) end b
      from e
    ), x as (
      select priced.*, case when o is not null and mk then
        naturecare_private.marketer_ceiling(priced.b, (p ->> 'profit_cap')::numeric, (p ->> 'id')::uuid) end mx
      from priced where not (o is not null and mk and priced.b is null)
    )
    select jsonb_agg(case when o is null then p
      when mk then jsonb_set(p || jsonb_build_object('admin_price', (o ->> 'admin_price')::numeric,
          'regular_admin_price', p -> 'admin_price', 'offer', naturecare_private.offer_public(o)),
        '{marketer}', (p -> 'marketer') || jsonb_build_object('price', b, 'regular_price', p -> 'marketer' -> 'price',
          'max_profit', mx, 'saved_profit', case when (p -> 'marketer' ->> 'saved_profit')::numeric <= mx
            then p -> 'marketer' -> 'saved_profit' end))
      else p || jsonb_build_object('admin_price', (o ->> 'admin_price')::numeric, 'regular_admin_price', p -> 'admin_price',
        'offer', naturecare_private.offer_public(o)) end order by ord)
    from x), '[]'::jsonb));
end $$;

-- Layer: personal orders' discount (20261207140000_offers_balance_engine.sql), the same loop on the personal channel.
create or replace function public.personal_order_context_before_basket(p_team uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare doc jsonb := public.personal_order_context_before_offers(p_team);
begin
  return doc || jsonb_build_object('products', coalesce((
    with m as materialized (
      select o.product_id, o.discount from naturecare_private.offer_map('personal', null, array['discount']) o
    ), e as (
      select e.p, e.ord, m.discount o,
        case when m.discount is not null then case when doc ->> 'role' = 'marketer'
          then naturecare_private.supervisor_unit_price((m.discount ->> 'admin_price')::numeric,
            naturecare_private.team_margin((doc ->> 'team_id')::uuid, (e.p ->> 'id')::uuid))
          else (m.discount ->> 'admin_price')::numeric end end price
      from jsonb_array_elements(coalesce(doc -> 'products', '[]'::jsonb)) with ordinality e(p, ord)
        left join m on m.product_id = (e.p ->> 'id')::uuid
    )
    select jsonb_agg(case when o is null then p else p || jsonb_build_object('price', price, 'regular_price', p -> 'price',
        'offer', naturecare_private.offer_public(o)) end order by ord)
    from e where o is null or price is not null), '[]'::jsonb));
end $$;
