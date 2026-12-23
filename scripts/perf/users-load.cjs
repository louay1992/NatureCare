// A thousand virtual users on the real functions of the apps, on a private local PostgreSQL 17. Synthetic data only: it
// takes a cluster directory built by catalogue-delta-load.cjs, talks to the Unix socket in that directory and never reads
// a database URL, so it cannot reach production or the preview.
//
//   node scripts/perf/catalogue-delta-load.cjs --skus 2000 --keep /var/tmp/nc-load --build-only      (once, 1-2 minutes)
//   node scripts/perf/users-load.cjs --dir /var/tmp/nc-load [--steps 100,300,1000] [--seconds 60] [--cpus 2]
//     [--pool 10] [--think 10] [--sell 12] [--scenario browse|rush|store|all] [--probe-only | --no-probe] [--old-app] [--out <file>]
//
// What a virtual user is: a phone (or a console) that opens its app and then browses.
// - Opening sends the calls the app sends (apps/marketer/src/live and live/supervisor, apps/captain/src/services/api.ts
//   load(), and in the console load() and its home), at most 5 at once from a phone (OkHttp's limit per host) and 6 from the
//   console (its ReadPool).
// - Browsing sends one screen's calls, then waits a think time (--think seconds on average, 0.5x to 1.5x).
// - One marketer screen in twelve (--sell) quotes an order and submits it, so writes run under the reads. That is an order
//   every two minutes from each marketer, far more than a real day; --sell 120 is one every twenty minutes.
// The mix of 1,000: 890 marketers, 50 supervisors, 40 captains, 20 console sessions.
// Not in it: photos and files (Storage and its CDN), the Edge Functions, Realtime, sign-in, a first install's whole catalogue
// (every phone here holds one), the order tracking page and the screens nobody opens often.
//
// What stands for the server: PostgREST's pool (--pool connections, a request that waits 10 s for one fails, as PGRST003
// does), each call in its own transaction with the role, the claims, its statement timeout (8 s, 3 s without an account) and the pre-request check
// (enforce_subscription_request), and PostgreSQL pinned to --cpus cores with 256 MB of shared buffers, as the project's
// Micro instance has. A call that takes over 15 s in all is a failure too: the apps give up at 15 s (requestRpc).
//
// Steps of "rush": every user of the step opens the app at a random moment of the window and then browses until it ends.
// Steps of "browse": the users already have the app open. Each step starts with the queue empty.
// Steps of "store": customers without an account, each opening a seller's link once at a random moment of the window (the
// customer app reads the store once and keeps it). Forty stores of 30 products, ten of 200.
// The window must be long enough for the queue to settle: with 12 seconds, 1,000 users looked served while 700 calls waited.
// The times come from this machine's cores, not from production; the call counts, rows and the order of the slow
// functions carry over. «served» counts the calls answered within the window, «asked» all that were sent.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { Client, Pool } = require('pg');

const args = Object.fromEntries(process.argv.slice(2).reduce((acc, a, i, all) => {
  if (a.startsWith('--')) acc.push([a.slice(2), all[i + 1] && !all[i + 1].startsWith('--') ? all[i + 1] : 'true']);
  return acc;
}, []));
const DIR = path.resolve(args.dir || '/var/tmp/nc-load');
const STEPS = (args.steps || '100,300,1000').split(',').map(Number);
const SECONDS = Number(args.seconds || 60);
const POOL = Number(args.pool || 10);
const CPUS = Number(args.cpus || 2);
const THINK = Number(args.think || 10);
const SELL = Number(args.sell || 12);
const SCENARIO = args.scenario || 'all';
const ACQUIRE_MS = 10000;
const CLIENT_MS = 15000;
const BIN = process.env.NC_PG17_BIN || '/usr/lib/postgresql/17/bin';
const DB = 'catalogue_load';
if (!fs.existsSync(path.join(DIR, 'data/PG_VERSION'))) throw new Error(`no cluster in ${DIR}: build it with catalogue-delta-load.cjs --keep ${DIR} --build-only`);

