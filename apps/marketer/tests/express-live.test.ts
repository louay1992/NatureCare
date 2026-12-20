// The seller's Express receipt and the Express areas without screen timers (spec C1.1, C1.3, C1.4): express_my_order is
// read on the seller's own signal, once at the server's next_change_at (plus 0–5 s), and at the captain-derived safety
// period while the order is offered, accepted or moving; express_areas has no Realtime topic and is read on entering the
// stage, on resume, at its next_change_at (plus 0–20 s), and every 5 minutes while the stage is visible.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { AREAS_CYCLE, ORDER_LIVE, nextChangeDelay, orderRead, orderReadDelay, orderSignal, splitAreas } from "../src/live/storefront/expressLive.ts";
import { networkFromWatch, sellerTopic } from "../src/live/liveNetwork.ts";

const NOW = Date.parse("2026-12-20T10:00:00Z");

test("the next change is read once, after its boundary and a spread", () => {
  assert.equal(nextChangeDelay(null, NOW, 5_000, () => 0), null);
  assert.equal(nextChangeDelay("not a date", NOW, 5_000, () => 0), null);
  assert.equal(nextChangeDelay("2026-12-20T10:01:00Z", NOW, 5_000, () => 0), 60_000);
  assert.equal(nextChangeDelay("2026-12-20T10:01:00Z", NOW, 5_000, () => 0.5), 62_500);
  assert.equal(nextChangeDelay("2026-12-20T09:59:00Z", NOW, 20_000, () => 1), 20_000, "a boundary already past: only the spread");
  assert.equal(nextChangeDelay("2027-12-20T10:00:00Z", NOW, 5_000, () => 0), 24 * 3_600_000, "capped at a day");
});

test("the order is read at the safety period only while it is offered, accepted or moving, and only while not live", () => {
  const offered = { safety_s: 15, next_change_at: "2026-12-20T10:10:00Z" };
  // Review C1-R4: safety_s is the Realtime-down guarantee. While live the room gets a signal on every contract, event and
  // order change, so only the next change (and the room's own 15 min safety read) remains.
  assert.equal(orderReadDelay(offered, "live", NOW, () => 0), 600_000, "live: the next change only, never safety_s");
  assert.equal(orderReadDelay({ safety_s: 900, next_change_at: "2026-12-20T10:10:00Z" }, "live", NOW, () => 0), 600_000,
    "otherwise only the next change (the room's own 15 min safety read covers the rest)");
  assert.equal(orderReadDelay({ safety_s: 15 }, "live", NOW, () => 0), null);
  assert.equal(orderReadDelay({ safety_s: 900 }, "live", NOW, () => 0), null);
  assert.equal(orderReadDelay(offered, "fallback", NOW, () => 0), 15_000, "not live: min(safety_s, 30 s)");
  assert.equal(orderReadDelay(offered, "joining", NOW, () => 0), 15_000, "a join that hangs is not live either");
  assert.equal(orderReadDelay({ safety_s: 900 }, "fallback", NOW, () => 0), null, "the room reads every 30 s itself");
  assert.equal(orderReadDelay({ safety_s: 10, next_change_at: "2026-12-20T10:00:04Z" }, "live", NOW, () => 0), 4_000);
  for (const state of ["paused", "off", "legacy"] as const) assert.equal(orderReadDelay(offered, state, NOW, () => 0), null, state);
  assert.deepEqual(ORDER_LIVE, { fallbackMs: 30_000, safetyMs: 15 * 60_000, legacyMs: 15_000, spreadMs: 5_000 });
});

test("after a failed read the safety period is armed again, never a past boundary (review C1-R7)", () => {
  const offered = { safety_s: 10, next_change_at: "2026-12-20T09:59:00Z" };
  // The next change already passed: a retry at 0–5 s would loop while the network fails. Only safety_s re-arms.
  assert.equal(orderReadDelay(offered, "fallback", NOW, () => 0, true), 10_000);
  assert.equal(orderReadDelay({ safety_s: 900, next_change_at: "2026-12-20T10:00:02Z" }, "fallback", NOW, () => 0, true), null,
    "outside the window the room's own retry (within 30 s) is enough");
  assert.equal(orderReadDelay(offered, "live", NOW, () => 0, true), null, "live: the room's own retry");
  assert.equal(orderReadDelay(offered, "paused", NOW, () => 0, true), null);
});

