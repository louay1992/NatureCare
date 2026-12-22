-- The night jobs of the change-only catalogue: one order of locks, no work left behind, and no statement longer than about
-- a minute (owner's acceptance request of 22 December 2026, section 3). A correction of 20261222104000 and 20261222104500
-- (applied on the preview and production, so frozen): functions and procedures replaced or added, no table, policy, card
-- or label changes, and nothing is scheduled: the jobs that exist keep their commands until somebody runs
-- naturecare_private.catalogue_jobs_schedule() again (docs/catalogue-night-jobs.ar.md, section 3).
--
-- 1. The statement limit. The server cuts every statement after 2 minutes (statement_timeout, 120000 ms from the preview's
-- configuration file; the platform's default). pg_cron sends each run as one statement, the commits inside a procedure do
-- not restart that timer, and a SET in front of the CALL in the same command fails (2D000). So the night, 18 minutes at
-- 5,200 products, was cut after 2 minutes, every night, at the same place (tests/catalogue-night-ticks.cjs, case 1). Now:
--   - catalogue_night_tick(shard, shards) is the only thing scheduled: many short runs (ticks), a minute apart. Each does
--     whole steps, each in its own transaction, until its budget is over (naturecare.catalogue_night_budget, 55 seconds,
--     never more than half of the session's statement_timeout), then ends. The next one goes on where it stopped.
--   - a step is one audience's ranking, one audience's cards, or the end of the night; the longest was 16 seconds at
--     5,200 products on a busy machine (docs/catalogue-night-jobs.ar.md, section 8), so a tick ends far below the limit. A
--     tick does at least one.
--   - a night is a day of the clock in UTC (from 03:00 to 03:00 in Damascus), and its parts share one start
--     (catalogue_reconcile_runs.started_at). A ranking built since that start (catalogue_rank_state.built_at) and an
--     audience reconciled since it (catalogue_reconcile_state.at) are done: neither is done again, whoever stopped and
--     whenever it goes on, in the morning too. Once the night has ended, a tick reads one row and leaves.
--   - each ranking is replaced in one transaction, so a viewer (who reads one audience's ranking) sees the old one or the
--     new one, never a part; and the lock of the rankings is held for a fraction of a second, not for all of them.
--   - two sessions never do the same part: each transaction of a shard holds that shard's lock, taken without waiting; who
--     does not get it leaves.
--   - the prune has the same shape: catalogue_prune_tick() folds the log in parts, then trims the memos.
-- catalogue_nightly(), catalogue_reconcile() and catalogue_prune() stay, for the commands scheduled before this migration
-- and for a run by hand. The first two are bounded too: a finished night is started anew, an unfinished one is continued
-- within three hours of its start.
--
-- 2. The conflict. The end of the night (catalogue_reconcile, shard 0) held, in one transaction: the label cache's global
-- lock, every row of catalogue_label_cache by product id, then the row of catalogue_log_state (reconciled_snapshot). The
-- prune (catalogue_prune) held the row of catalogue_log_state (pruned_through), then asked for the rows of
-- catalogue_label_cache in the order they lie in the table, then for rows of the syncs' memos. So there were three cycles,
-- each reproduced as 40P01 on PostgreSQL 17 (tests/catalogue-night-locks.cjs, cases 1 to 3):
--   1. the night holds the labels and asks for the log state; the prune holds the log state and asks for a label;
--   2. each holds labels the other asks for, one by id, the other by place;
--   3. a sync holds a family's memo row (or its audience's count) and asks for the next one; the prune holds that one and
--      asks for the first. A seller's request could be the one that failed.
-- The night's labels, when they lost, were left to the next night. Running the two jobs at different hours only made this
-- rare.
--
-- The order, for every session (tests/catalogue-night-locks.cjs runs them all together):
--   1. the maintenance lock ('naturecare-catalogue-prune', an advisory lock of the transaction): the prune and the end of
--      the night take it before they hold anything, so they never overlap. It is not what breaks the cycles (3 and 5 do):
--      it keeps the prune from moving the log's mark above the snapshot of labels a night has kept and not committed yet,
--      which made every label of that night old in the morning (case 10). Neither waits for it for ever: the end of the
--      night tries again and then fails, the prune fails, and pg_cron records it (case 9);
--   2. the label cache's lock ('naturecare.catalogue_label_cache'): the end of the night waits for it, a sync only tries;
--   3. the rows of catalogue_label_cache by product id: only the end of the night waits for them; the syncs, the labels'
--      lap and the prune take the ones that are free (SKIP LOCKED);
--   4. the row of catalogue_log_state: only the holders of lock 1 write it;
--   5. the memos' rows and counts: only a sync waits for them, and only for a prune, which no longer waits for any row.
-- The prune therefore waits only for lock 1, holding nothing, and nobody who waits for the prune holds what it needs.
--
-- What each job leaves behind is finished: a label or memo row the prune could not lock is already invalid by the mark it
-- wrote and goes at the next prune; an audience stopped by another session is tried again at once; the end of the night is
-- tried again until its tick's budget is over, then the tick fails for pg_cron to record, and the next one tries again.

-- How long a part of the night may take: the setting naturecare.<p_name>, or p_default, and never more than a share of the
-- limit the server puts on this session's statements (statement_timeout; 0 is no limit).
create function naturecare_private.catalogue_night_limit(p_name text, p_default interval, p_share integer) returns interval
language sql stable set search_path = '' as $$
  select least(coalesce(nullif(pg_catalog.current_setting('naturecare.' || p_name, true), '')::interval, p_default),
    nullif(pg_catalog.current_setting('statement_timeout')::interval, interval '0') / p_share)
$$;
-- The lock timeout of this transaction, from the same limit, in milliseconds (never 0, which means for ever), and never
-- longer than the caller's own. A twelfth: an audience is tried three times, after a budget of up to half the limit.
create function naturecare_private.catalogue_night_lock_timeout(p_name text, p_default interval) returns void
language sql volatile set search_path = '' as $$
  select pg_catalog.set_config('lock_timeout', greatest(1, extract(epoch from least(
    naturecare_private.catalogue_night_limit(p_name, p_default, 12),
    nullif(pg_catalog.current_setting('lock_timeout')::interval, interval '0'))) * 1000)::bigint::text, true)
$$;
-- One session at a time for each part of the night (a shard, or the prune), for this transaction, without waiting.
create function naturecare_private.catalogue_night_mine(p_part integer) returns boolean
language sql volatile set search_path = '' as $$
  select pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-night|' || p_part::text, 0))
$$;

-- §9.1, in two functions: the log, then what hangs on it. The log's cutoff is, as before, the oldest xid still inside the
-- window, never above the oldest running transaction, so no row of a transaction still open can fall below it. With p_rows,
-- only about that many of the oldest rows are folded, whole transactions at a time, and the mark moves to where they end:
-- exactly a prune with an older cutoff, so what is left stays readable from the log. `more` says that rows are left.
create function naturecare_private.catalogue_prune_log(p_keep interval, p_rows integer) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  zero constant uuid := '00000000-0000-0000-0000-000000000000';
  v_cut xid8 := pg_catalog.pg_snapshot_xmin(pg_catalog.pg_current_snapshot());
  v_deleted bigint; v_folded bigint; v_part xid8; v_first xid8;
  v_timeout constant text := pg_catalog.current_setting('lock_timeout');
begin
  -- Lock 1 of the order above, taken before anything is held: the end of a night, or another prune, is over. It is waited
  -- for at most ten minutes, a twelfth of the statement limit and the caller's own lock timeout, whichever is less (the end
  -- of a night takes seconds): past that somebody left a transaction open with it, the prune fails having done nothing,
  -- pg_cron records it, and the next run goes on. The caller's own lock timeout is put back at once.
  perform naturecare_private.catalogue_night_lock_timeout('catalogue_prune_lock_timeout', interval '10 minutes');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-prune', 0));
  perform pg_catalog.set_config('lock_timeout', v_timeout, true);
  select least(v_cut, coalesce(min(c.xid), v_cut)) into v_cut
  from naturecare_private.catalogue_changes c where c.at >= pg_catalog.now() - p_keep;
  -- And never past the labels the last night kept (review finding night-perf-6): after a week with no log row the
  -- cutoff was the current xmin, above every label the night had just kept, so all of them became stale and the
  -- morning's syncs computed them again. The night's labels state holds a snapshot taken before them. A night older
  -- than the window does not hold the log back.
  v_cut := least(v_cut, coalesce((select pg_catalog.pg_snapshot_xmin(s.snap) from naturecare_private.catalogue_reconcile_state s
    where s.kind = 'L' and s.aud = zero and s.at >= pg_catalog.now() - p_keep), v_cut));
  if p_rows is not null then
    select min(c.xid) into v_first from naturecare_private.catalogue_changes c where c.xid < v_cut;
    select c.xid into v_part from naturecare_private.catalogue_changes c where c.xid < v_cut order by c.xid offset p_rows limit 1;
    if v_part = v_first then   -- one transaction wrote more than p_rows: it goes whole
      select min(c.xid) into v_part from naturecare_private.catalogue_changes c where c.xid > v_first and c.xid < v_cut;
    end if;
    v_part := coalesce(v_part, v_cut);
  else
    v_part := v_cut;
  end if;

  with gone as (
    delete from naturecare_private.catalogue_changes c where c.xid < v_part returning c.*
  ), folded as (
    insert into naturecare_private.catalogue_compact as k (aud, kind, key, max_xid, ord, patch, pos)
    select coalesce(g.aud, zero), g.kind, coalesce(g.key, zero), max(g.xid), bool_or(g.ord), bool_and(g.patch), bool_or(g.pos)
    from gone g group by 1, 2, 3
    on conflict (aud, kind, key) do update set max_xid = greatest(k.max_xid, excluded.max_xid),
      ord = k.ord or excluded.ord, patch = k.patch and excluded.patch, pos = k.pos or excluded.pos
    returning 1
  )
  select (select count(*) from gone), (select count(*) from folded) into v_deleted, v_folded;
  update naturecare_private.catalogue_log_state g set pruned_through = greatest(g.pruned_through, v_part) where g.id;
  return pg_catalog.jsonb_build_object('cutoff', v_part::text, 'deleted', v_deleted, 'folded', v_folded, 'more', v_part < v_cut);
end $$;

-- What hangs on the log's mark: the kept labels, the memos, the old drift rows and the jobs' run history. Returns the
-- number of runs removed from that history. Its size is the caches', not the log's (docs/catalogue-night-jobs.ar.md, 8).
create function naturecare_private.catalogue_prune_rest(p_keep interval) returns bigint
language plpgsql volatile security definer set search_path = '' as $$
declare
  v_jobs bigint := 0; v_mark xid8; v_nb integer; v_sizes text[];
begin
  -- Lock 1 again (each part is its own transaction), as catalogue_prune_log takes it.
  perform naturecare_private.catalogue_night_lock_timeout('catalogue_prune_lock_timeout', interval '10 minutes');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-prune', 0));
  select g.pruned_through into v_mark from naturecare_private.catalogue_log_state g where g.id;
  -- Rows that a sync may hold: each is taken only when it can be locked at once (SKIP LOCKED). A row left
  -- behind is safe and is not lost work: the mark written before already makes it invalid for every reader (a kept label
  -- older than pruned_through is stale, a memo row older than it is never read), its holder replaces it, and the next
  -- prune takes whatever is still old.
  -- A cached label older than the log can no longer be checked: it is computed again when asked. Its row stays (a
  -- device may hold that label, 20261222103500).
  update naturecare_private.catalogue_label_cache m set snap = null
  where m.product_id in (select k.product_id from naturecare_private.catalogue_label_cache k
    where pg_catalog.pg_snapshot_xmin(k.snap) < v_mark order by k.product_id for update skip locked);
  -- Memos of the pruned window: the wide patches are keyed by their change, the other memos by their snapshot. The
  -- latest wide patch of each audience and page is kept: it is the base the next one is compared with. The pages no
  -- viewer reads again go too (review finding wide-geo-memo-9): those of a page count the catalogue no longer has, and
  -- those of a team that closed or is gone (the storefront's base audience stays).
  v_nb := naturecare_private.catalogue_pages((select count(*) from naturecare_private.catalogue_base_fams()));
  delete from naturecare_private.catalogue_team_patches t
  where (t.aud, t.mkey, t.nb, t.bucket) in (select x.aud, x.mkey, x.nb, x.bucket from naturecare_private.catalogue_team_patches x
    where (x.at < pg_catalog.now() - p_keep
        and exists (select 1 from naturecare_private.catalogue_team_patches n where n.aud = x.aud and n.nb = x.nb and n.bucket = x.bucket
          and (pg_catalog.left(n.mkey, 2) = 's|') = (pg_catalog.left(x.mkey, 2) = 's|') and n.at > x.at))
      or x.nb <> v_nb
      or (x.aud <> '00000000-0000-4000-8000-00000000000b'
        and not exists (select 1 from public.sales_teams s where s.id = x.aud and s.active))
    for update of x skip locked);
  delete from naturecare_private.catalogue_drift d where d.at < pg_catalog.now() - interval '90 days';
  -- The catalogue jobs' run history, the shards' included (pg_cron keeps every run otherwise).
  if pg_catalog.to_regclass('cron.job_run_details') is not null and pg_catalog.to_regclass('cron.job') is not null then
    delete from cron.job_run_details d using cron.job j
    where j.jobid = d.jobid and (j.jobname in ('naturecare-catalogue-nightly', 'naturecare-catalogue-prune')
        or j.jobname like 'naturecare-catalogue-nightly-%')
      and d.end_time < pg_catalog.now() - p_keep;
    get diagnostics v_jobs = row_count;
  end if;
  -- Last, the memos that a sync writes again under the same key (a sync that asks for a row deleted here waits for this
  -- commit, so they come at the end): a row older than the log is never read again, so it goes. The window memo's rows
  -- past their time to live go too.
  delete from naturecare_private.catalogue_order_memo m
  where (m.maud, m.kind) in (select x.maud, x.kind from naturecare_private.catalogue_order_memo x
    where pg_catalog.pg_snapshot_xmin(x.snap) < v_mark for update skip locked);
  delete from naturecare_private.catalogue_top_memo m
  where (m.maud, m.kind) in (select x.maud, x.kind from naturecare_private.catalogue_top_memo x
    where pg_catalog.pg_snapshot_xmin(x.snap) < v_mark for update skip locked);
  delete from naturecare_private.catalogue_window_memo m
  where (m.maud, m.kind, m.fam) in (select x.maud, x.kind, x.fam from naturecare_private.catalogue_window_memo x
    where pg_catalog.pg_snapshot_xmin(x.snap) < v_mark
      or x.at < pg_catalog.now()
        - coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_window_memo_ttl', true), '')::integer, 900) * interval '1 second'
    for update skip locked);
  -- The card memo: the rows older than the log, then at most naturecare.catalogue_card_memo_total rows in all (default
  -- 40,000), the oldest evicted (owner's decision of 2026-12-20). The rows to evict are chosen first and locked after:
  -- FOR UPDATE under an OFFSET would lock the rows it keeps too.
  delete from naturecare_private.catalogue_card_memo m
  where (m.maud, m.kind, m.fam) in (select x.maud, x.kind, x.fam from naturecare_private.catalogue_card_memo x
    where pg_catalog.pg_snapshot_xmin(x.snap) < v_mark for update skip locked);
  with old as materialized (
    select x.maud, x.kind, x.fam from naturecare_private.catalogue_card_memo x
    order by x.at desc, x.maud, x.kind, x.fam
    offset coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_card_memo_total', true), '')::integer, 40000)
  )
  delete from naturecare_private.catalogue_card_memo m
  where (m.maud, m.kind, m.fam) in (select x.maud, x.kind, x.fam from naturecare_private.catalogue_card_memo x
    join old o on o.maud = x.maud and o.kind = x.kind and o.fam = x.fam for update of x skip locked);
  -- The per-audience row counts of the card memo, recounted for the audiences no sync is writing: their rows locked first,
  -- then counted by later statements, which see every row committed before the locks. A sync that is writing its rows adds
  -- them to its count itself.
  v_sizes := array(select s.maud::text || '|' || s.kind::text from (
    select z.maud, z.kind from naturecare_private.catalogue_card_memo_size z order by z.maud, z.kind for update skip locked) s);
  delete from naturecare_private.catalogue_card_memo_size z
  where z.maud::text || '|' || z.kind::text = any(v_sizes)
    and not exists (select 1 from naturecare_private.catalogue_card_memo m where m.maud = z.maud and m.kind = z.kind);
  update naturecare_private.catalogue_card_memo_size z set n = c.n
  from (select m.maud, m.kind, pg_catalog.count(*)::integer n from naturecare_private.catalogue_card_memo m group by m.maud, m.kind) c
  where z.maud = c.maud and z.kind = c.kind and z.n <> c.n and z.maud::text || '|' || z.kind::text = any(v_sizes);
  -- An audience with rows and no count (none is expected): written only under the memo's own try-lock, which its writers
  -- hold to their commit, so nobody is writing the same key.
  with missing as materialized (
    select m.maud, m.kind, pg_catalog.count(*)::integer n from naturecare_private.catalogue_card_memo m
    where not exists (select 1 from naturecare_private.catalogue_card_memo_size z where z.maud = m.maud and z.kind = m.kind)
    group by m.maud, m.kind
  )
  insert into naturecare_private.catalogue_card_memo_size (maud, kind, n)
  select x.maud, x.kind, x.n from missing x
  where pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-memo|card|' || x.maud::text || '|' || x.kind::text, 0))
  on conflict (maud, kind) do nothing;
  return v_jobs;
end $$;

-- The whole prune in one transaction, as before: for a run by hand, and for the command scheduled before this migration.
create or replace function naturecare_private.catalogue_prune(p_keep interval default interval '7 days') returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare v jsonb; v_timeout constant text := pg_catalog.current_setting('lock_timeout');
begin
  v := naturecare_private.catalogue_prune_log(p_keep, null);
  v := (v - 'more') || pg_catalog.jsonb_build_object('job_runs', naturecare_private.catalogue_prune_rest(p_keep));
  perform pg_catalog.set_config('lock_timeout', v_timeout, true);
  return v;
end $$;

-- The prune as it is scheduled: parts of the log (naturecare.catalogue_prune_rows rows, 20,000), then the rest, each in its
-- own transaction, until the tick's budget is over. Its row in catalogue_reconcile_runs is shard -1 (0 shards), which no
-- night reads: a tick after the day's prune has ended does nothing.
create procedure naturecare_private.catalogue_prune_tick(p_keep interval default interval '7 days')
language plpgsql as $$
declare
  v_until timestamptz := pg_catalog.statement_timestamp()
    + naturecare_private.catalogue_night_limit('catalogue_night_budget', interval '55 seconds', 2);
  v_day timestamptz := pg_catalog.date_trunc('day', pg_catalog.now(), 'UTC');
  v_rows integer := coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_prune_rows', true), '')::integer, 20000);
  v_more boolean := true; v_did boolean := false;
begin
  if exists (select 1 from naturecare_private.catalogue_reconcile_runs u where u.shard = -1 and u.finished_at >= v_day)
    or not naturecare_private.catalogue_night_mine(-1) then return; end if;
  insert into naturecare_private.catalogue_reconcile_runs as u (shard, shards, started_at, beat_at, finished_at)
  values (-1, 0, pg_catalog.clock_timestamp(), pg_catalog.clock_timestamp(), null)
  on conflict (shard) do update set beat_at = excluded.beat_at, finished_at = null,
    started_at = case when u.started_at >= v_day and u.finished_at is null then u.started_at else excluded.started_at end;
  commit;
  while v_more loop
    if (v_did and pg_catalog.clock_timestamp() >= v_until) or not naturecare_private.catalogue_night_mine(-1) then return; end if;
    v_more := (naturecare_private.catalogue_prune_log(p_keep, greatest(1, v_rows)) ->> 'more')::boolean;
    v_did := true;
    commit;
  end loop;
  if pg_catalog.clock_timestamp() >= v_until or not naturecare_private.catalogue_night_mine(-1) then return; end if;
  perform naturecare_private.catalogue_prune_rest(p_keep);
  update naturecare_private.catalogue_reconcile_runs u set beat_at = pg_catalog.clock_timestamp(), finished_at = pg_catalog.clock_timestamp()
  where u.shard = -1;
  commit;
end $$;

-- The labels (§9.4), as before, under the order above.
create or replace function naturecare_private.catalogue_reconcile_labels() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  zero constant uuid := '00000000-0000-0000-0000-000000000000';
  v_now pg_snapshot := pg_catalog.pg_current_snapshot();
  v_t timestamptz := pg_catalog.now();
  v_state naturecare_private.catalogue_reconcile_state; v_all boolean := true; v_keys uuid[] := '{}'; v_drift integer := 0;
  v_map jsonb; v_end pg_snapshot;
begin
  -- Every label is computed here anyway: it is kept too, with this statement's snapshot, so the cache is never older
  -- than the last night. The prune then never cuts below a kept label (its cutoff), and the first
  -- download of the morning reads the cache instead of computing every label in the viewer's call, which took more
  -- than the 8 s timeout with a day's open reservations on 5,200 products (review finding). A newer label (a sync
  -- that computed one meanwhile) is never replaced.
  -- Locks 1, 2 and 3 of the order above: no prune runs beside this (its label rows, its mark and its folds), no sync
  -- keeps a first label meanwhile (20261222103500), and then every kept label's row.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-prune', 0));
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('naturecare.catalogue_label_cache'));
  -- Every kept label's row, in id order, before the labels are read (review finding of 2026-12-21): a sync keeping
  -- a stale label holds its row until it commits, and its flip (`L`) went to its viewer. The statement below starts
  -- after that commit, so `old` is the label it actually replaces and a change of it is logged as a flip. (Reading
  -- `old` under a snapshot taken before the sync committed, the night replaced the sync's label with no `L` row, and
  -- the viewer kept it for good.) No sync waits on these rows meanwhile: the syncs and the lap take rows FOR UPDATE SKIP
  -- LOCKED and the cache's lock without waiting (20261222103500); a held stale label is answered from the cache and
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
      -- The mark in this statement's snapshot, with the log and the folds (read earlier, a prune between hid folded rows).
      where pg_catalog.pg_snapshot_xmin(v_state.snap) < (select g.pruned_through from naturecare_private.catalogue_log_state g)
        and k.max_xid >= pg_catalog.pg_snapshot_xmin(v_state.snap)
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
  delete from naturecare_private.catalogue_label_fingerprints f where not v_map ? f.product_id::text;
  insert into naturecare_private.catalogue_label_fingerprints as f (product_id, fp)
  select e.key::uuid, e.value #>> '{}' from pg_catalog.jsonb_each(v_map) e
  on conflict (product_id) do update set fp = excluded.fp where f.fp <> excluded.fp;
  insert into naturecare_private.catalogue_reconcile_state(kind, aud, snap, at) values ('L', zero, v_now, v_t)
  on conflict (kind, aud) do update set snap = excluded.snap, at = excluded.at;
  return v_drift;
