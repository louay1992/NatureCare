import test from "node:test";
import assert from "node:assert/strict";
import { actualCount, cashGap, followupReview, simulateLate, stockReview } from "../src/domain/round-review.ts";
import type { Followup, RoundSummary } from "../src/domain/operations34.ts";
import type { Tier } from "../src/domain/incentives.ts";
import type { Order, Stock } from "../src/domain/types.ts";

test("empty or ambiguous counts never masquerade as zero, Arabic digits and grouped cash accepted", () => {
  for (const bad of ["", " ", "2,3", "1.004", "1e2", "-1", "٣ ٫", "9".repeat(17)]) assert.equal(actualCount(bad),null);
  assert.equal(actualCount("١٫٠",true),null);
  assert.equal(actualCount("۱۲۳",true),123);
  assert.equal(cashGap("٠", 120),-120);
  assert.equal(cashGap("۱٬۲۰۰٫۰۵",1200.01),.04);
  assert.equal(cashGap("12,500",12500),0);
  assert.equal(cashGap("",0),null);
});
test("followups join once, without closed, delivered, returned or already postponed rows", () => {
  const s = {delivered:[{order_id:"a"}],postponed:[{order_id:"b"}],returns:[{order_id:"c"}]} as RoundSummary;
  const orders = ["a","b","c","d","e","f","g"].map(id=>({id,status:id==="g"?"cancelled":id==="d"?"closed":"assigned"} as Order));
  const calls = ["a","b","c","e","e","f","g"].map(order_id=>({order_id,status:order_id==="f"?"done":"open"} as Followup));
  assert.deepEqual(followupReview(s,orders,calls).map(o=>o.id),["d","e"]);
});
test("stock compares on hand, not available, never claims an unchecked or changed line was reconciled", () => {
  const stock = ["a","b","c","d"].map(product_id=>({product_id,qty:5,reserved:2} as Stock));
  const {reviewed, gaps, stale} = stockReview(stock,{a:{count:5,expected:5},b:{count:3,expected:5},c:{count:5,expected:4}});
  assert.equal(reviewed.length,3);
  assert.equal(gaps[0].product_id,"b");
  assert.equal(stale[0].product_id,"c");
});
test("delivering late orders does not enlarge denominator, exceed late count or round up prematurely", () => {
  const sm={denominator:14,late:2,delivered:9}, tiers=[{min:.8},{min:.785}] as Tier[];
  assert.deepEqual(simulateLate(sm,tiers,5),{n:2,ratio:11/14,tier:tiers[1]});
  assert.equal(simulateLate(sm,tiers,-1).tier,null);
});
