// A time that suits her names its offset (migration-reviewer, 23 December 2026): a time without one would be read as
// UTC, three hours off her clock in Damascus, so it is refused rather than guessed.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer orders | a suiting time without an offset is refused, not read as UTC',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300125','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[id(9987),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300125'},address:'المزة'})])).order;
 await c.call('cap1','select set_order_status($1,$2,null)',[o.id,'no_answer']);
 const [{d}]=await c.raw("select to_char((now() at time zone 'Asia/Damascus')::date+1,'YYYY-MM-DD') d");
 await assert.rejects(call(ahmad,'select customer_available_now($1,$2::jsonb)',[o.id,JSON.stringify({from:d+'T10:00:00',to:d+'T12:00:00'})]),/SUITS/);
 assert.equal((await call(ahmad,'select customer_available_now($1,$2::jsonb)',[o.id,JSON.stringify({from:d+'T10:00:00+03:00',to:d+'T12:00:00+03:00'})])).status,'ok');
});
