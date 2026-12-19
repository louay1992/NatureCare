import assert from "node:assert/strict";
import test from "node:test";
import type { Product } from "../src/live/model.ts";
import { decimal, preview, saleUnits, validRule } from "../src/live/storefront/personalPricePlan.ts";
import { profitAt, targetRate } from "../src/live/supervisor/pricing.ts";

const product = (id: string, price = 1000, max_profit = 300): Product => ({
  id, price, max_profit, category_id: "care", name: id, description: "", media: [], max_order_qty: 5,
});

test("Arabic rates, smart plans and right-inclusive bands use the team pricing math", () => {
  assert.equal(decimal("١٠٫٢٥"), 10.25);
  assert.ok(Number.isNaN(decimal("")));
  assert.ok(Number.isNaN(decimal("-3")));
  assert.equal(validRule({ kind: "bands", rates: [10] }), false);
  const units = [product("a"), product("b", 1001), product("c", 6000, 1000)];
  const amounts = preview(units, {}, { kind: "bands", rates: [10,9,8,7,6,5] },false);
  assert.deepEqual(amounts.rows.map(r => r.change.amount),[100,90,300]);
  const smart = preview(units, {}, { kind: "smart", plan: "balanced" },false);
  for (const {change} of smart.rows) assert.equal(change.amount, profitAt(change.price,targetRate(change.price,"balanced")));
});

test("a zero is protected, a stale saved profit needs opt-in, and capped profits respect available SKUs", () => {
  const family = { ...product("card"), family: { id: "f", name: "Rose", option_name: "لون" },
    options: [{ ...product("red",500, 40.94), option_value: "R" }, { ...product("pink"), available: false, option_value: "P" }] };
  const units = saleUnits([family,product("a"),product("b")]);
  assert.deepEqual(units.map(p => p.id),["red","a","b"]);
  const saved = { a: 0, b: 320 };
  const review = preview(units,saved,{kind:"amount",value:60},false);
  assert.equal(review.protectedCount,2);
  assert.equal(review.limited,1);
  assert.equal(review.rows[0].change.amount,40);
  const replace = preview(units,saved,{kind:"percent",value:10},true);
  assert.equal(replace.replaced,2);
  assert.deepEqual(replace.rows.map(r => r.change.previous),[null,0,320]);
  assert.deepEqual(saved,{a:0,b:320});
});

test("638 products are reviewed without clipping to the mounted cards", () => {
  const all = Array.from({length:638},(_,i)=>product(String(i)));
  const review = preview(all,{"0":0},{kind:"percent",value:10},false);
  assert.equal(review.rows.length,637);
  assert.equal(review.rows.at(-1)?.change.id,"637");
});
