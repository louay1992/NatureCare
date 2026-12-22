-- Change capture for the change-only catalogue sync (catalogue-delta spec §3, §4, and the owner's corrections of
-- 19 December 2026 evening, §20). Every write that can change what a seller catalogue (marketer catalogue, supervisor
-- storefront) or the availability labels show leaves one or a few rows in naturecare_private.catalogue_changes (created
-- by 20261221120000): the kind of change, its key (product, family, team or offer) and its audience. The sync of a later
-- migration reads the rows committed since the app's cursor and recomputes only what they name. Nothing here changes
-- what any existing function returns, and nothing is reachable by a client role.
--
-- Each capture is an AFTER trigger named catalogue_cap_<table>_<op> running naturecare_private.catalogue_cap_<table>()
-- (SECURITY DEFINER, empty search_path). Statement triggers see the statement's rows through transition tables
-- (old_rows, new_rows); an UPDATE compares the columns the catalogue reads, written as `o.<column>` against
-- `n.<column>`, so a no-op update or a change of a column the catalogue never reads logs nothing.
-- tests/catalogue-trigger-coverage.test.cjs checks that these columns cover everything the catalogue closure reads, and
-- tests/catalogue-change-log.test.cjs checks the rows each write logs. A capture never reads the catalogue chain: it is
-- one set-based insert from its own rows (and, for a few kinds, an index lookup of the products an offer, a campaign,
-- a category or a transfer touches; the rare change of the supervisor range diffs every (team, product) pair once).
-- The hot path (stock, reservations, order lines, order status) costs one insert per statement: measured at about
-- 0.05 ms per stock statement, 0.09 ms per order-line statement and 0.7 ms per order lifecycle on a native server,
-- within the spec's budget of 0.2 ms and 2 ms (§4).
--
-- `patch` (§20.1): true when the write changed only price, offer or points inputs of the cards (a product's price,
-- profit cap or points, team margins and default margins, the supervisor range, offers, campaigns, tiers, open
-- margins). The sync answers such rows with field patches ({id, changed fields}) instead of full cards, even when every
-- product is concerned (a store-wide offer, a tier list covering most products, a team's default margin). Kinds k, m and
-- t are field patches by their nature.
--
-- Any script that writes catalogue tables with session_replication_role = replica (triggers off) must end with
-- `insert into naturecare_private.catalogue_changes(kind) values ('g')`, or be followed by the nightly reconciler.

alter table naturecare_private.catalogue_changes add column patch boolean not null default false;
-- `ord` and `pos` (gap plan step 2): `ord` marks a write that may hide or show a card for some viewer (it drives the
-- top-level keys, the card order and the relations of the cards pointing at it); `pos` a write that may only move a card
-- within the order (a rename, an option's name, swatch or position). A price or profit-cap change logs `ord` only when it
-- flips a card's visibility for some team or for the base (catalogue_vis_moved), so most price changes are field patches
-- that rebuild nothing else.
alter table naturecare_private.catalogue_changes add column pos boolean not null default false;

-- Owner decision (a): an absence of any length still gets differences. The nightly prune folds the rows it deletes
-- into one row per (audience, kind, key) with the newest xid; a cursor older than the log reads this table (§9).
create table naturecare_private.catalogue_compact (
  aud uuid not null default '00000000-0000-0000-0000-000000000000',
  kind "char" not null,
  key uuid not null default '00000000-0000-0000-0000-000000000000',
  max_xid xid8 not null,
  ord boolean not null,
  patch boolean not null,
  pos boolean not null default false,
  primary key (aud, kind, key)
);
create table naturecare_private.catalogue_log_state (
  id boolean primary key default true check (id),
  pruned_through xid8 not null default '0',
  schema_epoch integer not null default 1,
  reconciled_snapshot pg_snapshot,
  reconciled_at timestamptz
);
insert into naturecare_private.catalogue_log_state default values;
alter table naturecare_private.catalogue_compact enable row level security;
alter table naturecare_private.catalogue_log_state enable row level security;
revoke all on naturecare_private.catalogue_compact, naturecare_private.catalogue_log_state from public, anon, authenticated;

-- TRUNCATE of any captured table: a complete set for everyone.
create function naturecare_private.catalogue_cap_truncate() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  insert into naturecare_private.catalogue_changes(kind) values ('g');
  return null;
end $$;

-- ---------------------------------------------------------------- products
-- The visibility of products at a price and a profit cap, for every team and for the base (supervisors): one character
-- per team in id order ('1' visible, '0' not), or 'x' without a profit cap (hidden everywhere). Visible for a team is
-- commerce_catalog_before_club's team check (team_price_valid with the team's pin or default margin and the supervisor
-- range) and not dropped by commerce_catalog_before_options' rule (seller_dropped: a live discount whose admin price the
-- team's margin cannot price). The admin price is offer_map's: the lowest offer_price of the live customer discounts
-- covering the product (offer_covers' scopes, limits not run out) that is above 0 and below the price. The product's
-- other columns are its current ones: a change of category, family or publication logs `ord` anyway.
-- catalogue_vis_moved takes the changed rows of one statement (ids, old and new price, old and new cap) and returns the
-- ids whose signature differs (some team's check, or the cap's presence, differs between the two sides). It is set-based: the live discounts, their limits (offer_used) and the families they
-- cover are read once per statement, not once per row and side (review finding M3: a 300-SKU price edit took 2.8 s
-- with one scan of every discount per call). O(rows x teams) for the team part, on the console's price path only
-- (never on the order or stock paths).
create function naturecare_private.catalogue_vis_moved(p_ids uuid[], p_old_price numeric[], p_new_price numeric[],
  p_old_cap numeric[], p_new_cap numeric[]) returns setof uuid
language sql stable security definer set search_path = '' as $$
  with c as materialized (
    select u.id, u.op, u.np, u.oc, u.nc, coalesce(p.family_id, p.id) fam, p.category_id
    from rows from (pg_catalog.unnest(p_ids), pg_catalog.unnest(p_old_price), pg_catalog.unnest(p_new_price),
      pg_catalog.unnest(p_old_cap), pg_catalog.unnest(p_new_cap)) u(id, op, np, oc, nc)
      join public.products p on p.id = u.id
  ), f as materialized (
    select f.id, f.scope, f.category_id, f.product_ids, f.collection_id, f.discount_type, f.discount_value
    from public.product_offers f
    where exists (select 1 from c)
      and f.kind = 'discount' and f.active and f.starts_at <= pg_catalog.now() and (f.ends_at is null or f.ends_at > pg_catalog.now())
      and 'customer' = any(f.channels) and (f.customer_app or not naturecare_private.customer_app_offers())
      and (f.min_qty is null or f.min_qty <= 0)
      and (f.total_limit is null or naturecare_private.offer_used(f.id) < f.total_limit)
  ), ff as materialized (
    select f.id, coalesce(h.family_id, h.id) fam from f cross join pg_catalog.unnest(f.product_ids) y(pid)
      join public.products h on h.id = y.pid where f.scope = 'products'
    union
    select f.id, coalesce(h.family_id, h.id) from f join public.product_collection_items i on i.collection_id = f.collection_id
      join public.products h on h.id = i.product_id where f.scope = 'collection'
  ), cov as materialized (
    select c.id, f.discount_type, f.discount_value from c join f
      on f.scope = 'all' or (f.scope = 'category' and f.category_id = c.category_id)
    union all
    select c.id, f.discount_type, f.discount_value from c join ff on ff.fam = c.fam join f on f.id = ff.id
  ), adm as (
    select c.*, (select pg_catalog.min(x.price) from cov v
         cross join lateral (select naturecare_private.offer_price(v.discount_type, v.discount_value, c.op) price) x
       where v.id = c.id and x.price > 0 and x.price < c.op) oa,
      (select pg_catalog.min(x.price) from cov v
         cross join lateral (select naturecare_private.offer_price(v.discount_type, v.discount_value, c.np) price) x
       where v.id = c.id and x.price > 0 and x.price < c.np) na
    from c
  )
  -- Signatures differ when exactly one side has no cap ('x' against a string of digits), or when both have one and some
  -- team's check differs between the two sides (the first such team ends the search).
  select d.id from adm d
  where (d.oc is null) <> (d.nc is null)
    or (d.oc is not null and d.nc is not null and exists (
      select 1 from public.sales_teams t join public.commerce_settings s on s.id
        left join public.team_product_margins m on m.team_id = t.id and m.product_id = d.id
        cross join lateral (select coalesce(m.margin, t.default_margin) margin) g
      where coalesce(naturecare_private.team_price_valid(d.op, g.margin, m.pin_blocked, s.supervisor_min, s.supervisor_max)
          and (d.oa is null or naturecare_private.supervisor_unit_price(d.oa, g.margin) is not null), false)
        <> coalesce(naturecare_private.team_price_valid(d.np, g.margin, m.pin_blocked, s.supervisor_min, s.supervisor_max)
          and (d.na is null or naturecare_private.supervisor_unit_price(d.na, g.margin) is not null), false)))
$$;

-- A content change logs `p` for the product and its old and new families; `ord` when the change can add or remove a
-- card for some viewer (publication, category, family, option grouping, or a price or cap that flips visibility);
-- `pos` when it can only move one (name, option name, swatch or position); `patch` when only the price, the profit cap
-- or the points changed. A change of what decides label
-- visibility logs `a` for the product and its packs. A publication (app_published, published_at) is a `p` row with
-- `ord`; the sync re-sends the «new» ranks of the families published since the night (§20.2) from these rows.
create function naturecare_private.catalogue_cap_products() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_moved uuid[];
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, ord)
    select distinct x.kind, x.key, x.ord from new_rows n
      cross join lateral (values ('p'::"char", n.id, true), ('p', n.family_id, true), ('a', n.id, false), ('a', n.pack_of, false)) x(kind, key, ord)
    where x.key is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, ord)
    select distinct x.kind, x.key, x.ord from old_rows o
      cross join lateral (values ('p'::"char", o.id, true), ('p', o.family_id, true), ('a', o.id, false), ('a', o.pack_of, false)) x(kind, key, ord)
    where x.key is not null;
  else
    -- The rows whose price or cap may flip visibility, decided for the whole statement at once.
    v_moved := array(select naturecare_private.catalogue_vis_moved(pg_catalog.array_agg(n.id), pg_catalog.array_agg(o.price),
        pg_catalog.array_agg(n.price), pg_catalog.array_agg(o.marketer_profit_cap), pg_catalog.array_agg(n.marketer_profit_cap))
      from old_rows o join new_rows n on n.id = o.id
      where o.price is distinct from n.price or (o.marketer_profit_cap is null) <> (n.marketer_profit_cap is null)
      having pg_catalog.count(*) > 0);
    insert into naturecare_private.catalogue_changes(kind, key, ord, patch, pos)
    select distinct x.kind, x.key, x.ord, x.patch, x.pos
    from old_rows o full join new_rows n on n.id = o.id
    cross join lateral (select
      row(o.id, o.active, o.app_published, o.archived_at, o.category_id, o.family_id, o.option_value)
        is distinct from row(n.id, n.active, n.app_published, n.archived_at, n.category_id, n.family_id, n.option_value)
      or coalesce(n.id = any(v_moved), false) moved,
      row(o.name, o.option_name, o.option_swatch, o.option_position)
        is distinct from row(n.name, n.option_name, n.option_swatch, n.option_position) placed,
      row(o.id, o.name, o.active, o.app_published, o.archived_at, o.category_id, o.family_id, o.option_name, o.option_value,
          o.option_swatch, o.option_position, o.description, o.sales_unit, o.summary, o.usage, o.ingredients, o.warnings, o.tags,
          o.max_order_qty, o.family_name, o.published_at, o.pack_of, o.pack_size, o.created_at)
        is distinct from row(n.id, n.name, n.active, n.app_published, n.archived_at, n.category_id, n.family_id, n.option_name,
          n.option_value, n.option_swatch, n.option_position, n.description, n.sales_unit, n.summary, n.usage, n.ingredients,
          n.warnings, n.tags, n.max_order_qty, n.family_name, n.published_at, n.pack_of, n.pack_size, n.created_at) content,
      row(o.price, o.marketer_profit_cap, o.marketer_points)
        is distinct from row(n.price, n.marketer_profit_cap, n.marketer_points) priced,
      row(o.id, o.active, o.app_published, o.archived_at, o.category_id, o.marketer_profit_cap, o.pack_of, o.pack_size)
        is distinct from row(n.id, n.active, n.app_published, n.archived_at, n.category_id, n.marketer_profit_cap, n.pack_of,
          n.pack_size) shown) d
    cross join lateral (values
      ('p'::"char", n.id, d.content or d.priced), ('p', o.id, d.content or d.priced), ('p', o.family_id, d.content or d.priced),
      ('p', n.family_id, d.content or d.priced), ('a', n.id, d.shown), ('a', o.id, d.shown), ('a', o.pack_of, d.shown),
      ('a', n.pack_of, d.shown)) k(kind, key, hit)
    cross join lateral (select k.kind, k.key, k.kind = 'p' and d.moved ord, k.kind = 'p' and not d.content patch,
      k.kind = 'p' and d.placed pos) x
    where k.hit and k.key is not null;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- one kind per key
