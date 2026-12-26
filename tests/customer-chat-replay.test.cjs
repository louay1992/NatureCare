// Customer chat (docs/customer-chat-contract.md, "The same key again"): a key answers with its message only in the room
// (and, for the customer, the store) it was written in. The same key and text in another room, or after she moved to
// another store, is key_used: nothing of the first room comes back, and nothing is lost in silence.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

test('customer chat | a key replayed in another room or store is refused, never answered with the first room',async t=>{
 const s=await chatShop(t);
 const {c}=s;
 await c.marketer('Lina',id(21),id(121),'Lina','0900000802',c.teams.B,'supB');
 s.codes.lina=await s.publish('Lina','معرض لينا');
 const muna=await s.customer('0944500003','منى');
 await s.call(muna,'select customer_link($1,false)',[s.codes.sara]);
 const a=(await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9991),'مرحبا'])).room.id;
 const b=(await s.call(muna,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9992),'مرحبا'])).room.id;
 // The seller's key of room A, with the same words, in room B.
 const first=await c.call('Sara','select seller_chat_send($1,$2,$3)',[a,id(9993),'أهلاً']);
 assert.equal(first.ok,true);
 assert.deepEqual(await c.call('Sara','select seller_chat_send($1,$2,$3)',[b,id(9993),'أهلاً']),{ok:false,code:'key_used'});
 assert.equal((await c.call('Sara','select seller_chat_send($1,$2,$3)',[a,id(9993),'أهلاً'])).again,true);
 // The customer's key in Sara's store, again after she moved to Lina's.
 await s.call(s.layla,'select customer_link($1,true)',[s.codes.lina]);
 assert.deepEqual(await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.lina,id(9991),'مرحبا']),{ok:false,code:'key_used'});
});
