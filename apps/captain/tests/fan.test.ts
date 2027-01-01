import assert from "node:assert/strict";
import { test } from "node:test";
import { BAG, FAN, REACH, bagAt, fanPlan } from "../../../packages/naturecare-ui/src/leaf/fan.ts";

const room = (width: number, height: number) => ({ left: 0, right: width, top: 24, bottom: height });

test("the bags stand in a half ring over the flower, the first at the right, none outside the phone and none over another", () => {
  for (const width of [320, 345, 360, 390, 412, 599]) for (let n = 1; n <= FAN; n++) {
    const at = { x: width / 2, y: 740 }, plan = fanPlan(n, at, "up", room(width, 828));
    assert.equal(plan.spots.length, n);
    plan.spots.forEach((spot, i) => {
      assert.ok(spot.x - plan.width / 2 >= 0 && spot.x + plan.width / 2 <= width, `${width}/${n}: inside the phone`);
      assert.ok(spot.y < at.y, "over the flower");
      const before = plan.spots[i - 1];
      if (!before) return;
      assert.ok(spot.x < before.x, "from the right to the left");
      assert.ok(before.x - spot.x >= plan.width || Math.abs(before.y - spot.y) >= plan.height || Math.hypot(before.x - spot.x, before.y - spot.y) >= plan.width, `${width}/${n}: clear of its neighbour`);
    });
    assert.ok(plan.width >= 52 && plan.width <= BAG.width, `${width}/${n}: wide enough for a number`);
  }
});

test("on a wide screen they stand beside the flower, the first above, and inside a phone on its side", () => {
  for (const [width, height] of [[667, 375], [844, 390], [800, 1180]]) for (let n = 1; n <= FAN; n++) {
    const at = { x: width - 56, y: height / 2 }, plan = fanPlan(n, at, "left", room(width, height));
    plan.spots.forEach((spot, i) => {
      assert.ok(spot.x < at.x && spot.x + plan.width / 2 <= width);
      assert.ok(spot.y - plan.height / 2 >= 0 && spot.y + plan.height / 2 <= height, `${width}x${height}/${n}: inside the screen`);
      if (i) assert.ok(spot.y > plan.spots[i - 1].y, "from above");
    });
  }
});

test("more than the half ring holds: the first of the round", () => assert.equal(fanPlan(40, { x: 195, y: 740 }, "up", room(390, 828)).spots.length, FAN));

test("the finger is on the nearest bag within reach, and on none where it began", () => {
  const at = { x: 195, y: 740 }, { spots } = fanPlan(6, at, "up", room(390, 828));
  spots.forEach((spot, i) => { assert.equal(bagAt(spots, spot), i); assert.equal(bagAt(spots, { x: spot.x + 6, y: spot.y + 6 }), i); });
  assert.equal(bagAt(spots, at), -1, "the flower itself is «nowhere»");
  assert.equal(bagAt(spots, { x: 195, y: 300 }), -1);
  assert.equal(bagAt([{ x: 0, y: 0 }], { x: REACH, y: 0 }), -1);
});
