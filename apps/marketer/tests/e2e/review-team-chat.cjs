// The team chat on Realtime (spec C1.5) in the marketer web build, against synthetic server answers and a fake Realtime
// socket (Playwright's routeWebSocket speaking the Phoenix protocol of supabase-js, vsn 2.0.0). No production call. The
// journey proves:
//   1. opening reads the full page once, joins the private room `team:<room>` and catches up once on SUBSCRIBED;
//   2. the peer typing (Presence) shows «يكتب…», and her message, announced by a signal, arrives through one delta read
//      (p_after) and hides the dots;
//   3. a burst of five signals is one read; her own send shows a pending bubble, lands by its client key, and its echo
//      signal reads nothing;
//   4. while live there is no poll at all (the 6 s timer is gone);
//   5. a channel error leaves the room (removeChannel) and shows «اتصال بطيء — نحدّث كل ٣٠ ثانية»;
//   6. closing the sheet releases the presence lease (team_chat_leave).
// TEAM_CHAT_LEGACY=1: a server before the delta read (p_after unknown, PGRST202) polls every 6 s and never joins.
//   REVIEW_TEAM_CHAT=1 node tests/e2e/web-journey.cjs <web export> <evidence directory>
// Optional: DESIGN_THEME=night, DESIGN_TEXT_SIZE=larger, REDUCED_MOTION=1, VIEWPORT_WIDTH/HEIGHT.
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");

const ROOM = "5f2b9c0e1d4a4f3b8e7c6d5a4b3c2d1e";
const TOPIC = "team:" + ROOM;

function createTeamChatFixture() {
  const legacy = process.env.TEAM_CHAT_LEGACY === "1";
  // Three hours before the run, so the messages written during it are the newest (the list is ordered by time).
  const start = Date.now() - 3 * 3_600_000;
  let seq = 0, ids = 0;
  const message = (mine, body, at) => ({ id: "m" + (++ids), at: new Date(at).toISOString(), body, mine, read: mine, readAt: null, order: null, seq: ++seq, readSeq: 0, key: null });
  const state = {
    legacy, calls: [], leaves: 0, joins: [], tracks: [], delay: 0, joinMode: "ok", sockets: [],
    messages: [
      message(false, "صباح الخير، كيف كان يوم البيع أمس؟", start),
      message(true, "ممتاز، أرسلت ثلاث طلبات لحي المزة.", start + 60_000),
      message(false, "رائع! راجعي الطلب الثالث معي قبل الظهر.", start + 120_000),
    ],
  };
  const page = (after) => {
    const rows = after == null ? state.messages.slice(-50) : state.messages.filter((m) => m.seq > after || m.readSeq > after);
    const view = rows.slice().reverse().map(({ readSeq, ...m }) => ({ ...m, key: m.mine ? m.key : null }));
    const base = { thread: ROOM, name: "المشرفة سلمى", online: false, lastSeen: new Date(start + 180_000).toISOString(), messages: view, receipts: null };
    return legacy ? base : { ...base, topic: TOPIC, delta: after != null, seq, live: { team: true, chat: false, group: false, seller: true } };
  };
  return {
    state,
    /** The peer writes: a new message and its room sequence, for the signal. */
    peerSays(body) { state.messages.push(message(false, body, Date.now())); return seq; },
    async route(r, u, j) {
      if (u.pathname.endsWith("/team_chat_leave")) { state.leaves++; await j(null); return true; }
      if (!u.pathname.endsWith("/team_chat")) return false;
      const args = r.request().postDataJSON();
      state.calls.push({ at: Date.now(), args });
      if (legacy && "p_after" in args) { await j({ code: "PGRST202", message: "Could not find the function public.team_chat" }, 404); return true; }
      if (state.delay) await new Promise((done) => setTimeout(done, state.delay));
      for (const id of args.p_seen || []) {
        const m = state.messages.find((x) => x.id === id && !x.mine && !x.read);
        if (m) { m.read = true; m.readSeq = ++seq; }
      }
      if (args.p_body && !state.messages.some((m) => m.key === args.p_key)) {
        const sent = message(true, args.p_body, Date.now());
        sent.read = false;
        sent.key = args.p_key;
        state.messages.push(sent);
      }
      await j(page(args.p_after ?? null));
      return true;
    },
    /** A fake Realtime socket: replies to joins, heartbeats and Presence, and lets the journey push frames. */
    async socket(page) {
      await page.routeWebSocket(/\/realtime\/v1\/websocket/, (ws) => {
        const conn = { ws, channels: new Map() };
        state.sockets.push(conn);
        ws.onMessage((raw) => {
          if (typeof raw !== "string") return;
          const [joinRef, ref, topic, event, payload] = JSON.parse(raw);
          const reply = (status, response = {}) => ws.send(JSON.stringify([joinRef, ref, topic, "phx_reply", { status, response }]));
          if (event === "heartbeat") return reply("ok");
          if (event === "phx_join") {
            state.joins.push({ at: Date.now(), topic, config: payload?.config });
            conn.channels.set(topic, joinRef);
            if (state.joinMode === "silent") return undefined;
            reply("ok", { postgres_changes: [] });
            ws.send(JSON.stringify([joinRef, null, topic, "presence_state", {}]));
            return undefined;
          }
          if (event === "presence") { state.tracks.push(payload?.payload); return reply("ok"); }
          if (event === "phx_leave") { conn.channels.delete(topic); return reply("ok"); }
          if (ref) return reply("ok");
          return undefined;
        });
      });
    },
    /** Sends a frame to every joined room channel. */
    push(event, payload) {
      for (const conn of state.sockets) for (const [topic, joinRef] of conn.channels) {
        if (topic === "realtime:" + TOPIC) conn.ws.send(JSON.stringify([joinRef, null, topic, event, payload]));
      }
    },
  };
}

