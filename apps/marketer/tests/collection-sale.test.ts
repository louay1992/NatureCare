import test from "node:test";
import assert from "node:assert/strict";
import { campaigns, catalogueDesktop, collectionLayout } from "../src/live/collection/campaigns.ts";
import { cataloguePreference, changePaid, directSale } from "../src/live/collection/selling.ts";
import { catalogueResults, priceBound } from "../src/live/storefront/catalogue.ts";
import { needRequest, needResults } from "../src/live/storefront/needs.ts";
import type { Product, Catalog } from "../src/live/model.ts";

const p:Product={id:"toner",name:"تونر العسل من COSRX",description:"",category_id:"face",price:800,max_profit:400,max_order_qty:2,media:[]};
const plain:Product={...p,id:"plain",name:"غسول البشرة"};
const cream:Product={...p,id:"cream",name:"مرطب البشرة"};
const catalog:Catalog={categories:[{id:"face",name:"العناية بالبشرة"}],products:[p,plain,cream],provinces:[],areas:[]};
const now=Date.parse("2026-12-27T15:00:00Z");
const expired:Product={...p,regular_price:1000,offer:{kind:"discount",id:"d",title:"عرض",description:"",discount_type:"percent",discount_value:20,starts_at:"2026-11-01T10:00:00Z",ends_at:"2026-12-26T14:00:00Z",max_per_order:null,remaining:null}};

test("a saved zero is actionable, a missing or obsolete price and a negotiated line require review",()=>{
  assert.equal(directSale(p,0,undefined),true);
  for (const n of [undefined, NaN, -1, 401]) assert.equal(directSale(p,n,undefined),false);
  assert.equal(directSale(p,100,{product_id:p.id,qty:1,profit:80}),false);
  assert.equal(directSale(expired,0,undefined,null,now),false);
  assert.equal(directSale(p,0,undefined,{products:{toner:{state:"out",blocked:true}},multi_provinces:[]}),false);
});

test("fast sale increments only paid units, respects the server order cap and removes the last one",()=>{
  const line=changePaid(p,0,undefined,1,now)!;
  assert.deepEqual(line,{product_id:p.id,qty:1,profit:0});
  const twice=changePaid(p,0,line,1,now)!;
  assert.equal(twice.qty,2);
  assert.throws(()=>changePaid(p,0,twice,1,now));
  assert.throws(()=>changePaid(p,0,line,2,now));
  assert.throws(()=>changePaid(expired,0,undefined,1,now));
  assert.equal(changePaid(p,0,line,-1,now),null);
  assert.equal(line.qty,1);
});

test("customer price bounds use saved profits, preserve zero, omit unpriced and expired items",()=>{
  const results=(base:"piece"|"customer")=>catalogueResults(catalog,"","",{onlyFavorites:false,priceBase:base,minimum:priceBound("٨٠٠"),maximum:priceBound("٨٥٠")},"default",new Set(),now,undefined,{plain:0,cream:100}).map(item=>item.id);
  assert.deepEqual(results("customer"),["plain"]);
  assert.deepEqual(results("piece"),["toner","plain","cream"]);
  for(const order of ["low","high"] as const) {
    const found=catalogueResults({...catalog,products:[expired,plain,cream]},"","",{onlyFavorites:false,priceBase:"customer"},order,new Set(),now,undefined,{toner:0,plain:0});
    assert.equal(found[0].id,"plain");
  }
});

test("a routine budget includes the seller's saved profit and cannot fall back to cost",()=>{
  const request=needRequest("روتين بشرة بحدود ١٦٠٠ ليرة",catalog);
  const routine=(profits:Record<string,number>)=>needResults(catalog.products,request,catalog,now,null,null,profits).map(p=>p.id);
  assert.deepEqual(routine({plain:0,cream:0}),["plain","cream"]);
  assert.deepEqual(routine({plain:100,cream:0}),["plain"]);
  assert.deepEqual(routine({}),[]);
});

test("campaign artwork follows the actual product and a gift cannot be invented",()=>{
  const deck=campaigns(catalog,now);
  assert.equal(deck[0].art,"honey");
  assert.equal(deck[0].id,p.id);
  assert.doesNotMatch(deck[0].eyebrow+deck[0].action,/هدية/);
  assert.deepEqual(campaigns({...catalog,products:[plain,cream]},now),[]);
});

test("approved small phone, regular phone and desktop keep the required space for the first row",()=>{
  assert.deepEqual(collectionLayout(320,640,1),{short:true,gutter:13,columns:2,banner:74,circle:39});
  assert.equal(collectionLayout(390,844,1).banner,122);
  const desktop=catalogueDesktop(1280);
  assert.equal(desktop.grid,926);
  assert.equal(collectionLayout(desktop.grid,920,1,true).columns,4);
  assert.equal(collectionLayout(320,640,1.3).columns,1);
});

test("fast sale filters retain the saved gallery view while saving sort and explicit layout changes", () => {
  const grid = { view: "grid", sort: "default" } as const;
  const list = { view: "list", sort: "low" } as const;
  assert.deepEqual(cataloguePreference(true, grid, list), { view: "grid", sort: "low" });
  assert.deepEqual(cataloguePreference(true, list, grid), grid);
  assert.deepEqual(cataloguePreference(false, grid, list), list);
  assert.deepEqual(cataloguePreference(true, list, list), list);
});
