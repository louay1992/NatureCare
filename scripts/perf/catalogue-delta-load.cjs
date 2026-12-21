// The load model of the change-only catalogue (catalogue-delta spec §12, §13 and the owner's correction §20.6), on a
// private local PostgreSQL 17 that this script starts and stops itself. Synthetic data only: it never reads a caller's
// database URL, listens on a Unix socket in its own directory only, and refuses any other server.
//
//   node scripts/perf/catalogue-delta-load.cjs [--skus 2000|5200] [--window 60] [--pool 60] [--steps 100,1000,5000,10000]
//     [--teams 50] [--wide-sessions all] [--geo [--geo-sessions 1000]] [--out docs/perf/catalogue-delta-measure.json]
//     [--keep <dir>] [--geo-only] [--ramp-only] [--build-only] [--retry-probe]
//
// What it does, for one catalogue size (the 2,000-SKU seed by default; 5,200 is the report's large run):
// 1. initdb a PostgreSQL 17 cluster (pg_stat_statements, track_functions=all, jit off, statement_timeout 8 s for
//    authenticated as in production), build the real migration chain (tests/database-fixture.cjs) and seed it
//    (scripts/perf/catalogue-seed.sql), then add 10,000 marketers in the first 50 teams and their 50 supervisors.
// 2. Probe each kind of answer as database work, one call at a time: rows read (pg_stat_xact_user_tables), shared
//    buffers (EXPLAIN ANALYZE BUFFERS), the call counts of the catalogue layers and helpers (pg_stat_xact_user_functions)
//    and bytes. Kinds: nothing changed, lanes only, ≤ 10 families, 50 families, a wide page (first member of the team:
//    computed; second member: read from the team memo), one page of a complete set, and the old full reads (before).
// 3. Download each team's catalogue once (the first download, paged) to learn its top-level hash. Every session then
//    holds a cursor built exactly as the server builds it (viewer hash, top hash, time, snapshot): the steady state of
//    a fleet that already has its catalogue, not 10,000 first installs.
// 4. Ramp 100 → 1,000 → 5,000 → 10,000 sessions (spread over the teams, plus the supervisors). Before each step, 15
//    compressed minutes of writes (orders with limited offers and reservations, stock moves, two admin edits) are made,
//    and each session's cursor is set to a random minute of them (the option-A cadence: event syncs and a 15-minute
//    safety sync, so a cursor is 0–15 minutes old). The step then sends syncs at the peak-hour rate of option A for that
//    many sessions (42 syncs a session a day in a 10-hour day, ×2 at the peak), open loop, through a pool sized like
//    the Supabase Pro pooler, while orders keep arriving. It reports DB time (pg_stat_statements), the CPU of every
//    PostgreSQL process (/proc), p50/p95/p99 per RPC call, rows and buffers per sync, bytes and gzip bytes per answer,
//    and the answer mix.
// 5. The old full reload (before): commerce_catalog()/supervisor_storefront_catalog() timed, with the cores that the
//    same cadence would need.
// 6. The three wide events under every session (10,000 marketers and 50 supervisors): every team's default margin, a
//    store-wide offer and a tier revision, and every team's margin once more (team_margin_again: only the changed
//    fields against the team's previous page). Each session syncs every page; the script counts full cards (must be 0),
//    complete sets, patch rows, bytes, and the team memo's computations (naturecare_private.catalogue_team_patches).
//    With --wide-sessions N, N sessions spread over every team stand for all of them (the memo is computed in the
//    sample; the rest are hits), and the CPU and bytes are scaled to every session (all_cpu_core_s, all_gzip_bytes).
// 7. The day of §13 from these inputs, written with everything else into the measure file under runs[<skus>]. The day
//    takes its ms and bytes per sync from the top step (10,000 sessions, saturated on this container: the pessimistic
//    day, as T15 recomputes it); daily.paced takes them from the largest step that keeps pace (rate ≥ 0.95 × target and
//    p99 ≤ 2 s; informational: T15 does not assert it). `--recompute-day --out <file>` rewrites the day of every run of
//    a file from its own measurements, and moves no event. The store-wide offer that started a minute before the
//    cursors (store_wide_offer_past, kept in `wide_boundary` because T15 lists the three wide events of §20.6) is
//    measured the same way; `daily.with_boundary` is the day with the heaviest of all four events (review finding: the
//    boundary event is the heaviest; T15 does not assert it yet, its patch waits on the test-first hook).
// 8. With --geo, a geography change (one delivery area off) under the paced day: see geo() below. The memos' sizes at
//    the end of the day are written under memo_end_of_day.
//
// Attribution (step 0 of the gap plan): every answer's bytes and gzip bytes are split by section (cards, patches, top,
// labels, stock, remaining, removed, after, order, dict, …) per step and per wide event. With LOAD_PROFILE=1, one sync
// in PROFILE_EVERY (default 20) of the ramp is profiled in its own transaction (function self time from
// pg_stat_xact_user_functions), summed per answer kind. A 55P03 answer ("busy": a memo or the labels being computed by
// another session) is counted apart from errors, and the session retries after the server's retry_ms (or 500-3000 ms
// with jitter), as the app does (PR B); time-to-converge (from the first call to the last page, retries included) is
// reported as p50/p95.
//
// The numbers are from this machine's cores (a container), not from production: the counts (rows, buffers, calls,
// bytes) carry over; the times scale with the CPU. tests/catalogue-load-model.test.cjs (T15) recomputes the day from
// the file and asserts the owner's budgets.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const zlib = require('node:zlib');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { Client, Pool } = require('pg');
const { bootstrap } = require('../../tests/database-fixture.cjs');

const root = path.join(__dirname, '../..');
const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : 'true']);
  return acc;
}, []));
const SKUS = Number(args.skus || 2000);
const WINDOW = Number(args.window || 60);
const POOL = Number(args.pool || 60);
const STEPS = (args.steps || '100,1000,5000,10000').split(',').map(Number);
const TEAMS = Number(args.teams || 50);
const MARKETERS = Math.max(...STEPS);
const OUT = path.resolve(root, args.out || 'docs/perf/catalogue-delta-measure.json');
const BIN = process.env.NC_PG17_BIN || '/usr/lib/postgresql/17/bin';
if (![2000, 5200].includes(SKUS)) throw new Error('--skus 2000 or 5200');
if (POOL < 1 || POOL > 90) throw new Error('--pool 1..90 (the Supabase Pro pooler)');

// The model of §13 (option A of the scheduler, owner decision (d) of 2026-12-19).
const MODEL = { marketers: 10000, supervisors: 50, teams: TEAMS, day_hours: 10, event_syncs_per_day: 30,
  safety_syncs_per_day: 12, peak_factor: 2, orders_per_day: 10000, admin_edits_per_15_min: 2 };
const SYNC_RATE = (MODEL.event_syncs_per_day + MODEL.safety_syncs_per_day) / (MODEL.day_hours * 3600) * MODEL.peak_factor;
const ORDER_RATE = MODEL.orders_per_day / MODEL.marketers / (MODEL.day_hours * 3600) * MODEL.peak_factor;