-- Media of a product: its card. bytes and mime are upload bookkeeping, not shown.
create function naturecare_private.catalogue_cap_product_media() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'p'::"char", n.product_id, null::uuid, false, false from new_rows n where n.product_id is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'p'::"char", o.product_id, null::uuid, false, false from old_rows o where o.product_id is not null;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'p'::"char", d.product_id, null::uuid, false, false from (
      (select o.product_id, o.id, o.kind, o.url, o.frames, o.alt, o.position, o.role, o.thumb_url, o.width, o.height, o.gallery_cover from old_rows o except all select n.product_id, n.id, n.kind, n.url, n.frames, n.alt, n.position, n.role, n.thumb_url, n.width, n.height, n.gallery_cover from new_rows n)
      union all
      (select n.product_id, n.id, n.kind, n.url, n.frames, n.alt, n.position, n.role, n.thumb_url, n.width, n.height, n.gallery_cover from new_rows n except all select o.product_id, o.id, o.kind, o.url, o.frames, o.alt, o.position, o.role, o.thumb_url, o.width, o.height, o.gallery_cover from old_rows o)) d(product_id, id, kind, url, frames, alt, position, role, thumb_url, width, height, gallery_cover) where d.product_id is not null;
  end if;
  return null;
end $$;

-- Complements and alternatives of a product: its card (the sync expands reverse relations of moved families).
create function naturecare_private.catalogue_cap_product_relations() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'p'::"char", n.product_id, null::uuid, false, false from new_rows n where n.product_id is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'p'::"char", o.product_id, null::uuid, false, false from old_rows o where o.product_id is not null;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'p'::"char", d.product_id, null::uuid, false, false from (
      (select o.product_id, o.related_id, o.kind, o.position from old_rows o except all select n.product_id, n.related_id, n.kind, n.position from new_rows n)
      union all
      (select n.product_id, n.related_id, n.kind, n.position from new_rows n except all select o.product_id, o.related_id, o.kind, o.position from old_rows o)) d(product_id, related_id, kind, position) where d.product_id is not null;
  end if;
  return null;