const md5 = (t) => crypto.createHash('md5').update(t).digest('hex');
const u = (t) => md5(t).replace(/^(.{8})(.{4})(.{4})(.{4})/, '$1-$2-$3-$4-');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const pct = (xs, p) => { if (!xs.length) return 0; const s = [...xs].sort((a, b) => a - b); return Math.round(s[Math.min(s.length - 1, Math.floor(p / 100 * s.length))]); };
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;
let rand = 0x9e3779b9;   // deterministic
const random = () => { rand ^= rand << 13; rand ^= rand >>> 17; rand ^= rand << 5; return ((rand >>> 0) % 1e9) / 1e9; };
const pick = (xs) => xs[Math.floor(random() * xs.length)];

// ---------------------------------------------------------------- the server
const asPostgres = process.getuid?.() === 0 ? ['runuser', '-u', 'postgres', '--'] : [];
function pgCtl(...rest) {
  const full = [...asPostgres, path.join(BIN, 'pg_ctl'), '-D', path.join(DIR, 'data'), '-w', '-t', '60', ...rest];
  const r = spawnSync(full[0], full.slice(1), { encoding: 'utf8', stdio: ['ignore', 'ignore', 'pipe'] });
  if (r.status !== 0) throw new Error('pg_ctl: ' + r.stderr);
}
const running = () => fs.existsSync(path.join(DIR, 'data/postmaster.pid'));
function start() {
  if (running()) pgCtl('stop', '-m', 'fast');
  pgCtl('-l', path.join(DIR, 'server.log'), '-o', '-c shared_buffers=256MB -c work_mem=2184kB -c max_connections=60 -c autovacuum_naptime=60', 'start');
  const pid = Number(fs.readFileSync(path.join(DIR, 'data/postmaster.pid'), 'utf8').split('\n')[0]);
  // The backends inherit the postmaster's cores; the virtual users keep the others.
  if (CPUS < os.cpus().length) {
    spawnSync('taskset', ['-a', '-p', '-c', `0-${CPUS - 1}`, String(pid)]);
    for (const p of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x))) {
      try { if (Number(fs.readFileSync(`/proc/${p}/stat`, 'utf8').split(') ')[1].split(' ')[1]) === pid) spawnSync('taskset', ['-p', '-c', `0-${CPUS - 1}`, p]); } catch { /* gone */ }
    }
    spawnSync('taskset', ['-a', '-p', '-c', `${CPUS}-${os.cpus().length - 1}`, String(process.pid)]);
  }
  return pid;
}
function postgresCpu(pid) {
  const fields = (p) => { try { const s = fs.readFileSync(`/proc/${p}/stat`, 'utf8'); return s.slice(s.lastIndexOf(')') + 2).split(' '); } catch { return null; } };
  const own = fields(pid); let ticks = Number(own[11]) + Number(own[12]) + Number(own[13]) + Number(own[14]);
  for (const p of fs.readdirSync('/proc').filter((x) => /^\d+$/.test(x))) { const f = fields(p); if (f && Number(f[1]) === pid) ticks += Number(f[11]) + Number(f[12]); }
  return ticks / 100;
}
const conn = { host: DIR, port: 5432, user: 'postgres', database: DB };

