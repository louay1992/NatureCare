-- Change-only catalogue sync, stage 6 (catalogue-delta spec §5.6, §7): the availability labels lane.
--
-- naturecare_private.catalogue_labels(p_ids) is the set-based equivalent of
-- marketer_availability_catalogue()'s `products` for the visible products in p_ids (null: all of them): the same base
-- filter, the same exceptions (manual labels, reservations, open supply claims, open order lines, boxes and sachets)
-- computed product by product, and the same «one real label per set of warehouses with stock» rule of
-- uncommitted_catalogue_stock() for every other product, with the exceptions and the sets computed for the id set only.
-- A label reads no clock (test T11), so it stays valid until one of its inputs changes; the change log (20261220122000)
-- records those inputs as `a` (one product) and `A` (geography: every product).
--
-- The sync answers carry the lane on the first page of a sync:
--   "labels": {checked_at, all, dict: {key: label}, set: {product: key}, del: [product], multi_provinces}
-- - a complete set, an `A` change or more changed products than half the visible ones: `all: true` with every label,
--   computed once per change of their inputs and kept per product in naturecare_private.catalogue_label_cache (every
--   viewer gets the same);
-- - otherwise the products of the `a` keys and of the content (`p`, not patch) keys, with the boxes and sachets they
--   open (pack_of both ways): `set` for the visible ones, `del` for the others;
-- - nothing changed for the labels: no lane.
-- checked_at is now(), exactly as marketer_availability_catalogue(). The labels are not team-dependent; both sync RPCs'
-- gates already satisfy marketer_availability_catalogue()'s gate (a member or a storefront supervisor).
--
-- catalogue_sync_core (20261220123000) is renamed catalogue_sync_core_before_labels and wrapped, as the project does for
-- its other layers. No policy, grant or existing RPC changes; every new function is private.
--
-- Deviation from §7 (measured, see the notes): a label run costs about 20 ms on native Postgres 16 with ten
-- warehouses, so all 5,200 labels take ~4.3 s and 400 changed products could reach the 8 s statement timeout. Every
-- label is therefore kept per product and computed again only when one of its inputs changed, instead of computed per
-- viewer; a subset lane is sent up to half the visible products (the load model, S8: switching to every label at 100
-- ids sent every label to most sessions of a busy hour).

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
  ), labels as materialized (
    select r.warehouses, naturecare_private.availability_label(r.id) value from representatives r
  )
  select c.id, l.value from coverage c join labels l using (warehouses)
  union all
  select e.product_id, naturecare_private.availability_label(e.product_id) from exceptions e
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

-- The labels of the visible products in p_ids (null: every visible product): the cached ones that are still valid,
-- and the others computed now and kept. Many to compute (a first download after a geography change): one session
-- computes them under an advisory lock and the others then read them. A read-only transaction computes without writing.
-- A later computation never replaces a newer one (snapshots compared by xmax).
--
-- In the background (owner's decision of 2026-12-20: a daytime geography change must not make one sync compute every
-- label): when more than naturecare.catalogue_label_slice_over labels (default 1,000) are stale and each has a kept
-- label, a writable call computes only a random slice of naturecare.catalogue_label_slice of them (default 400; plus
-- every product with no kept label, which it must show) and answers the others' kept labels. Each label computed
-- again that differs from the kept one is logged as an `L` flip, so every viewer who was given a kept label gets the
-- new one at her next sync; the busy syncs of the day, or catalogue_refresh_labels run by a job, finish the rest in
-- slices, and no call waits on another.
create function naturecare_private.catalogue_label_map(p_ids uuid[]) returns table (product_id uuid, label jsonb, computed boolean)
language plpgsql volatile security definer set search_path = '' as $$
#variable_conflict use_column
declare
  v_write boolean := pg_catalog.current_setting('transaction_read_only') = 'off';
  v_vis uuid[]; v_stale uuid[]; v_got boolean; v_new uuid[];
  v_over integer := coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_label_slice_over', true), '')::integer, 1000);
  v_slice integer := coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_label_slice', true), '')::integer, 400);