test("a read tells the room whether the seller family is live, and an older server polls as before", () => {
  assert.deepEqual(orderRead({ safety_s: 15, live: { team: true, chat: false, group: false, seller: true } }), { live: true });
  assert.deepEqual(orderRead({ safety_s: 15, live: { team: true, chat: false, group: false, seller: false } }), { live: false });
  assert.deepEqual(orderRead({ number: 1 }), { legacy: true });
  // Review C1-R8: null is an order without an Express contract (old and new servers alike), never an older server.
  assert.deepEqual(orderRead(null), { none: true });
});

test("only the order on screen (or a lane signal) wakes a read", () => {
  assert.equal(orderSignal("o1", { kind: "express", id: "o1", revision: 1 }), true);
  assert.equal(orderSignal("o1", { kind: "express", id: null, revision: 1 }), true);
  assert.equal(orderSignal("o1", { kind: "express", id: "o2", revision: 1 }), false);
  assert.equal(orderSignal("o1", { kind: "other", id: "o1", revision: 1 }), false);
});

test("the areas map drops its next_change_at key before anyone iterates it", () => {
  const value = { a1: { available: true }, next_change_at: "2026-12-20T12:00:00Z" } as Record<string, unknown>;
  const split = splitAreas(value);
  assert.deepEqual(Object.keys(split.areas), ["a1"]);
  assert.equal(split.nextChangeAt, "2026-12-20T12:00:00Z");
  assert.deepEqual(splitAreas({ a1: { available: true } }), { areas: { a1: { available: true } }, nextChangeAt: null });
  assert.deepEqual(splitAreas(null), { areas: {}, nextChangeAt: null });
  assert.deepEqual(AREAS_CYCLE, { base: 5 * 60_000, max: 10 * 60_000, jitter: 0.1, onlineDelay: 5_000, spreadMs: 20_000 });
});

test("the seller topic is her own account id, and the network source is #493's connection watch", () => {
  assert.equal(sellerTopic("0F8FAD5B-D9CB-469F-A165-70867728950E"), "seller:0f8fad5b-d9cb-469f-a165-70867728950e");
  assert.equal(sellerTopic(""), null);
  assert.equal(sellerTopic(undefined), null);
  let handlers: { lost(): void; regained(): void; doubt?(): void } | null = null;
  let stopped = 0;
  const network = networkFromWatch((h) => { handlers = h; return () => { stopped++; }; });
  const heard: boolean[] = [];
  const stop = network.subscribe((on) => heard.push(on));
  handlers!.lost();
  handlers!.regained();
  handlers!.doubt?.();
  assert.deepEqual(heard, [false, true, true], "a network not validated yet is tried once, as the sync does");
  stop();
  assert.equal(stopped, 1);
});

const read = (path: string) => readFileSync(new URL("../src/" + path, import.meta.url), "utf8");

test("Express: no 15 s or 45 s timer; the receipt joins the seller's topic and the areas follow the shared scheduler", () => {
  const express = read("live/storefront/Express.tsx");
  assert.doesNotMatch(express, /setInterval/);
  assert.doesNotMatch(express, /15000|45000/);
  assert.match(express, /useLiveChannel\(/);
  assert.match(express, /ordered: false/);
  assert.match(express, /orderSignal\(/);
  assert.match(express, /orderReadDelay\(/);
  assert.match(express, /createSyncScheduler\(/);
  assert.match(express, /splitAreas\(/);
  assert.match(express, /useSellerTopic\(/);
  // Failures keep the last value.
  assert.match(express, /Keep the last/);
  // C1-R7: a failed read re-arms the safety timer; C1-R8: an order without a contract closes the room (no channel, no poll).
  assert.match(express, /orderReadDelay\(shown, state, Date\.now\(\), Math\.random, failed > 0\)/);
  assert.match(express, /setFailed\(n => n \+ 1\)/);
  assert.match(express, /useLiveChannel\(active && id && !none \? topic : null/);
});
