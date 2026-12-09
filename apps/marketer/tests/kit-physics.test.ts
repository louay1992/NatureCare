import assert from "node:assert/strict";
import test from "node:test";
import { DECELERATION, grabOrigin, isFlick, project, releaseSpring, rubberClamp, rubberband } from "../../../packages/naturecare-ui/src/physics.ts";
import { projectRelease } from "../../../packages/naturecare-ui/src/sheet.ts";
import { pressFeedback, pressTint } from "../src/design/press.ts";

// The shared physics of every gesture in the apps (plan section 2): where a finger lets go, how far past a bound a drag
// may pull, and the spring that carries the release. Pure numbers, so they are tested here without a device.

test("rubberband is zero at zero, odd, monotonic, always short of the dimension and close to the overshoot for a nudge", () => {
  assert.equal(rubberband(0, 300), 0);
  for (const x of [1, 12, 80, 300, 2000, 1e6]) {
    assert.equal(rubberband(-x, 300), -rubberband(x, 300), "sign preserved at " + x);
    assert.ok(Math.abs(rubberband(x, 300)) < 300, "below the dimension at " + x);
    assert.ok(rubberband(x, 300) < x, "always resists at " + x);
  }
  let last = 0;
  for (let x = 1; x <= 4000; x += 7) {
    const next = rubberband(x, 300);
    assert.ok(next > last, "monotonic at " + x);
    last = next;
  }
  // Apple's formula: (1 - 1 / (x * c / d + 1)) * d. For a tiny pull it moves almost as far as the finger times c.
  assert.ok(Math.abs(rubberband(0.5, 300) - 0.5 * 0.55) < 0.01);
  assert.ok(Math.abs(rubberband(100, 300) - (1 - 1 / ((100 * 0.55) / 300 + 1)) * 300) < 1e-9);
  assert.ok(rubberband(100, 300, 0.3) < rubberband(100, 300, 0.55), "a smaller constant resists more");
  assert.equal(rubberband(50, 0), 0, "nothing to stretch into: no movement past the bound");
  assert.equal(rubberband(Number.NaN, 300), 0, "a speed or offset that is not a number does not move it");
});

test("rubberClamp leaves values inside the bounds alone and resists past either bound", () => {
  for (const v of [0, 40, 99.5, 100]) assert.equal(rubberClamp(v, 0, 100, 200), v);
  assert.equal(rubberClamp(130, 0, 100, 200), 100 + rubberband(30, 200));
  assert.equal(rubberClamp(-30, 0, 100, 200), 0 - rubberband(30, 200));
  assert.ok(rubberClamp(1e6, 0, 100, 200) < 300, "never travels more than one dimension past the bound");
});

test("project carries a release on by v·r/(1−r) and matches the sheets' own projection", () => {
  assert.equal(DECELERATION.normal, 0.998);
  assert.equal(DECELERATION.fast, 0.99);
  for (const v of [-2, -0.4, 0, 0.3, 1.7]) {
    for (const rate of [DECELERATION.normal, DECELERATION.fast]) {
      assert.ok(Math.abs(project(120, v, rate) - (120 + (v * rate) / (1 - rate))) < 1e-9, `v ${v} rate ${rate}`);
    }
    assert.equal(project(120, v), projectRelease(120, v), "the default rate is the page's (0.998)");
  }
  assert.equal(project(50, Number.NaN), 50, "no speed, no travel");
});

test("isFlick separates a throw from a slow drag in either direction", () => {
  assert.equal(isFlick(0.29), false);
  assert.equal(isFlick(0.3), true);
  assert.equal(isFlick(-0.8), true);
  assert.equal(isFlick(0.5, 0.6), false);
  assert.equal(isFlick(Number.NaN), false);
});

test("grabOrigin keeps the value where it is on grab: no jump when the finger lands mid-motion", () => {
  for (const [now, dx] of [[37.5, 0], [37.5, 4], [-120, -18], [0, 260]] as const) {
    const origin = grabOrigin(now, dx);
    assert.equal(origin + dx, now);
  }
});

test("releaseSpring is critically damped, bounces a little only after a flick, and hands the speed over in px/s", () => {
  const slow = releaseSpring(0.1);
  assert.equal(slow.dampingRatio, 1);
  assert.equal(slow.velocity, 100);
  assert.ok(slow.duration > 0);
  const flick = releaseSpring(-1.2);
  assert.equal(flick.dampingRatio, 0.8, "a flick lands with a little life");
  assert.equal(flick.velocity, -1200);
  assert.equal(releaseSpring(1.2, { flick: false }).dampingRatio, 1, "the caller can keep a flick critically damped");
  assert.equal(releaseSpring(0.05, { flick: true }).dampingRatio, 0.8);
  assert.equal(releaseSpring(0.2, { duration: 420 }).duration, 420);
  assert.equal(releaseSpring(Number.NaN).velocity, 0, "no speed is handed over when the speed is not a number");
});

test("pressFeedback answers on pressIn: dim and shrink, no movement under reduced motion, nothing at rest", () => {
  assert.equal(pressFeedback(false), null);
  assert.deepEqual(pressFeedback(true), { opacity: 0.8, transform: [{ scale: 0.97 }] });
  assert.deepEqual(pressFeedback(true, { reduced: true }), { opacity: 0.8 });
  assert.deepEqual(pressFeedback(true, { opacity: 0.6, scale: 0.95 }), { opacity: 0.6, transform: [{ scale: 0.95 }] });
  assert.equal(pressTint(false, "#ecf0e5"), null);
  assert.deepEqual(pressTint(true, "#ecf0e5"), { backgroundColor: "#ecf0e5" });
});
