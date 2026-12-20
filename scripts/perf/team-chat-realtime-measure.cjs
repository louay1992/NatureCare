// Before and after measurement for the team chat on Realtime (PR C1, spec C1.7, 1.7 and 1.8).
// Synthetic data only, all local: it never connects to production or preview.
//   node scripts/perf/team-chat-realtime-measure.cjs [--json <file>]
// (about 13 s on a quiet machine; MEASURE_TRACE=1 prints progress to stderr)
//
// Three parts, each labelled in the output as "measured locally" or "modelled":
// 1. Database (measured locally): the real migration chain on PGlite with the Realtime stub, one team with a supervisor
//    and a marketer, 200 chat messages and one Express order. Each call the marketer app makes is run as the signed-in
//    caller (set role authenticated with her claims): time, response bytes (raw and gzip), rows read and written
//    (pg_stat_xact_user_tables inside the call's transaction), WAL bytes and realtime.send calls. "After" is the chain
//    with C1; "before" is the same database after docs/verification/team-chat-realtime-rollback.sql, which the rollback
//    test proves equal to the chain before C1. So both sides read the same rows.
// 2. Client plan (the real live-core.js on a fake clock, tests/live-core-harness.cjs): one simulated hour per scenario,
//    counting the reads by reason, joins, Presence tracks and signals. The before side is the old screen timers
//    (6 s, 15 s, 45 s, 30 min). Bytes per request are the measured bodies plus modelled HTTP headers and Phoenix frames.
// 3. Scale (modelled): requests, rows, bytes and Realtime messages for 10,000 marketers, and a 10,000-client
//    reconnect after a 10-minute Realtime outage using the core's own back-off functions.
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');
const { claims } = require('../../tests/database-fixture.cjs');
const { company, id } = require('../../tests/goals-fixture.cjs');
const { REALTIME_STUB } = require('../../tests/realtime-stub.cjs');
const { core, room } = require('../../tests/live-core-harness.cjs');

const root = path.join(__dirname, '../..');
const SECOND = 1000, MINUTE = 60 * SECOND, HOUR = 60 * MINUTE;
const RUNS = 15;

/* ---------------------------------------------------------------- modelled constants (stated in the report) ---- */
const MODEL = {
  rttMs: 150, // one HTTPS round trip from a phone in the field (modelled)
  realtimeDeliveryMs: 200, // commit → Realtime frame on the device (modelled; only real Realtime can say, spec 1.8)
  requestHeaders: 1600, // HTTP request headers with the JWT and apikey (modelled; HTTP/2 compresses repeats)
  responseHeaders: 400,
  heartbeatMs: 25 * SECOND, // realtime-js default; liveRealtimeOptions keeps it
  // Phoenix frames (bytes, JSON as realtime-js v2 sends them; modelled from their shape)
  heartbeatFrames: 46 + 96,
  joinFrames: 1250 + 260, // phx_join with the access token and config, and its reply
  leaveFrames: 70 + 90,
};
const frame = (topic, payload) => JSON.stringify([null, null, 'realtime:' + topic, 'broadcast',
  { event: 'changed', payload, type: 'broadcast' }]).length + 4;
const presenceFrame = (key, typing) => JSON.stringify([null, null, 'realtime:team:' + 'a'.repeat(32), 'presence_diff',
  { joins: { [key]: { metas: [{ phx_ref: 'F_x1y2z3', v: 1, online: true, typing }] } }, leaves: {} }]).length + 4;