const md5 = (t) => crypto.createHash('md5').update(t).digest('hex');
const u = (t) => md5(t).replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (xs, p) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))]; };
const round = (x, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const gz = (s) => zlib.gzipSync(s).length;
const PROFILE_EVERY = Number(process.env.PROFILE_EVERY || 20);
let rand = 0x9e3779b9;   // deterministic
const random = () => { rand ^= rand << 13; rand ^= rand >>> 17; rand ^= rand << 5; return ((rand >>> 0) % 1e9) / 1e9; };
const pick = (xs) => xs[Math.floor(random() * xs.length)];

// ---------------------------------------------------------------- the private cluster
const asPostgres = process.getuid?.() === 0 ? ['runuser', '-u', 'postgres', '--'] : [];
function run(cmd, cmdArgs, opts = {}) {
  const full = [...asPostgres, cmd, ...cmdArgs];
  const r = spawnSync(full[0], full.slice(1), { encoding: 'utf8', ...opts });
  if (r.status !== 0) throw new Error(`${cmd} failed: ${r.stderr || r.stdout}`);
  return r.stdout;
}
function startCluster() {
  const version = run(path.join(BIN, 'postgres'), ['--version']);
  if (!/\(PostgreSQL\) 17\./.test(version)) throw new Error('PostgreSQL 17 required: ' + version);
  const dir = args.keep ? path.resolve(args.keep) : fs.mkdtempSync(path.join(os.tmpdir(), 'nc-delta-load-'));
  fs.mkdirSync(dir, { recursive: true });
  if (asPostgres.length) spawnSync('chown', ['postgres', dir]);
  fs.chmodSync(dir, 0o700);
  const data = path.join(dir, 'data');
  const fresh = !fs.existsSync(path.join(data, 'PG_VERSION'));
  if (fresh) {
    run(path.join(BIN, 'initdb'), ['-D', data, '-U', 'postgres', '--locale=C.UTF-8', '-E', 'UTF8', '--auth-local=trust', '--auth-host=reject']);
    fs.appendFileSync(path.join(data, 'postgresql.conf'), [
      "listen_addresses = ''", `unix_socket_directories = '${dir}'`, 'port = 5432', 'max_connections = 120',
      "shared_buffers = '1GB'", "shared_preload_libraries = 'pg_stat_statements'", "track_functions = 'all'",
      'jit = off', "pg_stat_statements.track = 'top'", 'pg_stat_statements.max = 5000', "log_min_messages = 'warning'", ''].join('\n'));
  }
  run(path.join(BIN, 'pg_ctl'), ['-D', data, '-l', path.join(dir, 'server.log'), '-w', '-t', '60', 'start']);
  const pid = Number(fs.readFileSync(path.join(data, 'postmaster.pid'), 'utf8').split('\n')[0]);
  return { dir, data, fresh, pid, stop: () => run(path.join(BIN, 'pg_ctl'), ['-D', data, '-w', '-t', '60', 'stop', '-m', 'fast']) };
}

// CPU seconds of the postmaster and every backend it started (and reaped), from /proc.
const TICK = 100;
function postgresCpu(pid) {
  const stat = (p) => { try { return fs.readFileSync(`/proc/${p}/stat`, 'utf8'); } catch { return null; } };
  const fields = (s) => s.slice(s.lastIndexOf(')') + 2).split(' ');
  const own = fields(stat(pid));
  let ticks = Number(own[11]) + Number(own[12]) + Number(own[13]) + Number(own[14]);
  for (const p of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
    const s = stat(p); if (!s) continue;
    const f = fields(s);
    if (Number(f[1]) === pid) ticks += Number(f[11]) + Number(f[12]);
  }
  return ticks / TICK;
}

// ---------------------------------------------------------------- the database
const DB = 'catalogue_load';
let cluster;
const conn = (database = DB) => ({ host: cluster.dir, port: 5432, user: 'postgres', database });
async function build() {
  const admin = new Client(conn('postgres'));
  await admin.connect();
  const exists = (await admin.query('select 1 from pg_database where datname=$1', [DB])).rows.length;
  if (exists && !cluster.fresh && !args.rebuild) {
    const c = new Client(conn()); await c.connect();
    const ok = (await c.query("select to_regclass('naturecare_private.catalogue_changes') is not null r, (select count(*) from public.products) n, (select count(*) from public.marketer_memberships where name like 'l-%') m")).rows[0];
    await c.end();
    if (ok.r && Number(ok.n) === SKUS && Number(ok.m) >= MARKETERS) { await admin.end(); log('reusing the built database'); return; }
  }
  await admin.query(`drop database if exists ${DB}`);
  await admin.query(`create database ${DB}`);
  await admin.end();
  const db = new Client(conn()); await db.connect();
  const files = fs.readdirSync(path.join(root, 'supabase/migrations')).filter((f) => f.endsWith('.sql')).sort();
  const tolerant = (sql) => sql.replace(/create role (\w+)( bypassrls)?;/g, (all) => `do $r$ begin ${all} exception when duplicate_object then null; end $r$;`);
  let t = Date.now();
  await bootstrap({ exec: (sql) => db.query(tolerant(sql)), query: (sql, a) => db.query(sql, a) }, { migrationFiles: files, availability: true });
  log('chain', files.length, 'migrations', Date.now() - t, 'ms');
  await db.query("alter role authenticated set statement_timeout = '8s'");
  await db.query('create extension if not exists pg_stat_statements');
  await db.end();
  t = Date.now();
  const psql = spawnSync(path.join(BIN, 'psql'), ['-h', cluster.dir, '-p', '5432', '-U', 'postgres', '-d', DB, '-q', '-v', `n=${SKUS}`,
    '-f', path.join(root, 'scripts/perf/catalogue-seed.sql')], { encoding: 'utf8' });
  if (psql.status !== 0) throw new Error('seed: ' + psql.stderr);
  log('seed', SKUS, 'SKUs', Date.now() - t, 'ms');
  const c = new Client(conn()); await c.connect();
  // 10,000 marketers in the first TEAMS teams, and a session for each of those teams' supervisors.
  await c.query(`begin; set local session_replication_role = replica;
    create function pg_temp.u(t text) returns uuid language sql immutable as $$ select md5(t)::uuid $$;
    insert into auth.users(id,email,email_confirmed_at,encrypted_password) select pg_temp.u('lu'||i),'l'||i||'@load.test',now(),'x' from generate_series(1,${MARKETERS}) i;
    insert into auth.sessions(id,user_id) select pg_temp.u('lu'||i),pg_temp.u('lu'||i) from generate_series(1,${MARKETERS}) i;
    insert into naturecare_private.otp_verified_sessions(session_id,user_id) select pg_temp.u('lu'||i),pg_temp.u('lu'||i) from generate_series(1,${MARKETERS}) i;
    insert into public.marketers(id,name,phone,active) select pg_temp.u('lk'||i),'l-'||lpad(i::text,6,'0'),'0955'||lpad(i::text,6,'0'),true from generate_series(1,${MARKETERS}) i;
    insert into public.marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status,marketer_id,requested_at,decided_at)
     select pg_temp.u('lmm'||i),pg_temp.u('lu'||i),pg_temp.u('team'||(1+i%${TEAMS})),'l-'||lpad(i::text,6,'0'),'0955'||lpad(i::text,6,'0'),
      pg_temp.u('prov'||(1+i%14)),'approved',pg_temp.u('lk'||i),now()-interval '200 days',now()-interval '199 days' from generate_series(1,${MARKETERS}) i;
    insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone)
     select pg_temp.u('lu'||i),pg_temp.u('lreq'||i),pg_temp.u('admin'),'marketer','l-'||lpad(i::text,6,'0'),'0955'||lpad(i::text,6,'0') from generate_series(1,${MARKETERS}) i;
    insert into auth.sessions(id,user_id) select pg_temp.u('supu'||i),pg_temp.u('supu'||i) from generate_series(21,${TEAMS}) i on conflict do nothing;
    insert into naturecare_private.otp_verified_sessions(session_id,user_id) select pg_temp.u('supu'||i),pg_temp.u('supu'||i) from generate_series(21,${TEAMS}) i on conflict do nothing;
    commit;`);
  t = Date.now();
  // Enough stock at the main warehouse for every simulated order (the allocation check refuses an overcommitment).
  await c.query(`begin; set local session_replication_role = replica; update public.stock set qty = qty + 100000 where warehouse_id = md5('wh1')::uuid; commit`);
  await c.query('select naturecare_private.refresh_catalogue_ranks()');
  await c.query('analyze');
  log('ranks and analyze', Date.now() - t, 'ms');
  await c.end();
}

// ---------------------------------------------------------------- sessions and calls
const claimsOf = (s) => {
  const at = Math.floor(Date.now() / 1000) - 60;
  return JSON.stringify({ email: s.email, sub: s.uid, role: 'authenticated', aal: 'aal2', iat: at, session_id: s.uid, amr: [{ method: 'password', timestamp: at }] });
};
const rpcOf = (s) => (s.kind === 's' ? 'supervisor_catalogue_sync' : 'catalogue_sync');
// One RPC as PostgREST runs it: a transaction, the role, the claims, the call. Returns the text and the timings.
async function rpc(pool, s, sql, params, { profile = false } = {}) {
  const q0 = performance.now();
  const client = await pool.connect();
  const q1 = performance.now();
  try {
    if (profile) {
      await client.query('begin');
      const a = (await client.query(SELF_SQL)).rows[0].self;
      await client.query("set local role authenticated; set local statement_timeout = '8s'");
      await client.query("select set_config('request.jwt.claims',$1,true)", [claimsOf(s)]);
      const t0 = performance.now();
      const r = await client.query(sql, params);
      const ms = performance.now() - t0;
      await client.query('reset role');
      const b = (await client.query(SELF_SQL)).rows[0].self;
      await client.query('commit');
      const self = {};
      for (const [f, [n, t]] of Object.entries(b)) {
        const dn = n - (a[f]?.[0] ?? 0); const dt = t - (a[f]?.[1] ?? 0);
        if (dn > 0) self[f] = [dn, dt];
      }
      return { text: Object.values(r.rows[0])[0], ms, queue: q1 - q0, self };
    }
    // The production timeout of authenticated: a role setting applies at login only, never on SET ROLE (review finding),
    // so it is set for each call as PostgREST's role would carry it.
    await client.query("begin; set local role authenticated; set local statement_timeout = '8s'");
    await client.query("select set_config('request.jwt.claims',$1,true)", [claimsOf(s)]);
    const t0 = performance.now();
    const r = await client.query(sql, params);
    const ms = performance.now() - t0;
    await client.query('commit');
    return { text: Object.values(r.rows[0])[0], ms, queue: q1 - q0 };
  } catch (e) {
    await client.query('rollback').catch(() => {});
    throw e;
  } finally { client.release(); }
}
const SELF_SQL = `select coalesce(jsonb_object_agg(funcname,jsonb_build_array(calls,self_time)),'{}') self from pg_stat_xact_user_functions`;
// The server's retry hint of a 55P03 answer (detail or hint `retry_ms=<n>`), or 500-3000 ms with jitter.
const retryMs = (e) => {
  const m = /retry_ms\D*(\d+)/.exec(`${e.detail || ''} ${e.hint || ''}`);
  const base = m ? Number(m[1]) : 500 + random() * 2500;
  return base * (0.75 + random() * 0.5);
};
const BUSY_RETRIES = 40;
// A viewer told to wait for a wide page comes back after retry_ms each time, for at most this many times a page.
const WAIT_RETRIES = 400;
// Bytes and gzip bytes of each top-level section of an answer.
function sections(out, ans, withGzip) {
  out.sections = out.sections || {};
  for (const [k, v] of Object.entries(ans)) {
    if (v === null || typeof v !== 'object') continue;
    const t = JSON.stringify(v);
    const x = out.sections[k] || (out.sections[k] = { answers: 0, bytes: 0, gzip: 0, gzip_answers: 0 });
    x.answers++; x.bytes += Buffer.byteLength(t);
    if (withGzip) { x.gzip += gz(t); x.gzip_answers++; }
  }
}
function sectionsReport(out, syncs) {
  return Object.fromEntries(Object.entries(out.sections || {}).sort((a, b) => b[1].bytes - a[1].bytes).map(([k, x]) => [k, {
    answers: x.answers, bytes_per_sync: round(x.bytes / Math.max(1, syncs), 1),
    gzip_per_sync: round((x.gzip_answers ? x.gzip / x.gzip_answers * x.answers : 0) / Math.max(1, syncs), 1) }]));
}
const viewOf = (s, epoch) => md5(`${s.kind}|${s.member || ''}|${s.team}|${s.uid}|${epoch}`).slice(0, 12);
const cursorOf = (s, point) => `c1.${s.view}.${s.top || ''}.${point.t}.${point.snap}`;

// One sync of a session: every page. Returns what came back.
async function syncSession(pool, s, out, { gzipEvery = 1, profile = false } = {}) {
  const sql = `select public.${rpcOf(s)}($1,$2)::text`;
  let page = null; let first = null; let bytes = 0; let gzip = 0; let pages = 0; let nb = 1;
  const r = { cards: 0, patchRows: 0, removed: 0, complete: false, lanes: false, top: false, busy: 0, self: profile ? {} : null };
  const t0 = performance.now();
  do {
    let a;
    for (let attempt = 0; ; attempt++) {
      try { a = await rpc(pool, s, sql, [s.cursor, page], { profile }); } catch (e) {
        if (e.code !== '55P03' || attempt >= BUSY_RETRIES) throw e;
        r.busy++; out.busy = (out.busy || 0) + 1;
        await sleep(retryMs(e));
        continue;
      }
      // A wide page that is not ready yet (step 6): `mode: 'wait'` and the server's retry_ms; the same cursor and page
      // are asked again, as the app does (PR B). Its time and bytes count like any call. Since the wide lane's fix
      // (§19.2) a wait answer carries the narrow part of the page (cards, patches, the labels lane), so it is detected by
      // its mode, not by its size, and its labels lane is applied like a delta's.
      a.ans = JSON.parse(a.text);
      if (a.ans.mode === 'wait') {
        if (attempt >= WAIT_RETRIES) throw Object.assign(new Error('still waiting after ' + attempt + ' retries'), { code: 'WAIT' });
        out.latency.push(a.ms); out.queue.push(a.queue); out.calls++; out.waits = (out.waits || 0) + 1; r.waits = (r.waits || 0) + 1;
        bytes += Buffer.byteLength(a.text);
        // The cost of each wait retry (the narrow part of every page rides on it since §19.2): time, bytes, gzip bytes
        // and the size of its narrow part.
        const wa = out.waitAnswers || (out.waitAnswers = { ms: [], bytes: 0, gzip: 0, cards: 0, patchRows: 0, removed: 0 });
        wa.ms.push(a.ms); wa.bytes += Buffer.byteLength(a.text); wa.gzip += gz(a.text);
        wa.cards += (a.ans.cards || []).length; wa.patchRows += (a.ans.patches || []).reduce((n, b) => n + b.r.length, 0);
        wa.removed += (a.ans.removed || []).length;
        if (a.ans.labels) (r.labels || (r.labels = [])).push(a.ans.labels);
        await sleep(a.ans.retry_ms * (0.9 + random() * 0.2));
        continue;
      }
      break;
    }
    out.latency.push(a.ms); out.queue.push(a.queue); out.calls++;
    if (a.self) for (const [f, [n, t]] of Object.entries(a.self)) { const x = r.self[f] || (r.self[f] = [0, 0]); x[0] += n; x[1] += t; }
    const len = Buffer.byteLength(a.text);
    bytes += len;
    const sampled = out.calls % gzipEvery === 0;
    if (sampled) { const g = gz(a.text); gzip += g * gzipEvery; out.gzipSampled = (out.gzipSampled || 0) + 1; } else gzip += 0;
    const ans = a.ans;
    if (ans.labels) (r.labels || (r.labels = [])).push(ans.labels);
    sections(out, ans, sampled);
    if (!first) first = ans;
    if (out.debug && (out.dumped = (out.dumped || 0) + 1) <= 6) {
      console.log('answer', JSON.stringify(Object.fromEntries(Object.entries(ans).map(([k, v]) => [k, typeof v === 'object' ? JSON.stringify(v).length + (Array.isArray(v) ? `[${v.length}]` : '') : v]))));
      if (ans.patches) console.log('patch fields', JSON.stringify(ans.patches.map((b) => [b.f, b.r.length])));
    }
    pages++;
    r.cards += (ans.cards || []).length;
    r.patchRows += (ans.patches || []).reduce((n, b) => n + b.r.length, 0);
    r.removed += (ans.removed || []).length;
    if (ans.remaining || ans.stock) r.lanes = true;
    if (ans.top || ans.top_patch) r.top = true;
    if (ans.page) { nb = Number(ans.page.split('.')[2]); page = ans.page; } else { page = null; if (ans.cursor) s.cursor = ans.cursor; }
  } while (page);
  r.complete = !!first.complete;
  r.bytes = bytes; r.gzip = gzip; r.pages = pages; r.nb = nb;
  r.converge_ms = performance.now() - t0;
  (out.converge || (out.converge = [])).push(r.converge_ms);
  r.kind = r.complete ? 'full' : r.cards ? 'cards' : r.patchRows || r.removed ? 'patches' : r.lanes ? 'lanes' : r.top ? 'top' : 'nothing';
  if (r.self) {
    const k = (out.profiles || (out.profiles = {}))[r.kind] || (out.profiles[r.kind] = { syncs: 0, self: {} });
    k.syncs++;
    for (const [f, [n, t]] of Object.entries(r.self)) { const x = k.self[f] || (k.self[f] = [0, 0]); x[0] += n; x[1] += t; }
  }
  return r;
}

async function point(db) {
  const r = (await db.query('select (extract(epoch from now())*1000000)::bigint t, pg_current_snapshot()::text snap')).rows[0];
  return { t: r.t, snap: r.snap };
}

// ---------------------------------------------------------------- writes (as the console and the order paths make them)
let orderNo = 0;
async function writer(db, ctx) {
  // An order; a limited offer that has run out is refused by offer_line_limits, as in the app: it leaves the list.
  const order = async () => {
    for (let attempt = 0; attempt < 3; attempt++) {
      try { return await orderOnce(); } catch (e) {
        if (!/العرض|offer/.test(e.message)) throw e;
        ctx.limited = ctx.limited.filter((o) => !e.message.includes(o.title));
        ctx.exhausted = (ctx.exhausted || 0) + 1;
      }
    }
  };
  const orderOnce = async () => {
    orderNo++;
    const s = pick(ctx.active.filter((x) => x.kind === 'm'));
    const oid = u(`load-order-${SKUS}-${orderNo}-${Date.now()}`);
    const items = 1 + (orderNo % 3);
    const rows = [];
    for (let k = 0; k < items; k++) {
      const limited = random() < 0.15 && ctx.limited.length ? pick(ctx.limited) : null;
      const row = { product: limited ? limited.product : pick(ctx.singles), offer: limited ? limited.id : null };
      if (!rows.some((x) => x.product === row.product)) rows.push(row);
    }
    await db.query(`begin;`);
    try {
      await db.query(`insert into public.orders(id,customer_name,customer_phone,status,items_total,total,list_total,membership_id,origin_team_id)
        values($1,'load '||$2,'0933000000','new',0,0,0,$3,$4)`, [oid, String(orderNo), s.member, s.team]);
      for (const r of rows) {
        await db.query(`insert into public.order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty,offer)
          values($1,$2,1,1,1,0,case when $3::text is null then null else jsonb_build_object('id',$3::text,'role','discounted') end)`, [oid, r.product, r.offer]);
        await db.query('insert into public.stock_reservations(warehouse_id,product_id,qty,order_id) values($1,$2,1,$3)', [ctx.warehouse, r.product, oid]);
      }
      await db.query('commit');
    } catch (e) { await db.query('rollback'); throw e; }
  };
  const stock = () => db.query('update public.stock set qty=qty+3 where warehouse_id=$1 and product_id=$2', [ctx.warehouse, pick(ctx.options)]);
  const price = () => db.query('update public.products set price=price+1000 where id=$1', [pick(ctx.singles)]);
  const text = () => db.query("update public.products set summary=summary||'.' where id=$1", [pick(ctx.singles)]);
  return { order, stock, price, text };
}

// ---------------------------------------------------------------- probe: one call at a time, as database work
const FUNCTIONS = ['offer_used', 'offer_map', 'supervisor_unit_price', 'team_price_valid', 'team_margin', 'marketer_ceiling',
  'with_rankings', 'with_options', 'with_deal_offers', 'seller_catalog', 'commerce_catalog_before_club',
  'commerce_catalog_before_rankings', 'commerce_catalog_before_offers', 'commerce_catalog_before_options',
  'commerce_catalog_before_basket', 'catalogue_page', 'catalogue_changed', 'catalogue_wide_page', 'catalogue_order'];
async function xstats(db) {
  return (await db.query(`select
    (select coalesce(sum(coalesce(seq_tup_read,0)+coalesce(idx_tup_fetch,0)),0) from pg_stat_xact_user_tables)::bigint rows,
    (select coalesce(sum(coalesce(seq_tup_read,0)+coalesce(idx_tup_fetch,0)),0) from pg_stat_xact_user_tables where schemaname='public' and relname='products')::bigint products,
    (select coalesce(jsonb_object_agg(funcname,calls),'{}') from pg_stat_xact_user_functions where funcname = any($1)) calls,
    (select coalesce(jsonb_object_agg(funcname,jsonb_build_array(calls,self_time)),'{}') from pg_stat_xact_user_functions) self,
    (select coalesce(jsonb_object_agg(relname,coalesce(seq_tup_read,0)+coalesce(idx_tup_fetch,0)),'{}') from pg_stat_xact_user_tables) tables`, [FUNCTIONS])).rows[0];
}
// LOAD_PROFILE=1: the functions that took the most time of their own in a probed call.
const PROFILE = process.env.LOAD_PROFILE === '1';
function selfTimes(a, b) {
  return Object.entries(b.self).map(([f, [n, ms]]) => [f, n - (a.self[f]?.[0] ?? 0), round(ms - (a.self[f]?.[1] ?? 0), 1)])
    .filter(([, n]) => n > 0).sort((x, y) => y[2] - x[2]).slice(0, 10).map(([f, n, ms]) => `${f}×${n}:${ms}`).join(' ');
}
async function probeCall(db, s, sql, params, { keep = false, profile = false } = {}) {
  const asViewer = async () => {
    // The production timeout of authenticated for every probed call too (as rpc() sets it).
    await db.query("set local role authenticated; set local statement_timeout = '8s'");
    await db.query("select set_config('request.jwt.claims',$1,true)", [claimsOf(s)]);
  };
  // The work, measured in a transaction that is rolled back (so the call can be measured again as it really happens).
  await db.query('begin');
  let work;
  try {
    const a = await xstats(db);
    await asViewer();
    const plan = (await db.query(`explain (analyze, buffers, format json) ${sql}`, params)).rows[0]['QUERY PLAN'][0];
    await db.query('reset role');
    const b = await xstats(db);
    const calls = Object.fromEntries(FUNCTIONS.map((f) => [f, Number(b.calls[f] ?? 0) - Number(a.calls[f] ?? 0)]).filter(([, n]) => n));
    work = { rows: Number(b.rows) - Number(a.rows), products_rows: Number(b.products) - Number(a.products),
      buffers: Number(plan.Plan['Shared Hit Blocks'] ?? 0) + Number(plan.Plan['Shared Read Blocks'] ?? 0),
      ms: round(plan['Execution Time'], 1), calls };
    if (PROFILE || profile) {
      work.profile = selfTimes(a, b);
      // The tables read most by the call (rows read or fetched).
      work.tables = Object.entries(b.tables).map(([t, n]) => [t, Number(n) - Number(a.tables[t] ?? 0)]).filter(([, n]) => n > 0)
        .sort((x, y) => y[1] - x[1]).slice(0, 6).map(([t, n]) => `${t}:${n}`).join(' ');
    }
  } finally { await db.query('rollback'); }
  // The same call for real, for its answer.
  await db.query('begin');
  try {
    await asViewer();
    const text = Object.values((await db.query(sql, params)).rows[0])[0];
    await db.query(keep ? 'commit' : 'rollback');
    const ans = JSON.parse(text);
    return { ...work, bytes: Buffer.byteLength(text), gzip: gz(text), cards: (ans.cards || ans.products || []).length,
      patch_rows: (ans.patches || []).reduce((n, x) => n + x.r.length, 0), answer: ans };
  } catch (e) { await db.query('rollback').catch(() => {}); throw e; }
}

async function probe(ctx) {
  const db = new Client(conn()); db.on('error', () => {}); await db.connect();
  await db.query("set track_functions = 'all'");
  const m1 = ctx.sessions[0]; const m2 = ctx.sessions.find((s) => s.kind === 'm' && s.team === m1.team && s !== m1);
  const sup = ctx.sessions.find((s) => s.kind === 's');
  const sync = (s, cursor, page = null, opts) => probeCall(db, s, `select public.${rpcOf(s)}($1,$2)::text`, [cursor, page], opts);
  const at = async () => cursorOf(m1, await point(db));
  // LOAD_DEBUG=1: the gzip bytes of each section of every probed answer.
  const strip = ({ answer, ...x }) => {
    if (process.env.LOAD_DEBUG) log('probe sections', JSON.stringify(Object.fromEntries(Object.entries(answer).map(([k, v]) => [k, gz(JSON.stringify(v))]))));
    return x;
  };
  const out = {};
  // Warm the plans of every layer first: measure warm calls only.
  await sync(m1, null); await sync(m1, await at());
  let c = await at();
  out.nothing = strip(await sync(m1, c));
  c = await at();
  const lim = ctx.limited[0];
  const oid = u(`probe-order-${SKUS}-${Date.now()}`);
  await db.query(`insert into public.orders(id,customer_name,customer_phone,status,items_total,total,list_total) values($1,'probe','0933000000','new',0,0,0)`, [oid]);
  await db.query(`insert into public.order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty,offer) values($1,$2,1,1,1,0,jsonb_build_object('id',$3::text,'role','discounted'))`, [oid, lim.product, lim.id]);
  await db.query('update public.stock set qty=qty+1 where warehouse_id=$1 and product_id=$2', [ctx.warehouse, ctx.options[0]]);
  out.lanes = strip(await sync(m1, c));
  // One product: its price (a field patch), its description (its card), its name (its card and the card order).
  c = await at();
  await db.query('update public.products set price=price+1000 where id=$1', [ctx.singles[20]]);
  out.one_price = strip(await sync(m1, c));
  c = await at();
  await db.query("update public.products set description=description||' ' where id=$1", [ctx.singles[21]]);
  out.one_text = strip(await sync(m1, c));
  c = await at();
  await db.query("update public.products set name=name||' ' where id=$1", [ctx.singles[22]]);
  out.one_rename = strip(await sync(m1, c));
  // ≤ 10 families: five descriptions (full cards) and five prices (patches) of the first singles.
  c = await at();
  await db.query("update public.products set description=description||' ' where id = any($1)", [ctx.singles.slice(0, 5)]);
  await db.query('update public.products set price=price+1000 where id = any($1)', [ctx.singles.slice(5, 10)]);
  out.small = strip(await sync(m1, c));
  c = await at();
  await db.query("update public.products set description=description||' ' where id = any($1)", [ctx.singles.slice(100, 150)]);
  out.fifty = strip(await sync(m1, c));
  // A wide page: the team's default margin changes; the first member computes page 0, the second reads it.
  const c1 = await at(); const c2 = cursorOf(m2, await point(db));
  await db.query('update public.sales_teams set default_margin=default_margin+1 where id=$1', [m1.team]);
  out.wide_miss = strip(await sync(m1, c1, null, { keep: true }));
  out.wide_hit = strip(await sync(m2, c2));
  out.full_page = strip(await sync(m1, null));
  out.before_full = strip(await probeCall(db, m1, 'select public.commerce_catalog()::text', []));
  out.before_sup_full = strip(await probeCall(db, sup, 'select public.supervisor_storefront_catalog()::text', []));
  await db.end();
  return out;
}

// ---------------------------------------------------------------- the ramp
function freshOut() { return { latency: [], queue: [], calls: 0, syncs: 0, errors: 0, busy: 0, bytes: [], gzip: [], mix: {}, fullCards: 0, converge: [] }; }
// LOAD_PROFILE=1: the mean self time per sync of the functions that cost most, per answer kind.
function profilesReport(out) {
  return Object.fromEntries(Object.entries(out.profiles || {}).map(([kind, k]) => [kind, { syncs: k.syncs,
    total_self_ms_per_sync: round(Object.values(k.self).reduce((a, [, t]) => a + t, 0) / k.syncs, 1),
    top: Object.entries(k.self).sort((a, b) => b[1][1] - a[1][1]).slice(0, 14)
      .map(([f, [n, t]]) => ({ f, calls_per_sync: round(n / k.syncs, 1), self_ms_per_sync: round(t / k.syncs, 2) })) }]));
}
const convergeReport = (out) => ({ p50: round(pct(out.converge, 50)), p95: round(pct(out.converge, 95)), max: round(Math.max(0, ...out.converge)) });
async function statementTotals(db) {
  const r = (await db.query(`select coalesce(sum(calls),0)::bigint calls, coalesce(sum(total_exec_time),0) ms,
    coalesce(sum(shared_blks_hit+shared_blks_read),0)::bigint buffers, coalesce(sum(rows),0)::bigint rows
    from pg_stat_statements where query ilike '%catalogue_sync(%'`)).rows[0];
  return { calls: Number(r.calls), ms: Number(r.ms), buffers: Number(r.buffers) };
}
async function tableRows(db) {
  return Number((await db.query('select coalesce(sum(coalesce(seq_tup_read,0)+coalesce(idx_tup_fetch,0)),0)::bigint n from pg_stat_user_tables')).rows[0].n);
}

async function step(ctx, n, before) {
  const db = new Client(conn()); db.on('error', () => {}); await db.connect();
  const w = await writer(db, ctx);
  const marketers = ctx.sessions.filter((s) => s.kind === 'm').slice(0, n);
  const supervisors = ctx.sessions.filter((s) => s.kind === 's').slice(0, Math.max(1, Math.min(TEAMS, Math.round(n / 200))));
  ctx.active = [...marketers, ...supervisors];
  const teams = new Set(marketers.map((s) => s.team)).size;
  // 15 compressed minutes of the day before the step: each session last synced at one of them.
  const minutes = [await point(db)];
  const ordersPerMinute = n * ORDER_RATE * 60;
  let owed = 0;
  for (let m = 1; m <= 15; m++) {
    owed += ordersPerMinute;
    for (; owed >= 1; owed--) await w.order();
    await w.stock();
    if (m === 5) await w.price();
    if (m === 10) await w.text();
    minutes.push(await point(db));
  }
  for (const s of ctx.active) s.cursor = cursorOf(s, pick(minutes));
  await db.query('select pg_stat_statements_reset()');
  const pool = new Pool({ ...conn(), max: POOL }); pool.on('error', () => {});
  const rows0 = await tableRows(db);
  const cpu0 = postgresCpu(cluster.pid);
  const out = freshOut();
  out.debug = !!process.env.LOAD_DEBUG;
  const rate = ctx.active.length * SYNC_RATE;
  const started = performance.now();
  const inflight = new Set();
  let next = 0; let writes = 0;
  const writeEvery = 1000 / Math.max(n * ORDER_RATE, 1 / 60);
  let nextWrite = writeEvery; let adminDone = false;
  while (performance.now() - started < WINDOW * 1000) {
    const now = performance.now() - started;
    if (now >= next) {
      const s = pick(ctx.active);
      out.syncsStarted = (out.syncsStarted || 0) + 1;
      const profile = PROFILE && out.syncsStarted % PROFILE_EVERY === 1;
      const p = syncSession(pool, s, out, { profile }).then((r) => {
        out.syncs++; out.bytes.push(r.bytes); out.gzip.push(r.gzip); out.mix[r.kind] = (out.mix[r.kind] || 0) + 1;
        if (r.complete) out.fullCards += r.cards;
      }).catch((e) => { out.errors++; if (e.code === '57014') out.timeouts = (out.timeouts || 0) + 1; if (out.errors < 4) log('sync error', e.message); });
      inflight.add(p); p.finally(() => inflight.delete(p));
      next += -Math.log(1 - random()) * 1000 / rate;
    }
    if (now >= nextWrite) {
      writes++;
      await w.order().catch((e) => log('write error', e.message));
      if (writes % 4 === 0) await w.stock();
      nextWrite += writeEvery;
    }
    if (!adminDone && now >= WINDOW * 500) { adminDone = true; await w.price(); }
    await sleep(Math.max(0, Math.min(next, nextWrite) - (performance.now() - started)));
  }
  await Promise.allSettled([...inflight]);
  const wall = (performance.now() - started) / 1000;
  const cpu1 = postgresCpu(cluster.pid);
  await pool.end();      // backends exit and flush their table statistics
  await sleep(300);
  const st = await statementTotals(db);
  const rows1 = await tableRows(db);
  await db.end();
  const syncs = out.syncs;
  const res = {
    sessions: n, supervisors: supervisors.length, teams, window_s: round(wall, 1), syncs, calls: out.calls, errors: out.errors, timeouts: out.timeouts || 0,
    busy: out.busy || 0, waits: out.waits || 0, converge_ms: convergeReport(out),
    target_rate_per_s: round(rate, 3), rate_per_s: round(syncs / wall, 3),
    latency_ms: { p50: round(pct(out.latency, 50)), p95: round(pct(out.latency, 95)), p99: round(pct(out.latency, 99)), max: round(Math.max(...out.latency)) },
    queue_ms: { p95: round(pct(out.queue, 95)), max: round(Math.max(...out.queue)) },
    db_exec_ms: round(st.ms, 1), db_cores: round(st.ms / 1000 / wall, 4), cpu_cores: round((cpu1 - cpu0) / wall, 4),
    buffers_per_sync: round(st.buffers / Math.max(1, syncs), 1), rows_per_sync: round((rows1 - rows0) / Math.max(1, syncs), 1),
    bytes: out.bytes.reduce((a, b) => a + b, 0), gzip_bytes: out.gzip.reduce((a, b) => a + b, 0),
    bytes_per_answer: { mean: round(out.bytes.reduce((a, b) => a + b, 0) / Math.max(1, syncs), 1), p95: pct(out.bytes, 95), max: Math.max(0, ...out.bytes) },
    mix: { nothing: 0, top: 0, lanes: 0, patches: 0, cards: 0, full: 0, ...out.mix }, full_cards: out.fullCards,
    before_projected_cores: round(rate * before.ms_mean / 1000, 3),
    sections: sectionsReport(out, syncs),
  };
  if (PROFILE) res.profile = profilesReport(out);
  log(`step ${n}: ${syncs} syncs ${res.rate_per_s}/s p50 ${res.latency_ms.p50} p95 ${res.latency_ms.p95} p99 ${res.latency_ms.p99} ms, db ${res.db_cores} cores, cpu ${res.cpu_cores}, ${res.bytes_per_answer.mean} B, mix ${JSON.stringify(res.mix)}`);
  return res;
}

// ---------------------------------------------------------------- the old full reload
async function before(ctx) {
  const pool = new Pool({ ...conn(), max: 4 }); pool.on('error', () => {});
  const ms = []; const bytes = []; const gzip = []; const sup = [];
  const ms_ = ctx.sessions.filter((s) => s.kind === 'm');
  for (let i = 0; i < 2; i++) await rpc(pool, ms_[i], 'select public.commerce_catalog()::text', []);   // warm
  await Promise.all([0, 1, 2, 3].map(async (k) => {
    for (let i = 0; i < 2; i++) {
      const s = ms_[(k * 37 + i * 11) % ms_.length];
      const a = await rpc(pool, s, 'select public.commerce_catalog()::text', []);
      ms.push(a.ms); bytes.push(Buffer.byteLength(a.text)); gzip.push(gz(a.text));
    }
  }));
  for (const s of ctx.sessions.filter((x) => x.kind === 's').slice(0, 2)) {
    const a = await rpc(pool, s, 'select public.supervisor_storefront_catalog()::text', []);
    sup.push(a.ms);
  }
  await pool.end();
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
  const res = { samples: ms.length, ms_mean: round(mean(ms), 1), ms_p95: round(pct(ms, 95), 1), bytes: Math.round(mean(bytes)),
    gzip: Math.round(mean(gzip)), supervisor_ms_mean: round(mean(sup), 1) };
  log('before', JSON.stringify(res));
  return res;
}

// ---------------------------------------------------------------- wide events under every session
async function wide(ctx, event, limit, { prepared = null } = {}) {
  const db = new Client(conn()); db.on('error', () => {}); await db.connect();
  const sessions = limit ? ctx.sessions.slice(0, limit) : ctx.sessions;
  // prepared: the caller set every session's cursor and made the event's writes already (waitNarrow below).
  if (!prepared) { const p = await point(db); for (const s of sessions) s.cursor = cursorOf(s, p); }
  const since = prepared ? prepared.since : (await db.query('select now() t')).rows[0].t;
  // team_margin_again: the second margin change of every team, compared with the team's previous page (§20.1).
  if (event === 'team_margin' || event === 'team_margin_again') await db.query('update public.sales_teams set default_margin=default_margin+1 where id = any($1)', [ctx.teamIds]);
  // A store-wide offer starting now (as the console saves one, and as catalogue-sync-pricing tests it): the main case.
  // store_wide_offer_past starts a minute ago, so its window boundary lies between a base page and the cursors.
  if (event === 'store_wide_offer' || event === 'store_wide_offer_past') await db.query(`insert into public.product_offers(id,title,kind,scope,discount_type,discount_value,starts_at,active,position,channels)
    values($1,'عرض شامل','discount','all','percent',$2,now()-$3::interval,true,5,'{customer,personal}')`,
    [u(`load-all-${event}-${SKUS}-${Date.now()}`), event === 'store_wide_offer' ? 4 : 3, event === 'store_wide_offer' ? '0 seconds' : '1 minute']);
  if (event === 'tier_revision') {
    await db.query(`insert into naturecare_private.marketer_tier_versions(revision,enabled,bands)
      select coalesce(max(revision),0)+1,true,'[{"until":20000,"rate":30},{"until":null,"rate":18}]' from naturecare_private.marketer_tier_versions`);
    await db.query(`insert into naturecare_private.marketer_tier_products(revision,product_id)
      select (select max(revision) from naturecare_private.marketer_tier_versions),id from public.products`);
  }
  await db.query('select pg_stat_statements_reset()');
  const pool = new Pool({ ...conn(), max: POOL }); pool.on('error', () => {});
  const out = freshOut();
  const patchRows = []; const perBytes = []; let complete = 0; let cards = 0; let nb = 1;
  const cpu0 = postgresCpu(cluster.pid);
  const started = performance.now();
  let i = 0;
  await Promise.all(Array.from({ length: POOL }, async () => {
    for (;;) {
      const s = sessions[i++]; if (!s) return;
      try {
        const r = await syncSession(pool, s, out, { gzipEvery: 20 });
        out.syncs++;
        patchRows.push(r.patchRows); perBytes.push(r.bytes); out.gzip.push(r.gzip);
        if (r.complete) complete++;
        cards += r.cards; nb = Math.max(nb, r.nb);
      } catch (e) { out.errors++; if (e.code === '57014') out.timeouts = (out.timeouts || 0) + 1; if (out.errors < 4) log('wide error', e.message); }
    }
  }));
  const wall = (performance.now() - started) / 1000;
  const cpu1 = postgresCpu(cluster.pid);
  await pool.end();
  const st = await statementTotals(db);
  const memo = (await db.query('select count(*)::int n, count(distinct aud)::int auds from naturecare_private.catalogue_team_patches where at >= $1', [since])).rows[0];
  await db.end();
  const affected = event === 'team_margin' ? TEAMS : TEAMS + 1;
  // A sample of the sessions (--wide-sessions N) stands for all of them: every audience's pages are computed once in
  // the sample already (the memo), so the rest are memo hits, and their cost and bytes grow with the sessions.
  const scale = ctx.sessions.length / sessions.length;
  const mean = (xs) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
  const res = {
    event, sessions: sessions.length, page_calls: out.calls, pages: nb, wall_s: round(wall, 1), errors: out.errors, timeouts: out.timeouts || 0,
    busy: out.busy || 0, waits: out.waits || 0, wait_answers: waitReport(out, scaleOf(ctx, sessions)), converge_ms: convergeReport(out), sections: sectionsReport(out, out.syncs),
    db_exec_ms: round(st.ms, 1), db_cores: round(st.ms / 1000 / wall, 3), cpu_core_s: round(cpu1 - cpu0, 1),
    latency_ms: { p50: round(pct(out.latency, 50)), p95: round(pct(out.latency, 95)), p99: round(pct(out.latency, 99)) },
    memo_computations: memo.n, memo_audiences: memo.auds, memo_bound: affected * nb,
    full_cards: cards, complete,
    patch_rows_per_session: { mean: round(mean(patchRows), 1), max: Math.max(0, ...patchRows) },
    bytes_per_session: { mean: Math.round(mean(perBytes)), max: Math.max(0, ...perBytes) },
    gzip_bytes: Math.round(out.gzip.reduce((a, b) => a + b, 0)), gzip_per_session_mean: Math.round(mean(out.gzip)),
    // Every session (10,000 marketers and 50 supervisors): the sample scaled; CPU, not the statements' wall time, which
    // counts the waits of POOL connections on a few cores.
    all_sessions: ctx.sessions.length, sample_scale: round(scale, 3),
    all_cpu_core_s: round((cpu1 - cpu0) * scale, 1), all_gzip_bytes: Math.round(out.gzip.reduce((a, b) => a + b, 0) * scale),
    all_bytes: Math.round(perBytes.reduce((a, b) => a + b, 0) * scale),
  };
  log(`wide ${event}: ${JSON.stringify(res)}`);
  return res;
}

const scaleOf = (ctx, sessions) => ctx.sessions.length / sessions.length;
// The wait retries of an event: how many (per session and scaled to every session), and each one's time, bytes, gzip
// bytes and narrow part (cards, patch rows, removed keys).
function waitReport(out, scale) {
  const wa = out.waitAnswers; const n = wa ? wa.ms.length : 0;
  if (!n) return { calls: 0 };
  return { calls: n, per_session_mean: round(n / Math.max(1, out.syncs), 2), all_calls: Math.round(n * scale),
    ms: { mean: round(wa.ms.reduce((a, b) => a + b, 0) / n), p50: round(pct(wa.ms, 50)), p95: round(pct(wa.ms, 95)) },
    bytes_mean: Math.round(wa.bytes / n), gzip_mean: Math.round(wa.gzip / n), all_gzip_bytes: Math.round(wa.gzip * scale),
    cards_mean: round(wa.cards / n, 1), patch_rows_mean: round(wa.patchRows / n, 1), removed_mean: round(wa.removed / n, 1) };
}

// ---------------------------------------------------------------- a wide event with a non-trivial narrow set (--wait-narrow)
// Review finding (round 3): a wait answer carries the narrow part of every page, built again on every retry
// (commerce_catalog for every card and patch of the window; the card memo keeps at most 300 families). Measured here at
// the end of the day: a store-wide offer starts while a 400-product re-price (whole categories, in category order) is in
// the same window.
// 1. Probes, with both of the server's wide slots held by another session (every answer is `mode: 'wait'`): the cost of
//    one wait retry of a marketer and a supervisor (rows, products rows, buffers, execution ms, the functions with the
//    most time of their own, bytes and gzip bytes), first with the store-wide offer alone, then with the re-price added
//    (the cursor is before both). Each probe is rolled back; three of each, the median kept.
// 2. The slots are freed and N sessions (--wide-sessions) sync through the event as in wide(): the number of wait
//    retries, their time and bytes, the event's CPU and convergence.
// With --no-offer, the re-price alone (the control: the same narrow set without a wide event, so no wait).
const REPRICE = Number(args['reprice-products'] || 400);
async function waitNarrow(ctx, limit) {
  const SLOTS = [1, 2].map((i) => `pg_catalog.hashtextextended('naturecare-catalogue-wide-slot|${i}',0)`);
  const hold = new Client(conn()); hold.on('error', () => {}); await hold.connect();
  const db = new Client(conn()); db.on('error', () => {}); await db.connect();
  await db.query("set track_functions = 'all'");
  const sessions = limit ? ctx.sessions.slice(0, limit) : ctx.sessions;
  const m1 = sessions.find((s) => s.kind === 'm'); const sup = sessions.find((s) => s.kind === 's') || ctx.sessions.find((s) => s.kind === 's');
  const p = await point(db);
  for (const s of [...sessions, sup]) s.cursor = cursorOf(s, p);
  const since = (await db.query('select now() t')).rows[0].t;
  for (const k of SLOTS) await hold.query(`select pg_advisory_lock(${k})`);
  const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];
  const probeWait = async (label) => {
    const res = {};
    for (const s of [m1, sup]) {
      const runs = [];
      for (let k = 0; k < 3; k++) {
        const r = await probeCall(db, s, `select public.${rpcOf(s)}($1,$2)::text`, [s.cursor, null], { profile: true });
        if (r.answer.mode !== 'wait') log(`${label}: ${s.kind} answered ${r.answer.mode} while the wide slots are held`);
        runs.push(r);
      }
      const pickMed = (f) => median(runs.map(f));
      const r0 = runs[0];
      res[s.kind === 'm' ? 'marketer' : 'supervisor'] = { rows: pickMed((r) => r.rows), products_rows: pickMed((r) => r.products_rows),
        buffers: pickMed((r) => r.buffers), ms: pickMed((r) => r.ms), ms_all: runs.map((r) => r.ms), bytes: r0.bytes, gzip: r0.gzip,
        mode: runs.map((r) => r.answer.mode || 'delta').join(','), cards: r0.cards, patch_rows: r0.patch_rows, removed: (r0.answer.removed || []).length, retry_ms: r0.answer.retry_ms,
        remaining: r0.answer.remaining ? Object.keys(r0.answer.remaining).length : 0, profile: r0.profile, calls: r0.calls };
    }
    log(`wait probe ${label}: ${JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, { rows: v.rows, products: v.products_rows, buffers: v.buffers, ms: v.ms, gzip: v.gzip, cards: v.cards, patch_rows: v.patch_rows }])))}`);
    // --retry-probe (doc §27): the same viewer's call committed once (the first call of the audience, which keeps what it
    // computed), then measured again as a retry, and another member of the same team's first call; each the median of 3.
    if (args['retry-probe']) {
      for (const s of [m1, sup]) {
        const other = [...sessions, ...ctx.sessions].find((x) => x.kind === s.kind && x.team === s.team && x !== s);
        await probeCall(db, s, `select public.${rpcOf(s)}($1,$2)::text`, [s.cursor, null], { keep: true });
        const again = async (v) => {
          if (!v.cursor) v.cursor = cursorOf(v, p);
          const runs = [];
          for (let k = 0; k < 3; k++) runs.push(await probeCall(db, v, `select public.${rpcOf(v)}($1,$2)::text`, [v.cursor, null], { profile: true }));
          const med = (f) => median(runs.map(f));
          return { rows: med((r) => r.rows), products: med((r) => r.products_rows), buffers: med((r) => r.buffers), ms: med((r) => r.ms),
            ms_all: runs.map((r) => r.ms), gzip: runs[0].gzip, cards: runs[0].cards, patch_rows: runs[0].patch_rows,
            mode: runs.map((r) => r.answer.mode || 'delta').join(','), profile: runs[0].profile, tables: runs[0].tables };
        };
        const key = s.kind === 'm' ? 'marketer' : 'supervisor';
        res[key].retry = await again(s);
        if (other) res[key].other_member = await again(other);
      }
      log(`wait probe ${label}, after a committed first call: ${JSON.stringify(Object.fromEntries(Object.entries(res).map(([k, v]) => [k, { retry: v.retry, other_member: v.other_member }])))}`);
    }
    return res;
  };
  let probes;
  let repriced;
  try {
    // The store-wide offer alone (the narrow set of the window is empty: no other write since the cursors).
    // --no-offer (the control): the re-price alone, no wide event, so no answer waits.
    let offerOnly = null;
    if (!args['no-offer']) {
      await db.query(`insert into public.product_offers(id,title,kind,scope,discount_type,discount_value,starts_at,active,position,channels)
        values($1,'عرض شامل مع إعادة تسعير','discount','all','percent',4,now(),true,5,'{customer,personal}')`, [u(`load-all-narrow-${SKUS}-${Date.now()}`)]);
      offerOnly = await probeWait('store-wide offer alone');
    }
    // A re-price of REPRICE products of whole categories, in the same window (one statement, as a console bulk edit).
    repriced = (await db.query(`with t as (select p.id from public.products p join public.product_categories c on c.id=p.category_id
        where p.active and p.app_published order by c.position, p.id limit $1)
      update public.products p set price=p.price+1000 from t where p.id=t.id returning p.category_id`, [REPRICE])).rows;
    const both = await probeWait(`${args['no-offer'] ? 'no offer,' : 'store-wide offer and'} ${repriced.length} re-priced products`);
    probes = { offer_only: offerOnly, offer_and_reprice: both };
  } finally {
    for (const k of SLOTS) await hold.query(`select pg_advisory_unlock(${k})`).catch(() => {});
    await hold.end();
  }
  await db.end();
  const event = await wide(ctx, args['no-offer'] ? 'reprice_only' : 'store_wide_offer_reprice', limit, { prepared: { since } });
  return { reprice_products: repriced.length, reprice_categories: new Set(repriced.map((r) => r.category_id)).size, probes, event };
}

