import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { keyboardOverlap, nextScroll, restingScroll, revealScrollBy, revealTarget, revealWithActionBy, roomChange } from "../src/live/storefront/keyboardRoom.ts";

const source = (file: string) => readFileSync(new URL(`../src/live/${file}`, import.meta.url), "utf8");

// The product page's room for the keyboard (edge-to-edge Android and iOS keep the window's full height): how far the
// keyboard reaches into the page, and how far the list scrolls so the field being typed in stays in view above it.

test("a field already inside the visible list (with its margin) does not move the list", () => {
  assert.equal(revealScrollBy({ viewTop: 80, viewHeight: 320, top: 200, height: 80, margin: 16 }), 0);
});

test("a field whose foot (and margin) runs under the list's bottom scrolls up by exactly the difference", () => {
  // List 80..400, field 360..440, margin 16: 440 + 16 - 400.
  assert.equal(revealScrollBy({ viewTop: 80, viewHeight: 320, top: 360, height: 80, margin: 16 }), 56);
});

test("a field above the list's top scrolls back down (a negative distance)", () => {
  // List 80..400, field 40..100: its top must sit 16 under the list's top, 80 + 16 - 40.
  assert.equal(revealScrollBy({ viewTop: 80, viewHeight: 320, top: 40, height: 60, margin: 16 }), -56);
});

test("a field taller than the visible list keeps its foot in view, so its error line shows", () => {
  // List 80..240 (160 high), field 60..320: both edges are out; the bottom wins.
  assert.equal(revealScrollBy({ viewTop: 80, viewHeight: 160, top: 60, height: 260, margin: 16 }), 96);
});

test("exact edges: a field sitting at the margin on either side stays where it is, one point more moves it", () => {
  assert.equal(revealScrollBy({ viewTop: 80, viewHeight: 320, top: 96, height: 100, margin: 16 }), 0, "top edge at the margin");
  assert.equal(revealScrollBy({ viewTop: 80, viewHeight: 320, top: 284, height: 100, margin: 16 }), 0, "bottom edge at the margin");
  assert.equal(revealScrollBy({ viewTop: 80, viewHeight: 320, top: 285, height: 100, margin: 16 }), 1);
  assert.equal(revealScrollBy({ viewTop: 80, viewHeight: 320, top: 95, height: 100, margin: 16 }), -1);
});

test("the next offset is rounded and never above the top of the list", () => {
  assert.equal(nextScroll(120, 56.4), 176);
  assert.equal(nextScroll(120, 56.6), 177);
  assert.equal(nextScroll(30, -56), 0);
  assert.equal(nextScroll(0, 0), 0);
});

test("the keyboard lifts the action bar by exactly the part of the page it covers", () => {
  // Page frame 0..780 in window dp, keyboard top at 480.
  assert.equal(keyboardOverlap(0, 780, 480), 300);
  // A page under the app's header: frame 64..780 still ends at 780.
  assert.equal(keyboardOverlap(64, 716, 480), 300);
});

test("a page that already ends above the keyboard gets no room (a window that did resize for it)", () => {
  assert.equal(keyboardOverlap(0, 460, 480), 0);
});

test("a closed keyboard (screen y 0) never leaves a band under the action bar", () => {
  assert.equal(keyboardOverlap(0, 780, 0), 0);
  assert.equal(keyboardOverlap(0, 780, Number.NaN), 0);
});

test("the navigation bar's inset is not counted twice: the page already ends above it", () => {
  // Screen 0..828 with a 48 dp navigation bar: the root SafeAreaView ends the page at 780. The keyboard's top at 480
  // reaches 300 into the page, not the 348 measured from the screen's foot.
  assert.equal(keyboardOverlap(0, 780, 480), 300);
  assert.notEqual(keyboardOverlap(0, 780, 480), 828 - 480);
});

// Checkout: the field being typed in and, under it, the step's primary action («التالي»), so she can move on without
// first closing the keyboard. All in window dp; the visible list is 80..400 (320 high) once the keyboard's room is made.

