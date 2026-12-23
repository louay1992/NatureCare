// The console's older full return (return_order, the goals fixture's c.giveBack) of a profit-paid express order: the
// same -7 owed to the captain, the seller's net 0, and a balanced order (owner's decision, 23 December 2026).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {expressCompany,custody,sellerNet}=require('./express-return-wage-fixture.cjs');

test('express money | the older full return of a profit-paid express order owes the captain the extra',async t=>{
 const c=await expressCompany(t,'xl');
 const o=await c.express();
 await c.giveBack(o);
 assert.equal(await custody(c,o),-7);
 assert.equal(await sellerNet(c,o),0);
 const r=await c.call('admin','select admin_order_reconciliation($1)',[o]);
 assert.equal(r.captain.owes,-7);
 assert.equal(r.balanced,true);
});
