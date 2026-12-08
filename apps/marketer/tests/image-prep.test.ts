import { test } from "node:test";
import assert from "node:assert/strict";
import { clampPan, cropRect, fitWithin, imageProblem, nextZoom, ZOOM_STEPS } from "../src/live/media/imagePrep.ts";

test("a photo is scaled down to its longest side and never up", () => {
  assert.deepEqual(fitWithin(4032, 3024, 1600), { width: 1600, height: 1200 });
  assert.deepEqual(fitWithin(3024, 4032, 1600), { width: 1200, height: 1600 });
  assert.deepEqual(fitWithin(800, 600, 1600), { width: 800, height: 600 });
  assert.deepEqual(fitWithin(1, 9000, 512), { width: 1, height: 512 });
});

test("the square crop starts centred and covers the frame at every zoom", () => {
  // A landscape photo in a 280 px frame: the short side fills it.
  assert.deepEqual(cropRect({ width: 4000, height: 3000 }, 280, 1, { x: 0, y: 0 }), { sx: 500, sy: 0, size: 3000 });
  // Zoomed ×2: half the short side, still centred.
  assert.deepEqual(cropRect({ width: 4000, height: 3000 }, 280, 2, { x: 0, y: 0 }), { sx: 1250, sy: 750, size: 1500 });
  // Dragged right by 30 px of frame at ×1 (3000/280 source px per frame px): the crop moves left in the photo.
  const moved = cropRect({ width: 4000, height: 3000 }, 280, 1, { x: 30, y: 0 });
  assert.equal(Math.round(moved.sx), Math.round(500 - 30 * 3000 / 280));
  assert.equal(moved.sy, 0);
});

test("dragging stops at the photo's edges (the frame is never left half empty)", () => {
  const photo = { width: 4000, height: 3000 };
  // At ×1 the photo is 373⅓ × 280 px in the frame: 46⅔ px of slack each way horizontally, none vertically.
  const pan = clampPan(photo, 280, 1, { x: 500, y: -90 });
  assert.equal(Math.round(pan.x * 100) / 100, 46.67);
  assert.equal(pan.y, 0);
  assert.equal(clampPan(photo, 280, 1, { x: -500, y: 0 }).x < 0, true);
  const crop = cropRect(photo, 280, 1, { x: 500, y: -90 });
  assert.ok(crop.sx >= -1e-6 && crop.sy >= -1e-6 && crop.sx + crop.size <= photo.width + 1e-6 && crop.sy + crop.size <= photo.height + 1e-6);
});

test("zoom moves through fixed steps and stays within them", () => {
  assert.equal(ZOOM_STEPS[0], 1);
  assert.equal(nextZoom(1, 1), ZOOM_STEPS[1]);
  assert.equal(nextZoom(1, -1), 1);
  assert.equal(nextZoom(ZOOM_STEPS[ZOOM_STEPS.length - 1], 1), ZOOM_STEPS[ZOOM_STEPS.length - 1]);
  assert.equal(nextZoom(1.6, -1), 1.5);
});

test("what she is told about a photo the browser cannot use", () => {
  assert.equal(imageProblem({ type: "image/jpeg", size: 3_000_000 }), "");
  assert.equal(imageProblem({ type: "image/png", size: 30_000_000 }), "");
  assert.match(imageProblem({ type: "video/mp4", size: 10 }), /صورة/);
  assert.match(imageProblem({ type: "image/jpeg", size: 0 }), /فارغ/);
  assert.match(imageProblem({ type: "image/jpeg", size: 60_000_000 }), /كبيرة جداً/);
});
