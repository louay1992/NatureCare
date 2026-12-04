// «متحرّك وتفاعلي», phase 2 (owner's brief §9, §10): the products screen, the bottom tab bar and the preview tools. Their
// icons move only from real events, through the pure reducers tested here: the favourite's save and its rollback, the
// cart, the tab chosen, the preview fetch, the filters, the flying thumbnail's target and first visibility in the list.
import assert from "node:assert/strict";
import test from "node:test";
import {
  FAVORITE_HINT_MS, addReducer, createListPlace, createSight, fetchBusy, fetchReducer, filterReducer, flightTarget, heartReducer,
  initialAdd, initialFetch, initialFilters, initialHeart, initialTabs, inArea, markerArrival, productSprings, settleGap, sightCheck, productTiming, restingTurn, restoreFavorite, tabPlay,
  tabReducer, type FetchPhase, type TabMotion,
} from "../src/design/icons/products.ts";
import { addBox, clipboard, house, layers, layoutRects, productBox, sliders, trackSpans, viewRects } from "../src/design/icons/glyphs-products.ts";
import { bags } from "../src/design/icons/glyphs.ts";
import { iconTiming } from "../src/design/icons/tokens.ts";

test("favourite: added fills, removed empties, a re-render or a refresh moves nothing", () => {
  let heart = initialHeart("p1", false);
  heart = heartReducer(heart, { type: "observe", item: "p1", on: false, at: 1 });
  assert.equal(heart.seq, 0, "the same state read again is not an event");
  heart = heartReducer(heart, { type: "observe", item: "p1", on: true, at: 2 });
  assert.equal(heart.motion, "fill");
  assert.equal(heart.on, true);
  const filled = heart.seq;
  heart = heartReducer(heart, { type: "observe", item: "p1", on: true, at: 3 });
  assert.equal(heart.seq, filled);
  heart = heartReducer(heart, { type: "observe", item: "p1", on: false, at: 4 });
  assert.equal(heart.motion, "empty");
});

test("favourite rollback on failure: the heart goes back with a refusal, never an ordinary empty or fill", () => {
  // She adds a favourite; the save fails; Shell announces it, then puts the list back.
  let heart = heartReducer(initialHeart("p1", false), { type: "observe", item: "p1", on: true, at: 10 });
  assert.equal(heart.motion, "fill");
  heart = heartReducer(heart, { type: "failed", at: 400 });
  heart = heartReducer(heart, { type: "observe", item: "p1", on: false, at: 410 });
  assert.equal(heart.motion, "rollback", "a failed add rolls back, it is not her removing it");
  assert.equal(heart.on, false, "and the heart ends as the saved list says: not a favourite");
  // A failed removal rolls back to full, again without the elastic fill.
  let removed = heartReducer(initialHeart("p2", true), { type: "observe", item: "p2", on: false, at: 10 });
  assert.equal(removed.motion, "empty");
  removed = heartReducer(removed, { type: "failed", at: 20 });
  removed = heartReducer(removed, { type: "observe", item: "p2", on: true, at: 30 });
  assert.equal(removed.motion, "rollback");
  assert.equal(removed.on, true);
  // The hint is used once and expires: her next real toggle is ordinary.
  removed = heartReducer(removed, { type: "observe", item: "p2", on: false, at: 40 });
  assert.equal(removed.motion, "empty");
  let late = heartReducer(initialHeart("p3", false), { type: "failed", at: 0 });
  late = heartReducer(late, { type: "observe", item: "p3", on: true, at: FAVORITE_HINT_MS + 1 });
  assert.equal(late.motion, "fill", "an old failure never colours a later choice");
});

