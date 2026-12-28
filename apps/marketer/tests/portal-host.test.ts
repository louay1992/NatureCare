// The Plus portal's host decisions (owner's brief 1.2): what the phone remembers per account, which real event a capsule
// announces (once each), and the room the four main lists leave so the resting mark never covers their ends.
import test from "node:test";
import assert from "node:assert/strict";
import { DEFAULT_MEMORY, portalKey, portalPrefs, portalSettings, readMemory, withPortalPrefs, withJasmineSpot, withSeen } from "../src/live/plus/portal/memory.ts";
import { CAPSULE_WINDOW, portalCapsule } from "../src/live/plus/portal/events.ts";
import { boundsOf, pointOf, portalInset } from "../../../packages/naturecare-ui/src/portal.ts";

const NOW = Date.parse("2026-12-03T10:00:00Z");
const notice = (id: string, title: string, hoursAgo: number, read = false) => ({
  id, kind: "points" as const, title, body: "", created_at: new Date(NOW - hoursAgo * 3600_000).toISOString(), read_at: read ? new Date(NOW).toISOString() : null,
});
const reward = (over: Record<string, unknown> = {}) => ({
  id: "r1", name: "سلة عناية", description: "", kind: "gift" as const, points: 100, cash: 0, quantity: 3, available_now: true, ...over,
});

test("the memory is per account and every damaged part falls back to its default", () => {
  assert.equal(portalKey("acc-1"), "plus.portal.acc-1");
  assert.notEqual(portalKey("acc-1"), portalKey("acc-2"));
  assert.deepEqual(readMemory(null), DEFAULT_MEMORY);
  assert.deepEqual(readMemory("x"), DEFAULT_MEMORY);
  const read = readMemory({ spot: { fx: 2, fy: -1 }, personality: "wild", intro: "yes", hint: true, seen: ["a", 3, "b".repeat(200), "c"] });
  assert.deepEqual(read.spot, { fx: 1, fy: 0 });
  assert.equal(read.personality, "lively");
  assert.equal(read.intro, false);
  assert.equal(read.hint, true);
  assert.deepEqual(read.seen, ["a", "c"]);
  assert.equal(readMemory({ spot: { fx: "a" } }).spot, null);
  assert.equal(readMemory({ personality: "still" }).personality, "still");
});

test("Jasmine remembers one position per page across team visits and restart, independently of Original and other accounts", () => {
  const original = { ...DEFAULT_MEMORY, spot: { fx: 0.1, fy: 0.3 }, intro: true, hint: true, seen: ["notice:1"] };
  const storage = new Map<string, string>();
  let saved = original as ReturnType<typeof readMemory>;
  const pages = ["home", "account", "orders", "team"] as const;
  for (const [i, page] of pages.entries()) {
    const position = { fx: i / 4, fy: 0.7 };
    saved = withJasmineSpot(saved, page, position);
    assert.equal(withJasmineSpot(saved, page, { ...position }), saved);
    storage.set(portalKey("a"), JSON.stringify(saved));
    saved = readMemory(JSON.parse(storage.get(portalKey("a"))!));
  }
  assert.equal(readMemory(storage.get(portalKey("b"))).jasmineSpots, undefined);
  for (const [i, page] of pages.entries()) {
    assert.deepEqual(saved.jasmineSpots?.[page], { fx: i / 4, fy: 0.7 });
    saved = withJasmineSpot(saved, page, null);
    assert.equal(saved.jasmineSpots?.[page], undefined);
    assert.equal(withJasmineSpot(saved, page, null), saved);
    saved = readMemory(JSON.parse(JSON.stringify(saved)));
  }
  assert.deepEqual(saved, original);
});

test("a damaged Jasmine position falls back to its own dock, leaving other places intact", () => {
  const read = readMemory({ jasmineSpots: { home: { fx: 3, fy: -2 }, team: { fx: 0.2 }, orders: null, other: { fx: 1, fy: 0 } } });
  assert.deepEqual(read.jasmineSpots, { home: { fx: 1, fy: 0 } });
  assert.deepEqual(readMemory({ jasmineSpots: "x" }), DEFAULT_MEMORY);
});

