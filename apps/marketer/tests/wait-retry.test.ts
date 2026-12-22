// A wide event's wait retries (catalogueSync/sync.ts `wait`, App's wait timer): the chain of catalogue retries must never
// stall and never double a load. Review of the app (acceptance round 5): the timer that fired while an event load was
// still running joined that load; when the load's catalogue answer had already landed, nothing armed the next retry, so a
// hide or a price change of the wide event waited for the 15-minute safety check (sims/join-stall: 1 retry in 60 s
// instead of 25). Driven here with the real createWorkspaceRequests and a fake clock.
import assert from "node:assert/strict";
import test from "node:test";
import { createWaitRetries, createWorkspaceRequests } from "../src/live/workspaceLoad.ts";

function clock() {
  let now = 0;
  let seq = 0;
  const queue = new Map<number, { at: number; run: () => void }>();
  return {
    timers: {
      set(run: () => void, ms: number) { const id = ++seq; queue.set(id, { at: now + ms, run }); return id; },
      clear(id: unknown) { queue.delete(id as number); },
    },
    pending: () => [...queue.values()].map((t) => t.at - now).sort((a, b) => a - b),
    /** Runs every timer due within `ms`, in time order, letting promises settle after each. */
    async advance(ms: number) {
      const end = now + ms;
      for (;;) {
        await settle();
        const next = [...queue.entries()].sort((a, b) => a[1].at - b[1].at)[0];
        if (!next || next[1].at > end) break;
        queue.delete(next[0]);
        now = next[1].at;
        next[1].run();
        await settle();
      }
      now = end;
      await settle();
    },
  };
}
const settle = async () => { for (let i = 0; i < 20; i++) await new Promise((r) => setImmediate(r)); };
const deferred = () => { let open!: () => void; const promise = new Promise<void>((r) => { open = r; }); return { promise, open }; };

function harness(answer: () => number | null = () => 2_000) {
  const c = clock();
  const requests = createWorkspaceRequests();
  let active = true;
  let running = 0, most = 0, retries = 0;
  const waits = createWaitRetries({
    requests,
    // As App's waitRetry branch: one light catalogue sync; its outcome plans the next try (or ends the waits).
    retry: async (signal) => {
      retries++; running++; most = Math.max(most, running);
      try {
        await new Promise((r) => setImmediate(r));
        if (!signal.aborted) waits.plan(answer());
      } finally { running--; }
    },
    active: () => active,
    timers: c.timers,
  });
  return { c, requests, waits, retries: () => retries, most: () => most, setActive: (v: boolean) => { active = v; } };
}

test("a retry that joined an event load whose wait answer had landed asks again as soon as that load ends", async () => {
  const h = harness();
  const orders = deferred();
  // The event: its catalogue answer (a wait) lands at once, its orders read is slower than the wait's delay.
  const event = h.requests.run(async () => { h.waits.plan(2_000); await orders.promise; });
  await settle();
  await h.c.advance(2_000);
  assert.equal(h.retries(), 0, "the fire joined the load in flight: no second catalogue read beside it");
  orders.open();
  await event;
  await h.c.advance(0);
  assert.equal(h.retries(), 1, "the joined load brought no new answer: the retry runs once it ended, not at the safety check");
  assert.deepEqual(h.c.pending(), [2_000], "and its own wait answer armed the next one");
  await h.c.advance(60_000);
  assert.ok(h.retries() >= 25, `the chain keeps going: ${h.retries()} retries in a minute`);
  assert.equal(h.most(), 1, "never two retries at once");
});

test("a retry that joined a load whose wait answer lands after the fire does not double it: that answer plans the next", async () => {
  const h = harness();
  const answer = deferred();
  // The first event's answer plans a retry; a second event (another load) is still reading the catalogue when it fires.
  h.waits.plan(2_000);
  const event = h.requests.run(async () => { await answer.promise; h.waits.plan(3_000); });
  await settle();
  await h.c.advance(2_000);
  answer.open();
  await event;
  await h.c.advance(0);
  assert.equal(h.retries(), 0, "the load's own answer is the try");
  assert.deepEqual(h.c.pending(), [3_000], "the next try is the one that answer planned");
  await h.c.advance(3_000);
  assert.equal(h.retries(), 1);
});

test("a retry cancelled by a load that reads no catalogue is asked again after the delay, and an event's answer ends a chain", async () => {
  const c = clock();
  const requests = createWorkspaceRequests();
  let retries = 0, cancelled = 0, stop = false;
  const waits = createWaitRetries({
    requests,
    // The first retry hangs on a slow network until a load cancels it; the later ones answer.
    retry: (signal) => new Promise<void>((resolve, reject) => {
      retries++;
      if (retries === 1) {
        signal.addEventListener("abort", () => { cancelled++; reject(Object.assign(Error("cancelled"), { name: "AbortError" })); }, { once: true });
        return;
      }
      setImmediate(() => { waits.plan(stop ? null : 2_000); resolve(); });
    }),
    active: () => true,
    timers: c.timers,
  });
  waits.plan(2_000);
  await c.advance(2_000);
  assert.equal(retries, 1);
  // A light event load (no catalogue due) starts while the retry runs: it cancels the retry beside it and reads none.
  const light = requests.run(async () => {});
  await light;
  await settle();
  assert.equal(cancelled, 1);
  assert.deepEqual(c.pending(), [2_000], "the try is armed again after its delay: never no try at all, never at once");
  await c.advance(2_000);
  assert.equal(retries, 2);
  stop = true;
  await c.advance(2_000);
  assert.equal(retries, 3);
  assert.deepEqual(c.pending(), [], "an answer that is not a wait ends the chain");
  await c.advance(60_000);
  assert.equal(retries, 3);
});

test("only in the foreground: leaving stops the timer, the return arms it; a retry that ends in the background waits for it", async () => {
  const h = harness();
  h.setActive(false);
  h.waits.plan(2_000);
  assert.deepEqual(h.c.pending(), [], "not armed in the background");
  h.setActive(true);
  h.waits.resume();
  assert.deepEqual(h.c.pending(), [2_000]);
  h.setActive(false);
  h.waits.pause();
  assert.deepEqual(h.c.pending(), []);
  await h.c.advance(10_000);
  assert.equal(h.retries(), 0);
  h.setActive(true);
  h.waits.resume();
  await h.c.advance(2_000);
  assert.equal(h.retries(), 1);
  // A joined load that ends while she is away: nothing until the return, then the try at once.
  const orders = deferred();
  const event = h.requests.run(async () => { h.waits.plan(2_000); await orders.promise; });
  await settle();
  await h.c.advance(2_000);
  h.setActive(false);
  h.waits.pause();
  orders.open();
  await event;
  await h.c.advance(30_000);
  assert.equal(h.retries(), 1);
  h.setActive(true);
  h.waits.resume();
  await h.c.advance(0);
  assert.equal(h.retries(), 2);
});

test("a sign-out stops the chain, a retry in flight included", async () => {
  const h = harness();
  h.waits.plan(2_000);
  await h.c.advance(1_000);
  h.waits.stop();
  h.requests.cancel();
  await h.c.advance(60_000);
  assert.equal(h.retries(), 0);
  assert.deepEqual(h.c.pending(), []);
});
