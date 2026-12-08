// «نمط الأيقونات» (owner, 3 December 2026): the classic icons stay the default; the animated family is optional, saved per
// account, previewed without saving, and its icons move from real events through pure reducers tested here.
import assert from "node:assert/strict";
import test from "node:test";
import { defaultAppearance, iconStyles, readAppearance, type AppearanceOptions } from "../src/design/appearance.ts";
import { appearanceKey, createAppearanceStore, type AppearanceStorage } from "../src/design/appearanceStore.ts";
import { appearanceFields } from "../src/live/storefront/draftFields.ts";
import { draftChanges } from "../../../packages/naturecare-ui/src/draft.ts";
import { createEntranceMemory, createVisitTracker } from "../src/design/icons/memory.ts";
import { badgeText, badgeWidth } from "../src/design/icons/badge.ts";
import { BAG_HINT_MS, bagReducer, initialBag, type BagEvent, type BagState } from "../src/design/icons/bag.ts";
import { BELL_BATCH_MS, bellBeat, bellMode, bellReducer, initialBell, initialBellBeat, type BellState } from "../src/design/icons/bell.ts";
import { gearReducer, initialGear } from "../src/design/icons/gear.ts";
import { createSaveTracker } from "../src/design/icons/signals.ts";
import { iconStagger, iconTiming, staggerDelay } from "../src/design/icons/tokens.ts";
import { bags, dash, gear, gearPath } from "../src/design/icons/glyphs.ts";

// A storage like the phone's vault, per key, that can be told to fail or to answer late.
function memoryStorage() {
  const data = new Map<string, unknown>();
  const control = { fail: false, gate: null as Promise<void> | null };
  const storage: AppearanceStorage = {
    async get<T>(key: string) { if (control.gate) await control.gate; return (data.has(key) ? data.get(key) : null) as T | null; },
    async set(key: string, value: unknown) {
      if (control.fail) throw new Error("storage unavailable");
      data.set(key, JSON.parse(JSON.stringify(value)));
    },
  };
  return { data, storage, control };
}
const animated: AppearanceOptions = { ...defaultAppearance, icons: "animated" };

test("classic is the default, including every appearance saved before the option existed", () => {
  assert.equal(defaultAppearance.icons, "classic");
  assert.equal(readAppearance(undefined).icons, "classic");
  assert.equal(readAppearance(null).icons, "classic");
  assert.equal(readAppearance({ theme: "night", textSize: "large", corners: "crisp" }).icons, "classic", "saved by 1.4.x, no icons key");
  assert.equal(readAppearance(JSON.stringify({ theme: "moss" })).icons, "classic");
  assert.equal(readAppearance("night").icons, "classic", "versions through 1.2.4 saved the theme name only");
  assert.equal(readAppearance({ icons: "sparkly" }).icons, "classic", "an unknown value falls back to classic");
  assert.equal(readAppearance({ icons: "animated" }).icons, "animated");
  assert.deepEqual(readAppearance(JSON.stringify(animated)), animated);
  assert.deepEqual(Object.values(iconStyles), ["كلاسيكي", "متحرّك وتفاعلي"]);
});

test("the choice is saved per account: another account on the same phone keeps its own", async () => {
  const { storage, data } = memoryStorage();
  const layla = createAppearanceStore(storage, "layla");
  await layla.save(animated);
  assert.deepEqual(data.get(appearanceKey("layla")), animated);
  const salma = createAppearanceStore(storage, "salma");
  await salma.load();
  assert.equal(salma.snapshot().saved.icons, "classic", "a second account starts classic");
  assert.equal(salma.snapshot().shown.icons, "classic");
  const again = createAppearanceStore(storage, "layla");
  await again.load();
  assert.equal(again.snapshot().saved.icons, "animated", "restored at the next launch");
  assert.notEqual(appearanceKey("layla"), appearanceKey("salma"));
});

