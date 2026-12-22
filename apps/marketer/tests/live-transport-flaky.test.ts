// The kit's live transport under a flaky network and quick returns from the background (PR #515). realtime-js skips
// connect() while its socket is closing (about 3.3 s on Supabase), so a channel subscribed meanwhile had its join
// buffered until the 10 s join timeout (TIMED_OUT), and live signals came about 11 s late. These tests run the transport,
// and the marketer app's own composition of it (both rooms, the NetInfo watch, the app state), on a virtual clock against
// a simulated realtime-js: same rules, deterministic offsets from a seeded sequence.
import assert from "node:assert/strict";
import test from "node:test";
import { liveCore } from "../../../packages/naturecare-ui/src/live/core.ts";
import { createSupabaseTransport } from "../../../packages/naturecare-ui/src/live/supabaseTransport.ts";
import { networkFromWatch, sellerTopic } from "../src/live/liveNetwork.ts";
import { createConnectionWatch, readingOnline } from "../src/live/connectionState.ts";

const settle = async () => { for (let i = 0; i < 12; i++) await new Promise((r) => setImmediate(r)); };

/** A deterministic sequence in [0, 1) (mulberry32). */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Virtual time: timers run in order, and the promises they start settle before the next one. */
function virtualClock(seed: number) {
  let now = 0, ids = 0;
  const timers = new Map<number, { at: number; run: () => void }>();
  const clock = {
    now: () => now,
    setTimeout: (run: () => void, ms: number): unknown => { const id = ++ids; timers.set(id, { at: now + Math.max(0, ms || 0), run }); return id; },
    clearTimeout: (id: unknown) => { timers.delete(id as number); },
    random: seeded(seed),
    async advance(ms: number) {
      const end = now + ms;
      await settle();
      for (;;) {
        let next: [number, { at: number; run: () => void }] | null = null;
        for (const entry of timers) if (entry[1].at <= end && (!next || entry[1].at < next[1].at)) next = entry;
        if (!next) break;
        timers.delete(next[0]);
        now = next[1].at;
        next[1].run();
        await settle();
      }
      now = end;
      await settle();
    },
    /** Advances in 10 ms steps until check() holds; the time it took, or null after maxMs. */
    async until(check: () => boolean, maxMs: number) {
      const start = now;
      while (!check()) {
        if (now - start >= maxMs) return null;
        await clock.advance(10);
      }
      return now - start;
    },
  };
  return clock;
}
type Clock = ReturnType<typeof virtualClock>;

type SimChannel = {
  topic: string; config: Record<string, unknown>; state: "closed" | "joining" | "joined" | "errored" | "leaving";
  handlers: { type: string; filter: Record<string, unknown>; cb: (message: { payload?: unknown }) => void }[];
  cb: ((status: string, error?: Error) => void) | null; joinTimer: unknown; buffered: boolean;
  on(type: string, filter: Record<string, unknown>, cb: (message: { payload?: unknown }) => void): SimChannel;
  subscribe(cb: (status: string, error?: Error) => void): SimChannel;
  presenceState(): Record<string, unknown[]>;
  track(meta: Record<string, unknown>): Promise<string>;
};

/**
 * realtime-js 2.119.2 as the transport meets it: one channel per topic (`channel()` returns the one still listed, even
 * while it is being removed); subscribe() calls connect(), which does nothing while the socket is connecting, open or
 * closing; a join sent on a socket that is not open waits in the send buffer, flushed when a socket opens; a join not
 * answered in 10 s reports TIMED_OUT; disconnect() answers once the socket has closed (3.3 s), and a second call
 * meanwhile answers at once.
 */
