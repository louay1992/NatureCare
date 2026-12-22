// The night jobs of the change-only catalogue beside live traffic, at 5,200 SKUs and 400 audiences (owner's acceptance
// request of 22 December 2026, section 3): how long the night takes, and how long an order save and a sync wait for it.
// It runs on a local PostgreSQL 17 cluster built by scripts/perf/catalogue-delta-load.cjs --build-only --keep <dir>
// (synthetic data only; the Unix socket of <dir> and nothing else). Never run it against production or preview.
//
//   node scripts/perf/catalogue-night-live.cjs --dir <dir> --phase <phase> [--shards N] [--pair a,b] [--beside i] [--seconds S] [--quiet] [--out <json>]
//
// The night is long, so it runs in phases, each one its own call; the wall times of `ranks`, of every pair of shards and
// of `end` add up to the night of two sessions side by side:
//   week      every log row moved back 8 days, then one change (as scripts/perf/catalogue-delta-night.cjs)
//   baseline  the traffic alone for --seconds (60)
//   ranks     refresh_catalogue_ranks
//   shards    `call catalogue_reconcile(null, i, N)` for both shards of --pair side by side (N even: the owner's schedule
//             runs shards 0 and 1 of 2; shards 2k and 2k+1 of N are the same work in N/2 parts); never shard 0 (use `end`)
//   end       shard 0 of N, beside shard --beside, which then ends the night (labels, reconciled snapshot)
//   prune     the prune, once as the job runs it, then --seconds of prunes that keep nothing beside the night's labels
//             step, over and over: the two jobs that used to deadlock, as close together as they can be
// Beside every phase (unless --quiet): two sellers saving orders through commerce_quote_order and commerce_submit_order,
// two marketers and two supervisors syncing, an administrator's price and stock edits, and label batches.
// Reported per phase: the wall time, the latency of an order save and of a sync answer (p50, p95, longest), the longest
// time either was seen waiting on a lock (sampled every 20 ms), errors, and PostgreSQL's deadlock count.
const { Client } = require('pg');
const fs = require('node:fs');
const crypto = require('node:crypto');

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : 'true']);
  return acc;
}, []));
if (!args.dir || !args.phase) throw new Error('--dir <cluster> --phase week|baseline|ranks|shards|end|prune');
const N = Number(args.shards || 6); const SECONDS = Number(args.seconds || 60);
const u = (t) => crypto.createHash('md5').update(t).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = (xs) => { const s = [...xs].sort((a, b) => a - b); const at = (p) => Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]);
  return s.length ? { n: s.length, p50: at(0.5), p95: at(0.95), longest: Math.round(s[s.length - 1]) } : { n: 0 }; };

