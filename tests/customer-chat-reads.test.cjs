// Customer chat (docs/customer-chat-contract.md): messages come in room order, a reader that missed some gets exactly
// what she missed, and a read mark only moves forward and only over the other side's messages.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

test('customer chat | messages in sequence, a delta after a gap, and older pages',async t=>{
 const s=await chatShop(t);
 const mine=(k,b)=>s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(k),b]);
 const room=(await mine(9501,'1')).room.id;
 const hers=(k,b)=>s.c.call('Sara','select seller_chat_send($1,$2,$3)',[room,id(k),b]);
 await hers(9502,'2');await mine(9503,'3');await hers(9504,'4');await mine(9505,'5');
 const sync=(after)=>s.call(s.layla,'select customer_chat_sync($1,null,$2,$3)',[s.codes.sara,room,after]);
 const all=await sync(null);
 assert.deepEqual(all.messages.map(m=>[m.seq,m.body,m.mine]),[[1,'1',true],[2,'2',false],[3,'3',true],[4,'4',false],[5,'5',true]]);
 assert.deepEqual([all.delta,all.more],[false,false]);
 // She had applied up to 2: she gets 3, 4 and 5 and nothing else.
 const gap=await sync(2);
 assert.deepEqual(gap.messages.map(m=>m.seq),[3,4,5]);
 assert.equal(gap.delta,true);
 assert.deepEqual((await sync(5)).messages,[]);
 // A mark from the future is not trusted: she reads the newest page again.
 assert.equal((await sync(99)).delta,false);
 const page=await s.call(s.layla,'select customer_chat_page($1,$2,$3)',[room,4,2]);
 assert.deepEqual([page.messages.map(m=>m.seq),page.more],[[2,3],true]);
 const first=await s.call(s.layla,'select customer_chat_page($1,$2,$3)',[room,2,2]);
 assert.deepEqual([first.messages.map(m=>m.seq),first.more],[[1],false]);
 const seller=await s.c.call('Sara','select seller_chat_room($1,$2)',[room,3]);
 assert.deepEqual([seller.messages.map(m=>[m.seq,m.mine]),seller.delta],[[[4,true],[5,false]],true]);
});
