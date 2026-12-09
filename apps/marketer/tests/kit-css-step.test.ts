// The kit's web entrances (ScreenTransition): react-native-web drops a transform array inside animationKeyframes, so the
// kit writes each keyframe's transform as CSS. Without it every entrance in the browser was a plain fade.
import assert from "node:assert/strict";
import test from "node:test";
import { cssStep } from "../../../packages/naturecare-ui/src/cssStep.ts";

test("a keyframe's transform array becomes CSS, translations in px", () => {
  assert.deepEqual(cssStep({ opacity: 0, transform: [{ translateX: -28 }] }), { opacity: 0, transform: "translateX(-28px)" });
  assert.deepEqual(cssStep({ transform: [{ translateY: 18 }] }), { transform: "translateY(18px)" });
  assert.deepEqual(cssStep({ transform: [{ scale: 0.94 }] }), { transform: "scale(0.94)" });
  assert.deepEqual(cssStep({ transform: [{ translateX: 12 }, { scale: 0.96 }] }), { transform: "translateX(12px) scale(0.96)" });
  // Strings (rotations) are written as given.
  assert.deepEqual(cssStep({ transform: [{ rotate: "10deg" }] }), { transform: "rotate(10deg)" });
});

test("a keyframe with no transform array is left alone", () => {
  const plain = { opacity: 1 };
  assert.equal(cssStep(plain), plain);
  const css = { opacity: 1, transform: "translateX(0px)" };
  assert.equal(cssStep(css), css);
});
