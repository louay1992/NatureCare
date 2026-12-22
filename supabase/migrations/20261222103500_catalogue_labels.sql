-- Change-only catalogue sync, stage 6 (catalogue-delta spec §5.6, §7): the availability labels lane.
--
-- naturecare_private.catalogue_labels(p_ids) is the set-based equivalent of
-- marketer_availability_catalogue()'s `products` for the visible products in p_ids (null: all of them): the same base
-- filter, the same exceptions (manual labels, reservations, open supply claims, open order lines, boxes and sachets)
-- computed product by product, and the same «one real label per set of warehouses with stock» rule of
-- uncommitted_catalogue_stock() for every other product, with the exceptions and the sets computed for the id set only.
-- A label reads no clock (test T11), so it stays valid until one of its inputs changes; the change log (20261221122000)
-- records those inputs as `a` (one product) and `A` (geography: every product).
--
-- The sync answers carry the lane on the first page of a sync:
--   "labels": {checked_at, all, dict: {key: label}, set: {product: key}, del: [product], multi_provinces}
-- - a complete set or more changed products than half the visible ones: `all: true` with every label, computed once
--   per change of their inputs and kept per product in naturecare_private.catalogue_label_cache (every viewer gets the
--   same);
-- - otherwise the products of the `a` keys and of the content (`p`, not patch) keys, with the boxes and sachets they
--   open (pack_of both ways), and the labels that flipped (`L`): `set` for the visible ones, `del` for the others; of
--   the `a` products only the labels a device may not hold (the owner's condition: only the states that changed);
--   after a geography change (`A`) also `multi_provinces`, and only the labels that flipped, not every label (re-measure
--   of 21 December: every label to every session once, about 117 KB gzip a session at 5,200 SKUs);
-- - nothing changed for the labels: no lane.
-- checked_at is now(), exactly as marketer_availability_catalogue(). The labels are not team-dependent; both sync RPCs'
-- gates already satisfy marketer_availability_catalogue()'s gate (a member or a storefront supervisor).
--
-- catalogue_sync_core (20261221123000) is renamed catalogue_sync_core_before_labels and wrapped, as the project does for
-- its other layers. No policy, grant or existing RPC changes; every new function is private.
--
-- No sync waits on another for a label (load model, 21 Dec: 58 of the 60 pool connections slept in the cache lock's
-- poll after a burst of orders): a stale label is computed by the call that locks its row at once, every label computed
-- is kept and a flip is logged only for a kept label, and the labels no sync computed (a geography change, a prune, a
-- row another call held) are finished in the background by the labels' lap, one bounded step per writable sync
-- (catalogue_label_advance; catalogue_refresh_labels for an optional job, scheduled by nothing).
--
-- Deviation from §7 (measured, see the notes): a label run costs about 20 ms on native Postgres 16 with ten
-- warehouses, so all 5,200 labels take ~4.3 s and 400 changed products could reach the 8 s statement timeout. Every
-- label is therefore kept per product and computed again only when one of its inputs changed, instead of computed per
-- viewer; a subset lane is sent up to half the visible products (the load model, S8: switching to every label at 100
-- ids sent every label to most sessions of a busy hour).

-- availability_label(id) for every product of p_ids in one pass (doc §22.3): the auto labels from grouped reads of the
-- stock, reservations, open order lines and open supply claims of the asked products, their boxes and their sachets in
-- the warehouses that serve an area or are the main one, instead of stock_position, queued_units, claims_uncovered,
-- openable_units and promised_packs once per warehouse and product (the commerce definitions, which stay as they are).
-- Equal to availability_label for every product (tests/catalogue-label-batch.test.cjs); ids that are no product give
-- no row. A manual label (a few products) is still read by availability_label.
--   net(w, p) = free(w, p) + openable(w, p) - pending(w, p) - claims_uncovered(w, p) - promised_packs(w, p)
--   free = stock - every reservation; openable = greatest(0, free - uncovered - pending of the box) * pack_size;
--   promised = ceil(greatest(0, pending + uncovered - free of the sachet) / its pack_size).
create function naturecare_private.catalogue_label_batch(p_ids uuid[]) returns table (product_id uuid, label jsonb)
language sql stable security definer set search_path = '' as $$
  with asked as materialized (
    select p.id, p.pack_of, p.pack_size, a.product_id is not null has_row,
      a.product_id is null or coalesce(a.mode = 'auto', false) auto,
      a.state, a.soon_line, a.eta_date, a.eta_source
    from (select distinct x.id from pg_catalog.unnest(p_ids) x(id)) x
      cross join lateral (select q.id, q.pack_of, q.pack_size from public.products q where q.id = x.id limit 1) p
      left join public.product_availability a on a.product_id = p.id
  ), main as materialized (
    select naturecare_private.main_warehouse() id
  ), areas as materialized (
    select * from naturecare_private.served_areas()
  ), whs as materialized (
    select a.warehouse_id id from areas a union select m.id from main m where m.id is not null
  ), live as materialized (
    -- availability_label's shortcut: no positive stock anywhere and no box to open is an empty scope.
    select s.id, s.pack_of, s.pack_size from asked s
    where s.auto and (s.pack_of is not null or exists (select 1 from public.stock k where k.product_id = s.id and k.qty > 0))
  ), sachets as materialized (
    select q.id, q.pack_of box, q.pack_size from public.products q
    where q.pack_of in (select l.id from live l) and q.pack_size > 0
  ), items as materialized (
    select l.id from live l union select l.pack_of from live l where l.pack_of is not null union select s.id from sachets s
  ), demand as materialized (
    -- queued_units without a cutoff: the open lines of an order whose captain's warehouse is w.
    select c.warehouse_id w, i.product_id x, o.id oid, pg_catalog.sum(i.qty) qty
    from public.order_items i join public.orders o on o.id = i.order_id join public.captains c on c.id = o.captain_id
    where i.product_id in (select t.id from items t) and o.status in ('new', 'assigned')
      and (o.order_source in ('marketer_app', 'personal_wallet') or (o.order_source = 'operations' and o.area_id is not null))
      and c.warehouse_id in (select h.id from whs h)
    group by c.warehouse_id, i.product_id, o.id
  ), held as materialized (
    -- What each of those orders holds there: a reservation counts once per order (order_id or reward_order_id).
    select r.warehouse_id w, r.product_id x, k.id oid, pg_catalog.sum(r.qty) qty
    from public.stock_reservations r cross join lateral (select r.order_id id union select r.reward_order_id) k
    where k.id is not null and r.product_id in (select t.id from items t) and r.warehouse_id in (select h.id from whs h)
      and k.id in (select d.oid from demand d)
    group by r.warehouse_id, r.product_id, k.id
  ), pending as materialized (
    select d.w, d.x, pg_catalog.sum(d.qty - coalesce(h.qty, 0)) units
    from demand d left join held h on h.w = d.w and h.x = d.x and h.oid = d.oid
    where d.qty > coalesce(h.qty, 0)
    group by d.w, d.x
  ), claims as materialized (
    select c.source_warehouse_id w, c.product_id x, c.warehouse_id dest, c.route, pg_catalog.sum(c.qty) qty
    from public.order_supply_claims c
    where c.status = 'open' and c.product_id in (select t.id from items t) and c.source_warehouse_id in (select h.id from whs h)
    group by c.source_warehouse_id, c.product_id, c.warehouse_id, c.route
  ), uncovered as materialized (
    -- claims_uncovered with supply_cover per destination and route.
    select c.w, c.x, pg_catalog.sum(greatest(0, c.qty - case
      when c.route = 'shipping' then
        coalesce((select pg_catalog.sum(i.remaining) from public.stock_transfers t join public.stock_transfer_items i on i.transfer_id = t.id
          where t.source_id = c.w and t.destination_id = c.dest and t.status in ('in_transit', 'partial')
            and i.product_id = c.x and i.remaining > 0), 0)
        + coalesce((select pg_catalog.sum(r.qty) from public.stock_reservations r join public.stock_transfers t on t.id = r.transfer_id
          where t.source_id = c.w and t.destination_id = c.dest and r.product_id = c.x), 0)
      when c.route = 'direct_peer' then
        coalesce((select pg_catalog.sum(r.qty) from public.stock_reservations r join naturecare_private.peer_transfers t on t.id = r.peer_transfer_id
          where t.source_id = c.w and t.destination_id = c.dest and r.product_id = c.x), 0)
      else 0 end)) units
    from claims c group by c.w, c.x
  ), fig as materialized (
    -- Joins only (no lookup per cell): every warehouse and product of the call is one hash join away.
    select h.id w, t.id x, coalesce(k.qty, 0) - coalesce(r.qty, 0) free, coalesce(p.units, 0) pend, coalesce(u.units, 0) cu
    from whs h cross join items t
      -- The stock rows of the call's products by key (joined directly, the planner hashes the whole stock table).
      left join (select k.warehouse_id, k.product_id, k.qty from items t3
        cross join lateral (select k.* from public.stock k where k.product_id = t3.id offset 0) k) k
        on k.warehouse_id = h.id and k.product_id = t.id
      left join (select r.warehouse_id w, r.product_id x, pg_catalog.sum(r.qty) qty from public.stock_reservations r
        where r.product_id in (select t2.id from items t2) group by r.warehouse_id, r.product_id) r on r.w = h.id and r.x = t.id
      left join pending p on p.w = h.id and p.x = t.id
      left join uncovered u on u.w = h.id and u.x = t.id
  ), promised as materialized (
    select s.box, z.w, pg_catalog.sum(pg_catalog.ceil(greatest(0, z.pend + z.cu - z.free)::numeric / s.pack_size)) packs
    from sachets s join fig z on z.x = s.id group by s.box, z.w
  ), nets as materialized (
    select f.w, l.id, f.free - f.pend - f.cu
      + coalesce(greatest(0, b.free - b.cu - b.pend) * l.pack_size, 0) - coalesce(m.packs, 0) net
    from live l join fig f on f.x = l.id
      left join fig b on b.w = f.w and b.x = l.pack_of
      left join promised m on m.box = l.id and m.w = f.w
  ), marked as (
    select n.id, a.area_id, a.area_name, a.province_id, a.warehouse_id, n.net > 0 covered
    from areas a join nets n on n.w = a.warehouse_id
  ), by_province as (
    select m.id, m.province_id, pg_catalog.count(*) total, pg_catalog.count(*) filter (where m.covered) covered,
      pg_catalog.count(distinct m.warehouse_id) warehouses,
      pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', m.area_id, 'name', m.area_name) order by m.area_name)
        filter (where m.covered) covered_areas
    from marked m group by m.id, m.province_id
  ), scope as materialized (
    select b.id,
      coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('id', b.province_id,
          'name', p.name, 'coverage', case when b.covered = b.total then 'full' else 'partial' end,
          'areas', case when b.covered < b.total and b.warehouses > 1 then b.covered_areas end)) order by p.name)
        filter (where b.covered > 0), '[]'::jsonb) provinces,
      pg_catalog.count(*) served, pg_catalog.count(*) filter (where b.covered = b.total) "full"
    from by_province b join public.delivery_provinces p on p.id = b.province_id
    group by b.id
  ), main_net as materialized (
    select n.id, n.net from nets n join main m on m.id = n.w
  )
  select s.id, pg_catalog.jsonb_strip_nulls(case
      when sc.served > 0 and sc."full" = sc.served then pg_catalog.jsonb_build_object('state', 'available')
      when pg_catalog.jsonb_array_length(sc.provinces) > 0 then pg_catalog.jsonb_build_object('state', 'provinces', 'provinces', sc.provinces)
      else pg_catalog.jsonb_build_object('state', 'out', 'on_request', coalesce(mn.net, 0) > 0) end
    || pg_catalog.jsonb_build_object('mode', 'auto')
    || case when s.has_row then pg_catalog.jsonb_build_object('soon', s.state = 'soon' or s.soon_line,
      'eta_date', s.eta_date, 'eta_source', case when s.eta_date is not null then s.eta_source end) else '{}'::jsonb end)
  from asked s left join scope sc on sc.id = s.id left join main_net mn on mn.id = s.id where s.auto
  union all
  select s.id, naturecare_private.availability_label(s.id) from asked s where not s.auto