test("preview, cancel, apply and a failed save keep the saved value right", async () => {
  const { storage, control } = memoryStorage();
  const store = createAppearanceStore(storage, "u1");
  let notified = 0;
  store.subscribe(() => { notified += 1; });
  store.preview(animated);
  assert.equal(store.snapshot().shown.icons, "animated", "the preview shows everywhere at once");
  assert.equal(store.snapshot().saved.icons, "classic", "and saves nothing");
  store.preview(undefined);
  assert.equal(store.snapshot().shown.icons, "classic", "cancel returns to what is saved");
  store.preview(animated);
  control.fail = true;
  await assert.rejects(store.save(animated));
  assert.equal(store.snapshot().saved.icons, "classic", "a failed save keeps the previous value");
  assert.equal(store.snapshot().shown.icons, "animated", "and the sheet keeps her draft to retry");
  control.fail = false;
  await store.save(animated);
  assert.equal(store.snapshot().saved.icons, "animated");
  assert.equal(store.snapshot().shown.icons, "animated");
  assert.ok(notified >= 4);
  const same = store.snapshot();
  assert.equal(store.snapshot(), same, "the snapshot is stable between changes (useSyncExternalStore)");
});

test("a late read never overwrites a save made after it started", async () => {
  const { storage, control } = memoryStorage();
  await storage.set(appearanceKey("u1"), defaultAppearance);
  let release = () => {};
  control.gate = new Promise((done) => { release = done; });
  const store = createAppearanceStore(storage, "u1");
  const loading = store.load();
  control.gate = null;
  await store.save(animated);
  release();
  await loading;
  assert.equal(store.snapshot().saved.icons, "animated");
});

test("the review lists the icon style before → after, with the other appearance changes", () => {
  const changes = draftChanges(defaultAppearance, { ...defaultAppearance, icons: "animated", theme: "night" }, appearanceFields);
  assert.deepEqual(changes.map((change) => [change.label, change.before, change.after]), [
    ["الألوان", "ناتشر كير", "ليلي"],
    ["نمط الأيقونات", "كلاسيكي", "متحرّك وتفاعلي"],
  ]);
});

test("an icon enters once per real visit, not on re-render, refresh, sheet close or a style switch", () => {
  let now = 1000;
  const memory = createEntranceMemory(() => now);
  memory.setAccount("u1");
  assert.equal(memory.claim("home:1", "gear"), true, "first visit enters");
  assert.equal(memory.claim("home:1", "gear"), false, "the same visit never again");
  assert.equal(memory.claim("home:1", "bell"), true, "each icon of the visit once");
  assert.equal(memory.claim("home:2", "gear"), true, "coming back is a new visit");
  memory.quiet(iconTiming.quietAfterSwitch);
  assert.equal(memory.claim("home:3", "gear"), false, "nothing replays right after the style switch");
  assert.equal(memory.seen("home:3", "gear"), true, "and it does not play late either");
  now += iconTiming.quietAfterSwitch + 1;
  assert.equal(memory.claim("home:4", "gear"), true);
  // Lists: a row claims its entrance when it first becomes visible in the visit.
  assert.equal(memory.claim("orders:1", "row-7"), true);
  assert.equal(memory.claim("orders:1", "row-7"), false, "scrolling away and back does not replay it");
  memory.setAccount("u1");
  assert.equal(memory.claim("home:4", "gear"), false, "the same account keeps its memory");
  memory.setAccount("u2");
  assert.equal(memory.claim("home:4", "gear"), true, "switching account forgets it");
});

