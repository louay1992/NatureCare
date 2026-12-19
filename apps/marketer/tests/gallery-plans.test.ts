import test from "node:test";
import assert from "node:assert/strict";
import type { Product } from "../src/live/model.ts";
import { fold } from "../src/live/storefront/catalogue.ts";
import { priceGallery, quoteUnit, readTemplate, tierAt, validBook, validPlan,
  type Choice, type PlanBook, type Scope } from "../src/live/storefront/galleryPlans.ts";

const product = (id:string,price:number,category_id="care",max_profit=9000):Product=>({
  id,name:"منتج "+id,price,category_id,max_profit,media:[],max_order_qty:1,description:"",
});
const limits=[1000,2000,3000,4000,5000];
const plans=(values:number[][])=>values.map((v,i)=>({limits,values:v,name:"خطة "+i}));
const book:PlanBook={revision:1,percent:plans([[8,7,6,5,4,3],[12,11,10,9,8,7],[18,16,14,12,10,9]]),
  amount:plans([[60,100,130,160,190,230],[100,180,250,320,390,480],[140,230,320,410,500,600]])};
const percent:Choice={method:"percent",plan:book.percent[1]};
const amount:Choice={method:"amount",plan:book.amount[1]};
const empty:Scope={category:"",query:"",selected:null};

test("each method has exactly three named schedules and no uniform shortcut",()=>{
  assert.ok(validBook(book));
  assert.ok(!validBook({...book,amount:book.amount.slice(1)}));
  assert.ok(!validBook({...book,percent:book.percent.map(()=>book.percent[0])}));
  for(const limits of [[],[0],[1,1],[9,8],[5.123],Array.from({length:24},(_,i)=>i+1)])
    assert.ok(!validPlan({name:"bad",limits,values:[...limits,10]}));
  assert.ok(!validPlan({...percent.plan,values:[1,1,1,1,1,1]}));
  assert.ok(!readTemplate({name:"flat",rule:{kind:"percent",value:10}}));
  assert.deepEqual(readTemplate({name:"قديم",rule:{kind:"bands",rates:percent.plan.values}})?.plan.limits,limits);
});

test("compare the same SKU, inclusive edges, fractional prices, positive cap and zero",()=>{
  const sku=product("سيروم",1500);
  for(const method of ["percent","amount"] as const) {
    const compare=book[method].map(plan=>quoteUnit(sku,{method,plan}).amount);
    assert.deepEqual(compare,method==="percent"?[105,165,240]:[100,180,230]);
  }
  assert.equal(quoteUnit(sku,amount).amount-quoteUnit(sku,percent).amount,15);
  limits.forEach((edge,i)=>{
    assert.equal(tierAt(amount.plan,edge),i);
    assert.equal(tierAt(amount.plan,edge+0.01),i+1);
  });
  assert.equal(quoteUnit({...sku,price:1500.5},percent).amount,165.5);
  assert.equal(quoteUnit({...sku,max_profit:40.94},percent).amount,40);
  assert.equal(quoteUnit({...sku,max_profit:0},amount).amount,0);
  assert.equal(quoteUnit({...sku,price:4100},amount).amount,390);
  assert.equal(quoteUnit({...sku,price:4900},amount).amount,390);
});

test("selection across categories, search, focus, protected zero, excluded offers and deleted IDs",()=>{
  const units=[product("one",1500),product("two",1200,"hair"),product("three",2000),
    {...product("deal",100),offer:{} as NonNullable<Product["offer"]>}];
  const names=units.map(p=>fold(p.name));
  const preview=(s:Scope,c=percent,unlock:string[]=[],focus?:string)=>priceGallery(units,names,s,{three:0},c,new Set(unlock),focus);
  const one=preview({...empty,query:"one"});
  assert.deepEqual(one.changes.map(p=>p.product.id),["one"]);
  const selected=new Set(["one","two","three","deal"]);
  const initial=preview({...empty,selected},percent,[],"two");
  assert.equal(initial.list[0].product.id,"two");
  assert.equal(initial.locked,1);
  assert.deepEqual(initial.skipped.map(r=>r.reason),["locked","offer"]);
  const filtered=preview({query:"two",category:"hair",selected},amount);
  assert.equal(filtered.offscreen,3);
  assert.equal(filtered.list.length,1);
  assert.deepEqual(filtered.changes.map(r=>r.change.id),["one","two"]);
  const after=preview({...empty,selected},amount,["three"]);
  assert.equal(after.changes[2].change.previous,0);
  assert.equal(after.skipped.length,1);
  assert.equal(preview({...empty,selected:new Set(["missing"])}).missing,1);
  assert.equal(preview({...empty,selected:new Set(["two"])}).list[0].reason,"outside");
});

test("5,200 sale units use one local price pass per plan with the same indexed names",t=>{
  const units=Array.from({length:5200},(_,i)=>product(String(i),300+i));
  const names=units.map(p=>fold(p.name));
  const start=performance.now();
  for(const method of ["amount","percent"] as const)for(const plan of book[method]){
    const data=priceGallery(units,names,empty,{},{method,plan},new Set());
    assert.equal(data.changes.length,5200);
    assert.equal(data.changes[5199].quote?.index,5);
  }
  t.diagnostic("Six passes on this test runner (excluding render/network): "+(performance.now()-start).toFixed(1)+" ms");
});
