// The kit's live channel (packages/naturecare-ui/src/live, spec 1.4 of the team chat Realtime design): the shared root
// core (live-core.js) read through the kit, the Supabase transport with the client injected (the kit never depends on
// supabase-js), the generalised liveBus, the socket retry every app's createClient uses, and the hook's contract.
// React Native cannot run here, so the hook's source is checked for its contract; the room itself is tested at the root
// (tests/live-core*.test.cjs).
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { liveCore, liveRealtimeOptions } from "../../../packages/naturecare-ui/src/live/core.ts";
import { createLiveBus } from "../../../packages/naturecare-ui/src/live/liveBus.ts";
import { createSupabaseTransport } from "../../../packages/naturecare-ui/src/live/supabaseTransport.ts";

const settle = async () => { for (let i = 0; i < 10; i++) await new Promise((r) => setImmediate(r)); };

test("the kit reads the root core", () => {
  assert.equal(typeof liveCore.createRoom, "function");
  assert.equal(liveCore.DEBOUNCE_MS, 250);
});

test("every app's socket retries at min(30 s, 1 s · 2^n) spread ×0.5 to ×1.5, heartbeat left at the default", () => {
  const options = liveRealtimeOptions(() => 0.5);
  assert.deepEqual([0, 1, 2, 5, 9].map((n) => options.reconnectAfterMs(n)), [1000, 2000, 4000, 30000, 30000]);
  assert.equal("heartbeatIntervalMs" in options, false);
});

/** A fake supabase-js client: channels record their config, handlers and subscribe callback. */
function fakeClient() {
  const channels: any[] = [];
  let auths = 0, disconnects = 0, resolveAuth: (() => void) | null = null;
  const client = {
    channels,
    get auths() { return auths; },
    get disconnects() { return disconnects; },
    holdAuth: false,
    releaseAuth() { resolveAuth?.(); },
    channel(topic: string, options: { config: Record<string, unknown> }) {
      const ch: any = {
        topic, config: options.config, handlers: [] as any[], subscribed: null as null | ((s: string, e?: Error) => void), tracks: [] as unknown[],
        state: {} as Record<string, unknown[]>,
        on(type: string, filter: Record<string, unknown>, cb: (m: any) => void) { ch.handlers.push({ type, filter, cb }); return ch; },
        subscribe(cb: (s: string, e?: Error) => void) { ch.subscribed = cb; return ch; },
        presenceState() { return ch.state; },
        track(meta: unknown) { ch.tracks.push(meta); return Promise.resolve("ok"); },
      };
      channels.push(ch);
      return ch;
    },
    removeChannel(ch: any) { channels.splice(channels.indexOf(ch), 1); return Promise.resolve("ok"); },
    getChannels() { return channels; },
    realtime: {
      setAuth() { auths++; return client.holdAuth ? new Promise<void>((r) => { resolveAuth = r; }) : Promise.resolve(); },
      disconnect() { disconnects++; },
    },
  };
  return client;
}

test("the transport joins a private channel, sets the token first, and passes on only the signal payload", async () => {
  const client = fakeClient();
  const transport = createSupabaseTransport(client);
  const seen: unknown[] = [], states: string[] = [];
  const handle = transport.join("team:" + "a".repeat(32), { status: (s) => states.push(s), signal: (p) => seen.push(p), presence: () => {} });
  const ch = client.channels[0];
  assert.deepEqual(ch.config, { private: true });
  assert.equal(ch.handlers.length, 1, "no Presence listener without a key");
  assert.deepEqual(ch.handlers[0].filter, { event: "changed" });
  assert.equal(ch.subscribed, null, "not subscribed before setAuth()");
  await settle();
  assert.equal(client.auths, 1);
  ch.subscribed("SUBSCRIBED");
  assert.deepEqual(states, ["SUBSCRIBED"]);
  ch.handlers[0].cb({ type: "broadcast", event: "changed", payload: { kind: "message", id: "m1", revision: 3 } });
  ch.handlers[0].cb({ type: "broadcast", event: "changed" });
  assert.deepEqual(seen, [{ kind: "message", id: "m1", revision: 3 }]);
  ch.subscribed("CHANNEL_ERROR", new Error("too_many_connections"));
  assert.deepEqual(states, ["SUBSCRIBED", "CHANNEL_ERROR"]);
  transport.leave(handle);
  await settle();
  assert.equal(client.channels.length, 0, "removeChannel");
  assert.equal(client.disconnects, 1, "the socket closes once no channel is left");
});