// ---------------------------------------------------------------- the users
// Sessions for the seeded marketers who own the orders (mu1..mu5400): the seed gives only the first 50 of them one.
async function prepare(db) {
  await db.query(`begin; set local session_replication_role = replica;
    insert into auth.sessions(id,user_id) select md5('mu'||i)::uuid,md5('mu'||i)::uuid from generate_series(1,5400) i on conflict do nothing;
    insert into naturecare_private.otp_verified_sessions(session_id,user_id) select md5('mu'||i)::uuid,md5('mu'||i)::uuid from generate_series(1,5400) i on conflict do nothing;
    insert into auth.sessions(id,user_id) select md5('supu'||i)::uuid,md5('supu'||i)::uuid from generate_series(1,100) i on conflict do nothing;
    insert into naturecare_private.otp_verified_sessions(session_id,user_id) select md5('supu'||i)::uuid,md5('supu'||i)::uuid from generate_series(1,100) i on conflict do nothing;
    insert into public.seller_stores(id,seller_auth_id,code,display_name,status,published_revision,published_at)
      select md5('store'||i)::uuid,md5('mu'||i)::uuid,'LOAD'||lpad(i::text,3,'0'),'Load store '||i,'active',1,now() from generate_series(1,50) i on conflict do nothing;
    insert into public.seller_showcases(store_id,draft,published,prices)
      select md5('store'||i)::uuid,'{}','{}',(select jsonb_object_agg(p.id,1000) from (select id from public.products order by md5(id::text||i) limit case when i%5=0 then 200 else 30 end) p)
      from generate_series(1,50) i on conflict do nothing;
    commit;`);
}
const claims = (s) => {
  if (s.role === 'anon') return '{"role":"anon"}';
  const at = Math.floor(Date.now() / 1000) - 60;
  return JSON.stringify({ email: s.email, sub: s.uid, role: 'authenticated', aal: 'aal2', iat: at, session_id: s.uid, amr: [{ method: 'password', timestamp: at }] });
};
const guest = (i) => ({ kind: 'customer', role: 'anon', limit: 5, store: 'LOAD' + String(1 + i % 50).padStart(3, '0') });
function userOf(i) {
  const k = i % 100;
  if (k < 2) { const n = 1 + Math.floor(i / 100) * 2 + k; return { kind: 'console', limit: 6, uid: u('admin'), email: 'admin@load.test', n }; }
  if (k < 6) { const n = 1 + (Math.floor(i / 100) * 4 + k - 2) % 40; return { kind: 'captain', limit: 5, uid: u('capu' + n), email: `cap${n}@load.test`, captain: u('cap' + n), warehouse: u('wh' + (1 + n % 3)) }; }
  if (k < 11) { const n = 1 + (Math.floor(i / 100) * 5 + k - 6) % 50; return { kind: 'supervisor', limit: 5, uid: u('supu' + n), email: `sup${n}@load.test`, team: u('team' + n) }; }
  // Marketers across the seed's skew: some with thousands of orders, most with a few dozen.
  const j = (i * 37) % 1350; const n = 1 + Math.floor(j / 50) * 200 + j % 50;   // the first 50 teams
  return { kind: 'marketer', limit: 5, uid: u('mu' + n), email: `m${n}@load.test`, member: u('mm' + n), team: u('team' + (1 + n % 200)) };
}

// ---------------------------------------------------------------- what they send
const f = (name, sig = '', params = () => []) => ({ name, sql: `select public.${name}(${sig})::text r`, params });
const rows = (name, body, params) => ({ name: 'table ' + name, sql: `select coalesce(jsonb_agg(to_jsonb(x)),'[]')::text r from (${body}) x`, params: params || (() => []) });
const setRows = (name, sig, params) => ({ name, sql: `select coalesce(jsonb_agg(to_jsonb(x)),'[]')::text r from public.${name}(${sig}) x`, params: params || (() => []) });
// What the shell asks about the balance purchase: the light read, or with --old-app what the app sent before 20261224012000.
const BALANCE = args['old-app']
  ? { marketer: f('personal_order_context'), supervisor: f('supervisor_personal_order_context') }
  : { marketer: f('personal_order_access', 'false'), supervisor: f('personal_order_access', 'true') };
