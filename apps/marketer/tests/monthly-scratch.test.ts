import assert from "node:assert/strict";
import test from "node:test";
import { markScratch, SCRATCH_COLUMNS, SCRATCH_ROWS, SCRATCH_THRESHOLD } from "../src/live/plus/monthly/scratchCoverage.ts";
import { readRoute, routeToParam } from "../src/live/web/routes.ts";

const sampleCount = SCRATCH_COLUMNS * SCRATCH_ROWS;

test("a foil brush uncovers only the area it crosses, once", () => {
  const cells: number[] = Array(sampleCount).fill(0);
  const added = markScratch(cells, 300, 150, 20, 25, 180, 25);
  assert.ok(added > 0 && added < sampleCount * SCRATCH_THRESHOLD / 100);
  assert.equal(cells[SCRATCH_COLUMNS * 23 + 12], 0);
  assert.equal(cells[SCRATCH_COLUMNS * 4 + 12], 1);
  assert.equal(markScratch(cells, 300, 150, 180, 25, 20, 25), 0);
  assert.equal(cells.reduce((sum, value) => sum + value, 0), added);
});

test("enough separate swipes cross the reveal threshold without oversampling the surface", () => {
  const cells: number[] = Array(sampleCount).fill(0);
  let added = 0;
  for (const row of [20, 60, 100, 140]) added += markScratch(cells, 300, 150, 0, row, 300, row);
  assert.ok(100 * added / sampleCount >= SCRATCH_THRESHOLD);
  assert.equal(added, sampleCount);
});

test("the monthly activity address round-trips under NatureCare Plus", () => {
  const route = readRoute("?s=home/programme/monthly", { walletLocked: false });
  assert.ok(route);
  assert.equal(routeToParam(route), "home/programme/monthly");
  assert.deepEqual(readRoute("?s=home/monthly", { walletLocked: false })?.layers, []);
});

test("task destinations keep the activity as their return route", () => {
  for (const view of ["orders", "catalog", "offers"]) {
    const param = "account/programme/monthly/monthlyDestination:" + view;
    const route = readRoute("?s=" + param, { walletLocked: false });
    assert.ok(route);
    assert.equal(routeToParam(route), param);
    assert.equal(route.layers.at(-2)?.k, "monthly");
    assert.equal(readRoute("?s=account/programme/monthlyDestination:" + view, { walletLocked: false })?.layers.at(-1)?.k, "programme");
  }
});
