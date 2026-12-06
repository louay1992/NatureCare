// The floating mark in the chosen appearance (owner, 4 December 2026: «نخلي لون اللوغو مطابق للون المظهر المختار»): the
// flower and «PLUS» take the theme's colour as one material; the green themes keep the company's own greens.
import test from "node:test";
import assert from "node:assert/strict";
import { FLOWER_RELIEF, flushRelief, markRelief } from "../../../packages/naturecare-ui/src/flower.ts";

const hsl = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 2;
  if (max === min) return { h: 0, s: 0, l };
  const d = max - min, s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? ((g - b) / d + (g < b ? 6 : 0)) * 60 : max === g ? ((b - r) / d + 2) * 60 : ((r - g) / d + 4) * 60;
  return { h, s, l };
};
const hueGap = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b));

test("without a theme colour (the green themes) the flower is the company's logo, exactly", () => {
  const m = markRelief(null);
  assert.equal(m.flower.crest, FLOWER_RELIEF.crest);
  assert.equal(m.flower.body, FLOWER_RELIEF.body);
  assert.equal(m.flower.edge, FLOWER_RELIEF.edge);
  assert.equal(m.flower.side, FLOWER_RELIEF.side);
});

test("in a coloured theme the flower takes the theme's hue at the logo's own lightness, lit at its crest", () => {
  for (const brand of ["#6346BD", "#4F2B3B", "#00698C", "#2C5372", "#4C5732"]) {
    const m = markRelief(brand);
    const body = hsl(m.flower.body);
    assert.ok(hueGap(body.h, hsl(brand).h) < 4, `${brand}: same hue`);
    assert.ok(Math.abs(body.l - hsl(FLOWER_RELIEF.body).l) < 0.04, `${brand}: the logo's lightness`);
    assert.ok(hsl(m.flower.crest).l > body.l && body.l > hsl(m.flower.edge).l && hsl(m.flower.edge).l > hsl(m.flower.side).l, `${brand}: lit at the crest, deep at the side`);
  }
});

test("«PLUS» is the same material a step deeper, so it reads on a light page and still belongs to the flower", () => {
  for (const brand of [null, "#6346BD", "#00698C"]) {
    const m = markRelief(brand);
    assert.equal(m.word.crest, m.flower.edge, "its lit top is the flower's edge");
    assert.ok(hsl(m.word.body).l < hsl(m.word.crest).l && hsl(m.word.side).l < hsl(m.word.body).l);
  }
});

test("on a dark surface «PLUS» is the flower's own light material, so it keeps its contrast", () => {
  const m = markRelief(null, true);
  assert.equal(m.word.body, m.flower.body);
  assert.ok(hsl(m.word.crest).l >= hsl(m.flower.crest).l && hsl(m.word.side).l < hsl(m.word.edge).l);
});

test("the Plus mark follows the chosen appearance: the green themes keep the logo, the others take their colour", async () => {
  const { plusReliefFor } = await import("../src/live/plus/portal/tint.ts");
  assert.deepEqual(plusReliefFor("nature", "#0f4a2b"), markRelief(null));
  assert.deepEqual(plusReliefFor("night", "#92D4A6"), markRelief(null, true));
  assert.deepEqual(plusReliefFor("violet", "#6346BD"), markRelief("#6346BD"));
  const { readFileSync } = await import("node:fs");
  const read = (path: string) => readFileSync(new URL(`../src/live/plus/${path}`, import.meta.url), "utf8");
  for (const path of ["portal/PlusPortal.tsx", "portal/PortalFlight.tsx", "PlusMark.tsx"]) assert.match(read(path), /usePlusRelief\(\)/, `${path} wears it`);
});

test("the angry flush of a throw is the theme's danger red, saturated and lit at its crest, never a faded leaf", () => {
  // The light theme's danger and the night theme's (lighter): the same deep, saturated steps either way.
  for (const danger of ["#a8321f", "#FF9580"]) {
    const f = flushRelief(danger);
    const body = hsl(f.body);
    assert.ok(hueGap(body.h, hsl(danger).h) < 4, `${danger}: the danger hue`);
    for (const step of [f.crest, f.body, f.edge, f.side]) assert.ok(hsl(step).s >= 0.6, `${danger}: ${step} is saturated`);
    assert.ok(body.l <= 0.46, `${danger}: deep enough to read as red, not as a tan or coral leaf (${body.l.toFixed(2)})`);
    assert.ok(hsl(f.crest).l > body.l && body.l > hsl(f.edge).l && hsl(f.edge).l > hsl(f.side).l, `${danger}: lit at the crest, deep at the side`);
  }
});
