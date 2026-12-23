// The console's older full return (return_order) of a free-delivery order: the same -7 for the captain, once, kept by
// later updates of the order and rebuilt the same from the orders after a restore.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {freeDeliveryOrder,custody}=require('./customer-return-wage-fixture.cjs');

test('customer money | the older full return owes the captain his waived wage once, and a rebuild keeps it',async t=>{
 const {c,o}=await freeDeliveryOrder(t,'0944300063','00000000-0000-4000-8000-00000000c463');
 await c.giveBack(o.id);
 assert.equal(await custody(c,o.id),-7);
 await c.raw("update orders set customer_address=customer_address||' ', owed_amount=owed_amount where id=$1",[o.id]);
 assert.equal(await custody(c,o.id),-7);
 const [{n}]=await c.raw("select count(*)::int n from naturecare_private.custody_entries where order_id=$1 and note like 'أجر التوصيل%'",[o.id]);
 assert.equal(n,1);
 const r=await c.call('admin','select admin_order_reconciliation($1)',[o.id]);
 assert.equal(r.captain.owes,-7);
 assert.equal(r.balanced,true);
 await c.raw('select naturecare_private.rebuild_custody()');
 assert.equal(await custody(c,o.id),-7);
});
