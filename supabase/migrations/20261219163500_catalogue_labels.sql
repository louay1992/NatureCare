-- Change-only catalogue sync, stage 6 (catalogue-delta spec §5.6, §7): the availability labels lane.
--
-- naturecare_private.catalogue_labels(p_ids) is the set-based equivalent of
-- marketer_availability_catalogue()'s `products` for the visible products in p_ids (null: all of them): the same base
-- filter, the same exceptions (manual labels, reservations, open supply claims, open order lines, boxes and sachets)
-- computed product by product, and the same «one real label per set of warehouses with stock» rule of
-- uncommitted_catalogue_stock() for every other product, with the exceptions and the sets computed for the id set only.
-- A label reads no clock (test T11), so it stays valid until one of its inputs changes; the change log (20261219162000)
-- records those inputs as `a` (one product) and `A` (geography: every product).
--
-- The sync answers carry the lane on the first page of a sync:
--   "labels": {checked_at, all, dict: {key: label}, set: {product: key}, del: [product], multi_provinces}
-- - a complete set, an `A` change or more than 100 changed products: `all: true` with every visible product's label,
--   computed once per change and kept in naturecare_private.catalogue_label_memo (every viewer gets the same);
-- - otherwise the products of the `a` keys and of the content (`p`, not patch) keys, with the boxes and sachets they
--   open (pack_of both ways): `set` for the visible ones, `del` for the others;
-- - nothing changed for the labels: no lane.
-- checked_at is now(), exactly as marketer_availability_catalogue(). The labels are not team-dependent; both sync RPCs'
-- gates already satisfy marketer_availability_catalogue()'s gate (a member or a storefront supervisor).
--
-- catalogue_sync_core (20261219163000) is renamed catalogue_sync_core_before_labels and wrapped, as the project does for
-- its other layers. No policy, grant or existing RPC changes; every new function is private.
--
-- Deviation from §7 (measured, see the notes): a label run costs about 20 ms on native Postgres 16 with ten
-- warehouses, so all 5,200 labels take ~4.3 s and 400 changed products could reach the 8 s statement timeout. The
-- switch to every label is at 100 ids, and every label is memoised per change instead of computed per viewer.