test("favourite: success shows only once the save resolves; a failed save never celebrates", () => {
  // Added: the heart fills at once, pending (no beat, no shine).
  let heart = heartReducer(initialHeart("p1", false), { type: "observe", item: "p1", on: true, at: 10 });
  assert.equal(heart.motion, "fill");
  assert.equal(heart.saved, false, "filled, but not saved yet: no shine");
  const pending = heart.seq;
  // The save resolved: the beat and the shine, once.
  heart = heartReducer(heart, { type: "saved", on: true, at: 40 });
  assert.equal(heart.motion, "saved");
  assert.equal(heart.saved, true);
  assert.equal(heart.seq, pending + 1);
  const saved = heart.seq;
  heart = heartReducer(heart, { type: "saved", on: true, at: 60 });
  assert.equal(heart.seq, saved, "a second save of the same list is not an event");
  // A failed add: filled, then rolled back, and the saved step never came.
  let failed = heartReducer(initialHeart("p2", false), { type: "observe", item: "p2", on: true, at: 10 });
  failed = heartReducer(failed, { type: "failed", at: 30 });
  failed = heartReducer(failed, { type: "observe", item: "p2", on: false, at: 31 });
  assert.equal(failed.motion, "rollback");
  assert.equal(failed.saved, false);
  // A failed removal rolls back to full and shining: the saved list still holds it.
  let kept = heartReducer(initialHeart("p3", true), { type: "observe", item: "p3", on: false, at: 10 });
  assert.equal(kept.saved, false);
  kept = heartReducer(kept, { type: "failed", at: 20 });
  kept = heartReducer(kept, { type: "observe", item: "p3", on: true, at: 21 });
  assert.equal(kept.motion, "rollback");
  assert.equal(kept.saved, true);
  // A saved removal, or the save of an older add while she has removed it since, moves nothing.
  let off = heartReducer(initialHeart("p4", true), { type: "observe", item: "p4", on: false, at: 10 });
  const offSeq = off.seq;
  off = heartReducer(off, { type: "saved", on: false, at: 20 });
  assert.equal(off.seq, offSeq);
  let back = heartReducer(initialHeart("p5", false), { type: "observe", item: "p5", on: true, at: 10 });
  back = heartReducer(back, { type: "observe", item: "p5", on: false, at: 20 });
  const backSeq = back.seq;
  back = heartReducer(back, { type: "saved", on: false, at: 30 });
  assert.equal(back.seq, backSeq);
});

test("favourite: a save that resolves before the list reaches the heart plays fill and success together", () => {
  let heart = heartReducer(initialHeart("p1", false), { type: "saved", on: true, at: 10 });
  assert.equal(heart.seq, 0, "nothing to show before the heart holds the product");
  heart = heartReducer(heart, { type: "observe", item: "p1", on: true, at: 12 });
  assert.equal(heart.motion, "fillSaved");
  assert.equal(heart.saved, true);
  // An old early save never colours a later add.
  let stale = heartReducer(initialHeart("p2", false), { type: "saved", on: true, at: 0 });
  stale = heartReducer(stale, { type: "observe", item: "p2", on: true, at: FAVORITE_HINT_MS + 1 });
  assert.equal(stale.motion, "fill");
  assert.equal(stale.saved, false);
  // Recycled for a product that is already a favourite: it rests saved (shining), still.
  const reused = heartReducer(heart, { type: "observe", item: "p7", on: true, at: 20 });
  assert.equal(reused.motion, "none");
  assert.equal(reused.saved, true);
});

test("favourite: a list cell reused for another product shows that product still (no fill, no empty)", () => {
  let heart = heartReducer(initialHeart("p1", false), { type: "observe", item: "p1", on: true, at: 1 });
  const seq = heart.seq;
  heart = heartReducer(heart, { type: "observe", item: "p9", on: false, at: 2 });
  assert.equal(heart.item, "p9");
  assert.equal(heart.on, false);
  assert.equal(heart.seq, seq, "recycling is not an event");
  assert.equal(heart.motion, "none");
});

test("favourite rollback restores only the failed product, every other change kept", () => {
  assert.deepEqual(restoreFavorite(["a", "b", "c"], "b", false), ["a", "c"], "a failed add is taken out again");
  assert.deepEqual(restoreFavorite(["a", "c"], "b", true), ["a", "c", "b"], "a failed removal is put back");
  assert.deepEqual(restoreFavorite(["a", "b"], "b", true), ["a", "b"], "never twice");
  assert.deepEqual(restoreFavorite(["a", "d"], "b", false), ["a", "d"], "another favourite added meanwhile stays");
});

