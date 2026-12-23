// The night jobs of the change-only catalogue (catalogue-delta spec §9, §20.5) on a local PostgreSQL 17 cluster kept by
// the load model (scripts/perf/catalogue-delta-load.cjs --keep <dir>), after its load day. Synthetic data only: it
// connects to the Unix socket of <dir> and nothing else. Never run it against production or preview.
//
//   node scripts/perf/catalogue-delta-night.cjs --dir /var/tmp/nc-delta-load-5200 [--out <json>] [--steady] [--shards N] [--schedule [--stagger-s 60]]
//
// The cluster must be running (as root: runuser -u postgres -- pg_ctl -D <dir>/data -l <dir>/server.log start).
//
// In the order the jobs run, as the owner, with no statement timeout and with the night's budget lifted, so that one call does
// a whole part: the time of the work itself. As scheduled since 20261223230500 (short runs under the server's 2 minutes),
// the night is measured by scripts/perf/catalogue-night-live.cjs --phase night.
// 1. The week: every log row of the load day is moved back 8 days, then one product changes "yesterday" (so the
//    prune's cutoff stops at that change, as it does after a real week, instead of passing every row).
// 2. The night as the owner's schedule runs it (catalogue_jobs_schedule(N)): refresh_catalogue_ranks, then the procedure
//    itself, `call catalogue_reconcile(null, i, N)` in N sessions side by side (review finding night-perf-5: the harness
//    no longer re-implements the shards). Shard 0 waits for the others and ends the night (overdue audiences, gone
//    audiences, catalogue_reconcile_labels, which also keeps every label in the cache). Each audience's time is read
//    from its run's start (catalogue_reconcile_state.at, one transaction each); `audiences_over_8s` counts those longer
//    than the 8 s an authenticated call would get (this harness has no limit, so nothing is aborted).
//    With --schedule, the night starts as catalogue_jobs_schedule(N) starts it: `call catalogue_nightly(N)` (the ranks,
//    then shard 0) at once, and shards 1..N-1 --stagger-s seconds later (60: their jobs run at 00:31, shard 0's at 00:30).
//    total_min is then the whole night from 00:30 (ranks included); reconcile_min is from shard 0's reconcile start.
// 3. The prune (catalogue_prune).
// 4. The morning: a first download (every page) of a marketer and a supervisor as `authenticated` under the production
//    statement timeout of 8 s, and catalogue_labels(null) timed as the owner.
// With --steady, 50 products change after the night and the reconciler runs once more (the steady state).
const { Client } = require('pg');
const fs = require('node:fs');
const crypto = require('node:crypto');

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : 'true']);
  return acc;
}, []));
if (!args.dir) throw new Error('--dir <the load model cluster>');
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const md5 = (t) => crypto.createHash('md5').update(t).digest('hex');
const u = (t) => md5(t).replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
const stats = (xs) => { const s = [...xs].sort((a, b) => a - b);
  return { mean: s.reduce((a, b) => a + b, 0) / s.length, p50: s[Math.floor(s.length / 2)], p95: s[Math.floor(s.length * 0.95)], max: s[s.length - 1] }; };

