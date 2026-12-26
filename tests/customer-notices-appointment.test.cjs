// The customer's notification centre (20261227105000): an appointment keeps its hours and whether it is confirmed.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {noticesShop,id}=require('./customer-notices-fixture.cjs');

test('customer notices | an appointment keeps its hours and whether it is confirmed',async t=>{
 const {s,c,read,place}=await noticesShop(t);
 const order=await place(s.layla,'0944500001',id(9801));
 await c.raw(`insert into naturecare_private.order_followups(order_id,captain_id,kind,status,due_at,deliver_from,deliver_to)
   values($1,$2,'postpone','open',now(),'2027-01-05 10:00+03','2027-01-05 12:00+03')`,[order,id(2)]);
 let n=(await read()).notices[0];
 assert.deepEqual([n.event,n.detail.kind,Date.parse(n.detail.from),Date.parse(n.detail.to)],
  ['appointment','proposed',Date.parse('2027-01-05T10:00+03:00'),Date.parse('2027-01-05T12:00+03:00')]);
 await c.raw("update naturecare_private.order_followups set confirmed=true where order_id=$1 and kind='postpone' and status='open'",[order]);
 n=(await read()).notices;
 assert.deepEqual(n.filter(x=>x.event==='appointment').map(x=>x.detail.kind),['confirmed']);
});
