// The entrance of whatever she must read or press (packages/naturecare-ui/src/Landing.tsx). On Android 15 a result's
// entrance lost its end and the message stayed invisible in its own room (supervisor journey, 22 December 2026): this
// one ends readable whatever happens to its animation, and never stands between her finger and a button.
import assert from "node:assert/strict";
import { mock, test, type TestContext } from "node:test";
import { rig, type Element } from "./fixtures/componentRig.ts";

const clock = (t: TestContext) => { mock.timers.enable({ apis: ["setTimeout"] }); t.after(() => mock.timers.reset()); };
const button = { type: "Button", props: { title: "إعادة المحاولة" } };
const rest = { opacity: 1, transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] };

test("it starts hidden, plays once on the native driver, and is wholly there when the animation ends", (t) => {
  clock(t);
  const r = rig();
  const at = r.mount("Landing", { from: "below", ms: 240, children: button });
  assert.equal(at.style().opacity, 0);
  assert.deepEqual(at.style().transform, [{ translateX: 0 }, { translateY: 20 }, { scale: 1 }]);
  assert.deepEqual([r.runs.length, r.runs[0].duration, r.runs[0].toValue], [1, 240, 1]);
  r.runs[0].end(true);
  assert.deepEqual(at.style(), rest);
});

test("an animation that never reports: readable soon after its time, delay included", (t) => {
  clock(t);
  const at = rig().mount("Landing", { ms: 240, delay: 60, children: button });
  mock.timers.tick(240 + 60 + 179);
  assert.equal(at.style().opacity, 0, "it does not cut a slow animation short");
  mock.timers.tick(1);
  assert.equal(at.style().opacity, 1);
});

test("an animation cut short lands at once", (t) => {
  clock(t);
  const r = rig();
  const at = r.mount("Landing", { from: "left", children: button });
  r.runs[0].end(false);
  assert.deepEqual(at.style(), rest);
});

test("reduced motion: in place from the first frame; switched on half way, it lands at once", (t) => {
  clock(t);
  const still = rig({ reduced: true });
  assert.equal(still.mount("Landing", { from: "below", children: button }).style().opacity, undefined);
  assert.equal(still.runs.length, 0);
  const r = rig();
  const at = r.mount("Landing", { from: "below", children: button });
  at.reduceMotion(true);
  assert.deepEqual(at.style(), rest);
  assert.equal(r.runs[0].stopped, true);
});

test("a fade that explains a change stays under reduced motion, without its movement, and lands too", (t) => {
  clock(t);
  const r = rig({ reduced: true });
  const at = r.mount("Landing", { from: "below", gentle: true, children: button });
  assert.equal(at.style().opacity, 0);
  assert.equal(at.style().transform, undefined);
  mock.timers.tick(360);
  assert.equal(at.style().opacity, 1);
});

test("leaving before the end stops the animation and touches nothing; coming back plays and lands again", (t) => {
  clock(t);
  const r = rig();
  const first = r.mount("Landing", { children: button });
  first.leave();
  assert.equal(r.runs[0].stopped, true);
  const again = r.mount("Landing", { children: button });
  assert.equal(r.runs.length, 2);
  mock.timers.tick(360);
  assert.equal(again.style().opacity, 1);
});

test("a new render half way, with other values, neither replays the entrance nor leaves it hidden", (t) => {
  clock(t);
  const r = rig();
  const at = r.mount("Landing", { from: "below", ms: 200, children: button });
  at.update({ from: "above", ms: 900, play: false, children: button });
  assert.equal(r.runs.length, 1);
  mock.timers.tick(380);
  assert.deepEqual(at.style(), rest);
});

test("play off: simply there, and turning it on later does not hide what she is reading", (t) => {
  clock(t);
  const r = rig();
  const at = r.mount("Landing", { play: false, children: button });
  assert.equal(at.style().opacity, undefined);
  at.update({ play: true, children: button });
  assert.equal(at.style().opacity, undefined);
  assert.equal(r.runs.length, 0);
});

test("a button inside takes her press from the first frame, and is the same button after it lands", (t) => {
  clock(t);
  const r = rig();
  const at = r.mount("Landing", { from: "below", testID: "result", children: button });
  const entering = at.tree();
  // Touches are never held back, and React Native's press area (20 points above the button) still covers the finger that
  // pressed it while React's own record of its place is the starting one.
  assert.equal(entering.props.pointerEvents, undefined);
  for (const from of ["above", "below", "left", "right"]) {
    const [x, y] = rig().mount("Landing", { from, children: button }).style().transform as Record<string, number>[];
    assert.ok(Math.abs(x.translateX) <= 20 && Math.abs(y.translateY) <= 20, from);
  }
  r.runs[0].end(true);
  const landed = at.tree();
  assert.equal(landed.type, entering.type);
  assert.equal(landed.props.children, entering.props.children, "not mounted again under her finger");
  assert.equal(landed.props.testID, "result");
});

test("a Banner's own entrance inside another one: each lands on its own", (t) => {
  clock(t);
  const outer = rig(), inner = rig();
  const a = outer.mount("Landing", { ms: 150, children: "banner" }), b = inner.mount("Landing", { ms: 180, children: "text" });
  mock.timers.tick(360);
  assert.equal(a.style().opacity, 1);
  assert.equal(b.style().opacity, 1);
});

test("the browser: a CSS animation over a style that never hides anything, taken off once played", (t) => {
  clock(t);
  const r = rig({ platform: "web" });
  const at = r.mount("Landing", { from: "below", ms: 240, style: { gap: 8 }, children: button });
  const playing = at.style() as Record<string, unknown> & { animationKeyframes: Record<string, object>[] };
  assert.equal(playing.opacity, undefined, "a browser that drops the animation shows the content");
  assert.deepEqual({ ...playing.animationKeyframes[0] }, { "0%": { opacity: 0, transform: "translateX(0px) translateY(20px) scale(1)" }, "100%": { opacity: 1, transform: "translateX(0px) translateY(0px) scale(1)" } });
  assert.equal(playing.animationDuration, "240ms");
  assert.equal(r.runs.length, 0);
  mock.timers.tick(240 + 180);
  assert.deepEqual(at.style(), { gap: 8 });
});
