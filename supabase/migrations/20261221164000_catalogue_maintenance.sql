-- Change-only catalogue sync, stage 7 (catalogue-delta spec §5.7, §9 and the owner's correction §20.5): maintenance.
--
-- 1. naturecare_private.catalogue_prune(p_keep) (§9.1): log rows older than p_keep (7 days) are folded into
--    naturecare_private.catalogue_compact, one row per (audience, kind, key) with the newest xid, and deleted. A cursor
--    older than the log then reads the compacted keys whose max_xid >= its xmin (§9.2; catalogue_changed and the labels
--    lane of 20261221123000 and 20261221123500 already do), so an absence of any length still gets a delta (owner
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
-- 3. naturecare_private.catalogue_nightly(p_shards): the night's ranks (refresh_catalogue_ranks), commit, then shard 0
--    of the reconciler; the other shards run as their own jobs (20261221124500), and shard 0 ends the night after them.
--
-- Nothing is scheduled here (20261221124500 does that, only with the owner's opt-in). Every object is private: no grant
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
-- The night's sessions (review findings night-perf-2 and -4): when each shard of the last night started, last showed
-- progress and finished. Shard 0 waits for the shards still running (a progress mark in the last five minutes) and for
-- those not started yet (within naturecare.catalogue_shard_grace of its start), never past naturecare.catalogue_shard_wait,
-- instead of a session lock that an error or a cancel could leave held.
create table naturecare_private.catalogue_reconcile_runs (
  shard integer primary key,
  shards integer not null,
  started_at timestamptz not null,
  beat_at timestamptz not null,
  finished_at timestamptz
);
-- Audiences whose shard did not reconcile them on the night (its job missing, failed or late): the next night's shard 0
-- reconciles each one not reconciled since, then forgets it. Each night that leaves any also logs a `shard` drift row.
create table naturecare_private.catalogue_reconcile_overdue (
  kind "char" not null,
  aud uuid not null,
  since timestamptz not null,
  primary key (kind, aud)
);
alter table naturecare_private.catalogue_fingerprints enable row level security;
alter table naturecare_private.catalogue_label_fingerprints enable row level security;
alter table naturecare_private.catalogue_drift enable row level security;
alter table naturecare_private.catalogue_reconcile_state enable row level security;
alter table naturecare_private.catalogue_reconcile_runs enable row level security;
alter table naturecare_private.catalogue_reconcile_overdue enable row level security;
revoke all on naturecare_private.catalogue_fingerprints, naturecare_private.catalogue_label_fingerprints,
  naturecare_private.catalogue_drift, naturecare_private.catalogue_reconcile_state, naturecare_private.catalogue_reconcile_runs,
  naturecare_private.catalogue_reconcile_overdue from public, anon, authenticated;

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
  -- And never past the labels the last night kept (review finding night-perf-6): after a week with no log row the
  -- cutoff was the current xmin, above every label the night had just kept, so all of them became stale and the
  -- morning's syncs computed them again. The night's labels state holds a snapshot taken before them. A night older
  -- than the window does not hold the log back.
  v_cut := least(v_cut, coalesce((select pg_catalog.pg_snapshot_xmin(s.snap) from naturecare_private.catalogue_reconcile_state s
    where s.kind = 'L' and s.aud = zero and s.at >= pg_catalog.now() - p_keep), v_cut));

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

  update naturecare_private.catalogue_log_state g set pruned_through = greatest(g.pruned_through, v_cut) where g.id;
  -- Memos of the pruned window: the wide patches are keyed by their change, the cached labels by their snapshot.
  -- The latest wide patch of each audience and page is kept: it is the base the next one is compared with.
  delete from naturecare_private.catalogue_team_patches t where t.at < pg_catalog.now() - p_keep
    and exists (select 1 from naturecare_private.catalogue_team_patches n where n.aud = t.aud and n.nb = t.nb and n.bucket = t.bucket
      and (pg_catalog.left(n.mkey, 2) = 's|') = (pg_catalog.left(t.mkey, 2) = 's|') and n.at > t.at);
  -- And the pages no viewer reads again (review finding wide-geo-memo-9): those of a page count the catalogue no longer
  -- has (it grew from 16 pages to 32, say: every wide patch is computed with the current count) and those of a team that
  -- closed or is gone (the storefront's base audience stays). A late viewer of such a page has it computed for her call.
  delete from naturecare_private.catalogue_team_patches t
  where t.nb <> naturecare_private.catalogue_pages((select count(*) from naturecare_private.catalogue_base_fams()))
    or (t.aud <> '00000000-0000-4000-8000-00000000000b'
      and not exists (select 1 from public.sales_teams s where s.id = t.aud and s.active));
  -- A cached label older than the log can no longer be checked: it is computed again when asked. Its row stays (a
  -- device may hold that label, 20261221123500).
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
  -- The audiences' window memo (doc §27): a row older than the log or past its time to live is never read again.
  delete from naturecare_private.catalogue_window_memo m
  where pg_catalog.pg_snapshot_xmin(m.snap) < (select s.pruned_through from naturecare_private.catalogue_log_state s)
    or m.at < pg_catalog.now()
      - coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_window_memo_ttl', true), '')::integer, 900) * interval '1 second';
  delete from naturecare_private.catalogue_top_memo m
  where pg_catalog.pg_snapshot_xmin(m.snap) < (select s.pruned_through from naturecare_private.catalogue_log_state s);
  delete from naturecare_private.catalogue_order_memo m
  where pg_catalog.pg_snapshot_xmin(m.snap) < (select s.pruned_through from naturecare_private.catalogue_log_state s);
  delete from naturecare_private.catalogue_drift d where d.at < pg_catalog.now() - interval '90 days';
  -- The catalogue jobs' run history, the shards' included (pg_cron keeps every run otherwise).
  if pg_catalog.to_regclass('cron.job_run_details') is not null and pg_catalog.to_regclass('cron.job') is not null then
    delete from cron.job_run_details d using cron.job j
    where j.jobid = d.jobid and (j.jobname in ('naturecare-catalogue-nightly', 'naturecare-catalogue-prune')
        or j.jobname like 'naturecare-catalogue-nightly-%')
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
  -- The cache's global lock: no sync keeps a first label meanwhile (20261221163500).
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('naturecare.catalogue_label_cache'));
  -- Then every kept label's row, in id order, before the labels are read (review finding of 2026-12-21): a sync keeping
  -- a stale label holds its row until it commits, and its flip (`L`) went to its viewer. The statement below starts
  -- after that commit, so `old` is the label it actually replaces and a change of it is logged as a flip. (Reading
  -- `old` under a snapshot taken before the sync committed, the night replaced the sync's label with no `L` row, and
  -- the viewer kept it for good.) No sync waits on these rows meanwhile: the syncs and the lap take rows FOR UPDATE SKIP
  -- LOCKED and the cache's lock without waiting (20261221163500); a held stale label is answered from the cache and
  -- left to the lap.
  perform k.product_id from naturecare_private.catalogue_label_cache k order by k.product_id for update;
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
  delete from naturecare_private.catalogue_label_fingerprints where true;
  insert into naturecare_private.catalogue_label_fingerprints(product_id, fp)
  select e.key::uuid, e.value #>> '{}' from pg_catalog.jsonb_each(v_map) e;
  insert into naturecare_private.catalogue_reconcile_state(kind, aud, snap, at) values ('L', zero, v_now, v_t)
  on conflict (kind, aud) do update set snap = excluded.snap, at = excluded.at;
  return v_drift;
end $$;

-- One audience of the night, in the caller's transaction (review finding night-perf-2): under a per-audience
-- transaction lock taken without waiting (a busy audience is being reconciled by another session: skipped), skipped when
-- it was reconciled since p_after, and with any error caught and logged as an `error` drift row, so that one audience
-- never stops the night and nothing outlives the transaction. lock_timeout (naturecare.catalogue_night_lock_timeout,
-- default 60 s) bounds every other wait. True when it was reconciled.
create function naturecare_private.catalogue_reconcile_step(p_kind "char", p_team uuid, p_after timestamptz, p_shard integer)
returns boolean
language plpgsql volatile set search_path = '' as $$
begin
  perform pg_catalog.set_config('lock_timeout',
    coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_night_lock_timeout', true), ''), '60s'), true);
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-reconcile|' || p_kind::text || '|' || p_team::text, 0))
    or exists (select 1 from naturecare_private.catalogue_reconcile_state s where s.kind = p_kind and s.aud = p_team and s.at >= p_after) then
    return false;
  end if;
  perform naturecare_private.catalogue_reconcile_audience(p_kind, p_team);
  return true;
exception when others then
  insert into naturecare_private.catalogue_drift(aud, lane, detail)
  values (p_team, 'error', pg_catalog.jsonb_build_object('kind', p_kind, 'shard', p_shard, 'state', sqlstate, 'message', sqlerrm));
  return false;
end $$;

-- §9.4: every audience (or only p_aud: a team's two audiences, or BASE for every supervisor storefront), one
-- transaction each, then the labels. A procedure without SET or SECURITY DEFINER, so that it may commit; it is run by
-- the database owner (the night job) and nobody else can call it.
-- The night is split into p_shards sessions run side by side (catalogue_jobs_schedule schedules one job each), shard i
-- taking the teams whose hash falls on i. It takes no session lock (review finding night-perf-2: a session lock left by
-- an error or a cancel blocked every later night): each shard records its progress in catalogue_reconcile_runs, and
-- each audience is reconciled by catalogue_reconcile_step. Shard 0 then waits for the shards still running or not started
-- yet (the grace: their jobs start a minute later; never past naturecare.catalogue_shard_wait, default 30 minutes) and
-- ends the night once: last night's overdue audiences, this
-- night's (audiences of another shard not reconciled: their job missing, failed or late), gone audiences, the labels
-- and the reconciled snapshot (review finding night-perf-4). One audience reads the whole mirrored RPC (about 4 s at
-- 5,200 SKUs), so 400 audiences take 28 min in one session and half in two.
create procedure naturecare_private.catalogue_reconcile(p_aud uuid default null, p_shard integer default 0, p_shards integer default 1)
language plpgsql as $$
declare
  base constant uuid := '00000000-0000-4000-8000-00000000000b';
  v_start timestamptz := pg_catalog.clock_timestamp();
  v_night boolean := p_aud is null;
  v_wait interval := coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_shard_wait', true), '')::interval, interval '30 minutes');
  v_grace interval := coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_shard_grace', true), '')::interval, interval '5 minutes');
  v_waited timestamptz;
  v_missing integer; v_shards integer[];
  r record;
begin
  if p_shards < 1 or p_shard < 0 or p_shard >= p_shards then raise exception 'shard % of %', p_shard, p_shards; end if;
  if v_night then
    insert into naturecare_private.catalogue_reconcile_runs as u (shard, shards, started_at, beat_at, finished_at)
    values (p_shard, p_shards, v_start, v_start, null)
    on conflict (shard) do update set shards = excluded.shards, started_at = excluded.started_at, beat_at = excluded.beat_at,
      finished_at = null;
    commit;
  end if;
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
    perform naturecare_private.catalogue_reconcile_step(r.kind, r.team, v_start, p_shard);
    if v_night then
      update naturecare_private.catalogue_reconcile_runs u set beat_at = pg_catalog.clock_timestamp() where u.shard = p_shard;
    end if;
    commit;
  end loop;
  if not v_night then return; end if;
  if p_shard <> 0 then
    update naturecare_private.catalogue_reconcile_runs u set beat_at = pg_catalog.clock_timestamp(), finished_at = pg_catalog.clock_timestamp()
    where u.shard = p_shard;
    commit;
    return;
  end if;
  -- The other shards, for at most v_wait: each one still running (progress in the last five minutes), and each one not
  -- started tonight yet while within naturecare.catalogue_shard_grace (default 5 minutes) of this shard's start. Their
  -- jobs start a minute after this one (catalogue_jobs_schedule), so with a small fleet this shard is done first: without
  -- the grace it found last night's rows, reported them missing and ended the night before them (review finding of
  -- 2026-12-21). Tonight is the hour before this shard's start on, as for the overdue audiences below.
  v_waited := pg_catalog.clock_timestamp();
  while exists (select 1 from pg_catalog.generate_series(1, p_shards - 1) i
      left join naturecare_private.catalogue_reconcile_runs u on u.shard = i and u.started_at >= v_start - interval '1 hour'
      where (u.shard is null and pg_catalog.clock_timestamp() < v_start + v_grace)
        or (u.finished_at is null and u.beat_at > pg_catalog.clock_timestamp() - interval '5 minutes'))
    and pg_catalog.clock_timestamp() < v_waited + v_wait loop
    commit;
    perform pg_catalog.pg_sleep(1);
  end loop;
  -- Last night's overdue audiences not reconciled since they were marked.
  for r in select o.kind, o.aud, o.since from naturecare_private.catalogue_reconcile_overdue o order by 1, 2 loop
    perform naturecare_private.catalogue_reconcile_step(r.kind, r.aud, r.since, p_shard);
    delete from naturecare_private.catalogue_reconcile_overdue o where o.kind = r.kind and o.aud = r.aud;
    commit;
  end loop;
  -- This night's: the other shards' audiences not reconciled since an hour before this shard started (a shard job may
  -- start a little before it), kept for the next night and reported.
  with m as materialized (
    select x.kind, x.team, (pg_catalog.hashtext(x.team::text) & 2147483647) % p_shards shard from (
      select 'm'::"char" kind, t.id team from public.sales_teams t
      where t.active and exists (select 1 from public.marketer_memberships m where m.team_id = t.id and m.status = 'approved')
      union all
      select 's'::"char", t.id from public.sales_teams t where t.active and t.supervisor_auth_id is not null) x
    where (pg_catalog.hashtext(x.team::text) & 2147483647) % p_shards <> 0
      and not exists (select 1 from naturecare_private.catalogue_reconcile_state s
        where s.kind = x.kind and s.aud = x.team and s.at >= v_start - interval '1 hour')
  ), kept as (
    insert into naturecare_private.catalogue_reconcile_overdue(kind, aud, since)
    select m.kind, m.team, pg_catalog.clock_timestamp() from m on conflict (kind, aud) do nothing
  )
  select pg_catalog.count(*)::integer, pg_catalog.array_agg(distinct m.shard order by m.shard) into v_missing, v_shards from m;
  if v_missing > 0 then
    insert into naturecare_private.catalogue_drift(lane, detail)
    values ('shard', pg_catalog.jsonb_build_object('shards', p_shards, 'missing', v_shards, 'audiences', v_missing));
  end if;
  -- Audiences that are gone (team removed or closed).
  delete from naturecare_private.catalogue_fingerprints f
  where not exists (select 1 from public.sales_teams t where t.id = f.aud and t.active);
  delete from naturecare_private.catalogue_reconcile_state s
  where s.kind <> 'L' and not exists (select 1 from public.sales_teams t where t.id = s.aud and t.active);
  delete from naturecare_private.catalogue_reconcile_overdue o
  where not exists (select 1 from public.sales_teams t where t.id = o.aud and t.active);
  perform pg_catalog.set_config('lock_timeout',
    coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_night_lock_timeout', true), ''), '60s'), true);
  perform naturecare_private.catalogue_reconcile_labels();
  update naturecare_private.catalogue_log_state g
  set reconciled_snapshot = pg_catalog.pg_current_snapshot(), reconciled_at = pg_catalog.now() where g.id;
  update naturecare_private.catalogue_reconcile_runs u set beat_at = pg_catalog.clock_timestamp(), finished_at = pg_catalog.clock_timestamp()
  where u.shard = 0;
  commit;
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
  naturecare_private.catalogue_reconcile_labels(), naturecare_private.catalogue_reconcile_step("char", uuid, timestamptz, integer)
  from public, anon, authenticated;
revoke all on procedure naturecare_private.catalogue_reconcile(uuid, integer, integer), naturecare_private.catalogue_nightly(integer) from public, anon, authenticated;