test("Presence: the role label is the key, sync hands over the state, track sends the fixed payload", async () => {
  const client = fakeClient();
  const transport = createSupabaseTransport(client);
  const states: Record<string, unknown[]>[] = [];
  const handle = transport.join("team:" + "a".repeat(32), { status: () => {}, signal: () => {}, presence: (s) => states.push(s) }, { presence: { key: "marketer" } });
  const ch = client.channels[0];
  assert.deepEqual(ch.config, { private: true, presence: { key: "marketer" } });
  const sync = ch.handlers.find((h: any) => h.type === "presence");
  assert.deepEqual(sync.filter, { event: "sync" });
  ch.state = { supervisor: [{ v: 1, online: true, typing: true }] };
  sync.cb();
  assert.deepEqual(states, [{ supervisor: [{ v: 1, online: true, typing: true }] }]);
  transport.track?.(handle, { v: 1, online: true, typing: false });
  assert.deepEqual(ch.tracks, [{ v: 1, online: true, typing: false }]);
});

test("a channel left before setAuth() answers is never subscribed; another open channel keeps the socket", async () => {
  const client = fakeClient();
  client.holdAuth = true;
  const transport = createSupabaseTransport(client);
  const noop = { status: () => {}, signal: () => {}, presence: () => {} };
  const keep = transport.join("seller:1", noop);
  client.releaseAuth();
  await settle();
  client.holdAuth = true;
  const gone = transport.join("team:" + "b".repeat(32), noop);
  const ch = client.channels[1];
  transport.leave(gone);
  client.releaseAuth();
  await settle();
  assert.equal(ch.subscribed, null);
  assert.equal(client.disconnects, 0, "the seller channel is still open");
  assert.ok(keep);
  transport.disconnect?.();
  assert.equal(client.disconnects, 1);
});

test("a token that cannot be set fails the join like a channel error", async () => {
  const client = fakeClient();
  client.realtime.setAuth = () => Promise.reject(new Error("no session"));
  const states: string[] = [];
  createSupabaseTransport(client).join("seller:1", { status: (s) => states.push(s), signal: () => {}, presence: () => {} });
  await settle();
  assert.deepEqual(states, ["CHANNEL_ERROR"]);
});

/** supabase-js's own client: one channel per topic (`channel()` returns the open one), removal answered later. */
function dedupingClient() {
  const client = fakeClient();
  const plain = client.channel.bind(client);
  let release: (() => void) | null = null;
  Object.assign(client, {
    holdRemoval: false,
    releaseRemoval() { release?.(); },
    channel(topic: string, options: { config: Record<string, unknown> }) {
      return client.channels.find((c: any) => c.topic === topic) ?? plain(topic, options);
    },
    removeChannel(ch: any) {
      const drop = () => { const i = client.channels.indexOf(ch); if (i >= 0) client.channels.splice(i, 1); return "ok"; };
      if (!(client as any).holdRemoval) return Promise.resolve(drop());
      return new Promise((done) => { release = () => done(drop()); });
    },
  });
  return client as typeof client & { holdRemoval: boolean; releaseRemoval(): void };
}

test("two rooms on one topic share supabase-js's single channel, and it goes when the last one leaves", async () => {
  const client = dedupingClient();
  const transport = createSupabaseTransport(client);
  const heard: string[] = [];
  const room = (name: string) => ({ status: (s: string) => heard.push(name + ":" + s), signal: (p: any) => heard.push(name + ":" + p.id), presence: () => {} });
  const a = transport.join("seller:1", room("a"));
  const b = transport.join("seller:1", room("b"));
  await settle();
  assert.equal(client.channels.length, 1);
  const ch = client.channels[0];
  assert.equal(ch.handlers.length, 1, "one listener on the shared channel");
  ch.subscribed("SUBSCRIBED");
  ch.handlers[0].cb({ payload: { kind: "express", id: "o1", revision: 1 } });
  assert.deepEqual(heard.sort(), ["a:SUBSCRIBED", "a:o1", "b:SUBSCRIBED", "b:o1"]);
  // A third room on a channel already live hears SUBSCRIBED at once, never a second subscribe.
  heard.length = 0;
  const c = transport.join("seller:1", room("c"));
  await settle();
  assert.deepEqual(heard, ["c:SUBSCRIBED"]);
  transport.leave(a);
  transport.leave(c);
  await settle();
  assert.equal(client.channels.length, 1, "kept while a room still uses it");
  assert.equal(client.disconnects, 0);
  transport.leave(b);
  await settle();
  assert.equal(client.channels.length, 0);
  assert.equal(client.disconnects, 1);
});

