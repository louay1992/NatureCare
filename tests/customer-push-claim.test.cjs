// Customer web push, phase 4.3a: the sender's side. customer_push_claim hands the due pushes, each once, to the
// customer-push function (service role only), with the browsers of whoever holds the order now and a lock-screen text
// that names no order; a push the order has moved past, or whose customer changed or unsubscribed, is dropped instead.
// customer_push_settle records what was sent, retries a failure later and gives up after five, and removes a browser
// the push service no longer knows only while its keys are unchanged. The minute tick asks the function only when a
// push is due, and nothing is scheduled by the migration. Real chain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const sub=n=>({endpoint:'https://fcm.googleapis.com/fcm/send/c'+n,p256dh:'BPk'+String(n).padStart(84,'0'),auth:'au'+String(n).padStart(20,'0')});

test('customer push | due pushes are claimed once, checked again, settled, and retried',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const service=async(sql,params)=>{await c.db.exec('reset role;set role service_role');try{return Object.values((await c.db.query(sql,params)).rows[0])[0];}finally{await c.db.exec('reset role');}};
 const place=async(who,phone,request)=>{
  await call(who,'select customer_link($1,false)',[codes.sara]);
  const q=await call(who,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
  return (await call(who,'select customer_submit_order($1,$2,$3::jsonb)',[request,q.quote.id,JSON.stringify({recipient:{name:'زبون',phone},address:'المزة'})])).order.id;
 };
 const status=(o,s)=>c.call('cap1','select set_order_status($1,$2,null)',[o,s]);
 const rows=async o=>c.raw('select id::int,kind,dropped,sent_at is not null sent,attempts,claimed_at is not null claimed from naturecare_private.customer_push_outbox where order_id=$1 order by id',[o]);
 const huda=await customer('0944300401','هدى'),rami=await customer('0944300402','رامي');
 // Saving needs the feature available (20261224050500); the tick below starts again without a function address.
 await c.raw("update naturecare_private.customer_push_settings set enabled=true,function_url='https://abcdefgh.supabase.co/functions/v1/customer-push'");
 for(const [who,n] of [[huda,1],[huda,2],[rami,3]])
  await call(who,'select customer_save_push_subscription($1,$2,$3,$4)',[sub(n).endpoint,sub(n).p256dh,sub(n).auth,'orders-v1']);
 await c.raw("update naturecare_private.customer_push_settings set enabled=true,function_url=null,quiet_from='00:00',quiet_to='00:00'");
 const a=await place(huda,'0944300401',id(9401)),b=await place(huda,'0944300401',id(9402));

 await t.test('only the service role claims',async()=>{
  await assert.rejects(call(huda,'select customer_push_claim(10)'),/permission denied/);
  await assert.rejects(c.call('admin','select customer_push_claim(10)'),/permission denied/);
 });

 await t.test('a due push is claimed once, for her browsers, with a text that names no order',async()=>{
  await status(a,'no_answer');
  const claimed=await service('select customer_push_claim(10)');
  assert.equal(claimed.length,1);
  const [m]=claimed;
  assert.deepEqual([m.kind,m.title,m.body,m.url],['missed','NatureCare','تحديث على طلبك','/orders/'+a]);
  assert.match(m.tag,/^nc-[0-9a-f]{16}$/);
  assert.equal(m.tag.includes(a.slice(0,8)),false,'the tag does not carry the order');
  const text=JSON.stringify([m.title,m.body,m.tag]);
  const [{order_no}]=await c.raw('select order_no from orders where id=$1',[a]);
  assert.equal(text.includes(String(order_no)),false,'no order number on the lock screen');
  assert.deepEqual(m.targets.map(x=>x.endpoint).sort(),[sub(1).endpoint,sub(2).endpoint]);
  assert.deepEqual(await service('select customer_push_claim(10)'),[],'a second run gets nothing while it is claimed');
  const settled=await service('select customer_push_settle($1)',[JSON.stringify({claim:m.claim,results:[{id:m.id,sent:true}]})]);
  assert.deepEqual(settled,{sent:1,retry:0,failed:0,removed:0});
  assert.deepEqual((await rows(a)).map(r=>[r.kind,r.sent]),[['missed',true]]);
 });

 await t.test('a push the order moved past, or for a customer who changed, is dropped at claim time',async()=>{
  await status(b,'in_delivery');
  // Moved past: delivered while the «on the way» push waited (queued directly, as if held).
  await c.raw("update naturecare_private.customer_push_outbox set due_at=now()+interval '1 hour' where order_id=$1",[b]);
  await c.raw("update orders set status='delivered' where id=$1",[b]).catch(()=>null);
  const held=(await rows(b)).filter(r=>r.kind==='on_the_way'&&!r.dropped);
  if(held.length){
   await c.raw("update naturecare_private.customer_push_outbox set due_at=now()-interval '1 minute' where id=$1",[held[0].id]);
   await service('select customer_push_claim(10)');
   assert.equal((await rows(b)).find(r=>r.id===held[0].id).dropped,'moved_on');
  }
  // The order now belongs to another customer: never sent to the first one.
  await status(a,'in_delivery');
  const [{id:ownedId}]=(await rows(a)).filter(r=>!r.sent&&!r.dropped);
  await c.raw("update orders set customer_account_id=(select id from customer_accounts where phone='0944300402') where id=$1",[a]);
  const claimed=await service('select customer_push_claim(10)');
  assert.equal(claimed.some(m=>m.id===ownedId),false);
  assert.equal((await rows(a)).find(r=>r.id===ownedId).dropped,'recipient');
  await c.raw("update orders set customer_account_id=(select id from customer_accounts where phone='0944300401') where id=$1",[a]);
 });

 await t.test('a failure is retried later, five failures give up, and a gone browser is removed only with its keys',async()=>{
  await status(a,'no_answer');
  for(let n=1;n<=5;n++){
   await c.raw("update naturecare_private.customer_push_outbox set due_at=now()-interval '1 minute' where order_id=$1 and sent_at is null and dropped is null",[a]);
   const [m]=await service('select customer_push_claim(10)');
   assert.ok(m,'claimed again, attempt '+n);
   const settled=await service('select customer_push_settle($1)',[JSON.stringify({claim:m.claim,results:[{id:m.id,sent:false,error:'HTTP_500'}]})]);
   assert.deepEqual(settled,n<5?{sent:0,retry:1,failed:0,removed:0}:{sent:0,retry:0,failed:1,removed:0});
  }
  const last=(await rows(a)).at(-1);
  assert.deepEqual([last.dropped,last.attempts],['failed',5]);
  const [s1]=await c.raw('select id::text,endpoint,p256dh,auth from naturecare_private.customer_push_subscriptions where endpoint=$1',[sub(1).endpoint]);
  const gone=await service('select customer_push_settle($1)',[JSON.stringify({claim:null,results:[],expired:[{...s1,p256dh:'changed'},s1]})]);
  assert.deepEqual(gone,{sent:0,retry:0,failed:0,removed:1});
  assert.equal((await c.raw('select count(*)::int n from naturecare_private.customer_push_subscriptions where endpoint=$1',[sub(1).endpoint]))[0].n,0);
 });

 await t.test('the tick asks the function only when on, configured and something is due; nothing is scheduled',async()=>{
  const tick=()=>c.raw('select naturecare_private.customer_push_tick() r').then(r=>r[0].r);
  const calls=async()=>Number((await c.raw('select count(*)::int n from net.calls'))[0].n);
  const before=await calls();
  assert.equal(await tick(),'off','no function address yet');
  await c.raw("update naturecare_private.customer_push_settings set function_url='https://example.supabase.co/functions/v1/customer-push'");
  await c.raw("insert into push_config(key,value) values('push_secret','test-secret') on conflict (key) do update set value=excluded.value");
  await c.raw("update naturecare_private.customer_push_outbox set dropped='superseded' where sent_at is null and dropped is null");
  assert.equal(await tick(),'idle');
  await status(b,'returned').catch(()=>status(a,'in_delivery'));
  await status(a,'closed');
  assert.equal(await tick(),'called');
  assert.equal(await calls(),before+1);
  await c.raw('update naturecare_private.customer_push_settings set enabled=false');
  assert.equal(await tick(),'off');
  assert.equal((await c.raw("select count(*)::int n from pg_proc where proname='customer_push_schedule'"))[0].n,1);
 });
});