test("a real visit: a launch, a return from the background, or coming back after half a minute (not tab hopping)", () => {
  let now = 0;
  const visits = createVisitTracker(() => now, iconTiming.revisitAfter);
  let changes = 0;
  visits.subscribe(() => { changes += 1; });
  assert.equal(visits.count("home"), 0);
  visits.arrive("home");
  assert.equal(visits.count("home"), 1, "the launch is the first visit");
  visits.arrive("home");
  assert.equal(visits.count("home"), 1, "a re-render or refresh is the same visit");
  visits.leave("home");
  now += 5_000;
  visits.arrive("home");
  assert.equal(visits.count("home"), 1, "hopping to another tab and back is the same visit");
  visits.leave("home");
  now += iconTiming.revisitAfter;
  visits.arrive("home");
  assert.equal(visits.count("home"), 2, "coming back after a while is a new visit");
  visits.background();
  now += 1;
  visits.arrive("home");
  assert.equal(visits.count("home"), 3, "coming back from the background is a new visit");
  visits.arrive("cart");
  assert.equal(visits.count("cart"), 1, "places count apart");
  assert.equal(changes, 4);
  visits.clear();
  assert.equal(visits.count("home"), 0, "a new account starts again");
});

test("badge text is the real count up to 99+, in a box that never clips it", () => {
  assert.deepEqual([0, -3, Number.NaN, 0.4].map(badgeText), ["", "", "", ""]);
  assert.deepEqual([1, 9, 10, 99, 99.9, 100, 4500].map(badgeText), ["1", "9", "10", "99", "99", "99+", "99+"]);
  assert.ok(badgeWidth("99+") > badgeWidth("99") && badgeWidth("99") > badgeWidth("9"));
  assert.equal(badgeWidth("9"), 20);
});

const run = (start: BagState, events: BagEvent[]) => events.reduce(bagReducer, start);
test("bag: adds, quantities, removals, the last removal, undo, refusal and opening", () => {
  let bag = initialBag(0, 0);
  bag = bagReducer(bag, { type: "enter", at: 0 });
  assert.equal(bag.motion, "enterEmpty");
  bag = bagReducer(bag, { type: "observe", count: 1, lines: 1, at: 10 });
  assert.deepEqual([bag.motion, bag.count, bag.flight], ["add", 1, false]);
  bag = run(bag, [{ type: "flight", at: 20 }, { type: "observe", count: 3, lines: 2, at: 30 }]);
  assert.deepEqual([bag.motion, bag.count, bag.flight], ["add", 3, true], "a flying thumbnail is received on landing");
  assert.equal(bag.before, 1, "the badge can keep the previous count until it lands");
  bag = bagReducer(bag, { type: "observe", count: 4, lines: 2, at: 40 });
  assert.equal(bag.motion, "increase");
  bag = bagReducer(bag, { type: "observe", count: 3, lines: 2, at: 50 });
  assert.equal(bag.motion, "decrease");
  bag = bagReducer(bag, { type: "observe", count: 2, lines: 1, at: 60 });
  assert.equal(bag.motion, "remove");
  bag = run(bag, [{ type: "undo", at: 70 }, { type: "observe", count: 3, lines: 2, at: 80 }]);
  assert.equal(bag.motion, "undo", "undo receives with the real count");
  bag = bagReducer(bag, { type: "observe", count: 0, lines: 0, at: 90 });
  assert.equal(bag.motion, "emptied");
  bag = bagReducer(bag, { type: "enter", at: 100 });
  assert.equal(bag.motion, "enterEmpty");
  const before = bag.count;
  bag = bagReducer(bag, { type: "reject", at: 110 });
  assert.deepEqual([bag.motion, bag.count], ["reject", before], "a refusal changes nothing in the count");
  bag = bagReducer(bag, { type: "open", at: 120 });
  assert.equal(bag.motion, "open");
  const full = bagReducer(initialBag(5, 2), { type: "enter", at: 0 });
  assert.equal(full.motion, "enterFull");
});

