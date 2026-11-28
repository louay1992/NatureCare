import { test } from "node:test";
import assert from "node:assert/strict";
import {
  defaults,
  normalizePreferences,
  preferenceDiff,
  palette,
  shapeRadius,
  textScale,
} from "../src/theme/preferences.ts";
function luminance(hex: string) {
  const rgb = hex
    .slice(1)
    .match(/../g)!
    .map((x) => parseInt(x, 16) / 255)
    .map((x) => (x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return rgb[0] * 0.2126 + rgb[1] * 0.7152 + rgb[2] * 0.0722;
}
function contrast(a: string, b: string) {
  const x = luminance(a),
    y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}
test("invalid appearance fields fall back independently and do not change defaults", () => {
  const result = normalizePreferences({
    mode: "dark",
    shape: "arbitrary",
    accent: "javascript:bad",
    textSize: 999,
    motion: "reduced",
  });
  assert.equal(result.mode, "dark");
  assert.equal(result.shape, "soft");
  assert.equal(result.accent, "emerald");
  assert.equal(result.textSize, "normal");
  assert.equal(defaults.mode, "light");
  assert.equal(result.motion, "reduced");
});
test("review counts actual changed fields rather than taps", () => {
  const next = {
    ...defaults,
    accent: "jade" as const,
    textSize: "large" as const,
  };
  assert.deepEqual(preferenceDiff(defaults, next), ["accent", "textSize"]);
  assert.equal(preferenceDiff(next, { ...next }).length, 0);
});
test("system mode follows system without overriding explicit modes", () => {
  assert.equal(palette({ ...defaults, mode: "system" }, true).darkMode, true);
  assert.equal(palette(defaults, true).darkMode, false);
  assert.equal(palette({ ...defaults, mode: "dark" }, false).darkMode, true);
});
test("normal text and primary labels keep readable contrast for every accent and mode", () => {
  for (const accent of ["emerald", "forest", "jade"] as const)
    for (const mode of ["light", "dark"] as const) {
      const c = palette({ ...defaults, accent, mode });
      for (const [foreground, background] of [
        [c.text, c.bg],
        [c.text, c.white],
        [c.green, c.white],
        [c.onPrimary, c.primary],
        [c.muted, c.bg],
      ])
        assert.ok(
          contrast(foreground, background) >= 4.5,
          `${accent}/${mode}: ${foreground}/${background}`,
        );
    }
});
test("font and shape preferences stay bounded", () => {
  for (const raw of [
    null,
    {},
    defaults,
    { textSize: "larger", shape: "round" },
    { textSize: "large", shape: "crisp" },
  ]) {
    const p = normalizePreferences(raw);
    assert.ok(textScale(p) >= 1 && textScale(p) <= 1.2);
    assert.ok(shapeRadius(p) >= 12 && shapeRadius(p) <= 30);
  }
});
