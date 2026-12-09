// P3 of the native/Apple plan (8 December 2026): the gestures and the kit's gesture parts. The rules are pure
// (sheetDrag.ts and trackMath.ts in the kit, zoomMath.ts in the shop) and tested here without a device; the components
// that play them are pinned by their source where a rule lives in the wiring (who claims the touch, which spring).
import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { SHEET_GIVE, claimsSheetDrag, exitBezier, fingerTrail, grabbedOffset, pullSpeed, sheetLeave, sheetLetGo, sheetPull } from "../../../packages/naturecare-ui/src/sheetDrag.ts";
import { rangeThumbHit, tooltipOrigin } from "../../../packages/naturecare-ui/src/trackMath.ts";
import { PANORAMA, ZOOM, pagerStep, pagerTrack, panAxis, panRest, panoramaGlide, panoramaPitch, pinchScale, restScale, zoomBounds } from "../src/live/storefront/zoomMath.ts";

const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
const near = (a: number, b: number, eps = 1e-6) => Math.abs(a - b) <= eps;

// ---------------------------------------------------------------------------------------------------- the sheet's handle

test("the handle claims only a clearly vertical move past the slop, so taps on ✕ and the title stay theirs", () => {
  assert.equal(claimsSheetDrag(0, 4), false, "under the slop");
  assert.equal(claimsSheetDrag(2, 8), true);
  assert.equal(claimsSheetDrag(9, 8), false, "more sideways than down");
  assert.equal(claimsSheetDrag(0, -10), true, "up too: the rubber band answers it");
});

test("below the open position the panel follows the finger one to one; above it gives and never passes SHEET_GIVE", () => {
  assert.deepEqual(sheetPull({ grabbed: 0, dy: 120 }), { offset: 120, translate: 120 });
  const small = sheetPull({ grabbed: 0, dy: -4 }).translate;
  assert.ok(small < 0 && small > -4, `a small pull up gives a little (${small})`);
  const big = sheetPull({ grabbed: 0, dy: -600 }).translate;
  assert.ok(big > -SHEET_GIVE, `never past the give (${big})`);
  assert.ok(sheetPull({ grabbed: 0, dy: -200 }).translate < sheetPull({ grabbed: 0, dy: -100 }).translate, "the further, the more it shows");
});

test("a panel caught mid-flight is grabbed where it is drawn: no jump, above or below the open position", () => {
  for (const drawn of [150, 12, 0, -3, -20, -40]) {
    const grabbed = grabbedOffset(drawn);
    assert.ok(near(sheetPull({ grabbed, dy: 0 }).translate, drawn, 1e-6), `drawn at ${drawn}, grabbed at ${grabbed}`);
  }
});

test("the way back starts at the panel's own speed: the finger's below, the rubber band's share above", () => {
  assert.equal(pullSpeed(80, -0.6), -0.6);
  const above = pullSpeed(-30, -0.6);
  assert.ok(above < 0 && above > -0.6 * 0.55, `slower than the finger above the open position (${above})`);
  assert.equal(pullSpeed(10, Number.NaN), 0);
});

test("letting go: a slow small drag stays, a fast short flick dismisses, a pull up never dismisses", () => {
  assert.equal(sheetLetGo({ offset: 60, velocity: 0.05, height: 600 }), "stay");
  assert.equal(sheetLetGo({ offset: 40, velocity: 1.2, height: 600 }), "dismiss");
  assert.equal(sheetLetGo({ offset: 320, velocity: 0, height: 600 }), "dismiss", "past half the panel");
  assert.equal(sheetLetGo({ offset: 320, velocity: -1.5, height: 600 }), "stay", "pushed back up");
  assert.equal(sheetLetGo({ offset: -30, velocity: -2, height: 600 }), "stay");
  assert.equal(sheetLetGo({ offset: -5, velocity: 0, height: 600 }), "stay");
  assert.equal(sheetLetGo({ offset: 500, velocity: 2, height: 0 }), "stay", "a panel not measured never closes by itself");
});

