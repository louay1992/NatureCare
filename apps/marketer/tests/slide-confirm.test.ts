import { test } from "node:test";
import assert from "node:assert/strict";
import { crossedTicks, slideOffset, slidePhase, slideProgress, slideRelease, slideRules } from "../../../packages/naturecare-ui/src/slide.ts";

// Right to left: the thumb starts on the right and travels left, so moving towards the end is a negative dx.

test("the thumb follows the finger one to one inside the track", () => {
  assert.equal(slideOffset(0, 200), 0);
  assert.equal(slideOffset(-100, 200), -100);
  assert.equal(slideOffset(-200, 200), -200);
});

test("past either end the thumb resists, and never stretches more than a few dp", () => {
  const back = slideOffset(30, 200);
  assert.ok(back > 0 && back < 15, `a pull back past the start moves a fraction (${back})`);
  const beyond = slideOffset(-260, 200);
  assert.ok(beyond < -200 && beyond > -200 - slideRules.stretch, `past the end it gives a little (${beyond})`);
  assert.ok(slideOffset(-10000, 200) >= -200 - slideRules.stretch, "never more than the stretch");
  assert.ok(slideOffset(10000, 200) <= slideRules.stretch);
  assert.ok(slideOffset(-230, 200) > slideOffset(-260, 200), "the further, the more it gives");
});

test("progress is the share of the travel covered, clamped", () => {
  assert.equal(slideProgress(-100, 200), 0.5);
  assert.equal(slideProgress(-210, 200), 1);
  assert.equal(slideProgress(8, 200), 0);
  assert.equal(slideProgress(-10, 0), 0, "a track not laid out yet has no progress");
});

test("the slide arms near the end and disarms only a little below, so it does not flicker on the line", () => {
  assert.equal(slidePhase(0.81, false), "idle");
  assert.equal(slidePhase(slideRules.arm, false), "armed");
  assert.equal(slidePhase(0.8, true), "armed", "a small slip back keeps it armed");
  assert.equal(slidePhase(0.77, true), "idle");
});

test("letting go sends when armed, or after a fast fling past the fling line; otherwise it springs back", () => {
  assert.equal(slideRelease({ progress: 0.85, velocity: 0 }), "send");
  assert.equal(slideRelease({ progress: 0.65, velocity: 0.8 }), "send", "a quick flick towards the end counts");
  assert.equal(slideRelease({ progress: 0.65, velocity: 0.1 }), "return", "a slow release short of the end returns");
  assert.equal(slideRelease({ progress: 0.4, velocity: 2 }), "return", "a flick that starts too early returns");
  assert.equal(slideRelease({ progress: 0.9, velocity: -1.2 }), "return", "flinging back towards the start cancels");
  assert.equal(slideRelease({ progress: 1, velocity: -0.2 }), "send");
});

test("light ticks mark a third and two thirds of the way, in the order they are crossed", () => {
  assert.deepEqual(crossedTicks(0.2, 0.4), [1 / 3]);
  assert.deepEqual(crossedTicks(0.2, 0.7), [1 / 3, 2 / 3]);
  assert.deepEqual(crossedTicks(0.7, 0.2), [2 / 3, 1 / 3]);
  assert.deepEqual(crossedTicks(0.4, 0.5), []);
  assert.deepEqual(crossedTicks(1 / 3, 0.5), [], "starting on a tick does not cross it again");
});

test("the chevron turns into the send glyph past the morph line, before the slide arms", () => {
  assert.ok(slideRules.morph < slideRules.arm);
  assert.ok(slideRules.fling < slideRules.arm);
  assert.ok(slideRules.disarm < slideRules.arm);
});