const today = () => new Date().toISOString().slice(0, 10);
const OPEN = {
  marketer: [
    [f('marketer_session_check'), f('staff_my_profile'), f('my_access')],
    [f('catalogue_sync', '$1,$2', (s) => [s.cursor || null, null]),
      f('marketer_order_window', '$1::timestamptz,$2::uuid', () => [null, null]), f('marketer_shipping_orders'), f('marketer_order_stock_holds'),
      f('marketer_order_edit_requests'), f('marketer_club_refresh'), f('marketer_live_orders'), f('marketer_activity'), f('marketer_scheduled_cards'),
      f('marketer_ambience'), f('earnings_my_statement'), f('marketer_profit_preferences'), f('marketer_home_preferences'), f('marketer_account'),
      f('marketer_deputy_space'), BALANCE.marketer, f('app_brand_logo', "'marketer'"), f('invest_home')],
  ],
  supervisor: [
    [f('supervisor_session'), f('staff_my_profile')],
    [f('supervisor_catalogue_sync', '$1,$2', (s) => [s.cursor || null, null]), BALANCE.supervisor,
      f('supervisor_home', '$1::uuid,30', (s) => [s.team]), f('app_brand_logo', "'supervisor'")],
  ],
  customer: [[f('customer_store', '$1', (s) => [s.store])]],
  captain: [
    [f('subscription_access')],
    [setRows('working_orders', '200,$1::uuid', (s) => [s.captain]),
      rows('stock', 'select s.product_id,s.qty,p.name from public.stock s join public.products p on p.id=s.product_id where s.warehouse_id=$1::uuid', (s) => [s.warehouse]),
      rows('captain_payments', 'select amount,note,created_at,kind from public.captain_payments where captain_id=$1::uuid order by created_at desc limit 100', (s) => [s.captain]),
      rows('captain_balances', 'select * from public.captain_balances where captain_id=$1::uuid', (s) => [s.captain]),
      rows('settings', 'select key,value from public.settings'),
      rows('price_requests', 'select id,order_id,status,old_total,new_total,reason,admin_note,created_at,decided_at from public.price_requests where captain_id=$1::uuid order by created_at desc limit 300', (s) => [s.captain]),
      rows('notifications', "select * from public.notifications where audience='captain' and captain_id=$1::uuid order by created_at desc limit 150", (s) => [s.captain]),
      f('captain_workbench'), f('captain_withdrawals'), f('captain_stock'), f('captain_operations'),
      f('peer_transfer_page', `'{"direction":"incoming","status":"open"}',0`), f('peer_stock_request_page', `'{"direction":"incoming","status":"requested"}',0`),
      f('captain_stock_holds'), f('captain_wait_supply')],
  ],
  console: [
    [f('commerce_admin_data'), f('commerce_operations_summary'), f('admin_products'), setRows('working_orders', '300'),
      rows('captains', 'select id,name,phone,delivery_fee,active,warehouse_id from public.captains order by id limit 1000'),
      rows('captain_balances', 'select captain_id,name,delivered_total,fees_total,paid_total,balance from public.captain_balances order by captain_id limit 1000'),
      rows('captain_payments', 'select captain_id,amount,note,created_at,kind from public.captain_payments order by created_at desc limit 100'),
      rows('notifications', "select title,body,created_at,kind from public.notifications where audience='admin' order by created_at desc limit 100"),
      f('commerce_sales_results'), rows('price_requests', "select id,order_id,status,reason,old_total,new_total from public.price_requests where status='pending' order by created_at"),
      f('earnings_admin_overview'), f('admin_leadership_summary'), f('admin_attention'), f('admin_stock_attention'),
      f('admin_wait_supply_drafts'), f('admin_open_inquiry_count'), f('admin_home_trends', '14')],
    [f('admin_profitability_report', '$1::jsonb', () => [{ from: today(), to: today(), date_basis: 'delivered', limit: 1 }])],
  ],
};
// One screen of browsing: the calls it sends together.
const ORDERS = f('marketer_order_window', '$1::timestamptz,$2::uuid', () => [null, null]);
const SCREENS = {
  marketer: [
    () => [f('catalogue_sync', '$1,$2', (s) => [s.cursor || null, null])],
    () => [ORDERS, f('marketer_shipping_orders'), f('marketer_order_stock_holds')],
    () => [f('marketer_order_followup', '$1::uuid', (s) => [s.order]), f('commerce_my_order_events', '$1::uuid', (s) => [s.order])],
    () => [f('marketer_activity')], () => [f('earnings_my_statement')], () => [f('marketer_club_refresh')],
    () => [f('marketer_live_orders')],
  ],
  supervisor: [
    () => [f('supervisor_home', '$1::uuid,30', (s) => [s.team])],
    () => [f('supervisor_members', "$1::uuid,'all',null,30,30,0", (s) => [s.team])],
    () => [f('supervisor_team_orders', "$1::uuid,'all',30,null,null,null,30", (s) => [s.team])],
    () => [f('supervisor_catalogue_sync', '$1,$2', (s) => [s.cursor || null, null])],
    () => [BALANCE.supervisor],
  ],
  captain: [
    () => [f('captain_live_digest')], () => [setRows('working_orders', '200,$1::uuid', (s) => [s.captain]), f('captain_stock_holds')],
    () => [OPEN.captain[1][3]], () => [f('captain_stock')],
  ],
  console: [
    () => [f('admin_order_directory', '$1::jsonb,50,0', () => [{}])],
    () => [f('commerce_operations_summary'), setRows('working_orders', '300')],
    () => [f('admin_products')], () => [f('earnings_admin_overview')],
  ],
};
const QUOTE = f('commerce_quote_order', '$1::uuid,$2::uuid,$3::jsonb', (s) => [s.sale.province, s.sale.area, JSON.stringify(s.sale.items)]);
const SUBMIT = f('commerce_submit_order', '$1::uuid,$2,$3::uuid,$4::uuid,$5::jsonb,$6::jsonb',
  (s) => [crypto.randomUUID(), s.sale.revision, s.sale.province, s.sale.area, JSON.stringify(s.sale.customer), JSON.stringify(s.sale.items)]);
