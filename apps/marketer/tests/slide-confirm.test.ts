import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crossedTicks, firedTicks, slideOffset, slidePhase, slideProgress, slideRelease, slideRules, slideTap } from "../../../packages/naturecare-ui/src/slide.ts";
import { SLIDE_HEIGHT, slideTrackHeight } from "../../../packages/naturecare-ui/src/trackMath.ts";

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

test("pulled back past the start, the thumb gives no more than the track's inset (it never meets the wall)", () => {
  assert.equal(slideRules.startStretch, 4);
  assert.ok(slideOffset(10000, 200) <= slideRules.startStretch);
  assert.ok(slideOffset(20, 200) > 0 && slideOffset(20, 200) < slideRules.startStretch);
  // The end keeps its own, larger give.
  assert.ok(slideOffset(-10000, 200) < -200 - slideRules.startStretch);
});

test("each tick plays once on the way out, and not again on a wobble back and forth (until she lets go)", () => {
  let fired = firedTicks(0, 0.4);
  assert.deepEqual(fired, { play: [1 / 3], highest: 1 / 3 });
  fired = firedTicks(fired.highest, 0.3);
  assert.deepEqual(fired, { play: [], highest: 1 / 3 }, "back below a fired tick is silent");
  fired = firedTicks(fired.highest, 0.4);
  assert.deepEqual(fired.play, [], "crossing it again is silent");
  fired = firedTicks(fired.highest, 0.9);
  assert.deepEqual(fired, { play: [2 / 3], highest: 2 / 3 });
  assert.deepEqual(firedTicks(0, 0.9).play, [1 / 3, 2 / 3], "a fast move plays both, in order");
});

test("without dragging, a tap arms the slide and a second tap within three seconds sends", () => {
  assert.equal(slideRules.tapWindow, 3000);
  assert.equal(slideTap(null, 1000), "arm");
  assert.equal(slideTap(1000 + slideRules.tapWindow, 2500), "send");
  assert.equal(slideTap(1000 + slideRules.tapWindow, 4001), "arm", "too late: it arms again");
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

// DS-09 (P3 of the native/Apple plan): the label is the kit's T at 15 with two lines, inside a track that clips. At the
// app's «أكبر» (×1.24) and the phone's text size at the kit's 1.25 cap, two lines no longer fit 56dp: the track grows.
test("the slide's track holds the label's two lines at the largest app and phone text sizes, and stays 56dp by default", () => {
  const twoLines = (k: number, phone: number) => 2 * Math.round(Math.round(15 * k) * 1.5) * Math.min(1.25, phone);
  assert.equal(SLIDE_HEIGHT, 56);
  assert.equal(slideTrackHeight(1, 1), 56, "the default size is unchanged");
  for (const [k, phone] of [[1, 1], [1.12, 1], [1.24, 1], [1.24, 1.25], [1.24, 2]] as const) {
    const height = slideTrackHeight(k, phone);
    assert.ok(height >= twoLines(k, phone) + 8, `text ×${k}, phone ×${phone}: ${height}dp holds ${twoLines(k, phone)}dp of label`);
  }
  assert.ok(slideTrackHeight(1.24, 1.25) > slideTrackHeight(1.24, 1), "the phone's own size counts too");
  assert.equal(slideTrackHeight(1.24, 3), slideTrackHeight(1.24, 1.25), "capped like the kit's text");
  const source = readFileSync(new URL("../../../packages/naturecare-ui/src/SlideToConfirm.tsx", import.meta.url), "utf8");
  assert.match(source, /slideTrackHeight\(/, "the component uses the rule");
});
