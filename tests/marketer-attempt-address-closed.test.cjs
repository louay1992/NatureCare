// The seller reads the real reason of an attempt (phase 4.2, edge 3): an attempt at a closed address tells her «العنوان
// مغلق», not «لم يردّ الزبون», in her notices; a phone that was off reads «الهاتف مغلق».
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('marketer notices | an attempt at a closed address tells the seller the address was closed',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300108','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[id(9971),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300108'},address:'المزة'})])).order;
 const last=async()=>(await c.raw('select body from naturecare_private.marketer_notices where order_id=$1 order by created_at desc, id desc limit 1',[o.id]))[0]?.body;
 await c.call('cap1','select captain_record_attempt($1,$2,null,$3)',[o.id,'no_answer','address_closed']);
 assert.match(await last(),/العنوان مغلق/);
 await c.call('cap1','select set_order_status($1,$2,null)',[o.id,'closed']);
 assert.match(await last(),/الهاتف مغلق/);
});