test("quick add: the check only after a real add, and on screen; an add behind a sheet plays once when she is back", () => {
  let add = initialAdd("p1", false);
  add = addReducer(add, { type: "observe", item: "p1", inCart: false, here: true });
  assert.equal(add.seq, 0);
  // Added from the quick sheet: the card is covered.
  add = addReducer(add, { type: "observe", item: "p1", inCart: true, here: false });
  assert.equal(add.seq, 0, "nothing plays under the sheet");
  assert.ok(add.pending);
  add = addReducer(add, { type: "observe", item: "p1", inCart: true, here: true });
  assert.equal(add.motion, "accept", "the sheet closed: the lid closes and the check is drawn");
  const accepted = add.seq;
  add = addReducer(add, { type: "observe", item: "p1", inCart: true, here: false });
  add = addReducer(add, { type: "observe", item: "p1", inCart: true, here: true });
  assert.equal(add.seq, accepted, "once: covering and uncovering again replays nothing");
  add = addReducer(add, { type: "observe", item: "p1", inCart: false, here: true });
  assert.equal(add.motion, "release", "removed from the cart: back to the plus");
  // Added and removed again while away: nothing to show when she is back.
  let away = addReducer(initialAdd("p2", false), { type: "observe", item: "p2", inCart: true, here: false });
  away = addReducer(away, { type: "observe", item: "p2", inCart: false, here: false });
  away = addReducer(away, { type: "observe", item: "p2", inCart: false, here: true });
  assert.equal(away.seq, 0);
  // A recycled cell is not an add.
  const recycled = addReducer(initialAdd("p3", false), { type: "observe", item: "p4", inCart: true, here: true });
  assert.equal(recycled.motion, "none");
  assert.equal(recycled.inCart, true);
});

test("quick add: removed from the cart while away, the plus is back quietly (never a stale check)", () => {
  let add = addReducer(initialAdd("p1", true), { type: "observe", item: "p1", inCart: true, here: false });
  add = addReducer(add, { type: "observe", item: "p1", inCart: false, here: false });
  assert.equal(add.motion, "quiet", "the check goes, without a motion behind the screen");
  assert.equal(add.inCart, false);
  const quiet = add.seq;
  add = addReducer(add, { type: "observe", item: "p1", inCart: false, here: true });
  assert.equal(add.seq, quiet, "and nothing plays when she is back");
});

test("tab bar: the chosen tab's motion counts from the marker reaching it, near or far", () => {
  const reach = 44 / 2 + 21 / 2;
  assert.equal(markerArrival(0, reach), 0, "already there");
  assert.equal(markerArrival(reach, reach), 0);
  const near = markerArrival(71, reach), far = markerArrival(287, reach);
  assert.ok(near > 0 && far > near, "a far tab waits longer than its neighbour");
  assert.ok(far < productTiming.markerTravel, "always before the marker ends its glide");
  // At that moment the marker's edge meets the icon's: ease-out cubic, 1 - (1 - t)^3.
  const covered = (ms: number, distance: number) => distance * (1 - (1 - ms / productTiming.markerTravel) ** 3);
  for (const distance of [71, 158, 287]) assert.ok(Math.abs(distance - covered(markerArrival(distance, reach), distance) - reach) < 1.5);
});

test("only the selected tab animates: never the whole bar, never the active tab again", () => {
  const tabs = ["home", "products", "orders", "account"];
  let state: TabMotion = initialTabs("home");
  assert.deepEqual(tabs.map((tab) => tabPlay(state, tab)), [0, 0, 0, 0], "the bar appearing plays nothing");
  state = tabReducer(state, { type: "select", tab: "products" });
  assert.deepEqual(tabs.map((tab) => tabPlay(state, tab)), [0, 1, 0, 0], "only the chosen tab plays");
  const after = state;
  state = tabReducer(state, { type: "select", tab: "products" });
  assert.equal(state, after, "tapping the tab she is on plays nothing");
  state = tabReducer(state, { type: "select", tab: null });
  state = tabReducer(state, { type: "select", tab: "products" });
  assert.equal(state.seq, after.seq, "coming back from a screen opened over it is not a selection");
  state = tabReducer(state, { type: "select", tab: "orders" });
  assert.deepEqual(tabs.map((tab) => tabPlay(state, tab)), [0, 0, state.seq, 0]);
  assert.equal(tabPlay(state, "products"), 0, "the previous tab does not replay");
  const launch = tabReducer(initialTabs("home"), { type: "enter" });
  assert.deepEqual(tabs.map((tab) => tabPlay(launch, tab) > 0), [true, false, false, false], "the launch plays the current tab only");
  assert.equal(tabReducer(initialTabs(null), { type: "enter" }).seq, 0);
});