// ---------------------------------------------------------------- the memos' sizes
const MEMOS = ['catalogue_team_patches', 'catalogue_card_memo', 'catalogue_top_memo', 'catalogue_order_memo', 'catalogue_label_cache',
  'catalogue_changes', 'catalogue_window_memo'];
async function memoSizes(db) {
  const res = {};
  for (const t of MEMOS) {
    if (!(await db.query(`select to_regclass('naturecare_private.${t}') r`)).rows[0].r) continue;
    const r = (await db.query(`select count(*)::int n, pg_total_relation_size('naturecare_private.${t}')::bigint b from naturecare_private.${t}`)).rows[0];
    res[t] = { rows: r.n, mb: round(Number(r.b) / 2 ** 20, 1) };
  }
  return res;
}

// ---------------------------------------------------------------- a geography change under the paced day (--geo)
// One delivery area of the catalogue is switched off (an `A` change: every kept label is stale) while N sessions (the
// largest paced step, 1,000 by default) sync at option A's peak rate and orders keep arriving. Reported:
// - the time from the change's commit until no kept label is stale for it (every label computed again: the lap of
//   catalogue_label_advance, one step of up to 200 labels a writable sync, at most one a second), sampled every 2 s;
// - the cost of a sync while it converges against the same load just before (latency, DB ms and CPU a sync, gzip);
// - the waits of the pool's backends, sampled every 500 ms (no sync may wait on the label cache: no `PgSleep`, no
//   advisory or row lock), and the 55P03 answers;
// - delivery, as a device holds it: two samples of one marketer per team and five supervisors, outside the paced set,
//   start from the labels as they were just before the change (catalogue_labels(null), every label computed). Sample A
//   syncs once after the convergence; sample B once right after the change (its first check, the lap under way, most
//   labels still stale) and once after the convergence. Each answer's labels lane is
//   applied as the app does (`all`: replace; else `set` and `del`), and every product's label is compared with the
//   truth after the convergence (catalogue_labels(null) again, orders paused): `mismatched` must be 0.
const canon = (v) => (v === null || typeof v !== 'object' ? JSON.stringify(v)
  : Array.isArray(v) ? `[${v.map(canon).join(',')}]` : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canon(v[k])}`).join(',')}}`);
