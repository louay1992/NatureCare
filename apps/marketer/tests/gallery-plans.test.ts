import test from "node:test";
import assert from "node:assert/strict";
import type { Product } from "../src/live/model.ts";
import { quoteUnit, readTemplate, tierAt, validBook, validPlan,
  type Choice, type PlanBook } from "../src/live/storefront/galleryPlans.ts";

const product = (id:string,price:number,category_id="care",max_profit=9000):Product=>({
  id,name:"منتج "+id,price,category_id,max_profit,media:[],max_order_qty:1,description:"",
});
const limits=[1000,2000,3000,4000,5000];
const plans=(values:number[][])=>values.map((v,i)=>({limits,values:v,name:"خطة "+i}));
const book:PlanBook={revision:1,percent:plans([[8,7,6,5,4,3],[12,11,10,9,8,7],[18,16,14,12,10,9]]),
  amount:plans([[60,100,130,160,190,230],[100,180,250,320,390,480],[140,230,320,410,500,600]])};
const percent:Choice={method:"percent",plan:book.percent[1]};
const amount:Choice={method:"amount",plan:book.amount[1]};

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
