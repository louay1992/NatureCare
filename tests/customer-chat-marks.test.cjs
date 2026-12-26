// Customer chat (docs/customer-chat-contract.md, "a read mark only counts the other side's messages"): sending does
// not move the sender's own read mark (customer_chat_write moves it today, so her unread seller replies vanish when she
// sends; this test is red until that stops), a mark never moves back, and a mark that does not move tells no one.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

test('customer chat | a read mark never moves back and only counts the other side',async t=>{
 const s=await chatShop(t);
 const mine=(k,b)=>s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(k),b]);
 const room=(await mine(9601,'سؤال')).room.id;
 const hers=(k,b)=>s.c.call('Sara','select seller_chat_send($1,$2,$3)',[room,id(k),b]);
 await hers(9602,'جواب 1');await hers(9603,'جواب 2');await mine(9604,'شكرًا');
 // Seq: 1 the customer's, 2 and 3 the seller's, 4 the customer's. Sending 4 reads nothing of the seller's.
 const view=async()=>(await s.call(s.layla,'select customer_chat_sync($1)',[s.codes.sara])).room;
 assert.deepEqual(await view().then(r=>[r.unread,r.my_read]),[2,0]);
 const read=upto=>s.call(s.layla,'select customer_chat_read($1,$2)',[room,upto]);
 assert.equal((await read(2)).my_read,2);
 assert.deepEqual(await view().then(r=>[r.unread,r.my_read]),[1,2]);
 // Backwards is ignored, and a mark past the room is cut at the other side's newest message.
 assert.equal((await read(1)).my_read,2);
 assert.equal((await read(50)).my_read,3);
 assert.deepEqual(await view().then(r=>[r.unread,r.my_read]),[0,3]);
 const seqs=async()=>(await s.c.raw('select seq from naturecare_private.customer_chat_inboxes order by user_id')).map(r=>Number(r.seq));
 const before=await seqs();
 assert.equal((await read(4)).my_read,3);
 assert.deepEqual(await seqs(),before);
 // The seller has message 1 and 4 of the customer's unread; her mark is her own and moves only when she reads.
 const inbox=await s.c.call('Sara','select seller_chat_inbox()');
 assert.deepEqual(inbox.rooms.map(r=>[r.unread,r.my_read,r.peer_read]),[[2,0,3]]);
 assert.equal((await s.c.call('Sara','select seller_chat_read($1,$2)',[room,4])).my_read,4);
 assert.equal((await s.c.call('Sara','select seller_chat_inbox()')).unread,0);
 assert.equal((await view()).peer_read,4);
});