function realtimeSim(clock: Clock, timing: Partial<Record<"closeMs" | "connectMs" | "joinMs" | "leaveMs" | "authMs" | "joinTimeoutMs", number>> = {}) {
  const t = { closeMs: 3300, connectMs: 60, joinMs: 40, leaveMs: 20, authMs: 5, joinTimeoutMs: 10_000, ...timing };
  const sockets: { state: "connecting" | "open" | "closing" | "closed" }[] = [];
  const channels: SimChannel[] = [];
  const log = {
    timedOut: 0, subscribed: 0, disconnects: 0, disconnectWhileJoined: 0, subscribedWhileClosing: 0, maxOpenSockets: 0,
    closeStarts: [] as number[], closeEnds: [] as number[], maxChannelsPerTopic: 0,
  };
  const current = () => sockets[sockets.length - 1];
  const isOpen = () => current()?.state === "open";
  const countSockets = () => { log.maxOpenSockets = Math.max(log.maxOpenSockets, sockets.filter((s) => s.state !== "closed").length); };
  const sendJoin = (ch: SimChannel) => {
    clock.setTimeout(() => {
      if (ch.state !== "joining" || !isOpen() || !channels.includes(ch)) return;
      clock.clearTimeout(ch.joinTimer);
      ch.state = "joined";
      log.subscribed++;
      ch.cb?.("SUBSCRIBED");
    }, t.joinMs);
  };
  const connect = () => {
    const s = current();
    if (s && s.state !== "closed") return;
    const socket: { state: "connecting" | "open" | "closing" | "closed" } = { state: "connecting" };
    sockets.push(socket);
    countSockets();
    clock.setTimeout(() => {
      if (socket.state !== "connecting") return;
      socket.state = "open";
      for (const ch of channels) if (ch.buffered && ch.state === "joining") { ch.buffered = false; sendJoin(ch); }
    }, t.connectMs);
  };
  const client = {
    channel(topic: string, options: { config: Record<string, unknown> }): SimChannel {
      const listed = channels.find((c) => c.topic === topic);
      if (listed) return listed;
      const ch: SimChannel = {
        topic, config: options.config, state: "closed", handlers: [], cb: null, joinTimer: null, buffered: false,
        on(type, filter, cb) { ch.handlers.push({ type, filter, cb }); return ch; },
        subscribe(cb) {
          ch.cb = cb;
          ch.state = "joining";
          ch.joinTimer = clock.setTimeout(() => {
            if (ch.state !== "joining") return;
            ch.state = "errored";
            ch.buffered = false;
            log.timedOut++;
            cb("TIMED_OUT");
          }, t.joinTimeoutMs);
          if (current()?.state === "closing") log.subscribedWhileClosing++;
          connect();
          if (isOpen()) sendJoin(ch);
          else ch.buffered = true;
          return ch;
        },
        presenceState: () => ({}),
        track: () => Promise.resolve("ok"),
      };
      channels.push(ch);
      const perTopic = channels.filter((c) => c.topic === topic).length;
      log.maxChannelsPerTopic = Math.max(log.maxChannelsPerTopic, perTopic);
      return ch;
    },
    removeChannel(ch: SimChannel) {
      const answered = ch.state === "joined" && isOpen();
      clock.clearTimeout(ch.joinTimer);
      ch.state = "leaving";
      ch.buffered = false;
      return new Promise<string>((done) => clock.setTimeout(() => {
        const i = channels.indexOf(ch);
        if (i >= 0) channels.splice(i, 1);
        ch.state = "closed";
        done("ok");
      }, answered ? t.leaveMs : 0));
    },
    getChannels: () => channels,
    realtime: {
      setAuth: () => new Promise<void>((done) => clock.setTimeout(done, t.authMs)),
      disconnect() {
        log.disconnects++;
        if (channels.some((c) => c.state === "joined" || c.state === "joining")) log.disconnectWhileJoined++;
        const s = current();
        if (!s || s.state === "closed" || s.state === "closing") return Promise.resolve("ok");
        s.state = "closing";
        log.closeStarts.push(clock.now());
        return new Promise<string>((done) => clock.setTimeout(() => {
          s.state = "closed";
          log.closeEnds.push(clock.now());
          countSockets();
          done("ok");
        }, t.closeMs));
      },
    },
  };
  return {
    client, channels, log, timing: t,
    socketState: () => current()?.state ?? "closed",
    /** The database's Broadcast: reaches the joined channels of the topic on an open socket. */
    broadcast(topic: string, payload: unknown) {
      let reached = 0;
      if (!isOpen()) return 0;
      for (const ch of channels) {
        if (ch.topic !== topic || ch.state !== "joined") continue;
        for (const h of ch.handlers) if (h.type === "broadcast") { h.cb({ payload }); reached++; }
      }
      return reached;
    },
  };
}