test("the refresh loop runs only while fetching, and ends on the real result", () => {
  const run = (phases: FetchPhase[]) => phases.reduce<{ state: ReturnType<typeof initialFetch>; spins: boolean[]; motions: string[] }>((acc, phase) => {
    const next = fetchReducer(acc.state, phase);
    return { state: next, spins: [...acc.spins, next.spinning], motions: next.seq !== acc.state.seq ? [...acc.motions, next.motion] : acc.motions };
  }, { state: initialFetch("idle"), spins: [], motions: [] });
  const found = run(["checking", "downloading", "ready"]);
  assert.deepEqual(found.spins, [true, true, false], "turning through checking and downloading, stopped by the result");
  assert.deepEqual(found.motions, ["push", "done"], "one push for the whole fetch, then the check");
  const current = run(["checking", "current"]);
  assert.deepEqual(current.motions, ["push", "done"]);
  const failed = run(["checking", "error"]);
  assert.deepEqual(failed.motions, ["push", "failed"], "a failure is never a check");
  assert.equal(failed.state.spinning, false);
  assert.deepEqual(run(["idle", "current", "error"]).spins, [false, false, false], "no loop without a fetch");
  assert.equal(initialFetch("downloading").spinning, true, "a tool mounted mid-fetch turns");
  assert.deepEqual((["idle", "checking", "downloading", "current", "ready", "restarting", "error"] as FetchPhase[]).filter(fetchBusy), ["checking", "downloading", "restarting"]);
  assert.equal(restingTurn(0), 0);
  assert.equal(restingTurn(-15), 0);
  assert.equal(restingTurn(181), 360, "the arrows rest on a half turn, where they look the same");
  assert.equal(restingTurn(540), 540);
});

test("filters: open, tune, retune, clear, from the sheet and the real filter count", () => {
  let state = initialFilters({ active: 0, open: false, applied: 0 });
  state = filterReducer(state, { active: 0, open: true, applied: 0 });
  assert.equal(state.motion, "open", "the sheet opens: the knobs nudge");
  state = filterReducer(state, { active: 2, open: false, applied: 1 });
  assert.equal(state.motion, "tune", "applied: to the tuned pose, the steady sign");
  assert.equal(state.afterSheet, true, "applied from the sheet: it plays once the sheet has gone");
  const tuned = state.seq;
  state = filterReducer(state, { active: 2, open: false, applied: 1 });
  assert.equal(state.seq, tuned, "a re-render moves nothing");
  state = filterReducer(state, { active: 3, open: false, applied: 2 });
  assert.equal(state.motion, "retune");
  state = filterReducer(state, { active: 0, open: false, applied: 2 });
  assert.equal(state.motion, "clear", "«مسح الفلاتر»: back to the free pose");
  assert.equal(state.afterSheet, false, "cleared from the results bar: at once");
  state = filterReducer(state, { active: 0, open: false, applied: 3 });
  assert.equal(state.motion, "open", "a sort chosen without filters: the knobs only answer");
  const closing = filterReducer(filterReducer(state, { active: 0, open: true, applied: 3 }), { active: 0, open: false, applied: 3 });
  assert.equal(closing.motion, "open", "closing the sheet without applying adds no motion");
});

test("the thumbnail target: inside the bag drawing in the animated style, the old target in the classic one", () => {
  const root = { left: 0, top: 20 };
  // The cart button with «السلة»: 110 wide; the bag drawing (30 × 30) sits at its reading-start end.
  const button = { x: 260, y: 40, width: 110, height: 48 };
  const drawing = { x: 330, y: 49, width: 30, height: 30 };
  const size = 64;
  const classic = flightTarget(button, root, size, "button");
  assert.deepEqual(classic, { x: 260 + 55 - 32, y: 20 }, "classic: exactly as before");
  const animated = flightTarget(drawing, root, size, "drawing");
  const centre = { x: animated.x + size / 2, y: animated.y + size / 2 + root.top };
  assert.ok(centre.x >= drawing.x && centre.x <= drawing.x + drawing.width, "lands within the drawing, not in the button's middle");
  assert.ok(centre.y >= drawing.y + drawing.height / 2 && centre.y <= drawing.y + drawing.height, "in the bag's body, below its opening");
  assert.ok(Math.abs(centre.x - (button.x + button.width / 2)) > 20, "away from the button's centre, where «السلة» is");
});