end $$;

-- One audience of the night (20261222104000), now tried up to three times when another session was in the way.
create or replace function naturecare_private.catalogue_reconcile_step(p_kind "char", p_team uuid, p_after timestamptz, p_shard integer)
returns boolean
language plpgsql volatile set search_path = '' as $$
begin
  perform naturecare_private.catalogue_night_lock_timeout('catalogue_night_lock_timeout', interval '60 seconds');
  if not pg_catalog.pg_try_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-reconcile|' || p_kind::text || '|' || p_team::text, 0))
    or exists (select 1 from naturecare_private.catalogue_reconcile_state s where s.kind = p_kind and s.aud = p_team and s.at >= p_after) then
    return false;
  end if;
  for i in 1..3 loop
    begin
      perform naturecare_private.catalogue_reconcile_audience(p_kind, p_team);
      return true;
    exception when deadlock_detected or lock_not_available or serialization_failure then
      -- Another session was in the way: its locks and this attempt's are gone, so the audience is done now rather than
      -- left to the next night. The third time it is logged below.
      if i = 3 then raise; end if;
    end;
    perform pg_catalog.pg_sleep(i * 0.2);
  end loop;
  return false;
exception when others then
  insert into naturecare_private.catalogue_drift(aud, lane, detail)
  values (p_team, 'error', pg_catalog.jsonb_build_object('kind', p_kind, 'shard', p_shard, 'state', sqlstate, 'message', sqlerrm));
  return false;