test("bag: a re-render or refresh moves nothing; hints expire; rapid taps never desync the count", () => {
  const bag = bagReducer(initialBag(2, 1), { type: "observe", count: 2, lines: 1, at: 5 });
  assert.equal(bag, bagReducer(bag, { type: "observe", count: 2, lines: 1, at: 6 }), "the same cart read again is the same state");
  const stale = run(initialBag(1, 1), [{ type: "undo", at: 0 }, { type: "observe", count: 2, lines: 2, at: BAG_HINT_MS + 1 }]);
  assert.equal(stale.motion, "add", "an undo hint is only good for the next change");
  let rapid = initialBag(0, 0);
  const seqs: number[] = [];
  for (let n = 1; n <= 12; n++) {
    rapid = bagReducer(rapid, { type: "observe", count: n, lines: 1, at: n });
    seqs.push(rapid.seq);
  }
  assert.equal(rapid.count, 12, "the badge reads the last count");
  assert.deepEqual(seqs, seqs.map((_, i) => i + 1), "each tap restarts the motion (new seq), nothing is queued");
  const zero = bagReducer(initialBag(0, 0), { type: "observe", count: 0, lines: 0, at: 1 });
  assert.equal(zero.seq, 0);
});

const notices = (ids: string[], read: string[] = []) => ids.map((id) => ({ id, read_at: read.includes(id) ? "2026-12-03T10:00:00Z" : null }));
test("bell: greeting vs ring, one arrival, a burst counted once, reads and read-all", () => {
  let bell: BellState = initialBell(0);
  bell = bellReducer(bell, { type: "notices", notices: notices(["a", "b"]), unread: 2, at: 0 });
  assert.equal(bell.seq, 0, "the first list is hydration, not an arrival");
  assert.equal(bell.unread, 2);
  assert.equal(bellReducer(bell, { type: "enter", at: 1 }).motion, "ring", "entering with unread rings once");
  assert.equal(bellReducer(initialBell(0), { type: "enter", at: 1 }).motion, "greet", "entering with nothing unread bows");
  bell = bellReducer(bell, { type: "notices", notices: notices(["a", "b"]), unread: 2, at: 500 });
  assert.equal(bell.seq, 0, "the same list read again rings nothing");
  bell = bellReducer(bell, { type: "notices", notices: notices(["c", "a", "b"]), unread: 3, at: 10_000 });
  assert.deepEqual([bell.motion, bell.unread, bell.burst], ["arrive", 3, 1]);
  const ringSeq = bell.seq;
  bell = bellReducer(bell, { type: "notices", notices: notices(["d", "c", "a", "b"]), unread: 4, at: 10_200 });
  bell = bellReducer(bell, { type: "notices", notices: notices(["f", "e", "d", "c", "a", "b"]), unread: 6, at: 10_350 });
  assert.equal(bell.motion, "batch", "a burst shares the first ring");
  assert.deepEqual([bell.unread, bell.burst], [6, 4], "with the count of every arrival");
  assert.equal(bell.seq, ringSeq + 2);
  bell = bellReducer(bell, { type: "notices", notices: notices(["g", "f", "e", "d", "c", "a", "b"]), unread: 7, at: 10_000 + BELL_BATCH_MS + 1 });
  assert.equal(bell.motion, "arrive", "after the window a new notice rings again");
  bell = bellReducer(bell, { type: "notices", notices: notices(["g", "f", "e", "d", "c", "a", "b"], ["g"]), unread: 6, at: 20_000 });
  assert.equal(bell.motion, "readOne");
  bell = bellReducer(bell, { type: "notices", notices: notices(["g", "f", "e", "d", "c", "a", "b"], ["g", "f", "e", "d", "c", "a", "b"]), unread: 0, at: 21_000 });
  assert.deepEqual([bell.motion, bell.unread], ["readAll", 0]);
  assert.equal(bellReducer(bell, { type: "press", at: 22_000 }).motion, "press");
});