test("an announced event is kept once and only the most recent keys stay", () => {
  const once = withSeen(DEFAULT_MEMORY, "notice:1");
  assert.deepEqual(once.seen, ["notice:1"]);
  assert.equal(withSeen(once, "notice:1"), once);
  let many = DEFAULT_MEMORY;
  for (let i = 0; i < 60; i++) many = withSeen(many, "k" + i);
  assert.equal(many.seen.length, 40);
  assert.equal(many.seen[0], "k20");
  assert.equal(many.seen.at(-1), "k59");
});

test("a reward she can redeem now is announced first, once, without an amount", () => {
  const programme = { available: 140, target: reward() };
  const capsule = portalCapsule({ notices: [notice("n1", "حصلتِ على قسيمة", 1)], programme, seen: [], now: NOW });
  assert.deepEqual(capsule, { key: "ready:r1", label: "مكافأة جاهزة", target: { tab: "rewards", section: "store" }, notice: null });
  assert.doesNotMatch(capsule!.label, /[0-9٠-٩]/);
  // Already announced: the next real event takes its turn.
  const next = portalCapsule({ notices: [notice("n1", "حصلتِ على قسيمة", 1)], programme, seen: ["ready:r1"], now: NOW });
  assert.equal(next?.key, "notice:n1");
});

test("a reward is not ready when points fall short, it is out of stock or it is stopped", () => {
  for (const programme of [
    { available: 99, target: reward() },
    { available: 500, target: reward({ quantity: 0 }) },
    { available: 500, target: reward({ available_now: false }) },
    { available: 500, target: null },
  ]) assert.equal(portalCapsule({ notices: [], programme, seen: [], now: NOW }), null);
});

test("an unread points notice is announced once, newest first, and opens where the notice points", () => {
  const notices = [notice("old", "استبدال النقاط", 30), notice("new", "حصلتِ على قسيمة", 2), notice("read", "تعديل على نقاطك", 1, true)];
  const capsule = portalCapsule({ notices, programme: null, seen: [], now: NOW });
  assert.deepEqual(capsule, { key: "notice:new", label: "جديد في مكافآتكِ", target: { tab: "rewards", section: "vouchers" }, notice: "new" });
  assert.equal(portalCapsule({ notices, programme: null, seen: ["notice:new"], now: NOW })?.key, "notice:old");
  assert.equal(portalCapsule({ notices, programme: null, seen: ["notice:new", "notice:old"], now: NOW }), null);
});

test("only points notices from the last two weeks count, and nothing at all without data", () => {
  const order = { ...notice("o", "طلبك في الطريق", 1), kind: "order" as const };
  const stale = notice("s", "حصلتِ على قسيمة", CAPSULE_WINDOW / 3600_000 + 1);
  assert.equal(portalCapsule({ notices: [order as never, stale], programme: null, seen: [], now: NOW }), null);
  assert.equal(portalCapsule({ notices: undefined, programme: undefined, seen: [], now: NOW }), null);
  const odd = { ...notice("x", "عنوان غير معروف", 1) };
  assert.deepEqual(portalCapsule({ notices: [odd], programme: null, seen: [], now: NOW })?.target, null);
});

