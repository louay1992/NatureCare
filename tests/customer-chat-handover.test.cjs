// Customer chat (docs/customer-chat-contract.md, rules 2 and 4, and the cut-offs): a store paused stops both sides from
// sending and tells them; a store handed to another seller hides the old room from the old seller, gives the new seller
// nothing of it, and starts a new room with her; a blocked customer is cut off and moves to a new generation; a seller
// whose membership ends loses her topic.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

test('customer chat | a paused store, a store handed over, a blocked customer and a seller who left',async t=>{
 const s=await chatShop(t);
 const {c}=s;
 const kinds=async topic=>(await c.raw('select payload from realtime.messages where topic=$1',[topic])).map(m=>m.payload.kind);
 const room=(await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9961),'مرحبا'])).room.id;
 const her=()=>s.call(s.layla,'select customer_chat_sync($1)',[s.codes.sara]);
 const herTopic=(await her()).topic;
 const saraTopic=(await c.call('Sara','select seller_chat_inbox()')).topic;

 // Paused: nobody sends, both hear `access`, and the seller moves to a new generation.
 await c.raw('delete from realtime.messages');
 await c.call('Sara','select showcase_set_status($1)',['paused']);
 assert.deepEqual(await kinds(herTopic),['access']);
 assert.deepEqual(await kinds(saraTopic),['access']);
 assert.equal(await s.topic('Sara',saraTopic),false);
 const paused=await her();
 assert.deepEqual([paused.room.can_send,paused.room.why],[false,'store_closed']);
 assert.deepEqual(await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9962),'هل أنتِ هنا؟']),{ok:false,code:'store_closed'});
 assert.equal((await c.call('Sara','select seller_chat_inbox()')).rooms[0].why,'store_closed');
 assert.deepEqual(await c.call('Sara','select seller_chat_send($1,$2,$3)',[room,id(9963),'سأعود']),{ok:false,code:'store_closed'});
 await c.call('Sara','select showcase_set_status($1)',['active']);
 assert.equal((await her()).room.can_send,true);

 // A blocked customer: her topic is closed and she moves to a new generation; the seller reads again.
 await c.raw('delete from realtime.messages');
 await c.raw("update customer_accounts set status='suspended' where phone='0944500001'");
 assert.deepEqual(await kinds(herTopic),['access']);
 const saraNow=(await c.call('Sara','select seller_chat_inbox()'));
 assert.deepEqual(await kinds(saraNow.topic),['access']);
 assert.deepEqual(saraNow.rooms,[]);
 assert.equal(await s.topic(s.layla,herTopic),false);
 await c.raw("update customer_accounts set status='active' where phone='0944500001'");
 assert.equal((await her()).topic,herTopic.replace(/:1$/,':2'));
 assert.deepEqual((await c.call('Sara','select seller_chat_inbox()')).rooms.map(r=>r.id),[room]);

 // Handed to Nour: Sara sees nothing of it, Nour starts from nothing, and Layla's next message opens a new room.
 await c.marketer('Nour',id(22),id(122),'Nour','0900000803',c.teams.A,'sup');
 await c.raw('delete from realtime.messages');
 await c.raw('update seller_stores set seller_auth_id=$1 where code=$2',[c.who('Nour').uid,s.codes.sara]);
 assert.ok((await kinds(saraNow.topic)).includes('access'));
 await assert.rejects(()=>c.call('Sara','select seller_chat_inbox()'),e=>e.code==='42501');
 await c.db.exec('reset role');
 assert.deepEqual((await c.call('Nour','select seller_chat_inbox()')).rooms,[]);
 await assert.rejects(()=>c.call('Nour','select seller_chat_room($1)',[room]),e=>e.code==='42501');
 await c.db.exec('reset role');
 assert.equal((await her()).room,null);
 const fresh=await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9964),'مرحبا من جديد']);
 assert.notEqual(fresh.room.id,room);
 assert.deepEqual((await c.call('Nour','select seller_chat_inbox()')).rooms.map(r=>r.id),[fresh.room.id]);
 assert.deepEqual((await s.call(s.layla,'select customer_chat_page($1,null)',[room])).messages.map(m=>m.body),['مرحبا']);

 // Nour's membership ends: her topic is closed.
 const nourTopic=(await c.call('Nour','select seller_chat_inbox()')).topic;
 await c.raw("update marketer_memberships set status='suspended' where id=$1",[c.members.Nour]);
 assert.equal(await s.topic('Nour',nourTopic),false);
 assert.equal(Number((await c.raw('select generation from naturecare_private.customer_chat_inboxes where user_id=$1',[c.who('Nour').uid]))[0].generation),2);
});
