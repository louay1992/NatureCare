// The note a captain wrote to the customer is his: when the order moves to another captain it is cleared, so she never
// reads the previous captain's promise as the new one's (migration-reviewer, 23 December 2026).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer orders | the public note is cleared when the order moves to another captain',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const who=await customer('0944300123','أحمد');
 await call(who,'select customer_link($1,false)',[codes.sara]);
 const q=await call(who,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(who,'select customer_submit_order($1,$2,$3::jsonb)',[id(9983),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300123'},address:'المزة'})])).order;
 await c.call('cap1','select captain_set_public_note($1,$2)',[o.id,'أصل الساعة الخامسة']);
 const [{captain}]=await c.raw('select captain_id::text captain from orders where id=$1',[o.id]);
 await c.raw("insert into captains(id,name,phone,warehouse_id,active) select $1,'كابتن آخر','0999111225',warehouse_id,true from captains where id=$2",[id(9984),captain]);
 await c.raw('update delivery_areas set captain_id=$1 where id=(select area_id from orders where id=$2)',[id(9984),o.id]);
 await c.call('admin','select admin_order_reassign($1,$2,$3)',[o.id,id(9984),'تغيير الكابتن']);
 assert.equal((await call(who,'select customer_order_view($1)',[o.id])).order.public_note,null);
});