end $$;

-- One audience's ranking of the night (20261222100000 computes it, for one audience or for all), in the caller's transaction:
-- all of it or nothing, under the rankings' lock, unless it was built since p_after. Tried up to three times when another
-- session was in the way (the other parts take the same lock). An error is logged as an `error` drift row (step `ranks`)
-- and that audience keeps the last ranking, so that one team never stops the night.
create function naturecare_private.catalogue_night_rank(p_aud uuid, p_after timestamptz) returns boolean
language plpgsql volatile set search_path = '' as $$
begin
  perform naturecare_private.catalogue_night_lock_timeout('catalogue_night_lock_timeout', interval '60 seconds');
  for i in 1..3 loop
    begin
      perform pg_catalog.pg_advisory_xact_lock(61375, 1);
      if exists (select 1 from naturecare_private.catalogue_rank_state r where r.aud = p_aud and r.built_at >= p_after) then return false; end if;
      perform naturecare_private.refresh_catalogue_ranks(p_aud);
      return true;
    exception when deadlock_detected or lock_not_available or serialization_failure then
      if i = 3 then raise; end if;
    end;
    perform pg_catalog.pg_sleep(i * 0.2);
  end loop;
  return false;
exception when others then
  insert into naturecare_private.catalogue_drift(aud, lane, detail)
  values (p_aud, 'error', pg_catalog.jsonb_build_object('step', 'ranks', 'state', sqlstate, 'message', sqlerrm));
  return false;