test("checkout: the field and «التالي» both fit, so the list scrolls just enough to show the button and its margin", () => {
  // Field 300..380, button 400..456: 456 + 16 - 400.
  assert.equal(revealWithActionBy({ viewTop: 80, viewHeight: 320, field: { top: 300, height: 80 }, action: { top: 400, height: 56 }, margin: 16 }), 72);
});

test("checkout: the field and «التالي» already in view do not move the list", () => {
  assert.equal(revealWithActionBy({ viewTop: 80, viewHeight: 320, field: { top: 120, height: 80 }, action: { top: 220, height: 56 }, margin: 16 }), 0);
});

test("checkout: when both cannot fit (a tall address field, a small phone or a large font), the field wins alone", () => {
  // Field 200..440, button 460..516: 516 - 200 + 32 > 320, so only the field is kept whole (its foot wins, as alone).
  const both = { viewTop: 80, viewHeight: 320, field: { top: 200, height: 240 }, action: { top: 460, height: 56 }, margin: 16 };
  assert.equal(revealWithActionBy(both), revealScrollBy({ viewTop: 80, viewHeight: 320, top: 200, height: 240, margin: 16 }));
  assert.equal(revealWithActionBy(both), 56);
});

test("checkout: the exact fit (span plus both margins equals the list) still keeps the button", () => {
  // Field 100..300, button 320..388: 388 - 100 + 32 = 320.
  assert.equal(revealWithActionBy({ viewTop: 80, viewHeight: 320, field: { top: 100, height: 200 }, action: { top: 320, height: 68 }, margin: 16 }), 4);
  // One point more and only the field counts (already in view: no scroll).
  assert.equal(revealWithActionBy({ viewTop: 80, viewHeight: 320, field: { top: 100, height: 200 }, action: { top: 321, height: 68 }, margin: 16 }), 0);
});

test("checkout: a field scrolled above the list comes back down to its top plus the margin, the button notwithstanding", () => {
  assert.equal(revealWithActionBy({ viewTop: 80, viewHeight: 320, field: { top: 40, height: 60 }, action: { top: 120, height: 56 }, margin: 16 }), -56);
});

test("checkout: without an action (or one above the field) the rule is the field's alone", () => {
  const field = { top: 360, height: 80 };
  const alone = revealScrollBy({ viewTop: 80, viewHeight: 320, top: 360, height: 80, margin: 16 });
  assert.equal(revealWithActionBy({ viewTop: 80, viewHeight: 320, field, margin: 16 }), alone);
  assert.equal(revealWithActionBy({ viewTop: 80, viewHeight: 320, field, action: { top: 100, height: 56 }, margin: 16 }), alone);
});

// The reveal's target, read from one measurement of the list (window dp). The visible list is 80..400 (320 high); its
// content view's top is at 80 - offset, and the content is 1200 high, so the furthest offset is 880.

test("the reveal reads the offset from the content view, not from a remembered scroll event", () => {
  // Android stopped the drag at offset 260 but its last reported scroll event said 230 (dropped within the throttle).
  // Field 360..440 in the window: it must rise 56. From the content view the target is 260 + 56; from the stale event
  // it would have been 286, 30 short, leaving the field's foot (hint or error line) under the action bar.
  const list = { viewTop: 80, viewHeight: 320, contentTop: 80 - 260, contentHeight: 1200 };
  assert.equal(revealTarget({ ...list, top: 360, height: 80, margin: 16 }), 316);
  assert.notEqual(revealTarget({ ...list, top: 360, height: 80, margin: 16 }), nextScroll(230, 56));
});

test("a second reveal right after an animated one (the error line appeared) moves only the new difference", () => {
  // The first reveal took the list to 316; the field grew by a 24 high error line: 360 - 56 = 304 top, 104 high.
  const list = { viewTop: 80, viewHeight: 320, contentTop: 80 - 316, contentHeight: 1200 };
  assert.equal(revealTarget({ ...list, top: 304, height: 104, margin: 16 }), 316 + 24);
});

test("a field already in view, or within a point of it, leaves the list alone", () => {
  const list = { viewTop: 80, viewHeight: 320, contentTop: -100, contentHeight: 1200 };
  assert.equal(revealTarget({ ...list, top: 200, height: 80, margin: 16 }), null);
  assert.equal(revealTarget({ ...list, top: 285, height: 100, margin: 16 }), null, "one point out is not worth a scroll");
});

