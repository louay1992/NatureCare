// Captain 3.4 on the real migration chain: the custody ledger (history and live entries with balance before and after),
// the financial centre and statements, call reminders and postponement, the order edit log that guards delivery,
// administration decisions, round closing, pickup states and the captain's server settings.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('captain 3.4 operations',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'op-admin@test',cap1:'op-cap1@test',cap2:'op-cap2@test'};
 const as=async role=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role],userId(emails[role]))]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const cap1=id(2),cap2=id(6);
 const balance=async cap=>Number((await raw('select balance from captain_balances where captain_id=$1',[cap]))[0].balance);
 const ledger=async cap=>Number((await raw('select coalesce(sum(amount),0) s from naturecare_private.custody_entries where captain_id=$1',[cap]))[0].s);
 const order=async(n,cap,status,price,qty=1)=>{
  await raw(`insert into orders(id,customer_name,customer_phone,customer_address,captain_id,status,items_total,list_total,total,delivery_fee,order_source)
   values('${id(n)}','Customer ${n}','0999${String(n).padStart(6,'0')}','Street ${n}','${cap}','${status}',${price*qty},${price*qty},${price*qty},1000,'captain_sale')`);
  await raw(`insert into order_items(order_id,product_id,qty,unit_price,list_price) values('${id(n)}','${id(1)}',${qty},${price},${price})`);
 };
 try{
  await bootstrap(db,{beforeMigration:async file=>{
   if(file!=='20261201000000_captain_operations_34.sql')return;
   // Data that exists before 3.4: one delivered order and one office payment.
   for(const e of Object.values(emails))await seedAccount(db,e);
   await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
    insert into products(id,name,price,cost) values('${id(1)}','Rose',100000,40000);
    insert into warehouses(id,name) values('${id(3)}','W1'),('${id(5)}','W2');
    insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
     ('${cap1}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',1000),
     ('${cap2}','Nour','0944000002','${emails.cap2}','${id(5)}','${userId(emails.cap2)}',1000);
    insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',100),('${id(5)}','${id(1)}',100);`);
   await db.exec(`insert into orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,total,owed_amount,delivered_at,order_source)
     values('${id(500)}','Old','0999000500','${cap1}','delivered',500000,500000,500000,500000,now()-interval '2 days','captain_sale');
    insert into captain_payments(captain_id,amount,note,created_at) values('${cap1}',200000,'old payment',now()-interval '1 day');`);
  }});

  // Orders here are plain fixtures: the private-sale guard (stock reservation, fixed holder) is covered by its own test.
  await raw('alter table orders disable trigger captain_sale_transition');
  await t.test('history is carried into the ledger and equals the balance shown so far',async()=>{
   const rows=await raw(`select kind,amount::float,source from naturecare_private.custody_entries where captain_id='${cap1}' order by at`);
   assert.deepEqual(rows,[{kind:'collection',amount:500000,source:'backfill'},{kind:'admin_payment',amount:-200000,source:'backfill'}]);
   assert.equal(await ledger(cap1),300000);assert.equal(await balance(cap1),300000);
  });

  await t.test('live entries: delivery, payment, pickup payout, correction and return, with before/after',async()=>{
   await order(601,cap1,'in_delivery',100000);
   await as('cap1');await one('select deliver_order($1,null)',[id(601)]);
   await raw(`insert into captain_payments(captain_id,amount,note) values('${cap1}',150000,'office')`);
   await raw(`insert into captain_payments(captain_id,amount,note,kind) values('${cap1}',50000,'صرف طلب القبض #4: دُفع 48000 وأجرة 2000','withdrawal')`);
   assert.equal(await ledger(cap1),await balance(cap1));
   assert.equal(await ledger(cap1),200000);
   await raw(`update orders set status='returned' where id='${id(601)}'`);
   assert.equal(await ledger(cap1),await balance(cap1),'a return reverses the collection once');
   await raw(`update orders set status='delivered' where id='${id(601)}'`);
   await raw(`update orders set owed_amount=90000 where id='${id(601)}'`);
   assert.equal(await ledger(cap1),await balance(cap1),'a corrected amount is one adjustment');
   const kinds=(await raw(`select kind from naturecare_private.custody_entries where captain_id='${cap1}' and source='live' order by seq`)).map(r=>r.kind);
   assert.deepEqual(kinds,['collection','admin_payment','pickup_payout','collection_reversal','collection','collection_adjust']);
   await as('cap1');
   const log=await one('select captain_custody_log()');
   assert.equal(Number(log.opening),300000);
   assert.equal(Number(log.closing),Number(log.opening)+Number(log.day.in)-Number(log.day.out),'closing = opening + in − out');
   for(const r of log.rows)assert.equal(Number(r.after)-Number(r.before),Number(r.amount));
   const out=await one(`select captain_custody_log(null,null,null,'out')`);
   assert.ok(out.rows.every(r=>Number(r.amount)<0));
   const full=log.rows.find(r=>r.kind==='pickup_payout'),filtered=out.rows.find(r=>r.kind==='pickup_payout');
   assert.deepEqual([filtered.before,filtered.after],[full.before,full.after],'filters keep the balances of the full ledger');
   assert.equal(Number(out.filtered.out),Number(log.day.out));assert.ok(Number(out.filtered.count)<Number(log.day.count));
   const desc=await one('select captain_custody_log(null,null,null,null,$1,true)',['']);
   assert.equal(desc.rows[0].seq,log.rows.at(-1).seq,'the order can be reversed');
   const no=String((await raw(`select order_no from orders where id='${id(601)}'`))[0].order_no);
   await as('cap1');
   const byName=await one('select captain_custody_log(null,null,null,null,$1)',['customer 601']);
   assert.ok(byName.rows.length>=2&&byName.rows.every(r=>String(r.order_no)===no),'search by customer name');
   const byNo=await one('select captain_custody_log(null,null,null,null,$1)',['#'+no]);
   assert.ok(byNo.rows.some(r=>String(r.order_no)===no),'search by order number');
   const entry=await one('select captain_custody_entry($1)',[full.seq]);
   assert.match(entry.why,/طلب القبض/);
   const empty=await one(`select captain_custody_log('2020-01-01','2020-01-01')`);
   assert.deepEqual([Number(empty.opening),Number(empty.closing),empty.rows.length],[0,0,0],'a day without entries carries its balance');
   const ov=await one('select captain_account_overview()');
   assert.equal(Number(ov.balance),await ledger(cap1));
   assert.deepEqual([Number(ov.payments.total),Number(ov.flow.count)>0],[150000,true]);
   const st=await one(`select captain_issue_statement((now() at time zone 'Asia/Damascus')::date-3,(now() at time zone 'Asia/Damascus')::date,'all')`);
   assert.match(st.reference,/^NC-ST-\d+$/);
   assert.equal(Number(st.closing),Number(st.opening)+Number(st.total_in)-Number(st.total_out));
   assert.equal(st.rows.length,8);
   await as('cap2');await assert.rejects(one('select captain_custody_entry($1)',[full.seq]),/غير موجودة/,'a captain never reads another ledger');
  });

  await t.test('call reminder: only after no answer, never in the past, edit with version, retry closes it',async()=>{
   await order(602,cap1,'in_delivery',100000);
   await as('cap1');
   await assert.rejects(one(`select captain_set_call_reminder($1,now()+interval '15 minutes',$2)`,[id(602),id(9001)]),/لم يُرد/);
   await one(`select set_order_status($1,'no_answer',null)`,[id(602)]);
   await assert.rejects(one(`select captain_set_call_reminder($1,now()-interval '1 minute',$2)`,[id(602),id(9002)]),/لاحقاً/);
   let f=await one(`select captain_set_call_reminder($1,now()+interval '15 minutes',$2)`,[id(602),id(9003)]);
   assert.equal((await one(`select captain_set_call_reminder($1,now()+interval '15 minutes',$2)`,[id(602),id(9003)])).id,f.id,'a lost reply is the same reminder');
   await assert.rejects(one(`select captain_set_call_reminder($1,now()+interval '30 minutes',$2,99)`,[id(602),id(9004)]),/جهاز آخر/);
   f=await one(`select captain_set_call_reminder($1,now()+interval '30 minutes',$2,$3)`,[id(602),id(9005),f.version]);
   assert.equal(f.version,2);
   assert.equal((await raw(`select status from orders where id='${id(602)}'`))[0].status,'no_answer','a reminder never changes the status');
   await as('cap1');await one(`select set_order_status($1,'in_delivery',null)`,[id(602)]);
   assert.equal((await raw(`select status,close_reason from naturecare_private.order_followups where id='${f.id}'`))[0].close_reason,'retried');
   await as('cap1');await one(`select set_order_status($1,'no_answer',null)`,[id(602)]);
   f=await one(`select captain_set_call_reminder($1,now()+interval '15 minutes',$2)`,[id(602),id(9006)]);
   f=await one('select captain_cancel_followup($1,$2)',[f.id,f.version]);assert.equal(f.status,'cancelled');
   // The server schedule: a due reminder becomes one notice that opens the order (and balanced mode one more after 30 min).
   await as('cap1');
   f=await one(`select captain_set_call_reminder($1,now()+interval '15 minutes',$2)`,[id(602),id(9007)]);
   await raw(`update naturecare_private.order_followups set due_at=now()-interval '1 minute' where id='${f.id}'`);
   assert.equal(Number((await raw('select naturecare_private.followups_tick() n'))[0].n),1);
   assert.equal(Number((await raw('select naturecare_private.followups_tick() n'))[0].n),0,'no second notice for the same due time');
   const notes=await raw(`select order_id,body from notifications where kind='followup_due'`);
   assert.equal(notes.length,1);assert.equal(notes[0].order_id,id(602));assert.ok(!/Customer/.test(notes[0].body),'no customer name on the lock screen');
   await as('cap1');f=await one('select captain_snooze_followup($1,15)',[f.id]);
   assert.ok(new Date(f.due_at)>new Date(),'snooze moves the reminder only');
   assert.equal((await raw(`select status from orders where id='${id(602)}'`))[0].status,'no_answer');
  });

  await t.test('postpone: valid window and reminder, folds the call reminder, escalates, ends with the order',async()=>{
   await order(603,cap1,'in_delivery',100000);
   await as('cap1');await one(`select set_order_status($1,'no_answer',null)`,[id(603)]);
   await one(`select captain_set_call_reminder($1,now()+interval '15 minutes',$2)`,[id(603),id(9010)]);
   const args=(n,from,to,remind)=>[id(603),'customer_request',null,'غداً بعد الرابعة',from,to,remind,true,id(n)];
   const q=`select captain_postpone_order($1,$2,$3,$4,now()+$5::interval,now()+$6::interval,now()+$7::interval,$8,$9)`;
   await assert.rejects(one(q,args(9011,'-1 hour','1 hour','-2 hours')),/لاحقاً/);
   await assert.rejects(one(q,args(9012,'1 day','1 day 2 hours','1 day 1 hour')),/يسبق/);
   let f=await one(q,args(9013,'1 day','1 day 2 hours','23 hours'));
   assert.equal(f.kind,'postpone');assert.equal(f.postpone_count,1);
   assert.equal((await raw(`select count(*)::int n from naturecare_private.order_followups where order_id='${id(603)}' and status='open'`))[0].n,1,'one follow-up, not two');
   await as('cap1');
   f=await one(q,args(9014,'2 days','2 days 2 hours','1 day'));
   f=await one(q,args(9015,'3 days','3 days 2 hours','2 days'));
   assert.ok(f.escalated,'the third postponement asks the administration');
   assert.equal((await raw(`select count(*)::int n from notifications where kind='followup_escalated'`))[0].n,1);
   const shared=await raw(`select shared_note,note from naturecare_private.order_followups where id='${f.id}'`);
   assert.deepEqual(shared[0],{shared_note:'غداً بعد الرابعة',note:null});
   await raw(`update orders set captain_id='${cap2}' where id='${id(603)}'`);
   assert.equal((await raw(`select captain_id from naturecare_private.order_followups where id='${f.id}'`))[0].captain_id,cap2,'responsibility moves with an accepted reassignment');
   await as('cap2');await one('select deliver_order($1,null)',[id(603)]);
   assert.equal((await raw(`select status from naturecare_private.order_followups where id='${f.id}'`))[0].status,'done');
   const ops=await one('select captain_operations()');assert.equal(ops.followups.length,0);
   assert.equal(await ledger(cap2),await balance(cap2),'postponement never adds custody');
  });

  await t.test('edits after dispatch: numbered revisions, alert data and a delivery that checks the revision',async()=>{
   await order(604,cap1,'in_delivery',300000);
   // The baseline of an order out for delivery is taken at commit.
   assert.equal((await raw(`select revision from naturecare_private.order_revisions where order_id='${id(604)}'`))[0].revision,1);
   await as('admin');
   await db.exec(`select set_config('naturecare.change_reason','خصم متفق عليه',false)`);
   await db.exec(`update orders set total=280000, items_total=280000, list_total=280000 where id='${id(604)}'`);
   const revs=await raw(`select revision,actor_kind,reason,changes from naturecare_private.order_revisions where order_id='${id(604)}' order by revision`);
   assert.equal(revs.length,2);assert.deepEqual([revs[1].revision,revs[1].actor_kind,revs[1].reason],[2,'admin','خصم متفق عليه']);
   assert.deepEqual(revs[1].changes.find(c=>c.field==='total'),{field:'total',before:300000,after:280000});
   await as('cap1');
   const ops=await one('select captain_operations()');
   const alert=ops.revisions.find(r=>r.order_id===id(604));
   assert.equal(alert.revision,2);assert.ok(alert.changes.some(c=>c.field==='total'));
   await assert.rejects(one('select captain_deliver_order($1,1,null)',[id(604)]),/تغيّر الطلب/);
   assert.equal((await raw(`select status from orders where id='${id(604)}'`))[0].status,'in_delivery','the stale confirmation stops');
   await as('cap1');await one('select captain_ack_revision($1,2)',[id(604)]);
   const seen=(await one('select captain_operations()')).revisions.find(r=>r.order_id===id(604));
   assert.equal(seen.seen,2);assert.equal(seen.changes.length,0);
   await as('cap1');
   await assert.rejects(one('select deliver_order($1,null)',[id(604)]),/تغيّر الطلب/);
   const done=await one('select captain_deliver_order($1,2,null)',[id(604)]);
   assert.equal(Number(done.owed),280000);
   assert.equal(Number((await raw(`select sum(amount) s from naturecare_private.custody_entries where order_id='${id(604)}'`))[0].s),280000,'collected once at the new value');
   await as('cap1');assert.equal((await one('select captain_deliver_order($1,2,null)',[id(604)])).status,'delivered','a repeated delivery does not collect twice');
   await assert.rejects(one('select captain_deliver_order($1,1,null)',[id(604)]),/تغيّر الطلب/);
   await assert.rejects(one('select captain_deliver_order($1,null,null)',[id(604)]),/تغيّر الطلب/);
   assert.ok(done.delivered_at);
   assert.equal(Number((await raw(`select count(*) n from naturecare_private.custody_entries where order_id='${id(604)}'`))[0].n),1);
  });

  await t.test('administration decisions: one open request per reason, answer returns to the captain',async()=>{
   await order(605,cap1,'in_delivery',100000);
   await as('cap1');
   const d=await one('select captain_request_decision($1,$2,$3,$4)',[id(605),'price','الزبون يطلب خصماً',id(9020)]);
   assert.equal((await one('select captain_request_decision($1,$2,$3,$4)',[id(605),'price','الزبون يطلب خصماً',id(9020)])).id,d.id);
   await assert.rejects(one('select captain_request_decision($1,$2,$3,$4)',[id(605),'price','مرة ثانية',id(9021)]),/مفتوح/);
   await as('admin');
   const ans=await one('select admin_answer_decision($1,$2,false)',[d.id,'موافق على 90,000']);
   assert.equal(ans.status,'answered');
   await as('cap1');
   let mine=(await one('select captain_operations()')).decisions.find(x=>x.id===d.id);
   assert.deepEqual([mine.answer,mine.seen],['موافق على 90,000',false]);
   await one('select captain_seen_decision($1)',[d.id]);
   mine=(await one('select captain_operations()')).decisions.find(x=>x.id===d.id);assert.equal(mine.seen,true);
  });

  await t.test('round closing: a numbered statement, stale previews refused, nothing moves cash or stock',async()=>{
   await as('cap1');
   const before=await ledger(cap1),stock=(await raw(`select qty from stock where warehouse_id='${id(3)}'`))[0].qty;
   await as('cap1');
   const p=await one('select captain_round_preview()');
   assert.equal(Number(p.money.closing),await ledger(cap1));
   assert.ok(p.delivered.length>=1);
   await as('cap1');
   await assert.rejects(one('select captain_close_round($1,$2)',[id(9030),Number(p.last_seq)-1]),/تغيّرت حركات الجولة/);
   const r=await one('select captain_close_round($1,$2)',[id(9031),p.last_seq]);
   assert.equal((await one('select captain_close_round($1,$2)',[id(9031),p.last_seq])).id,r.id,'a double tap is the same round');
   await assert.rejects(one('select captain_close_round($1,$2)',[id(9031),Number(p.last_seq)+1]),/محاولة/);
   await assert.rejects(one('select captain_close_round($1,$2)',[null,p.last_seq]),/محاولة/);
   await as('cap2');
   await assert.rejects(one('select captain_close_round($1,$2)',[id(9031),p.last_seq]),/محاولة/);
   assert.equal(await ledger(cap1),before);assert.equal((await raw(`select qty from stock where warehouse_id='${id(3)}'`))[0].qty,stock);
   await as('cap1');
   const next=await one('select captain_round_preview()');
   assert.equal(next.from,r.period_to,'the next round starts where the last ended');
   await as('admin');
   await assert.rejects(one('select admin_ack_round($1,$2)',[r.id,'وصل']),/إجراء يخص الكابتن/,'the captain closes it himself: nothing to review');
   assert.equal(await ledger(cap1),before);
  });

  await t.test('settings per account and pickup states',async()=>{
   await as('cap1');
   await assert.rejects(one(`select captain_save_settings('{"followup_mode":"loud"}'::jsonb)`),/غير صالح/);
   let s=await one(`select captain_save_settings('{"wa_no_answer":"مرحباً {اسم_الزبون}","followup_mode":"quiet","x":1}'::jsonb)`);
   assert.deepEqual(s,{wa_no_answer:'مرحباً {اسم_الزبون}',followup_mode:'quiet'});
   s=await one(`select captain_save_settings('{"wa_no_answer_default":true}'::jsonb)`);
   assert.deepEqual(s,{followup_mode:'quiet'},'restore the default template');
   await as('cap2');assert.deepEqual(await one('select captain_get_settings()'),{});
   await as('cap1');
   const pk=await one(`select captain_pickups('all',0)`);
   assert.equal(Number(pk.custody),await ledger(cap1));assert.deepEqual(pk.rows,[]);
  });

  await t.test('the ledger rebuilds from orders and payments (owner restore) and never blocks removing a captain',async()=>{
   const before=await ledger(cap1);
   assert.ok(Number((await raw('select naturecare_private.rebuild_custody() n'))[0].n)>0);
   assert.equal(await ledger(cap1),await balance(cap1));assert.equal(await ledger(cap1),before);
   assert.equal(await ledger(cap2),await balance(cap2));
   await raw(`insert into captains(id,name,phone,email,delivery_fee) values('${id(70)}','Temp','0944000070','temp@test',0)`);
   await raw(`insert into captain_payments(captain_id,amount,note) values('${id(70)}',10,'x')`);
   await raw(`delete from captain_payments where captain_id='${id(70)}'`);
   await raw(`delete from captains where id='${id(70)}'`);
   assert.equal(Number((await raw(`select count(*) n from naturecare_private.custody_entries where captain_id='${id(70)}'`))[0].n),0);
  });

  await t.test('new tables deny direct client access',async()=>{
   for(const table of ['naturecare_private.custody_entries','naturecare_private.order_followups','naturecare_private.order_revisions',
    'naturecare_private.order_decisions','naturecare_private.captain_rounds','naturecare_private.captain_settings']){
    await db.exec('reset role;set role authenticated');
    await assert.rejects(db.query('select * from '+table),/permission denied/);
   }
   await db.exec('reset role');
  });
 }finally{await db.close();}
});