test("first visibility: only what appears, staggered 70 ms for the first few, the rest with the last of them", () => {
  const sight = createSight();
  let changes = 0;
  sight.subscribe(() => { changes += 1; });
  sight.set(["a", "b", "c", "d", "e", "f", "g"]);
  assert.deepEqual(["a", "b", "c", "d", "e", "f", "g"].map(sight.delay), [0, 70, 140, 210, 280, 280, 280]);
  assert.ok(sight.visible("a"));
  assert.ok(!sight.visible("z"));
  sight.set(["c", "d", "e", "f", "g", "h"]);
  assert.equal(sight.delay("h"), 0, "one new product scrolling in: no wait");
  assert.equal(sight.visible("a"), false, "scrolled away");
  const before = changes;
  sight.set(["c", "d", "e", "f", "g", "h"]);
  assert.equal(changes, before, "the same rows again: nothing to tell");
  sight.clear();
  assert.equal(sight.visible("c"), false);
});

test("grid ↔ list keeps the browsing place, and a covered catalogue counts nothing as visible", () => {
  const sight = createSight();
  const place = createListPlace(sight, 2);
  place.viewable([{ index: 6, ids: ["p13", "p14"] }, { index: 7, ids: ["p15", "p16"] }]);
  assert.equal(place.anchor(), 12, "the first product on screen in a 2-column grid");
  assert.equal(place.startRow(1, 40), 12, "as a list, the list starts at that product");
  place.setColumns(1);
  place.viewable([{ index: 12, ids: ["p13"] }, { index: 13, ids: ["p14"] }]);
  assert.equal(place.startRow(2, 20), 6, "and back to the grid, its row");
  assert.equal(place.startRow(2, 3), 2, "never past the end");
  assert.equal(place.startRow(2, 0), undefined);
  assert.ok(sight.visible("p13"));
  place.setHere(false);
  assert.equal(sight.visible("p13"), false, "under a sheet or another screen nothing enters");
  place.setHere(true);
  assert.ok(sight.visible("p13"));
});

test("a list icon enters only on screen: a catalogue mounted out of sight and rows not yet placed count for nothing", () => {
  // Mounted under another tab (the style switched from «حسابي»): the list's first report is not a visibility.
  const sight = createSight();
  const hidden = createListPlace(sight, 2, false);
  hidden.viewable([{ index: 0, ids: ["p1", "p2"] }, { index: 1, ids: ["p3", "p4"] }, { index: 7, ids: ["p15", "p16"] }]);
  assert.equal(sight.visible("p15"), false, "nothing is visible before she is on the catalogue");
  hidden.setHere(true);
  assert.ok(sight.visible("p1"), "on arrival the list's current rows count");
  // FlashList can list every row before placing them, and a viewable row can sit behind the tab bar: each placeholder
  // measures itself in the visible area (below the toolbar, above the tab bar, inside the window).
  const area = sight.area(844, 754);
  assert.deepEqual(area, { top: 0, bottom: 754 }, "the tab bar ends the area");
  sight.setList(212, 900);
  assert.deepEqual(sight.area(844, 754), { top: 212, bottom: 754 });
  const seen = sight.area(844, 754);
  assert.ok(inArea(300, 26, seen));
  assert.equal(inArea(757, 26, seen), false, "behind the tab bar: not seen");
  assert.equal(inArea(740, 26, seen), false, "less than 60% above the bar");
  assert.ok(inArea(730, 26, seen), "most of it above the bar");
  assert.equal(inArea(190, 26, seen), false, "under the toolbar");
  assert.equal(inArea(0, 0, seen), false, "a hidden view (no size) never enters");
  // Two measurements must agree before anything enters: a list still placing its rows moves them.
  assert.equal(sightCheck(null, 300, 26, seen), "again", "the first measurement only notes the place");
  assert.equal(sightCheck(120, 300, 26, seen), "again", "the row moved: measure again");
  assert.equal(sightCheck(300.5, 300, 26, seen), "enter", "still and seen: it enters");
  assert.equal(sightCheck(1400, 1400, 26, seen), "skip", "still and not seen: it waits for the next report or settled scroll");
  // After a settled scroll, an icon whose row is placed looks once.
  assert.equal(sightCheck(null, 300, 26, seen, true), "enter", "a settled scroll: one measurement is enough");
  assert.equal(sightCheck(null, 1400, 26, seen, true), "skip");
  assert.ok(settleGap <= 150, "the check adds little to the entrance");
  // Icons entering on one report are staggered; a settled scroll is a new report; a covered list asks nothing.
  const before = sight.version();
  assert.deepEqual([sight.nextDelay(), sight.nextDelay()], [0, productTiming.listStagger]);
  assert.equal(sight.settled(), false, "a list report is a layout: two measurements");
  sight.tick();
  assert.equal(sight.version(), before + 1);
  assert.equal(sight.settled(), true, "a settled scroll: one");
  assert.equal(sight.nextDelay(), 0, "each report starts its own stagger");
  hidden.setHere(false);
  assert.equal(sight.active(), false);
  const covered = sight.version();
  sight.tick();
  assert.equal(sight.version(), covered, "a scroll under a sheet asks nothing");
});