function applyLabels(state, lanes) {
  for (const l of lanes || []) {
    if (l.all) state.clear();
    for (const [p, k] of Object.entries(l.set || {})) state.set(p, canon(l.dict[k]));
    for (const p of l.del || []) state.delete(p);
  }
}
async function truthLabels(db) {
  const r = await db.query('select product_id::text p, label from naturecare_private.catalogue_labels(null)');
  return new Map(r.rows.map((x) => [x.p, canon(x.label)]));
}
async function geo(ctx, n) {
  const db = new Client(conn()); db.on('error', () => {}); await db.connect();
  await db.query('set statement_timeout = 0');
  const w = await writer(db, ctx);
  const ms = ctx.sessions.filter((s) => s.kind === 'm'); const ss = ctx.sessions.filter((s) => s.kind === 's');
  const nsup = Math.max(1, Math.min(TEAMS, Math.round(n / 200)));
  ctx.active = [...ms.slice(0, n), ...ss.slice(0, nsup)];
  const sampleA = [...ms.slice(n, n + TEAMS), ...ss.slice(nsup, nsup + 5)];
  const sampleB = [...ms.slice(n + TEAMS, n + 2 * TEAMS), ...ss.slice(nsup + 5, nsup + 10)];
  // 15 compressed minutes of writes, as before a ramp step: each session last synced at one of them.
  const minutes = [await point(db)];
  let owed = 0;
  for (let m = 1; m <= 15; m++) {
    owed += n * ORDER_RATE * 60;
    for (; owed >= 1; owed--) await w.order();
    await w.stock();
    minutes.push(await point(db));
  }
  for (const s of ctx.active) s.cursor = cursorOf(s, pick(minutes));
  const pool = new Pool({ ...conn(), max: POOL }); pool.on('error', () => {});
  const rate = ctx.active.length * SYNC_RATE;
  const writeEvery = 1000 / Math.max(n * ORDER_RATE, 1 / 60);
  // The paced load until `until()` says so (checked every 250 ms) or `maxS` seconds.
  const paced = async (maxS, until = () => false, onTick = async () => {}) => {
    await db.query('select pg_stat_statements_reset()');
    const out = freshOut(); out.labelsAll = 0; out.labelsSubset = 0; out.labelsSet = 0;
    const cpu0 = postgresCpu(cluster.pid);
    const started = performance.now(); const inflight = new Set();
    let next = 0; let nextWrite = writeEvery; let writes = 0; let tick = 0;
    for (;;) {
      const now = performance.now() - started;
      if (now >= maxS * 1000 || await until(now)) break;
      if (now >= tick) { tick += 250; await onTick(now); }
      if (now >= next) {
        const s = pick(ctx.active);
        const p = syncSession(pool, s, out).then((r) => {
          out.syncs++; out.bytes.push(r.bytes); out.gzip.push(r.gzip); out.mix[r.kind] = (out.mix[r.kind] || 0) + 1;
          for (const l of r.labels || []) { if (l.all) out.labelsAll++; else out.labelsSubset++; out.labelsSet += Object.keys(l.set || {}).length; }
        }).catch((e) => { out.errors++; if (e.code === '57014') out.timeouts = (out.timeouts || 0) + 1; if (out.errors < 4) log('geo sync error', e.message); });
        inflight.add(p); p.finally(() => inflight.delete(p));
        next += -Math.log(1 - random()) * 1000 / rate;
      }
      if (now >= nextWrite) {
        writes++;
        await w.order().catch((e) => log('write error', e.message));
        if (writes % 4 === 0) await w.stock();
        nextWrite += writeEvery;
      }
      await sleep(Math.max(0, Math.min(next, nextWrite, tick) - (performance.now() - started)));
    }
    await Promise.allSettled([...inflight]);
    const wall = (performance.now() - started) / 1000;
    const cpu1 = postgresCpu(cluster.pid);
    const st = await statementTotals(db);
    const syncs = Math.max(1, out.syncs);
    return { window_s: round(wall, 1), syncs: out.syncs, calls: out.calls, errors: out.errors, timeouts: out.timeouts || 0, busy: out.busy || 0,
      target_rate_per_s: round(rate, 3), rate_per_s: round(out.syncs / wall, 3),
      latency_ms: { p50: round(pct(out.latency, 50)), p95: round(pct(out.latency, 95)), p99: round(pct(out.latency, 99)), max: round(Math.max(0, ...out.latency)) },
      db_ms_per_sync: round(st.ms / syncs, 1), cpu_cores: round((cpu1 - cpu0) / wall, 3), cpu_ms_per_sync: round((cpu1 - cpu0) * 1000 / syncs, 1),
      gzip_per_sync: round(out.gzip.reduce((a, b) => a + b, 0) / syncs, 1), bytes_per_sync: round(out.bytes.reduce((a, b) => a + b, 0) / syncs, 1),
      labels_lanes: { all: out.labelsAll, subset: out.labelsSubset, labels_sent: out.labelsSet }, mix: out.mix };
  };
  // The waits of the backends serving the load (500 ms samples).
  const waits = {}; let samples = 0; let maxLabelWaits = 0;
  const mon = new Client(conn()); mon.on('error', () => {}); await mon.connect();
  const sampleWaits = async () => {
    const r = (await mon.query(`select coalesce(wait_event_type, 'cpu') t, coalesce(wait_event, '-') e, count(*)::int n from pg_stat_activity
      where datname = $1 and state = 'active' and pid <> pg_backend_pid() and backend_type = 'client backend' group by 1, 2`, [DB])).rows;
    samples++;
    let labelWaits = 0;
    for (const x of r) {
      const k = `${x.t}:${x.e}`; waits[k] = (waits[k] || 0) + x.n;
      if (x.e === 'PgSleep' || x.t === 'Lock') labelWaits += x.n;
    }
    maxLabelWaits = Math.max(maxLabelWaits, labelWaits);
  };

  log('geo: baseline');
  const baseline = await paced(45);
  // Orders paused: the labels before the change, and the samples' cursors and devices at that point.
  let t = performance.now();
  const before = await truthLabels(db);
  const truthMs = performance.now() - t;
  const p0 = await point(db);
  const devices = new Map();
  for (const s of [...sampleA, ...sampleB]) { s.cursor = cursorOf(s, p0); devices.set(s, new Map(before)); }
  // The change: one delivery area off.
  await db.query('begin');
  const area = (await db.query('update public.delivery_areas set active = false where id = (select id from public.delivery_areas where active order by id limit 1) returning id')).rows[0].id;
  const geoXid = (await db.query('select pg_current_xact_id()::text x')).rows[0].x;
  await db.query('commit');
  const t0 = performance.now();
  const staleSql = `select count(*)::int n from naturecare_private.catalogue_label_cache k
    where k.snap is null or not pg_visible_in_snapshot($1::xid8, k.snap)`;
  const stale0 = (await mon.query(staleSql, [geoXid])).rows[0].n;
  log('geo: area', area, 'off, stale labels', stale0);
  const progress = []; let stale = stale0; let lastCheck = -1e9; let doneAt = null; let bAt = null; let bDone = null; let bTook = null;
  const bSync = async () => {
    const o = freshOut();
    const tb = performance.now();
    for (const s of sampleB) { try { const r = await syncSession(pool, s, o); applyLabels(devices.get(s), r.labels); } catch (e) { log('geo sample B error', e.message); } }
    bTook = round((performance.now() - tb) / 1000, 1);
  };
  const converging = await paced(900, async (now) => {
    if (now - lastCheck >= 2000) {
      lastCheck = now;
      stale = (await mon.query(staleSql, [geoXid])).rows[0].n;
      const lap = (await mon.query('select lap_start is not null running, pos::text from naturecare_private.catalogue_label_lap')).rows[0];
      progress.push({ s: round(now / 1000, 1), stale, lap: lap.running });
      if (bAt === null && stale > 0) { bAt = round(now / 1000, 1); bDone = bSync(); }
      if (stale === 0 && doneAt === null) doneAt = now;
    }
    // Stop 5 s after the last stale label was computed (the flips' syncs in flight finish).
    return doneAt !== null && now - doneAt >= 5000;
  }, sampleWaits);
  if (bDone) await bDone;
  const recomputeS = doneAt === null ? null : round(doneAt / 1000, 1);
  const lapAfter = (await mon.query('select lap_start is not null running from naturecare_private.catalogue_label_lap')).rows[0].running;
  log('geo: recomputed in', recomputeS, 's, lap running', lapAfter, 'stale', stale);
  // Orders paused: the truth after, then each sample syncs once more from where its device is.
  t = performance.now();
  const after = await truthLabels(db);
  const truthAfterMs = performance.now() - t;
  const changed = [...after.keys()].filter((p) => before.get(p) !== after.get(p)).length + [...before.keys()].filter((p) => !after.has(p)).length;
  const delivery = async (sample) => {
    const o = freshOut(); let mismatched = 0; let devicesOff = 0; let gzipSum = 0; let errors = 0;
    for (const s of sample) {
      try { const r = await syncSession(pool, s, o); applyLabels(devices.get(s), r.labels); gzipSum += r.gzip; } catch (e) { errors++; log('geo delivery error', e.message); continue; }
      const d = devices.get(s); let off = 0;
      for (const p of new Set([...d.keys(), ...after.keys()])) if (d.get(p) !== after.get(p)) off++;
      mismatched += off; if (off) devicesOff++;
    }
    return { devices: sample.length, errors, devices_off: devicesOff, mismatched_labels: mismatched, gzip_per_sync: round(gzipSum / Math.max(1, sample.length), 1),
      latency_ms: { p50: round(pct(o.latency, 50)), p95: round(pct(o.latency, 95)), max: round(Math.max(0, ...o.latency)) } };
  };
  const deliveredA = await delivery(sampleA);
  const deliveredB = await delivery(sampleB);
  await pool.end(); await mon.end(); await db.end();
  const res = { sessions: ctx.active.length, area, stale_labels_at_change: stale0, labels_changed: changed, recompute_s: recomputeS,
    stale_left: stale, lap_running_after: lapAfter, sample_b_at_s: bAt, sample_b_s: bTook, progress,
    truth_ms: { before: round(truthMs), after: round(truthAfterMs) },
    baseline, converging,
    waits: { samples, by_event: waits, max_label_waits_in_a_sample: maxLabelWaits },
    delivered_after: deliveredA, delivered_during_then_after: deliveredB };
  log('geo', JSON.stringify({ ...res, progress: undefined }));
  return res;
}

