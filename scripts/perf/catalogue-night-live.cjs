// The night jobs of the change-only catalogue beside live traffic, at 5,200 SKUs and 400 audiences (owner's acceptance
// request of 22 December 2026, section 3): how long the night takes, and how long an order save and a sync wait for it.
// It runs on a local PostgreSQL 17 cluster built by scripts/perf/catalogue-delta-load.cjs --build-only --keep <dir>
// (synthetic data only; the Unix socket of <dir> and nothing else). Never run it against production or preview.
//
//   node scripts/perf/catalogue-night-live.cjs --dir <dir> --phase <phase> [--shards N] [--seconds S] [--quiet] [--out <json>]
//
// The night runs as the owner's schedule runs it, one short run a minute (catalogue_jobs_schedule, 20261223230500), through
// the stand-in of pg_cron of tests/support/pg-cron-stand-in.cjs, and the server cuts every statement after its own limit:
// put `statement_timeout = 120000` in <dir>/data/postgresql.conf first, as on Supabase.
//   week      every log row moved back 8 days, then one change (as scripts/perf/catalogue-delta-night.cjs)
//   baseline  the traffic alone for --seconds (60)
//   night     the jobs from 03:29 Damascus, at the real pace (a minute is a minute), for at most --seconds (then the runs at
//             work end by themselves). Called again, it goes on from the minute it stopped: the pause is taken out of the
//             night's clocks, and the runs that waited are forgotten, as when pg_cron restarts. `night_s` is the sum of the
//             parts up to the end of the night. With the old functions and jobs it shows the cut instead (`cut`)
//   fold      --rows (400,000) log rows of ten days ago and --memo (200,000) kept cards, then the prune's runs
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
if (!args.dir || !args.phase) throw new Error('--dir <cluster> --phase week|baseline|night|fold|prune');
const N = Number(args.shards || 2); const SECONDS = Number(args.seconds || 60);
const { CronStandIn } = require('../../tests/support/pg-cron-stand-in.cjs');
const { CRON } = require('../../tests/support/night-plan-sql.cjs');
const u = (t) => crypto.createHash('md5').update(t).digest('hex').replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const report = (xs) => { const s = [...xs].sort((a, b) => a - b); const at = (p) => Math.round(s[Math.min(s.length - 1, Math.floor(s.length * p))]);
  return s.length ? { n: s.length, p50: at(0.5), p95: at(0.95), longest: Math.round(s[s.length - 1]) } : { n: 0 }; };