end $$;

-- The audiences of the night: each team's marketers and each team's supervisor storefront, with their shard.
create function naturecare_private.catalogue_night_audiences(p_shards integer)
returns table (kind "char", team uuid, shard integer)
language sql stable set search_path = '' as $$
  select x.kind, x.team, (pg_catalog.hashtext(x.team::text) & 2147483647) % p_shards from (
    select 'm'::"char" kind, t.id team from public.sales_teams t
    where t.active and exists (select 1 from public.marketer_memberships m where m.team_id = t.id and m.status = 'approved')
    union all
    select 's'::"char", t.id from public.sales_teams t where t.active and t.supervisor_auth_id is not null) x
$$;

-- The end of the night, in one transaction, by shard 0 once the other shards are done: this night's audiences left by the
-- other shards, the gone audiences, the labels and the reconciled snapshot. False, with an `error` drift row (step
-- `end-lock` when lock 1 was not free in time, `end` after it), when something stopped it: nothing of it is kept, and the
-- caller tries again.
create function naturecare_private.catalogue_reconcile_end(p_start timestamptz, p_shards integer, p_try integer) returns boolean
language plpgsql volatile set search_path = '' as $$
declare
  base constant uuid := '00000000-0000-4000-8000-00000000000b';
  v_missing integer; v_shards integer[]; v_step text := 'end-lock';
