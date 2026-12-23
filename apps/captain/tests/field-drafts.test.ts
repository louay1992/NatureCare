import { test } from "node:test";
import assert from "node:assert/strict";
import { createFieldDrafts, fieldScope, fieldKey, type FieldArchive } from "../src/domain/field-drafts.ts";
import { planDraftKey, DRAFT_DURATION } from "../src/domain/plan-draft.ts";
import { numberBags, packingLines, reviewPackingDraft } from "../src/domain/packing.ts";
import type { Snapshot } from "../src/domain/types.ts";

const now = 12345678;
const s = {
  owner:"owner", captain:{id:"a"}, orders:[{
    id:"ord1", order_no:42, status:"in_delivery", captain_id:"a", tracking_revision:1,
    content_revision:2, customer_phone:"private-phone", customer_name:"private-name",
    order_items:[{id:"item",product_id:"p",qty:2,products:{name:"private-product"}}],
  }],
} as unknown as Snapshot;
const order=s.orders[0], key=planDraftKey(order), scope=fieldScope(s,"login");
const line=packingLines(s.orders,numberBags(s.orders,new Map()),{}).bags.get("ord1")![0];
function fixture(){
  let stored:FieldArchive|null=null;
  const make=()=>createFieldDrafts(async (owner,value)=>{
    assert.equal(owner,s.owner);
    stored=structuredClone(value);
  });
  const a=make();
  a.open(scope,s,{},null,now);
  a.note(order,"مسودة",now);
  a.pack({item:{line,quantity:2,revision:2}},s.orders,now);
  return {make,stored:()=>stored};
}

test("restart restores only a preview, edit replaces it and discard removes the encrypted record",()=>{
  const {make,stored}=fixture();
  assert.equal(fieldKey(s.owner),"private:owner:field-drafts");
  assert.doesNotMatch(JSON.stringify(stored()),/private-|bag|customer|price|phone/);
  const a=make(), prepared={};
  a.open(scope,s,prepared,stored(),now);
  assert.equal(a.read(key,now),"مسودة");
  assert.deepEqual(prepared,{});
  assert.deepEqual(reviewPackingDraft(a.snapshot().packing,s.orders,prepared),{item:{product:"p",quantity:2}});
  a.note(order,"بديلة",now);
  a.clear();
  assert.equal(a.read(key,now),undefined);
  assert.deepEqual(a.snapshot().packing,{});
  const b=make();
  b.open(scope,s,prepared,stored(),now);
  assert.equal(b.read(key,now),"بديلة");
  b.note(order,"",now);
  b.pack({},s.orders,now);
  assert.equal(stored(),null);
});

test("reject another login, captain, warehouse or user, malformed archives, timeouts and clock rollback",()=>{
  for(const id of [fieldScope(s,"other"),fieldScope({...s,captain:{...s.captain,id:"b"}},"login"),
    fieldScope({...s,captain:{...s.captain,warehouse_id:"b"}},"login"),
    fieldScope({...s,owner:"other"},"login"),scope]){
    const {make,stored}=fixture(), a=make();
    a.open(id,s,{},id===scope?{scope} as FieldArchive:stored(),now);
    assert.equal(a.read(key,now),undefined);
    assert.deepEqual(a.snapshot().packing,{});
    assert.equal(stored(),null);
  }
  for(const t of [now-1,now+DRAFT_DURATION]){
    const {make,stored}=fixture(), a=make();
    a.open(scope,s,{},stored(),now);
    a.expire(t);
    assert.equal(stored(),null);
    assert.deepEqual(a.snapshot().packing,{});
  }
});

test("live assignment, revision, note, state or removal invalidates both drafts",()=>{
  for(const patch of [{captain_id:"other"},{content_revision:3},{tracking_revision:2},
    {captain_note_at:"changed"},{status:"delivered" as const},null]){
    const {make,stored}=fixture(), a=make();
    a.open(scope,s,{},stored(),now);
    a.reconcile({...s,orders:patch?[{...order,...patch}]:[]},{},now);
    assert.equal(stored(),null);
    assert.deepEqual(a.snapshot().packing,{});
  }
});

test("item or preparation changes invalidate only the packing draft",()=>{
  for(const patch of [{product_id:"other"},{qty:1},null]){
    const {make,stored}=fixture(), a=make();
    const orders=[{...order,order_items:[{...order.order_items[0],...patch}]}];
    a.open(scope,{...s,orders},patch?{}:{item:{product:"p",quantity:2}},stored(),now);
    assert.deepEqual(a.snapshot().packing,{});
    assert.equal(a.read(key,now),"مسودة");
    assert.deepEqual(stored()?.pieces,[]);
  }
});

test("storage failure is visible, without losing the edit, and recovers on success",async()=>{
  let failed=true;
  const a=createFieldDrafts(async()=>{if(failed)throw Error("disk");});
  a.open(scope,s,{},null,now);
  a.note(order,"ملاحظة",now);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(a.snapshot().error,true);
  assert.equal(a.read(key,now),"ملاحظة");
  failed=false;
  a.note(order,"",now);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(a.snapshot().error,false);
});
