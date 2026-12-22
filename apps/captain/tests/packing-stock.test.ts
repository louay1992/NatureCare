import { test } from "node:test";
import assert from "node:assert/strict";
import { numberBags, packingLines, assignScan, setPacked } from "../src/domain/packing.ts";
import { collectPages, localHistory, sortStock } from "../src/domain/stockTools.ts";
import { forecast } from "../src/domain/replenish.ts";
import type { SupplyReport } from "../src/domain/supply.ts";
import type { Order } from "../src/domain/types.ts";
import type { StockRow } from "../src/domain/stock.ts";

const orders=[1,2,3].map(n=>({
  id:"o"+n,status:n===3?"delivered":"in_delivery",order_no:50+n,
  order_items:[{id:"l"+n,qty:n,product_id:"p",products:{name:"عناية"}}],
} as Order));
const stock=[{product_id:"p",barcode:"١٠٢٠",qty:3,products:{name:"عناية"}}];

test("one scan checks exactly one active item and links it to a stable bag",()=>{
  const bags=numberBags(orders,new Map());
  assert.equal(bags.size,2);
  assert.equal(numberBags([...orders].reverse(),bags).get("o2"),2);
  const a=packingLines(orders,bags,{});
  const first=assignScan(stock,"1020",a.products);
  assert.equal(first.bag,1);
  const saved=setPacked({},first,1);
  const b=packingLines(orders,bags,saved);
  assert.equal(assignScan(stock,"1020",b.products).bag,2);
  assert.throws(()=>assignScan(stock,"1020",b.products,"o1"));
  assert.equal(assignScan(stock,"1020",a.products,"o2").id,"l2");
  assert.throws(()=>assignScan(stock,"1111",a.products));
  assert.throws(()=>assignScan(stock.concat(stock),"1020",a.products));
  assert.throws(()=>setPacked(saved,first,1));
  assert.throws(()=>setPacked({},first,2));
  assert.deepEqual(setPacked(saved,b.bags.get("o1")![0],0),{});
  assert.equal(orders[0].status,"in_delivery");
});

const report={low:3,rows:[{product_id:"p",on_hand:7,reserved:5,available:2,incoming:1,pending_qty:3}]} as SupplyReport;
test("forecast nets reversals, subtracts reservations once and accounts for open and inbound quantities",()=>{
  const moves=[{product_id:"p",kind:"sale",qty:-30},{product_id:"p",kind:"return",qty:2},
    {product_id:"p",kind:"transfer_out",qty:-100}];
  const pending=[{items:[{product_id:"p",qty:2}]}];
  const result=forecast(report,moves,pending,3)[0];
  assert.equal(result.sold,28);
  assert.equal(result.target,6);
  assert.equal(result.qty,4);
  assert.equal(forecast(report,moves,pending,7)[0].qty,12);
  assert.equal(forecast(report,[],[{items:[{product_id:"p",qty:6}]}],3)[0].qty,0);
  assert.throws(()=>forecast({...report,rows:[{...report.rows[0],available:10}]},moves,pending,7));
  assert.throws(()=>forecast(report,moves,[{items:[{product_id:"p",qty:NaN}]}],3));
});

test("stock and history sort the complete result before quantity filtering",async()=>{
  const data=[{id:"a",qty:-4},{id:"b",qty:4},{id:"c",qty:-6}];
  const first={rows:data.slice(0,1),total:3};
  const rows=await collectPages(first,r=>r.id,async n=>({rows:data.slice(n),total:3}),()=>true);
  assert.deepEqual(localHistory(rows,{side:"down",oldest:true,min:"4",max:"6"}).map(r=>r.id),["c","a"]);
  assert.deepEqual(localHistory(rows,{min:"6"}).map(r=>r.id),["c"]);
  await assert.rejects(collectPages(first,r=>r.id,async()=>first,()=>true));
  await assert.rejects(collectPages(first,r=>r.id,async()=>undefined,()=>true));
  const stock=[{available:5,reserved:1},{available:3,reserved:0}] as StockRow[];
  assert.equal(sortStock(stock,"available")[0].available,3);
  assert.equal(sortStock(stock,"reserved")[0].reserved,1);
  assert.equal(stock[0].available,5);
});

test("a snapshot during pagination restores the requested stock window, not the entire catalogue", async () => {
  const page = {rows:[1,2],total:6};
  const calls:number[]=[];
  const read = async (n:number) => { calls.push(n); return {rows:[n+1,n+2],total:6}; };
  assert.deepEqual(await collectPages(page,String,read,()=>true,3),[1,2,3,4]);
  assert.deepEqual(calls,[2]);
  assert.deepEqual(await collectPages({...page,total:2},String,read,()=>true,5),[1,2]);
  assert.deepEqual(await collectPages(page,String,read,()=>false,4),[]);
  assert.deepEqual(calls,[2]);
  await assert.rejects(collectPages(page,String,async()=>({rows:[2,3],total:6}),()=>true,3));
  await assert.rejects(collectPages(page,String,async()=>({rows:[3,4],total:5}),()=>true,3));
});