test("a sheet let go to close leaves at the finger's speed: the bezier is sheetExit's curve exactly", () => {
  const [x1, y1, x2, y2] = exitBezier(0.4);
  // The cubic with these points traces x(t) = t and y(t) = 0.4t + 0.6t².
  const at = (t: number) => {
    const u = 1 - t;
    return { x: 3 * u * u * t * x1 + 3 * u * t * t * x2 + t ** 3, y: 3 * u * u * t * y1 + 3 * u * t * t * y2 + t ** 3 };
  };
  for (const t of [0.1, 0.35, 0.5, 0.8]) {
    const p = at(t);
    assert.ok(near(p.x, t, 1e-9) && near(p.y, 0.4 * t + 0.6 * t * t, 1e-9), `t ${t}`);
  }
  const fast = sheetLeave({ offset: 100, velocity: 3, height: 600 });
  const slow = sheetLeave({ offset: 100, velocity: 0.2, height: 600 });
  assert.ok(fast.duration < slow.duration, "a hard flick goes sooner than a slow pull");
});

test("the finger's speed comes from its last moments, and is zero when it stopped before letting go", () => {
  const trail = fingerTrail();
  for (let t = 0; t <= 80; t += 16) trail.note(t, 0, t * 0.8);
  assert.ok(near(trail.velocity(80).y, 0.8, 1e-9));
  assert.deepEqual(trail.velocity(80 + 200), { x: 0, y: 0 }, "a finger that rested before lifting throws nothing");
  trail.reset();
  assert.deepEqual(trail.velocity(0), { x: 0, y: 0 });
});

