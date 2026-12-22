// catalogue_web_metrics.mjs on sample rows and browser numbers (no browser, no server).
//   node --test tests/acceptance/catalogue_web_metrics.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { classifyCalls, FREEZE_MS, longTaskSummary, markdown, memoryGrowth, numbersIn, productsCount, summarize, syncEnded, verdicts } from "./catalogue_web_metrics.mjs";

const row = (over = {}) => ({ rpc: "catalogue_sync", complete: false, has_cursor: true, mode: null, cards: 0, patch_rows: 0, removed: 0, bytes: 100,
  full_docs: 0, ms: 5, at_ms: 1000, ...over });
const MB = 1024 * 1024;

test("a complete set or the old full read is a full download; a delta and its repair are not", () => {
  const full = classifyCalls([row({ complete: true, cards: 1500, has_cursor: false, at_ms: 1000 }), row({ complete: true, cards: 3100, at_ms: 2500, full_docs: 1 })]);
  assert.equal(full.full_download, true);
  assert.deepEqual([full.complete_calls, full.complete_cards, full.first_at_ms, full.last_at_ms, full.server_full_docs], [2, 4600, 1000, 2500, 1]);
  const delta = classifyCalls([row({ patch_rows: 3, removed: 1, bytes: 900 }), row({ cards: 1, bytes: 2000, has_cursor: false })]);
  assert.equal(delta.full_download, false);
  assert.deepEqual([delta.delta_calls, delta.patch_rows, delta.removed, delta.delta_cards, delta.bytes], [2, 3, 1, 1, 2900]);
  const legacy = classifyCalls([row({ rpc: "commerce_catalog", complete: true })]);
  assert.deepEqual([legacy.full_download, legacy.legacy_full_reads], [true, 1]);
});

test("a sync run ends with a cursor, a wait or the old full read", () => {
  assert.equal(syncEnded([row({ has_cursor: false })]), false);
  assert.equal(syncEnded([row({ has_cursor: false }), row()]), true);
  assert.equal(syncEnded([row({ has_cursor: false, mode: "wait" })]), true);
  assert.equal(syncEnded([row({ rpc: "commerce_catalog", has_cursor: false })]), true);
  assert.equal(syncEnded([]), false);
});

test("long tasks over 200 ms and the longest", () => {
  assert.deepEqual(longTaskSummary([[10, 60], [500, 250], [900, 1200]]), { tasks: 3, over_200ms: 2, over_200ms_total_ms: 1450, longest_ms: 1200 });
  assert.deepEqual(longTaskSummary([]), { tasks: 0, over_200ms: 0, over_200ms_total_ms: 0, longest_ms: 0 });
});

test("numbers, the result count and the summary", () => {
  assert.deepEqual(numbersIn(["سعر الشركة، 1,085,700 ل.س", "١٢٣٬٤٥٦ ل.س", "NCX00022"]), [1085700, 123456, 22]);
  assert.equal(productsCount(["الفلاتر والترتيب", "4612 منتج"]), 4612);
  assert.equal(productsCount(["٠ منتج"]), 0);
  assert.equal(productsCount(["4612 منتجات"]), null);
  assert.deepEqual(summarize([3, null, 1, 2, 4]), { n: 4, median: 2.5, min: 1, max: 4 });
  assert.deepEqual(summarize([]), { n: 0, median: null, min: null, max: null });
});

test("heap growth is unbounded only when it climbs at every open, by 30 % and 10 MB", () => {
  assert.equal(memoryGrowth([40 * MB, 50 * MB, 60 * MB, 70 * MB, 80 * MB]).unbounded, true);
  assert.equal(memoryGrowth([40 * MB, 80 * MB, 79 * MB, 81 * MB, 80 * MB]).unbounded, false, "one jump, then a plateau");
  assert.equal(memoryGrowth([40 * MB, 41 * MB, 42 * MB, 43 * MB, 44 * MB]).unbounded, false, "a steady rise of a few MB is noise");
  assert.equal(memoryGrowth([1, 2]).unbounded, false, "too few opens are not judged");
});

const report = ({ second = [row()], heaps = [40 * MB, 41 * MB, 40 * MB, 42 * MB, 41 * MB], live = true, wide = true, health = { crashes: 0, longest_task_ms: 900 } } = {}) => ({
  opens: { first: { usable_ms: 20000, listed: 4612, server: classifyCalls([row({ complete: true, cards: 4600 })]) },
    second: { usable_ms: 1800, server: classifyCalls(second) },
    cold: heaps.map((h) => ({ usable_ms: 1500, server: classifyCalls([row()]), heap: { used_after_gc: h } })),
    warm: heaps.map((h) => ({ usable_ms: 1200, server: classifyCalls([row()]), heap: { used_after_gc: h } })) },
  live: { away_s: 65, visible_ms: 4000, server: classifyCalls([row({ patch_rows: 2, removed: 1 })]), hidden: { ok: live, detail: "count 0" },
    price: { ok: true, detail: "1085700" }, availability: { ok: true, detail: "shown" }, wide: { ok: wide, detail: "«عرض المتجر الشامل NCW» on NCX00033" } },
  health,
});
const failing = (r) => verdicts(r).filter(([, ok]) => !ok).map(([name]) => name);