end $$;

-- Collections are top-level keys; their status windows are evaluated at read time (§6.3).
create function naturecare_private.catalogue_cap_product_collections() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from new_rows n;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from old_rows o;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from (
      (select o.id, o.name, o.description, o.kind, o.cover_url, o.position, o.active, o.starts_at, o.ends_at, o.created_at from old_rows o except all select n.id, n.name, n.description, n.kind, n.cover_url, n.position, n.active, n.starts_at, n.ends_at, n.created_at from new_rows n)
      union all
      (select n.id, n.name, n.description, n.kind, n.cover_url, n.position, n.active, n.starts_at, n.ends_at, n.created_at from new_rows n except all select o.id, o.name, o.description, o.kind, o.cover_url, o.position, o.active, o.starts_at, o.ends_at, o.created_at from old_rows o)) d(id, name, description, kind, cover_url, position, active, starts_at, ends_at, created_at);
  end if;
  return null;
end $$;

-- Collection items: the top-level list and the product (collection-scope offers and campaigns cover it).
create function naturecare_private.catalogue_cap_product_collection_items() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from new_rows n
    union select distinct 'p'::"char", n.product_id, null::uuid, true, false from new_rows n where n.product_id is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from old_rows o
    union select distinct 'p'::"char", o.product_id, null::uuid, true, false from old_rows o where o.product_id is not null;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from (
      (select o.collection_id, o.product_id, o.position from old_rows o except all select n.collection_id, n.product_id, n.position from new_rows n)
      union all
      (select n.collection_id, n.product_id, n.position from new_rows n except all select o.collection_id, o.product_id, o.position from old_rows o)) d(collection_id, product_id, position)
    union select distinct 'p'::"char", d.product_id, null::uuid, true, false from (
      (select o.collection_id, o.product_id, o.position from old_rows o except all select n.collection_id, n.product_id, n.position from new_rows n)
      union all
      (select n.collection_id, n.product_id, n.position from new_rows n except all select o.collection_id, o.product_id, o.position from old_rows o)) d(collection_id, product_id, position) where d.product_id is not null;
  end if;
  return null;
end $$;

-- Combo parts: top-level.
create function naturecare_private.catalogue_cap_product_offer_parts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from new_rows n;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from old_rows o;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from (
      (select o.offer_id, o.product_id, o.qty, o.position from old_rows o except all select n.offer_id, n.product_id, n.qty, n.position from new_rows n)
      union all
      (select n.offer_id, n.product_id, n.qty, n.position from new_rows n except all select o.offer_id, o.product_id, o.qty, o.position from old_rows o)) d(offer_id, product_id, qty, position);
  end if;
  return null;
end $$;

-- Basket gifts: top-level.
create function naturecare_private.catalogue_cap_product_offer_gifts() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from new_rows n;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from old_rows o;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from (
      (select o.offer_id, o.product_id, o.position from old_rows o except all select n.offer_id, n.product_id, n.position from new_rows n)
      union all
      (select n.offer_id, n.product_id, n.position from new_rows n except all select o.offer_id, o.product_id, o.position from old_rows o)) d(offer_id, product_id, position);
  end if;
  return null;
end $$;

-- A team's pin on a product (and the family mirror's writes): that team's marketers only, as a field patch.
create function naturecare_private.catalogue_cap_team_product_margins() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'm'::"char", n.product_id, n.team_id, true, true from new_rows n where n.product_id is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'm'::"char", o.product_id, o.team_id, true, true from old_rows o where o.product_id is not null;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'm'::"char", d.product_id, d.team_id, true, true from (
      (select o.team_id, o.product_id, o.margin, o.pin_blocked from old_rows o except all select n.team_id, n.product_id, n.margin, n.pin_blocked from new_rows n)
      union all
      (select n.team_id, n.product_id, n.margin, n.pin_blocked from new_rows n except all select o.team_id, o.product_id, o.margin, o.pin_blocked from old_rows o)) d(team_id, product_id, margin, pin_blocked) where d.product_id is not null;
  end if;
  return null;
end $$;

-- An open profit ceiling: the ceiling field of the product.
create function naturecare_private.catalogue_cap_open_seller_margins() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'p'::"char", n.product_id, null::uuid, false, true from new_rows n where n.product_id is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'p'::"char", o.product_id, null::uuid, false, true from old_rows o where o.product_id is not null;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'p'::"char", d.product_id, null::uuid, false, true from (
      (select o.product_id from old_rows o except all select n.product_id from new_rows n)
      union all
      (select n.product_id from new_rows n except all select o.product_id from old_rows o)) d(product_id) where d.product_id is not null;
  end if;
  return null;
end $$;

-- Seller guidance is the top-level price_guidance key (the client re-flags open_profit on every card).
create function naturecare_private.catalogue_cap_seller_guidance() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from new_rows n;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from old_rows o;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from (
      (select o.revision, o.settings from old_rows o except all select n.revision, n.settings from new_rows n)
      union all
      (select n.revision, n.settings from new_rows n except all select o.revision, o.settings from old_rows o)) d(revision, settings);
  end if;
  return null;
end $$;

-- The initial catalogue decides who can be «new» (catalogue_fresh_since_night).
create function naturecare_private.catalogue_cap_initial_catalogue() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'p'::"char", n.product_id, null::uuid, false, false from new_rows n where n.product_id is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'p'::"char", o.product_id, null::uuid, false, false from old_rows o where o.product_id is not null;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'p'::"char", d.product_id, null::uuid, false, false from (
      (select o.product_id from old_rows o except all select n.product_id from new_rows n)
      union all
      (select n.product_id from new_rows n except all select o.product_id from old_rows o)) d(product_id) where d.product_id is not null;
  end if;
  return null;
end $$;