begin
  v_vis := array(
    select p.id from public.products p join public.product_categories c on c.id = p.category_id and c.active
    where p_ids is null and p.active and p.app_published and p.archived_at is null
    union all
    select p.id from public.products p join public.product_categories c on c.id = p.category_id and c.active
    where p.id = any(p_ids) and p.active and p.app_published and p.archived_at is null);
  for attempt in 1..2 loop
    v_stale := array(
      with c as materialized (
        select k.product_id, k.snap, pg_catalog.pg_snapshot_xmin(k.snap) x, q.family_id, q.pack_of,
          (select s.id from public.products s where s.pack_of = k.product_id) sachet
        from naturecare_private.catalogue_label_cache k join public.products q on q.id = k.product_id
        where k.product_id = any(v_vis)
      ), geography as materialized (
        select x.xid from naturecare_private.catalogue_changes x
        where x.key is null and x.kind = 'A' and x.xid >= (select min(c.x) from c)
          and pg_catalog.pg_visible_in_snapshot(x.xid, pg_catalog.pg_current_snapshot())
      )
      select v.id from pg_catalog.unnest(v_vis) v(id) where not exists (select 1 from c where c.product_id = v.id)
      union
      select c.product_id from c
      where c.snap is null or c.x < (select s.pruned_through from naturecare_private.catalogue_log_state s)
        or exists (select 1 from geography g where not pg_catalog.pg_visible_in_snapshot(g.xid, c.snap))
        or exists (select 1 from naturecare_private.catalogue_changes x
          where x.key in (c.product_id, c.family_id, c.pack_of, c.sachet) and x.xid >= c.x
            and not pg_catalog.pg_visible_in_snapshot(x.xid, c.snap)
            and pg_catalog.pg_visible_in_snapshot(x.xid, pg_catalog.pg_current_snapshot()) and (x.kind = 'a' or (x.kind = 'p' and not x.patch))));
    if v_write and pg_catalog.cardinality(v_stale) > v_over then
      v_new := array(select x from pg_catalog.unnest(v_stale) x
        where not exists (select 1 from naturecare_private.catalogue_label_cache k where k.product_id = x));
      -- Many products with no kept label (a first catalogue ever, a bulk import) are still computed once, under the
      -- lock below, as before.
      if pg_catalog.cardinality(v_new) <= 100 then
        v_stale := v_new || array(select x from pg_catalog.unnest(v_stale) x where not x = any(v_new)
          order by pg_catalog.random() limit greatest(v_slice, 0));
        exit;
      end if;
    end if;
    exit when not v_write or attempt = 2 or pg_catalog.cardinality(v_stale) <= 100;
    -- A bounded wait (review finding): the session computing every label (seconds on a heavy geography) holds the
    -- lock; the others poll it for at most 5 s and then give up with a retryable error (55P03, nothing written, the
    -- cursor unchanged), so a wait never runs into the 8 s statement timeout. The app retries the same cursor.
    v_got := pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtext('naturecare.catalogue_label_cache'));
    for i in 1..100 loop
      exit when v_got;
      perform pg_catalog.pg_sleep(0.05);
      v_got := pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtext('naturecare.catalogue_label_cache'));
    end loop;
    if not v_got then
      raise exception 'تُحدَّث حالات التوفر الآن، أعيدي المحاولة بعد لحظات' using errcode = '55P03';
    end if;
  end loop;
  if v_write and pg_catalog.cardinality(v_stale) > 0 then
    return query
      with old as materialized (
        select k.product_id, k.label from naturecare_private.catalogue_label_cache k where k.product_id = any(v_stale)
      ), fresh as materialized (
        select l.product_id, l.label from naturecare_private.catalogue_labels(v_stale) l
      ), flipped as (
        -- A label that differs from the kept one is logged as an `L` row (gap plan step 4), so that every other viewer
        -- whose window holds it gets it; the lane sends no other touched label. A product with no kept label was never
        -- shown by a writable call (a row stays once computed): a first computation logs nothing, and a label a
        -- read-only call showed is covered by the read-only mark of the cursor.
        insert into naturecare_private.catalogue_changes(kind, key)
        select 'L', f.product_id from fresh f join old o on o.product_id = f.product_id
        where naturecare_private.catalogue_label_key(o.label) <> naturecare_private.catalogue_label_key(f.label)
      ), kept as (
        -- A few labels (no global lock held) are kept only where no other call is writing them: the shared global lock
        -- (none computing every label) and a per-product try-lock, held to the commit. A busy label is returned but not
        -- kept, never waited for (review finding M2: a member waited on the label rows another call had written until
        -- that call committed).
        insert into naturecare_private.catalogue_label_cache as k (product_id, label, snap)
        select f.product_id, f.label, pg_catalog.pg_current_snapshot() from fresh f
        where coalesce(v_got, false)
          or (pg_catalog.pg_try_advisory_xact_lock_shared(pg_catalog.hashtext('naturecare.catalogue_label_cache'))
            and pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-label|' || f.product_id::text, 0)))
        on conflict (product_id) do update set label = excluded.label, snap = excluded.snap
        where k.snap is null or pg_catalog.pg_snapshot_xmax(k.snap) <= pg_catalog.pg_snapshot_xmax(excluded.snap)
      )
      select f.product_id, f.label, true from fresh f
      union all
      select k.product_id, k.label, false from naturecare_private.catalogue_label_cache k
      where k.product_id = any(v_vis) and not k.product_id = any(v_stale);
  else
    return query
      select l.product_id, l.label, true from naturecare_private.catalogue_labels(v_stale) l where pg_catalog.cardinality(v_stale) > 0
      union all
      select k.product_id, k.label, false from naturecare_private.catalogue_label_cache k
      where k.product_id = any(v_vis) and not k.product_id = any(v_stale);
  end if;
end $$;

-- The background slice for a job (owner's decision of 2026-12-20): up to p_max stale labels computed and kept, their
-- flips logged, as a busy sync would do them; returns how many were computed. It never waits on a sync. Nothing
-- schedules it (20261220124500 only with the owner's opt-in); a geography change is finished by the day's syncs alone.
create function naturecare_private.catalogue_refresh_labels(p_max integer default 2000) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare n integer;
begin
  perform pg_catalog.set_config('naturecare.catalogue_label_slice', greatest(p_max, 0)::text, true),
    pg_catalog.set_config('naturecare.catalogue_label_slice_over', '0', true);
  select count(*) filter (where m.computed) into n from naturecare_private.catalogue_label_map(null) m;
  perform pg_catalog.set_config('naturecare.catalogue_label_slice', '', true),
    pg_catalog.set_config('naturecare.catalogue_label_slice_over', '', true);
  return n;
end $$;

-- The labels of a set of products (null: every visible product, `all: true`), without checked_at. With p_send (gap
-- plan step 4) `set` names only the products of p_send and those whose label this call computed; null: every one.
create function naturecare_private.catalogue_label_body(p_ids uuid[], p_send uuid[] default null) returns jsonb
language sql volatile security definer set search_path = '' as $$
  with l as materialized (
    select x.product_id, x.label, naturecare_private.catalogue_label_key(x.label) k from naturecare_private.catalogue_label_map(p_ids) x
    where p_send is null or x.computed or x.product_id = any(p_send)
  )
  select pg_catalog.jsonb_build_object('all', p_ids is null,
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
    -- The same list as marketer_availability_catalogue(), with each province checked once rather than once per area
    -- (materialized, so that the check is not pushed below the distinct). Only with every label (gap plan step 4): the
    -- list changes only with the geography, whose `A` row makes the lane carry every label; a subset lane leaves it out
    -- and the device keeps the list it holds.
    || case when p_ids is not null then '{}'::jsonb else pg_catalog.jsonb_build_object('multi_provinces', coalesce((with s as materialized (
        select distinct a.province_id from naturecare_private.served_areas() a)
      select pg_catalog.jsonb_agg(distinct s.province_id) from s
      where naturecare_private.province_multi_warehouse(s.province_id)), '[]'::jsonb)) end
$$;

-- The labels lane for a set of products (null: every visible product, `all: true`).
create function naturecare_private.catalogue_label_lane(p_ids uuid[], p_send uuid[] default null) returns jsonb
language sql volatile security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('checked_at', pg_catalog.now()) || naturecare_private.catalogue_label_body(p_ids, p_send)
$$;

alter function naturecare_private.catalogue_sync_core("char", text, text, uuid) rename to catalogue_sync_core_before_labels;

-- The sync with the labels lane on its first page (§7). Flips only (gap plan step 4): a product touched by an `a` row
-- (an order, a stock move) is sent only when its label flipped, that is when it has an `L` row in the window, or when
-- this call computed it again; a product touched by a content `p` row (it may have been shown or hidden) and the
-- products of a geography change (`A`, every label) are always sent.
--
-- Why that is exact: a label changes only when one of its inputs changes, which logs an `a`, `A` or content `p` row;
-- whoever computes it after that change (a writable sync) compares it with the kept label and logs `L` when it differs.
-- That `L` row's xid is later than the snapshot of its computer, which saw the input's row, so it is never visible in a
-- cursor that did not see the input: every viewer gets the flip in exactly one window, or again harmlessly (two
-- computers may both log it). A read-only call computes without keeping or logging, so a device may then hold a label
-- the kept one does not show; its cursor is marked (an `r` after the top-level hash) and its next writable sync takes
-- every label, which also keeps them. VOLATILE RPCs are POST-only through PostgREST, so this is a direct-SQL path.
create function naturecare_private.catalogue_sync_core(p_kind "char", p_cursor text, p_page text, p_viewer uuid) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  zero constant uuid := '00000000-0000-0000-0000-000000000000';
  v_out jsonb; v_cursor text := p_cursor; v_own xid8; v_f text;
  v_old pg_snapshot; v_first pg_snapshot; v_all boolean; v_keys uuid[]; v_ids uuid[]; v_pkeys uuid[]; v_flips uuid[]; v_send uuid[];
  v_ro boolean := pg_catalog.current_setting('transaction_read_only') = 'on';
  v_mark boolean := false; v_lane jsonb; v_parts text[]; v_key text;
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
  -- A delta's lane is computed before the core (review finding wide-geo-memo-8): the core takes a wide slot for a wide
  -- page, held to the commit, and the lane may wait up to 5 s for the label cache's lock or compute a slice of labels;
  -- run after the core, it held one of the server's few wide slots all that time. The core reads the same window: its
  -- first page's snapshot is the one taken here (naturecare.catalogue_first). The lane of a cursor the core then answers
  -- with a complete set is dropped, and every label is sent after it, as before.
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
    into v_all, v_keys, v_pkeys, v_flips from rows r;
    -- A marked cursor (a read-only sync before) takes every label at its next writable sync.
    v_all := v_all or (v_mark and not v_ro);
    if v_all then
      v_lane := naturecare_private.catalogue_label_lane(null);
    elsif pg_catalog.cardinality(v_keys) > 0 or pg_catalog.cardinality(v_flips) > 0 then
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
      -- touched products are more than half the visible ones. (The flips are not counted: the computer of a geography
      -- change meets its own `L` rows in its next window, and gets those labels once more.)
      v_all := pg_catalog.cardinality(v_ids) > 100 and pg_catalog.cardinality(v_ids) * 2 > (select pg_catalog.count(*)
          from public.products p where p.active and p.app_published and p.archived_at is null);
      v_ids := array(select x from pg_catalog.unnest(v_ids) x union select x from pg_catalog.unnest(v_flips) x);
      if v_all then
        v_lane := naturecare_private.catalogue_label_lane(null);
      else
        v_lane := naturecare_private.catalogue_label_lane(v_ids, v_send);
        -- Nothing flipped: no lane.
        if v_lane -> 'set' = '{}'::jsonb and pg_catalog.jsonb_array_length(v_lane -> 'del') = 0 then v_lane := null; end if;
      end if;
    end if;
  end if;
  v_out := naturecare_private.catalogue_sync_core_before_labels(p_kind, v_cursor, p_page, p_viewer);
  perform pg_catalog.set_config('naturecare.catalogue_first', '', true);
  -- Later pages, the order and the repair of a few cards carry no lane. A first page whose wide part is not ready yet
  -- (`wait`) carries its delta's lane, with no mark: it has no cursor, and the call that ends the wait sends it again.
  if p_page is not null then return v_out; end if;
  if v_out ->> 'mode' = 'full' then
    v_lane := naturecare_private.catalogue_label_lane(null);
  elsif v_old is null then
    v_lane := null;
  end if;
  if v_lane is not null then v_out := v_out || pg_catalog.jsonb_build_object('labels', v_lane); end if;
  -- The marks, on the cursor (one page) or the next page's token (its top-level hash field): this transaction when it
  -- logged flips the lane already carried, and the read-only mark.
  v_mark := v_ro and (v_lane is not null or v_mark);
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

revoke all on function naturecare_private.catalogue_labels(uuid[]), naturecare_private.catalogue_label_key(jsonb),
  naturecare_private.catalogue_label_map(uuid[]), naturecare_private.catalogue_label_body(uuid[], uuid[]),
  naturecare_private.catalogue_label_lane(uuid[], uuid[]), naturecare_private.catalogue_refresh_labels(integer),
  naturecare_private.catalogue_sync_core("char", text, text, uuid), naturecare_private.catalogue_sync_core_before_labels("char", text, text, uuid)
  from public, anon, authenticated;
