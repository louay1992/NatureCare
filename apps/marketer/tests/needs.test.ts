import test from "node:test";
import assert from "node:assert/strict";
import { needRequest, needResults, sellingCopy, suggestedProfit } from "../src/live/storefront/needs.ts";
import type { Product, Catalog } from "../src/live/model.ts";
const product=(id:string,name:string,price:number):Product=>({id,name,price,max_profit:price/10,max_order_qty:null,description:"",category_id:"skin",media:[]});
const products=[product("a","غسول",900),product("b","مرطب",1400),product("c","واقي شمس",1300)];
const catalog:Catalog={categories:[{id:"skin",name:"العناية بالبشرة"}],products,provinces:[{id:"h",name:"حمص"}],areas:[]};
test("an Arabic budget caps the full routine even when every individual price would fit",()=>{
 const need=needRequest("بدي روتين عناية بالبشرة بحدود ٣٬٠٠٠ ليرة",catalog);
 assert.equal(need.budget,3000);
 const results=needResults(products,need,catalog,Date.now(),null,null);
 assert.deepEqual(results.map(p=>p.id),["a","b"]);
});
test("governorate requests fail closed and rank eligible products by the actual cap",()=>{
 const need=needRequest("منتجات متوفرة بحمص وربحها جيد",catalog);
 assert.equal(need.province?.id,"h");
 assert.deepEqual(needResults(products,need,catalog,Date.now(),null,null),[]);
 const results=needResults(products,need,catalog,Date.now(),null,{province_id:"h",province_name:"حمص",products:{a:{scope:"all"},c:{scope:"all"}}});
 assert.deepEqual(results.map(p=>p.id),["c","a"]);
});
test("published warnings stay in both drafts without leaking margins",()=>{
 const p={...products[0],warnings:"تحذير",max_profit:9.99};
 assert.equal(suggestedProfit(p),4.99);
 const copy=sellingCopy(p,"summary","");
 for(const text of [copy.post,copy.whatsapp]){assert.match(text,/تحذير/);assert.doesNotMatch(text,/9.99|900/);}
});

test("name-only and failed assistance cannot copy catalogue descriptions into either channel",()=>{
  const p={...products[0],name:"اسم المنتج",summary:"ملخص غير معتمد",description:"وصف غير معتمد",
    ingredients:"مكوّنات غير معتمدة",usage:"استعمال غير معتمد",warnings:"تحذير إلزامي"};
  for(const field of ["name","","summary","description","usage","unknown","price","availability"]){
    for(const item of [p,{...p,summary:""}]){
      const drafts=sellingCopy(item,field,"سعر القطعة ١٠٠");
      for(const text of [drafts.post,drafts.whatsapp]){
        assert.match(text,/اسم المنتج/);assert.match(text,/سعر القطعة ١٠٠/);assert.match(text,/تحذير إلزامي/);
        assert.doesNotMatch(text,/غير معتمد|ملخص|وصف|استعمال|مكوّنات/);
        if(field!=="price"&&field!=="availability")assert.equal(text,"اسم المنتج\nسعر القطعة ١٠٠\nتحذير إلزامي");
      }
    }
  }
  assert.deepEqual(sellingCopy(p,"price",""),{post:"اسم المنتج\nتحذير إلزامي",whatsapp:"اسم المنتج\nتحذير إلزامي"});
});
