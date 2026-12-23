// A note the customer may read, apart from the captain's internal note (phase 4.2): only the order's current captain or
// the administration writes it, at most 200 characters, and the customer reads it on her order; the internal note never
// reaches her, nor is it ever copied into the public one.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer orders | the captain writes a note the customer reads, and his internal note stays his',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300104','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[id(9965),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300104'},address:'المزة'})])).order;
 await c.call('cap1','select set_order_status($1,$2,$3)',[o.id,'no_answer','ملاحظة داخلية: الزبون لا يرد دائماً']);
 await assert.rejects(c.call('cap1','select captain_set_public_note($1,$2)',[o.id,'ح'.repeat(201)]),/200/);
 await c.call('cap1','select captain_set_public_note($1,$2)',[o.id,'سأمرّ بعد الظهر']);
 const seen=await call(ahmad,'select customer_order_view($1)',[o.id]);
 assert.equal(seen.order.public_note,'سأمرّ بعد الظهر');
 assert.equal(JSON.stringify(seen).includes('ملاحظة داخلية'),false);
 await assert.rejects(call(ahmad,'select captain_set_public_note($1,$2)',[o.id,'من الزبون']));
 await c.call('cap1','select captain_set_public_note($1,$2)',[o.id,'']);
 assert.equal((await call(ahmad,'select customer_order_view($1)',[o.id])).order.public_note,null);
});