-- Areas: the top-level areas and every label. shipping_company_id is not read by the catalogue.
create function naturecare_private.catalogue_cap_delivery_areas() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from new_rows n
    union select distinct 'A'::"char", null::uuid, null::uuid, false, false from new_rows n;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from old_rows o
    union select distinct 'A'::"char", null::uuid, null::uuid, false, false from old_rows o;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'o'::"char", null::uuid, null::uuid, false, false from (
      (select o.id, o.province_id, o.name, o.captain_id, o.delivery_fee, o.active, o.created_at, o.fulfillment_mode, o.officer_fee from old_rows o except all select n.id, n.province_id, n.name, n.captain_id, n.delivery_fee, n.active, n.created_at, n.fulfillment_mode, n.officer_fee from new_rows n)
      union all
      (select n.id, n.province_id, n.name, n.captain_id, n.delivery_fee, n.active, n.created_at, n.fulfillment_mode, n.officer_fee from new_rows n except all select o.id, o.province_id, o.name, o.captain_id, o.delivery_fee, o.active, o.created_at, o.fulfillment_mode, o.officer_fee from old_rows o)) d(id, province_id, name, captain_id, delivery_fee, active, created_at, fulfillment_mode, officer_fee)
    union select distinct 'A'::"char", null::uuid, null::uuid, false, false from (
      (select o.id, o.province_id, o.name, o.captain_id, o.delivery_fee, o.active, o.created_at, o.fulfillment_mode, o.officer_fee from old_rows o except all select n.id, n.province_id, n.name, n.captain_id, n.delivery_fee, n.active, n.created_at, n.fulfillment_mode, n.officer_fee from new_rows n)
      union all
      (select n.id, n.province_id, n.name, n.captain_id, n.delivery_fee, n.active, n.created_at, n.fulfillment_mode, n.officer_fee from new_rows n except all select o.id, o.province_id, o.name, o.captain_id, o.delivery_fee, o.active, o.created_at, o.fulfillment_mode, o.officer_fee from old_rows o)) d(id, province_id, name, captain_id, delivery_fee, active, created_at, fulfillment_mode, officer_fee);
  end if;
  return null;
end $$;

-- Warehouses: every label. The governorate columns are not read by the catalogue.
create function naturecare_private.catalogue_cap_warehouses() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'A'::"char", null::uuid, null::uuid, false, false from new_rows n;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'A'::"char", null::uuid, null::uuid, false, false from old_rows o;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'A'::"char", null::uuid, null::uuid, false, false from (
      (select o.id, o.name, o.captain_id, o.created_at, o.is_main, o.province_id from old_rows o except all select n.id, n.name, n.captain_id, n.created_at, n.is_main, n.province_id from new_rows n)
      union all
      (select n.id, n.name, n.captain_id, n.created_at, n.is_main, n.province_id from new_rows n except all select o.id, o.name, o.captain_id, o.created_at, o.is_main, o.province_id from old_rows o)) d(id, name, captain_id, created_at, is_main, province_id);
  end if;
  return null;
end $$;

-- A captain's warehouse or activity moves every label (served areas, queued units).
create function naturecare_private.catalogue_cap_captains() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'A'::"char", null::uuid, null::uuid, false, false from new_rows n;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'A'::"char", null::uuid, null::uuid, false, false from old_rows o;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'A'::"char", null::uuid, null::uuid, false, false from (
      (select o.id, o.name, o.warehouse_id, o.active from old_rows o except all select n.id, n.name, n.warehouse_id, n.active from new_rows n)
      union all
      (select n.id, n.name, n.warehouse_id, n.active from new_rows n except all select o.id, o.name, o.warehouse_id, o.active from old_rows o)) d(id, name, warehouse_id, active);
  end if;
  return null;
end $$;

-- Stock: the label and option availability of the product. Hot path: one insert per statement.
create function naturecare_private.catalogue_cap_stock() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", n.product_id, null::uuid, false, false from new_rows n where n.product_id is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", o.product_id, null::uuid, false, false from old_rows o where o.product_id is not null;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", d.product_id, null::uuid, false, false from (
      (select o.warehouse_id, o.product_id, o.qty from old_rows o except all select n.warehouse_id, n.product_id, n.qty from new_rows n)
      union all
      (select n.warehouse_id, n.product_id, n.qty from new_rows n except all select o.warehouse_id, o.product_id, o.qty from old_rows o)) d(warehouse_id, product_id, qty) where d.product_id is not null;
  end if;
  return null;
end $$;

-- Reservations: the label and option availability of the product. Hot path.
create function naturecare_private.catalogue_cap_stock_reservations() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", n.product_id, null::uuid, false, false from new_rows n where n.product_id is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", o.product_id, null::uuid, false, false from old_rows o where o.product_id is not null;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", d.product_id, null::uuid, false, false from (
      (select o.order_id, o.warehouse_id, o.product_id, o.qty, o.created_at, o.transfer_id, o.peer_transfer_id, o.reward_order_id from old_rows o except all select n.order_id, n.warehouse_id, n.product_id, n.qty, n.created_at, n.transfer_id, n.peer_transfer_id, n.reward_order_id from new_rows n)
      union all
      (select n.order_id, n.warehouse_id, n.product_id, n.qty, n.created_at, n.transfer_id, n.peer_transfer_id, n.reward_order_id from new_rows n except all select o.order_id, o.warehouse_id, o.product_id, o.qty, o.created_at, o.transfer_id, o.peer_transfer_id, o.reward_order_id from old_rows o)) d(order_id, warehouse_id, product_id, qty, created_at, transfer_id, peer_transfer_id, reward_order_id) where d.product_id is not null;
  end if;
  return null;
end $$;

-- Supply claims: the label of the product.
create function naturecare_private.catalogue_cap_order_supply_claims() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", n.product_id, null::uuid, false, false from new_rows n where n.product_id is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", o.product_id, null::uuid, false, false from old_rows o where o.product_id is not null;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", d.product_id, null::uuid, false, false from (
      (select o.order_id, o.product_id, o.warehouse_id, o.source_warehouse_id, o.route, o.qty, o.province_id, o.area_id, o.status from old_rows o except all select n.order_id, n.product_id, n.warehouse_id, n.source_warehouse_id, n.route, n.qty, n.province_id, n.area_id, n.status from new_rows n)
      union all
      (select n.order_id, n.product_id, n.warehouse_id, n.source_warehouse_id, n.route, n.qty, n.province_id, n.area_id, n.status from new_rows n except all select o.order_id, o.product_id, o.warehouse_id, o.source_warehouse_id, o.route, o.qty, o.province_id, o.area_id, o.status from old_rows o)) d(order_id, product_id, warehouse_id, source_warehouse_id, route, qty, province_id, area_id, status) where d.product_id is not null;
  end if;
  return null;
end $$;

-- Transfer lines: the label of the product (incoming stock).
create function naturecare_private.catalogue_cap_stock_transfer_items() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", n.product_id, null::uuid, false, false from new_rows n where n.product_id is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", o.product_id, null::uuid, false, false from old_rows o where o.product_id is not null;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", d.product_id, null::uuid, false, false from (
      (select o.transfer_id, o.product_id, o.name, o.missing, o.remaining from old_rows o except all select n.transfer_id, n.product_id, n.name, n.missing, n.remaining from new_rows n)
      union all
      (select n.transfer_id, n.product_id, n.name, n.missing, n.remaining from new_rows n except all select o.transfer_id, o.product_id, o.name, o.missing, o.remaining from old_rows o)) d(transfer_id, product_id, name, missing, remaining) where d.product_id is not null;
  end if;
  return null;
end $$;