const TEAM = "team:" + "a".repeat(32);
const SELLER = sellerTopic("B0B0B0B0-0000-4000-8000-000000000001") as string;

/** A room's handlers that record what the transport tells it. */
function listener() {
  const heard = { states: [] as string[], signals: [] as unknown[] };
  return { heard, handlers: { status: (s: string) => heard.states.push(s), signal: (p: unknown) => heard.signals.push(p), presence: () => {} } };
}

test("flaky network: 20 rapid offline/online cycles inside the close window never time out, and every rejoin hears its signal", async () => {
  const clock = virtualClock(7);
  const sim = realtimeSim(clock);
  const transport = createSupabaseTransport(sim.client);
  const offsets = seeded(20261221);
  const topics = [TEAM, SELLER];
  let rooms = topics.map((topic) => ({ topic, ...listener() }));
  let handles = rooms.map((r) => transport.join(r.topic, r.handlers, r.topic === TEAM ? { presence: { key: "marketer" } } : undefined));
  const allSubscribed = () => rooms.every((r) => r.heard.states.includes("SUBSCRIBED"));
  assert.notEqual(await clock.until(allSubscribed, 1000), null, "first join");
  const latencies: number[] = [];
  let insideClose = 0;
  for (let cycle = 0; cycle < 20; cycle++) {
    // Offline: every room leaves, the last removal closes the socket. Then one to three flaps before it settles online,
    // each landing anywhere in the 3.3 s close window.
    const flaps = 1 + Math.floor(offsets() * 3);
    let joinedAt = 0;
    for (let flap = 0; flap < flaps; flap++) {
      for (const handle of handles) transport.leave(handle);
      await clock.advance(Math.floor(offsets() * sim.timing.closeMs));
      // Inside the window: the old channels are still being removed, or the socket is still closing.
      if (sim.channels.length > 0 || sim.socketState() === "closing") insideClose++;
      rooms = topics.map((topic) => ({ topic, ...listener() }));
      handles = rooms.map((r) => transport.join(r.topic, r.handlers, r.topic === TEAM ? { presence: { key: "marketer" } } : undefined));
      joinedAt = clock.now();
      if (flap < flaps - 1) await clock.advance(Math.floor(offsets() * 400));
    }
    const answered = await clock.until(() => rooms.every((r) => r.heard.states.length > 0), 15_000);
    assert.notEqual(answered, null, `cycle ${cycle}: every room heard back`);
    latencies.push(clock.now() - joinedAt);
    for (const r of rooms) assert.deepEqual(r.heard.states, ["SUBSCRIBED"], `cycle ${cycle} ${r.topic}: SUBSCRIBED only, no TIMED_OUT`);
    assert.ok(clock.now() - joinedAt <= sim.timing.closeMs + 500, `cycle ${cycle}: joined within the close window plus a join, not after a 10 s timeout (${clock.now() - joinedAt} ms)`);
    assert.equal(sim.channels.length, topics.length, `cycle ${cycle}: one channel per topic, none leaked`);
    // A signal sent after the rejoin reaches the room.
    for (const r of rooms) {
      assert.equal(sim.broadcast(r.topic, { kind: "message", id: `m${cycle}`, revision: cycle + 1 }), 1, `cycle ${cycle} ${r.topic}: delivered`);
      assert.deepEqual(r.heard.signals, [{ kind: "message", id: `m${cycle}`, revision: cycle + 1 }]);
    }
  }
  for (const handle of handles) transport.leave(handle);
  await clock.advance(5000);
  assert.ok(insideClose >= 25, `most rejoins land inside the close window (${insideClose})`);
  assert.equal(sim.log.timedOut, 0, "no join timed out");
  assert.equal(sim.log.subscribedWhileClosing, 0, "never subscribed while the socket was closing");
  assert.equal(sim.log.disconnectWhileJoined, 0, "the socket never closed under a joined channel");
  assert.equal(sim.log.maxOpenSockets, 1, "at most one socket at a time");
  assert.equal(sim.log.maxChannelsPerTopic, 1, "never two channels on one topic");
  assert.equal(sim.channels.length, 0, "no channel left behind");
  assert.equal(sim.socketState(), "closed", "the socket closes at the end");
  assert.ok(Math.max(...latencies) <= sim.timing.closeMs + 500);
});

