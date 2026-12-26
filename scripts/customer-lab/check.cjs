#!/usr/bin/env node
// Proves the running lab (up.sh) carries real private Realtime signals: joins as the apps do (supabase-js, a private
// channel, the user's own token), signals caused by the real functions and sent by the database, refused joins and a
// refused client broadcast; then the latency of about 100 signals. Exits 1 when anything differs.
//   node scripts/customer-lab/check.cjs [--url http://127.0.0.1:8790] [--family team|chat] [--events 100]
// The team chat (team:<room>) is always checked; the customer chat (chat:<inbox>:<n>) too once its migration is there.
const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");
const { ROOT } = require("./lab.cjs");
const kit = ["apps/customer", "apps/marketer"].map((app) => path.join(ROOT, app, "node_modules/@supabase/supabase-js")).find((p) => fs.existsSync(p));
if (!kit) { console.error("Run `npm ci` in apps/customer first."); process.exit(2); }
const { createClient } = require(kit);
const { Client } = require(path.join(ROOT, "node_modules/pg"));

const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > 0 ? process.argv[i + 1] : fallback; };
const URL = arg("--url", "http://127.0.0.1:8790"), EVENTS = Number(arg("--events", 100)), ONLY = arg("--family", "");
const sleep = (ms) => new Promise((done) => setTimeout(done, ms));
const now = () => performance.timeOrigin + performance.now(); // the containers share this machine's clock
const results = [];
const expect = (ok, text) => { results.push(ok); console.log(`${ok ? "ok  " : "FAIL"} ${text}`); };
const stats = (values) => { const v = values.filter(Number.isFinite).sort((a, b) => a - b); const at = (p) => v.length ? v[Math.min(v.length - 1, Math.ceil(p * v.length) - 1)].toFixed(1) : "–";
  return `p50 ${at(0.5)} ms, p95 ${at(0.95)} ms, max ${at(1)} ms (${v.length})`; };

async function person(state, who) {
  const session = await (await fetch(`${URL}/__lab/session`, { method: "POST", body: JSON.stringify({ who }) })).json();
  if (!session.access_token) throw Error(`no session for ${who}: ${JSON.stringify(session)}`);
  const client = createClient(URL, state.key, { auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false } });
  await client.auth.setSession(session);
  await client.realtime.setAuth();
  const rpc = async (name, args) => { const { data, error } = await client.rpc(name, args); if (error) throw Error(`${who} ${name}: ${error.message}`); return data; };
  return { who, client, rpc };
}
/** Joins a topic and keeps every signal with the time it arrived. */
function join(someone, topic) {
  const heard = [];
  const channel = someone.client.channel(topic, { config: { private: true, broadcast: { self: true } } });
  channel.on("broadcast", { event: "*" }, (m) => heard.push({ at: now(), event: m.event, ...m.payload }));
  return new Promise((done) => {
    const timer = setTimeout(() => finish("TIMED_OUT"), 12000);
    let settled = false; // removing a refused channel reports CLOSED once more
    const finish = (status, error) => {
      if (settled) return;
      settled = true; clearTimeout(timer);
      done({ status, error: error?.message ?? "", channel, heard, topic });
      if (status !== "SUBSCRIBED") someone.client.removeChannel(channel);
    };
    channel.subscribe(finish);
  });
}
const wait = async (room, match, ms = 5000) => { const end = Date.now() + ms; while (Date.now() < end) { const found = room.heard.find(match); if (found) return found; await sleep(1); } return null; };

