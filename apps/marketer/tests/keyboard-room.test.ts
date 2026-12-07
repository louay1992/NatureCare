import { test } from "node:test";
import assert from "node:assert/strict";
import { keyboardOverlap, nextScroll, revealScrollBy } from "../src/live/storefront/keyboardRoom.ts";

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
