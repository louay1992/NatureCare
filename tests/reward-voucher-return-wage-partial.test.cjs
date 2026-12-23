// A free-delivery voucher order returned one piece at a time: the partial return keeps the captain's wage as today, then
// the rest leaves the company owing it to him (-7), once (owner's decision, 23 December 2026).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {voucherOrder,giveBack,custody,id}=require('./reward-voucher-fixture.cjs');

test('reward vouchers | a partial return then the rest owes the captain his wage once',async t=>{
 const {c,o}=await voucherOrder(t,'vq');
 await giveBack(c,o,id(9941),1);
 const mid=await custody(c,o);
 assert.ok(mid>0,'he still owes for the piece kept');
 await giveBack(c,o,id(9942),1);
 assert.equal(await custody(c,o),-7);
 assert.equal((await c.call('admin','select admin_order_reconciliation($1)',[o])).balanced,true);
});