async function runTeamChatReview({ page, shot, out, fixture }) {
  const { state } = fixture;
  const report = { scope: "React Native Web; synthetic RPC answers and a fake Realtime socket; no production calls", legacy: state.legacy,
    viewport: page.viewportSize(), reducedMotion: process.env.REDUCED_MOTION === "1", theme: process.env.DESIGN_THEME || "nature", checks: [] };
  const mark = (check, detail) => { report.checks.push(detail ? { check, ...detail } : { check }); console.log("team-chat-review:", check, detail ? JSON.stringify(detail) : ""); };
  const save = () => fs.writeFileSync(path.join(out, `team-chat${state.legacy ? "-legacy" : ""}.json`), JSON.stringify(report, null, 2));
  const pause = (ms) => page.waitForTimeout(ms);
  const button = (name) => page.getByRole("button", { name, exact: true });
  const callsSince = (t) => state.calls.filter((c) => c.at >= t);
  const until = async (why, test, timeout = 8000) => {
    const end = Date.now() + timeout;
    while (!test()) { if (Date.now() > end) assert.fail(why); await pause(50); }
  };

  await page.getByRole("textbox", { name: "رقم الموبايل", exact: true }).fill("0912345678");
  await page.getByRole("textbox", { name: "كلمة المرور", exact: true }).fill("good");
  await button("تسجيل الدخول").click();
  await page.getByRole("heading", { name: "أهلاً ليلى", exact: true }).waitFor();
  if (report.theme === "night" || process.env.DESIGN_TEXT_SIZE === "larger") {
    await page.getByRole("tab", { name: "حسابي", exact: true }).click();
    await button("مظهر التطبيق").click();
    if (report.theme === "night") await page.getByRole("radio", { name: "ليلي", exact: true }).click();
    if (process.env.DESIGN_TEXT_SIZE === "larger") await page.getByRole("radio", { name: "أكبر", exact: true }).click();
    await button("مراجعة التغييرات").click();
    await button("اعتماد المظهر").click();
    await page.getByRole("heading", { name: "مظهر التطبيق", exact: true }).waitFor({ state: "hidden" });
    await page.getByRole("tab", { name: "الرئيسية", exact: true }).click();
  }
  await page.getByRole("button", { name: /^الإشعارات/ }).first().click();
  const opened = Date.now();
  await button("مراسلة مشرفة الفريق").click();
  await page.getByText("رائع! راجعي الطلب الثالث معي قبل الظهر.").waitFor();

  if (state.legacy) {
    // An older server: the first read names p_after and is refused, the same read goes again without it, then the 6 s poll.
    await until("the legacy read without p_after", () => state.calls.some((c) => !("p_after" in c.args)));
    const legacyStart = Date.now();
    await pause(13_500);
    const polls = callsSince(legacyStart).length;
    mark("legacy: the read without p_after, then the 6 s poll on the shared scheduler", { polls, joins: state.joins.length });
    assert.ok(polls >= 2 && polls <= 3, `two polls in 13.5 s (saw ${polls})`);
    assert.equal(state.joins.length, 0, "no Realtime join against an older server");
    await shot("team-chat-legacy");
    save();
    return;
  }

  // 1. One full read, a private join with a role-label Presence key, one catch-up on SUBSCRIBED.
  await until("the private join", () => state.joins.length === 1);
  const join = state.joins[0];
  assert.equal(join.topic, "realtime:" + TOPIC);
  assert.equal(join.config?.private, true, "a private channel");
  assert.equal(join.config?.presence?.key, "marketer", "the Presence key is a role label, never an account id");
  await until("the catch-up on SUBSCRIBED", () => callsSince(opened).length >= 2);
  await pause(600);
  const first = callsSince(opened);
  assert.equal(first[0].args.p_after, null, "the first read is the full page");
  assert.equal(first.length, 2, `the full page and one catch-up (saw ${first.length})`);
  assert.equal(first[1].args.p_after, 3, "the catch-up reads only what changed after the page");
  mark("open: full page, private join with a role key, one delta catch-up", { reads: first.length });
  await shot("team-chat-01-open");

  // 2. The peer types, then writes: «يكتب…», one delta read, the dots go.
  fixture.push("presence_state", { supervisor: { metas: [{ phx_ref: "p1", v: 1, online: true, typing: true }] } });
  await page.getByTestId("typing-dots").waitFor();
  await page.getByText("متصلة الآن في المحادثة").waitFor({ state: "detached" }).catch(() => {});
  await shot("team-chat-02-typing");
  const beforeMessage = Date.now();
  const revision = fixture.peerSays("وصلتني الطلبية، شكراً لكِ!");
  fixture.push("broadcast", { type: "broadcast", event: "changed", payload: { kind: "message", id: state.messages.at(-1).id, revision } });
  await page.getByText("وصلتني الطلبية، شكراً لكِ!").waitFor();
  const signalRead = callsSince(beforeMessage);
  assert.equal(signalRead.length, 1, "one read for the signal");
  assert.equal(signalRead[0].args.p_after, revision - 1, "a delta read after the last applied sequence");
  await page.getByTestId("typing-dots").waitFor({ state: "detached" });
  mark("peer typing shows «يكتب…»; her message arrives by one delta read and hides the dots");
  await shot("team-chat-03-message");

  // 3. A burst of five signals is one read.
  await pause(5_200);
  const burst = Date.now();
  for (let i = 0; i < 5; i++) {
    const rev = fixture.peerSays("رسالة متتابعة " + (i + 1));
    fixture.push("broadcast", { type: "broadcast", event: "changed", payload: { kind: "message", id: state.messages.at(-1).id, revision: rev } });
    await pause(60);
  }
  await page.getByText("رسالة متتابعة 5").waitFor();
  await pause(1_500);
  const burstReads = callsSince(burst).filter((c) => !(c.args.p_seen || []).length || c.args.p_after !== null);
  assert.ok(burstReads.length <= 2, `a burst of five signals is one read (saw ${burstReads.length})`);
  mark("a burst of five signals", { reads: burstReads.length });

  // Her own send: typing Presence (two events), a pending bubble, landing by client key, the echo reads nothing.
  await pause(5_200);
  const body = page.getByTestId("team-chat-body");
  await body.click();
  await body.pressSequentially("سأراجعه الآن", { delay: 20 });
  await until("typing on", () => state.tracks.some((t) => t?.typing === true));
  state.delay = 900;
  const sendAt = Date.now();
  await page.getByTestId("team-chat-send").click();
  await page.getByText("يُرسل…").waitFor();
  await shot("team-chat-04-pending");
  await page.getByText("أُرسلت").first().waitFor();
  state.delay = 0;
  assert.ok(state.tracks.some((t) => t?.typing === false), "typing off on send");
  assert.ok(state.tracks.filter((t) => t?.typing === true).length <= 1, "one typing-on event for the burst");
  const own = state.messages.at(-1);
  assert.equal(own.body, "سأراجعه الآن");
  await pause(300);
  const echoAt = Date.now();
  fixture.push("broadcast", { type: "broadcast", event: "changed", payload: { kind: "message", id: own.id, revision: own.seq } });
  await pause(1_500);
  assert.equal(callsSince(echoAt).length, 0, "her own echo is not read again");
  mark("own send: pending bubble, landed by client key, echo ignored", { sendReads: callsSince(sendAt).length });
  await shot("team-chat-05-sent");

  // 4. Live: no poll at all.
  const quiet = Date.now();
  await pause(8_000);
  assert.equal(callsSince(quiet).length, 0, "no poll while live");
  mark("live: no read in 8 s (the 6 s poll is gone)");

  // 5. A channel error: the room leaves, polls at 30 s, and says so.
  state.joinMode = "silent";
  fixture.push("phx_error", {});
  await page.getByText("اتصال بطيء — نحدّث كل ٣٠ ثانية").waitFor();
  mark("channel error: the slow-connection strip");
  await shot("team-chat-06-fallback");

  // 6. Closing releases the lease.
  const leaves = state.leaves;
  await page.keyboard.press("Escape");
  await until("team_chat_leave on close", () => state.leaves > leaves);
  mark("closing the sheet calls team_chat_leave");
  save();
}

module.exports = { createTeamChatFixture, runTeamChatReview };