/** The five proofs for one topic: `inside` may join, `outside` may not, `cause()` makes a real change to it. */
async function prove(state, { family, inside, outside, topic, cause }) {
  const room = await join(inside, topic);
  expect(room.status === "SUBSCRIBED", `${family}: ${inside.who} joins her own private topic (${room.status} ${room.error})`);
  if (room.status !== "SUBSCRIBED") throw Error("without a joined channel the rest means nothing");
  // Side by side: Realtime holds a refused join's answer back about five seconds.
  for (const [other, refused] of await Promise.all(outside.map(async (o) => [o, await join(o, topic)]))) {
    expect(refused.status === "CHANNEL_ERROR" && /permission/.test(refused.error), `${family}: ${other.who} is refused the same topic (${refused.status} ${refused.error.slice(0, 90)})`);
  }
  const anon = { client: createClient(URL, state.key, { auth: { persistSession: false } }) };
  const guest = await join(anon, topic);
  expect(guest.status === "CHANNEL_ERROR" && !/transport/.test(guest.error), `${family}: a visitor without an account is refused (${guest.status} ${guest.error.slice(0, 90)})`);
  await anon.client.realtime.disconnect();

  const change = await cause();
  const signal = await wait(room, change.match);
  expect(!!signal && signal.event === "changed", `${family}: the real function's change arrives from the database (${JSON.stringify(signal && { event: signal.event, kind: signal.kind, id: signal.id, revision: signal.revision })})`);

  // A client's own broadcast on the topic, over the socket and over HTTP: nobody hears it, the next real signal still comes.
  const forged = randomUUID();
  await room.channel.send({ type: "broadcast", event: "changed", payload: { kind: "forged", id: forged, revision: 1 } });
  const { data: { session } } = await inside.client.auth.getSession();
  const open = inside.client.channel("nclab-control", { config: { broadcast: { self: true } } });
  const control = new Promise((done) => { open.on("broadcast", { event: "changed" }, () => done(true)); setTimeout(done, 5000, false); });
  open.subscribe((status) => { if (status === "SUBSCRIBED") open.send({ type: "broadcast", event: "changed", payload: { kind: "forged" } }); });
  const http = await fetch(`${URL}/realtime/v1/api/broadcast`, { method: "POST", headers: { "content-type": "application/json", apikey: state.key, authorization: `Bearer ${session.access_token}` },
    body: JSON.stringify({ messages: [{ topic, event: "changed", private: true, payload: { kind: "forged", id: forged, revision: 2 } }] }) });
  const after = await cause();
  const next = await wait(room, after.match);
  await sleep(700);
  expect(!!next && !room.heard.some((m) => m.kind === "forged"), `${family}: a client's own broadcast is not delivered (socket and HTTP ${http.status}), and signals go on`);
  expect(await control, `${family}: the same broadcast on a public channel is delivered (so the refusal above is the policy's)`);
  await inside.client.removeChannel(open);
  return room;
}

/** `changes` are functions that each make one signal in `room`; measured one after the other. */
async function measure(family, sql, changes) {
  const seen = [];
  let made = 0;
  for (const { room, change } of changes) {
    if (made++ > seen.length + 3) break;
    const start = now();
    const { match, key } = await change();
    const signal = await wait(room, match);
    if (signal) seen.push({ start, at: signal.at, answered: now(), topic: room.topic, ...key(signal) });
    await sleep(20);
  }
  // The commit time of each stored message, from the database itself (track_commit_timestamp).
  const rows = (await sql.query(`select topic, payload->>'kind' kind, payload->>'id' id, payload->>'revision' revision,
    (extract(epoch from pg_xact_commit_timestamp(xmin)) * 1000)::float8 as ms from realtime.messages where topic = any($1)`, [[...new Set(seen.map((s) => s.topic))]])).rows;
  const commit = new Map(rows.map((r) => [[r.topic, r.kind, r.id, r.revision].join(), r.ms]));
  for (const s of seen) s.committed = commit.get([s.topic, s.kind, s.id, s.revision].join());
  expect(seen.length === changes.length, `${family}: ${seen.length} of ${changes.length} signals arrived`);
  console.log(`     ${family}, from the call to the signal:   ${stats(seen.map((s) => s.at - s.start))}`);
  console.log(`     ${family}, from the commit to the signal: ${stats(seen.map((s) => s.at - s.committed))}`);
}
const named = (signal) => ({ kind: signal.kind, id: signal.id, revision: String(signal.revision) });

async function team(state, sql) {
  const [sara, rana, hala, huda, salma, layla] = await Promise.all(["sara", "rana", "hala", "huda", "salma", "layla"].map((who) => person(state, who)));
  const chat = (who, args) => who.rpc("team_chat", { p_team: null, p_member: null, p_thread: null, p_visit: who.visit ??= randomUUID(), ...args });
  const at = (member) => ({ p_team: state.team, p_member: member });
  const send = async (who, where, thread, body) => {
    const key = randomUUID(), page = await chat(who, { ...where, p_thread: thread, p_body: body, p_key: key });
    const { id } = page.messages.find((m) => m.key === key);
    return { id, match: (m) => m.kind === "message" && m.id === id, key: named };
  };
  const read = async (who, where, thread, id) => { await chat(who, { ...where, p_thread: thread, p_seen: [id] }); return { match: (m) => m.kind === "read" && m.id === id, key: named }; };

  const first = await chat(sara, {});
  // Sara listens, her supervisor writes; another seller, another supervisor and a customer may not join.
  const room = await prove(state, { family: "team", inside: sara, outside: [rana, salma, layla], topic: first.topic,
    cause: () => send(huda, at(state.sellers.sara.member), first.thread, "مرحباً سارة") });

  // Twenty messages a minute per sender and room is the product's own limit, so the run goes round three rooms: the
  // seller writes (her supervisor hears it), the supervisor reads it (the seller hears that), and so on.
  const rooms = [];
  for (const seller of [sara, rana, hala]) {
    const page = seller === sara ? first : await chat(seller, {});
    rooms.push({ seller, member: state.sellers[seller.who].member, thread: page.thread, hers: seller === sara ? room : await join(seller, page.topic), leader: await join(huda, page.topic) });
    // supabase-js keeps one channel per topic and client, so the supervisor's client holds the three rooms together.
  }
  const changes = [];
  for (let i = 0; changes.length < EVENTS && i < 54; i++) {
    const r = rooms[i % rooms.length];
    let sent;
    changes.push({ room: r.leader, change: async () => (sent = await send(r.seller, {}, r.thread, `رسالة ${i + 1}`)) });
    changes.push({ room: r.hers, change: () => read(huda, at(r.member), r.thread, sent.id) });
  }
  await measure("team", sql, changes);
  for (const p of [sara, rana, hala, huda, salma, layla]) await p.client.removeAllChannels();
}

