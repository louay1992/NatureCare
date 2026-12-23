// A profit-paid express order returned one piece at a time: the partial return keeps the captain's whole wage as today,
// then the rest leaves the company owing him the extra (-7), once, with the seller's net 0.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {expressCompany,giveBack,custody,sellerNet,id}=require('./express-return-wage-fixture.cjs');

test('express money | a partial return keeps the wage, then the rest owes the captain the extra once',async t=>{
 const c=await expressCompany(t,'xp');
 const o=await c.express();
 await giveBack(c,o,id(9911),1);
 assert.equal(await custody(c,o),113);
 assert.equal(await sellerNet(c,o),3);
 await giveBack(c,o,id(9912),1);
 assert.equal(await custody(c,o),-7);
 assert.equal(await sellerNet(c,o),0);
 const r=await c.call('admin','select admin_order_reconciliation($1)',[o]);
 assert.equal(r.balanced,true);
});
