// The page dots of the galleries (packages/naturecare-ui/src/dots.ts, PageDots.tsx): every item has a dot up to seven;
// a longer gallery shows a window of seven around the item in front, never past either end, with its edge dots smaller
// where more items lie beyond; the bar follows the fractional position of a drag; the place reads «3 من 12».
import { test } from "node:test";
import assert from "node:assert/strict";
import { dotPlace, dotScale, dotStretch, dotWindow, DOTS_MAX, BAR, DOT, DOT_SLOT } from "../../../packages/naturecare-ui/src/dots.ts";

test("up to seven items each have a dot; a longer gallery keeps a window of seven around the item in front", () => {
  assert.equal(DOTS_MAX, 7);
  assert.deepEqual(dotWindow(0, 0), { start: 0, end: 0, compact: false });
  assert.deepEqual(dotWindow(4, 2), { start: 0, end: 4, compact: false });
  assert.deepEqual(dotWindow(7, 6), { start: 0, end: 7, compact: false });
  assert.deepEqual(dotWindow(12, 0), { start: 0, end: 7, compact: true });
  assert.deepEqual(dotWindow(12, 5), { start: 2, end: 9, compact: true });
  assert.deepEqual(dotWindow(12, 11), { start: 5, end: 12, compact: true });
  for (let i = 0; i < 40; i++) {
    const { start, end } = dotWindow(40, i);
    assert.equal(end - start, 7);
    assert.ok(i >= start && i < end, "the item in front always has its dot");
  }
});

test("the edge dots of a shortened window are smaller where more items lie beyond", () => {
  assert.equal(dotScale(0, 0, 7, 12), 1, "the first item has nothing before it");
  assert.equal(dotScale(6, 0, 7, 12), 0.6);
  assert.equal(dotScale(2, 2, 9, 12), 0.6);
  assert.equal(dotScale(8, 2, 9, 12), 0.6);
  assert.equal(dotScale(5, 2, 9, 12), 1);
  assert.equal(dotScale(11, 5, 12, 12), 1, "the last item has nothing after it");
});

test("the bar follows the drag between two dots and stays inside its fixed slot", () => {
  assert.equal(dotStretch(3, 3), 1);
  assert.equal(dotStretch(3, 3.25), 0.75);
  assert.equal(dotStretch(4, 3.25), 0.25);
  assert.equal(dotStretch(5, 3.25), 0);
  assert.ok(BAR > DOT && BAR <= DOT_SLOT);
  assert.equal(dotPlace(2, 12), "3 من 12");
});