(async () => {
  const c = new Client({ host: args.dir, port: 5432, user: 'postgres', database: 'catalogue_load' });
  await c.connect();
  await c.query("set statement_timeout = 0; set naturecare.catalogue_night_budget = '6 hours'");
  const timed = async (sql, params = []) => { const t = performance.now(); const r = await c.query(sql, params); return { ms: performance.now() - t, row: r.rows[0] }; };
  const out = { skus: Number((await c.query('select count(*) n from public.products')).rows[0].n),
    open_reservations: Number((await c.query('select count(*) n from public.stock_reservations')).rows[0].n) };

  // 1. The week.
  await c.query("update naturecare_private.catalogue_changes set at = at - interval '8 days'");
  await c.query("update public.products set description = description || ' ' where id = (select id from public.products order by id limit 1)");

  // 2. The night.
  const scheduled = Boolean(args.schedule);
  const staggerMs = Number(args['stagger-s'] ?? 60) * 1000;
  if (!scheduled) {
    const ranks = await timed('select naturecare_private.refresh_catalogue_ranks() n');
    out.ranks = { ms: ranks.ms, over_8s: ranks.ms > 8000 };
    log('ranks', JSON.stringify(out.ranks));
  }
  const audiences = (await c.query(`
    select 'm'::text kind, t.id team from public.sales_teams t
    where t.active and exists (select 1 from public.marketer_memberships m where m.team_id = t.id and m.status = 'approved')
    union all select 's', t.id from public.sales_teams t where t.active and t.supervisor_auth_id is not null order by 1, 2`)).rows;
  // --shards N: N sessions side by side, one per shard job, each running the procedure.
  const shards = Math.max(1, Number(args.shards || 1));
  const conns = [c];
  for (let i = 1; i < shards; i += 1) { const x = new Client({ host: args.dir, port: 5432, user: 'postgres', database: 'catalogue_load' }); await x.connect(); await x.query("set statement_timeout = 0; set naturecare.catalogue_night_budget = '6 hours'"); conns.push(x); }
  const reconcile = async (name) => {
    const drift0 = Number((await c.query('select coalesce(max(id), 0) n from naturecare_private.catalogue_drift')).rows[0].n);
    const since = (await c.query('select clock_timestamp() t')).rows[0].t;
    const t0 = performance.now();
    // Without --schedule: shard 0 last, a moment after the others; it returns once the night is over. With --schedule
    // (first night only): shard 0 runs catalogue_nightly (ranks, then its shard) at once, the others staggerMs later.
    const asScheduled = scheduled && name === 'night';
    await Promise.all(conns.map(async (cx, i) => {
      if (asScheduled) {
        if (i === 0) return cx.query('call naturecare_private.catalogue_nightly($1)', [shards]);
        await new Promise((r) => setTimeout(r, staggerMs));
      } else if (i === 0 && shards > 1) await new Promise((r) => setTimeout(r, 500));
      await cx.query('call naturecare_private.catalogue_reconcile(null, $1, $2)', [i, shards]);
    }));
    const total = performance.now() - t0;
    const starts = Object.fromEntries((await c.query('select shard, started_at from naturecare_private.catalogue_reconcile_runs')).rows
      .map((r) => [r.shard, r.started_at]));
    // Each audience's time: from its run's start to the next run's start in the same shard (the last one of each shard
    // to that shard's finish; shard 0's to the start of the labels).
    const rows = (await c.query(`select s.kind, s.aud, s.at, (hashtext(s.aud::text) & 2147483647) % $1 shard
      from naturecare_private.catalogue_reconcile_state s where s.at >= $2 order by shard, s.at`, [shards, since])).rows;
    const ends = Object.fromEntries((await c.query('select shard, finished_at from naturecare_private.catalogue_reconcile_runs')).rows
      .map((r) => [r.shard, r.finished_at]));
    const per = [];
    let labelsAt = null;
    for (let k = 0; k < rows.length; k += 1) {
      const r = rows[k];
      if (r.kind === 'L') { labelsAt = r.at; continue; }
      const next = rows.slice(k + 1).find((x) => x.kind !== 'L' && Number(x.shard) === Number(r.shard));
      const end = next ? next.at : (Number(r.shard) === 0 ? null : ends[Number(r.shard)]);
      if (end) per.push(new Date(end) - new Date(r.at));
    }
    const drift = (await c.query(`select lane, count(*)::int n from naturecare_private.catalogue_drift where id > $1 group by 1`, [drift0])).rows;
    const res = { run: name, shards, audiences: audiences.length, reconciled: rows.filter((r) => r.kind !== 'L').length,
      total_min: total / 60000, per_audience_ms: per.length ? stats(per) : null, audiences_over_8s: per.filter((x) => x > 8000).length,
      drift: Object.fromEntries(drift.map((d) => [d.lane, d.n])),
      labels_and_end_ms: labelsAt && ends[0] ? new Date(ends[0]) - new Date(labelsAt) : null };
    if (asScheduled) {
      const ranksMs = new Date(starts[0]) - new Date(since);
      out.ranks = { ms: ranksMs, over_8s: ranksMs > 8000, in_nightly: true };
      Object.assign(res, { scheduled: true, stagger_s: staggerMs / 1000, reconcile_min: (new Date(ends[0]) - new Date(starts[0])) / 60000,
        shard_started_s: Object.fromEntries(Object.entries(starts).map(([k, v]) => [k, (new Date(v) - new Date(since)) / 1000])),
        shard_finished_s: Object.fromEntries(Object.entries(ends).map(([k, v]) => [k, v ? (new Date(v) - new Date(since)) / 1000 : null])) });
    }
    log('reconcile', JSON.stringify(res));
    return res;
  };
  out.reconcile = await reconcile('night');

  // 3. The prune.
  const rowsBefore = Number((await c.query('select count(*) n from naturecare_private.catalogue_changes')).rows[0].n);
  const prune = await timed('select naturecare_private.catalogue_prune() r');
  out.prune = { ms: prune.ms, log_rows_before: rowsBefore, result: prune.row.r };
  out.stale_labels_after_prune = Number((await c.query(`select count(*) n from naturecare_private.catalogue_label_cache k
    where k.snap is null or pg_snapshot_xmin(k.snap) < (select s.pruned_through from naturecare_private.catalogue_log_state s)`)).rows[0].n);
  log('prune', JSON.stringify(out.prune), 'stale labels', out.stale_labels_after_prune);

  // 4. The morning: first downloads under the 8 s timeout, and every label computed as the owner.
  const first = async (claims, rpc) => {
    const pages = []; let page = null; let error = null;
    do {
      await c.query("begin; set local role authenticated; set local statement_timeout = '8s'");
      await c.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
      const t = performance.now();
      try {
        const r = (await c.query(`select ${rpc}(null, $1) r`, [page])).rows[0].r;
        pages.push(performance.now() - t); page = r.page || null;
        await c.query('commit');
      } catch (e) { error = `${e.code} ${e.message}`; await c.query('rollback'); break; }
    } while (page);
    return { pages: pages.length, total_ms: pages.reduce((a, b) => a + b, 0), max_page_ms: Math.max(0, ...pages), error };
  };
  const at = Math.floor(Date.now() / 1000) - 60;
  const claimsOf = (email, sub) => ({ email, sub, role: 'authenticated', aal: 'aal2', iat: at, session_id: sub, amr: [{ method: 'password', timestamp: at }] });
  out.first_download_marketer = await first(claimsOf('l7@load.test', u('lu7')), 'catalogue_sync');
  out.first_download_supervisor = await first(claimsOf('sup3@load.test', u('supu3')), 'supervisor_catalogue_sync');
  log('first downloads', JSON.stringify({ m: out.first_download_marketer, s: out.first_download_supervisor }));
  out.labels_all_owner_ms = (await timed('select count(*) n from naturecare_private.catalogue_labels(null)')).ms;
  log('labels(null) as owner', out.labels_all_owner_ms);

  if (args.steady) {
    await c.query("update public.products set description = description || ' ' where id in (select id from public.products order by id limit 50)");
    out.reconcile_steady = await reconcile('steady after 50 edits');
  }
  // The memos' sizes after the night (the load script reports them at the end of the day).
  out.memo_after_night = {};
  for (const t of ['catalogue_team_patches', 'catalogue_card_memo', 'catalogue_top_memo', 'catalogue_order_memo', 'catalogue_label_cache', 'catalogue_changes']) {
    const r = (await c.query(`select count(*)::int n, pg_total_relation_size('naturecare_private.${t}')::bigint b from naturecare_private.${t}`)).rows[0];
    out.memo_after_night[t] = { rows: r.n, mb: Math.round(Number(r.b) / 2 ** 20 * 10) / 10 };
  }
  log('memos after the night', JSON.stringify(out.memo_after_night));
  if (args.out) fs.writeFileSync(args.out, JSON.stringify(out, null, 1) + '\n');
  for (const x of conns.slice(1)) await x.end();
  await c.end();
})().catch((e) => { console.error(e); process.exitCode = 1; });