(async () => {
  const all = [];
  const connect = async () => { const c = new Client({ host: args.dir, port: 5432, user: 'postgres', database: 'catalogue_load' });
    c.on('error', () => {}); await c.connect(); all.push(c); return c; };
  const adm = await connect(); const watch = await connect();
  const one = async (sql, params) => (await adm.query(sql, params)).rows[0];
  const deadlocks = async () => { await adm.query('select pg_stat_clear_snapshot()'); return Number((await one('select deadlocks n from pg_stat_database where datname = current_database()')).n); };

  if (args.phase === 'week') {
    await adm.query("update naturecare_private.catalogue_changes set at = at - interval '8 days'");
    await adm.query("update public.products set description = description || ' ' where id = (select id from public.products order by id limit 1)");
    await adm.end(); await watch.end(); return;
  }

  // ---- the traffic
  const at = Math.floor(Date.now() / 1000) - 60;
  const claims = (email, sub) => JSON.stringify({ email, sub, role: 'authenticated', aal: 'aal2', iat: at, session_id: sub, amr: [{ method: 'password', timestamp: at }] });
  const seller = (i) => claims(`l${i}@load.test`, u('lu' + i)); const supervisor = (i) => claims(`sup${i}@load.test`, u('supu' + i));
  // One call as PostgREST makes it: a transaction, the role, its 8 s, the claims.
  const call = async (c, who, sql, params) => {
    await c.query("begin; set local role authenticated; set local statement_timeout = '8s'");
    await c.query("select set_config('request.jwt.claims', $1, true)", [who]);
    const t = performance.now();
    try { const r = Object.values((await c.query(sql, params)).rows[0])[0]; await c.query('commit'); return { r, ms: performance.now() - t }; }
    catch (e) { await c.query('rollback'); e.ms = performance.now() - t; throw e; }
  };
  const orderMs = []; const syncMs = []; const errors = {}; const refused = {}; const waited = {}; const watched = new Map();
  let live = true; let saved = 0; let edits = 0;
  const failed = (who, e) => { const k = `${who} ${e.code} ${e.message}`.slice(0, 160); const to = e.code === 'P0001' ? refused : errors; to[k] = (to[k] || 0) + 1; };
  const products = (await adm.query(`select p.id, p.price from public.products p where p.family_id is null and p.active and p.app_published
    and not exists (select 1 from public.product_offers o where p.id = any(o.product_ids)) order by p.id limit 400`)).rows;
  const loops = [];
  const loop = (f, pause) => loops.push((async () => { while (live) { await f(); await sleep(pause); } })());
  if (!args.quiet) {
    for (const i of [1, 2]) {
      const c = await connect(); watched.set(c.processID, 'order'); let n = i * 1000;
      loop(async () => {
        const p = products[(n * 13) % products.length]; n += 1;
        const line = JSON.stringify([{ product_id: p.id, qty: 1, profit: 500 }]); const k = 1 + ((n * 3) % 140);
        const place = [u('prov' + (1 + (k % 14))), u('area' + k)];
        try {
          const q = await call(c, seller(i), 'select public.commerce_quote_order($1, $2, $3::jsonb)', [...place, line]);
          const s = await call(c, seller(i), 'select public.commerce_submit_order($1, $2, $3, $4, $5::jsonb, $6::jsonb)',
            [crypto.randomUUID(), q.r.revision, ...place, JSON.stringify({ name: 'load', phone: '0933000000', address: 'street 1' }), line]);
          orderMs.push(s.ms); saved += 1;
        } catch (e) { if (/submit|commerce/.test(e.where || '')) orderMs.push(e.ms); failed('order', e); }
      }, 400);
    }
    for (const [who, rpc] of [[seller(3), 'catalogue_sync'], [seller(4), 'catalogue_sync'], [supervisor(5), 'supervisor_catalogue_sync'], [supervisor(6), 'supervisor_catalogue_sync']]) {
      const c = await connect(); watched.set(c.processID, 'sync'); let cursor = null;
      loop(async () => {
        let page = null;
        try { do { const a = await call(c, who, `select public.${rpc}($1, $2)`, [cursor, page]); syncMs.push(a.ms);
          if (a.r.mode === 'wait') { await sleep(a.r.retry_ms); continue; }
          page = a.r.page || null; if (a.r.cursor) cursor = a.r.cursor; } while (page && live); } catch (e) { syncMs.push(e.ms); failed('sync', e); }
      }, 700);
    }
    const w = await connect();
    loop(async () => { try { const p = products[(edits * 7) % products.length];
      await w.query('update public.products set price = price + 1000 where id = $1', [p.id]);
      await w.query("update public.stock set qty = qty + 3 where product_id = $1", [products[(edits * 11) % products.length].id]); edits += 1; } catch (e) { failed('edit', e); } }, 2000);
    const b = await connect();
    loop(async () => { try { await b.query('select naturecare_private.catalogue_refresh_labels(200)'); } catch (e) { failed('labels', e); } }, 1000);
    // Whoever waits on a lock, and for how long without a break.
    const since = new Map();
    loop(async () => {
      const rows = (await watch.query(`select pid, wait_event_type = 'Lock' and state = 'active' l, query_start::text q,
        case when wait_event_type = 'Lock' then (select string_agg(left(a.query, 60), ' | ') from pg_stat_activity a where a.pid = any(pg_blocking_pids(s.pid))) end by
        from pg_stat_activity s where pid = any($1)`, [[...watched.keys()]])).rows;
      for (const r of rows) {
        if (!r.l) { since.delete(r.pid); continue; }
        const k = `${r.pid}|${r.q}`; const s = since.get(r.pid);
        if (!s || s.k !== k) since.set(r.pid, { k, t: performance.now() });
        const ms = Math.round(performance.now() - since.get(r.pid).t) + 20; const kind = watched.get(r.pid);
        if (!waited[kind] || waited[kind].ms < ms) waited[kind] = { ms, by: r.by };
      }
    }, 20);
    // The syncs' first downloads end before anything is measured.
    await sleep(15000); orderMs.length = 0; syncMs.length = 0; for (const k of Object.keys(waited)) delete waited[k];
  }

  // ---- the phase
  const dead0 = await deadlocks(); const out = { phase: args.phase, traffic: !args.quiet };
  const night = [await connect(), await connect()];
  const drift0 = Number((await one('select coalesce(max(id), 0) n from naturecare_private.catalogue_drift')).n);
  const t0 = performance.now(); const wall = async (f) => { const t = performance.now(); const r = await f(); return { s: Math.round((performance.now() - t) / 100) / 10, r }; };
  if (args.phase === 'baseline') await sleep(SECONDS * 1000);
  else if (args.phase === 'ranks') await night[0].query('select naturecare_private.refresh_catalogue_ranks()');
  else if (args.phase === 'shards') {
    const pair = String(args.pair).split(',').map(Number);
    if (pair.some((i) => !(i > 0 && i < N))) throw new Error('--pair a,b inside 1..N-1');
    out.shards = Object.fromEntries(await Promise.all(pair.map(async (i, k) => [i, (await wall(() => night[k].query('call naturecare_private.catalogue_reconcile(null, $1, $2)', [i, N]))).s])));
    out.audiences = Number((await one(`select count(*) n from naturecare_private.catalogue_reconcile_state s where s.kind <> 'L'
      and (hashtext(s.aud::text) & 2147483647) % $1 = any($2)`, [N, pair])).n);
  } else if (args.phase === 'end') {
    await night[0].query("set naturecare.catalogue_shard_grace = '0'");
    const beside = args.beside ? Number(args.beside) : null;
    const other = beside === null ? null : wall(() => night[1].query('call naturecare_private.catalogue_reconcile(null, $1, $2)', [beside, N]));
    if (other) await sleep(500);   // shard 0 then finds it running, and ends the night after it
    out.shard0_and_end_s = (await wall(() => night[0].query('call naturecare_private.catalogue_reconcile(null, 0, $1)', [N]))).s;
    if (other) out.shards = { [beside]: (await other).s };
    out.audiences = Number((await one(`select count(*) n from naturecare_private.catalogue_reconcile_state s where s.kind <> 'L' and (hashtext(s.aud::text) & 2147483647) % $1 = 0`, [N])).n);
    out.end_ms = Number((await one(`select round(extract(epoch from (r.finished_at - s.at)) * 1000) n from naturecare_private.catalogue_reconcile_runs r,
      naturecare_private.catalogue_reconcile_state s where r.shard = 0 and s.kind = 'L'`)).n);
  } else if (args.phase === 'prune') {
    const p = await wall(() => night[0].query('select naturecare_private.catalogue_prune() r')); out.prune_s = p.s; out.prune = p.r.rows[0].r;
    const pr = []; const lb = []; const until = performance.now() + SECONDS * 1000;
    await Promise.all([
      (async () => { while (performance.now() < until) { const t = performance.now(); try { await night[0].query("select naturecare_private.catalogue_prune(interval '0')"); } catch (e) { failed('prune', e); } pr.push(performance.now() - t); } })(),
      (async () => { while (performance.now() < until) { const t = performance.now(); try { await night[1].query(`do $$ begin perform naturecare_private.catalogue_reconcile_labels();
        update naturecare_private.catalogue_log_state g set reconciled_at = now() where g.id; end $$`); } catch (e) { failed('labels step', e); } lb.push(performance.now() - t); } })()]);
    out.stress = { prune_ms: report(pr), labels_step_ms: report(lb) };
  } else throw new Error('--phase ' + args.phase);
  out.wall_s = Math.round((performance.now() - t0) / 100) / 10;
  live = false; await Promise.all(loops); await sleep(1200);
  Object.assign(out, { order_save_ms: report(orderMs), sync_ms: report(syncMs), longest_lock_wait: waited, orders_saved: saved, edits, errors, refused,
    deadlocks: await deadlocks() - dead0,
    drift: (await adm.query(`select lane, count(*)::int n from naturecare_private.catalogue_drift where id > $1 group by 1`, [drift0])).rows });
  console.log(new Date().toISOString().slice(11, 19), JSON.stringify(out));
  if (args.out) fs.appendFileSync(args.out, JSON.stringify(out) + '\n');
  await Promise.all(all.map((c) => c.end()));
})().catch((e) => { console.error(e); process.exit(1); });
