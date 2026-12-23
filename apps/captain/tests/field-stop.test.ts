import { test } from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { canReviewCall, deliveryChanged, orderPhoto, phoneTarget, tenderOptions } from "../src/domain/field-stop.ts";
import { reviewPackingDraft, numberBags, packingLines } from "../src/domain/packing.ts";
import { roundUpdates, mergeUpdates } from "../src/domain/round-updates.ts";
import { normalizePreferences,defaults } from "../src/domain/preferences.ts";
import type { Order } from "../src/domain/types.ts";
import type { OrderReply } from "@naturecare/ui/src/orderConfirmation";

const o = { id:"o1",captain_id:"c",order_no:4,content_revision:12,status:"in_delivery",total:358102,
  customer_address:"old",order_items:[{ id:"a",product_id:"p",qty:2,unit_price:166551,products:{name:"صنف"} }] } as Order;
const frame={owner:"me",orders:[o],stock:[],notifications:[],payments:[]};

test("a dial is one phone number and a short-lived review for this active delivery only",()=>{
  assert.equal(phoneTarget("+٩٦٣ (٩٤٤) ١٢٣-٤٥٦"),"+963944123456");
  assert.equal(phoneTarget("۰۹۴۴۱۲۳۴۵۶"),"0944123456");
  for(const s of ["","*21*123#","tel:800","0,900","09+11","12","1;2"])assert.equal(phoneTarget(s),null);
  assert.ok(canReviewCall(o,"c",1000));
  for(const time of [-1,1800000])assert.equal(canReviewCall(o,"c",time),false);
  assert.equal(canReviewCall(o,"other",1),false);
  assert.equal(canReviewCall({...o,status:"delivered"},"c",50),false);
  assert.equal(canReviewCall({...o,fulfillment_type:"shipping"},"c",50),false);
});
test("confirmation rechecks prices, recipient, assignment, contents, method and dispute",()=>{
  assert.equal(deliveryChanged(o,{...o,tracking_revision:17}),false);
  for(const patch of [{total:350000},{customer_address:"new"},{captain_id:"x"},{content_revision:13},{payment_method:"shamcash_cod" as const},
    {payment_status:"paid" as const},{order_items:[]},{order_items:[{...o.order_items[0],qty:3}]}])
    assert.equal(deliveryChanged(o,{...o,...patch}),true);
  assert.ok(deliveryChanged(o,o,{approval:"dispute"} as OrderReply));
  assert.ok(deliveryChanged(o,o,{approval:"pending",review:true} as OrderReply));
  assert.deepEqual(tenderOptions(o.total),[358102,360000,400000]);
});
test("draft packing is never replayed on another version, quantity or previously matched line",()=>{
  const line=packingLines([o],numberBags([o],new Map()),{}).bags.get("o1")![0];
  const draft={a:{line,revision:o.content_revision,quantity:2}};
  const result=reviewPackingDraft(draft,[o],{});
  assert.equal(result.a.quantity,2);
  assert.throws(()=>reviewPackingDraft(draft,[o],result));
  assert.throws(()=>reviewPackingDraft(draft,[],{}));
  assert.throws(()=>reviewPackingDraft(draft,[{...o,content_revision:13}],{}));
  assert.throws(()=>reviewPackingDraft(draft,[{...o,order_items:[{...o.order_items[0],qty:1}]}],{}));
});
test("round changes are deduplicated and carry no address, account or removed order target",()=>{
  const updated={...frame,orders:[{...o,customer_address:"private",total:250000}]};
  const changes=roundUpdates(frame,updated,1);
  assert.deepEqual(changes[0].amounts,[358102,250000]);
  assert.ok(!JSON.stringify(changes).includes("private"));
  assert.equal(mergeUpdates(changes,changes).length,1);
  assert.deepEqual(roundUpdates(frame,{...updated,owner:"other"},2),[]);
  assert.equal(roundUpdates(frame,{...frame,orders:[]},3)[0].order,undefined);
  assert.equal(roundUpdates(updated,updated,4).length,0);
});
test("stock and customer reply updates propagate without inventing approvals",()=>{
  const s={product_id:"p",qty:2,reserved:2,products:{name:"منتج"}};
  const before={...frame,stock:[s],replies:{o1:{approval:"pending"} as OrderReply}};
  const after={...before,stock:[{...s,reserved:1}],replies:{o1:{approval:"dispute"} as OrderReply}};
  const updates=roundUpdates(before,after,5);
  assert.match(updates[0].label,/اعتراض/);
  assert.match(updates[1].label,/عاد للتوفّر 1/);
});
test("existing shortcuts are preserved and invalid hand and theme selections fall back",()=>{
  assert.equal(defaults.quickAction,"log");
  assert.equal(normalizePreferences({hand:"bad"}).hand,defaults.hand);
  const x=normalizePreferences({hand:"left",theme:"sun",quickAction:"page"});
  assert.deepEqual([x.hand,x.theme,x.quickAction],["left","sun","page"]);
});
test("Android privacy plugin is idempotent and refuses unknown activity hooks",()=>{
  const {instrument}=createRequire(import.meta.url)("../plugins/with-private-recents.js");
  const source="class MainActivity : ReactActivity() { override fun onCreate() { super.onCreate(null) } }";
  const code=instrument(source);
  assert.match(code,/setRecentsScreenshotEnabled\(false\)/);
  assert.match(code,/SDK_INT < 33/);
  assert.equal(instrument(code),code);
  assert.throws(()=>instrument(source+"override fun onPause(){}"));
});

test("product photos use the exact stock ID and report a label conflict before matching or showing a customer",()=>{
  const item=o.order_items[0];
  const stock={product_id:"p",qty:3,products:{name:" صنف "},image:"image-A"};
  assert.deepEqual(orderPhoto(item,stock),{uri:"image-A",mismatch:false});
  assert.equal(orderPhoto(item,{...stock,product_id:"same-name"}),null);
  assert.equal(orderPhoto({...item,product_id:undefined},{...stock,product_id:undefined}),null);
  assert.equal(orderPhoto(item,{...stock,image:null}),null);
  assert.equal(orderPhoto(item,{...stock,products:{name:"صنف آخر"}})?.mismatch,true);
});