test("the reveal never aims past either end of the list", () => {
  // At offset 860 of 880, a field at the very foot asks for 60 more: only 20 are there.
  assert.equal(revealTarget({ viewTop: 80, viewHeight: 320, contentTop: 80 - 860, contentHeight: 1200, top: 404, height: 40, margin: 16 }), 880);
  // Already at the end: nothing to do rather than a scroll to where it stands.
  assert.equal(revealTarget({ viewTop: 80, viewHeight: 320, contentTop: 80 - 880, contentHeight: 1200, top: 404, height: 40, margin: 16 }), null);
  // A field above the list near the top comes down to 0, not below.
  assert.equal(revealTarget({ viewTop: 80, viewHeight: 320, contentTop: 80 - 20, contentHeight: 1200, top: 60, height: 40, margin: 16 }), 0);
});

test("without a measurable content view (the web) the last offset stands in and only the top is clamped", () => {
  const list = { viewTop: 80, viewHeight: 320, contentTop: 80 - 500, contentHeight: Number.POSITIVE_INFINITY };
  assert.equal(revealTarget({ ...list, top: 360, height: 80, margin: 16 }), 556);
});

// iOS keeps a contentOffset past the new end when the list grows back after the keyboard closes.

test("keyboard closed with the list at its foot: it is pulled back to its new end, so no empty band is left", () => {
  // With the keyboard up the list was 80..400 (320 high) at its end, 880 of 1200. Closed, the list is 620 high: its new
  // end is 580, and the 300 point band below the content goes.
  assert.equal(restingScroll({ viewTop: 80, viewHeight: 620, contentTop: 80 - 880, contentHeight: 1200 }), 580);
});

test("keyboard closed with the list higher up, or Android having clamped already: the list stays", () => {
  assert.equal(restingScroll({ viewTop: 80, viewHeight: 620, contentTop: 80 - 400, contentHeight: 1200 }), null);
  assert.equal(restingScroll({ viewTop: 80, viewHeight: 620, contentTop: 80 - 580, contentHeight: 1200 }), null);
  assert.equal(restingScroll({ viewTop: 80, viewHeight: 620, contentTop: 80 - 581, contentHeight: 1200 }), null, "within a point");
});

test("a page shorter than its list goes back to the top once the keyboard closes", () => {
  assert.equal(restingScroll({ viewTop: 80, viewHeight: 620, contentTop: 80 - 180, contentHeight: 500 }), 0);
});

// The keyboard room is committed (and on iOS its LayoutAnimation configured) only when it changes.

test("a repeated keyboard event with the same room commits nothing, so no layout animation is left pending", () => {
  assert.equal(roomChange({ inset: 300, open: true }, { inset: 300, open: true }), null, "keyboardWillShow again, same frame");
  assert.equal(roomChange({ inset: 0, open: false }, { inset: 0, open: false }), null, "keyboardWillHide while closed");
});

test("a real change of the room is committed: opening, a taller keyboard, closing, and opened with no overlap", () => {
  assert.deepEqual(roomChange({ inset: 0, open: false }, { inset: 300, open: true }), { inset: 300, open: true });
  assert.deepEqual(roomChange({ inset: 300, open: true }, { inset: 344, open: true }), { inset: 344, open: true });
  assert.deepEqual(roomChange({ inset: 344, open: true }, { inset: 0, open: false }), { inset: 0, open: false });
  assert.deepEqual(roomChange({ inset: 0, open: false }, { inset: 0, open: true }), { inset: 0, open: true });
});

// The views are not rendered by these tests, so the wiring the rules depend on is checked in the source: without it
// the rules above would stay green while the page did nothing.

