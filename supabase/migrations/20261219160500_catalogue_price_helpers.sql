-- Price helpers and a subset-sized offer map for the change-only catalogue (catalogue-delta spec §5.2 and §20.4).
--
-- 1. supervisor_unit_price and team_price_valid are called for every card and every relation target of a catalogue.
--    As `set search_path = ''` (and, for the first, STRICT with a FROM subquery) SQL functions the planner can never
--    inline them, so each call pays a function call and a GUC save and restore. Here each becomes one SELECT
--    expression, `language sql immutable parallel safe`, with no SET, no STRICT and no SECURITY DEFINER, so it is
--    inlined into the calling query. Every operator and function is schema-qualified (OPERATOR(pg_catalog.*),
--    pg_catalog.round), so the answer cannot depend on the caller's search_path; this is the mitigation for the
--    Supabase linter's function_search_path_mutable warning (owner told, spec §15.6). The answers are identical,
--    nulls included (tests/catalogue-price-helpers.test.cjs compares more than 30,000 cases with the old bodies).
--    `x between a and b` is written as its definition, x >= a and x <= b, with qualified operators. A qualified
--    operator has no precedence of its own (every OPERATOR() binds alike, left to right), so each is parenthesised.
-- 2. offer_map counted the sold pieces (offer_used) of every live limited offer and read every product, even when it
--    was asked for a few products (p_ids). It now reads only the asked products (by primary key), looks up the
--    families of an offer's listed or collection products by primary key, and counts offer_used only for the limited
--    offers that cover an asked product. Same rows, same JSON byte for byte (tests/catalogue-offer-map.test.cjs).
--    Every catalogue still calls it with p_ids null, where it reads every product as before.
--
-- Grants are unchanged: create or replace keeps each function's owner and ACL (all three stay revoked from public,
-- anon and authenticated). No table, policy or RPC changes.

create or replace function naturecare_private.supervisor_unit_price(p_base numeric, p_rate numeric)
returns numeric language sql immutable parallel safe as $$
  select case
    when pg_catalog.round(p_base operator(pg_catalog.*) (1 operator(pg_catalog.+) (p_rate operator(pg_catalog./) 100)), 0)
         operator(pg_catalog.>=) p_base
     and pg_catalog.round(p_base operator(pg_catalog.*) (1 operator(pg_catalog.+) (p_rate operator(pg_catalog./) 100)), 0)
         operator(pg_catalog.<=) 9999999999.99
    then pg_catalog.round(p_base operator(pg_catalog.*) (1 operator(pg_catalog.+) (p_rate operator(pg_catalog./) 100)), 0)
  end
$$;

create or replace function naturecare_private.team_price_valid(
  base numeric,rate numeric,blocked boolean,lo numeric,hi numeric
) returns boolean language sql immutable parallel safe as $$
  select coalesce(not coalesce(blocked, false)
    and rate operator(pg_catalog.>=) lo and rate operator(pg_catalog.<=) hi
    and naturecare_private.supervisor_unit_price(base, rate) is not null, false)
$$;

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
  ), targets as materialized (
    -- The asked products: every product (p_ids null), or only those, each read by primary key.
    select p.id, coalesce(p.family_id, p.id) fam, p.category_id, p.price from public.products p where p_ids is null
    union all
    select p.id, coalesce(p.family_id, p.id) fam, p.category_id, p.price
    from (select distinct x.id from pg_catalog.unnest(p_ids) x(id)) x
      -- limit 1 (a no-op on the primary key) keeps the lookup a parameterised index scan without table statistics.
      cross join lateral (select q.* from public.products q where q.id = x.id limit 1) p
    where p_ids is not null
  ), cover as materialized (
    -- offer_covers_before_customer_app, as a join: all, the category, the listed products' families, the collection's.
    -- The family of a listed or collection product is read by primary key, one row each.
    select l.id offer_id, t.id product_id from live l join targets t on l.scope = 'all'
    union
    select l.id, t.id from live l join targets t on l.scope = 'category' and t.category_id = l.category_id
    union
    select l.id, t.id from live l cross join lateral pg_catalog.unnest(l.product_ids) x(pid)
      join targets t on t.fam = (select coalesce(xh.family_id, xh.id) from public.products xh where xh.id = x.pid)
    where l.scope = 'products'
    union
    select l.id, t.id from live l join public.product_collection_items c on c.collection_id = l.collection_id
      join targets t on t.fam = (select coalesce(xh.family_id, xh.id) from public.products xh where xh.id = c.product_id)
    where l.scope = 'collection'
  ), used as materialized (
    -- Sold pieces, counted once per limited offer that covers an asked product (delivery offers have no limit).
    select l.id, case when l.total_limit is null or l.kind = 'delivery' then 0 else naturecare_private.offer_used(l.id) end used
    from live l where l.id in (select c.offer_id from cover c)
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
      join targets h on h.id = c.product_id join used u on u.id = f.id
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
