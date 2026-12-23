import { test } from "node:test";
import assert from "node:assert/strict";
import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";
import type { Order } from "../src/domain/types.ts";
import { departureChecks, matchesRouteSearch, routeRows, suggestStop, type RouteSignals } from "../src/domain/route-assistant.ts";
import { keepPlanDraft, readPlanDraft, clearPlanDrafts, planDraftKey } from "../src/domain/plan-draft.ts";

const stop=(id:string)=>({id,order_no:48,customer_name:"أحمد",captain_id:"a",customer_phone:"+963 933 000 000",
  order_items:[{products:{name:"كيتو سمارت"}}],status:"in_delivery"} as Order);
const a=stop("a"), b=stop("b"), c=stop("c");
const regions=[{key:"north",orders:[a,b]},{key:"south",orders:[c]}];
const reply=(approval:OrderReply["approval"]):OrderReply=>({approval,required:true,revision:1,can_share:false,
  first_opened:null,last_opened:null,decision_at:null,issue:null,review:false,consent:false});
const signals={replies:{b:reply("confirmed"),c:reply("confirmed")}} as RouteSignals;
const now=Date.parse("2026-12-23T09:00:00Z");
test("first eligible region wins before a later area's stop, manual list overrides a recommendation",()=>{
  assert.equal(suggestStop(regions,signals,now,new Map())?.order,a);
  assert.equal(suggestStop(regions,signals,now,new Map([["a",0]]))?.order,a);
  assert.equal(suggestStop(regions,signals,now,new Map(),"a")?.order,a);
  assert.equal(suggestStop(regions,signals,now,new Map(),"c")?.order,a);
  assert.equal(suggestStop(regions,{...signals,hasBlock:o=>o.id!=="c"},now,new Map())?.order,c);
});
test("due appointments win but a pin never bypasses a block, payment, stock or an open dispute",()=>{
  const due={...a,captain_eta:"2026-12-23T09:08:00Z"};
  const groups=[{key:"a",orders:[b,due]}];
  assert.equal(suggestStop(groups,signals,now,new Map())?.order,due);
  for (const approval of ["pending","resolved","confirmed"] as const) {
    const optional={replies:{a:reply(approval)}} as RouteSignals;
    assert.equal(suggestStop(groups,optional,now,new Map(),"a")?.order,due);
  }
  for (const approval of ["dispute","unknown"] as const) {
    const blocked={replies:{a:reply(approval)}} as RouteSignals;
    assert.equal(suggestStop(groups,blocked,now,new Map(),"a")?.order,b);
  }
  assert.equal(suggestStop(groups,{postponed:()=>true},now,new Map(),"a"),undefined);
  assert.equal(suggestStop(groups,{hasBlock:()=>true},now,new Map(),"a"),undefined);
  const unpaid:Order={...a,payment_method:"shamcash_prepaid"};
  assert.equal(suggestStop([{key:"a",orders:[unpaid]}],{},now,new Map(),"a"),undefined);
  assert.equal(suggestStop([{key:"a",orders:[{...unpaid,payment_status:"paid"}]}],{},now,new Map())?.order.id,"a");
  const missing={...a,order_source:"marketer_app"};
  assert.equal(suggestStop([{key:"a",orders:[missing]}],{},now,new Map()),undefined);
});
test("departure alerts are deduplicated and carry both a due call and confirmation",()=>{
  const checks=departureChecks([a,b],{...signals,dueCall:()=>true});
  assert.equal(checks.length,2);
  assert.equal(checks[0].confirmed,false);
  assert.equal(checks[1].confirmed,true);
  assert.equal(checks[1].call,true);
});
test("live replacement preserves slots while showing the latest content",()=>{
  const updated={...b,total:32000};
  const rows=routeRows([{key:"north",orders:[c,a,updated]}],["b","a"]);
  assert.deepEqual(rows,[updated,a,c]);
  assert.deepEqual(routeRows(regions,[],"b"),[b,a,c]);
  assert.deepEqual(regions[0].orders,[a,b]);
});
test("search Arabic name, normalized digits, phone and product",()=>{
  assert.ok(matchesRouteSearch(a, "المزة", "المزّة"));
  assert.equal(matchesRouteSearch(a, "#المزة", "المزّة"), false);
  for (const q of ["احمد","۴۸","#٤٨","٠٩٣٣٠٠٠٠٠٠","سمَارْت","كيتو"]) assert.ok(matchesRouteSearch(a,q),q);
  for (const q of ["#1234","محمد","+++"]) assert.equal(matchesRouteSearch(a,q),false);
});
test("plan drafts expire, never cross account, order or revision, and clear at sign out",()=>{
  const key=planDraftKey(a);
  keepPlanDraft(key,"بعد الظهر",now);
  assert.equal(readPlanDraft(key,now),"بعد الظهر");
  for (const other of [b,{...a,captain_id:"b"},{...a,tracking_revision:2},{...a,content_revision:2}]) assert.equal(readPlanDraft(planDraftKey(other),now),undefined);
  assert.equal(readPlanDraft(key,now+15*60_000),undefined);
  keepPlanDraft(key,"اختبار",now);
  clearPlanDrafts();
  assert.equal(readPlanDraft(key,now),undefined);
});