test("the lists leave room for the mark resting in the bottom or the top band, and none in the middle", () => {
  const size = { width: 390, height: 600 };
  const bounds = boundsOf(size);
  const bottom = portalInset(pointOf({ fx: 0, fy: 1 }, bounds), size);
  assert.equal(bottom.top, 0);
  // From the mark's top (its word) to the area's bottom, plus a breath: the last row scrolls above it.
  // (the 16 dp margin, the 44 dp flower, the 4 dp gap, the word's 12 dp line and an 8 dp breath).
  assert.ok(bottom.bottom >= 16 + 44 + 6 + 12 + 8, `bottom ${bottom.bottom}`);
  assert.ok(bottom.bottom <= 110, `bottom ${bottom.bottom}`);
  const top = portalInset(pointOf({ fx: 1, fy: 0 }, bounds), size);
  assert.equal(top.bottom, 0);
  assert.ok(top.top >= 16 + 19 + 30 && top.top <= 110, `top ${top.top}`);
  assert.deepEqual(portalInset(pointOf({ fx: 0.5, fy: 0.5 }, bounds), size), { top: 0, bottom: 0 });
  // Only a mark snug against the top pushes the first row down: a little lower it floats over the content like anywhere in
  // the middle, never leaving an empty band above the page.
  assert.equal(portalInset({ x: 300, y: 200 }, size).top, 0, "a mark a third of the way down leaves no band");
  assert.equal(portalInset({ x: 300, y: 140 }, size).top, 0);
  // Whole numbers, so a list's padding never lands on a fraction.
  assert.ok(Number.isInteger(bottom.bottom) && Number.isInteger(top.top));
});

test("her portal preferences read from and write to the memory: movement, and the side it rests on", async () => {
  const { portalPrefs, withPortalPrefs, motionLabels, placeLabels } = await import("../src/live/plus/portal/memory.ts");
  assert.deepEqual(portalPrefs(DEFAULT_MEMORY), { motion: "lively", place: "default" });
  assert.deepEqual(Object.values(motionLabels), ["حيوية", "هادئة", "ثابتة"]);
  assert.deepEqual(Object.values(placeLabels), ["الموضع الافتراضي", "اليسار", "اليمين"]);
  const dragged = { ...DEFAULT_MEMORY, spot: { fx: 0.8, fy: 0.4 } };
  assert.equal(portalPrefs(dragged).place, "right");
  assert.equal(portalPrefs({ ...DEFAULT_MEMORY, spot: { fx: 0.2, fy: 0.4 } }).place, "left");
  // The side moves her mark across at the same height; the same side keeps exactly where she dragged it.
  assert.deepEqual(withPortalPrefs(dragged, { motion: "lively", place: "left" }).spot, { fx: 0, fy: 0.4 });
  assert.equal(withPortalPrefs(dragged, { motion: "lively", place: "right" }), dragged, "nothing changed: the same memory");
  assert.equal(withPortalPrefs(dragged, { motion: "lively", place: "default" }).spot, null);
  const calm = withPortalPrefs(dragged, { motion: "calm", place: "right" });
  assert.equal(calm.personality, "calm");
  assert.deepEqual(calm.spot, dragged.spot);
  // From the default place, a side is a kept place at the bottom.
  assert.deepEqual(withPortalPrefs(DEFAULT_MEMORY, { motion: "still", place: "right" }), { ...DEFAULT_MEMORY, personality: "still", spot: { fx: 1, fy: 1 } });
});

test("Plus settings return only the current Jasmine page to its dock and preserve the Original position", () => {
  const original = { fx: 0.13, fy: 0.63 };
  const team = { fx: 0.2, fy: 0.71 };
  let saved = withJasmineSpot({ ...DEFAULT_MEMORY, spot: original }, "team", team);
  saved = withJasmineSpot(saved, "home", { fx: 0.8, fy: 0.2 });
  const view = portalSettings(saved, change => { saved = change(saved); }, "home");
  assert.equal(portalPrefs(view.memory).place, "right");
  saved = withSeen(saved, "new");
  view.update(m => withPortalPrefs(m, { place: "default", motion: "still" }));
  assert.equal(saved.personality, "still");
  assert.deepEqual(saved.seen, ["new"]);
  assert.deepEqual(saved.jasmineSpots, { team });
  assert.equal(saved.spot, original);
  assert.equal(portalPrefs(portalSettings(saved, view.update, "home").memory).place, "default");
  assert.equal(portalPrefs(portalSettings(saved, view.update).memory).place, "left");
});