$$;

create function naturecare_private.catalogue_labels(p_ids uuid[]) returns table (product_id uuid, label jsonb)
language sql stable security definer set search_path = '' as $$
  -- Two branches, so that a subset reads its products by key: one generic plan for `p_ids is null or p.id = any(p_ids)`
  -- scans every product (found by the load model, §20.4).
  with vis as materialized (
    select p.id from public.products p join public.product_categories c on c.id = p.category_id and c.active
    where p_ids is null and p.active and p.app_published and p.archived_at is null
    union all
    select p.id from public.products p join public.product_categories c on c.id = p.category_id and c.active
    where p.id = any(p_ids) and p.active and p.app_published and p.archived_at is null
  ), exceptions as materialized (
    select a.product_id from public.product_availability a where a.product_id in (select v.id from vis v)
    union select r.product_id from public.stock_reservations r where r.product_id in (select v.id from vis v)
    union select s.product_id from public.order_supply_claims s where s.status = 'open' and s.product_id in (select v.id from vis v)
    union select i.product_id from public.order_items i join public.orders o on o.id = i.order_id
      where o.status in ('new', 'assigned') and i.product_id in (select v.id from vis v)
    union select p.id from public.products p where p.pack_of is not null and p.id in (select v.id from vis v)
    union select p.pack_of from public.products p where p.pack_of in (select v.id from vis v)
  ), coverage as materialized (
    select v.id, coalesce(pg_catalog.array_agg(s.warehouse_id order by s.warehouse_id)
      filter (where s.warehouse_id is not null), '{}'::uuid[]) warehouses
    from vis v left join public.stock s on s.product_id = v.id and s.qty > 0
    where not exists (select 1 from exceptions e where e.product_id = v.id)
    group by v.id
  ), representatives as materialized (
    select c.warehouses, pg_catalog.min(c.id::text)::uuid id from coverage c group by c.warehouses
  ), batch as materialized (
    -- Every label of the call in one pass (catalogue_label_batch, doc §22.3), not availability_label once per product.
    -- No call at all when nothing is asked.
    select b.product_id, b.label from (select array(select r.id from representatives r
        union select e.product_id from exceptions e where e.product_id in (select v.id from vis v)) ids) x
      cross join lateral naturecare_private.catalogue_label_batch(x.ids) b
    where pg_catalog.cardinality(x.ids) > 0
  ), labels as materialized (
    select r.warehouses, b.label value from representatives r join batch b on b.product_id = r.id
  )
  select c.id, l.value from coverage c join labels l using (warehouses)
  union all
  select e.product_id, b.label from exceptions e join batch b on b.product_id = e.product_id
  where e.product_id in (select v.id from vis v)