-- Held order lines (read through stock_holds_open): the label of the product.
create function naturecare_private.catalogue_cap_order_stock_holds() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", n.product_id, null::uuid, false, false from new_rows n where n.product_id is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", o.product_id, null::uuid, false, false from old_rows o where o.product_id is not null;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", d.product_id, null::uuid, false, false from (
      (select o.order_id, o.product_id, o.warehouse_id, o.short, o.state, o.eta, o.transfer_id, o.created_at, o.resolved_at from old_rows o except all select n.order_id, n.product_id, n.warehouse_id, n.short, n.state, n.eta, n.transfer_id, n.created_at, n.resolved_at from new_rows n)
      union all
      (select n.order_id, n.product_id, n.warehouse_id, n.short, n.state, n.eta, n.transfer_id, n.created_at, n.resolved_at from new_rows n except all select o.order_id, o.product_id, o.warehouse_id, o.short, o.state, o.eta, o.transfer_id, o.created_at, o.resolved_at from old_rows o)) d(order_id, product_id, warehouse_id, short, state, eta, transfer_id, created_at, resolved_at) where d.product_id is not null;
  end if;
  return null;
end $$;

-- The console's availability decision: the label of the product.
create function naturecare_private.catalogue_cap_product_availability() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", n.product_id, null::uuid, false, false from new_rows n where n.product_id is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", o.product_id, null::uuid, false, false from old_rows o where o.product_id is not null;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", d.product_id, null::uuid, false, false from (
      (select o.product_id, o.label_text, o.eta_date, o.eta_source, o.mode, o.state, o.soon_line, o.blocked_visibility, o.revision from old_rows o except all select n.product_id, n.label_text, n.eta_date, n.eta_source, n.mode, n.state, n.soon_line, n.blocked_visibility, n.revision from new_rows n)
      union all
      (select n.product_id, n.label_text, n.eta_date, n.eta_source, n.mode, n.state, n.soon_line, n.blocked_visibility, n.revision from new_rows n except all select o.product_id, o.label_text, o.eta_date, o.eta_source, o.mode, o.state, o.soon_line, o.blocked_visibility, o.revision from old_rows o)) d(product_id, label_text, eta_date, eta_source, mode, state, soon_line, blocked_visibility, revision) where d.product_id is not null;
  end if;
  return null;
end $$;

-- Availability areas: the label.
create function naturecare_private.catalogue_cap_product_availability_areas() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", n.product_id, null::uuid, false, false from new_rows n where n.product_id is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", o.product_id, null::uuid, false, false from old_rows o where o.product_id is not null;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", d.product_id, null::uuid, false, false from (
      (select o.product_id, o.area_id from old_rows o except all select n.product_id, n.area_id from new_rows n)
      union all
      (select n.product_id, n.area_id from new_rows n except all select o.product_id, o.area_id from old_rows o)) d(product_id, area_id) where d.product_id is not null;
  end if;
  return null;
end $$;

-- Availability provinces: the label.
create function naturecare_private.catalogue_cap_product_availability_provinces() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", n.product_id, null::uuid, false, false from new_rows n where n.product_id is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", o.product_id, null::uuid, false, false from old_rows o where o.product_id is not null;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select distinct 'a'::"char", d.product_id, null::uuid, false, false from (
      (select o.product_id, o.province_id from old_rows o except all select n.product_id, n.province_id from new_rows n)
      union all
      (select n.product_id, n.province_id from new_rows n except all select o.product_id, o.province_id from old_rows o)) d(product_id, province_id) where d.product_id is not null;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- categories
-- Categories are top-level keys. Switching one off or on hides or shows every product in it: their cards (with ord) and
-- their labels, logged at write time.
create function naturecare_private.catalogue_cap_product_categories() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op <> 'UPDATE' then
    insert into naturecare_private.catalogue_changes(kind) values ('o');
    return null;
  end if;
  if exists (select 1 from old_rows o full join new_rows n on n.id = o.id
             where row(o.id, o.name, o.description, o.position, o.active)
               is distinct from row(n.id, n.name, n.description, n.position, n.active)) then
    insert into naturecare_private.catalogue_changes(kind) values ('o');
    insert into naturecare_private.catalogue_changes(kind, key, ord)
    select distinct x.kind, p.id, x.kind = 'p'
    from old_rows o join new_rows n on n.id = o.id and o.active is distinct from n.active
      join public.products p on p.category_id = n.id
      cross join (values ('p'::"char"), ('a')) x(kind);
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- offers
-- The rows one version of an offer logs. Card kinds (discount, bundle, gift, multibuy, delivery) log the families they
-- cover, as field patches (the offer fields of the cards), with ord for a discount (it can drop a card or move it);
-- a store-wide card offer logs `g` as patches (§20.1: every card's offer fields, never every card). Top-level kinds
-- (basket, combo) and styles (daily, clearance) log `o`. An offer with a total limit logs `r`: its remaining count
-- and, when exhausted or revived, its covered cards (§20.3).
create function naturecare_private.catalogue_offer_rows(p public.product_offers)
returns table (kind "char", key uuid, ord boolean, patch boolean)
language sql stable set search_path = '' as $$
  select 'g'::"char", null::uuid, false, true
  where p.kind in ('discount', 'bundle', 'gift', 'multibuy', 'delivery') and p.scope = 'all'
  union all
  select 'p', f, p.kind = 'discount', true from naturecare_private.offer_cover_fams(p) f
  where p.kind in ('discount', 'bundle', 'gift', 'multibuy', 'delivery') and p.scope <> 'all'
  union all
  select 'o', null, false, false where p.kind not in ('discount', 'bundle', 'gift', 'multibuy', 'delivery') or p.style <> 'regular'
  union all
  select 'r', p.id, false, false where p.total_limit is not null
$$;

create function naturecare_private.catalogue_cap_product_offers() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, ord, patch)
    select distinct x.kind, x.key, x.ord, x.patch from new_rows n
      cross join lateral naturecare_private.catalogue_offer_rows(n::public.product_offers) x;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, ord, patch)
    select distinct x.kind, x.key, x.ord, x.patch from old_rows o
      cross join lateral naturecare_private.catalogue_offer_rows(o::public.product_offers) x;
  else
    insert into naturecare_private.catalogue_changes(kind, key, ord, patch)
    with changed as (
      select d.id from (
        (select o.id, o.title, o.description, o.kind, o.scope, o.product_ids, o.category_id, o.collection_id, o.discount_type,
           o.discount_value, o.starts_at, o.ends_at, o.active, o.max_per_order, o.total_limit, o.position, o.created_at, o.buy_qty,
           o.get_qty, o.gift_product_id, o.min_total, o.channels, o.min_qty, o.free_delivery, o.style, o.province_ids,
           o.bundle_price, o.customer_app from old_rows o
         except all
         select n.id, n.title, n.description, n.kind, n.scope, n.product_ids, n.category_id, n.collection_id, n.discount_type,
           n.discount_value, n.starts_at, n.ends_at, n.active, n.max_per_order, n.total_limit, n.position, n.created_at, n.buy_qty,
           n.get_qty, n.gift_product_id, n.min_total, n.channels, n.min_qty, n.free_delivery, n.style, n.province_ids,
           n.bundle_price, n.customer_app from new_rows n)
      ) d
    ), sides as (
      select o::public.product_offers r from old_rows o where o.id in (select c.id from changed c)
      union all
      select n::public.product_offers from new_rows n where n.id in (select c.id from changed c)
        or n.id not in (select o.id from old_rows o)
    )
    select distinct x.kind, x.key, x.ord, x.patch from sides s cross join lateral naturecare_private.catalogue_offer_rows(s.r) x;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- campaigns