test("a healthy run passes every check", () => assert.deepEqual(failing(report()), []));

test("a second open that downloads everything, or does not sync at all, fails", () => {
  assert.deepEqual(failing(report({ second: [row({ complete: true })] })), ["second open is a delta, never a full download"]);
  assert.deepEqual(failing(report({ second: [] })), ["second open is a delta, never a full download"]);
});

test("a later open that never shows the catalogue fails", () => {
  for (const [kind, name] of [["second", "second"], ["cold", "cold 2"], ["warm", "warm 2"]]) {
    const r = report();
    (kind === "second" ? r.opens.second : r.opens[kind][1]).usable_ms = null;
    assert.deepEqual(failing(r), ["every later open makes the catalogue usable"], name);
    assert.match(verdicts(r).find(([, ok]) => !ok)[2], new RegExp(name));
  }
});

test("a climbing heap, a missed live change, a crash and a freeze fail", () => {
  assert.deepEqual(failing(report({ heaps: [40 * MB, 50 * MB, 60 * MB, 70 * MB, 80 * MB] })),
    ["JS heap does not grow without bound across cold opens", "JS heap does not grow without bound across warm opens"]);
  assert.deepEqual(failing(report({ live: false })), ["the hidden product leaves the list"]);
  assert.deepEqual(failing(report({ health: { crashes: 1, longest_task_ms: FREEZE_MS } })), ["the page never crashes", "no freeze (no single task of 10 s or more)"]);
});

test("the markdown lists every open and verdict", () => {
  const text = markdown(report());
  assert.match(text, /\| second \(new browser, saved copy\) \|/);
  assert.match(text, /\| warm 5 \|/);
  assert.match(text, /\| second open is a delta, never a full download \| ✅ \|/);
});

const killed = (rows, ok = true, wide = true) => ({ method: "browser closed", server: classifyCalls(rows), reopen_to_delta_ms: 2000, visible_ms: 9000,
  hidden: { ok, detail: "count 1" }, price: { ok: true, detail: "110000" }, availability: { ok: true, detail: "available" }, wide: { ok: wide, detail: "gone" } });

test("the live change runs during a store-wide offer that must reach an untouched card", () => {
  const wide = "the store-wide offer started with the changes shows on an untouched card";
  assert.deepEqual(failing(report({ wide: false })), [wide]);
  const r = report();
  delete r.live.wide;
  assert.deepEqual(failing(r), [wide], "a live run that did not start the store-wide offer is not a pass");
  const k = report();
  k.live.killed = killed([row({ cards: 1 })], true, false);
  assert.deepEqual(failing(k), ["after the reopen the store-wide offer that ended is gone from the card"]);
  assert.match(markdown(report()), /during a store-wide offer/);
});

test("the reopen after the browser was closed must be a delta that brings the change back", () => {
  const r = report();
  r.live.killed = killed([row({ cards: 1 })]);
  assert.deepEqual(failing(r), []);
  r.live.killed = killed([row({ complete: true, cards: 4600 })]);
  assert.deepEqual(failing(r), ["the reopen after a kill is a delta, never a full download"]);
  r.live.killed = killed([row({ cards: 1 })], false);
  assert.deepEqual(failing(r), ["after the reopen the product published again is listed"]);
});

test("idle in the foreground makes no catalogue call, and must stay visible", () => {
  const name = "no catalogue call while idle in the foreground (5 min, under the 12-minute earliest safety check)";
  const r = report();
  r.idle = { seconds: 300, foreground: true, server: classifyCalls([]) };
  assert.deepEqual(failing(r), []);
  r.idle.server = classifyCalls([row()]);
  assert.deepEqual(failing(r), [name]);
  r.idle = { seconds: 300, foreground: false, server: classifyCalls([]) };
  assert.deepEqual(failing(r), [name]);
});

test("the markdown names the throttling profile, the reopen and the idle window", () => {
  const r = report();
  r.part = "web-live-cpu6-3g";
  r.profile = { name: "cpu6-3g", cpu: 6, network: { latency_ms: 300, down_kbps: 1600, up_kbps: 750 } };
  r.live.killed = killed([row({ cards: 1 })]);
  r.idle = { seconds: 300, foreground: true, server: classifyCalls([]) };
  const text = markdown(r);
  assert.match(text, /web-live-cpu6-3g/);
  assert.match(text, /CPU 6× slower, network 300 ms latency, 1600 kbps down, 750 kbps up/);
  assert.match(text, /Reopen after a kill \(browser closed\)/);
  assert.match(text, /Idle in the foreground for 300 s: 0 catalogue calls/);
});