test("bell: app alerts off (slash) and the phone's refusal (warning) are different states", () => {
  assert.equal(bellMode(null), "on");
  assert.equal(bellMode({ configured: false, bound: false, permission: "unavailable" }), "on", "no choice on this build: plain bell");
  assert.equal(bellMode({ configured: true, bound: true, permission: "granted" }), "on");
  assert.equal(bellMode({ configured: true, bound: false, permission: "granted" }), "muted");
  assert.equal(bellMode({ configured: true, bound: true, permission: "denied" }), "denied", "the phone's refusal wins");
  assert.equal(bellMode({ configured: true, bound: false, permission: "denied" }), "denied");
  // The web app: a browser that cannot receive alerts yet is muted (she gets none there); a ready browser follows her choice.
  assert.equal(bellMode({ configured: false, bound: false, permission: "undetermined", web: "install" }), "muted", "an iPhone tab: no alerts until the home-screen app");
  assert.equal(bellMode({ configured: false, bound: false, permission: "unavailable", web: "inapp" }), "muted");
  assert.equal(bellMode({ configured: true, bound: false, permission: "undetermined", web: "ready" }), "muted");
  assert.equal(bellMode({ configured: true, bound: true, permission: "granted", web: "ready" }), "on");
  assert.equal(bellMode({ configured: true, bound: false, permission: "denied", web: "ready" }), "denied", "the browser's refusal");
  let bell = initialBell(0, "on");
  assert.equal(bellReducer(bell, { type: "mode", mode: "on", at: 0 }), bell, "the same mode moves nothing");
  bell = bellReducer(bell, { type: "mode", mode: "muted", at: 0 });
  assert.deepEqual([bell.motion, bell.mode], ["mode", "muted"]);
  bell = bellReducer(bell, { type: "mode", mode: "denied", at: 0 });
  assert.equal(bell.mode, "denied");
});

test("bell: with app alerts muted nothing rings; an arrival only pulses the badge (lead decision)", () => {
  let bell: BellState = initialBell(0, "muted");
  bell = bellReducer(bell, { type: "notices", notices: notices(["a"]), unread: 1, at: 0 });
  assert.equal(bellReducer(bell, { type: "enter", at: 1 }).motion, "greet", "entering muted with unread bows, it does not ring");
  bell = bellReducer(bell, { type: "notices", notices: notices(["b", "a"]), unread: 2, at: 10_000 });
  assert.deepEqual([bell.motion, bell.unread], ["quiet", 2], "a muted arrival is quiet, the count is right");
  bell = bellReducer(bell, { type: "mode", mode: "on", at: 11_000 });
  bell = bellReducer(bell, { type: "notices", notices: notices(["c", "b", "a"]), unread: 3, at: 12_000 });
  assert.equal(bell.motion, "arrive", "back on, an arrival rings again");
});

test("gear: saving and success follow the real save only; a late answer is ignored", () => {
  let gearState = gearReducer(initialGear(), { type: "enter" });
  assert.equal(gearState.motion, "enter");
  assert.equal(gearReducer(gearState, { type: "saveEnd", id: 1, ok: true }), gearState, "no success without a save");
  gearState = gearReducer(gearState, { type: "saveStart", id: 1 });
  assert.equal(gearState.motion, "saving");
  assert.equal(gearReducer(gearState, { type: "enter" }), gearState, "a save in flight keeps its loading path");
  assert.equal(gearReducer(gearState, { type: "press" }), gearState);
  gearState = gearReducer(gearState, { type: "saveStart", id: 2 });
  assert.equal(gearReducer(gearState, { type: "saveEnd", id: 1, ok: true }), gearState, "an older save answering late changes nothing");
  assert.equal(gearReducer(gearState, { type: "saveEnd", id: 2, ok: false }).motion, "failed");
  const saved = gearReducer(gearState, { type: "saveEnd", id: 2, ok: true });
  assert.deepEqual([saved.motion, saved.saving], ["saved", null]);
  assert.equal(gearReducer(saved, { type: "adjust" }).motion, "adjust");
});