test("a join while the topic's channel is still being removed waits, then opens a fresh channel", async () => {
  const client = dedupingClient();
  const transport = createSupabaseTransport(client);
  const states: string[] = [];
  const first = transport.join("seller:1", { status: (s) => states.push("1:" + s), signal: () => {}, presence: () => {} });
  await settle();
  const old = client.channels[0];
  old.subscribed("SUBSCRIBED");
  client.holdRemoval = true;
  transport.leave(first);
  transport.join("seller:1", { status: (s) => states.push("2:" + s), signal: () => {}, presence: () => {} });
  await settle();
  assert.equal(client.channels.length, 1, "nothing new before the old channel is gone");
  assert.equal(client.channels[0], old);
  client.releaseRemoval();
  await settle();
  assert.equal(client.channels.length, 1);
  const fresh = client.channels[0];
  assert.notEqual(fresh, old, "a fresh channel, never a second subscribe on the old one");
  assert.ok(fresh.subscribed, "subscribed after the token");
  fresh.subscribed("SUBSCRIBED");
  assert.deepEqual(states, ["1:SUBSCRIBED", "2:SUBSCRIBED"]);
  assert.equal(client.disconnects, 0, "the socket stays for the new room");
});

/**
 * realtime-js's socket close: disconnect() answers only once the socket has closed (about 3.3 s on the preview
 * project), connect() does nothing while it is closing, and a channel subscribed meanwhile has its join buffered
 * until the 10 s join timeout, then reports TIMED_OUT. The fake answers that timeout at once.
 */
function closingClient() {
  const client = dedupingClient();
  const plain = client.channel.bind(client);
  let closed: (() => void) | null = null;
  const socket = { closing: false, subscribedWhileClosing: 0 };
  Object.assign(client, {
    socket,
    finishClose() { socket.closing = false; closed?.(); },
    channel(topic: string, options: { config: Record<string, unknown> }) {
      const ch = plain(topic, options);
      const record = ch.subscribe.bind(ch);
      ch.subscribe = (cb: (s: string, e?: Error) => void) => {
        record(cb);
        if (socket.closing) { socket.subscribedWhileClosing++; queueMicrotask(() => cb("TIMED_OUT")); }
        else queueMicrotask(() => cb("SUBSCRIBED"));
        return ch;
      };
      return ch;
    },
  });
  const counted = client.realtime.disconnect.bind(client.realtime);
  client.realtime.disconnect = () => {
    counted();
    if (socket.closing) return Promise.resolve("ok");
    socket.closing = true;
    return new Promise<void>((done) => { closed = done; });
  };
  return client as typeof client & { socket: typeof socket; finishClose(): void };
}

test("a join while the socket is still closing waits for the close, then subscribes once, without a timeout", async () => {
  const client = closingClient();
  const transport = createSupabaseTransport(client);
  const states: string[] = [];
  const first = transport.join("seller:1", { status: (s) => states.push("1:" + s), signal: () => {}, presence: () => {} });
  await settle();
  assert.deepEqual(states, ["1:SUBSCRIBED"]);
  // Offline, or the app in the background: the last room leaves and the transport closes the socket.
  transport.leave(first);
  await settle();
  assert.equal(client.disconnects, 1);
  assert.equal(client.socket.closing, true);
  // Back online before the close has finished.
  transport.join("seller:1", { status: (s) => states.push("2:" + s), signal: () => {}, presence: () => {} });
  await settle();
  assert.equal(client.socket.subscribedWhileClosing, 0, "never subscribed while the socket is closing");
  assert.deepEqual(states, ["1:SUBSCRIBED"], "no TIMED_OUT, nothing yet");
  client.finishClose();
  await settle();
  assert.deepEqual(states, ["1:SUBSCRIBED", "2:SUBSCRIBED"], "subscribed as soon as the close is done");
  assert.equal(client.disconnects, 1, "no second close while a channel is open");
});

