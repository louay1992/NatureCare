// Customer chat (docs/customer-chat-contract.md, "Channel"): chat:<inbox>:<generation> is open to the owner of that
// inbox only, at its current generation, with chat on.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

test('customer chat | her topic is hers and Sara\'s is Sara\'s, at the current generation only',async t=>{
 const s=await chatShop(t);
 const ahmad=await s.customer('0944500002','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 const room=(await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9701),'مرحبا'])).room.id;
 const herTopic=(await s.call(s.layla,'select customer_chat_sync($1)',[s.codes.sara])).topic;
 const saraTopic=(await s.c.call('Sara','select seller_chat_inbox()')).topic;
 assert.equal(await s.topic(s.layla,herTopic),true);
 assert.equal(await s.topic('Sara',saraTopic),true);
 assert.equal(await s.topic(ahmad,herTopic),false);
 assert.equal(await s.topic(s.layla,saraTopic),false);
 assert.equal(await s.topic('Sara',herTopic),false);
 for(const bad of [herTopic.toUpperCase(),herTopic+'x',herTopic.replace(/:1$/,':01'),herTopic.replace(/:1$/,':0'),'chat:'+room+':1'])
  assert.equal(await s.topic(s.layla,bad),false,bad);
 await s.c.raw('update naturecare_private.customer_chat_inboxes set generation=2 where user_id=(select user_id from customer_accounts where phone=$1)',['0944500001']);
 assert.equal(await s.topic(s.layla,herTopic),false);
 assert.equal(await s.topic(s.layla,herTopic.replace(/:1$/,':2')),true);
 await s.c.raw('update naturecare_private.live_switches set chat=false');
 assert.equal(await s.topic('Sara',saraTopic),false);
 await s.c.raw('update naturecare_private.live_switches set chat=true');
 // Realtime skips the API's gate, so the topic asks for a current subscription itself, for a customer too.
 const nextTopic=herTopic.replace(/:1$/,':2');
 assert.equal(await s.topic(s.layla,nextTopic),true);
 await s.c.raw('create or replace function public.subscription_is_current() returns boolean language sql stable as $$select false$$');
 assert.equal(await s.topic(s.layla,nextTopic),false);
 assert.equal(await s.topic('Sara',saraTopic),false);
 await s.c.raw('create or replace function public.subscription_is_current() returns boolean language sql stable as $$select true$$');
 await s.switch(false);
 assert.equal(await s.topic('Sara',saraTopic),false);
});
