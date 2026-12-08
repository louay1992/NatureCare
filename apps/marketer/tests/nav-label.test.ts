import assert from "node:assert/strict";
import test from "node:test";
import { navLabelFit } from "../src/live/storefront/navLabel.ts";

test("a tab label keeps its size where the cell is wide enough", () => {
  assert.deepEqual(navLabelFit(13, 84), { size: 13, inactive: true });
  assert.deepEqual(navLabelFit(14, 84), { size: 14, inactive: true });
});

test("a narrow cell (320 px, a zoomed page) shrinks the label before it is cut", () => {
  assert.deepEqual(navLabelFit(14, 61), { size: 13, inactive: true });
  assert.deepEqual(navLabelFit(13, 46), { size: 10, inactive: true });
});

test("below the smallest legible size only the selected tab keeps its label", () => {
  assert.deepEqual(navLabelFit(13, 40), { size: 11, inactive: false });
});

test("before the bar is measured every label shows at its size", () => {
  assert.deepEqual(navLabelFit(13, 0), { size: 13, inactive: true });
});