// ---------------------------------------------------------------- the day of §13 (T15 recomputes it from the file)
// `daily` takes its ms and bytes per sync from the top step (10,000 sessions), as T15 does: on this container that step
// is saturated, so it is the pessimistic day. `daily.paced` takes them from the largest step that keeps pace (rate ≥
// 0.95 × target and p99 ≤ 2 s), where a sync's time does not include contention for the container's cores.
function dayModel(ramp, wides, old, boundary = []) {
  const top = ramp.reduce((a, b) => (b.sessions > a.sessions ? b : a));
  const paced = ramp.filter((x) => x.rate_per_s >= x.target_rate_per_s * 0.95 && x.latency_ms.p99 <= 2000);
  const base = paced.length ? paced.reduce((a, b) => (b.sessions > a.sessions ? b : a)) : top;
  const syncsPerDay = (MODEL.marketers + MODEL.supervisors) * (MODEL.event_syncs_per_day + MODEL.safety_syncs_per_day);
  // The DB time of a sync at a step: its statements' time, or the cluster's CPU when that is lower.
  const msOf = (x) => Math.min(x.db_exec_ms, x.cpu_cores * x.window_s * 1000) / x.syncs;
  const widest = wides.reduce((a, b) => (b.all_cpu_core_s > a.all_cpu_core_s ? b : a));
  const wideGzip = Math.max(...wides.map((x) => x.all_gzip_bytes));
  const peakRate = syncsPerDay / (MODEL.day_hours * 3600) * MODEL.peak_factor;
  const dayOf = (x) => { const ms = msOf(x); return { step_sessions: x.sessions, ms_per_sync: ms, gzip_per_sync: x.gzip_bytes / x.syncs,
    peak_cores: peakRate * ms / 1000, core_hours_per_day: (syncsPerDay * ms / 1000 + widest.all_cpu_core_s) / 3600,
    egress_gb_per_day: (syncsPerDay * (x.gzip_bytes / x.syncs) + wideGzip) / 1e9 }; };
  return { syncs_per_day: syncsPerDay, ...dayOf(top), peak_syncs_per_s: peakRate,
    wide_event: widest.event, wide_event_core_hours: widest.all_cpu_core_s / 3600, wide_event_gb: wideGzip / 1e9,
    paced: dayOf(base),
    // The day with the heaviest wide event among the three of §20.6 and the boundary case (informational).
    ...(boundary.length ? { with_boundary: dayModel(ramp, [...wides, ...boundary], old) } : {}),
    before_peak_cores_same_cadence: peakRate * old.ms_mean / 1000,
    before_egress_gb_per_day_same_cadence: syncsPerDay * old.gzip / 1e9 };
}