$$;

-- The dictionary key of a label.
create function naturecare_private.catalogue_label_key(p_label jsonb) returns text
language sql immutable set search_path = '' as $$
  select pg_catalog.left(pg_catalog.md5(p_label::text), 12)
$$;

-- Every label is the same for every viewer and costs milliseconds each (availability_label runs about 4 ms on
-- PostgreSQL 17 and 20 ms on a heavy geography): all 5,200 take seconds. Each label is therefore kept, product by
-- product, with the snapshot it was computed under, and computed again only when one of its inputs changed since: an
-- `a` or content `p` change of the product, of its family, of its box or of its sachet, or an `A` change (geography).
-- A sale or a stock move thus computes again the labels of the products it touched, once, for every session after it.
-- (The load model found that one memo of every label, dropped by each order, cost seconds a sync at 10,000 sessions.)
-- A row stays once a label was computed (snap null: no longer valid, computed again when asked): it also records that
-- a device may hold a label for that product, so that `del` never names a product nobody was shown (review finding).
create table naturecare_private.catalogue_label_cache (
  product_id uuid primary key,
  label jsonb not null,
  snap pg_snapshot
);
alter table naturecare_private.catalogue_label_cache enable row level security;
revoke all on naturecare_private.catalogue_label_cache from public, anon, authenticated;
-- The staleness check reads the log by key (and the `A` rows, whose key is null) from each label's snapshot on.
create index catalogue_changes_key on naturecare_private.catalogue_changes (key, xid);

-- The background progress of the labels (owner's decision of 2026-12-20: a geography change is processed in the
-- background without disrupting users): one lap over every visible product with a kept label, in id order, from `pos`
-- (the last product checked) to `lap_start` after wrapping once. A lap starts (or, under way, starts again from where
-- it is) when a geography change (`A`) or a prune committed since the last look (`geo_snap`, `pruned_seen`), or when a
-- sync left a stale label behind (a request below). Deterministic and resumable: the progress is this row.
create table naturecare_private.catalogue_label_lap (
  id boolean primary key default true check (id),
  pos uuid not null default '00000000-0000-0000-0000-000000000000',
  lap_start uuid,
  wrapped boolean not null default false,
  geo_snap pg_snapshot not null,
  pruned_seen xid8 not null default '0',
  stepped_at timestamptz
);
insert into naturecare_private.catalogue_label_lap(geo_snap) values (pg_catalog.pg_current_snapshot());
-- A sync that left a stale label behind asks for it here. Past its budget it asks for a lap (product_id null), and the
-- lap deletes those rows (one call at a time). A label whose row another call held is named (product_id): every writable
-- sync's next step takes the named rows no other call has taken (SKIP LOCKED) and computes the labels it can lock at
-- once, whatever the lap's position or interval (catalogue_label_advance), so that the viewer whose sync left them gets
-- them at its next sync (concurrency case 14). No sync ever waits on another here.
create table naturecare_private.catalogue_label_requests (
  xid xid8 not null default pg_catalog.pg_current_xact_id(),
  product_id uuid
);
create index catalogue_label_requests_product on naturecare_private.catalogue_label_requests (product_id);
alter table naturecare_private.catalogue_label_lap enable row level security;
alter table naturecare_private.catalogue_label_requests enable row level security;
revoke all on naturecare_private.catalogue_label_lap, naturecare_private.catalogue_label_requests from public, anon, authenticated;

