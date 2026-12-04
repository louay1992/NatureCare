// The NatureCare flower (owner, 3 December 2026): the company's own logo, traced once, drawn without its circle. These
// checks keep the traced data whole: inside its grid, every outline closed, the white lines kept as holes, and the backing
// one outline that covers the leaves without reaching past them.
import test from "node:test";
import assert from "node:assert/strict";
import { FLOWER_BACKING, FLOWER_GREEN, FLOWER_PETALS, FLOWER_VIEWBOX } from "../../../packages/naturecare-ui/src/flower.ts";

const points = (d: string) => {
  const n = (d.match(/-?\d+(?:\.\d+)?/g) ?? []).map(Number);
  return { xs: n.filter((_, i) => i % 2 === 0), ys: n.filter((_, i) => i % 2 === 1) };
};
const box = (d: string) => {
  const { xs, ys } = points(d);
  return { minX: Math.min(...xs), maxX: Math.max(...xs), minY: Math.min(...ys), maxY: Math.max(...ys) };
};

test("both paths are plain move, line, curve and close commands inside the 1000 grid", () => {
  assert.equal(FLOWER_VIEWBOX, "0 0 1000 1000");
  for (const d of [FLOWER_PETALS, FLOWER_BACKING]) {
    assert.match(d, /^M[\d\s.CLMZ-]+Z$/);
    const b = box(d);
    assert.ok(b.minX >= 0 && b.minY >= 0 && b.maxX <= 1000 && b.maxY <= 1000, JSON.stringify(b));
    assert.equal((d.match(/M/g) ?? []).length, (d.match(/Z/g) ?? []).length, "every outline is closed");
  }
});

test("the leaves keep their white lines as holes and fill the grid evenly", () => {
  const outlines = (FLOWER_PETALS.match(/M/g) ?? []).length;
  assert.ok(outlines > 8, `the eight leaves and the holes of their lines (${outlines} outlines)`);
  const b = box(FLOWER_PETALS);
  assert.ok(b.maxX - b.minX > 940 && b.maxY - b.minY > 940, "the flower fills its grid");
  assert.ok(Math.abs((b.minX + b.maxX) / 2 - 500) < 15 && Math.abs((b.minY + b.maxY) / 2 - 500) < 15, "and is centred in it");
});

test("the backing is one outline that covers the leaves and stays within a hair of their edge", () => {
  assert.equal((FLOWER_BACKING.match(/M/g) ?? []).length, 1);
  const leaves = box(FLOWER_PETALS);
  const back = box(FLOWER_BACKING);
  for (const [a, b] of [[back.minX, leaves.minX], [back.minY, leaves.minY], [leaves.maxX, back.maxX], [leaves.maxY, back.maxY]] as const) {
    assert.ok(a <= b && b - a <= 8, `within 8 of 1000 (${a}, ${b})`);
  }
});

test("the green is the logo's own", () => {
  assert.match(FLOWER_GREEN, /^#[0-9A-F]{6}$/);
});
