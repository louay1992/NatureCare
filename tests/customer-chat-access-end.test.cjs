// Customer chat (docs/customer-chat-contract.md, "Channel": the generation goes up when an account's access ends): a
// seller's team switched off, or her marketer record, ends her access as her membership does. She hears `access` on her
// old topic and moves to a new generation, and while she has no access she is told nothing of her rooms.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

test('customer chat | a team or a marketer switched off cuts the seller as her membership does',async t=>{
 const s=await chatShop(t);
 const {c}=s;
 const room=(await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9995),'مرحبا'])).room.id;
 await c.call('Sara','select seller_chat_send($1,$2,$3)',[room,id(9996),'أهلاً']);
 const generation=async()=>Number((await c.raw('select generation from naturecare_private.customer_chat_inboxes where user_id=$1',[c.who('Sara').uid]))[0].generation);
 const kinds=async topic=>(await c.raw('select payload from realtime.messages where topic=$1',[topic])).map(m=>m.payload.kind);
 const topic=(await c.call('Sara','select seller_chat_inbox()')).topic;
 assert.equal(await generation(),1);
 await c.raw('delete from realtime.messages');
 await c.raw('update sales_teams set active=false where id=$1',[c.teams.A]);
 assert.deepEqual(await kinds(topic),['access']);
 assert.equal(await generation(),2);
 // Without access she is told nothing of a read in her room.
 await c.raw('delete from realtime.messages');
 assert.equal((await s.call(s.layla,'select customer_chat_read($1,$2)',[room,2])).my_read,2);
 assert.deepEqual(await kinds(topic.replace(/:1$/,':2')),[]);
 await c.raw('update sales_teams set active=true where id=$1',[c.teams.A]);
 const [{marketer_id}]=await c.raw('select marketer_id from marketer_memberships where id=$1',[c.members.Sara]);
 await c.raw('update marketers set active=false where id=$1',[marketer_id]);
 assert.equal(await generation(),3);
});
