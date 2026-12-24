// Customer web push, phase 4.3a, the parent session's review (24 December 2026):
// - an urgent «missed» still true is never pushed back by the note the captain saves a moment later;
// - a status push, the final three included, is sent only while the order still has that status;
// - a failed push is not retried beside a newer one for the same order;
// - sent and dropped rows and recorded errors do not grow for ever, and an error keeps a code, never row values;
// - a customer keeps her 10 newest browsers, and an endpoint the sender would never call is refused at save time;
// - other order and follow-up writes do not run the push trigger at all.
// Real chain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const sub=n=>({endpoint:'https://fcm.googleapis.com/fcm/send/r'+n,p256dh:'BPk'+String(n).padStart(84,'0'),auth:'au'+String(n).padStart(20,'0')});

test('customer push | the review rules',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const one=async(q,a)=>Object.values((await c.db.query(q,a)).rows[0])[0];
 const atDamascus=async(clock,step)=>{
  await c.db.exec('reset role');
  const target=Number(await one(`select extract(epoch from ((now() at time zone 'Asia/Damascus')::date+$1::time) at time zone 'Asia/Damascus')*1000`,[clock]));
  const real=Date.now,shift=target-real();
  Date.now=()=>real()+shift;
  try{return await step();}finally{Date.now=real;}
 };
 const service=async(sql,params)=>{await c.db.exec('reset role;set role service_role');try{return Object.values((await c.db.query(sql,params)).rows[0])[0];}finally{await c.db.exec('reset role');}};
 const place=async(who,phone,request)=>{
  await call(who,'select customer_link($1,false)',[codes.sara]);
  const q=await call(who,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
  return (await call(who,'select customer_submit_order($1,$2,$3::jsonb)',[request,q.quote.id,JSON.stringify({recipient:{name:'زبون',phone},address:'المزة'})])).order.id;
 };
 const status=(o,s)=>c.call('cap1','select set_order_status($1,$2,null)',[o,s]);
 const queued=async o=>c.raw(`select id::int,kind,status,dropped,sent_at is not null sent,
   to_char(due_at at time zone 'Asia/Damascus','HH24:MI') due_clock,(due_at-created_at)<interval '1 minute' at_once
   from naturecare_private.customer_push_outbox where order_id=$1 order by id`,[o]);
 const save=(who,s)=>call(who,'select customer_save_push_subscription($1,$2,$3,$4)',[s.endpoint,s.p256dh,s.auth,'orders-v1']);

 const huda=await customer('0944300501','هدى');
 await c.raw("update naturecare_private.customer_push_settings set enabled=true,function_url='https://abcdefgh.supabase.co/functions/v1/customer-push'");
 await save(huda,sub(1));

 await t.test('«العنوان مغلق» then the note a moment later, at night: she is still told at once',async()=>{
  const o=await place(huda,'0944300501',id(9501));
  await atDamascus('23:00',async()=>{
   await status(o,'in_delivery');
   await c.call('cap1','select captain_record_attempt($1,$2,$3,$4)',[o,'no_answer',null,'address_closed']);
   await c.call('cap1','select captain_set_public_note($1,$2)',[o,'وصلت ولم أجد أحداً، أعود صباحاً']);
  });
  const live=(await queued(o)).filter(r=>!r.dropped);
  assert.deepEqual(live.map(r=>[r.kind,r.at_once]),[['note',true]],'the note takes the urgent time of the attempt it replaces');
  // A status change that ends the attempt replaces it as usual: held to 08:00.
  await atDamascus('23:10',()=>status(o,'in_delivery'));
  assert.deepEqual((await queued(o)).filter(r=>!r.dropped).map(r=>[r.kind,r.due_clock]),[['on_the_way','08:00']]);
 });

 await t.test('a final push held overnight is dropped if the order was reopened',async()=>{
  const o=await place(huda,'0944300501',id(9502));
  await atDamascus('23:30',async()=>{await status(o,'in_delivery');await c.call('cap1','select deliver_order($1,null)',[o]);});
  // Reopened without a push of its own (no trigger), as an administration correction would leave it.
  await c.db.exec('reset role;set session_replication_role=replica');
  try{await c.db.query("update orders set status='in_delivery' where id=$1",[o]);}
  finally{await c.db.exec('set session_replication_role=origin');}
  await c.raw("update naturecare_private.customer_push_outbox set due_at=now()-interval '1 minute' where order_id=$1 and dropped is null",[o]);
  await service('select customer_push_claim(10)');
  const last=(await queued(o)).at(-1);
  assert.deepEqual([last.kind,last.dropped],['delivered','moved_on']);
 });

 await t.test('a push that failed after a newer one was queued is not retried beside it',async()=>{
  const o=await place(huda,'0944300501',id(9503));
  await atDamascus('12:00',()=>status(o,'in_delivery'));
  await atDamascus('12:00',()=>status(o,'no_answer'));
  // The whole subtest on one clock, each step a minute after the last: the claim at 12:01 sees the pushes queued at
  // 12:00 whatever the real time is, and however long the queueing took.
  const [m]=(await atDamascus('12:01',()=>service('select customer_push_claim(10)'))).filter(x=>x.url==='/orders/'+o);
  await atDamascus('12:02',()=>c.call('cap1','select captain_set_public_note($1,$2)',[o,'سأعود بعد ساعة']));
  await atDamascus('12:03',()=>service('select customer_push_settle($1)',[JSON.stringify({claim:m.claim,results:[{id:m.id,sent:false,error:'HTTP_500'}]})]));
  const rows=await queued(o);
  assert.equal(rows.find(r=>r.id===m.id).dropped,'superseded');
  assert.deepEqual(rows.filter(r=>!r.dropped&&!r.sent).map(r=>r.kind),['note']);
 });

 await t.test('old rows and errors are cleared, and an error keeps only a code',async()=>{
  const o=await place(huda,'0944300501',id(9504));
  const columns=(await c.raw("select column_name from information_schema.columns where table_schema='naturecare_private' and table_name='customer_push_errors' order by 1")).map(r=>r.column_name);
  assert.deepEqual(columns,['at','code','context','id','order_id']);
  await c.raw('alter table naturecare_private.customer_push_outbox add constraint refuse_all check (false) not valid');
  try{await atDamascus('12:10',()=>status(o,'in_delivery'));}
  finally{await c.raw('alter table naturecare_private.customer_push_outbox drop constraint refuse_all');}
  const [err]=await c.raw('select code from naturecare_private.customer_push_errors order by id desc limit 1');
  assert.equal(err.code,'23514');
  const [{account}]=await c.raw("select id::text account from customer_accounts where phone='0944300501'");
  await c.raw(`insert into naturecare_private.customer_push_outbox(order_id,account_id,kind,status,created_at,due_at,sent_at)
    values($1,$2,'note','in_delivery',now()-interval '40 days',now()-interval '40 days',now()-interval '40 days')`,[o,account]);
  await c.raw(`insert into naturecare_private.customer_push_outbox(order_id,account_id,kind,status,created_at,due_at,dropped)
    values($1,$2,'note','in_delivery',now()-interval '40 days',now()-interval '40 days','superseded')`,[o,account]);
  await atDamascus('12:11',()=>status(o,'no_answer'));
  await c.raw(`insert into naturecare_private.customer_push_errors(context,code,at) select 'queue','XX000',now()-make_interval(secs=>g) from generate_series(1,1100) g`);
  await atDamascus('12:07',()=>c.raw('select naturecare_private.customer_push_tick()'));
  assert.equal((await c.raw("select count(*)::int n from naturecare_private.customer_push_outbox where created_at<now()-interval '30 days'"))[0].n,0);
  assert.ok((await c.raw('select count(*)::int n from naturecare_private.customer_push_outbox where order_id=$1',[o]))[0].n>=1,'recent rows stay');
  assert.ok((await c.raw('select count(*)::int n from naturecare_private.customer_push_errors'))[0].n<=1000);
 });

 await t.test('she keeps her 10 newest browsers, and an endpoint the sender never calls is refused',async()=>{
  await assert.rejects(save(huda,{...sub(50),endpoint:'https://push.example.test/send/x'}),/PUSH_SUBSCRIPTION/);
  for(let n=2;n<=12;n++)await save(huda,sub(n));
  const kept=(await c.raw(`select endpoint from naturecare_private.customer_push_subscriptions s join customer_accounts a on a.id=s.account_id
    where a.phone='0944300501' order by endpoint`)).map(r=>r.endpoint);
  assert.equal(kept.length,10);
  assert.equal(kept.includes(sub(1).endpoint),false,'the oldest goes');
  assert.equal(kept.includes(sub(12).endpoint),true);
 });

 await t.test('other writes do not run the push trigger',async()=>{
  const defs=(await c.raw("select tgname,pg_get_triggerdef(oid) d from pg_trigger where tgname like 'customer_push_%' order by tgname"));
  const order=defs.find(d=>d.tgname==='customer_push_order').d;
  assert.match(order,/old\.status IS DISTINCT FROM new\.status|new\.status IS DISTINCT FROM old\.status/i);
  assert.match(order,/public_note/i);
  for(const d of defs.filter(d=>d.tgname.startsWith('customer_push_followup')))assert.match(d.d,/'postpone'/);
  assert.ok(defs.filter(d=>d.tgname.startsWith('customer_push_followup')).length>=1);
 });
});
