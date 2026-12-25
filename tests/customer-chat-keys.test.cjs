// Customer chat (docs/customer-chat-contract.md): a message is written once under its sender's key, and the body and
// rate limits hold on both sides.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

test('customer chat | the same key after a lost answer gives one message; other content under it is refused',async t=>{
 const s=await chatShop(t);
 const send=(key,body,product)=>s.call(s.layla,'select customer_chat_send($1,$2,$3,$4)',[s.codes.sara,key,body,product?JSON.stringify(product):null]);
 const first=await send(id(9101),'مرحبا');
 const again=await send(id(9101),'  مرحبا ');
 assert.equal(again.ok,true);
 assert.equal(again.again,true);
 assert.equal(again.message.id,first.message.id);
 assert.equal(again.message.seq,1);
 assert.deepEqual(await send(id(9101),'نص آخر'),{ok:false,code:'key_used'});
 assert.deepEqual(await send(id(9101),'مرحبا',{product_id:id(1)}),{ok:false,code:'key_used'});
 assert.equal((await s.c.raw('select count(*)::int n from naturecare_private.customer_chat_messages'))[0].n,1);
 // The seller's keys are hers: the same uuid from her is another message.
 const mine=await s.c.call('Sara','select seller_chat_send($1,$2,$3)',[first.room.id,id(9101),'أهلاً']);
 assert.deepEqual([mine.ok,mine.message.seq,mine.again],[true,2,undefined]);
 const twice=await s.c.call('Sara','select seller_chat_send($1,$2,$3)',[first.room.id,id(9101),'أهلاً']);
 assert.deepEqual([twice.again,twice.message.id],[true,mine.message.id]);
});

test('customer chat | a body is 1 to 1000 characters after trimming, and a sender is slowed down past the limits',async t=>{
 const s=await chatShop(t);
 const send=(key,body)=>s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,key,body]);
 assert.deepEqual(await send(id(9201),'   '),{ok:false,code:'empty'});
 assert.deepEqual(await send(id(9202),null),{ok:false,code:'empty'});
 assert.deepEqual(await send(id(9203),'ا'.repeat(1001)),{ok:false,code:'too_long'});
 assert.equal((await send(id(9204),' '+'ا'.repeat(1000)+' ')).ok,true);
 for(let i=1;i<20;i++)assert.equal((await send(id(9300+i),'رسالة '+i)).ok,true);
 assert.deepEqual(await send(id(9400),'الحادية والعشرون'),{ok:false,code:'slow_down'});
 // A minute later the minute's limit is free again, and the day's limit of 300 still holds.
 await s.c.raw("update naturecare_private.customer_chat_messages set created_at=created_at-interval '2 minutes'");
 assert.equal((await send(id(9401),'بعد دقيقة')).ok,true);
 const [room]=await s.c.raw('select id from naturecare_private.customer_chat_rooms');
 await s.c.raw(`insert into naturecare_private.customer_chat_messages(room_id,seq,sender,sender_user,key,digest,body,created_at)
  select $1,1000+g,'customer',(select sender_user from naturecare_private.customer_chat_messages limit 1),gen_random_uuid(),'x','old',now()-interval '2 hours'
  from generate_series(1,280) g`,[room.id]);
 assert.deepEqual(await send(id(9402),'كثير اليوم'),{ok:false,code:'slow_down'});
 // The seller has her own limits in the same room.
 const sara=await s.c.call('Sara','select seller_chat_send($1,$2,$3)',[room.id,id(9403),'أهلاً']);
 assert.equal(sara.ok,true);
});
