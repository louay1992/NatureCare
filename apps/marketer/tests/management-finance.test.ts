import test from "node:test";
import assert from "node:assert/strict";
import { completeStatement, checkedRows, interval, normalize, totals, movementTitle, labels } from "../src/live/management/finance.ts";
import type { SalesMovement, SalesStatement, SalesQuery } from "../src/live/management/statementData.ts";

const row=(uid:string,delta=300,source:SalesMovement["source"]=2):SalesMovement=>({
 uid,at:"2026-12-30T16:00:00Z",kind:delta>0?"profit":"return",source,delta,before:0,after:delta,rawKind:"credit",ref:uid,
 order:1,orderId:null,teamId:"team",team:"الفريق",teamNumber:1475,supervisor:null,customer:null,route:null,reason:null,original:null,base:null,face:Math.abs(delta),fee:null
});
const page=(second=false):SalesStatement=>({
 asOf:"2027-01-01T08:00:00Z",available:600,held:0,book:600,count:2,delta:600,sums:[0,0,600,0],
 period:{from:"2026-12-03",to:"2027-01-01",open:0,close:600,plus:600,minus:0},rows:[row(second?"second":"first")],next:second?null:"follow"
});
test("Arabic and Persian queries, a leap month and an inclusive year boundary",()=>{
 assert.equal(normalize("  ۱۲٣  ٤٥   "), "123 45");
 assert.deepEqual(interval(30,"2027-01-01"),{from:"2026-12-03",to:"2027-01-01"});
 assert.equal(interval(2,"2024-03-01").from,"2024-02-29");
 assert.equal(labels({source:0}),"بيعي الخاص");
});
test("the four shares include reversals without counting settlement or own sales as managed teams",()=>{
 const result=totals([row("a",20,0),row("b",30,1),row("c"),row("d",-100),row("e",40,3),
  {...row("f",-30,null),kind:"hold"},{...row("g",0,null),kind:"paid"}]);
 assert.deepEqual(result.amounts,[20,30,200,40]);
 assert.equal(result.teams[0].amount,270);
 assert.equal(movementTitle(row("d",-100)),"استرداد ربح مرتجع");
});
test("all PDF pages use the same snapshot, search and order even with tied times",async()=>{
 const queries:SalesQuery[]=[];
 const result=await completeStatement(async q=>{queries.push(q);return page(!!q.before);},{query:"1475",asc:false},new AbortController().signal);
 assert.equal(queries[1].asOf,page().asOf);
 assert.ok(queries.every(q=>q.asc===true&&q.query==="1475"));
 assert.equal(result.next,null);
 assert.deepEqual(result.rows.map(x=>x.uid),["first","second"]);
});
test("reject repeated rows, stale cursors, changed totals, missing entries and bad arithmetic",async()=>{
 const first=page(),second=page(true);
 for(const mutation of [{rows:first.rows},{asOf:"later"},{count:3},{delta:500},{rows:[]}]){
   assert.throws(()=>checkedRows(first,first.rows,{...second,...mutation}));
 }
 for(const change of [{next:"follow"},{rows:[{...row("last"),after:90}]},{rows:[row("last",90)]},{rows:[{...row("last"),at:"2026-12-25T10:00:00Z"}]}]){
  await assert.rejects(completeStatement(async q=>q.before?{...second,...change}:first,{},new AbortController().signal));
 }
});
test("leaving the page cancels the export before the next read",async()=>{
 const controller=new AbortController();
 let reads=0;
 await assert.rejects(completeStatement(async()=>{reads++;controller.abort();return page();},{},controller.signal),{name:"AbortError"});
 assert.equal(reads,1);
});