test("the save tracker publishes start and end of the same save, never an older one", () => {
  let now = 0;
  const tracker = createSaveTracker(() => now);
  const first = tracker.start();
  now = 50;
  const second = tracker.start();
  tracker.end(first, true);
  assert.deepEqual(tracker.state.get(), { phase: "saving", id: second, at: 50 });
  now = 90;
  tracker.end(second, false);
  assert.deepEqual(tracker.state.get(), { phase: "failed", id: second, at: 90 });
  let adjusted = 0;
  const stop = tracker.adjusted.on(() => { adjusted += 1; });
  tracker.adjusted.emit(1);
  stop();
  tracker.adjusted.emit(2);
  assert.equal(adjusted, 1);
});

test("motion tokens stay inside the owner's ranges", () => {
  const within = (value: number, min: number, max: number) => value >= min && value <= max;
  assert.ok(within(iconTiming.press, 100, 180) && within(iconTiming.release, 100, 180), "press 100–180 ms");
  for (const ms of [iconTiming.stateShort, iconTiming.state, iconTiming.stateLong]) assert.ok(within(ms, 200, 450), `state ${ms} ms`);
  assert.ok(within(iconTiming.entrance, 350, 650), "entrance 350–650 ms");
  const gaps = iconStagger.slice(1).map((delay, i) => delay - iconStagger[i]);
  assert.ok(gaps.every((gap) => within(gap, 60, 90)), "stagger gaps 60–90 ms: " + gaps.join(","));
  assert.equal(staggerDelay(0), 0);
  assert.equal(staggerDelay(1), 80);
  assert.equal(staggerDelay(10), iconStagger[iconStagger.length - 1]);
});

test("the family's drawing: an eight-tooth gear (one tooth = 45°), measured lengths, no round-cap dot", () => {
  assert.equal((gearPath().match(/A/g) ?? []).length, 16, "8 teeth: an outer and a root arc each");
  assert.equal(gear.frame, gearPath());
  assert.equal(Object.keys(bags).sort().join(","), "bag,basket,box", "one drawing per cart shape");
  for (const shape of Object.values(bags)) assert.ok(shape.outline > 40 && shape.checkLength > 7);
  const d = dash(8.92);
  assert.equal(d.array, "8.92 11.92");
  assert.ok(d.hidden > 8.92, "the hidden offset puts the dash and its round cap before the start");
});

test("bell badge: one pulse per burst, never a second beat when the burst settles (round-2 review)", () => {
  let memory = initialBellBeat;
  let answer = bellBeat(memory, { motion: "arrive", burstAt: 10_000 }, 10_000);
  assert.equal(answer.beat, "pulse", "the arrival pulses");
  memory = answer.memory;
  for (const at of [10_200, 10_350, 12_000]) {
    answer = bellBeat(memory, { motion: "batch", burstAt: 10_000 }, at);
    assert.equal(answer.beat, undefined, "the rest of the burst only updates the count");
    memory = answer.memory;
  }
  answer = bellBeat(memory, { motion: "arrive", burstAt: 15_001 }, 15_001);
  assert.equal(answer.beat, "pulse", "the next burst pulses again");
  assert.equal(bellBeat(initialBellBeat, { motion: "batch", burstAt: 10_000 }, 11_000).beat, "pulse", "a badge that missed the arrival still pulses once");
  memory = bellBeat(initialBellBeat, { motion: "quiet", burstAt: 0 }, 0).memory;
  assert.equal(bellBeat(memory, { motion: "quiet", burstAt: 0 }, 400).beat, undefined, "muted arrivals pulse once per window");
  assert.equal(bellBeat(memory, { motion: "quiet", burstAt: 0 }, BELL_BATCH_MS).beat, "pulse");
  assert.equal(bellBeat(memory, { motion: "readOne", burstAt: 0 }, 1).beat, "tick");
  assert.equal(bellBeat(memory, { motion: "ring", burstAt: 0 }, 1).beat, undefined, "the entrance ring is the badge's appearance, not a pulse");
});
