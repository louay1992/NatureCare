import { test } from "node:test";
import assert from "node:assert/strict";
import { clampPan, cropRect, dragPan, fitWithin, grabPan, grabZoom, imageProblem, nextZoom, pinchPan, pinchScale, releasePan, releaseVelocity, wheelZoom, zoomLabel, ZOOM_MAX, ZOOM_MIN, ZOOM_STEPS } from "../src/live/media/imagePrep.ts";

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

// The Apple pass (plan P6, ASM-07 / ASM-08): the finger moves the photo 1:1, past an edge it resists instead of stopping
// dead, and a release lands inside the frame along the way it was thrown; two fingers zoom around the point between them.
test("past the photo's edge the drag resists (rubber band) instead of stopping dead", () => {
  const photo = { width: 4000, height: 3000 };
  const edge = clampPan(photo, 280, 1, { x: 1000, y: 0 }).x;
  // Inside the frame's slack the photo follows the finger exactly.
  assert.deepEqual(dragPan(photo, 280, 1, { x: 20, y: 0 }), { x: 20, y: 0 });
  // Past it, the photo goes on a little, less than the finger, more the further she pulls, never a frame away.
  let last = edge;
  for (const pull of [10, 40, 120, 400]) {
    const shown = dragPan(photo, 280, 1, { x: edge + pull, y: 0 }).x;
    assert.ok(shown > last && shown < edge + pull, `resists at ${pull}: ${shown}`);
    assert.ok(shown - edge < 280, "never a whole frame past the edge");
    last = shown;
  }
  // The same on the other side and on the axis with no slack.
  assert.ok(dragPan(photo, 280, 1, { x: -edge - 50, y: 0 }).x < -edge);
  const vertical = dragPan(photo, 280, 1, { x: 0, y: 30 }).y;
  assert.ok(vertical > 0 && vertical < 30, "the axis with no slack still gives a little");
});

test("a grab never jumps: caught mid-spring past an edge, the drag resumes from what is shown", () => {
  const photo = { width: 4000, height: 3000 };
  const edge = clampPan(photo, 280, 1, { x: 1000, y: 0 }).x;
  // Inside the frame the photo shown is the drag's origin itself.
  assert.deepEqual(grabPan(photo, 280, 1, { x: 12, y: 0 }), { x: 12, y: 0 });
  // Past the edge (a release still springing back), the origin is the pull that shows exactly that place.
  for (const shown of [{ x: edge + 8, y: 0 }, { x: -edge - 30, y: 9 }, { x: 0, y: -40 }]) {
    const origin = grabPan(photo, 280, 1, shown);
    const again = dragPan(photo, 280, 1, origin);
    assert.ok(Math.abs(again.x - shown.x) < 1e-6 && Math.abs(again.y - shown.y) < 1e-6, JSON.stringify({ shown, again }));
  }
  // The same for a pinch caught while the zoom springs back from past ×3 or below ×1.
  for (const shown of [1.6, 3.2, 0.8]) {
    const start = grabZoom(shown);
    assert.ok(Math.abs(pinchScale(start, 100, 100) - shown) < 1e-6, `zoom ${shown} resumes from ${start}`);
  }
});

test("a release lands inside the frame, further along a flick, and where she let go when she did not throw", () => {
  const photo = { width: 4000, height: 3000 };
  // Let go at rest: it stays where it is.
  assert.deepEqual(releasePan(photo, 280, 1, { x: 10, y: 0 }, { x: 0, y: 0 }), { x: 10, y: 0 });
  // Let go past the edge: it returns to the edge.
  const edge = clampPan(photo, 280, 1, { x: 1000, y: 0 }).x;
  assert.equal(releasePan(photo, 280, 1, { x: edge + 40, y: 0 }, { x: 0, y: 0 }).x, edge);
  // Thrown: it carries on the way it was thrown (projection), still inside the frame.
  const thrown = releasePan(photo, 280, 1, { x: 0, y: 0 }, { x: 0.2, y: 0 }).x;
  assert.ok(thrown > 5 && thrown <= edge, `carried along the flick: ${thrown}`);
  // The project's momentum projection (0.998, as a list's fling): zoomed ×3 so the edge is far, a 0.1 px/ms throw
  // carries about 50 px (0.99 would stop it near 10).
  const far = releasePan(photo, 280, 3, { x: 0, y: 0 }, { x: 0.1, y: 0 }).x;
  assert.ok(Math.abs(far - (0.1 * 0.998) / 0.002) < 1e-6, `a throw carries as far as 0.998 projects: ${far}`);
  assert.equal(releasePan(photo, 280, 1, { x: 0, y: 0 }, { x: 5, y: 0 }).x, edge, "a hard flick stops at the edge");
});