-- A points campaign: the points field of its product or collection's products, for its team (null: everyone).
create function naturecare_private.catalogue_campaign_rows(p public.marketer_point_campaigns)
returns table (key uuid, aud uuid)
language sql stable set search_path = '' as $$
  select p.product_id, p.team_id where p.product_id is not null
  union
  select i.product_id, p.team_id from public.product_collection_items i where i.collection_id = p.collection_id
$$;

create function naturecare_private.catalogue_cap_marketer_point_campaigns() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, patch)
    select distinct 'p', x.key, x.aud, true from new_rows n
      cross join lateral naturecare_private.catalogue_campaign_rows(n::public.marketer_point_campaigns) x;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key, aud, patch)
    select distinct 'p', x.key, x.aud, true from old_rows o
      cross join lateral naturecare_private.catalogue_campaign_rows(o::public.marketer_point_campaigns) x;
  else
    insert into naturecare_private.catalogue_changes(kind, key, aud, patch)
    with changed as (
      select d.id from (
        (select o.id, o.title, o.product_id, o.collection_id, o.team_id, o.extra_points, o.starts_at, o.ends_at, o.active from old_rows o
         except all
         select n.id, n.title, n.product_id, n.collection_id, n.team_id, n.extra_points, n.starts_at, n.ends_at, n.active from new_rows n)
        union all
        (select n.id, n.title, n.product_id, n.collection_id, n.team_id, n.extra_points, n.starts_at, n.ends_at, n.active from new_rows n
         except all
         select o.id, o.title, o.product_id, o.collection_id, o.team_id, o.extra_points, o.starts_at, o.ends_at, o.active from old_rows o)
      ) d
    ), sides as (
      select o::public.marketer_point_campaigns r from old_rows o where o.id in (select c.id from changed c)
      union all
      select n::public.marketer_point_campaigns from new_rows n where n.id in (select c.id from changed c)
    )
    select distinct 'p', x.key, x.aud, true from sides s cross join lateral naturecare_private.catalogue_campaign_rows(s.r) x;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- settings
-- The supervisor range: a write-time diff logs `m` for exactly the (team, product) pairs whose team price appears or
-- disappears (team_price_valid before and after). The stock lead and transit times move every label. The ranking
-- windows wait for the night (owner decision c).
create function naturecare_private.catalogue_cap_commerce_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
declare o_min numeric; o_max numeric; n_min numeric; n_max numeric; v_labels boolean;
begin
  if tg_op <> 'UPDATE' then
    insert into naturecare_private.catalogue_changes(kind) values ('g');
    return null;
  end if;
  select o.supervisor_min, o.supervisor_max, n.supervisor_min, n.supervisor_max,
         row(o.id, o.stock_lead_days, o.stock_transit_hours) is distinct from row(n.id, n.stock_lead_days, n.stock_transit_hours)
    into o_min, o_max, n_min, n_max, v_labels
  from old_rows o full join new_rows n on n.id = o.id;
  if row(o_min, o_max) is distinct from row(n_min, n_max) then
    insert into naturecare_private.catalogue_changes(kind, key, aud, ord, patch)
    select 'm', p.id, t.id, true, true
    from public.sales_teams t cross join public.products p
      left join public.team_product_margins m on m.team_id = t.id and m.product_id = p.id
    where naturecare_private.team_price_valid(p.price, coalesce(m.margin, t.default_margin), m.pin_blocked, o_min, o_max)
      is distinct from naturecare_private.team_price_valid(p.price, coalesce(m.margin, t.default_margin), m.pin_blocked, n_min, n_max);
  end if;
  if v_labels then
    insert into naturecare_private.catalogue_changes(kind) values ('A');
  end if;
  return null;
end $$;

-- The key/value settings: only the low-stock threshold is read (by the labels).
create function naturecare_private.catalogue_cap_settings() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_hit boolean;
begin
  -- One query per operation: a query naming a transition table the operation does not have fails.
  if tg_op = 'INSERT' then
    v_hit := exists (select 1 from new_rows n where n.key = 'low_stock');
  elsif tg_op = 'DELETE' then
    v_hit := exists (select 1 from old_rows o where o.key = 'low_stock');
  else
    v_hit := exists (
      select 1 from ((select o.key, o.value from old_rows o except all select n.key, n.value from new_rows n)
                     union all (select n.key, n.value from new_rows n except all select o.key, o.value from old_rows o)) d
      where d.key = 'low_stock');
  end if;
  if v_hit then
    insert into naturecare_private.catalogue_changes(kind) values ('A');
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- teams
-- Whether a team's default margin moving from p_old to p_new can hide or show one of its marketers' cards: a product
-- priced by the default margin (no margin of its own for the team) whose team price turns valid or invalid
-- (team_price_valid, the filter of commerce_catalog_before_club and with_options), or whose discount's team price turns
-- null (the drop rule of commerce_catalog_before_options). Only then can the relation lists and the «new» ranks of the
-- team's cards move with the margin; otherwise its wide patch carries the price fields only (doc §22.3).
create function naturecare_private.catalogue_margin_moves_cards(p_team uuid, p_old numeric, p_new numeric) returns boolean
language sql stable security definer set search_path = '' as $$
  with s as materialized (
    select x.supervisor_min lo, x.supervisor_max hi from public.commerce_settings x where x.id limit 1
  ), own as materialized (
    select m.product_id, m.margin, m.pin_blocked from public.team_product_margins m where m.team_id = p_team
  ), d as materialized (
    select o.product_id, (o.discount ->> 'admin_price')::numeric admin
    from naturecare_private.offer_map('customer', null, array['discount']) o where o.discount is not null
  )
  -- A team price turning valid or invalid, then (read from the discounts, by key) a discount's team price turning null
  -- while the team price stays valid.
  select p_old is null or p_new is null
    or exists (select 1 from public.products q cross join s left join own m on m.product_id = q.id
      where m.margin is null and naturecare_private.team_price_valid(q.price, p_old, m.pin_blocked, s.lo, s.hi)
        is distinct from naturecare_private.team_price_valid(q.price, p_new, m.pin_blocked, s.lo, s.hi))
    or exists (select 1 from d cross join s
        cross join lateral (select q.price from public.products q where q.id = d.product_id limit 1) q
        left join own m on m.product_id = d.product_id
      where m.margin is null and naturecare_private.team_price_valid(q.price, p_old, m.pin_blocked, s.lo, s.hi)
        and naturecare_private.team_price_valid(q.price, p_new, m.pin_blocked, s.lo, s.hi)
        and (naturecare_private.supervisor_unit_price(d.admin, p_old) is null)
          <> (naturecare_private.supervisor_unit_price(d.admin, p_new) is null))
$$;

