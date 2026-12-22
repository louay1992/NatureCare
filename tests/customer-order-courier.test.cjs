// The captain on the order screen (docs/customer-app-plan.ar.md, section 4.4; study A16): once the order is assigned the
// customer sees her current captain's name and phone, and never a previous one's.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const contact={recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء، بناء 4'};

test('customer order courier | after a reassignment she sees the new captain only, and nobody before an assignment',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const order=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',
  ['00000000-0000-4000-8000-00000000e301',q.quote.id,JSON.stringify(contact)])).order;
 const view=async()=>(await call(ahmad,'select customer_order_view($1)',[order.id])).order;
 assert.deepEqual((await view()).courier,{name:'Sami',phone:'0944000001'});
 await c.raw(`insert into captains(id,name,phone,email,warehouse_id,active,delivery_fee) values($1,'Kamal','0944000002','kamal@test',$2,true,0)`,[id(8),id(3)]);
 await c.call('admin','select admin_order_reassign($1,$2,$3)',[order.id,id(8),'توزيع']);
 const moved=await view();
 assert.deepEqual(moved.courier,{name:'Kamal','phone':'0944000002'});
 const text=JSON.stringify(moved);
 assert.ok(!text.includes('Sami')&&!text.includes('0944000001'),'the previous captain shows');
 await c.raw("update orders set captain_id=null,status='new' where id=$1",[order.id]);
 const waiting=await view();
 assert.deepEqual([waiting.stage,waiting.stage_label,waiting.courier],['awaiting_captain','بانتظار تعيين كابتن التوصيل',null]);
});
