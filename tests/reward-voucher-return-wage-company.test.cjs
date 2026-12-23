// The owner's decision of 23 December 2026 on reward vouchers: on a full return of an order whose delivery a voucher
// waived, the captain keeps his wage and the company owes it to him (-7), on both return paths, once, and the order reads
// balanced; the customer gets her 240 back and the seller, the supervisor and the points end at 0. A percent voucher
// waives no delivery and is unchanged: no entry, custody 0.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {voucherOrder,giveBack,custody,roleNet,id}=require('./reward-voucher-fixture.cjs');

test('reward vouchers | a full return of a free-delivery voucher order leaves the company owing the captain his wage',async t=>{
 for(const path of ['receipts','older']){
  const {c,o}=await voucherOrder(t,path==='receipts'?'vr':'vo');
  assert.equal(await custody(c,o),233);
  if(path==='receipts')await giveBack(c,o,id(9931)); else await c.giveBack(o);
  assert.equal(await custody(c,o),-7,path);
  const [{n}]=await c.raw("select count(*)::int n from naturecare_private.custody_entries where order_id=$1 and note like 'أجر التوصيل المتنازل عنه%'",[o]);
  assert.equal(n,1,path);
  const r=await c.call('admin','select admin_order_reconciliation($1)',[o]);
  assert.deepEqual(r.customer,{paid:240,returned:240,net:0},path);
  assert.deepEqual([await roleNet(c,o,'marketer'),await roleNet(c,o,'supervisor'),r.points.kept],[0,0,0],path);
  assert.equal(r.balanced,true,path);
 }
 const {c,o}=await voucherOrder(t,'vp','invoice_percent');
 await giveBack(c,o,id(9932));
 assert.equal(await custody(c,o),0);
 const [{n}]=await c.raw("select count(*)::int n from naturecare_private.custody_entries where order_id=$1 and note like 'أجر التوصيل المتنازل عنه%'",[o]);
 assert.equal(n,0);
 assert.equal((await c.call('admin','select admin_order_reconciliation($1)',[o])).balanced,true);
});
