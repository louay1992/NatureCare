import assert from "node:assert/strict";
import test from "node:test";
import { liquidOutline, navigationCenter, navigationTarget } from "../src/live/storefront/navigationGeometry.ts";

test("RTL tab centres select their own destination and leave + independent", () => {
  for (const width of [288, 328, 375, 620]) {
    const centres = [0, 1, 2, 3].map((tab) => navigationCenter(width, tab));
    assert.ok(centres[0] > centres[1] && centres[1] > centres[2] && centres[2] > centres[3]);
    centres.forEach((center, tab) => assert.equal(navigationTarget(width, center), tab));
    assert.equal(navigationTarget(width, width / 2), null);
    assert.equal(navigationTarget(width, -10), null);
    assert.equal(navigationTarget(width, width + 10), null);
  }
});

test("liquid notch follows all four tab positions with valid edge geometry", () => {
  const paths = [0, 1, 2, 3].map((tab) => liquidOutline(328, 82, navigationCenter(328, tab), 32));
  assert.equal(new Set(paths).size, 4);
  paths.forEach((path) => assert.ok(!/NaN|Infinity/.test(path)));
  assert.notEqual(liquidOutline(328, 82, 200, 32), liquidOutline(328, 82, 200, 0));
});
