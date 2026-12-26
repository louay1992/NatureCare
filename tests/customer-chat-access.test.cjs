// Customer chat (docs/customer-chat-contract.md, rule 1): exactly two people. Another customer, another seller, the
// seller's own supervisor (with her own store), a manager and an administrator are refused on every function and on
// both topics; knowing a store code or a room id opens nothing; anon has no right.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

const FUNCTIONS=['customer_chat_sync(text,bigint,uuid,bigint)','customer_chat_page(uuid,bigint,integer)',
 'customer_chat_send(text,uuid,text,jsonb,uuid)','customer_chat_read(uuid,bigint)',
 'seller_chat_inbox(bigint,text,boolean,timestamptz,integer)','seller_chat_room(uuid,bigint,bigint,integer)',
 'seller_chat_send(uuid,uuid,text,jsonb,uuid)','seller_chat_read(uuid,bigint)'];

test('customer chat | only the customer and the store\'s seller, on every function and topic',async t=>{
 const s=await chatShop(t);
 const {c}=s;
 await c.marketer('Lina',id(21),id(121),'Lina','0900000802',c.teams.B,'supB');
 s.codes.lina=await s.publish('Lina','معرض لينا');
 s.codes.sup=await s.publish('sup','معرض المشرفة');
 const ahmad=await s.customer('0944500002','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 const sent=await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9701),'مرحبا']);
 const room=sent.room.id, msg=sent.message.id;
 const herTopic=(await s.call(s.layla,'select customer_chat_sync($1)',[s.codes.sara])).topic;
 const saraTopic=(await c.call('Sara','select seller_chat_inbox()')).topic;
 const refused=async(label,fn)=>{
  await assert.rejects(fn,e=>e.code==='42501',label);
  await c.db.exec('reset role');
 };
 // Another customer of the same store: her own sync shows no room; Layla's room is closed to her.
 assert.equal((await s.call(ahmad,'select customer_chat_sync($1)',[s.codes.sara])).room,null);
 await refused('ahmad sync room',()=>s.call(ahmad,'select customer_chat_sync($1,null,$2)',[s.codes.sara,room]));
 await refused('ahmad page',()=>s.call(ahmad,'select customer_chat_page($1,null)',[room]));
 await refused('ahmad read',()=>s.call(ahmad,'select customer_chat_read($1,$2)',[room,1]));
 const his=await s.call(ahmad,'select customer_chat_send($1,$2,$3,null,$4)',[s.codes.sara,id(9702),'رد',msg]).catch(e=>e);
 assert.equal(his.code,'22023','a reply to a message of another room is refused');
 await c.db.exec('reset role');
 for(const who of ['Lina','sup','supB','manager','admin','deputy']){
  await refused(who+' room',()=>c.call(who,'select seller_chat_room($1)',[room]));
  await refused(who+' send',()=>c.call(who,'select seller_chat_send($1,$2,$3)',[room,id(9703),'x']));
  await refused(who+' read',()=>c.call(who,'select seller_chat_read($1,$2)',[room,1]));
  await refused(who+' customer sync',()=>c.call(who,'select customer_chat_sync($1)',[s.codes.sara]));
  await refused(who+' customer send',()=>c.call(who,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9704),'x']));
  assert.equal(await s.topic(who,herTopic),false,who+' on her topic');
  assert.equal(await s.topic(who,saraTopic),false,who+' on Sara\'s topic');
 }
 // Lina and the supervisor sell from their own stores: their inboxes are their own, never Sara's rooms.
 assert.deepEqual((await c.call('Lina','select seller_chat_inbox()')).rooms,[]);
 assert.deepEqual((await c.call('sup','select seller_chat_inbox()')).rooms,[]);
 for(const who of ['manager','admin','deputy'])await refused(who+' inbox',()=>c.call(who,'select seller_chat_inbox()'));
 await refused('a customer as seller',()=>s.call(s.layla,'select seller_chat_inbox()'));
 for(const f of FUNCTIONS){
  const [r]=await c.raw(`select has_function_privilege('anon','public.${f}','execute') anon,
   has_function_privilege('authenticated','public.${f}','execute') auth`);
  assert.deepEqual(r,{anon:false,auth:true},f);
 }
});
