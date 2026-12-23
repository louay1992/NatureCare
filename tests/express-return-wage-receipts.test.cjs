// A full return through the receipts of an express order whose extra the seller paid from her profit (owner's decision,
// 23 December 2026): the captain keeps his whole wage (14), so his custody for the order ends at -7; the seller's net
// from the order is 0 (she is not charged for the extra), the points are back, and the order reads balanced.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {expressCompany,giveBack,custody,sellerNet,id}=require('./express-return-wage-fixture.cjs');

test('express money | a full return of a profit-paid express order leaves the company owing the captain the extra',async t=>{
 const c=await expressCompany(t,'xr');
 const o=await c.express();
 assert.equal(await custody(c,o),233);
 assert.equal(await sellerNet(c,o),13);
 await giveBack(c,o,id(9901));
 assert.equal(await custody(c,o),-7);
 assert.equal(await sellerNet(c,o),0);
 const r=await c.call('admin','select admin_order_reconciliation($1)',[o]);
 assert.deepEqual(r.customer,{paid:247,returned:240,net:7});
 assert.equal(r.captain.owes,-7);
 assert.equal(r.points.kept,0);
 assert.equal(r.balanced,true);
});
