// Customer web push, phase 4.3a, the migration review (24 December 2026):
// - a claim that lapsed (the function died before reporting) counts as an attempt, so a push is never repeated without
//   end, and gives up at the fifth;
// - a push older than 12 hours is never sent (the browser would drop it anyway);
// - the function address takes only this project's customer-push function, so the shared secret goes nowhere else;
// - deleting an order or an account never scans the whole queue (indexes on order_id and account_id).
// Real chain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const sub={endpoint:'https://fcm.googleapis.com/fcm/send/l1',p256dh:'BPk'+'1'.padStart(84,'0'),auth:'au'+'1'.padStart(20,'0')};

test('customer push | lapsed claims, old pushes, the function address and the indexes',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const service=async(sql,params)=>{await c.db.exec('reset role;set role service_role');try{return Object.values((await c.db.query(sql,params)).rows[0])[0];}finally{await c.db.exec('reset role');}};
 const huda=await customer('0944300601','هدى');
 await c.raw("update naturecare_private.customer_push_settings set enabled=true,function_url='https://abcdefgh.supabase.co/functions/v1/customer-push',quiet_from='00:00',quiet_to='00:00'");
 await call(huda,'select customer_save_push_subscription($1,$2,$3,$4)',[sub.endpoint,sub.p256dh,sub.auth,'orders-v1']);
 await call(huda,'select customer_link($1,false)',[codes.sara]);
 const q=await call(huda,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(huda,'select customer_submit_order($1,$2,$3::jsonb)',[id(9601),q.quote.id,JSON.stringify({recipient:{name:'هدى',phone:'0944300601'},address:'المزة'})])).order.id;
 const row=async()=>(await c.raw('select id::int,attempts,dropped,claimed_at is not null claimed from naturecare_private.customer_push_outbox where order_id=$1 order by id desc limit 1',[o]))[0];

 await t.test('a lapsed claim counts as an attempt and gives up at the fifth',async()=>{
  await c.call('cap1','select set_order_status($1,$2,null)',[o,'no_answer']);
  for(let n=1;n<=5;n++){
   const claimed=await service('select customer_push_claim(10)');
   if(n<5)assert.equal(claimed.length,1,'claimed, round '+n);
   // The function died before reporting: the lease lapses.
   await c.raw("update naturecare_private.customer_push_outbox set claimed_at=now()-interval '6 minutes' where order_id=$1 and dropped is null",[o]);
  }
  // The next run finds the fifth lapse and gives up instead of sending again.
  assert.deepEqual(await service('select customer_push_claim(10)'),[]);
  const r=await row();
  assert.deepEqual([r.dropped,r.attempts],['failed',5]);
 });

 await t.test('a push older than 12 hours is dropped, not sent',async()=>{
  await c.call('cap1','select set_order_status($1,$2,null)',[o,'closed']);
  await c.raw("update naturecare_private.customer_push_outbox set created_at=now()-interval '13 hours' where order_id=$1 and dropped is null",[o]);
  assert.deepEqual(await service('select customer_push_claim(10)'),[]);
  assert.equal((await row()).dropped,'moved_on');
 });

 await t.test('the function address takes only a project customer-push function',async()=>{
  for(const bad of ['https://example.com/functions/v1/customer-push','https://abc.supabase.co/functions/v1/send-push','https://abc.supabase.co.evil.test/functions/v1/customer-push'])
   await assert.rejects(c.raw('update naturecare_private.customer_push_settings set function_url=$1',[bad]),/check constraint/);
  await c.raw("update naturecare_private.customer_push_settings set function_url='https://abcdefgh.supabase.co/functions/v1/customer-push'");
 });

 await t.test('the queue has indexes for deleting an order or an account',async()=>{
  const defs=(await c.raw("select indexdef from pg_indexes where schemaname='naturecare_private' and tablename='customer_push_outbox'")).map(r=>r.indexdef);
  assert.ok(defs.some(d=>/\(account_id\)/.test(d)&&!/WHERE/.test(d)),'account_id');
  assert.ok(defs.some(d=>/\(order_id\)/.test(d)&&!/WHERE/.test(d)),'order_id, every row');
 });
});
