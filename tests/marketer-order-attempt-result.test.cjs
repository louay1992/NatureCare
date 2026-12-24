// The seller reads what the attempt came to (phase 4.2b): her order list and her live «متابعة طلبك» card carry
// attempt_result, so «العنوان مغلق» is told apart from «لم يردّ الزبون», and closed reads as the customer's phone.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('marketer orders | her order list and live card carry what the attempt came to',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const who=await customer('0944300127','أحمد');
 await call(who,'select customer_link($1,false)',[codes.sara]);
 const q=await call(who,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(who,'select customer_submit_order($1,$2,$3::jsonb)',[id(9989),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300127'},address:'المزة'})])).order;
 await c.call('cap1','select captain_record_attempt($1,$2,null,$3)',[o.id,'no_answer','address_closed']);
 const row=(await c.call('Sara','select marketer_order_history()')).find(r=>r.id===o.id);
 assert.equal(row.attempt_result,'address_closed');
 const live=(await c.call('Sara','select marketer_live_orders()')).orders.find(r=>r.id===o.id);
 assert.equal(live.attempt_result,'address_closed');
 await c.call('cap1','select set_order_status($1,$2,null)',[o.id,'in_delivery']);
 assert.equal((await c.call('Sara','select marketer_order_history()')).find(r=>r.id===o.id).attempt_result,null);
});