test("useKeyboardRoom configures the keyboard's LayoutAnimation only for a room that changes, right before it is set", () => {
  const hook = source("storefront/useKeyboardRoom.ts");
  const commit = hook.slice(hook.indexOf("const commit = "), hook.indexOf("setRoom(change);") + 16);
  assert.ok(commit.length > 16, "the hook commits its room through one function");
  assert.ok(commit.indexOf("roomChange(") < commit.indexOf("LayoutAnimation.configureNext("), "the change is decided first");
  assert.match(commit, /if \(!change\) return;/);
  assert.equal(hook.match(/LayoutAnimation\.configureNext\(/g)?.length, 1, "no other place configures one");
  assert.equal(hook.match(/setRoom\(/g)?.length, 1, "no other place sets the room");
});

test("the product page pads its frame by the keyboard's inset and reveals and settles from a measured list", () => {
  const page = source("screens/Product.tsx");
  assert.match(page, /<View ref=\{frame\}[^>]*paddingBottom: inset/, "the frame is padded by the inset");
  assert.match(page, /useKeyboardRoom\(frame, room\)/);
  assert.match(page, /<KeyboardFocus\.Provider value=\{reveal\}>/, "the fields' reveal-on-focus reaches the page");
  assert.match(page, /measureList\(list, offset\.current, \(view\) => windowFrame\(node/, "the reveal measures the list and the field together");
  assert.match(page, /revealTarget\(/);
  assert.doesNotMatch(page, /nextScroll\(offset\.current/, "no target from the last scroll event");
  assert.match(page, /restingScroll\(view\)/);
  assert.match(page, /onLayout=\{\(event\) => settle\(event\.nativeEvent\.layout\.height\)\}/, "the list settles when it grows");
  assert.match(page, /onScroll=\{tracked\} onScrollEndDrag=\{tracked\} onMomentumScrollEnd=\{tracked\}/, "drag and fling ends are tracked");
});

test("checkout's reveal is measured too: field and «التالي» from the content view, never from a stale scroll event", () => {
  // Android reported 230 last, the list really stands at 286: field 300..380, «التالي» 400..456, visible 80..400.
  const list = { viewTop: 80, viewHeight: 320, contentTop: 80 - 286, contentHeight: 1200 };
  const action = { top: 400, height: 56 };
  assert.equal(revealTarget({ ...list, top: 300, height: 80, margin: 16, action }), 286 + 72);
  // The span does not fit: the field alone, as revealWithActionBy decides.
  assert.equal(revealTarget({ ...list, top: 100, height: 200, margin: 16, action: { top: 321, height: 68 } }), null);
  // Near the end the button's margin cannot be had: never aim past the list's end.
  assert.equal(revealTarget({ viewTop: 80, viewHeight: 320, contentTop: 80 - 870, contentHeight: 1200, top: 300, height: 80, margin: 16, action }), 880);
});

test("checkout wires the measured reveal and the resting scroll, and reports every place the list stops", () => {
  const hook = source("storefront/useKeyboardReveal.ts");
  assert.match(hook, /measureList\(/);
  assert.match(hook, /restingScroll\(/);
  assert.doesNotMatch(hook, /nextScroll\(offset\.current/);
  const cart = source("screens/Cart.tsx");
  assert.match(cart, /onScrollEndDrag=\{keyboardScrolled\}/);
  assert.match(cart, /onMomentumScrollEnd=\{keyboardScrolled\}/);
  assert.match(cart, /onLayout=\{\(event\) => keyboardSettle\(event\.nativeEvent\.layout\.height\)\}/);
});

test("the address and delivery action need a fresh target after the Android keyboard layout", () => {
  // Same content before and after the keyboard takes its space. The native caret scroll alone leaves the action hidden.
  const address = { viewTop: 105, viewHeight: 710, contentTop: 81, contentHeight: 740,
    top: 435, height: 110, action: { top: 669, height: 45 }, margin: 16 };
  assert.equal(revealTarget(address), null);
  const target = revealTarget({ ...address, viewHeight: 434 });
  assert.equal(target, 215);
  const shift = target - (address.viewTop - address.contentTop);
  assert.ok(address.top - shift >= address.viewTop + address.margin);
  assert.equal(address.action.top + address.action.height - shift + address.margin, address.viewTop + 434);
  assert.match(source("storefront/useKeyboardReveal.ts"), /height < previous - 1 && Keyboard\.isVisible\(\)\) \{\s*reveal\(/);
});