for (const offset of [0, 100, 1000, 3000]) {
  test(`fast return from the background ${offset} ms into the socket close: subscribed right after the close, and the next signal arrives`, async () => {
    const clock = virtualClock(offset + 1);
    const sim = realtimeSim(clock);
    const transport = createSupabaseTransport(sim.client);
    const first = [TEAM, SELLER].map((topic) => ({ topic, ...listener() }));
    const before = first.map((r) => transport.join(r.topic, r.handlers));
    assert.notEqual(await clock.until(() => first.every((r) => r.heard.states.includes("SUBSCRIBED")), 1000), null);
    // Background (after the hook's grace): every room leaves and the socket starts closing.
    for (const handle of before) transport.leave(handle);
    assert.notEqual(await clock.until(() => sim.socketState() === "closing", 1000), null, "the close started");
    const closeEnds = sim.log.closeStarts[0] + sim.timing.closeMs;
    await clock.advance(offset);
    const back = [TEAM, SELLER].map((topic) => ({ topic, ...listener() }));
    back.map((r) => transport.join(r.topic, r.handlers));
    assert.notEqual(await clock.until(() => back.every((r) => r.heard.states.length > 0), 15_000), null, "every room heard back");
    for (const r of back) assert.deepEqual(r.heard.states, ["SUBSCRIBED"], `${r.topic}: no TIMED_OUT`);
    assert.equal(sim.log.timedOut, 0);
    assert.equal(sim.log.subscribedWhileClosing, 0, "the joins waited for the close");
    assert.equal(sim.log.closeEnds[0], closeEnds);
    const after = clock.now() - closeEnds;
    assert.ok(after >= 0 && after <= 200, `subscribed ${after} ms after the close completed`);
    for (const r of back) {
      assert.equal(sim.broadcast(r.topic, { kind: "express", id: "o1", revision: 1 }), 1);
      assert.deepEqual(r.heard.signals, [{ kind: "express", id: "o1", revision: 1 }]);
    }
  });
}

/**
 * The marketer app as it runs the transport: realtime.ts's createSupabaseTransport(client) and networkFromWatch over
 * connection.ts's watch (NetInfo readings through readingOnline and createConnectionWatch), two rooms like TeamChat.tsx
 * (Presence key "marketer", room sequence) and Express.tsx (the seller topic, unordered), and the hook's app-state
 * wiring (`room.foreground(next === "active")`, with its 15 s background grace).
 */
