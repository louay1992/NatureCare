import { test } from "node:test";
import assert from "node:assert/strict";
import { projectRelease, sheetDrag, sheetExit, sheetRelease, sheetRules, sheetSnap } from "../../../packages/naturecare-ui/src/sheet.ts";
import { releaseVelocity, type PointerSample } from "../../../packages/naturecare-ui/src/toss.ts";

// What letting go of a draggable sheet does (7 December 2026). A release is judged by where it would carry the sheet,
// not by where the finger stopped: a short flick down closes, a slow drag must pass half the panel, and a drag that ends
// moving back up stays open however far it went. Offsets are the sheet's translateY in dp (0 is fully open, larger is
// further down) and velocities are dp per ms, as PanResponder reports them.
//
// What these tests cannot reach: the place picker's way-back spring (seeded with the release velocity) is React Native
// Animated with no pure seam, so its units (velocity × 1000, dp per second) and its feel stay with the manual check on
// a device. The close by gesture is planned here (sheetExit) and only played there.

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

// ---------------------------------------------------------------------------------------------- the finger's speed
// The place picker decides with releaseVelocity (toss.ts) over the finger's own samples, in dp per ms, never with
// PanResponder's `vy`: that comes from the last two moves only and is not updated when the finger lifts.

/** Samples of a drag down the screen: `moves` as [ms, dp] pairs. */
const trail = (moves: [number, number][]): PointerSample[] => moves.map(([t, y]) => ({ t, x: 0, y }));
const fingerSpeed = (samples: PointerSample[], now: number) => releaseVelocity(samples, now).y / 1000;

test("a drag that stops before the finger lifts lets go with no speed, and rests where it stopped", () => {
  // 150 dp at about 1.2 dp/ms, then a full second still (iOS sends no moves meanwhile), then the lift.
  const moves: [number, number][] = [];
  for (let t = 0; t <= 125; t += 8) moves.push([t, Math.min(150, t * 1.2)]);
  const samples = trail(moves);
  const speed = fingerSpeed(samples, 125 + 1000);
  assert.equal(speed, 0);
  assert.equal(sheetRelease({ offset: 150, velocity: speed, height: 740 }), "stay");
});

test("a slow drag whose last move is a jitter is judged by its real speed, not the jitter's", () => {
  // 200 dp over two seconds (0.1 dp/ms), the last move a 3 dp jump in 8 ms (0.375 dp/ms on its own).
  const moves: [number, number][] = [];
  for (let t = 0; t <= 1960; t += 40) moves.push([t, t * 0.1]);
  moves.push([1968, 196 + 3]);
  const speed = fingerSpeed(trail(moves), 1970);
  assert.ok(speed > 0 && speed < 0.2, `averaged over the last moments (${speed})`);
  assert.equal(sheetRelease({ offset: 199, velocity: speed, height: 740 }), "stay");
});

test("a quick flick still closes from a short pull", () => {
  const speed = fingerSpeed(trail([[0, 0], [16, 20], [32, 40], [48, 60]]), 52);
  assert.ok(speed > 1, `a flick is fast (${speed})`);
  assert.equal(sheetRelease({ offset: 60, velocity: speed, height: 740 }), "close");
});

// ------------------------------------------------------------------------------------------- catching the sheet

test("a sheet caught on its way back follows the finger from where it was caught", () => {
  // Let go at 250 dp, it springs back; caught at 150 dp and pulled 10 dp further: 160, not 10.
  assert.deepEqual(sheetDrag({ grabbed: 150, dy: 10 }), { offset: 160, translate: 160 });
  assert.deepEqual(sheetDrag({ grabbed: 150, dy: -40 }), { offset: 110, translate: 110 });
  assert.deepEqual(sheetDrag({ grabbed: 0, dy: 80 }), { offset: 80, translate: 80 });
});

test("above the open position the sheet gives a fifth of the pull; the release counts from the open position", () => {
  assert.equal(sheetRules.give, 0.2);
  const up = sheetDrag({ grabbed: 0, dy: -50 });
  assert.equal(up.offset, -50);
  assert.ok(Math.abs(up.translate - -10) < 1e-9);
  // Caught in the give (a little above open) and pulled down: the give is where it was, the pull counts from there.
  assert.deepEqual(sheetDrag({ grabbed: -4, dy: 30 }), { offset: 26, translate: 26 });
});

// ------------------------------------------------------------------------------------------- leaving by gesture

/** The panel's speed (dp per ms) at a moment `x` (0..1) of an exit, from p(x) = start·x + (1 − start)·x². */
const exitSpeed = (exit: { duration: number; start: number }, remaining: number, x: number) =>
  ((exit.start + 2 * (1 - exit.start) * x) * remaining) / exit.duration;

test("a sheet let go to close leaves at the finger's speed, with no jump", () => {
  for (const [offset, velocity] of [[150, 1.2], [400, 0.1], [60, 3], [500, 0.6]] as const) {
    const exit = sheetExit({ offset, velocity, height: 740 });
    const remaining = 740 - offset;
    assert.ok(Math.abs(exitSpeed(exit, remaining, 0) - velocity) < 1e-9, `starts at the finger's ${velocity} dp/ms (offset ${offset})`);
    assert.ok(exit.start >= 0 && exit.start <= 1, "never slows down on the way out");
  }
});

test("a hard flick leaves sooner than a slow pull; the slowest exit is capped", () => {
  const slow = sheetExit({ offset: 400, velocity: 0.05, height: 740 });
  const flick = sheetExit({ offset: 80, velocity: 3, height: 740 });
  assert.equal(slow.duration, sheetRules.exitSlowest);
  assert.ok(flick.duration < slow.duration - 30, `flick ${flick.duration} ms, slow ${slow.duration} ms`);
  // Fast enough to cover the rest in less than the cap: it simply carries on at her speed.
  assert.equal(flick.start, 1);
  assert.ok(Math.abs(flick.duration - 660 / 3) < 1e-9);
});

test("a release with no speed, or moving up, leaves from rest; one already off the panel leaves at once", () => {
  assert.deepEqual(sheetExit({ offset: 500, velocity: 0, height: 740 }), { duration: sheetRules.exitSlowest, start: 0 });
  assert.deepEqual(sheetExit({ offset: 650, velocity: -0.1, height: 740 }), { duration: sheetRules.exitSlowest, start: 0 });
  assert.deepEqual(sheetExit({ offset: 500, velocity: Number.NaN, height: 740 }), { duration: sheetRules.exitSlowest, start: 0 });
  assert.equal(sheetExit({ offset: 740, velocity: 1, height: 740 }).duration, 0);
});

test("even the hardest flick over a sliver takes a frame", () => {
  const exit = sheetExit({ offset: 735, velocity: 3.2, height: 740 });
  assert.ok(exit.duration >= 16);
  assert.ok(exit.start <= 1);
});