-- A team's default margin: every card of that team's marketers, as field patches (`t`; `ord` when the change can hide
-- or show a card, catalogue_margin_moves_cards). Its name, number or supervisor: the team's top-level keys. Its
-- activity and join code are the gate's, read on every call.
create function naturecare_private.catalogue_cap_sales_teams() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, aud) select distinct 'o', n.id from new_rows n;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, aud, ord) select distinct x.kind, o.id, x.kind = 't' from old_rows o
      cross join (values ('t'::"char"), ('o')) x(kind);
  else
    insert into naturecare_private.catalogue_changes(kind, aud, patch, ord)
    select distinct x.kind, coalesce(n.id, o.id), x.kind = 't',
      x.kind = 't' and (o.id is null or n.id is null
        or naturecare_private.catalogue_margin_moves_cards(n.id, o.default_margin, n.default_margin))
    from old_rows o full join new_rows n on n.id = o.id
    cross join lateral (values
      ('t'::"char", o.id is null or n.id is null or o.default_margin is distinct from n.default_margin),
      ('o', row(o.id, o.name, o.team_no, o.supervisor_auth_id, o.created_at) is distinct from row(n.id, n.name, n.team_no, n.supervisor_auth_id, n.created_at))
    ) x(kind, hit)
    where x.hit;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- tiers
-- Tier bands apply to the products of the latest revision only. A write logs those products (and, when the latest
-- revision moved, the products of the previous one) as field patches; more than half of all products is one `g` of
-- patches instead.
create function naturecare_private.catalogue_log_tier_products(p_revisions bigint[]) returns void
language plpgsql security definer set search_path = '' as $$
declare v_n bigint;
begin
  select count(distinct m.product_id) into v_n from naturecare_private.marketer_tier_products m where m.revision = any(p_revisions);
  if v_n * 2 > (select count(*) from public.products) then
    insert into naturecare_private.catalogue_changes(kind, patch) values ('g', true);
  elsif v_n > 0 then
    insert into naturecare_private.catalogue_changes(kind, key, patch)
    select distinct 'p', m.product_id, true from naturecare_private.marketer_tier_products m where m.revision = any(p_revisions);
  end if;
end $$;

create function naturecare_private.catalogue_cap_marketer_tier_versions() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_now bigint; v_before bigint; v_touched bigint[];
begin
  select max(v.revision) into v_now from naturecare_private.marketer_tier_versions v;
  if tg_op = 'INSERT' then
    select max(v.revision) into v_before from naturecare_private.marketer_tier_versions v
      where v.revision not in (select n.revision from new_rows n);
    v_touched := array(select n.revision from new_rows n);
  elsif tg_op = 'DELETE' then
    select greatest(v_now, (select max(o.revision) from old_rows o)) into v_before;
    v_touched := array(select o.revision from old_rows o);
  else
    select max(r) into v_before from (
      select v.revision r from naturecare_private.marketer_tier_versions v where v.revision not in (select n.revision from new_rows n)
      union all select o.revision from old_rows o) x;
    v_touched := array(select d.revision from (
      (select o.revision, o.enabled, o.bands from old_rows o except all select n.revision, n.enabled, n.bands from new_rows n)
      union all
      (select n.revision, n.enabled, n.bands from new_rows n except all select o.revision, o.enabled, o.bands from old_rows o)) d);
  end if;
  if v_now is distinct from v_before then
    perform naturecare_private.catalogue_log_tier_products(array[v_now, v_before]);
  elsif v_now = any(v_touched) then
    perform naturecare_private.catalogue_log_tier_products(array[v_now]);
  end if;
  return null;
end $$;

create function naturecare_private.catalogue_cap_marketer_tier_products() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_latest bigint := (select max(v.revision) from naturecare_private.marketer_tier_versions v);
  v_ids uuid[];
begin
  if tg_op = 'INSERT' then
    v_ids := array(select distinct n.product_id from new_rows n where n.revision = v_latest);
  elsif tg_op = 'DELETE' then
    v_ids := array(select distinct o.product_id from old_rows o where o.revision = v_latest);
  else
    v_ids := array(select distinct d.product_id from (
      (select o.revision, o.product_id from old_rows o except all select n.revision, n.product_id from new_rows n)
      union all
      (select n.revision, n.product_id from new_rows n except all select o.revision, o.product_id from old_rows o)) d
      where d.revision = v_latest);
  end if;
  if pg_catalog.cardinality(v_ids) * 2 > (select count(*) from public.products) then
    insert into naturecare_private.catalogue_changes(kind, patch) values ('g', true);
  else
    insert into naturecare_private.catalogue_changes(kind, key, patch) select 'p', x, true from pg_catalog.unnest(v_ids) x;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- provinces
-- Provinces: the top-level provinces, every label, and the province names shown on the cards of the clearance offers
-- that list the province (field patches).
create function naturecare_private.catalogue_cap_delivery_provinces() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ids uuid[];
begin
  if tg_op = 'INSERT' then
    v_ids := array(select n.id from new_rows n);
  elsif tg_op = 'DELETE' then
    v_ids := array(select o.id from old_rows o);
  else
    v_ids := array(select d.id from (
      (select o.id, o.name, o.active, o.created_at from old_rows o except all select n.id, n.name, n.active, n.created_at from new_rows n)
      union all
      (select n.id, n.name, n.active, n.created_at from new_rows n except all select o.id, o.name, o.active, o.created_at from old_rows o)) d);
  end if;
  if pg_catalog.cardinality(v_ids) > 0 then
    insert into naturecare_private.catalogue_changes(kind) values ('o'), ('A');
    insert into naturecare_private.catalogue_changes(kind, key, patch)
    select distinct x.kind, x.key, true
    from public.product_offers f cross join lateral naturecare_private.catalogue_offer_rows(f) x
    where f.province_ids operator(pg_catalog.&&) v_ids and x.kind in ('p', 'g');
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- transfers
-- A transfer's status or route moves the labels of its lines and of the stock reserved for it.
create function naturecare_private.catalogue_cap_stock_transfers() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ids uuid[];
begin
  if tg_op = 'INSERT' then
    v_ids := array(select n.id from new_rows n);
  elsif tg_op = 'DELETE' then
    v_ids := array(select o.id from old_rows o);
  else
    v_ids := array(select d.id from (
      (select o.id, o.transfer_no, o.source_id, o.destination_id, o.captain_id, o.status, o.revision, o.shipping_reference,
         o.dispatched_at, o.created_at from old_rows o
       except all select n.id, n.transfer_no, n.source_id, n.destination_id, n.captain_id, n.status, n.revision,
         n.shipping_reference, n.dispatched_at, n.created_at from new_rows n)
      union all
      (select n.id, n.transfer_no, n.source_id, n.destination_id, n.captain_id, n.status, n.revision, n.shipping_reference,
         n.dispatched_at, n.created_at from new_rows n
       except all select o.id, o.transfer_no, o.source_id, o.destination_id, o.captain_id, o.status, o.revision,
         o.shipping_reference, o.dispatched_at, o.created_at from old_rows o)) d);
  end if;
  if pg_catalog.cardinality(v_ids) > 0 then
    insert into naturecare_private.catalogue_changes(kind, key)
    select distinct 'a', x.product_id from (
      select i.product_id from public.stock_transfer_items i where i.transfer_id = any(v_ids)
      union select r.product_id from public.stock_reservations r where r.transfer_id = any(v_ids)) x;
  end if;
  return null;
end $$;

