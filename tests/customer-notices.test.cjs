// The customer's notification centre (20261227105000): her orders' events and her conversation leave rows for her alone,
// written whether the web push is on or off. The newest event of a kind replaces the unread one before it; reading an
// order, a notice, the conversation or everything settles them; pages are 50 and never repeat a row; and a failure
// here never fails the order or the message. Real chain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

test('customer notices | her orders and her conversation, hers alone, never in the way of the write',async t=>{
 const s=await chatShop(t);
 const {c}=s;
 const read=(who=s.layla,stamp=null)=>s.call(who,'select customer_notices($1)',[stamp]);
 const events=async who=>(await read(who)).notices.map(n=>[n.event,!!n.read_at]);
 const settle=(who,args)=>s.call(who,'select customer_read_notices($1,$2,$3)',args);
 const status=(o,to)=>c.call('cap1','select set_order_status($1,$2,null)',[o,to]);
 const place=async(who,phone,request)=>{
  const q=await s.call(who,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[s.codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
  return (await s.call(who,'select customer_submit_order($1,$2,$3::jsonb)',[request,q.quote.id,JSON.stringify({recipient:{name:'زبون',phone},address:'المزة'})])).order.id;
 };
 const rami=await s.customer('0944500002','رامي');
 await s.call(rami,'select customer_link($1,false)',[s.codes.sara]);

 const empty=await read();
 assert.deepEqual([empty.unread,empty.notices],[0,[]]);
 assert.deepEqual(await read(s.layla,empty.stamp),{same:true,stamp:empty.stamp,unread:0});

 const order=await place(s.layla,'0944500001',id(9801));
 const his=await place(rami,'0944500002',id(9802));

 await t.test('an order on its way, with the push off, is told to its customer and to nobody else',async()=>{
  await status(order,'in_delivery');
  const mine=await read();
  assert.equal(mine.unread,1);
  assert.notEqual(mine.stamp,empty.stamp);
  const [n]=mine.notices,[{order_no}]=await c.raw('select order_no from orders where id=$1',[order]);
  assert.deepEqual([n.event,n.order_id,String(n.order_no),n.read_at,n.code],['on_the_way',order,String(order_no),null,null]);
  assert.deepEqual(await events(rami),[]);
  assert.deepEqual(await c.raw('select 1 from naturecare_private.customer_push_outbox'),[]);
 });

 await t.test('the captain’s note and the missed call carry their facts; the same event again replaces the unread one',async()=>{
  await c.call('cap1','select captain_set_public_note($1,$2)',[order,'أعود صباحاً']);
  await status(order,'no_answer');
  await status(order,'in_delivery');
  await status(order,'closed');
  assert.deepEqual(await events(),[['missed',false],['on_the_way',false],['note',false]]);
  const note=(await read()).notices.find(n=>n.event==='note');
  assert.deepEqual(note.detail,{note:'أعود صباحاً'});
  // One he takes back is not read here either, as on the order's own page.
  const {stamp}=await read();
  await c.raw("update orders set public_note=null where id=$1",[order]);
  assert.equal((await read(s.layla,stamp)).notices.find(n=>n.event==='note').detail,null);
  await c.raw("update orders set public_note='أعود صباحاً' where id=$1",[order]);
 });

});