test("a pinch zooms 1:1 within the steps' range and resists past it", () => {
  assert.equal(ZOOM_MIN, ZOOM_STEPS[0]);
  assert.equal(ZOOM_MAX, ZOOM_STEPS[ZOOM_STEPS.length - 1]);
  assert.equal(pinchScale(1, 100, 100), 1, "fingers still: the zoom it started at");
  assert.equal(pinchScale(1, 100, 150), 1.5, "fingers spread by half: ×1.5");
  assert.equal(pinchScale(2, 200, 100), 1, "back to ×1");
  const past = pinchScale(3, 100, 150);
  assert.ok(past > ZOOM_MAX && past < 4.5, `past ×3 it resists: ${past}`);
  assert.ok(pinchScale(3, 100, 400) < ZOOM_MAX + 0.5, "never far past the largest");
  const under = pinchScale(1, 100, 50);
  assert.ok(under < ZOOM_MIN && under > 0.5, `below ×1 it resists: ${under}`);
  assert.ok(pinchScale(1, 100, 1) > ZOOM_MIN - 0.5, "never far below the smallest");
});

test("a pinch keeps the point of the photo between the fingers under them", () => {
  const start = { mid: { x: 40, y: -30 }, pan: { x: 10, y: 5 }, zoom: 1.25 };
  const moves: [{ x: number; y: number }, number][] = [[{ x: 40, y: -30 }, 2], [{ x: 70, y: 0 }, 1.25], [{ x: -20, y: 10 }, 2.8]];
  for (const [mid, zoom] of moves) {
    const pan = pinchPan(start, mid, zoom);
    // The photo point (frame pixels at ×1, from the photo's centre) under the fingers is the same before and after.
    const before = { x: (start.mid.x - start.pan.x) / start.zoom, y: (start.mid.y - start.pan.y) / start.zoom };
    const after = { x: (mid.x - pan.x) / zoom, y: (mid.y - pan.y) / zoom };
    assert.ok(Math.abs(before.x - after.x) < 1e-9 && Math.abs(before.y - after.y) < 1e-9, JSON.stringify({ before, after }));
  }
  // At the frame's centre with no movement it is the − and + buttons' scaling of the pan.
  assert.deepEqual(pinchPan({ mid: { x: 0, y: 0 }, pan: { x: 12, y: -8 }, zoom: 1 }, { x: 0, y: 0 }, 2), { x: 24, y: -16 });
});

test("a trackpad pinch (ctrl + wheel) zooms smoothly and stays within the steps' range", () => {
  assert.ok(wheelZoom(1, -10) > 1, "fingers apart: larger");
  assert.ok(wheelZoom(2, 10) < 2, "fingers together: smaller");
  assert.equal(wheelZoom(1, 0), 1);
  assert.equal(wheelZoom(1, 400), ZOOM_MIN);
  assert.equal(wheelZoom(3, -400), ZOOM_MAX);
});

test("the zoom label reads the zoom at two decimals at most", () => {
  assert.equal(zoomLabel(1), "تكبير ×1");
  assert.equal(zoomLabel(1.25), "تكبير ×1.25");
  assert.equal(zoomLabel(1.5), "تكبير ×1.5");
  assert.equal(zoomLabel(1.73456), "تكبير ×1.73");
});

test("a finger that stopped before it lifted throws nothing: only a moving release carries its speed", () => {
  assert.deepEqual(releaseVelocity({ x: 1.2, y: -0.4 }, 16), { x: 1.2, y: -0.4 }, "lifted while moving: its speed");
  assert.deepEqual(releaseVelocity({ x: 1.2, y: -0.4 }, 80), { x: 1.2, y: -0.4 }, "a slow frame is still moving");
  assert.deepEqual(releaseVelocity({ x: 1.2, y: -0.4 }, 200), { x: 0, y: 0 }, "held still, then lifted: lands where it is");
  // Two events a fraction of a millisecond apart read as an impossible speed: held to a finger's top speed, same direction.
  const wild = releaseVelocity({ x: -60, y: 80 }, 4);
  assert.ok(Math.abs(Math.hypot(wild.x, wild.y) - 8) < 1e-9, "at most 8 px per ms");
  assert.ok(Math.abs(wild.x / wild.y - -60 / 80) < 1e-9, "in the direction she threw");
});