const median = (xs) => { const s = [...xs].sort((a, b) => a - b); return s[Math.floor(s.length / 2)]; };
const pct = (xs, p) => { const s = [...xs].sort((a, b) => a - b); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const round = (x, d = 1) => Math.round(x * 10 ** d) / 10 ** d;

/* ---------------------------------------------------------------- 1. database ---------------------------------- */
const items = [{ product_id: id(1), qty: 2, profit: 10 }];

async function setup() {
  const { PGlite } = await import('@electric-sql/pglite');
  const db = new PGlite();
  let stubbed = false;
  const c = await company('trm', db, { beforeMigration: async () => { if (!stubbed) { stubbed = true; await db.exec(REALTIME_STUB); } } });
  c.m1 = await c.marketer('m1', id(61), id(71), 'Lina', '0933000071', c.teams.A, 'sup');
  // Express on in the area, as tests/chat/live-seller-express.test.cjs sets it up.
  await c.raw("create or replace function naturecare_private.express_local_time() returns timestamp language sql stable as $$ select timestamp '2026-12-16 12:00' $$");
  await c.raw('update commerce_settings set availability_gate=true');
  await c.call('admin', 'select express_admin($1,$2)', ['save', { area: c.area, enabled: true, starts: 0, closes: 1440, capacity: 20 }]);
  await c.call('cap1', 'select express_captain($1,$2)', ['shift', { areas: [c.area], minutes: 600 }]);
  await c.raw("update naturecare_private.express_shift set until_at=now()+interval '10 hours'");
  return c;
}

async function expressOrder(c, n) {
  await c.as('m1');
  const q = await c.one('select commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)', [c.province, c.area, JSON.stringify(items), '{}']);
  const policy = (await c.one('select express_areas()'))[c.area];
  return c.one('select express_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,false,$8::jsonb)', [id(n), q.revision, c.province, c.area,
    JSON.stringify({ name: 'Adel', phone: '0933' + String(n).padStart(6, '0'), address: 'Mazza street 1', note: '' }), JSON.stringify(items),
    JSON.stringify({ payer: 'profit', extra: 7, method: 'seller', updated: policy.updated, total: q.total }), '{}']);
}

const statsSql = `select coalesce(sum(seq_tup_read+idx_tup_fetch),0)::bigint r,coalesce(sum(n_tup_ins+n_tup_upd+n_tup_del),0)::bigint w
  from pg_stat_xact_user_tables`;

// One call as the signed-in caller, in its own transaction, with the deferred outbox flushed inside it so its rows and
// sends count. Returns {ms, bytes, gzip, rowsRead, rowsWritten, wal, sends, value}.
async function probe(c, role, sql, params) {
  const db = c.db, p = c.who(role);
  await db.exec('reset role');
  const lastSend = (await db.query('select coalesce(max(n),0)::bigint n from realtime.stub_sends')).rows[0].n;
  const lsn0 = (await db.query('select pg_current_wal_insert_lsn() l')).rows[0].l;
  await db.exec('begin');
  try {
    const s0 = (await db.query(statsSql)).rows[0];
    await db.query("select set_config('request.jwt.claims',$1,true)", [claims(p.email, p.uid)]);
    await db.exec('set local role authenticated');
    const t0 = process.hrtime.bigint();
    const value = Object.values((await db.query(sql, params)).rows[0])[0];
    await db.exec('reset role');
    await db.exec('set constraints all immediate');
    const ms = Number(process.hrtime.bigint() - t0) / 1e6;
    const s1 = (await db.query(statsSql)).rows[0];
    await db.exec('commit');
    const lsn1 = (await db.query('select pg_current_wal_insert_lsn() l')).rows[0].l;
    const wal = Number((await db.query('select pg_wal_lsn_diff($1,$2)::bigint d', [lsn1, lsn0])).rows[0].d);
    const sends = Number((await db.query('select count(*)::bigint n from realtime.stub_sends where n>$1', [lastSend])).rows[0].n);
    const body = JSON.stringify(value ?? null);
    return { ms, bytes: Buffer.byteLength(body), gzip: zlib.gzipSync(body).length, rowsRead: Number(s1.r - s0.r) - 0,
      rowsWritten: Number(s1.w - s0.w), wal, sends, value };
  } catch (e) { await db.exec('rollback').catch(() => {}); await db.exec('reset role'); throw e; }
}
// The same call RUNS times: the median time and the rest of the first run.
async function repeat(c, role, sql, params) {
  if (process.env.MEASURE_TRACE) console.error('repeat', role, sql.slice(0, 40), Date.now());
  const args = async (i) => (typeof params === 'function' ? params(i) : params);
  const first = await probe(c, role, sql, await args(0));
  const times = [first.ms];
  for (let i = 1; i < RUNS; i++) times.push((await probe(c, role, sql, await args(i))).ms);
  const { value, ...rest } = first;
  return { ...rest, ms: round(median(times), 2), p95ms: round(pct(times, 0.95), 2), value };
}

const CHAT_ARGS = 'p_team=>$1,p_member=>$2,p_thread=>$3,p_visit=>$4,p_seen=>$5,p_body=>$6,p_key=>$7,p_receipts=>$8';
const chatSql = (after) => `select team_chat(${CHAT_ARGS}${after ? ',p_after=>$9' : ''}) r`;

async function database() {
  const started = Date.now();
  const c = await setup();
  const visitM = id(7101), visitS = id(7102);
  const pairS = [c.teams.A, c.members.m1];
  // The RPC allows 20 sends a minute per sender: synthetic history is moved two minutes back between batches.
  const age = () => c.raw("update naturecare_private.team_messages set created_at=created_at-interval '2 minutes'");
  // 200 messages, alternating, through the RPC (seq and read_seq set as the apps set them).
  let thread = (await c.call('m1', `select team_chat(${CHAT_ARGS}) r`, [null, null, null, visitM, [], null, null, null])).thread;
  for (let i = 0; i < 200; i++) {
    if (i % 15 === 14) await age();
    const mine = i % 2 === 0;
    await c.call(mine ? 'm1' : 'sup', `select team_chat(${CHAT_ARGS}) r`,
      [...(mine ? [null, null] : pairS), thread, mine ? visitM : visitS, [], 'رسالة تجريبية رقم ' + i + ' عن طلب الزبونة', id(20000 + i), null]);
  }
  const order = await expressOrder(c, 701);
  const regular = await c.place('m1', id(702), [{ product_id: id(1), qty: 1, profit: 2 }]);
  const setupMs = Date.now() - started;

  const ownUnread = async () => (await c.raw(`select array_agg(id) a from (select id from naturecare_private.team_messages
    where thread=$1 and sender=$2 and read_at is null order by created_at desc limit 50) x`, [thread, c.who('m1').uid]))[0].a || [];
  const peerIds = async (n) => (await c.raw(`select array_agg(id) a from (select id from naturecare_private.team_messages
    where thread=$1 and sender<>$2 order by created_at desc limit $3) x`, [thread, c.who('m1').uid, n]))[0].a || [];
  const receipts = await ownUnread();
  const result = { setupMs, after: {}, before: {} };

  // ---- after (chain with C1)
  const seq = async () => Number((await c.raw('select seq from naturecare_private.team_room_seq where thread=$1', [thread]))[0].seq);
  let n = 0;
  result.after.open = await repeat(c, 'm1', chatSql(false), [null, null, thread, visitM, [], null, null, receipts]);
  // A safety read: nothing new since the last seq (light read, no lock).
  const s = await seq();
  result.after.safety = await repeat(c, 'm1', chatSql(true), [null, null, thread, visitM, [], null, null, receipts, s]);
  // A signal read: one new message from the supervisor since the last seq.
  {
    const times = []; let first = null;
    for (let i = 0; i < RUNS; i++) {
      await age();
      const before = await seq();
      await c.call('sup', `select team_chat(${CHAT_ARGS}) r`, [...pairS, thread, visitS, [], 'رد المشرفة ' + i, id(30000 + i), null]);
      const r = await probe(c, 'm1', chatSql(true), [null, null, thread, visitM, [], null, null, receipts, before]);
      times.push(r.ms); first ??= r;
    }
    const { value, ...rest } = first;
    result.after.signal = { ...rest, ms: round(median(times), 2), p95ms: round(pct(times, 0.95), 2), messages: value.messages.length, delta: value.delta };
  }
  result.after.send = await repeat(c, 'm1', chatSql(true), async (i) => (await age(), [null, null, thread, visitM, [], 'رسالة من المسوّقة ' + i, id(40000 + i), null, await seq()]));
  {
    const ids = await peerIds(RUNS);
    result.after.readMark = await repeat(c, 'm1', chatSql(true), async (i) => [null, null, thread, visitM, [ids[i]], null, null, null, await seq()]);
  }
  result.after.supervisorSend = await repeat(c, 'sup', chatSql(true), async (i) => (await age(), [...pairS, thread, visitS, [], 'المشرفة ' + i, id(50000 + i), null, await seq()]));
  result.after.expressOrder = await repeat(c, 'm1', 'select express_my_order($1) r', [order]);
  result.after.expressAreas = await repeat(c, 'm1', 'select express_areas() r', []);
  result.after.orderUpdate = await ordersUpdate(c, regular, order);
  result.after.signalPayloads = (await c.raw(`select m.topic,m.payload from realtime.messages m order by inserted_at desc limit 3`)).map((r) => [r.topic, r.payload]);
  for (const k of Object.keys(result.after)) if (result.after[k]?.value !== undefined) delete result.after[k].value;
  n = await seq();

  // ---- before: the same database after the rollback script (proven equal to the chain before C1)
  await c.db.exec('reset role');
  const rollbackStarted = Date.now();
  await c.db.exec(fs.readFileSync(path.join(root, 'docs/verification/team-chat-realtime-rollback.sql'), 'utf8'));
  result.rollbackMs = Date.now() - rollbackStarted;
  const receipts2 = await ownUnread();
  result.before.poll = await repeat(c, 'm1', chatSql(false), [null, null, thread, visitM, [], null, null, receipts2]);
  result.before.send = await repeat(c, 'm1', chatSql(false), async (i) => (await age(), [null, null, thread, visitM, [], 'قبل ' + i, id(60000 + i), null]));
  {
    // The supervisor's newest messages, still unread (the after side marked older ones).
    const ids = await peerIds(RUNS);
    result.before.readMark = await repeat(c, 'm1', chatSql(false), (i) => [null, null, thread, visitM, [ids[i]], null, null, null]);
  }
  result.before.supervisorSend = await repeat(c, 'sup', chatSql(false), async (i) => (await age(), [...pairS, thread, visitS, [], 'قبل المشرفة ' + i, id(70000 + i), null]));
  result.before.expressOrder = await repeat(c, 'm1', 'select express_my_order($1) r', [order]);
  result.before.expressAreas = await repeat(c, 'm1', 'select express_areas() r', []);
  result.before.orderUpdate = await ordersUpdate(c, regular, order);
  for (const k of Object.keys(result.before)) if (result.before[k]?.value !== undefined) delete result.before[k].value;
  // The old calls still work after the rollback, and the new argument is gone (apps fall back to legacy polling).
  let refused = null;
  try { await probe(c, 'm1', chatSql(true), [null, null, thread, visitM, [], null, null, null, n]); } catch (e) { refused = e.message; }
  result.rollbackRefusesAfter = refused;
  result.messages = Number((await c.raw('select count(*) n from naturecare_private.team_messages'))[0].n);
  await c.db.close();
  return result;
}

// The orders trigger overhead (R23): 200 single-row updates, each its own transaction, on an ordinary order and on an
// Express order, as the owner (the trigger does the same work whoever writes). A note change: the statement trigger
// runs and joins its transition table, but no tracked column changed, so nothing is signalled.
async function ordersUpdate(c, regular, express) {
  const out = {};
  for (const [label, o] of [['ordinary', regular], ['express', express]]) {
    const times = [];
    for (let i = 0; i < 200; i++) {
      await c.db.exec('reset role');
      const t0 = process.hrtime.bigint();
      await c.db.query('update public.orders set note=$2 where id=$1', [o, 'n' + i]);
      times.push(Number(process.hrtime.bigint() - t0) / 1e6);
    }
    out[label] = { ms: round(median(times), 3), p95ms: round(pct(times, 0.95), 3) };
  }
  return out;
}

/* ---------------------------------------------------------------- 2. client plan -------------------------------- */
const ROOM = 'team:' + 'a'.repeat(32);

// One hour of the real core on a fake clock. script(h) drives it. Returns reads by reason, joins, tracks and the
// number of full and delta reads.
async function hour(script, options = {}) {
  if (process.env.MEASURE_TRACE) console.error('hour', JSON.stringify(options.topic ?? ''), Date.now());
  const reads = [];
  const h = room({
    presence: { key: 'marketer' },
    catchUp: async (reason, ctx) => { reads.push({ reason, after: ctx.after, at: h.clock.now() }); return h.server.answer ? h.server.answer(reason) : { seq: h.server.seq, topic: ROOM, live: true }; },
    ...options,
  });
  h.transport.mode = options.mode ?? 'up';
  h.live.start(options.topic ?? ROOM); await h.clock.flush();
  await script(h);
  const byReason = {};
  for (const r of reads) byReason[r.reason] = (byReason[r.reason] || 0) + 1;
  return { reads: reads.length, full: reads.filter((r) => r.after === null).length, delta: reads.filter((r) => r.after !== null).length,
    byReason, joins: h.transport.joins.length, tracks: h.transport.tracks.length, disconnects: h.transport.disconnects, readsAt: reads, h };
}
const until = async (h, end) => { const left = end - h.clock.now(); if (left > 0) await h.clock.advance(left); };

async function clientPlan() {
  const out = {};
  // Chat open, idle, live.
  out.chatIdle = await hour(async (h) => { await until(h, HOUR); });
  // One message a minute each way: the peer's arrive as signals (seq +1), hers return seq and are expected.
  out.chatBusy = await hour(async (h) => {
    let signals = 0;
    for (let t = 30 * SECOND; t < HOUR; t += MINUTE) {
      await until(h, t);
      h.server.seq++; h.live.expect(h.server.seq); h.live.seen(h.server.seq); h.send({ kind: 'message', id: 'own' + t, revision: h.server.seq });
      h.live.typing(true); await h.clock.advance(3 * SECOND); h.live.typing(false);
      await until(h, t + 30 * SECOND);
      h.server.seq++; h.send({ kind: 'message', id: 'peer' + t, revision: h.server.seq }); signals++;
      await h.clock.advance(2 * SECOND);
      // Her read mark of the peer's message: returns seq, expected (own echo).
      h.server.seq++; h.live.expect(h.server.seq); h.live.seen(h.server.seq); h.send({ kind: 'read', id: 'peer' + t, revision: h.server.seq });
      // The peer reads hers: a read signal.
      await h.clock.advance(5 * SECOND);
      h.server.seq++; h.send({ kind: 'read', id: 'own' + t, revision: h.server.seq }); signals++;
    }
    await until(h, HOUR);
    h.signalsReceived = signals;
  });
  out.chatBusy.signalsReceived = out.chatBusy.h.signalsReceived;
  // Realtime down for 10 minutes in the middle of an idle hour.
  out.chatDown10 = await hour(async (h) => {
    await until(h, 20 * MINUTE);
    h.transport.mode = 'down'; h.status('CHANNEL_ERROR', Error('socket closed'));
    await until(h, 30 * MINUTE);
    h.transport.mode = 'up';
    await until(h, HOUR);
  });
  // Background 30 minutes, then resume.
  out.chatBackground30 = await hour(async (h) => {
    await until(h, 10 * MINUTE); h.live.foreground(false);
    await until(h, 40 * MINUTE); h.live.foreground(true);
    await until(h, HOUR);
  });
  // WhatsApp round trip of 10 s every 5 minutes.
  out.chatWhatsApp = await hour(async (h) => {
    for (let t = 5 * MINUTE; t < HOUR; t += 5 * MINUTE) { await until(h, t); h.live.foreground(false); await h.clock.advance(10 * SECOND); h.live.foreground(true); }
    await until(h, HOUR);
  });
  // A new app on an old server: legacy polling (PGRST202 on p_after).
  {
    const reads = [];
    const h = room({ catchUp: async (reason) => { reads.push(reason); if (reason !== 'legacy') return { legacy: true }; return {}; } });
    h.transport.mode = 'up'; h.live.start(ROOM); await h.clock.flush(); await until(h, HOUR);
    out.chatLegacy = { reads: reads.length, full: reads.length, delta: 0, joins: h.transport.joins.length, byReason: { legacy: reads.length } };
  }
  // Join refused by the connection cap (too_many_connections): the socket is closed for 5 min each time.
  out.chatRefused = await hour(async (h) => { await until(h, HOUR); }, { mode: 'too_many' });
  // Express receipt open, idle, live: the seller room (unordered) + the host's next_change_at timer (modelled below).
  out.expressIdle = await hour(async (h) => { await until(h, HOUR); }, { ordered: false, presence: null, topic: 'seller:' + id(71), fallbackMs: 30 * SECOND, safetyMs: 15 * MINUTE });
  out.expressBusy = await hour(async (h) => {
    // 8 contract changes in the hour.
    for (let i = 1; i <= 8; i++) { await until(h, i * 7 * MINUTE); h.send({ kind: 'express', id: 'o1', revision: Date.now() + i }); }
    await until(h, HOUR);
  }, { ordered: false, presence: null, topic: 'seller:' + id(71), safetyMs: 15 * MINUTE });

  // Latency on the real core: a change committed at a random moment; live → signal after the modelled delivery;
  // fallback → no signal, the next periodic read. Returns the core's wait (ms) from commit to the read starting.
  const waits = { live: [], fallback: [] };
  for (let i = 0; i < 400; i++) {
    const h = room({ presence: null });
    h.transport.mode = 'up'; h.live.start(ROOM); await h.clock.flush();
    const at = 10 * SECOND + Math.floor(Math.random() * 2 * MINUTE);
    await until(h, at);
    const before = h.reads.length;
    h.server.seq++;
    await h.clock.advance(MODEL.realtimeDeliveryMs); h.send({ kind: 'message', id: 'x', revision: h.server.seq });
    await h.clock.advance(5 * SECOND);
    const read = h.reads.slice(before).find((r) => r.reason === 'signal' || r.reason === 'gap');
    if (read) waits.live.push(read.at - at);
    h.live.dispose();
  }
  for (let i = 0; i < 400; i++) {
    const h = room({ presence: null });
    h.transport.mode = 'silent'; h.live.start(ROOM); await h.clock.flush();
    const at = 2 * MINUTE + Math.floor(Math.random() * 2 * MINUTE);
    await until(h, at);
    const before = h.reads.length;
    await h.clock.advance(31 * SECOND);
    const read = h.reads.slice(before)[0];
    if (read) waits.fallback.push(read.at - at);
    h.live.dispose();
  }
  const poll = (period) => Array.from({ length: 400 }, () => Math.random() * period);
  out.latencyWaits = {
    before: poll(6 * SECOND), live: waits.live, fallback: waits.fallback,
    expressBefore: poll(15 * SECOND), areasBefore: poll(45 * SECOND), areasAfter: poll(5 * MINUTE), areasBoundary: poll(20 * SECOND),
  };
  for (const k of Object.keys(out)) delete out[k].h, delete out[k].readsAt;
  return out;
}

/* ---------------------------------------------------------------- 3. reconnect storm (modelled) --------------- */
// 10,000 clients on the team chat channel when Realtime goes away for 10 minutes. Socket retries use the core's
// reconnectAfterMs (realtime-js calls it with tries from 1), channel rejoins the room's backoff (base 1 s, cap 5 min);
// a join attempted while the socket is down times out after 10 s; one pending when the socket returns joins then.
// After SUBSCRIBED the catch-up waits rand·min(30 s, 2^failures s) (R15). Per-second peaks against the 500/s quotas.
function storm(clients = 10000, outageMs = 10 * MINUTE) {
  const random = Math.random;
  const sockets = new Map(), joins = new Map(), reads = new Map();
  const bump = (m, t) => { const s = Math.floor(t / SECOND); m.set(s, (m.get(s) || 0) + 1); };
  let socketAttempts = 0, joinAttempts = 0;
  for (let i = 0; i < clients; i++) {
    // The outage starts at a random point of the heartbeat, so clients notice within 0–25 s.
    const noticed = random() * MODEL.heartbeatMs;
    let t = noticed, tries = 1, up = null;
    while (up === null) { t += core.reconnectAfterMs(tries++, random); socketAttempts++; if (t >= outageMs) up = t; }
    bump(sockets, up);
    let a = noticed, attempts = 0, failures = 1, joined = null;
    while (joined === null) {
      a += core.backoff(attempts++, { base: SECOND, max: 5 * MINUTE }, random); joinAttempts++;
      if (a >= up) joined = a; else if (a + 10 * SECOND >= up) joined = up; else failures++;
    }
    bump(joins, joined);
    bump(reads, joined + Math.round(random() * Math.min(30 * SECOND, SECOND * 2 ** failures)));
  }
  const peak = (m) => Math.max(...m.values());
  const last = (m) => (Math.max(...m.keys()) * SECOND - outageMs) / SECOND;
  return { clients, outageMinutes: outageMs / MINUTE, socketAttemptsPerClient: round(socketAttempts / clients, 1),
    joinAttemptsPerClient: round(joinAttempts / clients, 1), peakSocketsPerSecond: peak(sockets), peakJoinsPerSecond: peak(joins),
    peakCatchUpsPerSecond: peak(reads), allJoinedWithinSeconds: round(last(joins), 0), allReadWithinSeconds: round(last(reads), 0) };
}

/* ---------------------------------------------------------------- report ---------------------------------------- */
const http = (body, response) => MODEL.requestHeaders + body + MODEL.responseHeaders + response;
const argBytes = (args) => Buffer.byteLength(JSON.stringify(args));

function report(db, plan, storms) {
  const A = db.after, B = db.before;
  const chatArgs = argBytes({ p_team: null, p_member: null, p_thread: 'a'.repeat(32), p_visit: id(1), p_seen: [], p_before: null, p_body: null, p_key: null, p_order: null, p_receipts: Array(10).fill(id(1)), p_after: 123 });
  const sig = (kind) => frame('team:' + 'a'.repeat(32), { kind, id: id(1), revision: 1234 });
  // Per open chat hour.
  const perHour = {};
  const legacyPoll = { calls: 600, bytes: 600 * http(chatArgs, B.poll.bytes), gzip: 600 * http(chatArgs, B.poll.gzip), rows: 600 * B.poll.rowsRead, locking: 600 };
  const cost = (p, sigs = 0, presence = 0) => {
    const full = p.full * http(chatArgs, A.open.bytes), fullZ = p.full * http(chatArgs, A.open.gzip);
    const signalReads = (p.byReason.signal || 0) + (p.byReason.gap || 0);
    const quiet = p.delta - signalReads;
    const deltaB = signalReads * http(chatArgs, A.signal.bytes) + quiet * http(chatArgs, A.safety.bytes);
    const deltaZ = signalReads * http(chatArgs, A.signal.gzip) + quiet * http(chatArgs, A.safety.gzip);
    const live = (p.liveMs ?? HOUR);
    const socket = Math.floor(live / MODEL.heartbeatMs) * MODEL.heartbeatFrames + p.joins * (MODEL.joinFrames + MODEL.leaveFrames) + sigs * sig('message') + presence * presenceFrame('supervisor', true);
    return { calls: p.reads, full: p.full, delta: p.delta, bytes: full + deltaB, gzip: fullZ + deltaZ, socket,
      rows: p.full * A.open.rowsRead + signalReads * A.signal.rowsRead + quiet * A.safety.rowsRead,
      locking: 0, joins: p.joins, heartbeats: Math.floor(live / MODEL.heartbeatMs) };
  };
  perHour.chatIdle = { before: legacyPoll, after: cost(plan.chatIdle) };
  perHour.chatBusy = {
    // Her read marks ride on the next 6 s poll (p_seen); her 60 sends are calls of their own and return the full page.
    before: { calls: 660, bytes: legacyPoll.bytes + 60 * http(chatArgs, B.send.bytes), gzip: legacyPoll.gzip + 60 * http(chatArgs, B.send.gzip),
      rows: legacyPoll.rows + 60 * B.send.rowsRead, locking: 660 },
    // Her 60 sends and 60 read marks (one coalesced refresh each) are calls of their own, answered with a delta page.
    after: (() => {
      const x = cost(plan.chatBusy, plan.chatBusy.signalsReceived, 60 * 2);
      return { ...x, calls: x.calls + 120, bytes: x.bytes + 60 * http(chatArgs, A.send.bytes) + 60 * http(chatArgs, A.readMark.bytes),
        gzip: x.gzip + 60 * http(chatArgs, A.send.gzip) + 60 * http(chatArgs, A.readMark.gzip),
        rows: x.rows + 60 * A.send.rowsRead + 60 * A.readMark.rowsRead, locking: 120 };
    })(),
  };
  perHour.chatDown10 = { before: legacyPoll, after: cost({ ...plan.chatDown10, liveMs: 50 * MINUTE }) };
  perHour.chatBackground30 = { before: { ...legacyPoll, calls: 300, bytes: legacyPoll.bytes / 2, gzip: legacyPoll.gzip / 2, rows: legacyPoll.rows / 2 }, after: cost({ ...plan.chatBackground30, liveMs: 30 * MINUTE }) };
  // Express receipt and areas (idle hour), and the web update check.
  const expArgs = argBytes({ p_order: id(1) });
  const areasPlanAfter = 12 + 1; // every 5 min while visible + one read at the next window boundary (modelled)
  perHour.expressIdle = {
    before: { calls: 240, bytes: 240 * http(expArgs, B.expressOrder.bytes), gzip: 240 * http(expArgs, B.expressOrder.gzip), rows: 240 * B.expressOrder.rowsRead },
    after: { calls: plan.expressIdle.reads + 1, bytes: (plan.expressIdle.reads + 1) * http(expArgs, A.expressOrder.bytes), gzip: (plan.expressIdle.reads + 1) * http(expArgs, A.expressOrder.gzip), rows: (plan.expressIdle.reads + 1) * A.expressOrder.rowsRead, joins: plan.expressIdle.joins },
  };
  perHour.areasIdle = {
    before: { calls: 80, bytes: 80 * http(2, B.expressAreas.bytes), gzip: 80 * http(2, B.expressAreas.gzip), rows: 80 * B.expressAreas.rowsRead },
    after: { calls: areasPlanAfter, bytes: areasPlanAfter * http(2, A.expressAreas.bytes), gzip: areasPlanAfter * http(2, A.expressAreas.gzip), rows: areasPlanAfter * A.expressAreas.rowsRead },
  };
  perHour.webCheck = { before: { calls: 2, bytes: 2 * (MODEL.requestHeaders + 300), rows: 0 }, after: { calls: 1 / 6, bytes: (MODEL.requestHeaders + 300) / 6, rows: 0, note: 'plus one check per foreground return or network regained (≥ 10 min apart)' } };

  // Latency (ms): the core's wait (measured on the fake clock) + modelled network + measured server time.
  const lat = (waits, server, extra = 0) => {
    const xs = waits.map((w) => w + extra + MODEL.rttMs + server);
    return { mean: Math.round(xs.reduce((a, b) => a + b, 0) / xs.length), p95: Math.round(pct(xs, 0.95)), max: Math.round(Math.max(...xs)) };
  };
  const latency = {
    chatBefore: lat(plan.latencyWaits.before, B.poll.ms),
    chatLive: lat(plan.latencyWaits.live, A.signal.ms),
    chatFallback: lat(plan.latencyWaits.fallback, A.signal.ms),
    expressBefore: lat(plan.latencyWaits.expressBefore, B.expressOrder.ms),
    expressLive: lat(plan.latencyWaits.live, A.expressOrder.ms),
    areasBefore: lat(plan.latencyWaits.areasBefore, B.expressAreas.ms),
    areasAfter: lat(plan.latencyWaits.areasAfter, A.expressAreas.ms),
    areasBoundary: lat(plan.latencyWaits.areasBoundary, A.expressAreas.ms),
  };

  // 10,000 marketers (modelled). Assumptions per active marketer per day: chat open 15 min (60 % active, spec 1.7),
  // Express receipt open 10 min, Cart place/review stage 10 min, app in the foreground 2 h; 26 working days a month;
  // the evening peak hour carries 1/4 of the day's chat time (spec 1.7: 240 evening minutes).
  const M = 10000, active = 0.6, days = 26;
  const perDay = (x, minutes) => x * (minutes / 60);
  const fleet = (side) => {
    const chat = perHour.chatBusy[side], exp = perHour.expressIdle[side], areas = perHour.areasIdle[side], web = perHour.webCheck[side];
    const calls = perDay(chat.calls, 15) + perDay(exp.calls, 10) + perDay(areas.calls, 10) + perDay(web.calls, 120);
    const bytes = perDay(chat.gzip, 15) + perDay((chat.socket || 0), 15) + perDay(exp.gzip, 10) + perDay(areas.gzip, 10) + perDay(web.bytes, 120);
    const rows = perDay(chat.rows, 15) + perDay(exp.rows, 10) + perDay(areas.rows, 10);
    return { callsPerDay: Math.round(calls * M * active), callsPerMonth: Math.round(calls * M * active * days),
      gbPerMonth: round(bytes * M * active * days / 1e9, 1), rowsPerMonth: Math.round(rows * M * active * days),
      peakRpcPerSecond: round((chat.calls * M * active * (15 / 240)) / 3600 + (exp.calls + areas.calls) * M * active * (10 / 240) / 3600, 1) };
  };
  const chatOpenPeak = M * active * 15 / 240; // ≈ 375 rooms open at the evening peak (spec 1.7)
  // Billing rule (spec C1.7 [M]): each broadcast or Presence event is 1 sent + 1 per receiving client. A room has one
  // subscribed client (the marketer alone: the supervisor is not in the chat or on an old app) or two; a sender also
  // receives her own. Busy = 1 message a minute each way (the chatBusy hour above); typical = 10 messages per
  // 15-minute open chat, both sides together.
  const chatHour = (messagesPerHour, receivers) => {
    const signals = messagesPerHour * 2; // a message and its read mark
    const typing = messagesPerHour * 2; // two Presence events per typing burst (on, off)
    const joins = 2 * receivers; // join and its Presence sync
    return { signals, typing, billed: signals * (1 + receivers) + typing * (1 + receivers) + joins };
  };
  const busy = [chatHour(120, 1), chatHour(120, 2)], typical = [chatHour(40, 1), chatHour(40, 2)];
  const chatHoursPerMonth = (15 / 60) * M * active * days;
  const expressBilled = 8 * 2 * (10 / 60) * M * active * days; // 8 signals an hour while the receipt is open, 1 receiver
  const realtime = {
    chatOpenAtPeak: Math.round(chatOpenPeak),
    billedPerChatHour: { busy: busy.map((x) => x.billed), typical: typical.map((x) => x.billed) },
    billedPerMonth: { busy: busy.map((x) => Math.round(x.billed * chatHoursPerMonth + expressBilled)),
      typical: typical.map((x) => Math.round(x.billed * chatHoursPerMonth + expressBilled)) },
    peakBroadcastSentPerSecond: { busy: round(chatOpenPeak * busy[0].signals / 3600, 1), typical: round(chatOpenPeak * typical[0].signals / 3600, 1) },
    peakBroadcastWithFanOutPerSecond: { busy: round(chatOpenPeak * busy[1].signals * 3 / 3600, 1), typical: round(chatOpenPeak * typical[1].signals * 3 / 3600, 1) },
    peakPresenceSentPerSecond: { busy: round(chatOpenPeak * busy[0].typing / 3600, 1), typical: round(chatOpenPeak * typical[0].typing / 3600, 1) },
    peakPresenceWithFanOutPerSecond: { busy: round(chatOpenPeak * busy[1].typing * 3 / 3600, 1), typical: round(chatOpenPeak * typical[1].typing * 3 / 3600, 1) },
    peakSocketsMarketers: Math.round(chatOpenPeak + M * active * 10 / 240),
    // The included 5 M messages a month last up to this many ACTIVE marketers (review C1-R5: divided by the active
    // marketers, not by all 10,000, and the same receiver assumption on both bounds), as [1 client, 2 clients] per room;
    // the total marketers at 60 % activity is that figure / 0.6.
    includedMonthlyQuotaUsedUpAtActiveMarketers: {
      busy: busy.map((x) => Math.round(5e6 / ((x.billed * chatHoursPerMonth + expressBilled) / (M * active)))),
      typical: typical.map((x) => Math.round(5e6 / ((x.billed * chatHoursPerMonth + expressBilled) / (M * active)))) },
  };
  return { perHour, latency, fleet: { before: fleet('before'), after: fleet('after') }, realtime, storms };
}

async function main() {
  const out = process.argv.includes('--json') ? process.argv[process.argv.indexOf('--json') + 1] : null;
  const t0 = Date.now();
  const db = await database();
  const plan = await clientPlan();
  const storms = { all10000: storm(10000), peak400: storm(400) };
  const result = { model: MODEL, db, plan, ...report(db, plan, storms), elapsedMs: Date.now() - t0 };
  const json = JSON.stringify(result, (k, v) => (k === 'latencyWaits' ? undefined : v), 2);
  if (out) fs.writeFileSync(out, json);
  console.log(json);
}
main().catch((e) => { console.error(e); process.exit(1); });