-- The products of p_ids whose kept label is no longer valid (or that have none): an `a` or content `p` change of the
-- product, of its family, of its box or of its sachet, or an `A` change (geography), since the label's snapshot, or a
-- snapshot older than the log. Read with the calling statement's snapshot.
create function naturecare_private.catalogue_label_stale(p_ids uuid[]) returns uuid[]
language sql stable security definer set search_path = '' as $$
  select array(
    with c as materialized (
      select k.product_id, k.snap, pg_catalog.pg_snapshot_xmin(k.snap) x, q.family_id, q.pack_of,
        (select s.id from public.products s where s.pack_of = k.product_id) sachet
      from naturecare_private.catalogue_label_cache k join public.products q on q.id = k.product_id
      where k.product_id = any(p_ids)
    ), geography as materialized (
      select x.xid from naturecare_private.catalogue_changes x
      where x.key is null and x.kind = 'A' and x.xid >= (select min(c.x) from c)
        and pg_catalog.pg_visible_in_snapshot(x.xid, pg_catalog.pg_current_snapshot())
    )
    select v.id from pg_catalog.unnest(p_ids) v(id) where not exists (select 1 from c where c.product_id = v.id)
    union
    select c.product_id from c
    where c.snap is null or c.x < (select s.pruned_through from naturecare_private.catalogue_log_state s)
      or exists (select 1 from geography g where not pg_catalog.pg_visible_in_snapshot(g.xid, c.snap))
      or exists (select 1 from naturecare_private.catalogue_changes x
        where x.key in (c.product_id, c.family_id, c.pack_of, c.sachet) and x.xid >= c.x
          and not pg_catalog.pg_visible_in_snapshot(x.xid, c.snap)
          and pg_catalog.pg_visible_in_snapshot(x.xid, pg_catalog.pg_current_snapshot()) and (x.kind = 'a' or (x.kind = 'p' and not x.patch))))
$$;

-- Computes the labels of p_ids and keeps them, the caller holding them (their rows locked, or for a product with no row
-- its per-product lock): each label that differs from the kept one is logged as an `L` flip in the same statement. Every
-- label it computes is kept, so a flip is logged only for a label that is kept, and every change of a kept label is a
-- flip (review finding exactness-labels-unkept-flip-back). `sent`: no label was kept before, or it flipped.
create function naturecare_private.catalogue_label_keep(p_ids uuid[]) returns table (product_id uuid, label jsonb, sent boolean)
language sql volatile security definer set search_path = '' as $$
  with old as materialized (
    select k.product_id, k.label from naturecare_private.catalogue_label_cache k where k.product_id = any(p_ids)
  ), fresh as materialized (
    select l.product_id, l.label from naturecare_private.catalogue_labels(p_ids) l
  ), flipped as (
    insert into naturecare_private.catalogue_changes(kind, key)
    select 'L', f.product_id from fresh f join old o on o.product_id = f.product_id
    where naturecare_private.catalogue_label_key(o.label) <> naturecare_private.catalogue_label_key(f.label)
  ), kept as (
    insert into naturecare_private.catalogue_label_cache as k (product_id, label, snap)
    select f.product_id, f.label, pg_catalog.pg_current_snapshot() from fresh f
    on conflict (product_id) do update set label = excluded.label, snap = excluded.snap
  )
  select f.product_id, f.label,
    o.product_id is null or naturecare_private.catalogue_label_key(o.label) <> naturecare_private.catalogue_label_key(f.label)
  from fresh f left join old o on o.product_id = f.product_id
$$;