function marketerApp(seed: number) {
  const clock = virtualClock(seed);
  const sim = realtimeSim(clock);
  const transport = createSupabaseTransport(sim.client);
  const netinfo = new Set<(reading: { isConnected: boolean | null; isInternetReachable?: boolean | null }) => void>();
  const watch = (handlers: { lost(): void; regained(): void; doubt?(): void }) => {
    const feed = createConnectionWatch((change) => (change === "lost" ? handlers.lost() : change === "doubt" ? handlers.doubt?.() : handlers.regained()));
    const listener = (reading: { isConnected: boolean | null; isInternetReachable?: boolean | null }) => feed(readingOnline(reading, "android"));
    netinfo.add(listener);
    listener({ isConnected: true, isInternetReachable: true });
    return () => { netinfo.delete(listener); };
  };
  const network = networkFromWatch(watch);
  const appState = new Set<(next: string) => void>();
  let seq = 10;
  const make = (name: "team" | "seller", topic: string) => {
    const reads: { reason: string; at: number }[] = [];
    const states: string[] = [];
    const room = liveCore.createRoom({
      clock, transport, network,
      catchUp: (reason) => {
        reads.push({ reason, at: clock.now() });
        return new Promise((done) => clock.setTimeout(() => done(name === "team" ? { seq, topic } : {}), 50));
      },
      onState: (s) => states.push(s),
      ordered: name === "team",
      presence: name === "team" ? { key: "marketer" } : null,
    });
    // useLiveChannel: foreground from AppState, the room follows every change.
    appState.add((next) => room.foreground(next === "active"));
    room.start(topic);
    return { room, reads, states, topic, live: () => room.status().state === "live" };
  };
  const rooms = [make("team", TEAM), make("seller", SELLER)];
  return {
    clock, sim, rooms,
    net: (online: boolean) => { for (const fn of netinfo) fn({ isConnected: online, isInternetReachable: online }); },
    app: (next: string) => { for (const fn of appState) fn(next); },
    allLive: () => rooms.every((r) => r.live()),
    signalBoth() {
      seq++;
      return sim.broadcast(TEAM, { kind: "message", id: "m" + seq, revision: seq }) + sim.broadcast(SELLER, { kind: "express", id: "o" + seq, revision: 1 });
    },
  };
}

test("marketer app: NetInfo flaps inside the close window rejoin both rooms without TIMED_OUT, then catch up and hear the next signal", async () => {
  const app = marketerApp(11);
  const offsets = seeded(515);
  assert.notEqual(await app.clock.until(app.allLive, 2000), null, "both rooms live");
  let insideClose = 0;
  for (let cycle = 0; cycle < 20; cycle++) {
    const flaps = 1 + Math.floor(offsets() * 3);
    let onlineAt = 0;
    for (let flap = 0; flap < flaps; flap++) {
      app.net(false);
      for (const r of app.rooms) assert.equal(r.room.status().state, "paused", `cycle ${cycle}: offline pauses the room`);
      await app.clock.advance(Math.floor(offsets() * app.sim.timing.closeMs));
      if (app.sim.channels.length > 0 || app.sim.socketState() === "closing") insideClose++;
      app.net(true);
      onlineAt = app.clock.now();
      if (flap < flaps - 1) await app.clock.advance(Math.floor(offsets() * 400));
    }
    const statesBefore = app.rooms.map((r) => r.states.length);
    const waited = await app.clock.until(app.allLive, 15_000);
    assert.notEqual(waited, null, `cycle ${cycle}: both rooms live again`);
    assert.ok(app.clock.now() - onlineAt <= app.sim.timing.closeMs + 500, `cycle ${cycle}: live ${app.clock.now() - onlineAt} ms after the connection came back`);
    app.rooms.forEach((r, i) => assert.ok(!r.states.slice(statesBefore[i]).includes("fallback"), `cycle ${cycle}: never fell back`));
    // The catch-up read after the reconnect (coalesced to one per 5 s) still happens.
    for (const r of app.rooms) {
      const read = await app.clock.until(() => r.reads.some((x) => x.at >= onlineAt && x.reason === "reconnect"), 6000);
      assert.notEqual(read, null, `cycle ${cycle} ${r.topic}: the reconnect catch-up ran`);
    }
    await app.clock.advance(100);
    const signalAt = app.clock.now();
    assert.equal(app.signalBoth(), 2, `cycle ${cycle}: both channels hear the database`);
    for (const r of app.rooms) {
      const read = await app.clock.until(() => r.reads.some((x) => x.at >= signalAt && x.reason === "signal"), 2000);
      assert.notEqual(read, null, `cycle ${cycle} ${r.topic}: the signal read ran`);
    }
  }
  assert.ok(insideClose >= 25, `most reconnects land inside the close window (${insideClose})`);
  assert.equal(app.sim.log.timedOut, 0);
  assert.equal(app.sim.log.subscribedWhileClosing, 0);
  assert.equal(app.sim.log.disconnectWhileJoined, 0);
  assert.equal(app.sim.log.maxOpenSockets, 1);
  assert.equal(app.sim.log.maxChannelsPerTopic, 1);
});

