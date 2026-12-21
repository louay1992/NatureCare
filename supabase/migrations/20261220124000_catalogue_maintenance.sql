-- Change-only catalogue sync, stage 7 (catalogue-delta spec §5.7, §9 and the owner's correction §20.5): maintenance.
--
-- 1. naturecare_private.catalogue_prune(p_keep) (§9.1): log rows older than p_keep (7 days) are folded into
--    naturecare_private.catalogue_compact, one row per (audience, kind, key) with the newest xid, and deleted. A cursor
--    older than the log then reads the compacted keys whose max_xid >= its xmin (§9.2; catalogue_changed and the labels
--    lane of 20261220123000 and 20261220123500 already do), so an absence of any length still gets a delta (owner
--    decision a). Keys of products that no longer exist stay as tombstones, so `removed` stays right. It also trims the
--    memoised wide patches and labels of the pruned window, old drift rows and the two catalogue jobs' run history.
-- 2. naturecare_private.catalogue_reconcile(p_aud) (§9.4), a procedure that commits after each audience: every card of
--    every audience (each team's marketers, each team's supervisor storefront) is recomputed through the sync's own
--    page function and fingerprinted (md5 of the card without the lane fields `remaining`). A card that changed since
--    the audience's last run without any logged or clock change that the sync would have answered (the same
--    catalogue_changed) is drift: a `p` row is logged for its family (the apps fetch it at their next sync) and a row
--    goes to catalogue_drift. The labels are reconciled the same way against catalogue_labels(null) (drift logs `a`).
--    The viewer of an audience is named for that transaction only in naturecare_private.store_views, the project's
--    existing server-side binding (20261216080000), so every card is computed by the mirrored RPC's own gate.
-- 3. naturecare_private.catalogue_nightly(): the night's ranks (refresh_catalogue_ranks), commit, then the reconciler.
--
-- Nothing is scheduled here (20261220124500 does that, only with the owner's opt-in). Every object is private: no grant
-- to public, anon or authenticated, RLS on every table. No existing function changes.

create table naturecare_private.catalogue_fingerprints (
  kind "char" not null,
  aud uuid not null,
  gkey text not null,
  fam uuid not null,
  fp text not null,
  primary key (kind, aud, gkey)
);
create table naturecare_private.catalogue_label_fingerprints (
  product_id uuid primary key,
  fp text not null
);
create table naturecare_private.catalogue_drift (
  id bigint generated always as identity primary key,
  at timestamptz not null default pg_catalog.now(),
  aud uuid,
  gkey text,
  lane text not null,
  detail jsonb
);
-- When each audience (and the labels, kind 'L') was last reconciled: the window of the next run.
create table naturecare_private.catalogue_reconcile_state (
  kind "char" not null,
  aud uuid not null,
  snap pg_snapshot not null,
  at timestamptz not null,
  primary key (kind, aud)
);
alter table naturecare_private.catalogue_fingerprints enable row level security;
alter table naturecare_private.catalogue_label_fingerprints enable row level security;
alter table naturecare_private.catalogue_drift enable row level security;
alter table naturecare_private.catalogue_reconcile_state enable row level security;
revoke all on naturecare_private.catalogue_fingerprints, naturecare_private.catalogue_label_fingerprints,
  naturecare_private.catalogue_drift, naturecare_private.catalogue_reconcile_state from public, anon, authenticated;

-- §9.1. The cutoff is the oldest xid still inside the window, and never above the oldest running transaction, so no
-- row of a transaction still open can fall below it.
create function naturecare_private.catalogue_prune(p_keep interval default interval '7 days') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  zero constant uuid := '00000000-0000-0000-0000-000000000000';
  v_cut xid8 := pg_catalog.pg_snapshot_xmin(pg_catalog.pg_current_snapshot());
  v_deleted bigint; v_folded bigint; v_jobs bigint := 0;
begin
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-prune', 0));
  select least(v_cut, coalesce(min(c.xid), v_cut)) into v_cut
  from naturecare_private.catalogue_changes c where c.at >= pg_catalog.now() - p_keep;

  with gone as (
    delete from naturecare_private.catalogue_changes c where c.xid < v_cut returning c.*
  ), folded as (
    insert into naturecare_private.catalogue_compact as k (aud, kind, key, max_xid, ord, patch, pos)
    select coalesce(g.aud, zero), g.kind, coalesce(g.key, zero), max(g.xid), bool_or(g.ord), bool_and(g.patch), bool_or(g.pos)
    from gone g group by 1, 2, 3
    on conflict (aud, kind, key) do update set max_xid = greatest(k.max_xid, excluded.max_xid),
      ord = k.ord or excluded.ord, patch = k.patch and excluded.patch, pos = k.pos or excluded.pos
    returning 1
  )
  select (select count(*) from gone), (select count(*) from folded) into v_deleted, v_folded;

  update naturecare_private.catalogue_log_state set pruned_through = greatest(pruned_through, v_cut);
  -- Memos of the pruned window: the wide patches are keyed by their change, the cached labels by their snapshot.
  -- The latest wide patch of each audience and page is kept: it is the base the next one is compared with.
  delete from naturecare_private.catalogue_team_patches t where t.at < pg_catalog.now() - p_keep
    and exists (select 1 from naturecare_private.catalogue_team_patches n where n.aud = t.aud and n.nb = t.nb and n.bucket = t.bucket
      and (pg_catalog.left(n.mkey, 2) = 's|') = (pg_catalog.left(t.mkey, 2) = 's|') and n.at > t.at);
  -- A cached label older than the log can no longer be checked: it is computed again when asked. Its row stays (a
  -- device may hold that label, 20261220123500).
  update naturecare_private.catalogue_label_cache m set snap = null
  where pg_catalog.pg_snapshot_xmin(m.snap) < (select s.pruned_through from naturecare_private.catalogue_log_state s);
  -- The audiences' card memo (gap plan step 3a): a row older than the log can no longer be checked; it is never read
  -- again, so it goes. The memo thus holds at most the families changed in the kept window, per audience.
  delete from naturecare_private.catalogue_card_memo m
  where pg_catalog.pg_snapshot_xmin(m.snap) < (select s.pruned_through from naturecare_private.catalogue_log_state s);
  -- And at most naturecare.catalogue_card_memo_total rows in all (default 40,000: about 100 audiences' full page of
  -- families, or every audience's narrow edits of a day), the oldest evicted (owner's decision of 2026-12-20).
  delete from naturecare_private.catalogue_card_memo m
  where (m.maud, m.kind, m.fam) in (select x.maud, x.kind, x.fam from naturecare_private.catalogue_card_memo x
    order by x.at desc, x.maud, x.kind, x.fam
    offset coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_card_memo_total', true), '')::integer, 40000));
  -- The per-audience row counts of the card memo, recounted after the deletes above (catalogue_card_memo_size).
  delete from naturecare_private.catalogue_card_memo_size where true;
  insert into naturecare_private.catalogue_card_memo_size (maud, kind, n)
  select m.maud, m.kind, pg_catalog.count(*)::integer from naturecare_private.catalogue_card_memo m group by m.maud, m.kind;
  delete from naturecare_private.catalogue_top_memo m
  where pg_catalog.pg_snapshot_xmin(m.snap) < (select s.pruned_through from naturecare_private.catalogue_log_state s);
  delete from naturecare_private.catalogue_order_memo m
  where pg_catalog.pg_snapshot_xmin(m.snap) < (select s.pruned_through from naturecare_private.catalogue_log_state s);
  delete from naturecare_private.catalogue_drift d where d.at < pg_catalog.now() - interval '90 days';
  -- The two jobs' run history (pg_cron keeps every run otherwise).
  if pg_catalog.to_regclass('cron.job_run_details') is not null and pg_catalog.to_regclass('cron.job') is not null then
    delete from cron.job_run_details d using cron.job j
    where j.jobid = d.jobid and j.jobname in ('naturecare-catalogue-nightly', 'naturecare-catalogue-prune')
      and d.end_time < pg_catalog.now() - p_keep;
    get diagnostics v_jobs = row_count;
  end if;
  return pg_catalog.jsonb_build_object('cutoff', v_cut::text, 'deleted', v_deleted, 'folded', v_folded, 'job_runs', v_jobs);
end $$;

-- A card without its lane fields (the limited offers' remaining counts, which travel in the `remaining` lane).
-- Three path deletes (an empty path deletes nothing) rather than rebuilding the offers: the same value at under half
-- the time (step 7: 5,312 calls an audience at 5,200 SKUs).
create function naturecare_private.catalogue_unlaned(p jsonb) returns jsonb
language sql immutable parallel safe set search_path = '' as $$
  select p
    operator(pg_catalog.#-) case when pg_catalog.jsonb_typeof(p -> 'offer') = 'object' then '{offer,remaining}'::text[] else '{}'::text[] end
    operator(pg_catalog.#-) case when pg_catalog.jsonb_typeof(p -> 'free_offer') = 'object' then '{free_offer,remaining}'::text[] else '{}'::text[] end
    operator(pg_catalog.#-) case when pg_catalog.jsonb_typeof(p -> 'deal_offer') = 'object' then '{deal_offer,remaining}'::text[] else '{}'::text[] end
$$;

create function naturecare_private.catalogue_fingerprint(p_card jsonb) returns text
language sql immutable parallel safe set search_path = '' as $$
  select pg_catalog.md5((naturecare_private.catalogue_unlaned(p_card)
    || case when pg_catalog.jsonb_typeof(p_card -> 'options') = 'array' then pg_catalog.jsonb_build_object('options',
      coalesce((select pg_catalog.jsonb_agg(naturecare_private.catalogue_unlaned(x.o) order by x.n)
        from pg_catalog.jsonb_array_elements(p_card -> 'options') with ordinality x(o, n)), '[]'::jsonb)) else '{}'::jsonb end)::text)
$$;

-- One audience (§9.4): p_kind 'm' for the marketers of p_team, 's' for its supervisor's storefront. Returns the number
-- of drifted cards, or null when the audience has no viewer (its fingerprints are then dropped).
create function naturecare_private.catalogue_reconcile_audience(p_kind "char", p_team uuid) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  base constant uuid := '00000000-0000-4000-8000-00000000000b';
  v_now pg_snapshot := pg_catalog.pg_current_snapshot();
  v_t timestamptz := pg_catalog.now();
  v_member uuid; v_sup uuid; v_aud uuid; v_state naturecare_private.catalogue_reconcile_state;
  v_w jsonb; v_all boolean := true; v_known uuid[] := '{}'; v_cards jsonb := '[]';
  v_doc jsonb; v_drift integer := 0;
begin
  if p_kind = 'm' then
    select m.id into v_member from public.marketer_memberships m join public.sales_teams t on t.id = m.team_id and t.active
      join public.marketers mk on mk.id = m.marketer_id and mk.active
    where m.team_id = p_team and m.status = 'approved' order by m.id limit 1;
  else
    select t.supervisor_auth_id into v_sup from public.sales_teams t where t.id = p_team and t.active;
  end if;
  if v_member is null and v_sup is null then
    delete from naturecare_private.catalogue_fingerprints f where f.kind = p_kind and f.aud = p_team;
    delete from naturecare_private.catalogue_reconcile_state s where s.kind = p_kind and s.aud = p_team;
    return null;
  end if;
  -- The viewer, for this transaction only, through the mirrored RPCs' own gates.
  insert into naturecare_private.store_views(xact, member, supervisor) values (pg_catalog.pg_current_xact_id(), v_member, v_sup);
  begin
    if p_kind = 'm' then
      if naturecare_private.member_id() is distinct from v_member then raise exception 'viewer'; end if;
      v_aud := p_team;
    else
      if (naturecare_private.supervisor_sale_team()).id is distinct from p_team then raise exception 'viewer'; end if;
      v_aud := base;
    end if;
  exception when others then
    delete from naturecare_private.store_views where xact = pg_catalog.pg_current_xact_id();
    delete from naturecare_private.catalogue_fingerprints f where f.kind = p_kind and f.aud = p_team;
    delete from naturecare_private.catalogue_reconcile_state s where s.kind = p_kind and s.aud = p_team;
    return null;
  end;
  perform pg_catalog.set_config('naturecare.catalogue_viewer', naturecare_private.catalogue_viewer_bind() || '|'
    || coalesce(v_member::text, '') || '|' || p_team::text || '|' || p_kind::text, true);

  -- Every card, in one full read of the mirrored RPC (the same cards as its sixteen pages, as catalogue-parity proves;
  -- step 7 of the gap plan measured both at about 4 s an audience at 5,200 SKUs, 3.7 s of it in the RPC, so the night
  -- is cut by its shards, catalogue_reconcile below, not here). The night has no statement timeout.
  perform pg_catalog.set_config('naturecare.catalogue_fams', '', true), pg_catalog.set_config('naturecare.catalogue_top', '', true);
  if p_kind = 's' then v_doc := public.supervisor_storefront_catalog(); else v_doc := public.commerce_catalog(); end if;
  v_cards := coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_array(c.gkey, c.fam,
      naturecare_private.catalogue_fingerprint(c.card))) from naturecare_private.catalogue_card_fams(v_doc) c), '[]'::jsonb);

  -- What the sync would have answered since the last run: those families are accounted for. The pages above read
  -- committed data statement by statement, so a write that commits while they run can show in them: the window ends
  -- at a snapshot taken after them (v_end), and the next run starts from v_now, so such a write is known in both.
  select * into v_state from naturecare_private.catalogue_reconcile_state s where s.kind = p_kind and s.aud = p_team;
  if v_state.kind is not null then
    v_w := naturecare_private.catalogue_changed(p_kind, p_team, v_aud, v_state.snap, pg_catalog.pg_current_snapshot(),
      v_state.at, pg_catalog.clock_timestamp());
    v_all := (v_w ->> 'complete')::boolean or (v_w ->> 'wide')::boolean;
    v_known := array(select pg_catalog.jsonb_array_elements_text(v_w -> 'cards')::uuid
      union select pg_catalog.jsonb_array_elements_text(v_w -> 'patches')::uuid
      union select coalesce(q.family_id, q.id) from public.products q
        where q.id in (select pg_catalog.jsonb_array_elements_text(v_w -> 'a')::uuid));
  end if;

  if not v_all then
    with n as (
      select distinct on (x ->> 0) x ->> 0 gkey, (x ->> 1)::uuid fam, x ->> 2 fp from pg_catalog.jsonb_array_elements(v_cards) x
    ), d as (
      select coalesce(n.gkey, o.gkey) gkey, coalesce(n.fam, o.fam) fam, o.fp was, n.fp now
      from n full join (select f.gkey, f.fam, f.fp from naturecare_private.catalogue_fingerprints f
        where f.kind = p_kind and f.aud = p_team) o on o.gkey = n.gkey
      where o.fp is distinct from n.fp
    ), lost as materialized (
      select d.* from d where not (d.fam = any(v_known) or pg_catalog.substr(d.gkey, 3)::uuid = any(v_known))
    ), logged as (
      insert into naturecare_private.catalogue_changes(kind, key, aud, ord)
      select distinct 'p', l.fam, p_team, true from lost l
      returning 1
    )
    insert into naturecare_private.catalogue_drift(aud, gkey, lane, detail)
    select p_team, l.gkey, 'card', pg_catalog.jsonb_build_object('kind', p_kind, 'fam', l.fam, 'was', l.was, 'now', l.now,
      'logged', (select count(*) from logged))
    from lost l;
    get diagnostics v_drift = row_count;
  end if;

  delete from naturecare_private.catalogue_fingerprints f where f.kind = p_kind and f.aud = p_team;
  insert into naturecare_private.catalogue_fingerprints(kind, aud, gkey, fam, fp)
  select distinct on (x ->> 0) p_kind, p_team, x ->> 0, (x ->> 1)::uuid, x ->> 2 from pg_catalog.jsonb_array_elements(v_cards) x;
  insert into naturecare_private.catalogue_reconcile_state(kind, aud, snap, at) values (p_kind, p_team, v_now, v_t)
  on conflict (kind, aud) do update set snap = excluded.snap, at = excluded.at;

  perform pg_catalog.set_config('naturecare.catalogue_viewer', '', true);
  delete from naturecare_private.store_views where xact = pg_catalog.pg_current_xact_id();
  return v_drift;
end $$;

-- The labels (§9.4): every visible product's label against the last run's. A product whose label changed with no
-- logged `a` or content `p` change of it (its family, its box or sachets), and no `A` change, is drift: an `a` row is
-- logged for it.
create function naturecare_private.catalogue_reconcile_labels() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  zero constant uuid := '00000000-0000-0000-0000-000000000000';
  v_now pg_snapshot := pg_catalog.pg_current_snapshot();
  v_t timestamptz := pg_catalog.now();
  v_pruned xid8 := (select s.pruned_through from naturecare_private.catalogue_log_state s);
  v_state naturecare_private.catalogue_reconcile_state; v_all boolean := true; v_keys uuid[] := '{}'; v_drift integer := 0;
  v_map jsonb; v_end pg_snapshot;
begin
  -- Every label is computed here anyway: it is kept too, with this statement's snapshot, so the cache is never older
  -- than the last night. The prune (01:20 UTC, after the night) then never cuts below a kept label, and the first
  -- download of the morning reads the cache instead of computing every label in the viewer's call, which took more
  -- than the 8 s timeout with a day's open reservations on 5,200 products (review finding). A newer label (a sync
  -- that computed one meanwhile) is never replaced.
  -- The cache's global lock: no sync keeps a first label meanwhile (20261220123500). A sync keeping a stale label holds
  -- its row: the upsert below waits for it, and then never replaces its newer label (the snapshot rule).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('naturecare.catalogue_label_cache'));
  with l as materialized (
    select l.product_id, l.label from naturecare_private.catalogue_labels(null) l
  ), old as materialized (
    select k.product_id, k.label from naturecare_private.catalogue_label_cache k
  ), flipped as (
    -- A label that differs from the kept one is a flip (gap plan step 4), as when a sync computes it: logged as an `L`
    -- row, so that every viewer whose window holds it gets it. Without it, a label whose input changed in the day and
    -- that no sync computed before the night would be kept here and never sent (the sync then finds it fresh).
    insert into naturecare_private.catalogue_changes(kind, key)
    select 'L', l.product_id from l join old o on o.product_id = l.product_id
    where naturecare_private.catalogue_label_key(o.label) <> naturecare_private.catalogue_label_key(l.label)
  ), kept as (
    insert into naturecare_private.catalogue_label_cache as k (product_id, label, snap)
    select l.product_id, l.label, pg_catalog.pg_current_snapshot() from l
    on conflict (product_id) do update set label = excluded.label, snap = excluded.snap
    where k.snap is null or pg_catalog.pg_snapshot_xmax(k.snap) <= pg_catalog.pg_snapshot_xmax(excluded.snap)
  )
  select pg_catalog.jsonb_object_agg(l.product_id, naturecare_private.catalogue_label_key(l.label)) into v_map from l;
  v_map := coalesce(v_map, '{}');
  -- The labels above may show a write that committed after v_now: the window ends after them (v_end); the next run
  -- starts from v_now.
  v_end := pg_catalog.pg_current_snapshot();
  select * into v_state from naturecare_private.catalogue_reconcile_state s where s.kind = 'L' and s.aud = zero;
  if v_state.kind is not null then
    with rows as (
      select c.kind, c.key from naturecare_private.catalogue_changes c
      where c.xid >= pg_catalog.pg_snapshot_xmin(v_state.snap) and not pg_catalog.pg_visible_in_snapshot(c.xid, v_state.snap)
        and pg_catalog.pg_visible_in_snapshot(c.xid, v_end) and c.kind in ('a', 'A', 'p', 'g')
      union all
      select k.kind, nullif(k.key, zero) from naturecare_private.catalogue_compact k
      where pg_catalog.pg_snapshot_xmin(v_state.snap) < v_pruned and k.max_xid >= pg_catalog.pg_snapshot_xmin(v_state.snap)
        and k.kind in ('a', 'A', 'p', 'g')
    )
    select coalesce(pg_catalog.bool_or(r.kind in ('A', 'g')), false), array(select distinct r2.key from rows r2 where r2.key is not null)
    into v_all, v_keys from rows r;
    if not v_all then
      v_keys := array(select x from pg_catalog.unnest(v_keys) x union select q.id from public.products q where q.family_id = any(v_keys));
      v_keys := array(select x from pg_catalog.unnest(v_keys) x
        union select q.id from public.products q where q.pack_of = any(v_keys)
        union select q.pack_of from public.products q where q.id = any(v_keys) and q.pack_of is not null);
      with n as (
        select e.key::uuid id, e.value #>> '{}' fp from pg_catalog.jsonb_each(v_map) e
      ), lost as materialized (
        select coalesce(n.id, o.product_id) id, o.fp was, n.fp now
        from n full join naturecare_private.catalogue_label_fingerprints o on o.product_id = n.id
        where o.fp is distinct from n.fp and not coalesce(n.id, o.product_id) = any(v_keys)
      ), logged as (
        insert into naturecare_private.catalogue_changes(kind, key) select 'a', l.id from lost l returning 1
      )
      insert into naturecare_private.catalogue_drift(gkey, lane, detail)
      select 's:' || l.id, 'label', pg_catalog.jsonb_build_object('was', l.was, 'now', l.now, 'logged', (select count(*) from logged))
      from lost l;
      get diagnostics v_drift = row_count;
    end if;
  end if;
  delete from naturecare_private.catalogue_label_fingerprints;
  insert into naturecare_private.catalogue_label_fingerprints(product_id, fp)
  select e.key::uuid, e.value #>> '{}' from pg_catalog.jsonb_each(v_map) e;
  insert into naturecare_private.catalogue_reconcile_state(kind, aud, snap, at) values ('L', zero, v_now, v_t)
  on conflict (kind, aud) do update set snap = excluded.snap, at = excluded.at;
  return v_drift;
end $$;

-- §9.4: every audience (or only p_aud: a team's two audiences, or BASE for every supervisor storefront), one
-- transaction each, then the labels. A procedure without SET or SECURITY DEFINER, so that it may commit; it is run by
-- the database owner (the night job) and nobody else can call it.
-- Step 7 of the gap plan: the night may be split into p_shards sessions run side by side (one job each), shard i taking
-- the teams whose hash falls on i. Each shard holds a session lock while it runs; shard 0 then waits for the others'
-- locks before the end of the night (gone audiences, the labels, the reconciled snapshot), so that end runs once, after
-- every shard. A shard that never started is not waited for: its audiences wait for the next night. One audience reads
-- the whole mirrored RPC (about 4 s at 5,200 SKUs), so 400 audiences take 28 min in one session and half in two.
create procedure naturecare_private.catalogue_reconcile(p_aud uuid default null, p_shard integer default 0, p_shards integer default 1)
language plpgsql as $$
declare
  base constant uuid := '00000000-0000-4000-8000-00000000000b';
  r record;
  i integer;
begin
  if p_shards < 1 or p_shard < 0 or p_shard >= p_shards then raise exception 'shard % of %', p_shard, p_shards; end if;
  perform pg_catalog.pg_advisory_lock(pg_catalog.hashtextextended('naturecare-catalogue-reconcile|' || p_shard::text, 0));
  for r in
    select x.kind, x.team from (
      select 'm'::"char" kind, t.id team from public.sales_teams t
      where t.active and (p_aud is null or p_aud = t.id)
        and exists (select 1 from public.marketer_memberships m where m.team_id = t.id and m.status = 'approved')
      union all
      select 's'::"char", t.id from public.sales_teams t
      where t.active and t.supervisor_auth_id is not null and (p_aud is null or p_aud = t.id or p_aud = base)) x
    where (pg_catalog.hashtext(x.team::text) & 2147483647) % p_shards = p_shard
    order by 1, 2
  loop
    perform naturecare_private.catalogue_reconcile_audience(r.kind, r.team);
    commit;
  end loop;
  perform pg_catalog.pg_advisory_unlock(pg_catalog.hashtextextended('naturecare-catalogue-reconcile|' || p_shard::text, 0));
  if p_aud is null and p_shard = 0 then
    for i in 1 .. p_shards - 1 loop
      perform pg_catalog.pg_advisory_lock(pg_catalog.hashtextextended('naturecare-catalogue-reconcile|' || i::text, 0));
      perform pg_catalog.pg_advisory_unlock(pg_catalog.hashtextextended('naturecare-catalogue-reconcile|' || i::text, 0));
    end loop;
    -- Audiences that are gone (team removed or closed).
    delete from naturecare_private.catalogue_fingerprints f
    where not exists (select 1 from public.sales_teams t where t.id = f.aud and t.active);
    delete from naturecare_private.catalogue_reconcile_state s
    where s.kind <> 'L' and not exists (select 1 from public.sales_teams t where t.id = s.aud and t.active);
    perform naturecare_private.catalogue_reconcile_labels();
    update naturecare_private.catalogue_log_state
    set reconciled_snapshot = pg_catalog.pg_current_snapshot(), reconciled_at = pg_catalog.now();
    commit;
  end if;
end $$;

-- The night (§9.4, 03:30 Damascus once scheduled): the ranks first, then the reconciler.
create procedure naturecare_private.catalogue_nightly(p_shards integer default 1)
language plpgsql as $$
begin
  perform naturecare_private.refresh_catalogue_ranks();
  commit;
  call naturecare_private.catalogue_reconcile(null, 0, p_shards);
end $$;

revoke all on function naturecare_private.catalogue_prune(interval), naturecare_private.catalogue_unlaned(jsonb),
  naturecare_private.catalogue_fingerprint(jsonb), naturecare_private.catalogue_reconcile_audience("char", uuid),
  naturecare_private.catalogue_reconcile_labels() from public, anon, authenticated;
revoke all on procedure naturecare_private.catalogue_reconcile(uuid, integer, integer), naturecare_private.catalogue_nightly(integer) from public, anon, authenticated;