test("every moving part stays inside the icon's box, and the drawings' measured lengths hold", () => {
  const stroke = 1.9 / 2;
  const top = (d: string) => Math.min(...[...d.matchAll(/[\d.]+ ([\d.]+)/g)].map((m) => Number(m[1])));
  const bottom = (d: string) => Math.max(...[...d.matchAll(/[\d.]+ ([\d.]+)/g)].map((m) => Number(m[1])));
  assert.ok(top(layers.top) - 1.6 - stroke >= 0, "the top layer spread stays inside");
  assert.ok(bottom(layers.bottom) + 0.7 + stroke <= 24, "the bottom layer spread stays inside");
  assert.ok(productBox.lid.y - productBox.lift - stroke >= 0, "the placeholder's lid lifts inside the box");
  assert.ok(addBox.lid.y - addBox.lift - stroke >= 0, "the quick add's lid too");
  const popped = addBox.badge.r * 1.12 + 1.6 / 2;
  assert.ok(addBox.badge.cx + popped <= 24 && addBox.badge.cy + popped <= 24, "the quick add's badge pops inside the box");
  for (const pose of [sliders.free, sliders.tuned]) for (const x of pose) {
    const spans = trackSpans(x);
    assert.ok(x - sliders.knob >= sliders.from && x + sliders.knob <= sliders.to, "a knob stays on its track");
    assert.ok(spans.left > 0 && spans.right > 0);
  }
  for (const rect of [...viewRects.grid, ...viewRects.list]) {
    assert.ok(rect.x - stroke >= 0 && rect.y - stroke >= 0 && rect.x + rect.width + stroke <= 24 && rect.y + rect.height + stroke <= 24);
  }
  // A line of text (list rows, the cards' captions) reads at the family's stroke with its outline, never as a slab.
  for (const rect of [...viewRects.list, ...layoutRects.rail].filter((r) => r.height < 1)) {
    assert.ok(rect.height <= 0.3 && rect.rx <= rect.height / 2, `a text line is a hairline, at most 0.3 more than the stroke (${rect.height})`);
  }
  assert.equal([...viewRects.list, ...layoutRects.rail].filter((r) => r.height < 1).length, 4, "both list rows and both captions are lines");
  assert.equal(Math.round(Math.hypot(12 - 3.4, 10.4 - 3.4) * 100) / 100, house.roofHalf);
  assert.deepEqual(clipboard.lines.map((d) => { const m = d.match(/M([\d.]+) [\d.]+H([\d.]+)/)!; return Math.round((Number(m[1]) - Number(m[2])) * 100) / 100; }), clipboard.lineLengths);
  assert.ok(bags.basket.handle, "the tab basket is the cart's own basket drawing");
});

test("timing of this part keeps the lead's budgets", () => {
  assert.ok(productTiming.select <= 320, "a tab chosen moves briefly");
  assert.ok(productTiming.selectDelay + productTiming.select <= productTiming.stateMax, "even waiting for the marker, within a state change");
  assert.ok(productTiming.morph + 3 * productTiming.morphStagger <= productTiming.stateMax, "grid ↔ list within a state change");
  assert.equal(productTiming.release, 170, "the finger lifting is a timed 170 ms ease-out");
  assert.deepEqual(productSprings.swing, { duration: 300, dampingRatio: 0.75 });
  assert.ok(productTiming.listStagger >= 60 && productTiming.listStagger <= 90);
  assert.ok(productTiming.grace + productTiming.spin > productTiming.stateMax, "the loop is for real waiting only");
});
