// A partial return keeps the wage already (the waived delivery stays out of what he owes); the rest then ends the order
// at -7 for the captain, exactly once.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {freeDeliveryOrder,custody,id}=require('./customer-return-wage-fixture.cjs');

test('customer money | a partial return then the rest leaves the waived wage owed to the captain once',async t=>{
 const {c,o}=await freeDeliveryOrder(t,'0944300062','00000000-0000-4000-8000-00000000c462');
 let ctx=await c.call('admin','select order_return_context($1)',[o.id]);
 await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',[id(9862),o.id,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'قطعة']);
 assert.equal(await custody(c,o.id),108);
 ctx=await c.call('admin','select order_return_context($1)',[o.id]);
 await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',[id(9863),o.id,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'الباقي']);
 assert.equal(await custody(c,o.id),-7);
 const r=await c.call('admin','select admin_order_reconciliation($1)',[o.id]);
 assert.equal(r.balanced,true);
});
