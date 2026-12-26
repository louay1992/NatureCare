// Customer chat (docs/customer-chat-contract.md, rule 4): the link decides. When she moves to another seller, neither
// side can send; she still reads her history, the seller no longer sees the room, her old channel goes quiet after one
// `access` signal, and linking again reopens the same room.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

test('customer chat | switching stores cuts the seller and keeps her history; linking again reopens it',async t=>{
 const s=await chatShop(t);
 const {c}=s;
 await c.marketer('Lina',id(21),id(121),'Lina','0900000802',c.teams.B,'supB');
 s.codes.lina=await s.publish('Lina','معرض لينا');
 const room=(await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9801),'مرحبا'])).room.id;
 await c.call('Sara','select seller_chat_send($1,$2,$3)',[room,id(9802),'أهلاً بكِ']);
 const old=(await c.call('Sara','select seller_chat_inbox()')).topic;
 await c.raw('delete from realtime.messages');
 await s.call(s.layla,'select customer_link($1,true)',[s.codes.lina]);
 // One `access` on Sara's old topic, then that topic is closed to her and a new generation is hers.
 const heard=await c.raw("select payload from realtime.messages where topic=$1",[old]);
 assert.deepEqual(heard.map(m=>m.payload.kind),['access']);
 assert.equal(heard[0].payload.id,null);
 assert.equal(await s.topic('Sara',old),false);
 const inbox=await c.call('Sara','select seller_chat_inbox()');
 assert.equal(inbox.topic,old.replace(/:1$/,':2'));
 assert.equal(await s.topic('Sara',inbox.topic),true);
 assert.deepEqual(inbox.rooms,[]);
 await assert.rejects(()=>c.call('Sara','select seller_chat_room($1)',[room]),e=>e.code==='42501');
 await c.db.exec('reset role');
 assert.deepEqual(await c.call('Sara','select seller_chat_send($1,$2,$3)',[room,id(9803),'هل أنتِ هنا؟']),{ok:false,code:'unlinked'});
 // She keeps her history, read-only.
 const away=await s.call(s.layla,'select customer_chat_sync($1)',[s.codes.sara]);
 assert.deepEqual([away.ok,away.code,away.current.code,away.room.id,away.room.can_send,away.room.why],
  [false,'linked_elsewhere',s.codes.lina,room,false,'unlinked']);
 assert.deepEqual((await s.call(s.layla,'select customer_chat_page($1,null)',[room])).messages.map(m=>m.body),['مرحبا','أهلاً بكِ']);
 assert.equal((await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9804),'x'])).code,'linked_elsewhere');
 assert.equal((await s.call(s.layla,'select customer_chat_sync($1)',[s.codes.lina])).room,null);
 // Back to Sara: the same room, open again on both sides.
 await s.call(s.layla,'select customer_link($1,true)',[s.codes.sara]);
 const back=await s.call(s.layla,'select customer_chat_sync($1)',[s.codes.sara]);
 assert.deepEqual([back.room.id,back.room.can_send,back.room.seq],[room,true,2]);
 assert.deepEqual((await c.call('Sara','select seller_chat_inbox()')).rooms.map(r=>r.id),[room]);
 assert.equal((await c.call('Sara','select seller_chat_send($1,$2,$3)',[room,id(9805),'عدتِ!'])).ok,true);
});