const saleOf = () => {
  const area = 1 + Math.floor(random() * 140);
  return { area: u('area' + area), province: u('prov' + (1 + area % 14)),
    items: [{ product_id: u('p' + (1 + Math.floor(random() * 1200))), qty: 1, profit: 5000 }],
    customer: { name: 'load test', phone: '093' + String(Math.floor(random() * 1e7)).padStart(7, '0'), address: 'load test street 1' } };
};

// ---------------------------------------------------------------- one call as PostgREST runs it
class Gate {   // PostgREST's pool: a first-in first-out wait with a limit
  constructor(pool, size) { this.pool = pool; this.free = size; this.queue = []; }
  take() {
    if (this.free > 0) { this.free--; return Promise.resolve(); }
    return new Promise((resolve, reject) => {
      const w = { resolve, dead: false };
      w.timer = setTimeout(() => { w.dead = true; reject(Object.assign(new Error('pool'), { code: 'PGRST003' })); }, ACQUIRE_MS);
      this.queue.push(w);
    });
  }
  give() {
    for (;;) { const w = this.queue.shift(); if (!w) { this.free++; return; } if (w.dead) continue; clearTimeout(w.timer); w.resolve(); return; }
  }
}
async function call(gate, s, c, out) {
  const t0 = performance.now();
  let waited = 0; let ran = 0; let error = null; let text = null; const limit = s.role === 'anon' ? 3 : 8;
  try {
    try { await gate.take(); ran = 1; } finally { waited = performance.now() - t0; }
    const db = await gate.pool.connect();
    try {
      await db.query(`begin; set local role ${s.role || 'authenticated'}; set local statement_timeout = '${limit}s'`);
      await db.query("select set_config('request.jwt.claims',$1,true),set_config('request.path',$2,true)", [claims(s), c.name.startsWith('table ') ? '/' + c.name.slice(6) : '/rpc/' + c.name]);
      await db.query('select public.enforce_subscription_request()');
      text = (await db.query(c.sql, c.params(s))).rows[0]?.r ?? null;
      await db.query('commit');
    } catch (e) { error = e; await db.query('rollback').catch(() => {}); } finally { db.release(); gate.give(); }
  } catch (e) { error = e; }
  const ms = performance.now() - t0;
  if (!error && ms > CLIENT_MS) error = Object.assign(new Error('client gave up'), { code: 'CLIENT15S' });
  if (out && !out.closed) {
    const x = out.calls[c.name] || (out.calls[c.name] = { n: 0, ran: 0, ms: [], work: 0, errors: {} });
    x.n++; x.ran += ran; x.ms.push(ms); x.work += ms - waited; out.ms.push(ms); out.wait.push(waited);
    if (text) out.bytes += Buffer.byteLength(text);
    if (!error && performance.now() < out.until) out.served++;
    if (error) { const code = error.code === '57014' ? `TIMEOUT${limit}S` : error.code || error.message; x.errors[code] = (x.errors[code] || 0) + 1; out.errors[code] = (out.errors[code] || 0) + 1; x.sample ||= error.message; }
  }
  if (error) throw error;
  return text;
}
async function together(gate, s, list, out) {   // at most s.limit at once, as the phone's network layer does
  const todo = [...list]; let failed = 0; const texts = {};
  await Promise.all(Array.from({ length: Math.min(s.limit, todo.length) }, async () => {
    for (let c = todo.shift(); c; c = todo.shift()) { try { texts[c.name] = await call(gate, s, c, out); } catch { failed++; } }
  }));
  return { failed, texts };
}
function learn(s, texts) {
  const sync = texts.catalogue_sync || texts.supervisor_catalogue_sync;
  if (sync) { const a = JSON.parse(sync); if (a.cursor) s.cursor = a.cursor; }
  if (texts.marketer_order_window) { const list = JSON.parse(texts.marketer_order_window).rows || []; if (list.length) s.order = pick(list.slice(0, 20)).id; }
}
async function open(gate, s, out) {
  const t0 = performance.now(); let failed = 0;
  for (const wave of OPEN[s.kind]) { const r = await together(gate, s, wave, out); failed += r.failed; learn(s, r.texts); }
  if (out && !out.closed) { const x = out.opens[s.kind] || (out.opens[s.kind] = { n: 0, ms: [], partial: 0 }); x.n++; x.ms.push(performance.now() - t0); if (failed) x.partial++; }
}
async function sell(gate, s, out) {
  s.sale = saleOf();
  try { s.sale.revision = JSON.parse(await call(gate, s, QUOTE, out)).revision; await call(gate, s, SUBMIT, out); } catch { /* counted */ }
}
async function browse(gate, s, out) {
  if (s.kind === 'marketer' && random() < 1 / SELL) return sell(gate, s, out);
  let list = pick(SCREENS[s.kind])();
  if (!s.order) list = list.filter((c) => !/order_followup|order_events/.test(c.name));
  learn(s, (await together(gate, s, list, out)).texts);
}