test("a join after the transport's own disconnect() waits for that close, even when asked twice", async () => {
  const client = closingClient();
  const transport = createSupabaseTransport(client);
  const states: string[] = [];
  transport.disconnect?.();
  // realtime-js answers a second disconnect() at once while the first close is still running.
  transport.disconnect?.();
  transport.join("seller:2", { status: (s) => states.push(s), signal: () => {}, presence: () => {} });
  await settle();
  assert.equal(client.socket.subscribedWhileClosing, 0);
  assert.deepEqual(states, []);
  client.finishClose();
  await settle();
  assert.deepEqual(states, ["SUBSCRIBED"]);
});

test("a channel error reaches every room on the topic, and the next join opens a fresh channel", async () => {
  const client = dedupingClient();
  const transport = createSupabaseTransport(client);
  const states: string[] = [];
  const a = transport.join("seller:1", { status: (s) => states.push("a:" + s), signal: () => {}, presence: () => {} });
  const b = transport.join("seller:1", { status: (s) => states.push("b:" + s), signal: () => {}, presence: () => {} });
  await settle();
  const old = client.channels[0];
  old.subscribed("CHANNEL_ERROR", new Error("boom"));
  assert.deepEqual(states.sort(), ["a:CHANNEL_ERROR", "b:CHANNEL_ERROR"]);
  transport.leave(a);
  // A room that rejoins before the other has left still gets a fresh channel.
  transport.join("seller:1", { status: (s) => states.push("c:" + s), signal: () => {}, presence: () => {} });
  transport.leave(b);
  await settle();
  assert.equal(client.channels.length, 1);
  assert.notEqual(client.channels[0], old);
});

test("liveBus: a slow safety period while the channel covers a screen, its own period otherwise, re-armed on coverage change", () => {
  const bus = createLiveBus<"off" | "live" | "fallback" | "legacy">({ initial: "off", covered: (s) => s === "live" || s === "fallback" });
  assert.equal(bus.period(15000), 15000);
  const seen: string[] = [];
  const off = bus.on((kind, id) => seen.push(`${kind}:${id}`));
  bus.setState("live");
  assert.equal(bus.covered(), true);
  assert.equal(bus.period(30000), 15 * 60_000);
  bus.setState("fallback");
  bus.emit("express", "o1");
  bus.setState("legacy");
  assert.equal(bus.period(30000), 30000);
  off();
  bus.emit("express", "o2");
  assert.deepEqual(seen, ["state:null", "express:o1", "state:null"]);
  assert.equal(bus.state(), "legacy");
  assert.equal(createLiveBus({ initial: "live", covered: () => true, slowMs: 120_000 }).period(5000), 120_000);
});

const hook = readFileSync(new URL("../../../packages/naturecare-ui/src/live/useLiveChannel.ts", import.meta.url), "utf8");
const kitLive = ["core.ts", "liveBus.ts", "supabaseTransport.ts", "useLiveChannel.ts"]
  .map((f) => readFileSync(new URL(`../../../packages/naturecare-ui/src/live/${f}`, import.meta.url), "utf8")).join("\n");

test("the kit never depends on supabase-js or NetInfo: the client and the network are injected", () => {
  assert.doesNotMatch(kitLive, /from ["']@supabase\//);
  assert.doesNotMatch(kitLive, /from ["'][^"']*netinfo/i);
});

test("the hook runs one room per topic, follows the app state, and keeps the latest callbacks without writing refs in render", () => {
  assert.match(hook, /export function useLiveChannel\(\s*topic: string \| null,/);
  assert.match(hook, /liveCore\.createRoom\(/);
  assert.match(hook, /AppState\.addEventListener\("change"/);
  assert.match(hook, /room\.foreground\(/);
  assert.match(hook, /room\.start\(topic\)/);
  assert.match(hook, /room\.dispose\(\)/);
  assert.match(hook, /useLayoutEffect\(\(\) => \{\s*latest\.current = options;/);
  assert.doesNotMatch(hook, /setInterval/);
  for (const name of ["state", "peers", "typing", "seen", "expect", "refresh", "hold"]) assert.match(hook, new RegExp(`\\b${name}[,: ]`), name);
  // C1-R9: an own write in flight holds the signal reads; with no room the release is a no-op.
  assert.match(hook, /const hold = useCallback\(\(\) => roomRef\.current\?\.hold\(\) \?\? noop, \[\]\)/);
});