(async () => {
  const all = [];
  const connect = async () => { const c = new Client({ host: args.dir, port: 5432, user: 'postgres', database: 'catalogue_load' });
    c.on('error', () => {}); await c.connect(); all.push(c); return c; };
  const adm = await connect(); const watch = await connect();
  await adm.query('set statement_timeout = 0');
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
  else if (args.phase === 'night') {
    if (!(await one("select to_regclass('cron.job') r")).r) await adm.query(CRON);
    if (!Number((await one('select count(*) n from cron.job')).n)) await adm.query('select naturecare_private.catalogue_jobs_schedule($1)', [N]);
    await adm.query('create table if not exists public.night_clock(minute text, stopped_at timestamptz, active_s numeric)');
    const was = (await adm.query('select *, (clock_timestamp() - stopped_at)::text as pause from public.night_clock')).rows[0];
    // The pause between two parts is taken out of every time, by the same amount: the shards of a night share their start.
    if (was) for (const [t, cols] of [['reconcile_runs', ['started_at', 'beat_at', 'finished_at']], ['reconcile_state', ['at']], ['rank_state', ['built_at']]])
      await adm.query(`update naturecare_private.catalogue_${t} set ${cols.map((c) => `${c} = ${c} + $1::interval`).join(', ')} where true`, [was.pause]);
    const cron = new CronStandIn({ admin: adm, from: was ? was.minute : '00:29', connect: async () => { const c = await connect(); c.on('end', () => all.splice(all.indexOf(c), 1)); return c; } });
    const ended = async () => (await watch.query(`select extract(epoch from clock_timestamp() - finished_at)::float ago from naturecare_private.catalogue_reconcile_runs
      where shard = 0 and shards = $1 and finished_at is not null and started_at >= date_trunc('day', now(), 'UTC')`, [N])).rows[0]?.ago;
    const t1 = performance.now(); let end = null; let next = 0;
    await cron.run({ until: args.until || '01:15', stop: async () => {
      if (performance.now() < next) return false; next = performance.now() + 500;
      const ago = end === null ? await ended() : null; if (ago != null) end = (performance.now() - t1) / 1000 - ago;
      return (performance.now() - t1) / 1000 >= SECONDS || (end !== null && performance.now() - t1 > end * 1000 + 130000); } });
    const active = (performance.now() - t1) / 1000 + Number(was?.active_s || 0);
    const minute = `${String(Math.floor((cron.minute + 1) / 60)).padStart(2, '0')}:${String((cron.minute + 1) % 60).padStart(2, '0')}`;
    await adm.query('delete from public.night_clock where true'); await adm.query('insert into public.night_clock values ($1, clock_timestamp(), $2)', [minute, active]);
    const work = cron.runs.filter((r) => r.ms > 1000);
    Object.assign(out, { next_minute: minute, night_ended: end !== null, night_s: Math.round(end === null ? active : end + Number(was?.active_s || 0)), runs: cron.runs.length,
      cut: cron.runs.filter((r) => r.code === '57014').length, failed: cron.runs.filter((r) => r.status !== 'succeeded').map((r) => `${r.jobname}: ${r.message}`),
      longest_run_s: Math.round(Math.max(...cron.runs.map((r) => r.ms)) / 100) / 10, idle_runs_ms: report(cron.runs.filter((r) => r.ms <= 1000).map((r) => r.ms)), working_runs: work.length });
    // The steps: the time between two of them in the same run (each one's clock is its transaction's start).
    const steps = async (sql) => report((await adm.query(sql)).rows.map((r) => Number(r.ms)).filter((ms) => ms < 60000));
    out.audience_ms = await steps(`select extract(epoch from lead(at) over (partition by (hashtext(aud::text) & 2147483647) % ${N} order by at) - at) * 1000 ms
      from naturecare_private.catalogue_reconcile_state s where kind <> 'L' and at >= (select started_at from naturecare_private.catalogue_reconcile_runs where shard = 0)`);
    out.ranking_ms = await steps(`select extract(epoch from lead(built_at) over (order by built_at) - built_at) * 1000 ms
      from naturecare_private.catalogue_rank_state where built_at >= (select started_at from naturecare_private.catalogue_reconcile_runs where shard = 0)`);
    out.parts = (await adm.query(`select shard, shards, extract(epoch from finished_at - started_at)::int s from naturecare_private.catalogue_reconcile_runs order by 1`)).rows;
    out.done = (await adm.query(`select (select count(*) from naturecare_private.catalogue_rank_state k where k.built_at >= u.started_at)::int rankings,
      (select count(*) from naturecare_private.catalogue_reconcile_state k where k.at >= u.started_at and k.kind <> 'L')::int audiences,
      (select count(*) from naturecare_private.catalogue_reconcile_state k where k.at >= u.started_at and k.kind = 'L')::int labels
      from naturecare_private.catalogue_reconcile_runs u where u.shard = 0`)).rows[0];
    if (end !== null) out.end_ms = Number((await one(`select round(extract(epoch from (r.finished_at - s.at)) * 1000) n from naturecare_private.catalogue_reconcile_runs r,
      naturecare_private.catalogue_reconcile_state s where r.shard = 0 and s.kind = 'L'`)).n);
  } else if (args.phase === 'fold') {
    const rows = Number(args.rows || 400000); const memo = Number(args.memo || 200000);
    await adm.query('delete from naturecare_private.catalogue_reconcile_runs where shard = -1');
    for (let i = 0; i < 400; i += 1) await adm.query(`insert into naturecare_private.catalogue_changes(kind, key, at) select 'a', md5('k' || (g + $1) % 8000)::uuid, now() - interval '10 days' from generate_series(1, $2) g`, [i * 37, Math.ceil(rows / 400)]);
    await adm.query(`insert into naturecare_private.catalogue_card_memo (maud, kind, fam, snap, cards, at) select md5('m' || g % 400)::uuid, 'm', md5('f' || g)::uuid, pg_current_snapshot(), '[]'::jsonb, now()
      from generate_series(1, $1) g on conflict do nothing`, [memo]).catch((e) => { throw new Error('card memo: ' + e.message); });
    // Everything written so far is old, and the night that kept the labels came after it: the whole log may be folded.
    await adm.query("update naturecare_private.catalogue_changes set at = now() - interval '10 days' where at > now() - interval '10 days'");
    await adm.query("update naturecare_private.catalogue_reconcile_state set snap = pg_current_snapshot() where kind = 'L'");
    out.old = Number((await one("select count(*) n from naturecare_private.catalogue_changes where at < now() - interval '7 days'")).n);
    out.memo = Number((await one('select count(*) n from naturecare_private.catalogue_card_memo')).n);
    const runs = []; for (let i = 0; i < 30; i += 1) { const r = await wall(() => night[0].query('call naturecare_private.catalogue_prune_tick()')); runs.push(r.s);
      if ((await one('select finished_at f from naturecare_private.catalogue_reconcile_runs where shard = -1')).f) break; }
    out.runs_s = runs; out.left = Number((await one("select count(*) n from naturecare_private.catalogue_changes where at < now() - interval '7 days'")).n);
    const w = await wall(() => night[0].query('select naturecare_private.catalogue_prune_rest(interval \'7 days\')')); out.rest_again_s = w.s;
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
