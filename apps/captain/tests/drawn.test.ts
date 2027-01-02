import test from "node:test";
import assert from "node:assert/strict";
import { alone, restAfter, steps, transformOf } from "../src/domain/drawn.ts";

test("a part that only moves, grows or fades is drawn without the app; any other goes the usual way", () => {
  assert.equal(alone(["transform"]), true);
  assert.equal(alone(["opacity", "transform"]), true);
  for (const keys of [[], ["width"], ["opacity", "height"], ["backgroundColor"]]) assert.equal(alone(keys), false);
});
test("a transform is written as react-native-web writes it", () => {
  assert.equal(transformOf([{ perspective: 700 }, { translateX: -4.5 }, { translateY: 0 }, { scale: 0.97 }, { rotateZ: "12deg" }]), "perspective(700px) translateX(-4.5px) translateY(0px) scale(0.97) rotateZ(12deg)");
  assert.equal(transformOf([{ translateY: "-50%" }]), "translateY(-50%)");
  assert.equal(transformOf(undefined), "");
});
test("a motion is looked at from its start to its end, close enough for the eye", () => {
  const at = steps(360);
  assert.equal(at[0], 0); assert.equal(at[at.length - 1], 360);
  assert.ok(at.every((t, n) => !n || t - at[n - 1] <= 21));
  assert.equal(steps(10).length, 2);
  assert.ok(steps(60_000).length <= 97);
});
test("a spring ends when it stands still, and one that never does is let go", () => {
  const rest = restAfter((ms) => ms > 300);
  assert.ok(rest > 300 && rest < 325);
  assert.ok(restAfter(() => false) < 4100);
});
