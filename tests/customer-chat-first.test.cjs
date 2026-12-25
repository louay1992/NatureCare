// Customer chat (docs/customer-chat-contract.md): off until the owner turns it on, and a room exists from the first
// message only. Two tabs of one customer write into the same room, in order.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

const UUID='[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}';

test('customer chat | off by default: every function answers off',async t=>{
 const s=await chatShop(t,{on:false});
 const [settings]=await s.c.raw('select enabled,notify from naturecare_private.customer_chat_settings');
 assert.deepEqual(settings,{enabled:false,notify:false});
 const off={ok:false,code:'off'};
 assert.deepEqual(await s.call(s.layla,'select customer_chat_sync($1)',[s.codes.sara]),off);
 assert.deepEqual(await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9001),'مرحبا']),off);
 assert.deepEqual(await s.call(s.layla,'select customer_chat_page($1,$2)',[id(9002),5]),off);
 assert.deepEqual(await s.call(s.layla,'select customer_chat_read($1,$2)',[id(9002),5]),off);
 assert.deepEqual(await s.c.call('Sara','select seller_chat_inbox()'),off);
 assert.deepEqual(await s.c.call('Sara','select seller_chat_room($1)',[id(9002)]),off);
 assert.deepEqual(await s.c.call('Sara','select seller_chat_send($1,$2,$3)',[id(9002),id(9003),'أهلاً']),off);
 assert.deepEqual(await s.c.call('Sara','select seller_chat_read($1,$2)',[id(9002),1]),off);
});

test('customer chat | a room exists from the first message, and two tabs write into the same room',async t=>{
 const s=await chatShop(t);
 const before=await s.call(s.layla,'select customer_chat_sync($1)',[s.codes.sara]);
 assert.equal(before.ok,true);
 assert.match(before.topic,new RegExp(`^chat:${UUID}:1$`));
 assert.deepEqual([before.room,before.seq,before.unread,before.messages],[null,0,0,[]]);
 assert.deepEqual(before.store,{code:s.codes.sara,display_name:'معرض سارة',photo:null,reply_hours:{}});
 assert.deepEqual((await s.c.call('Sara','select seller_chat_inbox()')).rooms,[]);

 const first=await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9011),'  هل متوفر هاللون؟  ']);
 assert.equal(first.ok,true);
 assert.match(first.room.id,new RegExp(`^${UUID}$`));
 assert.deepEqual([first.message.seq,first.message.mine,first.message.body,first.message.key],[1,true,'هل متوفر هاللون؟',id(9011)]);
 assert.equal(first.room.seq,1);
 const second=await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9012),'وكم سعره؟']);
 assert.equal(second.room.id,first.room.id);
 assert.equal(second.message.seq,2);
 // c.one runs as the last caller (authenticated: "permission denied for schema naturecare_private"); c.raw as owner.
 assert.equal((await s.c.raw('select count(*)::int n from naturecare_private.customer_chat_rooms'))[0].n,1);

 const inbox=await s.c.call('Sara','select seller_chat_inbox()');
 assert.equal(inbox.unread,1);
 assert.deepEqual(inbox.rooms.map(r=>[r.id,r.name,r.seq,r.unread,r.can_send]),[[first.room.id,'ليلى',2,2,true]]);
 assert.deepEqual(inbox.rooms[0].last,{mine:false,body:'وكم سعره؟',product:null});
 const room=await s.c.call('Sara','select seller_chat_room($1)',[first.room.id]);
 assert.deepEqual(room.messages.map(m=>[m.seq,m.mine,m.body]),[[1,false,'هل متوفر هاللون؟'],[2,false,'وكم سعره؟']]);
 // Her key is hers alone.
 assert.ok(room.messages.every(m=>!('key' in m)));
});
