// A full return and a cancellation on the same order cycle (docs/customer-app-plan.ar.md, phase 4; study A17 and §7): a
// full return gives back what was paid for the pieces and keeps the fees as today, reverses every share and the points
// once, and stays in «المكتملة»; an order cancelled after a missed call was never paid and moved no money.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer money | a full return reverses shares and points once; a cancelled order moved no money',async t=>{
 const {c,codes,customer,call}=await shop(t);
 await c.raw('update products set price=168000 where id=$1',[id(1)]);
 await c.raw('update delivery_areas set delivery_fee=12000 where id=$1',[c.area]);
 await c.raw('update commerce_settings set door_delivery_enabled=true, door_delivery_fee=8000');
 // Since 20261227000000 her published store follows a saved profit at once (published-price-follow.test.cjs).
 await c.call('Sara','select marketer_save_profit($1,$2)',[id(1),200]);
 assert.equal((await c.call('Sara','select showcase_open()')).changes.count,0);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 let n=0;
 const order=async qty=>{
  const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,
   JSON.stringify([{product_id:id(1),qty}]),JSON.stringify({delivery_mode:'door',door_address:{street:'شارع بغداد',building:'12',floor:'3'}})]);
  return (await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000f2'+String(++n).padStart(2,'0'),
   q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'المزة'})])).order;
 };
 const reconcile=o=>c.call('admin','select admin_order_reconciliation($1)',[o]);
 const view=async o=>(await call(ahmad,'select customer_order_view($1)',[o])).order;

 const all=await order(2);
 await c.deliver(all.id);
 assert.deepEqual((await reconcile(all.id)).points,{earned:10,reversed:0,kept:10,due:10});
 const ctx=await c.call('admin','select order_return_context($1)',[all.id]);
 const gone=await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',
  [id(97),all.id,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:2}]),'أعاد الطلب']);
 assert.deepEqual([gone.refund,gone.all_returned],[370000,true]);
 const back=await reconcile(all.id);
 assert.deepEqual(back.customer,{paid:390000,returned:370000,net:20000});
 assert.deepEqual(back.captain,{collected:370000,returned:370000,owes:0});
 assert.deepEqual(back.shares.map(s=>[s.role,s.net]),[['marketer',0],['supervisor',0]]);
 assert.deepEqual(back.points,{earned:10,reversed:10,kept:0,due:0});
 assert.equal(back.balanced,true);
 const seen=await view(all.id);
 assert.deepEqual([seen.stage,seen.stage_label,seen.returns,seen.tab],['returned','أُعيد الطلب كاملاً','full','completed']);

 const late=await order(1);
 await c.call('cap1',"select set_order_status($1,'no_answer',null)",[late.id]);
 await c.call('admin','select cancel_order($1,$2)',[late.id,'تعذر التوصيل']);
 const none=await reconcile(late.id);
 assert.deepEqual([none.customer,none.captain,none.pieces,none.shares,none.points.earned,none.balanced],
  [{paid:0,returned:0,net:0},{collected:0,returned:0,owes:0},{sold:0,returned:0,kept:0},[],0,true]);
 assert.deepEqual((await view(late.id)).timeline.map(e=>e.stage),['placed','missed_call','cancelled']);
});