// Every phone already holds its catalogue, as a returning user's does: each team's first download gives the top hash, and
// the cursor is then built as the server builds it (catalogue-delta-load.cjs).
// The first download is slow and only needed once: the hashes are kept beside the cluster.
const TOPS = path.join(DIR, 'users-load-tops.json');
const tops = new Map(fs.existsSync(TOPS) ? JSON.parse(fs.readFileSync(TOPS, 'utf8')) : []);
async function holdCatalogue(gate, db, users) {
  const epoch = (await db.query('select coalesce(schema_epoch,1) e from naturecare_private.catalogue_log_state')).rows[0]?.e ?? 1;
  const point = (await db.query('select (extract(epoch from now())*1000000)::bigint t, pg_current_snapshot()::text snap')).rows[0];
  const sellers = users.filter((s) => s.team); const todo = sellers.filter((s) => !tops.has(s.kind + s.team) && tops.set(s.kind + s.team, ''));
  await Promise.all(Array.from({ length: 4 }, async () => {
    for (let s = todo.shift(); s; s = todo.shift()) {
      const c = OPEN[s.kind][1].find((x) => /catalogue_sync/.test(x.name)); let page = null; let cursor = null;
      for (let i = 0; i < 40 && !cursor; i++) {
        const a = JSON.parse(await call(gate, s, { ...c, params: () => [null, page] }, null)); if (a.cursor) cursor = a.cursor; page = a.page || page;
      }
      tops.set(s.kind + s.team, (cursor || '').split('.')[2] || '');
    }
  }));
  fs.writeFileSync(TOPS, JSON.stringify([...tops]));
  for (const s of sellers) {
    const view = md5(`${s.kind === 'supervisor' ? 's' : 'm'}|${s.member || ''}|${s.team}|${s.uid}|${epoch}`).slice(0, 12);
    s.cursor = `c1.${view}.${tops.get(s.kind + s.team)}.${point.t}.${point.snap}`;
  }
}

