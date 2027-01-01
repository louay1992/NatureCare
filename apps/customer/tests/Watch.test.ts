import { test } from "node:test";
import assert from "node:assert/strict";
import { observeWatches, readWatches, watchFor, watchKey } from "../src/WatchModel.ts";
import { store, OIL, ROSE, SOAP } from "./fixture.ts";
import { atDestination } from "../src/storeStock.ts";
import type { OpenStore } from "../src/model.ts";

const area = { area: "aa", provinceName: "دمشق", name: "المزة" };
const base = () => store({offers: [{id:"a", kind:"bundle", buy_qty:2, product_id:ROSE}]});
function scoped(red: number, pink: number, s: OpenStore = base()) {
  return atDestination(s, area.area, {status:"ok", revision: s.store.revision, area: area.area,
    limits: { red, pink, [SOAP]: 3, [OIL]: 2 }})!;
}

test("an offer quantity is per shop, served area, color and original offer; only one event", () => {
  const s = scoped(1,3);
  const w = watchFor(s,area,s.products[0],"red")!;
  assert.deepEqual([w.kind,w.target],["quantity",2]);
  const list = [w];
  assert.equal(observeWatches(list,s,area.area).rows,list);
  const full = scoped(2,1);
  assert.equal(observeWatches(list,full,"bb").rows,list);
  assert.equal(observeWatches(list,{...full,stockArea:"bb"},area.area).rows,list);
  assert.equal(observeWatches(list,{...full,store:{...full.store, code:"OTHER"}},area.area).rows,list);
  assert.equal(observeWatches(list,{...full,stockArea:undefined},area.area).rows,list);
  const event = observeWatches(list,full,area.area);
  assert.equal(event.alerts.length,1);
  assert.equal(observeWatches(event.rows,full,area.area).alerts.length,0);
  const changed = observeWatches(list,{...full,offers:[]},area.area);
  assert.deepEqual([changed.alerts.length,changed.rows[0].ended],[0,true]);
});

test("an unavailable color gets a stock alert even if another variant is available", () => {
  const s = scoped(0,3,store({offers:[]}));
  const w = watchFor(s,area,s.products[0],"red")!;
  assert.equal(w.kind,"stock");
  assert.equal(observeWatches([w],s,area.area).alerts.length,0);
  assert.equal(observeWatches([w],scoped(1,0),area.area).alerts.length,1);
  assert.notEqual(watchKey(w),watchKey({...w, option:"pink"}));
  assert.equal(watchFor(s,area,s.products[0],null),null);
  assert.equal(watchFor({...s, stockArea:undefined},area,s.products[0],"red"),null);
  assert.equal(watchFor({...s, store:{ ...s.store,code:"PREVIEW"}},area,s.products[0],"red"),null);
});

test("a drop must be payable in the same area and a company multibuy needs its qualifying pieces", () => {
  const s = scoped(2,2);
  const w = watchFor(s,area,s.products[0],"red")!;
  assert.equal(w.kind,"price");
  const low = scoped(0,3);
  low.products[0].options[0].price--;
  assert.equal(observeWatches([w],low,area.area).alerts.length,0);
  const current = scoped(2,3);
  current.products[0].options[0].price--;
  assert.equal(observeWatches([w],current,area.area).alerts.length,1);
  const company = store({offers:[]});
  company.products[0].deals = [{ kind:"multibuy",id:"q",title:"الثالثة",buy_qty:2,get_qty:1 }];
  const one = scoped(2,1,company), three = scoped(3,2,company);
  const watch = watchFor(one,area,one.products[0],"red")!;
  assert.equal(watch.target,3);
  assert.equal(observeWatches([watch],three,area.area).alerts.length,0);
  three.stockTerms = { red: { multibuy: { id:"q",pieces:1,ordinary:115,reduced:85 } } };
  assert.equal(observeWatches([watch],three,area.area).alerts.length,1);
});

test("untrusted browser storage cannot manufacture links or duplicate product watches", () => {
  const s = scoped(1,3);
  const w = watchFor(s,area,s.products[0],"red")!;
  assert.deepEqual(readWatches("{"),[]);
  assert.deepEqual(readWatches(JSON.stringify([{...w,id:"../bad"},null,{},w,w,{...w,target:-2}])),[w]);
});