/** The customer chat by docs/customer-chat-contract.md: one inbox topic per account; `message` and `read` name the room. */
async function customerChat(state, sql) {
  const [layla, nour, sara, rana, huda] = await Promise.all(["layla", "nour", "sara", "rana", "huda"].map((who) => person(state, who)));
  const call = async (who, name, args) => { const r = await who.rpc(name, args); if (!r?.ok) throw Error(`${who.who} ${name}: ${JSON.stringify(r)}`); return r; };
  const heard = (kind, room, start) => ({ match: (m) => m.kind === kind && m.id === room && m.at >= start, key: named });
  const ask = async (who, body) => {
    const start = now(), sent = await call(who, "customer_chat_send", { p_code: state.stores.sara, p_key: randomUUID(), p_body: body });
    return { ...heard("message", sent.room.id, start), room: sent.room.id, seq: sent.message.seq };
  };
  const { topic } = await call(sara, "seller_chat_inbox", {});
  // Sara listens; another seller, her supervisor and the customers themselves may not join her inbox.
  const hers = await prove(state, { family: "chat", inside: sara, outside: [rana, huda, layla, nour], topic, cause: () => ask(layla, "هل المنتج متوفر؟") });

  // Both of her customers write, she reads and answers, they read: under twenty messages a minute per sender and room.
  const rooms = [];
  for (const customer of [layla, nour]) {
    const own = await join(customer, (await call(customer, "customer_chat_sync", { p_code: state.stores.sara })).topic);
    expect(own.status === "SUBSCRIBED", `chat: ${customer.who} joins her own private topic (${own.status} ${own.error})`);
    rooms.push({ customer, own });
  }
  const changes = [];
  for (let i = 0; changes.length < EVENTS && i < 32; i++) {
    const { customer, own } = rooms[i % 2];
    let asked, answer;
    const read = async (who, name, message) => { const start = now(); await call(who, name, { p_room: asked.room, p_upto: message.seq }); return heard("read", asked.room, start); };
    changes.push({ room: hers, change: async () => (asked = await ask(customer, `سؤال ${i + 1}`)) },
      { room: own, change: () => read(sara, "seller_chat_read", asked) },
      { room: own, change: async () => {
        const start = now(), sent = await call(sara, "seller_chat_send", { p_room: asked.room, p_key: randomUUID(), p_body: `جواب ${i + 1}` });
        answer = sent.message; return heard("message", asked.room, start);
      } },
      { room: hers, change: () => read(customer, "customer_chat_read", answer) });
  }
  await measure("chat", sql, changes);
  for (const p of [layla, nour, sara, rana, huda]) await p.client.removeAllChannels();
}

(async () => {
  const state = await (await fetch(`${URL}/__lab/state`)).json();
  const sql = new Client({ connectionString: state.db });
  await sql.connect();
  if (!ONLY || ONLY === "team") await team(state, sql);
  if (state.chat && (!ONLY || ONLY === "chat")) await customerChat(state, sql);
  else if (ONLY !== "team") console.log("     chat: its migration is not in this database yet, not checked");
  await sql.end();
  const failed = results.filter((ok) => !ok).length;
  console.log(failed ? `${failed} of ${results.length} failed` : `all ${results.length} passed in ${Math.round(performance.now() / 1000)} s`);
  process.exit(failed ? 1 : 0);
})().catch((error) => {
  console.error(error);
  if (/تمهّلي|slow_down/.test(error.message)) console.error("That is the product's own limit (20 messages a minute): run the check again in a minute.");
  process.exit(1);
});
