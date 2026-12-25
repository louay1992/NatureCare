import assert from "node:assert/strict";
import { test } from "node:test";
import { barPath, barSize, centresOf, litSeen, lifted, moveTime, placeAt, restSeen, shoulder, speedAt, turn, underBar } from "../src/barShape.ts";

const WIDTHS = [320, 344, 360, 390, 430, 1440];

test("the bar fits every phone: touch 44 with 8 between, the button near 60% of a step and a third of it above the edge", () => {
  for (const window of WIDTHS) {
    const s = barSize(window), step = s.cell;
    assert.ok(s.w <= window - 24 && s.w <= 398, `${window}: ${s.w}`);
    assert.ok(step - 8 >= 44, `${window}: a tab is ${step - 8} wide`);
    assert.ok(s.h >= 52 && s.h <= 62);
    assert.ok(s.d / step > 0.54 && s.d / step < 0.63, `${window}: ${s.d / step}`);
    const above = (s.d / 2 - s.cy) / s.d;
    assert.ok(above > 0.28 && above < 0.38, `${window}: ${above} above`);
    assert.ok(underBar(0) >= 12 + s.h + (s.d / 2 - s.cy) + 8, "the last product clears the button");
    const c = centresOf(s);
    assert.ok(c[0] > c[4], "الرئيسية is at the right");
    assert.ok(Math.abs(c[0] + c[4] - s.w) < 1e-9, "the row is centred");
  }
});

test("the hollow keeps one ring round the button and turns without a corner wherever it stands, ends included", () => {
  for (const window of WIDTHS) {
    const s = barSize(window), c = centresOf(s), r = s.h / 2;
    let last: number[] | null = null;
    for (let k = 0; k <= 400; k++) {
      const room = c[4] + (c[0] - c[4]) * (k / 400), q = shoulder(room, s), where = `${window} at ${room.toFixed(1)}`;
      assert.ok(Object.values(q).every((v) => typeof v === "boolean" || Number.isFinite(v)), where);
      // The shoulder touches the capsule from inside and the ring from outside, each at the very point the path changes arc.
      assert.ok(Math.abs(Math.hypot(q.x1 - q.cx, q.y1 - q.cy) - q.f) < 1e-6 && Math.abs(Math.hypot(q.x2 - q.cx, q.y2 - q.cy) - q.f) < 1e-6, where);
      assert.ok(Math.abs(q.flat ? q.y1 : Math.hypot(q.x1 - r, q.y1 - r) - r) < 1e-6, `${where}: off the capsule`);
      assert.ok(Math.abs(Math.hypot(q.x2 - room, q.y2 - s.cy) - q.n) < 1e-6 && q.n - s.d / 2 === 3.5, `${where}: off the ring`);
      assert.ok(q.f >= s.d * 0.2 - 1e-9 && q.x1 > 1 && q.x1 < q.x2 && q.x2 < room && q.y2 > q.y1, `${where}: folded`);
      if (last) assert.ok(Math.hypot(q.x1 - last[0], q.y1 - last[1]) < 3 && Math.hypot(q.x2 - last[2], q.y2 - last[3]) < 3, `${where}: a jump`);
      last = [q.x1, q.y1, q.x2, q.y2];
    }
    assert.ok(s.cy + shoulder(s.w / 2, s).n < s.h - 14, "the capsule stays whole under the button");
  }
});

test("the outline is one closed path of finite numbers, light enough for every frame", () => {
  const s = barSize(390);
  for (const x of [...centresOf(s), 100.123, 200.5]) {
    const path = barPath(x, s);
    assert.match(path, /^M0 [\d.]+[^M]*Z$/);
    assert.doesNotMatch(path, /NaN|Infinity|e-/);
    assert.ok(path.length < 400, `${path.length}`);
  }
});

test("an icon is never drawn twice, and only full on the row once the button is off it", () => {
  const { d } = barSize(390);
  for (let dist = 0; dist < 2 * d; dist += 0.5) assert.ok(restSeen(dist, d) * litSeen(dist, d) === 0, `twice at ${dist}`);
  assert.equal(litSeen(0, d), 1); assert.equal(lifted(0, d), 1); assert.equal(restSeen(0, d), 0);
  assert.equal(restSeen(d, d), 1); assert.equal(lifted(d, d), 0);
  for (const window of WIDTHS) { const s = barSize(window); assert.equal(restSeen(s.cell, s.d), 1, "a neighbour at rest is untouched"); assert.ok(s.w / 2 - shoulder(s.w / 2, s).x1 < s.cell - 11, "the hollow never reaches it"); }
});

test("the button starts gently, lands softly, and bends to a new tab from where it is, at the speed it has", () => {
  const s = barSize(390), c = centresOf(s), m = { from: c[0], to: c[3], v: 0 };
  assert.equal(placeAt(m, 0), c[0]); assert.equal(placeAt(m, 1), c[3]);
  assert.equal(Math.abs(speedAt(m, 0)), 0); assert.equal(Math.abs(speedAt(m, 1)), 0);
  for (let t = 0.02; t <= 1; t += 0.02) assert.ok(placeAt(m, t) <= placeAt(m, t - 0.02), "one way");
  assert.ok((placeAt(m, 0.35) - c[0]) / (c[3] - c[0]) > 0.45 && (placeAt(m, 0.1) - c[0]) / (c[3] - c[0]) < 0.1, "half way in a third of the time, from a gentle start");
  assert.ok(moveTime(s.cell, s) >= 260 && moveTime(4 * s.cell, s) <= 320);
  for (const at of [0.1, 0.3, 0.5, 0.8, 1]) for (const to of c) {
    const next = turn(m, at, to);
    assert.equal(next.from, placeAt(m, at), "no jump");
    assert.equal(placeAt(next, 1), to);
    if (next.v && speedAt(m, at)) assert.equal(Math.sign(next.v), Math.sign(speedAt(m, at)), "never thrown the other way");
    for (let t = 0; t <= 1; t += 0.01) {
      const x = placeAt(next, t);
      assert.ok(x > c[4] - 14 && x < c[0] + 14, `out of the bar: ${x}`);
      if ((to - next.from) * speedAt(m, at) > 0) assert.ok((to - x) * Math.sign(to - next.from) >= -0.05 * Math.abs(to - next.from) - 1e-6, "swung past its place");
    }
  }
});