// ---------------------------------------------------------------- main
(async () => {
  // --recompute-day: the day of every run in --out, from that run's own measurements (no cluster, nothing measured).
  if (args['recompute-day']) {
    const measure = JSON.parse(fs.readFileSync(OUT, 'utf8'));
    for (const run of Object.values(measure.runs)) {
      run.daily = dayModel(run.ramp, run.wide, run.before, run.wide_boundary || []);
      log(run.skus, 'daily', JSON.stringify(run.daily));
    }
    fs.writeFileSync(OUT, JSON.stringify(measure, null, 1) + '\n');
    return;
  }
  cluster = startCluster();
  const env = { postgres: run(path.join(BIN, 'postgres'), ['--version']).trim().replace(/^.* /, ''), cores: os.cpus().length,
    cpu: os.cpus()[0]?.model, memory_gb: Math.round(os.totalmem() / 2 ** 30), pool: POOL, shared_buffers: '1GB', jit: 'off',
    note: 'A local simulation on one container (its cores, a Unix socket, no network): rows, buffers, function calls and bytes carry over to production; times and cores scale with the CPU. Never run against production or preview.' };
  try {
    await build();
    // --build-only: build (or reuse) the database and stop, so that a copy of the cluster can serve several runs that each
    // start from the same state (cp -a of the stopped cluster, one copy a run).
    if (args['build-only']) return;
    const db = new Client(conn()); await db.connect();
    const epoch = (await db.query('select coalesce(schema_epoch,1) e from naturecare_private.catalogue_log_state')).rows[0]?.e ?? 1;
    const ctx = {
      singles: Array.from({ length: SKUS - 800 }, (_, i) => u('p' + (i + 1))),
      options: Array.from({ length: 200 }, (_, f) => u(`f${f + 1}o${2 + (f % 3)}`)),
      warehouse: u('wh1'),
      teamIds: Array.from({ length: TEAMS }, (_, t) => u('team' + (t + 1))),
      limited: (await db.query(`select id, title, coalesce(product_ids[1], (select p.id from public.products p where p.category_id=f.category_id limit 1)) product
        from public.product_offers f where total_limit is not null and kind not in ('delivery','basket') and active order by position`)).rows.filter((r) => r.product),
    };
    ctx.sessions = [];
    for (let i = 1; i <= MARKETERS; i++) {
      ctx.sessions.push({ kind: 'm', uid: u('lu' + i), email: `l${i}@load.test`, member: u('lmm' + i), team: u('team' + (1 + (i % TEAMS))) });
    }
    for (let t = 1; t <= TEAMS; t++) ctx.sessions.push({ kind: 's', uid: u('supu' + t), email: `sup${t}@load.test`, team: u('team' + t) });
    for (const s of ctx.sessions) s.view = viewOf(s, epoch);
    // A marketer whose team is the first team in the list leads the probes.
    ctx.sessions.sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'm' ? -1 : 1));
    log(`${ctx.sessions.length} sessions, ${ctx.limited.length} limited offers`);

    // The first download of each team (paged), and its top-level hash for every member's cursor.
    const pool = new Pool({ ...conn(), max: 4 }); pool.on('error', () => {});
    const first = []; const tops = new Map();
    const leaders = [...new Map(ctx.sessions.map((s) => [`${s.kind}|${s.team}`, s])).values()];
    let li = 0; let cards = 0;
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (;;) {
        const s = leaders[li++]; if (!s) return;
        const o = freshOut(); const t0 = performance.now();
        s.cursor = null;
        const r = await syncSession(pool, s, o);
        if (!r.complete) throw new Error('the first download must be a complete set');
        tops.set(`${s.kind}|${s.team}`, s.cursor.split('.')[2]);
        first.push({ kind: s.kind, pages: r.pages, bytes: r.bytes, gzip: r.gzip, ms: performance.now() - t0, db_ms: o.latency.reduce((a, b) => a + b, 0) });
        if (s.kind === 'm') cards = Math.max(cards, r.cards);
      }
    }));
    await pool.end();
    for (const s of ctx.sessions) s.top = tops.get(`${s.kind}|${s.team}`);
    const mean = (xs) => xs.reduce((a, b) => a + b, 0) / xs.length;
    const fm = first.filter((x) => x.kind === 'm');
    const firstDownload = { marketer: { pages: fm[0].pages, bytes: Math.round(mean(fm.map((x) => x.bytes))), gzip: Math.round(mean(fm.map((x) => x.gzip))),
      server_ms: Math.round(mean(fm.map((x) => x.db_ms))) }, downloads: first.length };
    log('first downloads', JSON.stringify(firstDownload), 'cards', cards);
    await db.end();

    // --wide-only [--events a,b] [--wide-slots n]: the wide events alone on the built database (step 6 iterations);
    // the measure file is left alone unless --out names another file, where they are written under runs[<skus>].wide_only.
    if (args['wide-only']) {
      const adm = new Client(conn()); await adm.connect();
      if (args['wide-slots']) await adm.query(`alter database ${DB} set naturecare.catalogue_wide_slots = '${Number(args['wide-slots'])}'`);
      else await adm.query(`alter database ${DB} reset naturecare.catalogue_wide_slots`);
      await adm.end();
      const limit = args['wide-sessions'] && args['wide-sessions'] !== 'all' ? Number(args['wide-sessions']) : null;
      const res = [];
      for (const e of (args.events || 'team_margin,team_margin_again,store_wide_offer,tier_revision,store_wide_offer_past').split(',')) res.push(await wide(ctx, e, limit));
      if (args.out) {
        const m = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { schema: 1, runs: {} };
        (m.runs[String(SKUS)] = m.runs[String(SKUS)] || {}).wide_only = { generated_at: new Date().toISOString(), slots: args['wide-slots'] || 'default', wide: res };
        fs.writeFileSync(OUT, JSON.stringify(m, null, 1) + '\n');
      }
      return;
    }
    // --wait-narrow-only: the wide event with a 400-product re-price alone on the built database (waitNarrow above);
    // written under runs[<skus>].wait_narrow of --out, the rest of the file left alone.
    if (args['wait-narrow-only']) {
      const limit = args['wide-sessions'] && args['wide-sessions'] !== 'all' ? Number(args['wide-sessions']) : null;
      const wn = await waitNarrow(ctx, limit);
      { const adm = new Client(conn()); await adm.connect(); wn.memo_after = await memoSizes(adm); await adm.end(); }
      const m = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { schema: 1, runs: {} };
      (m.runs[String(SKUS)] = m.runs[String(SKUS)] || {}).wait_narrow = { generated_at: new Date().toISOString(), ...wn };
      fs.writeFileSync(OUT, JSON.stringify(m, null, 1) + '\n');
      log('wrote', path.relative(root, OUT));
      return;
    }
    // --geo-only: the geography change alone on the built database (scripts/perf, a re-run of the --geo phase); written
    // under runs[<skus>].geo of --out with the memos' sizes after it, the rest of the file left alone.
    if (args['geo-only']) {
      const g = await geo(ctx, Number(args['geo-sessions'] || 1000));
      const adm = new Client(conn()); await adm.connect(); const sizes = await memoSizes(adm); await adm.end();
      const m = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { schema: 1, runs: {} };
      const r = (m.runs[String(SKUS)] = m.runs[String(SKUS)] || {});
      r.geo = { generated_at: new Date().toISOString(), ...g }; r.memo_after_geo = sizes;
      fs.writeFileSync(OUT, JSON.stringify(m, null, 1) + '\n');
      log('wrote', path.relative(root, OUT));
      return;
    }
    const probes = await probe(ctx);
    log('probe', JSON.stringify(Object.fromEntries(Object.entries(probes).map(([k, v]) => [k, { rows: v.products_rows, buffers: v.buffers, bytes: v.bytes, ms: v.ms }]))));
    if (PROFILE) for (const [k, v] of Object.entries(probes)) log('profile', k, v.profile);
    // --probe-only: the probes alone (for profiling), nothing written.
    if (args['probe-only']) return;
    const old = await before(ctx);
    const ramp = [];
    for (const n of STEPS) ramp.push(await step(ctx, n, old));
    // --ramp-only (profiling a step with LOAD_PROFILE=1): the ramp alone, written under runs[<skus>].ramp_only of --out.
    if (args['ramp-only']) {
      const m = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { schema: 1, runs: {} };
      (m.runs[String(SKUS)] = m.runs[String(SKUS)] || {}).ramp_only = { generated_at: new Date().toISOString(), profile: PROFILE, before: old, ramp };
      fs.writeFileSync(OUT, JSON.stringify(m, null, 1) + '\n');
      return;
    }
    const wides = [];
    const limit = args['wide-sessions'] && args['wide-sessions'] !== 'all' ? Number(args['wide-sessions']) : null;
    for (const e of ['team_margin', 'team_margin_again', 'store_wide_offer', 'tier_revision']) wides.push(await wide(ctx, e, limit));
    // store_wide_offer_past: a store-wide offer that started a minute before the cursors (its window boundary lies
    // between a base page and the cursors), the heaviest case of a store-wide offer start (§20.1, §20.6). In the day
    // through daily.with_boundary.
    const boundary = [await wide(ctx, 'store_wide_offer_past', limit)];
    // --geo: a geography change under the paced day (1,000 sessions by default), after the wide events.
    const geography = args.geo ? await geo(ctx, Number(args['geo-sessions'] || 1000)) : undefined;
    // The memos at the end of the day (the night script reports them after the night).
    const adm = new Client(conn()); await adm.connect(); const memoEnd = await memoSizes(adm); await adm.end();
    log('memos at the end of the day', JSON.stringify(memoEnd));

    const daily = dayModel(ramp, wides, old, boundary);
    log('daily', JSON.stringify(daily));

    const measure = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, 'utf8')) : { schema: 1, runs: {} };
    measure.schema = 1;
    measure.script = 'scripts/perf/catalogue-delta-load.cjs';
    measure.environment = env;
    measure.model = MODEL;
    measure.runs[String(SKUS)] = { skus: SKUS, cards, teams: TEAMS, generated_at: new Date().toISOString(), window_s: WINDOW,
      first_download: firstDownload, probe: probes, before: old, ramp, wide: wides, wide_boundary: boundary, daily,
      ...(geography ? { geo: geography } : {}), memo_end_of_day: memoEnd };
    fs.mkdirSync(path.dirname(OUT), { recursive: true });
    fs.writeFileSync(OUT, JSON.stringify(measure, null, 1) + '\n');
    log('wrote', path.relative(root, OUT));
  } finally {
    cluster.stop();
    if (!args.keep) fs.rmSync(cluster.dir, { recursive: true, force: true });
  }
})().catch((e) => { console.error(e); process.exitCode = 1; });
