// Customer chat notifications (docs/customer-chat-contract.md, "Notifications"), behind customer_chat_settings.notify
// (off by default, apart from `enabled`). When on, a seller's message queues one web push per room for the customer
// (kind chat: «NatureCare», «لديك رسالة جديدة», opening /s/<code>/chat), and a customer's message leaves the seller one
// unread bell notice per room; neither names the customer, the text or a product. Reading the room settles both.
// Quiet hours are off here (00:00 to 00:00), so the test holds at any hour of the day.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chatShop,id}=require('./customer-chat-fixture.cjs');

const sub={endpoint:'https://fcm.googleapis.com/fcm/send/chat1',p256dh:'BPk'+'1'.padStart(84,'0'),auth:'au'+'1'.padStart(20,'0')};

test('customer chat | one push and one bell notice per room, nothing named, settled by reading',async t=>{
 const s=await chatShop(t);
 const {c}=s;
 const service=async(sql,params)=>{await c.db.exec('reset role;set role service_role');try{return Object.values((await c.db.query(sql,params)).rows[0])[0];}finally{await c.db.exec('reset role');}};
 await c.raw("update naturecare_private.customer_push_settings set enabled=true,function_url='https://abcdefgh.supabase.co/functions/v1/customer-push'");
 await s.call(s.layla,'select customer_save_push_subscription($1,$2,$3,$4)',[sub.endpoint,sub.p256dh,sub.auth,'orders-v1']);
 await s.call(s.layla,'select customer_push_categories($1,$2::jsonb)',[sub.endpoint,'{"chat":true}']);
 await c.raw("update naturecare_private.customer_push_settings set function_url=null,quiet_from='00:00',quiet_to='00:00'");
 const pushes=()=>c.raw("select id::int,dropped,sent_at is not null sent from naturecare_private.customer_push_outbox where kind='chat' order by id");
 const notices=()=>c.raw('select title,body,read_at is not null read from naturecare_private.marketer_notices where customer_room is not null order by created_at');
 const mine=(k,b)=>s.call(s.layla,'select customer_chat_send($1,$2,$3)',[s.codes.sara,id(k),b]);

 // notify off: nothing is queued and no notice is left.
 const room=(await mine(9971,'هل متوفر؟')).room.id;
 const hers=(k,b)=>c.call('Sara','select seller_chat_send($1,$2,$3)',[room,id(k),b]);
 await hers(9972,'نعم متوفر');
 assert.deepEqual(await pushes(),[]);
 assert.deepEqual(await notices(),[]);

 await s.switch(true,true);
 // Two messages from the seller: one push waiting for the room, the newest.
 await hers(9973,'لون وردي');await hers(9974,'وأحمر');
 const queued=await pushes();
 assert.deepEqual(queued.map(p=>p.dropped),['superseded',null]);
 const claimed=await service('select customer_push_claim(10)');
 assert.equal(claimed.length,1);
 const [m]=claimed;
 assert.deepEqual([m.kind,m.title,m.body,m.url],['chat','NatureCare','لديك رسالة جديدة','/s/'+s.codes.sara+'/chat']);
 assert.match(m.tag,/^nc-[a-f]{16}$/);
 assert.deepEqual(m.targets.map(x=>x.endpoint),[sub.endpoint]);
 assert.equal(/وردي|أحمر|ليلى|سارة|Sara/.test(JSON.stringify([m.title,m.body,m.tag,m.url])),false);
 await service('select customer_push_settle($1)',[JSON.stringify({claim:m.claim,results:[{id:m.id,sent:true}]})]);
 // Another one waits; she reads the room, and it is dropped.
 await hers(9975,'هل تريدين؟');
 assert.equal((await pushes()).at(-1).dropped,null);
 await s.call(s.layla,'select customer_chat_read($1,$2)',[room,99]);
 assert.equal((await pushes()).at(-1).dropped,'moved_on');
 assert.deepEqual(await service('select customer_push_claim(10)'),[]);

 // Two messages from her: one unread notice for Sara, naming nothing.
 await mine(9976,'نعم أريد الوردي');await mine(9977,'كم السعر؟');
 const left=await notices();
 assert.equal(left.length,1);
 assert.equal(left[0].read,false);
 assert.equal(/ليلى|الوردي|السعر|وردي/.test(left[0].title+left[0].body),false);
 await c.call('Sara','select seller_chat_read($1,$2)',[room,99]);
 assert.deepEqual((await notices()).map(n=>n.read),[true]);
 await mine(9978,'شكرًا');
 assert.deepEqual((await notices()).map(n=>n.read),[true,false]);

 // A supervisor's own store: her notice is in the leader notices, once per room, naming nothing.
 s.codes.sup=await s.publish('sup','معرض المشرفة');
 const muna=await s.customer('0944500003','منى');
 await s.call(muna,'select customer_link($1,false)',[s.codes.sup]);
 for(const k of [9979,9980])await s.call(muna,'select customer_chat_send($1,$2,$3)',[s.codes.sup,id(k),'مرحبا']);
 const lead=await c.raw("select title,body,read_at from naturecare_private.leader_notices where kind='customer_chat'");
 assert.equal(lead.length,1);
 assert.equal(/منى|مرحبا/.test(lead[0].title+lead[0].body),false);
 // Her bell opens that conversation, as a marketer's does.
 const [{page}]=await c.raw('select naturecare_private.supervisor_notice_page($1,null,null) page',[c.who('sup').uid]);
 const [{id:hers2}]=await c.raw('select r.id from naturecare_private.customer_chat_rooms r join seller_stores t on t.id=r.store_id where t.code=$1',[s.codes.sup]);
 assert.deepEqual(page.filter(n=>n.target==='customer_chat').map(n=>[n.kind,n.customer_room]),[['system',hers2]]);
});