test("marketer app: background and back within 0 to 3 s keeps both channels (the 15 s grace); no leave, no close, signals keep coming", async () => {
  const app = marketerApp(12);
  const offsets = seeded(3);
  assert.notEqual(await app.clock.until(app.allLive, 2000), null);
  for (let cycle = 0; cycle < 20; cycle++) {
    app.app("background");
    await app.clock.advance(Math.floor(offsets() * 3000));
    app.app("active");
    await app.clock.advance(100);
    assert.ok(app.allLive(), `cycle ${cycle}: still live`);
    const signalAt = app.clock.now();
    assert.equal(app.signalBoth(), 2);
    for (const r of app.rooms) {
      assert.notEqual(await app.clock.until(() => r.reads.some((x) => x.at >= signalAt && x.reason === "signal"), 2000), null);
    }
  }
  assert.equal(app.sim.log.disconnects, 0, "the socket was never closed");
  assert.equal(app.sim.log.timedOut, 0);
});

test("marketer app: back from the background 0 ms, 100 ms, 1 s and 3 s after the grace closed the socket: live right after the close, resume catch-up, next signal", async () => {
  const app = marketerApp(13);
  assert.notEqual(await app.clock.until(app.allLive, 2000), null);
  for (const offset of [0, 100, 1000, 3000, 0, 3000, 100, 1000]) {
    app.app("background");
    // The grace ends: both rooms pause, leave their channels, and the transport closes the socket.
    assert.notEqual(await app.clock.until(() => app.sim.socketState() === "closing", 16_000), null, "the socket closes after the grace");
    for (const r of app.rooms) assert.equal(r.room.status().state, "paused");
    const closeEnds = app.sim.log.closeStarts[app.sim.log.closeStarts.length - 1] + app.sim.timing.closeMs;
    await app.clock.advance(offset);
    const activeAt = app.clock.now();
    const statesBefore = app.rooms.map((r) => r.states.length);
    app.app("active");
    assert.notEqual(await app.clock.until(app.allLive, 15_000), null, `+${offset} ms: both rooms live`);
    const after = app.clock.now() - closeEnds;
    assert.ok(after >= 0 && after <= 200, `+${offset} ms: live ${after} ms after the close completed`);
    app.rooms.forEach((r, i) => assert.ok(!r.states.slice(statesBefore[i]).includes("fallback"), `+${offset} ms: never fell back`));
    for (const r of app.rooms) {
      assert.ok(r.reads.some((x) => x.at >= activeAt && x.reason === "resume"), `+${offset} ms ${r.topic}: the resume catch-up ran`);
    }
    await app.clock.advance(100);
    const signalAt = app.clock.now();
    assert.equal(app.signalBoth(), 2);
    for (const r of app.rooms) {
      assert.notEqual(await app.clock.until(() => r.reads.some((x) => x.at >= signalAt && x.reason === "signal"), 2000), null);
    }
    await app.clock.advance(6000);
  }
  assert.equal(app.sim.log.timedOut, 0);
  assert.equal(app.sim.log.subscribedWhileClosing, 0);
  assert.equal(app.sim.log.disconnectWhileJoined, 0);
  assert.equal(app.sim.log.maxOpenSockets, 1);
});