-- The labels of the visible products in p_ids (null: every visible product): the kept ones that are still valid, and
-- the stale ones computed now and kept. `computed`: this call computed the label (kept, or not when it could not be);
-- `sent`: of those, the ones a device may not hold yet (no label was kept before, it flipped, or it was not kept), the
-- only ones the lane sends. No call ever waits on another (load model: 58 of the 60 pool connections
-- slept in the old lock's poll after a burst of orders):
-- - a stale label with a kept one is computed only when this call can lock its row at once (FOR UPDATE SKIP LOCKED,
--   no shared lock table); a row held by another call is being computed and kept by it, whose `L` row this viewer's
--   next window holds, so the kept label is answered meanwhile and not sent. Concurrent syncs thus compute each label
--   once between them, never the same ones.
-- - past naturecare.catalogue_label_slice_over stale labels with a kept one (default 1,000: a geography change, a prune,
--   a bulk import) none is computed here: the lap below computes them in the background.
-- - a label left stale here is asked for (catalogue_label_requests), so it is computed even when no viewer's window
--   names its product again: one whose row another call held is named, and the next writable sync computes it before
--   its lane (catalogue_label_advance), so that the flip reaches every viewer at its next sync after the holder's
--   commit; past the budget a lap is asked for.
-- - a product with no kept label (a new product, a first catalogue) has nothing to answer: up to 100 are computed and
--   kept under a per-product lock taken at once; one held by another call (or the night's lock) is computed without
--   being kept and marks the cursor (naturecare.catalogue_label_unkept), so that the viewer's next sync takes every
--   label. More than 100 (a first catalogue) are kept under the cache's exclusive lock taken at once, or answered with
--   a retryable 55P03 at once, never after a wait.
-- A read-only transaction computes without keeping; its cursor is marked (catalogue_sync_core).
create function naturecare_private.catalogue_label_map(p_ids uuid[]) returns table (product_id uuid, label jsonb, computed boolean,
  sent boolean)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_write boolean := pg_catalog.current_setting('transaction_read_only') = 'off';
  v_vis uuid[]; v_stale uuid[]; v_new uuid[]; v_old uuid[]; v_mine uuid[] := '{}'; v_newmine uuid[] := '{}'; v_unkept uuid[];
  v_lap boolean := false;
  v_over integer := coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_label_slice_over', true), '')::integer, 1000);
begin
  v_vis := array(
    select p.id from public.products p join public.product_categories c on c.id = p.category_id and c.active
    where p_ids is null and p.active and p.app_published and p.archived_at is null
    union all
    select p.id from public.products p join public.product_categories c on c.id = p.category_id and c.active
    where p.id = any(p_ids) and p.active and p.app_published and p.archived_at is null);
  v_stale := naturecare_private.catalogue_label_stale(v_vis);
  v_new := array(select x from pg_catalog.unnest(v_stale) x
    where not exists (select 1 from naturecare_private.catalogue_label_cache k where k.product_id = x));
  v_old := array(select x from pg_catalog.unnest(v_stale) x except select x from pg_catalog.unnest(v_new) x);
  if pg_catalog.cardinality(v_old) > v_over then v_old := '{}'; v_lap := true; end if;
  if v_write then
    if pg_catalog.cardinality(v_old) > 0 then
      select coalesce(pg_catalog.array_agg(s.product_id), '{}') into v_mine from (
        select k.product_id from naturecare_private.catalogue_label_cache k where k.product_id = any(v_old)
        order by k.product_id for update skip locked) s;
    end if;
    if pg_catalog.cardinality(v_new) > 100 then
      if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtext('naturecare.catalogue_label_cache')) then
        raise exception 'تُحدَّث حالات التوفر الآن، أعيدي المحاولة بعد لحظات' using errcode = '55P03', hint = 'retry_ms=2000';
      end if;
      v_newmine := v_new;
    elsif pg_catalog.cardinality(v_new) > 0
      and pg_catalog.pg_try_advisory_xact_lock_shared(pg_catalog.hashtext('naturecare.catalogue_label_cache')) then
      v_newmine := array(select x from pg_catalog.unnest(v_new) x
        where pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-label|' || x::text, 0)));
    end if;
    -- A stale label left behind is asked for: past the budget a lap; one whose row another call held by name, so that
    -- the next writable sync computes it whatever the lap's position (a holder that keeps it first leaves it fresh).
    if v_lap then
      insert into naturecare_private.catalogue_label_requests default values;
    end if;
    insert into naturecare_private.catalogue_label_requests(product_id)
    select x from pg_catalog.unnest(v_old) x
    where not x = any(v_mine)
      and not exists (select 1 from naturecare_private.catalogue_label_requests r where r.product_id = x);
    v_unkept := array(select x from pg_catalog.unnest(v_new) x except select x from pg_catalog.unnest(v_newmine) x);
    if pg_catalog.cardinality(v_unkept) > 0 then
      perform pg_catalog.set_config('naturecare.catalogue_label_unkept', 'on', true);
    end if;
    -- A new statement, after the locks: it sees every label kept before them, so one kept meanwhile is fresh again.
    v_mine := naturecare_private.catalogue_label_stale(v_mine || v_newmine);
    return query
      select m.product_id, m.label, true, m.sent from naturecare_private.catalogue_label_keep(v_mine) m
      union all
      select l.product_id, l.label, true, true from naturecare_private.catalogue_labels(v_unkept) l where pg_catalog.cardinality(v_unkept) > 0
      union all
      select k.product_id, k.label, false, false from naturecare_private.catalogue_label_cache k
      where k.product_id = any(v_vis) and not k.product_id = any(v_mine);
  else
    v_stale := v_new || v_old;
    return query
      select l.product_id, l.label, true, true from naturecare_private.catalogue_labels(v_stale) l where pg_catalog.cardinality(v_stale) > 0
      union all
      select k.product_id, k.label, false, false from naturecare_private.catalogue_label_cache k
      where k.product_id = any(v_vis) and not k.product_id = any(v_stale);
  end if;
end $$;

-- One step of the lap (owner's decision of 2026-12-20: a geography change is processed in the background, without
-- disrupting users): every writable sync runs it before its lane, and it does nothing (a few index reads) unless a lap
-- is due. One call at a time (a try-lock: the others skip it, never wait), and one step per
-- naturecare.catalogue_label_lap_every (default 1 s: at 10,000 sessions the syncs come many a second, and the lap stays
-- a small steady load instead of a step in every sync); a step checks up to 8 x p_max products of the
-- lap in id order (default naturecare.catalogue_label_lap_max, 200) and computes and keeps at most p_max of the stale
-- ones, logging each flip as `L`, so that no sync does the whole recomputation and none is stuck on a label from
-- before the change: every product is checked after the last change that asked for the lap. A stale row held by
-- another call stops the lap before it (its holder keeps it; the next step checks it again). Before the lap, and
-- outside its interval and its lock, every call takes up to p_max named requests (labels a sync left stale because
-- another call held their rows) that no other call has taken, and computes and keeps those it can lock at once; the
-- ones still held are named again. Returns the products whose label flipped: the calling sync sends them (it skips its
-- own `L` rows at its next sync).
create function naturecare_private.catalogue_label_advance(p_max integer default null) returns uuid[]
language plpgsql volatile security definer set search_path = '' as $$
declare
  zero constant uuid := '00000000-0000-0000-0000-000000000000';
  v_max integer := greatest(coalesce(p_max,
    nullif(pg_catalog.current_setting('naturecare.catalogue_label_lap_max', true), '')::integer, 200), 1);
  v_now pg_snapshot := pg_catalog.pg_current_snapshot();
  v_every interval := coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_label_lap_every', true), '')::interval,
    interval '1 second');
  s naturecare_private.catalogue_label_lap; v_due boolean; v_cand uuid[]; v_stale uuid[]; v_mine uuid[];
  v_cut uuid; v_last uuid; v_flips uuid[] := '{}'; v_named uuid[];
begin
  if pg_catalog.current_setting('transaction_read_only') = 'on' then return '{}'; end if;
  -- The named labels (a few index reads when there is none): taken by one call each, never waited for.
  if exists (select 1 from naturecare_private.catalogue_label_requests r where r.product_id is not null) then
    with taken as (
      delete from naturecare_private.catalogue_label_requests r where r.ctid = any(array(
        select q.ctid from naturecare_private.catalogue_label_requests q where q.product_id is not null
        limit v_max for update skip locked))
      returning r.product_id)
    select coalesce(pg_catalog.array_agg(distinct t.product_id), '{}') into v_named from taken t;
    -- Those still stale that have a kept label (a holder that kept one first left it fresh).
    v_named := array(select k.product_id from naturecare_private.catalogue_label_cache k
      where k.product_id = any(naturecare_private.catalogue_label_stale(v_named)));
    select coalesce(pg_catalog.array_agg(m.product_id), '{}') into v_mine from (
      select k.product_id from naturecare_private.catalogue_label_cache k where k.product_id = any(v_named)
      order by k.product_id for update skip locked) m;
    -- Still held by another call: named again, for a later sync.
    insert into naturecare_private.catalogue_label_requests(product_id)
    select x from pg_catalog.unnest(v_named) x where not x = any(v_mine);
    -- A new statement, after the locks (see catalogue_label_map).
    v_mine := naturecare_private.catalogue_label_stale(v_mine);
    if pg_catalog.cardinality(v_mine) > 0 then
      v_flips := array(select m.product_id from naturecare_private.catalogue_label_keep(v_mine) m where m.sent);
    end if;
  end if;
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtext('naturecare.catalogue_label_lap')) then
    return v_flips;
  end if;
  select * into s from naturecare_private.catalogue_label_lap;
  if p_max is null and s.stepped_at > pg_catalog.now() - v_every then return v_flips; end if;
  with asked as (delete from naturecare_private.catalogue_label_requests r where r.product_id is null returning 1)
  select exists (select 1 from asked)
    or exists (select 1 from naturecare_private.catalogue_changes x
      where x.key is null and x.kind = 'A' and x.xid >= pg_catalog.pg_snapshot_xmin(s.geo_snap)
        and not pg_catalog.pg_visible_in_snapshot(x.xid, s.geo_snap) and pg_catalog.pg_visible_in_snapshot(x.xid, v_now))
    or (select l.pruned_through from naturecare_private.catalogue_log_state l) > s.pruned_seen
  into v_due;
  if not v_due and s.lap_start is null then return v_flips; end if;
  if v_due then
    -- A lap from here: every product is checked after the change that asked for it.
    s.lap_start := s.pos; s.wrapped := false; s.geo_snap := v_now;
    s.pruned_seen := (select l.pruned_through from naturecare_private.catalogue_log_state l);
  end if;
  for i in 1..2 loop
    v_cand := array(select k.product_id from naturecare_private.catalogue_label_cache k
      join public.products p on p.id = k.product_id join public.product_categories c on c.id = p.category_id and c.active
      where p.active and p.app_published and p.archived_at is null
        and k.product_id > s.pos and (not s.wrapped or k.product_id <= s.lap_start)
      order by k.product_id limit v_max * 8);
    exit when pg_catalog.cardinality(v_cand) > 0;
    if s.wrapped then
      s.lap_start := null; s.wrapped := false;
      exit;
    end if;
    s.wrapped := true; s.pos := zero;
  end loop;
  if pg_catalog.cardinality(v_cand) > 0 then
    v_stale := array(select x from pg_catalog.unnest(naturecare_private.catalogue_label_stale(v_cand)) x order by x);
    select coalesce(pg_catalog.array_agg(m.product_id), '{}') into v_mine from (
      select k.product_id from naturecare_private.catalogue_label_cache k where k.product_id = any(v_stale[1:v_max])
      order by k.product_id for update skip locked) m;
    -- The lap goes up to the first stale label it did not take (held, or past the budget), excluded.
    v_cut := (select x from pg_catalog.unnest(v_stale) x where not x = any(v_mine) order by x limit 1);
    v_last := case when v_cut is null then v_cand[pg_catalog.cardinality(v_cand)]
      else (select x from pg_catalog.unnest(v_cand) x where x < v_cut order by x desc limit 1) end;
    s.pos := coalesce(v_last, s.pos);
    -- A new statement, after the locks (see catalogue_label_map).
    v_mine := naturecare_private.catalogue_label_stale(v_mine);
    if pg_catalog.cardinality(v_mine) > 0 then
      v_flips := v_flips || array(select m.product_id from naturecare_private.catalogue_label_keep(v_mine) m where m.sent);
    end if;
  end if;
  update naturecare_private.catalogue_label_lap l set pos = s.pos, lap_start = s.lap_start, wrapped = s.wrapped,
    geo_snap = s.geo_snap, pruned_seen = s.pruned_seen, stepped_at = pg_catalog.now() where l.id;
  return v_flips;
