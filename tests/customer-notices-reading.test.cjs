// The customer's notification centre (20261227105000): reading one notice, then a whole order, settles hers; another
// customer reads none of hers.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {noticesShop,id}=require('./customer-notices-fixture.cjs');

test('customer notices | reading one, then the whole order; another customer reads none of hers',async t=>{
 const {s,read,settle,status,place,rami}=await noticesShop(t);
 const order=await place(s.layla,'0944500001',id(9801));
 await status(order,'in_delivery');
 await status(order,'no_answer');
 const before=await read();
 await settle(rami,[before.notices[0].id,null,null]);
 await settle(rami,[null,order,null]);
 assert.equal((await read()).unread,before.unread);
 assert.deepEqual(await settle(s.layla,[before.notices[0].id,null,null]),{ok:true,unread:before.unread-1});
 assert.deepEqual(await settle(s.layla,[null,order,null]),{ok:true,unread:0});
 assert.ok((await read()).notices.every(n=>n.read_at));
 await assert.rejects(settle(s.layla,[null,null,null]),/NOTICES_READ/);
 await assert.rejects(settle(s.layla,[id(1),order,null]),/NOTICES_READ/);
});
