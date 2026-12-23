// «ليس لي» belongs to the number that said it (follow-up to 20261223233000): when the order's phone really changes, the
// new recipient decides for themselves (approval back to pending, the old decision cleared, a new link), and the denial
// stays in the order's history. A new price, items or address, or the same number written another way, lifts nothing.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {express}=require('./express-fixture.cjs');

test('express | a corrected phone lifts «ليس لي» for the new recipient, nothing else does',async t=>{
 const x=await express(t);
 const oid=await x.create(642);
 const old=(await x.contract(oid)).token;
 await x.track(old,'unknown');
 assert.equal((await x.contract(oid)).approval,'unknown');
 await x.raw("update orders set customer_address='Mazza street 2' where id=$1",[oid]);
 assert.equal((await x.contract(oid)).approval,'unknown','a new address is not a new recipient');
 await x.raw("update orders set customer_phone='+963 933 000 642' where id=$1",[oid]);
 assert.equal((await x.contract(oid)).approval,'unknown','the same number written another way');
 await x.raw("update orders set customer_phone='0933999642' where id=$1",[oid]);
 const after=await x.contract(oid);
 assert.deepEqual([after.approval,after.decision_at,after.dispute],['pending',null,null]);
 await assert.rejects(x.track(old),/الرابط/);
 assert.equal((await x.raw("select count(*)::int n from naturecare_private.express_events where sale=$1 and event='unknown'",[oid]))[0].n,1);
 await x.deliver(oid);
 assert.equal((await x.order(oid)).status,'delivered');
});

test('express | a dispute stays when the phone changes',async t=>{
 const x=await express(t);
 const oid=await x.create(643);
 const token=(await x.contract(oid)).token;
 const shown=(await x.track(token)).amount;
 await x.track(token,'dispute',1,{shown,agreed:shown-10});
 await x.raw("update orders set customer_phone='0933999643' where id=$1",[oid]);
 assert.equal((await x.contract(oid)).approval,'dispute');
});
