// A captain's payment with the waived wage of a returned order in his custody (owner's decision, 23 December 2026): what
// he owes nets it (230 for an ordinary order less the 7 the company owes him), the console takes no more than that, and
// the -7 is never a payment of his.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {freeDeliveryOrder,returnAll,id}=require('./customer-return-wage-fixture.cjs');

test('customer money | the waived wage owed to the captain comes off what he pays, and is never a payment',async t=>{
 const {c,o,captain,codes,customer,call}=await freeDeliveryOrder(t,'0944300081','00000000-0000-4000-8000-00000000c481');
 await returnAll(c,o.id,id(9891));
 await c.raw("update customer_thresholds set active=false");
 const ali=await customer('0944300082','علي');
 await call(ali,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ali,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const paid=(await call(ali,'select customer_submit_order($1,$2,$3::jsonb)',[id(9892),q.quote.id,JSON.stringify({recipient:{name:'علي',phone:'0944300082'},address:'المزة'})])).order;
 await c.deliver(paid.id);
 const owes=async()=>Number((await c.raw('select balance::float8 n from captain_balances where captain_id=$1',[captain]))[0].n);
 assert.equal(await owes(),223);
 assert.equal(Number((await c.raw('select count(*)::int n from captain_payments where captain_id=$1',[captain]))[0].n),0);
 await assert.rejects(c.call('admin','select receive_captain_payment($1,$2,$3,$4,$5)',[id(9893),captain,230,'','delivery']),/تتجاوز/);
 await c.call('admin','select receive_captain_payment($1,$2,$3,$4,$5)',[id(9894),captain,223,'','delivery']);
 assert.equal(await owes(),0);
 assert.equal(Number((await c.raw('select coalesce(sum(amount),0)::float8 n from naturecare_private.custody_entries where captain_id=$1',[captain]))[0].n),0);
});
