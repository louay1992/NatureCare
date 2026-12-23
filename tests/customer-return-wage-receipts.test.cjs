// A full return through the receipts of a free-delivery order: the captain keeps his wage, so his custody for the order
// ends at -7 (the company owes him the waived delivery), and every figure of his custody agrees.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {freeDeliveryOrder,custody,balance,ledger,returnAll,id}=require('./customer-return-wage-fixture.cjs');

test('customer money | a full return of a free-delivery order leaves the company owing the captain his waived wage',async t=>{
 const {c,o,captain}=await freeDeliveryOrder(t,'0944300061','00000000-0000-4000-8000-00000000c461');
 assert.equal(await custody(c,o.id),223);
 const r1=await returnAll(c,o.id,id(9861));
 assert.equal(r1.all_returned,true);
 assert.equal(await custody(c,o.id),-7);
 // The operational balance and the ledger read the same.
 assert.equal(await balance(c,captain),await ledger(c,captain));
 const r=await c.call('admin','select admin_order_reconciliation($1)',[o.id]);
 assert.deepEqual(r.customer,{paid:230,returned:230,net:0});
 assert.equal(r.captain.owes,-7);
 assert.equal(r.balanced,true);
 // The custody audit finds nothing to explain on the order.
 const audit=await c.raw('select naturecare_private.custody_audit_snapshot()::text s');
 assert.equal(audit[0].s.includes(o.id),false);
});