begin
  -- Lock 1, before anything is held: a prune (or another run's end) finishes first, and it waits for nobody. The timeout
  -- covers this wait too (review finding of 2026-12-22): a transaction left open after a prune run by hand kept the night
  -- waiting for ever, with nothing recorded. Now the try ends as `end-lock` and the caller tries again.
  perform naturecare_private.catalogue_night_lock_timeout('catalogue_night_lock_timeout', interval '60 seconds');
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-prune', 0));
  v_step := 'end';
  -- This night's: the audiences not reconciled since it began, of the other shards that did not finish it, kept for the
  -- next night and reported. A shard that finished left nothing, whenever this one ends (review finding of 2026-12-22: a
  -- night finished in the morning counted the others' finished work as undone).
  with m as materialized (
    select a.kind, a.team, a.shard from naturecare_private.catalogue_night_audiences(p_shards) a
    where a.shard <> 0
      and not exists (select 1 from naturecare_private.catalogue_reconcile_runs u
        where u.shard = a.shard and u.shards = p_shards and u.finished_at >= p_start)
      and not exists (select 1 from naturecare_private.catalogue_reconcile_state s
        where s.kind = a.kind and s.aud = a.team and s.at >= p_start)
  ), kept as (
    insert into naturecare_private.catalogue_reconcile_overdue(kind, aud, since)
    select m.kind, m.team, pg_catalog.clock_timestamp() from m on conflict (kind, aud) do nothing
  )
  select pg_catalog.count(*)::integer, pg_catalog.array_agg(distinct m.shard order by m.shard) into v_missing, v_shards from m;
  if v_missing > 0 then
    insert into naturecare_private.catalogue_drift(lane, detail)
    values ('shard', pg_catalog.jsonb_build_object('shards', p_shards, 'missing', v_shards, 'audiences', v_missing));
  end if;
  -- Audiences that are gone (team removed or closed), and the rankings of the removed ones.
  delete from naturecare_private.catalogue_fingerprints f
  where not exists (select 1 from public.sales_teams t where t.id = f.aud and t.active);
  delete from naturecare_private.catalogue_reconcile_state s
  where s.kind <> 'L' and not exists (select 1 from public.sales_teams t where t.id = s.aud and t.active);
  delete from naturecare_private.catalogue_reconcile_overdue o
  where not exists (select 1 from public.sales_teams t where t.id = o.aud and t.active);
  delete from naturecare_private.catalogue_ranks r
  where r.aud <> base and not exists (select 1 from public.sales_teams t where t.id = r.aud);
  delete from naturecare_private.catalogue_rank_state r
  where r.aud <> base and not exists (select 1 from public.sales_teams t where t.id = r.aud);
  perform naturecare_private.catalogue_reconcile_labels();
  update naturecare_private.catalogue_log_state g
  set reconciled_snapshot = pg_catalog.pg_current_snapshot(), reconciled_at = pg_catalog.now() where g.id;
  update naturecare_private.catalogue_reconcile_runs u set beat_at = pg_catalog.clock_timestamp(), finished_at = pg_catalog.clock_timestamp()
  where u.shard = 0;
  return true;
exception when others then
  insert into naturecare_private.catalogue_drift(lane, detail)
  values ('error', pg_catalog.jsonb_build_object('step', v_step, 'try', p_try, 'state', sqlstate, 'message', sqlerrm));
  return false;
end $$;

-- One bounded run of one shard of the night (§9.4), from where the last one stopped: the rankings (p_ranks), the shard's
-- audiences, then, for shard 0, the wait for the others, last night's overdue audiences and the end. Every step is its own
-- transaction, taken only while the budget lasts (at least one), under the shard's lock. p_again: a night that has ended is
-- started anew instead of left alone. A procedure without SET or SECURITY DEFINER, so that it may commit.
create procedure naturecare_private.catalogue_night_run(p_shard integer, p_shards integer, p_ranks boolean, p_again boolean)
language plpgsql as $$
declare
  base constant uuid := '00000000-0000-4000-8000-00000000000b';
  -- Counted from the client's statement, as the server's limit is: the commits below do not move it.
  v_until timestamptz := pg_catalog.statement_timestamp()
    + naturecare_private.catalogue_night_limit('catalogue_night_budget', interval '55 seconds', 2);
  v_day timestamptz := pg_catalog.date_trunc('day', pg_catalog.now(), 'UTC');
  v_wait interval := coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_shard_wait', true), '')::interval, interval '30 minutes');
  v_grace interval := coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_shard_grace', true), '')::interval, interval '5 minutes');
  v_tries integer := greatest(1, coalesce(nullif(pg_catalog.current_setting('naturecare.catalogue_night_end_tries', true), '')::integer, 10));
  v_run naturecare_private.catalogue_reconcile_runs;
  v_start timestamptz; v_beat timestamptz; v_did boolean := false; v_ended boolean;
  r record;
begin
  if p_shards < 1 or p_shard < 0 or p_shard >= p_shards then raise exception 'shard % of %', p_shard, p_shards; end if;
  select * into v_run from naturecare_private.catalogue_reconcile_runs u where u.shard = p_shard;
  if not p_again and v_run.shards = p_shards and v_run.started_at >= v_day and v_run.finished_at is not null then return; end if;
  if not naturecare_private.catalogue_night_mine(p_shard) then return; end if;
  -- Which night: the one this shard began today and did not finish (by hand, p_again, only within three hours of its start);
  -- else the one another shard began today; else a new one. One at a time, so that the shards of a night share its start.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('naturecare-catalogue-night', 0));
  select * into v_run from naturecare_private.catalogue_reconcile_runs u where u.shard = p_shard;
  if v_run.shards = p_shards and v_run.finished_at is null and v_run.started_at >= v_day
    and (not p_again or v_run.started_at >= pg_catalog.now() - interval '3 hours') then
    v_start := v_run.started_at;
  else
    select pg_catalog.max(u.started_at) into v_start from naturecare_private.catalogue_reconcile_runs u
    where u.shard >= 0 and u.shard <> p_shard and u.shards = p_shards and u.started_at >= v_day
      and u.started_at > coalesce(v_run.started_at, '-infinity');
    v_start := coalesce(v_start, pg_catalog.clock_timestamp());
  end if;
  insert into naturecare_private.catalogue_reconcile_runs as u (shard, shards, started_at, beat_at, finished_at)
  values (p_shard, p_shards, v_start, pg_catalog.clock_timestamp(), null)
  on conflict (shard) do update set shards = excluded.shards, started_at = excluded.started_at, finished_at = null,
    beat_at = case when u.started_at = excluded.started_at and u.shard = 0 then u.beat_at else excluded.beat_at end;
  commit;

  -- The rankings: BASE first (every supervisor storefront reads it), then this shard's teams. Shard 0 then does the ones
  -- left by the others, so that a shard whose job never runs leaves no team with an old ranking.
  if p_ranks then
    for r in
      select x.aud from (select base aud, p_shard shard union all
          select t.id, (pg_catalog.hashtext(t.id::text) & 2147483647) % p_shards from public.sales_teams t) x
        left join naturecare_private.catalogue_rank_state k on k.aud = x.aud
      where (x.shard = p_shard or p_shard = 0) and (k.built_at is null or k.built_at < v_start)
        and not exists (select 1 from naturecare_private.catalogue_drift d
          where d.at >= v_start and d.lane = 'error' and d.aud = x.aud and d.detail ->> 'step' = 'ranks' and d.detail ->> 'state' <> '55P03')
      order by x.aud <> base, x.shard <> p_shard, x.aud
    loop
      if (v_did and pg_catalog.clock_timestamp() >= v_until) or not naturecare_private.catalogue_night_mine(p_shard) then return; end if;
      perform naturecare_private.catalogue_night_rank(r.aud, v_start);
      v_did := true;
      update naturecare_private.catalogue_reconcile_runs u set beat_at = pg_catalog.clock_timestamp() where u.shard = p_shard;
      commit;
    end loop;
  end if;

  -- This shard's audiences not done tonight, the ones waiting longest first: a night that had no time for all of them does
  -- not leave the same ones out again. One that failed tonight is logged and left to the next night.
  for r in
    select a.kind, a.team from naturecare_private.catalogue_night_audiences(p_shards) a
      left join naturecare_private.catalogue_reconcile_state s on s.kind = a.kind and s.aud = a.team
    where a.shard = p_shard and (s.at is null or s.at < v_start)
      and not exists (select 1 from naturecare_private.catalogue_drift d
        where d.at >= v_start and d.lane = 'error' and d.aud = a.team and d.detail ->> 'kind' = a.kind::text)
    order by s.at nulls first, a.kind, a.team
  loop
    if (v_did and pg_catalog.clock_timestamp() >= v_until) or not naturecare_private.catalogue_night_mine(p_shard) then return; end if;
    perform naturecare_private.catalogue_reconcile_step(r.kind, r.team, v_start, p_shard);
    v_did := true;
    update naturecare_private.catalogue_reconcile_runs u set beat_at = pg_catalog.clock_timestamp() where u.shard = p_shard;
    commit;
  end loop;
  if not naturecare_private.catalogue_night_mine(p_shard) then return; end if;
  if p_shard <> 0 then
    update naturecare_private.catalogue_reconcile_runs u set beat_at = pg_catalog.clock_timestamp(), finished_at = pg_catalog.clock_timestamp()
    where u.shard = p_shard;
    commit;
    return;
  end if;

  -- The other shards, for at most v_wait since this one's last step: each one still running (progress in the last five
  -- minutes), and each one not started tonight yet while within naturecare.catalogue_shard_grace (default 5 minutes) of the
  -- night's start: without the grace a small fleet's shard 0 found last night's rows, reported them missing and ended the
  -- night before them (review finding of 2026-12-21). The wait is cut by the budget like any step and goes on in the next.
  select u.beat_at into v_beat from naturecare_private.catalogue_reconcile_runs u where u.shard = 0;
  while exists (select 1 from pg_catalog.generate_series(1, p_shards - 1) i
      left join naturecare_private.catalogue_reconcile_runs u on u.shard = i and u.shards = p_shards and u.started_at >= v_start
      where (u.shard is null and pg_catalog.clock_timestamp() < v_start + v_grace)
        or (u.finished_at is null and u.beat_at > pg_catalog.clock_timestamp() - interval '5 minutes'))
    and pg_catalog.clock_timestamp() < v_beat + v_wait loop
    if pg_catalog.clock_timestamp() >= v_until then return; end if;
    commit;
    if not naturecare_private.catalogue_night_mine(0) then return; end if;
    perform pg_catalog.pg_sleep(least(1, greatest(0.01, extract(epoch from v_until - pg_catalog.clock_timestamp()))));
  end loop;
  commit;
  -- Last night's overdue audiences not reconciled since they were marked.
  for r in select o.kind, o.aud, o.since from naturecare_private.catalogue_reconcile_overdue o order by 1, 2 loop
    if (v_did and pg_catalog.clock_timestamp() >= v_until) or not naturecare_private.catalogue_night_mine(0) then return; end if;
    perform naturecare_private.catalogue_reconcile_step(r.kind, r.aud, r.since, p_shard);
    v_did := true;
    delete from naturecare_private.catalogue_reconcile_overdue o where o.kind = r.kind and o.aud = r.aud;
    commit;
  end loop;
  -- The end of the night, one transaction. What stops it (a request holding a label's row, or somebody holding lock 1, past
  -- the lock timeout) is logged and it is tried again, up to naturecare.catalogue_night_end_tries times (default 10) while
  -- the budget lasts; then this run fails, so that pg_cron records it, and the next one tries again.
  if v_did and pg_catalog.clock_timestamp() >= v_until then return; end if;
  for i in 1..v_tries loop
    if not naturecare_private.catalogue_night_mine(0) then return; end if;
    v_ended := naturecare_private.catalogue_reconcile_end(v_start, p_shards, i);
    commit;
    exit when v_ended;
    if i = v_tries or pg_catalog.clock_timestamp() >= v_until then
      raise exception 'the end of the night failed % times (catalogue_drift, lane error)', i using errcode = '55000';
    end if;
    perform pg_catalog.pg_sleep(least(i, 5, greatest(0.01, extract(epoch from v_until - pg_catalog.clock_timestamp()))));
  end loop;