// ---------------------------------------------------------------- the run
const newOut = () => ({ calls: {}, ms: [], wait: [], errors: {}, opens: {}, bytes: 0, served: 0, until: Infinity, closed: false });
async function step(gate, db, pid, scenario, users) {
  const out = newOut(); const list = Array.from({ length: users }, (_, i) => (scenario === 'store' ? guest(i) : userOf(i)));
  await holdCatalogue(gate, db, list);
  const t0 = performance.now(); const until = out.until = t0 + SECONDS * 1000; const cpu0 = postgresCpu(pid);
  const running = list.map(async (s) => {
    if (scenario === 'store') { await sleep(random() * SECONDS * 1000); return open(gate, s, out); }
    if (scenario === 'rush') { await sleep(random() * SECONDS * 1000 * 0.75); if (performance.now() < until) await open(gate, s, out); }
    else await sleep(random() * THINK * 1000);
    while (performance.now() < until) { await browse(gate, s, out); await sleep(Math.max(0, Math.min(until - performance.now(), THINK * 1000 * (0.5 + random())))); }
  });
  await sleep(SECONDS * 1000);
  const cores = (postgresCpu(pid) - cpu0) / ((performance.now() - t0) / 1000);
  const backlog = gate.queue.length;
  await Promise.all(running);   // what was already asked for finishes and is counted: a late answer is part of the step
  out.closed = true;
  const failed = Object.values(out.errors).reduce((a, b) => a + b, 0);
  const r = { scenario, users, seconds: SECONDS, ...(scenario === 'browse' ? {} : { opens_per_s: round(users / (SECONDS * (scenario === 'rush' ? 0.75 : 1))) }), calls: out.ms.length, asked_per_s: round(out.ms.length / SECONDS), served_per_s: round(out.served / SECONDS), p50: pct(out.ms, 50), p95: pct(out.ms, 95), p99: pct(out.ms, 99),
    wait_p95: pct(out.wait, 95), failed, failed_pct: round(100 * failed / Math.max(1, out.ms.length), 2), errors: out.errors, cores: round(cores, 2), backlog_at_end: backlog,
    mb: round(out.bytes / 1e6), opens: Object.fromEntries(Object.entries(out.opens).map(([k, x]) => [k, { n: x.n, p50: pct(x.ms, 50), p95: pct(x.ms, 95), with_a_failed_call: x.partial }])) };
  r.top = Object.entries(out.calls).map(([name, x]) => ({ name, n: x.n, db_s: round(x.work / 1000), avg_ms: round(x.work / Math.max(1, x.ran)), p95: pct(x.ms, 95), errors: Object.keys(x.errors).length ? x.errors : undefined, sample: x.sample }))
    .sort((a, b) => b.db_s - a.db_s);
  return r;
}
async function probe(gate) {   // each call alone, three times: the cost of one call with nothing else running
  const out = {}; const seen = new Set();
  for (const s of [userOf(11), userOf(12), userOf(13), userOf(6), userOf(7), userOf(2), userOf(3), userOf(0), guest(0), guest(4)]) {
    const one = newOut(); await open(gate, s, one); for (const make of SCREENS[s.kind] ?? []) { const l = make().filter((c) => s.order || !/order_followup|order_events/.test(c.name)); await together(gate, s, l, one); }
    s.limit = 1; await open(gate, s, one); if (s.kind === 'marketer') await sell(gate, s, one);
    for (const [name, x] of Object.entries(one.calls)) {
      const o = out[s.kind + ' ' + name] || (out[s.kind + ' ' + name] = { ms: [], errors: {} });
      o.ms.push(x.ms.at(-1)); Object.assign(o.errors, x.errors); if (x.sample) o.sample = x.sample; seen.add(name);
    }
  }
  return Object.entries(out).map(([name, x]) => ({ name, ms: round(x.ms.reduce((a, b) => a + b, 0) / x.ms.length), ...(x.sample ? { errors: x.errors, sample: x.sample } : {}) })).sort((a, b) => b.ms - a.ms);
}
(async () => {
  const pid = start();
  const db = new Client(conn); await db.connect(); await prepare(db);
  const t0 = performance.now(); const pool = new Pool({ ...conn, max: POOL }); const gate = new Gate(pool, POOL);
  const report = { machine: { cores_for_postgres: CPUS, shared_buffers: '256MB', pool: POOL, think_s: THINK, seconds: SECONDS }, probe: args['no-probe'] ? [] : await probe(gate), steps: [] };
  if (report.probe.length) console.log('one call alone (ms)'); if (report.probe.length) console.table(report.probe.slice(0, 25).map((x) => ({ ...x, errors: x.errors && JSON.stringify(x.errors) })));
  for (const x of report.probe.filter((y) => y.errors)) console.log('FAILS ALONE', x.name, JSON.stringify(x.errors), x.sample);
  if (!args['probe-only']) {
    for (const scenario of SCENARIO === 'all' ? ['browse', 'rush', 'store'] : SCENARIO.split(',')) for (const users of STEPS) {
      const r = await step(gate, db, pid, scenario, users); report.steps.push(r);
      console.log(`${scenario} ${users}: asked ${r.asked_per_s} served ${r.served_per_s} calls/s, p50 ${r.p50} p95 ${r.p95} p99 ${r.p99} ms, wait p95 ${r.wait_p95} ms, failed ${r.failed_pct}% ${JSON.stringify(r.errors)}, cores ${r.cores}, still waiting ${r.backlog_at_end}, opens ${JSON.stringify(r.opens)}`);
      if (users === STEPS.at(-1)) console.table(r.top.slice(0, 12).map(({ name, n, db_s, avg_ms, p95, errors }) => ({ name, n, db_s, avg_ms, p95, errors: errors && JSON.stringify(errors) })));
    }
  }
  if (args.out) fs.writeFileSync(path.resolve(args.out), JSON.stringify(report, null, 1) + '\n');
  await pool.end(); await db.end();
})().catch((e) => { console.error(e); process.exit(1); });
