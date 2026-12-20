// The night jobs of the change-only catalogue (catalogue-delta spec §9, §20.5) on a local PostgreSQL 17 cluster kept by
// the load model (scripts/perf/catalogue-delta-load.cjs --keep <dir>), after its load day. Synthetic data only: it
// connects to the Unix socket of <dir> and nothing else. Never run it against production or preview.
//
//   node scripts/perf/catalogue-delta-night.cjs --dir /var/tmp/nc-delta-load-5200 [--out <json>] [--steady] [--shards N]
//
// The cluster must be running (as root: runuser -u postgres -- pg_ctl -D <dir>/data -l <dir>/server.log start).
//
// In the order the jobs run (pg_cron, 00:30 and 01:20 UTC), as the owner, with no statement timeout (pg_cron's):
// 1. The week: every log row of the load day is moved back 8 days, then one product changes "yesterday" (so the
//    prune's cutoff stops at that change, as it does after a real week, instead of passing every row).
// 2. The night (catalogue_nightly): refresh_catalogue_ranks, then catalogue_reconcile_audience for every audience, one
//    call each as the procedure does, then catalogue_reconcile_labels (which also keeps every label in the cache).
//    Each call is timed once; `over_8s` counts the calls longer than the 8 s an authenticated call would get (pg_cron
//    has no such limit, so nothing is aborted and no aborted attempt is counted).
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
  await c.query('set statement_timeout = 0');
  const timed = async (sql, params = []) => { const t = performance.now(); const r = await c.query(sql, params); return { ms: performance.now() - t, row: r.rows[0] }; };
  const out = { skus: Number((await c.query('select count(*) n from public.products')).rows[0].n),
    open_reservations: Number((await c.query('select count(*) n from public.stock_reservations')).rows[0].n) };

  // 1. The week.
  await c.query("update naturecare_private.catalogue_changes set at = at - interval '8 days'");
  await c.query("update public.products set description = description || ' ' where id = (select id from public.products order by id limit 1)");

  // 2. The night.
  const ranks = await timed('select naturecare_private.refresh_catalogue_ranks() n');
  out.ranks = { ms: ranks.ms, over_8s: ranks.ms > 8000 };
  log('ranks', JSON.stringify(out.ranks));
  const audiences = (await c.query(`
    select 'm'::text kind, t.id team from public.sales_teams t
    where t.active and exists (select 1 from public.marketer_memberships m where m.team_id = t.id and m.status = 'approved')
    union all select 's', t.id from public.sales_teams t where t.active and t.supervisor_auth_id is not null order by 1, 2`)).rows;
  // --shards N: the night split as catalogue_reconcile(null, i, N) splits it, N sessions side by side (one job each).
  const shards = Math.max(1, Number(args.shards || 1));
  const conns = [c];
  for (let i = 1; i < shards; i += 1) { const x = new Client({ host: args.dir, port: 5432, user: 'postgres', database: 'catalogue_load' }); await x.connect(); await x.query('set statement_timeout = 0'); conns.push(x); }
  const hashes = shards > 1 ? Object.fromEntries((await c.query(`select t.id::text team, (hashtext(t.id::text) & 2147483647) % $1 s
    from public.sales_teams t`, [shards])).rows.map((r) => [r.team, Number(r.s)])) : {};
  const reconcile = async (name) => {
    const t0 = performance.now(); const per = []; let drift = 0;
    await Promise.all(conns.map(async (cx, i) => {
      for (const a of audiences) {
        if (shards > 1 && hashes[a.team] !== i) continue;
        const t = performance.now();
        const r = await cx.query('select naturecare_private.catalogue_reconcile_audience($1::"char", $2) n', [a.kind, a.team]);
        per.push(performance.now() - t); drift += Number(r.rows[0].n || 0);
      }
    }));
    const labels = await timed('select naturecare_private.catalogue_reconcile_labels() n');
    await c.query('update naturecare_private.catalogue_log_state set reconciled_snapshot = pg_catalog.pg_current_snapshot(), reconciled_at = now()');
    const res = { run: name, shards, audiences: audiences.length, total_min: (performance.now() - t0) / 60000, per_audience_ms: stats(per),
      audiences_over_8s: per.filter((x) => x > 8000).length, drift_audience_rows: drift, labels_ms: labels.ms };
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
  if (args.out) fs.writeFileSync(args.out, JSON.stringify(out, null, 1) + '\n');
  for (const x of conns.slice(1)) await x.end();
  await c.end();
})().catch((e) => { console.error(e); process.exitCode = 1; });
