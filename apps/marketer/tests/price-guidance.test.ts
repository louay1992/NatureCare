import assert from "node:assert/strict";
import test from "node:test";
import type { Product } from "../src/live/model.ts";
import { assess, auditPrices, batchAdvice, equivalentSales, policy, type Rules } from "../src/live/storefront/priceGuidance.ts";
import { preview } from "../src/live/storefront/personalPricePlan.ts";
import { profitChoices, customerPriceRange } from "../src/live/storefront/pricing.ts";
import { bulkProfits } from "../src/live/showcase/showcaseGalleryModel.ts";

const base: Rules = { enabled: true, revision: 1, bands: [[500,50,100],[10000,12,20],[null,10,15]], open: ["a"], skip: ["x"], categories: ["care"] };
const product = (id: string, price = 6000): Product => ({
  id, price, max_profit: 9999999999.99 - price, category_id: "hair", name: id, description: "", media: [], max_order_qty: 5,
});
const rules = policy({ price_guidance: base, products: [] });
const a = product("a");
test("strict thresholds, inclusive band edges, rounding and a large open price", () => {
  assert.equal(assess(rules, product("a",500),250)?.grade,"normal");
  assert.equal(assess(rules, product("a",500.01),60.01)?.grade,"high");
  assert.equal(assess(rules,a,1200)?.grade,"high");
  assert.equal(assess(rules,a,1200.01)?.grade,"veryHigh");
  assert.deepEqual(assess(rules,a,1800),{grade:"veryHigh",amount:1800,total:7800,proposed:720,target:6720,gap:1080,rate:30,multiple:null});
  assert.equal(assess(rules,a,12000)?.multiple,3);
  assert.equal(assess(rules,a,6000)?.multiple,null);
  assert.equal(equivalentSales(1800,720,3),8);
  assert.equal(equivalentSales(1800,0,3),null);
  assert.equal(assess(rules,product("x"),10000),null);
  assert.equal(assess(rules,{...a,category_id:"care"},10000),null);
  assert.equal(assess(rules,product("a",0),2),null);
  assert.equal(assess(policy(),a,12000),null);
  assert.equal(assess(policy({products:[],price_guidance:{...base,enabled:false}}),a,12000),null);
  assert.deepEqual(profitChoices(a.max_profit,42,6000,true).map(v=>v.key),["zero","saved"]);
  assert.doesNotMatch(customerPriceRange({...a,open_profit:true}),/999/);
  assert.deepEqual(bulkProfits([{...a,status:"no_profit",skus:[]} as never],"hair",{kind:"full"},rules.open),[]);
});
test("preview only changes flagged prices on opt-in and never reopens a protected row", () => {
  const units=[a,product("b",20000),product("c"),product("x")];
  const plan=preview(units,{c:0},{kind:"amount",value:1800},false);
  const batch=batchAdvice(rules,plan.rows,"improve");
  assert.deepEqual(batch.counts,{veryHigh:1,normal:1,high:0,exempt:1});
  assert.deepEqual(batch.applied.map(v=>v.amount),[720,1800,1800]);
  assert.deepEqual(batchAdvice(rules,plan.rows,"skip").applied.map(v=>v.id),["b","x"]);
  assert.equal(batchAdvice(rules,plan.rows,"keep").applied[0].amount,1800);
  const saved=preview([a],{a:720},{kind:"percent",value:30},true);
  assert.deepEqual(batchAdvice(rules,saved.rows,"improve").applied,[]);
  const audit=auditPrices(rules,[a,{...product("c"),max_profit:100}],{a:0,c:1800},{bases:{a:[5000,0],c:[10,50]}});
  assert.deepEqual(audit.map(r=>[r.changed,r.high,r.stale]),[[true,false,false],[false,true,true]]);
});
test("2,000 changes assessed locally, including non-rendered rows", () => {
  const rows=preview(Array.from({length:2000},(_,i)=>product(String(i))),{},{kind:"percent",value:200},false).rows;
  const batch=batchAdvice(rules,rows,"improve");
  assert.equal(batch.counts.veryHigh,2000);
  assert.equal(batch.applied[1999].amount,720);
});