end $$;

-- What is scheduled: one short run of the night, which does nothing once tonight's part has ended.
create procedure naturecare_private.catalogue_night_tick(p_shard integer, p_shards integer)
language plpgsql as $$
begin
  call naturecare_private.catalogue_night_run(p_shard, p_shards, true, false);
end $$;

-- §9.4, as 20261222104000 describes them, now bounded like a tick. By hand: a shard without its rankings (with p_aud, only
-- that team's audiences, or every supervisor storefront for BASE, in one unbounded run as before), and shard 0 with them. A
-- night that ended is started anew; one that did not is continued within three hours of its start, so the same line is run
-- again until it has ended.
create or replace procedure naturecare_private.catalogue_reconcile(p_aud uuid default null, p_shard integer default 0, p_shards integer default 1)
language plpgsql as $$
declare
  base constant uuid := '00000000-0000-4000-8000-00000000000b';
  v_start timestamptz := pg_catalog.clock_timestamp();
  r record;
begin
  if p_shards < 1 or p_shard < 0 or p_shard >= p_shards then raise exception 'shard % of %', p_shard, p_shards; end if;
  if p_aud is null then call naturecare_private.catalogue_night_run(p_shard, p_shards, false, true); return; end if;
  for r in select a.kind, a.team from naturecare_private.catalogue_night_audiences(p_shards) a
    where a.shard = p_shard and (p_aud = a.team or (p_aud = base and a.kind = 's')) order by 1, 2
  loop
    perform naturecare_private.catalogue_reconcile_step(r.kind, r.team, v_start, p_shard);
    commit;
  end loop;
end $$;
create or replace procedure naturecare_private.catalogue_nightly(p_shards integer default 1)
language plpgsql as $$
begin
  call naturecare_private.catalogue_night_run(0, p_shards, true, true);
end $$;

-- The jobs (20261222104500), with the ticks: each of the p_shards parts every minute from 03:30 to 04:14 in Damascus
-- (00:30 to 01:14 UTC; two jobs a part, since one schedule cannot cross the hour), and the prune every minute from 04:20 to
-- 04:29. pg_cron starts a job's next run only after the last one ended, and a part's second job finds its lock taken while
-- the first still runs. The runs after a part has ended read one row. Any job of the old schedule is replaced by name.
-- Called by the owner's opt-in only, as before: this migration does not call it.
create or replace function naturecare_private.catalogue_jobs_schedule(p_shards integer default 2) returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare v_job text; v_call text;
begin
  if pg_catalog.to_regprocedure('cron.schedule(text,text,text)') is null then
    raise exception 'pg_cron is not available' using errcode = '55000';
  end if;
  if p_shards is null or p_shards < 1 or p_shards > 16 then raise exception 'shards: % (1 to 16)', p_shards; end if;
  perform naturecare_private.catalogue_jobs_unschedule();
  for i in 0 .. p_shards - 1 loop
    v_job := 'naturecare-catalogue-nightly' || case when i = 0 then '' else '-' || i::text end;
    v_call := 'call naturecare_private.catalogue_night_tick(' || i::text || ', ' || p_shards::text || ')';
    perform cron.schedule(v_job, '30-59 0 * * *', v_call);
    perform cron.schedule('naturecare-catalogue-nightly-' || i::text || '-late', '0-14 1 * * *', v_call);
  end loop;
  perform cron.schedule('naturecare-catalogue-prune', '20-29 1 * * *', 'call naturecare_private.catalogue_prune_tick()');
  return 2 * p_shards + 1;
end $$;

revoke all on function naturecare_private.catalogue_night_limit(text, interval, integer),
  naturecare_private.catalogue_night_lock_timeout(text, interval), naturecare_private.catalogue_night_mine(integer),
  naturecare_private.catalogue_prune_log(interval, integer), naturecare_private.catalogue_prune_rest(interval),
  naturecare_private.catalogue_night_rank(uuid, timestamptz), naturecare_private.catalogue_night_audiences(integer),
  naturecare_private.catalogue_reconcile_end(timestamptz, integer, integer) from public, anon, authenticated;
revoke all on procedure naturecare_private.catalogue_prune_tick(interval),
  naturecare_private.catalogue_night_run(integer, integer, boolean, boolean),
  naturecare_private.catalogue_night_tick(integer, integer) from public, anon, authenticated;