create function naturecare_private.catalogue_labels(p_ids uuid[]) returns table (product_id uuid, label jsonb)
language sql stable security definer set search_path = '' as $$
  with vis as materialized (
    select p.id from public.products p join public.product_categories c on c.id = p.category_id and c.active
    where p.active and p.app_published and p.archived_at is null and (p_ids is null or p.id = any(p_ids))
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

-- The labels of a set of products (null: every visible product, `all: true`), without checked_at.
create function naturecare_private.catalogue_label_body(p_ids uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  with l as materialized (
    select x.product_id, x.label, naturecare_private.catalogue_label_key(x.label) k from naturecare_private.catalogue_labels(p_ids) x
  )
  select pg_catalog.jsonb_build_object('all', p_ids is null,
      'dict', coalesce((select pg_catalog.jsonb_object_agg(d.k, d.label) from (select distinct on (l.k) l.k, l.label from l) d), '{}'::jsonb),
      'set', coalesce((select pg_catalog.jsonb_object_agg(l.product_id, l.k) from l), '{}'::jsonb))
    || case when p_ids is null then '{}'::jsonb else pg_catalog.jsonb_build_object('del', pg_catalog.to_jsonb(array(
      select x from pg_catalog.unnest(p_ids) x except select l.product_id from l))) end
    || pg_catalog.jsonb_build_object('multi_provinces', coalesce((select pg_catalog.jsonb_agg(distinct s.province_id)
      from naturecare_private.served_areas() s where naturecare_private.province_multi_warehouse(s.province_id)), '[]'::jsonb))
$$;

-- Every label is the same for every viewer and, on a heavy geography, costs seconds (availability_label runs about
-- 20 ms on native Postgres). It is computed once per change and kept here with the snapshot it was computed under, so
-- that the sessions syncing after a geography change, or downloading their first catalogue, read it instead.
create table naturecare_private.catalogue_label_memo (
  id boolean primary key default true check (id),
  snap pg_snapshot not null,
  body jsonb not null
);
alter table naturecare_private.catalogue_label_memo enable row level security;
revoke all on naturecare_private.catalogue_label_memo from public, anon, authenticated;

-- Whether no label input changed between a memo's snapshot and now: no `a`, `A` or content `p` change is visible now
-- and was not visible to the memo, and the log still holds the memo's window.
create function naturecare_private.catalogue_label_fresh(p_memo pg_snapshot, p_now pg_snapshot) returns boolean
language sql stable security definer set search_path = '' as $$
  select pg_catalog.pg_snapshot_xmin(p_memo) >= (select s.pruned_through from naturecare_private.catalogue_log_state s)
    and not exists (select 1 from naturecare_private.catalogue_changes c
      where c.xid >= pg_catalog.pg_snapshot_xmin(p_memo) and not pg_catalog.pg_visible_in_snapshot(c.xid, p_memo)
        and pg_catalog.pg_visible_in_snapshot(c.xid, p_now) and (c.kind in ('a', 'A') or (c.kind = 'p' and not c.patch)))
$$;

-- Every label, from the memo when it is fresh. The first requester after a change computes it under an advisory lock
-- (the others wait, then read it); a read-only transaction computes it without writing.
create function naturecare_private.catalogue_label_all() returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_ro boolean := pg_catalog.current_setting('transaction_read_only') = 'on';
  v_snap pg_snapshot; v_body jsonb; v_now pg_snapshot;
begin
  for attempt in 1..2 loop
    select m.snap, m.body into v_snap, v_body from naturecare_private.catalogue_label_memo m;
    if v_snap is not null and naturecare_private.catalogue_label_fresh(v_snap, pg_catalog.pg_current_snapshot()) then
      return v_body;
    end if;
    exit when v_ro or attempt = 2;
    perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('naturecare.catalogue_label_memo'));
  end loop;
  v_now := pg_catalog.pg_current_snapshot();
  v_body := naturecare_private.catalogue_label_body(null);
  if not v_ro then
    insert into naturecare_private.catalogue_label_memo(id, snap, body) values (true, v_now, v_body)
    on conflict (id) do update set snap = excluded.snap, body = excluded.body;
  end if;
  return v_body;
end $$;

-- The labels lane for a set of products (null: every visible product, `all: true`).
create function naturecare_private.catalogue_label_lane(p_ids uuid[]) returns jsonb
language sql volatile security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('checked_at', pg_catalog.now())
    || case when p_ids is null then naturecare_private.catalogue_label_all() else naturecare_private.catalogue_label_body(p_ids) end
$$;

alter function naturecare_private.catalogue_sync_core("char", text, text) rename to catalogue_sync_core_before_labels;

-- The sync with the labels lane on its first page (§7).
create function naturecare_private.catalogue_sync_core(p_kind "char", p_cursor text, p_page text) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  zero constant uuid := '00000000-0000-0000-0000-000000000000';
  v_out jsonb := naturecare_private.catalogue_sync_core_before_labels(p_kind, p_cursor, p_page);
  v_old pg_snapshot; v_first pg_snapshot; v_all boolean; v_keys uuid[]; v_ids uuid[];
  v_pruned xid8 := (select s.pruned_through from naturecare_private.catalogue_log_state s);
begin
  -- Later pages, the order and the repair of a few cards carry no lane.
  if p_page is not null then return v_out; end if;
  if v_out ->> 'mode' = 'full' then
    return v_out || pg_catalog.jsonb_build_object('labels', naturecare_private.catalogue_label_lane(null));
  end if;
  -- A delta: the cursor was valid. The window is the one the core used: (the cursor's snapshot, the first page's].
  v_old := (pg_catalog.string_to_array(p_cursor, '.'))[5]::pg_snapshot;
  v_first := (pg_catalog.string_to_array(coalesce(v_out ->> 'page', v_out ->> 'cursor'), '.'))[5]::pg_snapshot;
  with rows as (
    select c.kind, c.key from naturecare_private.catalogue_changes c
    where c.xid >= pg_catalog.pg_snapshot_xmin(v_old) and not pg_catalog.pg_visible_in_snapshot(c.xid, v_old)
      and pg_catalog.pg_visible_in_snapshot(c.xid, v_first) and (c.kind in ('a', 'A') or (c.kind = 'p' and not c.patch))
    union all
    select k.kind, nullif(k.key, zero) from naturecare_private.catalogue_compact k
    where pg_catalog.pg_snapshot_xmin(v_old) < v_pruned and k.max_xid >= pg_catalog.pg_snapshot_xmin(v_old)
      and (k.kind in ('a', 'A') or (k.kind = 'p' and not k.patch))
  )
  select coalesce(pg_catalog.bool_or(r.kind = 'A'), false), array(select distinct r2.key from rows r2 where r2.key is not null and r2.kind <> 'A')
  into v_all, v_keys from rows r;
  if not v_all and pg_catalog.cardinality(v_keys) = 0 then return v_out; end if;
  if not v_all then
    -- A content key may be a family: its members. A box opens into its sachets and a sachet draws on its box.
    v_ids := array(select x from pg_catalog.unnest(v_keys) x union select q.id from public.products q where q.family_id = any(v_keys));
    v_ids := array(select x from pg_catalog.unnest(v_ids) x
      union select q.id from public.products q where q.pack_of = any(v_ids)
      union select q.pack_of from public.products q where q.id = any(v_ids) and q.pack_of is not null);
    v_all := pg_catalog.cardinality(v_ids) > 100;
  end if;
  return v_out || pg_catalog.jsonb_build_object('labels',
    naturecare_private.catalogue_label_lane(case when v_all then null else v_ids end));
end $$;

revoke all on function naturecare_private.catalogue_labels(uuid[]), naturecare_private.catalogue_label_key(jsonb),
  naturecare_private.catalogue_label_body(uuid[]), naturecare_private.catalogue_label_fresh(pg_snapshot, pg_snapshot),
  naturecare_private.catalogue_label_all(), naturecare_private.catalogue_label_lane(uuid[]),
  naturecare_private.catalogue_sync_core("char", text, text), naturecare_private.catalogue_sync_core_before_labels("char", text, text)
  from public, anon, authenticated;