end $$;

-- The lap for a job (owner's decision of 2026-12-20): one step of up to p_max labels, as a sync would run it; returns
-- how many labels flipped. The syncs alone finish every lap; this only speeds it up. Nothing schedules it: a frequent
-- job (every few minutes, never only at night) is the owner's decision (20261221124500 schedules nothing without it).
create function naturecare_private.catalogue_refresh_labels(p_max integer default 2000) returns integer
language sql volatile security definer set search_path = '' as $$
  select pg_catalog.cardinality(naturecare_private.catalogue_label_advance(greatest(p_max, 1)))
$$;

-- The governorates served by several warehouses, as marketer_availability_catalogue() lists them, with each province
-- checked once rather than once per area (materialized, so that the check is not pushed below the distinct). The list
-- changes only with the geography, which logs an `A` row.
create function naturecare_private.catalogue_label_multi() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((with s as materialized (
      select distinct a.province_id from naturecare_private.served_areas() a)
    select pg_catalog.jsonb_agg(distinct s.province_id) from s
    where naturecare_private.province_multi_warehouse(s.province_id)), '[]'::jsonb)
$$;

-- The labels of a set of products (null: every visible product, `all: true`), without checked_at. With p_send (gap
-- plan step 4) `set` names only the products of p_send and, of the labels this call computed, those a device may not
-- hold (`sent`: a flip, a first label, or one not kept); null: every one. A recomputed label equal to the kept one is
-- not sent (the owner's condition, only the states that changed): a device that holds another label for it has an `L`
-- row for it in its window (it is in p_send) or a marked cursor. With p_flips (a geography change), never `all`: every
-- visible product's stale label is computed when it can be, and only its flip travels.
create function naturecare_private.catalogue_label_body(p_ids uuid[], p_send uuid[] default null, p_flips boolean default false)
returns jsonb language sql volatile security definer set search_path = '' as $$
  with l as materialized (
    select x.product_id, x.label, naturecare_private.catalogue_label_key(x.label) k from naturecare_private.catalogue_label_map(p_ids) x
    where (p_send is null and not p_flips) or x.sent or x.product_id = any(p_send)
  )
  select pg_catalog.jsonb_build_object('all', p_ids is null and not p_flips,
      'dict', coalesce((select pg_catalog.jsonb_object_agg(d.k, d.label) from (select distinct on (l.k) l.k, l.label from l) d), '{}'::jsonb),
      'set', coalesce((select pg_catalog.jsonb_object_agg(l.product_id, l.k) from l), '{}'::jsonb))
    -- `del`: the products of the subset without a label that a device may hold one for, that is whose label was ever
    -- computed (every label sent is computed through the cache, whose rows stay). The id of a product never shown (a
    -- draft, an inactive option member) does not leave the server (review finding).
    || case when p_ids is null then '{}'::jsonb else pg_catalog.jsonb_build_object('del', pg_catalog.to_jsonb(array(
      select x from pg_catalog.unnest(p_ids) x
      where (select k.product_id from naturecare_private.catalogue_label_cache k where k.product_id = x) is not null
        -- A visible product left out of `set` (its label did not flip) is not deleted.
        and not exists (select 1 from public.products p join public.product_categories c on c.id = p.category_id and c.active
          where p.id = x and p.active and p.app_published and p.archived_at is null)
      except select l.product_id from l))) end
    -- The governorates' list with every label (gap plan step 4); a subset lane carries it only after a geography
    -- change (catalogue_sync_core below), otherwise the device keeps the list it holds.
    || case when p_ids is not null then '{}'::jsonb
      else pg_catalog.jsonb_build_object('multi_provinces', naturecare_private.catalogue_label_multi()) end
$$;

-- The labels lane for a set of products (null: every visible product, `all: true`).
create function naturecare_private.catalogue_label_lane(p_ids uuid[], p_send uuid[] default null) returns jsonb
language sql volatile security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('checked_at', pg_catalog.now()) || naturecare_private.catalogue_label_body(p_ids, p_send)
$$;

alter function naturecare_private.catalogue_sync_core("char", text, text, uuid) rename to catalogue_sync_core_before_labels;

-- The sync with the labels lane on its first page (§7). Flips only (gap plan step 4): a product touched by an `a` row
-- (an order, a stock move) is sent only when its label flipped, that is when it has an `L` row in the window, or when
-- this call computed it again and it differs from the kept label (or none was kept); a product touched by a content
-- `p` row (it may have been shown or hidden) is always sent. A geography change (`A`) sends the governorates' list and, like an `a` row for every product, only the labels
-- that flipped: the lap and the syncs recompute every label it made stale, and each one that differs is an `L` row of a
-- later window (re-measure of 21 December: sending every label cost about 117 KB gzip a session at 5,200 SKUs).
--
-- Why that is exact: a label changes only when one of its inputs changes, which logs an `a`, `A` or content `p` row;
-- whoever computes it after that change (a writable sync or the lap) keeps it, comparing it with the kept label and
-- logging `L` when it differs; a label is never sent computed but not kept, except as below with a cursor mark.
-- That `L` row's xid is later than the snapshot of its computer, which saw the input's row, so it is never visible in a
-- cursor that did not see the input: every viewer gets the flip in exactly one window, or again harmlessly (two
-- computers may both log it). A read-only call computes without keeping or logging (and a writable one may compute a
-- new product's first label that another call is keeping), so a device may then hold a label the kept one does not
-- show; its cursor is marked (an `r` after the top-level hash) and its next writable sync takes
-- every label, which also keeps them. VOLATILE RPCs are POST-only through PostgREST, so this is a direct-SQL path.
create function naturecare_private.catalogue_sync_core(p_kind "char", p_cursor text, p_page text, p_viewer uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  zero constant uuid := '00000000-0000-0000-0000-000000000000';
  v_out jsonb; v_cursor text := p_cursor; v_own xid8; v_f text;
  v_old pg_snapshot; v_first pg_snapshot; v_all boolean; v_keys uuid[]; v_ids uuid[]; v_pkeys uuid[]; v_flips uuid[]; v_send uuid[];
  v_ro boolean := pg_catalog.current_setting('transaction_read_only') = 'on';
  v_mark boolean := false; v_lane jsonb; v_parts text[]; v_key text; v_lap uuid[] := '{}'; v_geo boolean; v_x jsonb;
begin
  -- The lane's own marks ride after the top-level hash (cursor field 3, page token field 6): `~<xid>` the transaction
  -- whose `L` rows this device already got (it computed them), `r` a read-only call before. The core never sees them:
  -- on later pages they only pass through into the cursor.
  v_parts := pg_catalog.string_to_array(p_cursor, '.');
  if p_page is null and pg_catalog.array_length(v_parts, 1) = 5 then
    v_f := v_parts[3];
    v_mark := pg_catalog.right(v_f, 1) = 'r';
    begin
      v_own := nullif(pg_catalog.split_part(pg_catalog.rtrim(v_f, 'r'), '~', 2), '')::xid8;
    exception when others then v_own := null;
    end;
    v_parts[3] := pg_catalog.split_part(pg_catalog.rtrim(v_f, 'r'), '~', 1);
    v_cursor := pg_catalog.array_to_string(v_parts, '.');
  end if;
  -- The named labels a sync left behind (their rows held by another call) and one step of the labels' lap (a few index
  -- reads when none is due), before the lane: the labels they flipped are kept under this transaction, whose own `L`
  -- rows this viewer skips at its next sync, so this lane carries them. It runs before the core too, so never under a
  -- wide slot.
  perform pg_catalog.set_config('naturecare.catalogue_label_unkept', '', true);
  if p_page is null and not v_ro then v_lap := naturecare_private.catalogue_label_advance(); end if;
  -- A delta's lane is computed before the core (review finding wide-geo-memo-8): the core takes a wide slot for a wide
  -- page, held to the commit, and the lane may compute the stale labels it can lock; run after the core, it held one of
  -- the server's few wide slots all that time. The core reads the same window: its first page's snapshot is the one
  -- taken here (naturecare.catalogue_first). The lane of a cursor the core then answers with a complete set is dropped,
  -- and every label is sent after it, as before.
  if p_page is null and pg_catalog.array_length(v_parts, 1) = 5 and v_parts[1] = 'c1' then
    begin
      v_old := v_parts[5]::pg_snapshot;
    exception when others then v_old := null;
    end;
  end if;
  if v_old is not null then
    v_first := pg_catalog.pg_current_snapshot();
    perform pg_catalog.set_config('naturecare.catalogue_first', v_first::text, true);
    with rows as (
      select c.kind, c.key from naturecare_private.catalogue_changes c
      where c.xid >= pg_catalog.pg_snapshot_xmin(v_old) and not pg_catalog.pg_visible_in_snapshot(c.xid, v_old)
        and pg_catalog.pg_visible_in_snapshot(c.xid, v_first) and (c.kind in ('a', 'A', 'L') or (c.kind = 'p' and not c.patch))
        -- The flips this device's previous call logged itself: it got those labels then.
        and not (c.kind = 'L' and c.xid is not distinct from v_own)
      union all
      select k.kind, nullif(k.key, zero) from naturecare_private.catalogue_compact k
      -- The prune mark is read in this statement, with the log and the compact table under one snapshot: read before
      -- the core ran, a prune committing meanwhile would hide folded rows from both (review finding).
      where pg_catalog.pg_snapshot_xmin(v_old) < (select s.pruned_through from naturecare_private.catalogue_log_state s)
        and k.max_xid >= pg_catalog.pg_snapshot_xmin(v_old)
        and (k.kind in ('a', 'A', 'L') or (k.kind = 'p' and not k.patch))
    )
    select coalesce(pg_catalog.bool_or(r.kind = 'A'), false),
      array(select distinct r2.key from rows r2 where r2.key is not null and r2.kind in ('a', 'p')),
      array(select distinct r2.key from rows r2 where r2.key is not null and r2.kind = 'p'),
      array(select distinct r2.key from rows r2 where r2.key is not null and r2.kind = 'L')
    into v_geo, v_keys, v_pkeys, v_flips from rows r;
    v_flips := array(select x from pg_catalog.unnest(v_flips) x union select x from pg_catalog.unnest(v_lap) x);
    -- A marked cursor (a read-only sync before) takes every label at its next writable sync.
    v_all := v_mark and not v_ro;
    if v_all then
      v_lane := naturecare_private.catalogue_label_lane(null);
    elsif pg_catalog.cardinality(v_keys) > 0 or pg_catalog.cardinality(v_flips) > 0 or v_geo then
      -- A content key may be a family: its members. A box opens into its sachets and a sachet draws on its box.
      v_ids := array(select x from pg_catalog.unnest(v_keys) x union select q.id from public.products q where q.family_id = any(v_keys));
      v_ids := array(select x from pg_catalog.unnest(v_ids) x
        union select q.id from public.products q where q.pack_of = any(v_ids)
        union select q.pack_of from public.products q where q.id = any(v_ids) and q.pack_of is not null);
      v_send := array(select x from pg_catalog.unnest(v_pkeys) x union select q.id from public.products q where q.family_id = any(v_pkeys));
      v_send := array(select x from pg_catalog.unnest(v_send) x
        union select q.id from public.products q where q.pack_of = any(v_send)
        union select q.pack_of from public.products q where q.id = any(v_send) and q.pack_of is not null
        union select x from pg_catalog.unnest(v_flips) x);
      -- Each label is kept per product, so a subset costs its own labels only: every label is sent only when the
      -- touched products are more than half the visible ones. (The flips are not counted: after a geography change
      -- they may be most labels, and only those that flipped travel.)
      v_all := pg_catalog.cardinality(v_ids) > 100 and pg_catalog.cardinality(v_ids) * 2 > (select pg_catalog.count(*)
          from public.products p where p.active and p.app_published and p.archived_at is null);
      v_ids := array(select x from pg_catalog.unnest(v_ids) x union select x from pg_catalog.unnest(v_flips) x);
      if v_all then
        v_lane := naturecare_private.catalogue_label_lane(null);
      else
        v_lane := naturecare_private.catalogue_label_lane(v_ids, v_send);
        if v_geo then
          -- A geography change: the stale labels of every visible product this call can compute (not past
          -- naturecare.catalogue_label_slice_over: then the lap does), kept, and only those that flipped sent, with the
          -- governorates' list. The others' flips reach the device through their `L` rows.
          v_x := naturecare_private.catalogue_label_body(null, v_send, true);
          v_lane := v_lane || pg_catalog.jsonb_build_object('dict', (v_lane -> 'dict') || (v_x -> 'dict'),
            'set', (v_lane -> 'set') || (v_x -> 'set'), 'multi_provinces', v_x -> 'multi_provinces');
        -- Nothing flipped: no lane.
        elsif v_lane -> 'set' = '{}'::jsonb and pg_catalog.jsonb_array_length(v_lane -> 'del') = 0 then
          v_lane := null;
        end if;
      end if;
    end if;
  end if;
  v_out := naturecare_private.catalogue_sync_core_before_labels(p_kind, v_cursor, p_page, p_viewer);
  perform pg_catalog.set_config('naturecare.catalogue_first', '', true);
  -- Later pages, the order and the repair of a few cards carry no lane. A first page whose wide part is not ready yet
  -- (`wait`) carries its delta's lane, with no mark: it has no cursor, and the call that ends the wait sends it again.
  if p_page is not null then return v_out; end if;
  if v_out ->> 'mode' = 'full' then
    -- The dropped delta lane's unkept labels are not this answer's.
    perform pg_catalog.set_config('naturecare.catalogue_label_unkept', '', true);
    v_lane := naturecare_private.catalogue_label_lane(null);
  elsif v_old is null then
    v_lane := null;
  end if;
  if v_lane is not null then v_out := v_out || pg_catalog.jsonb_build_object('labels', v_lane); end if;
  -- The marks, on the cursor (one page) or the next page's token (its top-level hash field): this transaction when it
  -- logged flips the lane already carried, and the mark of a label sent without being kept (a read-only call, or a new
  -- product whose first label another call was keeping): the next writable sync takes every label.
  v_mark := (v_ro and (v_lane is not null or v_mark))
    or (v_lane is not null and pg_catalog.current_setting('naturecare.catalogue_label_unkept', true) = 'on');
  v_own := case when v_lane is not null and not v_ro then pg_catalog.pg_current_xact_id_if_assigned() end;
  if v_own is not null and not exists (select 1 from naturecare_private.catalogue_changes c where c.kind = 'L' and c.xid = v_own) then
    v_own := null;
  end if;
  v_key := case when v_out ? 'page' then 'page' else 'cursor' end;
  v_parts := pg_catalog.string_to_array(v_out ->> v_key, '.');
  if v_parts is not null and (v_mark or v_own is not null) then
    if v_key = 'page' then
      v_parts[6] := case when v_parts[6] = '-' and v_own is null then '' else v_parts[6] end
        || coalesce('~' || v_own::text, '') || case when v_mark then 'r' else '' end;
    else
      v_parts[3] := v_parts[3] || coalesce('~' || v_own::text, '') || case when v_mark then 'r' else '' end;
    end if;
    v_out := v_out || pg_catalog.jsonb_build_object(v_key, pg_catalog.array_to_string(v_parts, '.'));
  end if;
  return v_out;
end $$;

revoke all on function naturecare_private.catalogue_label_batch(uuid[]), naturecare_private.catalogue_labels(uuid[]), naturecare_private.catalogue_label_key(jsonb),
  naturecare_private.catalogue_label_multi(),
  naturecare_private.catalogue_label_map(uuid[]), naturecare_private.catalogue_label_body(uuid[], uuid[], boolean),
  naturecare_private.catalogue_label_lane(uuid[], uuid[]), naturecare_private.catalogue_refresh_labels(integer),
  naturecare_private.catalogue_label_stale(uuid[]), naturecare_private.catalogue_label_keep(uuid[]),
  naturecare_private.catalogue_label_advance(integer),
  naturecare_private.catalogue_sync_core("char", text, text, uuid), naturecare_private.catalogue_sync_core_before_labels("char", text, text, uuid)
  from public, anon, authenticated;
