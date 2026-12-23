// The captain's saved orders (incentives) read an attempt at a closed address as its own reason (phase 4.2, owner's
// answer Q1: it counts exactly like an unanswered call, with its own label «العنوان مغلق»).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('captain incentives | an order followed up after a closed address is saved as «العنوان مغلق»',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300109','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[id(9972),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300109'},address:'المزة'})])).order;
 await c.call('cap1','select captain_record_attempt($1,$2,null,$3)',[o.id,'no_answer','address_closed']);
 await call(ahmad,'select customer_available_now($1)',[o.id]);
 const [f]=await c.raw("select id::text id,version from naturecare_private.order_followups where order_id=$1 and status='open'",[o.id]);
 await c.call('cap1','select captain_followup_outcome($1,$2,null,null,$3)',[f.id,'agreed',f.version]);
 const [r]=await c.raw("select naturecare_private.incentive_saved_reason(o.id,o.captain_id,now()) stall from orders o where o.id=$1",[o.id]);
 assert.equal(r.stall,'address_closed');
 const [{label}]=await c.raw("select naturecare_private.incentive_saved_label('address_closed') label");
 assert.equal(label,'العنوان مغلق');
});