test("the Sheet claims its handle on a move, and on the touch start only while it springs home (caught where it is), is off while busy, closing or typing, and adds its drag to the panel", () => {
  const controls = read("../src/live/storefront/controls.tsx");
  const sheet = controls.slice(controls.indexOf("export function Sheet("));
  assert.match(sheet, /onMoveShouldSetPanResponder: \(_, g\) => [^\n]*claimsSheetDrag\(g\.dx, g\.dy\)/);
  // A tap on ✕ or the title stays theirs at rest; a touch during the way home stops the panel (apple-gestures.cjs).
  assert.match(sheet, /const catchable = \(\) => moving\.current && !\(busyRef\.current/);
  assert.match(sheet, /onStartShouldSetPanResponderCapture: catchable/);
  assert.doesNotMatch(sheet, /onStartShouldSetPanResponder(Capture)?: \(\) => true/);
  assert.match(sheet, /busyRef\.current \|\| closing\.current \|\| keyboardRef\.current/);
  assert.match(sheet, /translateY: \(1 - progress\.get\(\)\) \* 36 \+ drag\.get\(\)/);
  assert.match(sheet, /closeLatest\.current\(false, "close", \{ offset, velocity \}\)/, "a dismiss by the handle goes through holdClose and busy");
  assert.match(sheet, /withSpring\(0, springRelease\(/, "the way back is the release spring");
  assert.match(controls, /sheet: \{[^}]*borderCurve: "continuous"/);
});

test("the place picker comes home critically damped with its own speed and gives with the rubber band above", () => {
  const picker = read("../../../packages/naturecare-ui/src/PlacePicker.tsx");
  assert.doesNotMatch(picker, /bounciness/);
  assert.match(picker, /sheetPull\(/);
  assert.match(picker, /damping: 2 \* Math\.sqrt\(HOME_STIFFNESS\)/);
});

// ---------------------------------------------------------------------------------------------------- the media

test("zoom bounds are half the extra size; a pinch past min or max gives with the rubber band and rests inside", () => {
  assert.deepEqual(zoomBounds(1, { width: 400, height: 600 }), { x: 0, y: 0 });
  assert.deepEqual(zoomBounds(2, { width: 400, height: 600 }), { x: 200, y: 300 });
  assert.equal(pinchScale(2), 2);
  const over = pinchScale(6);
  assert.ok(over > ZOOM.max && over < ZOOM.max + ZOOM.give, `past the max it gives (${over})`);
  const under = pinchScale(0.4);
  assert.ok(under < ZOOM.min && under > ZOOM.min - ZOOM.give, `under the min it gives (${under})`);
  assert.equal(restScale(over), ZOOM.max);
  assert.equal(restScale(under), ZOOM.min);
});

test("a pan hits a rubber band, not a wall, and a release glides by its speed and lands inside the bounds", () => {
  assert.equal(panAxis(120, 200, 400), 120);
  const past = panAxis(320, 200, 400);
  assert.ok(past > 200 && past < 320, `past the bound it gives (${past})`);
  const atOne = panAxis(60, 0, 400);
  assert.ok(atOne > 0 && atOne < 60, `at 1x it gives a little (${atOne})`);
  assert.equal(panRest(320, 0, 200), 200, "back to the edge");
  assert.ok(panRest(0, 0.2, 200) > 90, "a flick glides on");
  assert.equal(panRest(0, 5, 200), 200, "never past the edge");
});

test("a pager turns by where the release is heading: half the page slowly, a short quick flick, never past an end", () => {
  const page = { width: 360, canNext: true, canPrev: true };
  assert.equal(pagerStep({ ...page, offset: 100, velocity: 0 }), 0, "a slow short drag stays");
  assert.equal(pagerStep({ ...page, offset: 200, velocity: 0 }), 1, "past half the page");
  assert.equal(pagerStep({ ...page, offset: 40, velocity: 0.6 }), 1, "a short quick flick turns it");
  assert.equal(pagerStep({ ...page, offset: -40, velocity: -0.6 }), -1);
  assert.equal(pagerStep({ ...page, offset: 200, velocity: -0.8 }), 0, "a drag that ends moving back stays");
  assert.equal(pagerStep({ ...page, canNext: false, offset: 300, velocity: 1 }), 0, "no page there");
  assert.equal(pagerStep({ ...page, width: 0, offset: 300, velocity: 1 }), 0);
});

test("a pager's drag is one to one toward a page and gives toward an end", () => {
  assert.equal(pagerTrack(80, 360, true, true), 80);
  const end = pagerTrack(80, 360, false, true);
  assert.ok(end > 0 && end < 80, `the last page gives (${end})`);
  assert.equal(pagerTrack(-80, 360, false, true), -80);
});

test("the panorama keeps turning after she lets go, slows at iOS's rate and comes to rest; a pitch past the limit returns", () => {
  let state = { yaw: 0, pitch: panoramaPitch(2), speed: 0.004 };
  assert.ok(state.pitch > PANORAMA.pitchLimit && state.pitch < PANORAMA.pitchLimit + PANORAMA.pitchGive, "the pitch gives past its limit");
  let frames = 0, done = false;
  while (!done && frames < 2000) { const next = panoramaGlide(state, 16); done = next.done; state = next; frames++; }
  assert.ok(done, "it comes to rest");
  assert.equal(state.pitch, PANORAMA.pitchLimit);
  // The whole glide travels about speed · rate / (1 − rate), whatever the frame rate.
  const expected = (0.004 * PANORAMA.rate) / (1 - PANORAMA.rate);
  assert.ok(Math.abs(state.yaw - expected) / expected < 0.02, `travelled ${state.yaw}, expected about ${expected}`);
  let coarse = { yaw: 0, pitch: 0, speed: 0.004 };
  for (let i = 0; i < 400; i++) coarse = panoramaGlide(coarse, 33);
  assert.ok(Math.abs(coarse.yaw - state.yaw) / expected < 0.02, "the same glide at 30 frames per second");
});

// Merged with main (8 December 2026): the home's welcome carousel became the home stage (main's #272: the kit's
// HeroStage, whose drag follows the finger on the UI thread and hands its speed to the spring home), and the product's
// pager and viewer became main's product-page redesign (#264: the kit's SwipeDeck and a viewer on
// react-native-gesture-handler). Both keep their scale and position in shared values, never in React state, so the
// checks on the PanResponder pager (pagerStep, the stage's corner) moved with it; what the Apple pass asked of them is
// checked on the new parts.
test("the stage, the viewer, spin and panorama follow the finger and read reduced motion live", () => {
  const stage = read("../../../packages/naturecare-ui/src/HeroStage.tsx");
  const gallery = read("../src/live/storefront/Gallery.tsx");
  const panorama = read("../src/live/storefront/Panorama.tsx");
  const shipping = read("../src/live/storefront/ShippingParts.tsx");
  for (const [name, source] of [["Gallery", gallery], ["Panorama", panorama], ["ShippingParts", shipping]] as const) {
    assert.doesNotMatch(source, /\buseReducedMotion\b(?!Setting)/, `${name} reads reduced motion live`);
  }
  assert.match(stage, /onUpdate: \(e\) => \{ "worklet"; movedAt\.set\(Date\.now\(\)\); drag\.set\(stageDrag\(e\.translationX, count\)\); \}/, "the stage tracks the finger");
  // A finger held still before it lifts lets go with no speed (stageReleaseSpeed): Gesture Handler keeps the last
  // move's velocity through a hold, so a slow drag held and lifted read as a flick (CI, 8 December 2026).
  assert.match(stage, /const speed = stageReleaseSpeed\(e\.velocityX, Date\.now\(\) - movedAt\.get\(\)\);/, "the release speed ignores a hold");
  assert.match(stage, /stageRelease\(e\.translationX, speed, width\)/, "and decides the turn");
  assert.match(stage, /withSpring\(0, \{[^}]*velocity: speed/, "and springs home at the finger's speed");
  // With reduced motion every release lands at once (the Apple pass's rule, apple-gestures.cjs): no spring home, no
  // throw before the turn.
  assert.match(stage, /drag\.set\(reduced \? 0 : withSpring\(0,/, "with reduced motion a release lands at once");
  assert.match(stage, /if \(reduced\) scheduleOnRN\(commitDrag, by\);/, "and a turn by drag happens at once");
  assert.doesNotMatch(gallery, /setView\(/, "no React render per pinch or pan move");
  assert.match(gallery, /usePinchGesture\(/);
  assert.match(gallery, /const vx = releaseSpeed\(e\.velocityX, since\), vy = releaseSpeed\(e\.velocityY, since\);/, "the viewer's release speed ignores a hold");
  assert.match(gallery, /withSpring\(0, \{[^}]*velocity: vx/, "a page let go short springs home at the finger's speed");
  assert.match(gallery, /grab\.current = g\.dx/, "spin keeps its grab offset");
  assert.match(panorama, /panoramaGlide\(/);
  assert.match(panorama, /grab\.current = \{ dx: g\.dx, dy: g\.dy \}/);
});

// ---------------------------------------------------------------------------------------------------- the kit's parts

test("the amount slider keeps the thumb where it is when the grab lands on it, and jumps for a touch elsewhere", () => {
  // 300 wide, 28 thumb: at ratio 0 the thumb is at the right end (272–300), at 1 at the left (0–28).
  assert.equal(rangeThumbHit(285, 300, 0, 28), true);
  assert.equal(rangeThumbHit(150, 300, 0, 28), false);
  assert.equal(rangeThumbHit(10, 300, 1, 28), true);
  assert.equal(rangeThumbHit(150, 300, 0.5, 28), true);
  assert.equal(rangeThumbHit(150, 20, 0.5, 28), false, "not laid out");
  const slider = read("../../../packages/naturecare-ui/src/RangeSlider.tsx");
  assert.match(slider, /rangeThumbHit\(/);
  assert.match(slider, /boxShadow: kitShadow\.knob/);
  assert.doesNotMatch(slider, /shadowOpacity|elevation:/);
});

test("the swipe to confirm hands its own speed back on the way home, critically damped, and plays haptics through the app", () => {
  const swipe = read("../../../packages/naturecare-ui/src/SwipeConfirm.tsx");
  assert.match(swipe, /withSpring\(0, \{ duration: 400, dampingRatio: 1, velocity: v \}\)/);
  assert.doesNotMatch(swipe, /velocity: -v/);
  assert.match(swipe, /onHaptic\?: HapticHandler/);
});

test("the tooltip grows from its arrow's tip and has continuous corners", () => {
  const tip = read("../../../packages/naturecare-ui/src/Tooltip.tsx");
  // The origin is the arrow's tip (6dp into the 12dp arrow), at the bubble's top when it sits below the target and at
  // its bottom when above, in whole pixels: RN parses "12px" but not an exponent such as "1e-7px".
  assert.equal(tooltipOrigin(30, true), "36px 0%");
  assert.equal(tooltipOrigin(30, false), "36px 100%");
  assert.equal(tooltipOrigin(-6 + 1e-7, true), "0px 0%");
  assert.equal(tooltipOrigin(12.6, false), "19px 100%");
  assert.equal(tooltipOrigin(Number.NaN, true), "50% 0%", "not laid out: the bubble's middle");
  assert.match(tip, /transformOrigin: tooltipOrigin\(arrowLeft, below\)/);
  assert.match(tip, /borderCurve: "continuous"/);
});
