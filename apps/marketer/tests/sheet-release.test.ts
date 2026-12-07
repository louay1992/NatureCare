import { test } from "node:test";
import assert from "node:assert/strict";
import { projectRelease, sheetRelease, sheetRules, sheetSnap } from "../../../packages/naturecare-ui/src/sheet.ts";

// What letting go of a draggable sheet does (7 December 2026). A release is judged by where it would carry the sheet,
// not by where the finger stopped: a short flick down closes, a slow drag must pass half the panel, and a drag that ends
// moving back up stays open however far it went. Offsets are the sheet's translateY in dp (0 is fully open, larger is
// further down) and velocities are dp per ms, as PanResponder reports them.
//
// What these tests cannot reach: the place picker's springs (the way back seeded with the release velocity, and the
// close by gesture leaving at the finger's speed) are React Native Animated with no pure seam, so their units
// (velocity × 1000, dp per second) and their feel stay with the manual check on a device.

test("a release with no speed lands where the finger stopped", () => {
  assert.equal(projectRelease(0, 0), 0);
  assert.equal(projectRelease(100, 0), 100);
});

test("speed carries the release on, as iOS decelerates a scroll (about 499 dp for each dp per ms)", () => {
  assert.equal(sheetRules.deceleration, 0.998);
  assert.ok(Math.abs(projectRelease(0, 1) - 499) < 1e-6, `one dp per ms projects about 499 dp (${projectRelease(0, 1)})`);
  assert.ok(projectRelease(200, -0.5) < 200, "moving up projects up");
  assert.ok(Math.abs(projectRelease(200, -0.5) - (200 - 249.5)) < 1e-6);
});

test("a speed that is not a number does not move the release", () => {
  assert.equal(projectRelease(120, Number.NaN), 120);
  assert.equal(projectRelease(120, Number.POSITIVE_INFINITY), 120);
});

test("a slow drag closes only past half the panel (110 dp no longer closes a 700 dp sheet)", () => {
  assert.equal(sheetRules.closeShare, 0.5);
  assert.equal(sheetRelease({ offset: 110, velocity: 0, height: 700 }), "stay");
  assert.equal(sheetRelease({ offset: 340, velocity: 0, height: 700 }), "stay");
  assert.equal(sheetRelease({ offset: 360, velocity: 0, height: 700 }), "close");
});

test("exactly half with no speed stays: a sheet never closes on a tie", () => {
  assert.equal(sheetRelease({ offset: 350, velocity: 0, height: 700 }), "stay");
});

test("a short quick flick down closes; a short gentle one does not", () => {
  // 40 + 0.9 × 499 ≈ 489 dp, past half of 700.
  assert.equal(sheetRelease({ offset: 40, velocity: 0.9, height: 700 }), "close");
  // 20 + 0.5 × 499 ≈ 270 dp, short of half.
  assert.equal(sheetRelease({ offset: 20, velocity: 0.5, height: 700 }), "stay");
  // A little speed tips a drag that is just short of half.
  assert.equal(sheetRelease({ offset: 340, velocity: 0.05, height: 700 }), "close");
});

test("a drag past half that ends moving up stays open; one deep down with a slight upward drift still closes", () => {
  assert.equal(sheetRelease({ offset: 400, velocity: -0.6, height: 700 }), "stay");
  assert.equal(sheetRelease({ offset: 650, velocity: -0.1, height: 700 }), "close");
});

test("a sheet not measured yet never closes by itself", () => {
  assert.equal(sheetRelease({ offset: 500, velocity: 3, height: 0 }), "stay");
  assert.equal(sheetRelease({ offset: 500, velocity: 3, height: Number.NaN }), "stay");
  assert.equal(sheetRelease({ offset: 500, velocity: 3, height: -10 }), "stay");
});

test("with detents, the release goes to the snap nearest where it would carry the sheet", () => {
  const snaps = [0, 300, 700];
  assert.equal(sheetSnap({ offset: 250, velocity: 0, snaps }), 300);
  assert.equal(sheetSnap({ offset: 250, velocity: 1, snaps }), 700);
  assert.equal(sheetSnap({ offset: 500, velocity: -1.5, snaps }), 0);
  assert.equal(sheetSnap({ offset: 120, velocity: 0, snaps }), 0);
});

test("a projection past either end goes to the end snap", () => {
  const snaps = [0, 300, 700];
  assert.equal(sheetSnap({ offset: 650, velocity: 4, snaps }), 700);
  assert.equal(sheetSnap({ offset: 50, velocity: -4, snaps }), 0);
});

test("on a tie the snap the motion is heading toward wins; with no motion, the more open one", () => {
  const snaps = [0, 300];
  assert.equal(sheetSnap({ offset: 150, velocity: 0, snaps }), 0);
  // 100 + 0.1 × 499 ≈ 150: a tie, moving down.
  assert.equal(sheetSnap({ offset: 100.1, velocity: 0.1, snaps }), 300);
  // 200 − 0.1 × 499 ≈ 150: a tie, moving up.
  assert.equal(sheetSnap({ offset: 199.9, velocity: -0.1, snaps }), 0);
});

test("snaps may come in any order", () => {
  assert.equal(sheetSnap({ offset: 250, velocity: 0, snaps: [700, 0, 300] }), 300);
  assert.equal(sheetSnap({ offset: 250, velocity: 1, snaps: [300, 700, 0] }), 700);
  assert.equal(sheetSnap({ offset: 500, velocity: -1.5, snaps: [700, 300, 0] }), 0);
});

test("no snaps leave the sheet where it is", () => {
  assert.equal(sheetSnap({ offset: 250, velocity: 1, snaps: [] }), 250);
});

test("a sheet with no detents lets go exactly as sheetSnap would between open and gone", () => {
  for (const offset of [0, 40, 110, 200, 349, 350, 351, 500, 700])
    for (const velocity of [-2, -0.6, -0.1, 0, 0.05, 0.5, 0.9, 3]) {
      const snapped = sheetSnap({ offset, velocity, snaps: [0, 700] }) === 700 ? "close" : "stay";
      assert.equal(sheetRelease({ offset, velocity, height: 700 }), snapped, `offset ${offset}, velocity ${velocity}`);
    }
});