create function naturecare_private.catalogue_cap_peer_transfers() returns trigger
language plpgsql security definer set search_path = '' as $$
declare v_ids uuid[];
begin
  if tg_op = 'INSERT' then
    v_ids := array(select n.id from new_rows n);
  elsif tg_op = 'DELETE' then
    v_ids := array(select o.id from old_rows o);
  else
    v_ids := array(select d.id from (
      (select o.id, o.transfer_no, o.kind, o.source_id, o.destination_id, o.province_id, o.status, o.revision, o.amount, o.created_at
         from old_rows o
       except all select n.id, n.transfer_no, n.kind, n.source_id, n.destination_id, n.province_id, n.status, n.revision, n.amount,
         n.created_at from new_rows n)
      union all
      (select n.id, n.transfer_no, n.kind, n.source_id, n.destination_id, n.province_id, n.status, n.revision, n.amount, n.created_at
         from new_rows n
       except all select o.id, o.transfer_no, o.kind, o.source_id, o.destination_id, o.province_id, o.status, o.revision, o.amount,
         o.created_at from old_rows o)) d);
  end if;
  if pg_catalog.cardinality(v_ids) > 0 then
    insert into naturecare_private.catalogue_changes(kind, key)
    select distinct 'a', r.product_id from public.stock_reservations r where r.peer_transfer_id = any(v_ids);
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- order lines (hot path)
-- A line moves the label of its product (open lines are pending stock) and, for an offer with a total limit, its
-- remaining count: `u` for a sale, `r` for an edit or a delete (it can revive the offer, §20.3). The offer id is cast
-- only when it is a uuid (basket and combo lines carry other ids). One insert per statement.
create function naturecare_private.catalogue_cap_order_items() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_op = 'INSERT' then
    insert into naturecare_private.catalogue_changes(kind, key)
    select distinct 'a', n.product_id from new_rows n
    union
    select distinct 'u', f.id from new_rows n join public.product_offers f
      on f.id = case when n.offer ->> 'id' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                     then (n.offer ->> 'id')::uuid end
      and f.total_limit is not null;
  elsif tg_op = 'DELETE' then
    insert into naturecare_private.catalogue_changes(kind, key)
    select distinct 'a', o.product_id from old_rows o
    union
    select distinct 'r', f.id from old_rows o join public.product_offers f
      on f.id = case when o.offer ->> 'id' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                     then (o.offer ->> 'id')::uuid end
      and f.total_limit is not null;
  else
    insert into naturecare_private.catalogue_changes(kind, key)
    with d as materialized (
      (select o.id, o.order_id, o.product_id, o.qty, o.wallet_returned_qty, o.offer from old_rows o
       except all select n.id, n.order_id, n.product_id, n.qty, n.wallet_returned_qty, n.offer from new_rows n)
      union all
      (select n.id, n.order_id, n.product_id, n.qty, n.wallet_returned_qty, n.offer from new_rows n
       except all select o.id, o.order_id, o.product_id, o.qty, o.wallet_returned_qty, o.offer from old_rows o)
    )
    select distinct 'a', d.product_id from d
    union
    select distinct 'r', f.id from d join public.product_offers f
      on f.id = case when d.offer ->> 'id' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                     then (d.offer ->> 'id')::uuid end
      and f.total_limit is not null;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- orders (hot path, row trigger)
-- An order entering or leaving new/assigned, or an open order changing captain, source or area, moves the labels of its
-- lines (pending stock, queued units). Entering or leaving cancelled/returned changes the sold count of its limited
-- offers (`r`). A row trigger on these four columns only, so the many other order updates do not fire it.
create function naturecare_private.catalogue_cap_orders() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  v_open_old boolean := old.status in ('new', 'assigned');
  v_open_new boolean := new.status in ('new', 'assigned');
begin
  if v_open_old is distinct from v_open_new
     or ((v_open_old or v_open_new)
         and row(old.captain_id, old.order_source, old.area_id) is distinct from row(new.captain_id, new.order_source, new.area_id)) then
    insert into naturecare_private.catalogue_changes(kind, key)
    select distinct 'a', i.product_id from public.order_items i where i.order_id = new.id;
  end if;
  if (old.status in ('cancelled', 'returned')) is distinct from (new.status in ('cancelled', 'returned')) then
    insert into naturecare_private.catalogue_changes(kind, key)
    select distinct 'r', f.id from public.order_items i join public.product_offers f
      on f.id = case when i.offer ->> 'id' ~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$'
                     then (i.offer ->> 'id')::uuid end
      and f.total_limit is not null
    where i.order_id = new.id;
  end if;
  return null;
end $$;

-- ---------------------------------------------------------------- triggers
do $$
declare
  t text; s text; r text;
begin
  foreach t in array array['public.products', 'public.product_media', 'public.product_relations', 'public.product_categories',
    'public.product_collections', 'public.product_collection_items', 'public.product_offers', 'public.product_offer_parts',
    'public.product_offer_gifts', 'public.marketer_point_campaigns', 'public.commerce_settings', 'public.settings',
    'public.sales_teams', 'public.team_product_margins', 'naturecare_private.open_seller_margins',
    'naturecare_private.marketer_tier_versions', 'naturecare_private.marketer_tier_products', 'naturecare_private.seller_guidance',
    'naturecare_private.initial_catalogue', 'public.delivery_provinces', 'public.delivery_areas', 'public.warehouses',
    'public.captains', 'public.stock', 'public.stock_reservations', 'public.order_supply_claims', 'public.stock_transfers',
    'public.stock_transfer_items', 'naturecare_private.peer_transfers', 'public.order_stock_holds', 'public.product_availability',
    'public.product_availability_areas', 'public.product_availability_provinces', 'public.order_items']
  loop
    r := split_part(t, '.', 2);
    s := 'naturecare_private.catalogue_cap_' || r || '()';
    execute format('create trigger %I after insert on %s referencing new table as new_rows for each statement execute function %s',
      'catalogue_cap_' || r || '_insert', t, s);
    execute format('create trigger %I after update on %s referencing old table as old_rows new table as new_rows for each statement execute function %s',
      'catalogue_cap_' || r || '_update', t, s);
    execute format('create trigger %I after delete on %s referencing old table as old_rows for each statement execute function %s',
      'catalogue_cap_' || r || '_delete', t, s);
    execute format('create trigger %I after truncate on %s for each statement execute function naturecare_private.catalogue_cap_truncate()',
      'catalogue_cap_' || r || '_truncate', t);
  end loop;
end $$;

create trigger catalogue_cap_orders_update after update of status, captain_id, order_source, area_id on public.orders
  for each row when (row(old.status, old.captain_id, old.order_source, old.area_id)
    is distinct from row(new.status, new.captain_id, new.order_source, new.area_id))
  execute function naturecare_private.catalogue_cap_orders();
create trigger catalogue_cap_orders_truncate after truncate on public.orders
  for each statement execute function naturecare_private.catalogue_cap_truncate();

-- Nothing here is callable by a client role.
do $$
declare f regprocedure;
begin
  for f in select p.oid::regprocedure from pg_catalog.pg_proc p join pg_catalog.pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'naturecare_private'
      and (p.proname like 'catalogue\_cap\_%' or p.proname in ('catalogue_offer_rows', 'catalogue_campaign_rows', 'catalogue_log_tier_products',
        'catalogue_vis_moved', 'catalogue_margin_moves_cards'))
  loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
