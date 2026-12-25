// Customer chat notifications (docs/customer-chat-contract.md, "Notifications"): a customer can turn chat pushes off
// (and order pushes) on one browser of hers, with customer_push_categories(endpoint, {chat, orders}). Order pushes are on
// until she says otherwise; chat pushes are off until she asks for them, because her yes names her orders only. With chat
// off on her only browser, a seller's message queues no push for her.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

const sub={endpoint:'https://fcm.googleapis.com/fcm/send/chat2',p256dh:'BPk'+'2'.padStart(84,'0'),auth:'au'+'2'.padStart(20,'0')};

test('customer chat | she turns chat pushes off on her browser, and none is queued',async t=>{
 const s=await chatShop(t);
 const {c}=s;
 await c.raw("update naturecare_private.customer_push_settings set enabled=true,function_url='https://abcdefgh.supabase.co/functions/v1/customer-push'");
 await s.call(s.layla,'select customer_save_push_subscription($1,$2,$3,$4)',[sub.endpoint,sub.p256dh,sub.auth,'orders-v1']);
 await c.raw("update naturecare_private.customer_push_settings set function_url=null,quiet_from='00:00',quiet_to='00:00'");
 await s.switch(true,true);
 const set=cats=>s.call(s.layla,'select customer_push_categories($1,$2::jsonb)',[sub.endpoint,JSON.stringify(cats)]);
 const queued=async()=>(await c.raw("select count(*)::int n from naturecare_private.customer_push_outbox where kind='chat'"))[0].n;
 // She agreed to notifications, and has said nothing of chat.
 const room=(await s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(9997),'مرحبا'])).room.id;
 await c.call('Sara','select seller_chat_send($1,$2,$3)',[room,id(9998),'أهلاً']);
 assert.equal(await queued(),0,'her yes was for her orders');
 assert.deepEqual(await set({orders:true}),{ok:true,categories:{orders:true,chat:false}});
 assert.deepEqual(await set({chat:true}),{ok:true,categories:{orders:true,chat:true}});
 await c.call('Sara','select seller_chat_send($1,$2,$3)',[room,id(9999),'تفضّلي']);
 assert.equal(await queued(),1,'she asked for chat');
 assert.deepEqual(await set({chat:false}),{ok:true,categories:{orders:true,chat:false}});
 assert.deepEqual((await s.call(s.layla,'select customer_push_status($1)',[sub.endpoint])).categories,{orders:true,chat:false});
 await c.call('Sara','select seller_chat_send($1,$2,$3)',[room,id(9970),'متوفر']);
 assert.equal(await queued(),1,'and turned it off again');
 assert.deepEqual(await set({chat:true,orders:false}),{ok:true,categories:{orders:false,chat:true}});
 // Only booleans of the known kinds; another customer's browser, or none, is not hers to change.
 await assert.rejects(()=>set({chat:'yes'}),e=>e.code==='22023');
 await c.db.exec('reset role');
 await assert.rejects(()=>set({marketing:true}),e=>e.code==='22023');
 await c.db.exec('reset role');
 const muna=await s.customer('0944500003','منى');
 assert.deepEqual(await s.call(muna,'select customer_push_categories($1,$2::jsonb)',[sub.endpoint,'{"chat":false}']),{ok:false,code:'not_subscribed'});
 const [r]=await c.raw(`select has_function_privilege('anon','public.customer_push_categories(text,jsonb)','execute') anon`);
 assert.equal(r.anon,false);
});
