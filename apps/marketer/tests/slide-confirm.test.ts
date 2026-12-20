import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { crossedTicks, firedTicks, liftOffDx, slideGrab, slideOffset, slidePhase, slideProgress, slideRelease, slideRules, slideTap } from "../../../packages/naturecare-ui/src/slide.ts";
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

// Letting go is decided where the finger left the screen. Android delivers the last move only when the app's main
// thread gets to it, so on a slow or busy phone that move can lag well behind the finger: a slide all the way into the
// dock must not spring home because the last move it saw stopped short of the arm line.
test("the lift-off point counts beyond the last move", () => {
  const travel = 300;
  // The finger was grabbed at x=356 and lifted at x=56 (the dock); the last move seen was at x=136 (73%).
  const dx = liftOffDx(-220, 56, 356);
  assert.equal(dx, -300);
  assert.equal(slideRelease({ progress: slideProgress(slideOffset(dx, travel), travel), velocity: 0.43 }), "send");
  assert.equal(slideRelease({ progress: slideProgress(slideOffset(-220, travel), travel), velocity: 0.43 }), "return",
    "on the last move alone it would have sprung home");
  // A slide back towards the start counts where it was lifted too.
  assert.equal(liftOffDx(-280, 200, 356), -156);
});

test("without a lift-off point the last move decides", () => {
  assert.equal(liftOffDx(-220, undefined, 356), -220);
  assert.equal(liftOffDx(-220, Number.NaN, 356), -220);
  assert.equal(liftOffDx(-220, 56, undefined), -220);
});

// The grab measures where the thumb is (an asynchronous read of the native value, so a thumb caught mid-spring starts
// from where it is). A slide let go before that answer arrives is decided once it arrives, never as "no progress".
test("a release before the grab is measured is decided when the measure arrives", () => {
  const grab = slideGrab<{ dx: number }>();
  const id = grab.grab();
  assert.equal(grab.ready, false);
  assert.equal(grab.letGo({ dx: -300 }), null, "held until the thumb's position is known");
  assert.deepEqual(grab.measured(id), { dx: -300 }, "the held release is handed back with the measure");
  assert.equal(grab.ready, true);
});

test("a release after the grab is measured is decided at once", () => {
  const grab = slideGrab<{ dx: number }>();
  const id = grab.grab();
  assert.equal(grab.measured(id), null);
  assert.equal(grab.ready, true);
  assert.deepEqual(grab.letGo({ dx: -120 }), { dx: -120 });
  assert.equal(grab.letGo({ dx: -10 }), null, "one release per grab");
});

test("a stale measure from an earlier grab, or one after a cancel, decides nothing", () => {
  const grab = slideGrab<{ dx: number }>();
  const first = grab.grab();
  const second = grab.grab();
  assert.equal(grab.isCurrent(first), false);
  assert.equal(grab.measured(first), null);
  assert.equal(grab.ready, false, "the earlier grab's measure does not make the new one ready");
  grab.letGo({ dx: -300 });
  grab.drop();
  assert.equal(grab.measured(second), null, "a cancelled touch sends nothing");
});
