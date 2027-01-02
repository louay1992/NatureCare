// Captain 3.2.0 on the real migration chain: a withdrawal request keeps the fee of its day, goes to the captain of
// the chosen area, and is delivered only when the captain's custody covers the full amount; his custody then drops
// by the full amount (net paid plus his fee). Office payment, reassignment, return and rejection keep working.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('withdrawal delivery by the captain: fee snapshot, area captain, custody rule, receipt',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'wd-admin@test',sup:'wd-sup@test',cap1:'wd-cap1@test',cap2:'wd-cap2@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const custody=async cap=>Number((await raw('select balance from captain_balances where captain_id=$1',[cap]))[0].balance);
 let province,area,team;
 try{
  await bootstrap(db);
  await t.test('pickup audit and replay tables deny direct client access with RLS enabled',async()=>{
   const tables=['naturecare_private.pickup_operations','naturecare_private.pickup_events','naturecare_private.pickup_submissions'];
   for(const table of tables){
    const boundary=(await db.query(`select c.relrowsecurity as rls,
     has_table_privilege('anon',c.oid,'SELECT,INSERT,UPDATE,DELETE') as anon_access,
     has_table_privilege('authenticated',c.oid,'SELECT,INSERT,UPDATE,DELETE') as member_access
     from pg_class c where c.oid=$1::regclass`,[table])).rows[0];
    assert.deepEqual(boundary,{rls:true,anon_access:false,member_access:false});
    for(const role of ['anon','authenticated']){
     await db.exec('reset role;set role '+role);
     await assert.rejects(db.query('select * from '+table),/permission denied/);
    }
    await db.exec('reset role');
   }
  });
  for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into warehouses(id,name) values('${id(3)}','W1'),('${id(5)}','W2');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0),
    ('${id(6)}','Nour','0944000002','${emails.cap2}','${id(5)}','${userId(emails.cap2)}',0);
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
    ('${userId(emails.sup)}','${id(81)}','${userId(emails.admin)}','supervisor','Salma','0911000081');`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});await save('limits',null,{min:5,max:15});
  area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  team=await save('team',null,{name:'Team A',join_code:'TEAMA2026',supervisor_email:emails.sup,default_margin:10});
  const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[id(20),'marketer','Mira','0900000201',province,team,null,[],null,null,null,null,null,null]);
  await db.exec('reset role');
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(120),prepared.email,{nc_staff_request:id(20),sales_role:'marketer'}]);
  await seedSession(db,id(120));managed.Mira={email:prepared.email,uid:id(120)};
  const member=await one('select id from marketer_memberships where auth_user_id=$1',[id(120)]);
  await as('sup');await one('select commerce_decide_member($1,true)',[member]);
  await as('admin');
  await one('select earnings_admin_adjust($1,$2,$3,$4,$5)',[id(900),id(120),'reward',300000,'رصيد اختبار']);
  await one('select earnings_save_settings($1::jsonb)',[JSON.stringify({enabled:true,min:1000,fee:5000})]);

  await t.test('a request keeps the fee of its day and goes to the captain of the chosen area',async()=>{
   await as('Mira');
   await assert.rejects(one('select marketer_request_pickup($1,$2,$3,$4)',[id(401),100000,area,4900]), /تغيّرت أجرة/);
   let s=await one('select marketer_request_pickup($1,$2,$3,$4)',[id(401),100000,area,5000]);
   const w=s.withdrawals[0];
   assert.deepEqual([Number(w.amount),Number(w.fee),Number(w.net),w.captain,w.area,w.stage],[100000,5000,95000,'Sami','Mazza',null]);
   assert.deepEqual([Number(s.balance),Number(s.held),Number(s.settings.fee)],[200000,100000,5000]);
   assert.equal(s.last_area.name,'Mazza','the app can suggest her last area');
   assert.equal((await raw(`select count(*)::int n from notifications where captain_id='${id(2)}' and kind='withdrawal'`))[0].n,1);
   s=await one('select earnings_request_withdrawal($1,$2,$3)',[id(401),100000,area]);assert.equal(s.withdrawals.length,1,'a lost reply does not double the request');
   await as('admin');await one('select earnings_save_settings($1::jsonb)',[JSON.stringify({fee:7000})]);
   await as('Mira');
   await assert.rejects(one('select marketer_request_pickup($1,$2,$3,$4)',[id(401),100000,area,7000]),/تختلف/);
   await assert.rejects(one('select earnings_request_withdrawal($1,$2,$3)',[id(401),100001,area]),/تختلف/);
   const exact=await one('select marketer_request_pickup($1,$2,$3,$4)',[id(401),100000,area,5000]);
   assert.equal(exact.withdrawals.length,1,'the exact fee and request key can be retried after a tariff change');
   assert.ok((await one('select marketer_activity()')).notices.some(n=>n.pickup_id===id(401)&&n.kind==='pickup'));
   await assert.rejects(one('select earnings_request_withdrawal($1,$2,$3)',[id(402),7000,area]),/يتجاوز أجرة/);
   s=await one('select earnings_request_withdrawal($1,$2)',[id(403),20000]);
   await one('select earnings_request_withdrawal($1,$2)',[id(403),20000]);
   const waiting=await raw("select title from notifications where audience='admin' and kind='withdrawal'");
   assert.equal(waiting.length,1,'retrying an unassigned pickup must not alert the desk twice');
   assert.match(waiting[0].title,/^طلب قبض بلا كابتن #\d+$/);
   const old=s.withdrawals.find(x=>x.id===id(401)),fresh=s.withdrawals.find(x=>x.id===id(403));
   assert.equal(Number(old.fee),5000,'a fee change never touches earlier requests');
   assert.deepEqual([Number(fresh.fee),fresh.captain,fresh.area],[7000,null,null],'an older app without an area waits for the administration');
  });

  await t.test('the administration sees fee, net, area and captain, and assigns a waiting request',async()=>{
   await as('admin');const o=await one('select earnings_admin_overview()');
   const w=o.withdrawals.find(x=>x.id===id(401));
   assert.deepEqual([Number(w.fee),Number(w.net),w.area,w.captain],[5000,95000,'Mazza','Sami']);assert.ok(Number(w.request_no)>0);
   assert.equal(Number(o.settings.fee),7000);assert.deepEqual(o.captains.map(c=>c.name),['Nour','Sami']);
   await one('select earnings_admin_assign_withdrawal($1,$2)',[id(403),id(6)]);
   await as('cap2');const mine=await one('select captain_withdrawals()');
   assert.deepEqual(mine.open.map(x=>[Number(x.net),x.name,x.phone]),[[13000,'Mira','0900000201']]);
  });

  await t.test('no delivery without custody for the full amount; the note says what is missing',async()=>{
   await as('cap1');await assert.rejects(one('select captain_deliver_withdrawal($1,$2)',[id(401),95000]),/ينقصك 100000 ل.س/);
   await db.exec(`reset role;insert into orders(customer_name,customer_phone,captain_id,status,items_total,list_total,owed_amount,delivery_fee,total,delivered_at)
    values('Shop','0933000000','${id(2)}','delivered',97000,97000,97000,0,97000,now())`);
   assert.equal(await custody(id(2)),97000);
   await as('cap1');await assert.rejects(one('select captain_deliver_withdrawal($1,$2)',[id(401),95000]),/ينقصك 3000 ل.س/,'95,000 in hand is not enough: the full 100,000 is needed');
   await db.exec(`reset role;insert into orders(customer_name,customer_phone,captain_id,status,items_total,list_total,owed_amount,delivery_fee,total,delivered_at)
    values('Shop2','0933000001','${id(2)}','delivered',53000,53000,53000,0,53000,now())`);
   await as('cap2');await assert.rejects(one('select captain_deliver_withdrawal($1,$2)',[id(401),95000]),/ليس معك/);
  });

  await t.test('delivery: custody drops by the full amount, receipt, statement and repeat-safe',async()=>{
   await as('cap1');await assert.rejects(one('select captain_deliver_withdrawal($1,$2)',[id(401),100000]),/تغيّر المبلغ/);
   await one('select captain_withdrawal_stage($1,$2,null)',[id(401),'in_progress']);
   const r=await one('select captain_deliver_withdrawal($1,$2)',[id(401),95000]);
   assert.deepEqual([Number(r.amount),Number(r.fee),Number(r.net),Number(r.custody_before),Number(r.custody_after),r.name],[100000,5000,95000,150000,50000,'Mira']);
   assert.equal(await custody(id(2)),50000);
   const pay=(await raw(`select kind,amount::numeric amount,withdrawal_id,note from captain_payments where captain_id='${id(2)}'`))[0];
   assert.match(pay.note,/دُفع 95000 وأجرة 5000$/);
   assert.deepEqual([pay.kind,Number(pay.amount),pay.withdrawal_id],['withdrawal',100000,id(401)]);
   assert.equal((await raw(`select count(*)::int n from notifications where captain_id='${id(2)}' and kind='payment'`))[0].n,0,'no "payment received" notice for a payout');
   const again=await one('select captain_deliver_withdrawal($1,$2)',[id(401),95000]);
   assert.equal(Number(again.custody_after),50000);assert.equal(await custody(id(2)),50000,'a repeated call changes nothing');
   const list=await one('select captain_withdrawals()');
   assert.deepEqual([list.open.length,list.done.length,Number(list.fees_total),Number(list.custody)],[0,1,5000,50000]);
   await as('Mira');const s=await one('select earnings_my_statement()');
   const w=s.withdrawals.find(x=>x.id===id(401));
   assert.deepEqual([w.status,w.captain,Number(s.held)],['paid','Sami',20000]);
   assert.equal(Number(s.balance),180000,'nothing more leaves her balance at delivery');
  });

  await t.test('progress, return to the administration, office payment and rejection',async()=>{
   await as('cap2');await assert.rejects(one('select captain_withdrawal_stage($1,$2,null)',[id(403),'other']),/الملاحظة/);
   await one('select captain_withdrawal_stage($1,$2,null)',[id(403),'no_answer']);
   await as('admin');assert.equal((await one('select earnings_admin_overview()')).withdrawals.find(x=>x.id===id(403)).stage,'no_answer');
   await as('cap2');await assert.rejects(one('select captain_return_withdrawal($1,$2)',[id(403),'']),/سبب/);
   await one('select captain_return_withdrawal($1,$2)',[id(403),'رقمها لا يرد']);
   assert.equal((await one('select captain_withdrawals()')).open.length,0);
   assert.deepEqual((await raw("select title from notifications where audience='admin' and kind='withdrawal' order by created_at")).map(x=>x.title.replace(/\d+$/,'')),
    ['طلب قبض بلا كابتن #','أعاد الكابتن طلب القبض #'],'told when no captain takes it, and when he gives it back');
   await as('admin');let o=await one('select earnings_admin_overview()');
   assert.deepEqual([o.withdrawals.find(x=>x.id===id(403)).captain,o.withdrawals.find(x=>x.id===id(403)).stage_note],[null,'رقمها لا يرد']);
   await one('select earnings_admin_withdrawal($1,false,$2)',[id(403),'طلبت الإلغاء']);
   await as('Mira');let s=await one('select earnings_my_statement()');
   assert.deepEqual([Number(s.balance),Number(s.held)],[200000,0],'rejection releases the full amount');
   s=await one('select earnings_request_withdrawal($1,$2,$3)',[id(404),30000,area]);
   await as('admin');await one('select earnings_admin_withdrawal($1,true,$2)',[id(404),'صُرف من المكتب']);
   await as('cap1');await assert.rejects(one('select captain_deliver_withdrawal($1,$2)',[id(404),23000]),/تمت معالجة/);
  });

  await t.test('recipient snapshot, waiting edit, cancellation and console history share one reservation',async()=>{
   await as('Mira');
   const before=await one('select earnings_my_statement()');
   const args=[id(410),100000,area,7000,'المستلمة البديلة','0933123456','عند المدخل'];
   let s=await one('select marketer_submit_pickup($1,$2,$3,$4,$5,$6,$7)',args);
   let w=s.withdrawals.find(x=>x.id===id(410));
   assert.deepEqual([w.recipient_name,w.recipient_phone,w.recipient_note,w.revision],['المستلمة البديلة','0933123456','عند المدخل',0]);
   assert.deepEqual([Number(s.balance),Number(s.held)],[Number(before.balance)-100000,100000]);
   const again=await one('select marketer_submit_pickup($1,$2,$3,$4,$5,$6,$7)',args);
   assert.equal(again.withdrawals.filter(x=>x.id===id(410)).length,1);
   await assert.rejects(one('select marketer_submit_pickup($1,$2,$3,$4,$5,$6,$7)',[...args.slice(0,4),'اسم مختلف',...args.slice(5)]),/تختلف بيانات/);
   await as('cap1');
   let queue=await one('select captain_withdrawals()');
   assert.deepEqual(queue.open.find(x=>x.id===id(410)).name,'المستلمة البديلة');
   assert.deepEqual(queue.open.find(x=>x.id===id(410)).phone,'0933123456');
   assert.match(queue.open.find(x=>x.id===id(410)).stage_note,/عند المدخل/);
   await as('admin');
   let history=await one('select earnings_admin_pickups()');
   assert.ok(history.requests.some(x=>x.id===id(401)&&x.status==='paid'),'completed requests remain in console history');
   assert.ok(history.requests.some(x=>x.id===id(403)&&x.status==='rejected'),'rejected requests remain in console history');
   assert.equal(history.requests.find(x=>x.id===id(410)).recipient_name,'المستلمة البديلة');
   await as('Mira');
   const edit=[id(410),id(411),0,110000,area,7000,'المستلمة الجديدة','0933123457','الباب الثاني'];
   s=await one('select marketer_edit_pickup($1,$2,$3,$4,$5,$6,$7,$8,$9)',edit);
   assert.deepEqual([Number(s.balance),Number(s.held)],[Number(before.balance)-110000,110000]);
   s=await one('select marketer_edit_pickup($1,$2,$3,$4,$5,$6,$7,$8,$9)',edit);
   assert.equal(Number(s.held),110000,'lost edit reply reserves the difference once');
   const retryEdit=(i,value)=>one('select marketer_edit_pickup($1,$2,$3,$4,$5,$6,$7,$8,$9)',edit.with(i,value));
   const lostCreate=await one('select marketer_submit_pickup($1,$2,$3,$4,$5,$6,$7)',args);
   assert.equal(Number(lostCreate.held),110000,'an old create replay must not undo a later edit');
   await assert.rejects(one('select marketer_submit_pickup($1,$2,$3,$4,$5,$6,$7)',[edit[0],...edit.slice(3)]),/تختلف/);
   await retryEdit(3,'110000.00');
   await retryEdit(6,' المستلمة الجديدة ');
   for(const [i,value] of [[0,null],[2,1],[3,120000],[4,id(888)],[5,1],[6,'اسم آخر'],[7,'0933123459'],[8,null]]){
    await assert.rejects(retryEdit(i,value),/محاولة|تختلف/);
   }
   await assert.rejects(one('select marketer_cancel_pickup($1,$2,$3)',[edit[0],edit[1],0]),/محاولة/);
   await assert.rejects(one('select marketer_edit_pickup($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id(410),id(412),0,120000,area,7000,'المستلمة الجديدة','0933123457',null]),/تغيّر الطلب/);
   await as('cap1');await one('select captain_withdrawal_stage($1,$2,null)',[id(410),'in_progress']);
   await as('Mira');
   await assert.rejects(one('select marketer_edit_pickup($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id(410),id(413),1,120000,area,7000,'المستلمة الجديدة','0933123457',null]),/قبل بدء التنفيذ/);
   await assert.rejects(one('select marketer_cancel_pickup($1,$2,$3)',[id(410),id(415),2]),/بدأ تنفيذ/);
   await as('cap1');await one('select captain_return_withdrawal($1,$2)',[id(410),'إعادة للانتظار']);
   await as('Mira');
   const current=(await one('select earnings_my_statement()')).withdrawals.find(x=>x.id===id(410));
   s=await one('select marketer_cancel_pickup($1,$2,$3)',[id(410),id(414),current.revision]);
   w=s.withdrawals.find(x=>x.id===id(410));
   assert.deepEqual([w.status,w.cancelled_by_owner,Number(s.balance),Number(s.held)],['rejected',true,Number(before.balance),0]);
   await assert.rejects(one('select marketer_cancel_pickup($1,$2,$3)',[id(410),id(414),current.revision+1]),/تختلف/);
   const repeat=await one('select marketer_cancel_pickup($1,$2,$3)',[id(410),id(414),current.revision]);
   assert.equal(Number(repeat.balance),Number(before.balance),'lost cancellation reply releases the full reservation once');
   assert.ok(w.events.some(e=>e.kind==='edited')&&w.events.some(e=>e.kind==='cancelled'));
   await assert.rejects(one('select earnings_admin_pickups()'),/يلزم حساب الإدارة/);
   await as('cap1');await assert.rejects(one('select captain_deliver_withdrawal($1,$2)',[id(410),103000]),/طلب القبض ليس معك/);
  });

  await t.test('saved fee survives recipient edits after tariff changes and debt allows release',async()=>{
   await as('Mira');
   let state=await one('select marketer_submit_pickup($1,$2,$3,$4,$5,$6,$7)',[id(420),20000,area,7000,'مستلمة الاختبار','0933123456',null]);
   await as('admin');
   await one('select earnings_save_settings($1::jsonb)',[JSON.stringify({fee:9000})]);
   await one('select earnings_admin_adjust($1,$2,$3,$4,$5)',[id(421),id(120),'deduction',500000,'تسوية اختبار معزولة']);
   await as('Mira');
   state=await one('select marketer_edit_pickup($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id(420),id(422),0,20000,area,7000,'مستلمة جديدة','0933123457',null]);
   let row=state.withdrawals.find(x=>x.id===id(420));
   assert.equal(Number(row.fee),7000,'same-area recipient edits retain the saved fee');
   const debt=Number(state.balance);
   assert.ok(debt<0);
   state=await one('select marketer_edit_pickup($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id(420),id(423),row.revision,15000,area,7000,'مستلمة جديدة','0933123457',null]);
   assert.equal(Number(state.balance),debt+5000,'reducing a reservation releases money even with negative available balance');
   row=state.withdrawals.find(x=>x.id===id(420));
   state=await one('select marketer_cancel_pickup($1,$2,$3)',[id(420),id(424),row.revision]);
   assert.equal(Number(state.held),0);
  });

  await t.test('captain confirmation protects same-net recipient edits and retries after delivery',async()=>{
   await as('admin');
   await one('select earnings_admin_adjust($1,$2,$3,$4,$5)',[id(430),id(120),'reward',600000,'رصيد اختبار التزامن']);
   await as('Mira');
   let state=await one('select marketer_submit_pickup($1,$2,$3,$4,$5,$6,$7)',[id(431),10000,area,9000,'المستلمة الأولى','0933123456',null]);
   const original=state.withdrawals.find(x=>x.id===id(431));
   state=await one('select marketer_edit_pickup($1,$2,$3,$4,$5,$6,$7,$8,$9)',[id(431),id(432),original.revision,10000,area,9000,'المستلمة الثانية','0933123457',null]);
   const changed=state.withdrawals.find(x=>x.id===id(431));
   await as('cap1');
   await assert.rejects(one('select captain_deliver_withdrawal($1,$2)',[id(431),1000]),/حدّث تطبيق الكابتن/);
   await assert.rejects(one('select captain_confirm_pickup($1,$2,$3)',[id(431),1000,original.revision]),/تغيّرت بيانات/);
   const before=await custody(id(2));
   assert.equal(await one('select captain_pickup_receipt($1)',[id(431)]),null);
   const paid=await one('select captain_confirm_pickup($1,$2,$3)',[id(431),1000,changed.revision]);
   assert.equal(paid.name,'المستلمة الثانية');
   const recovered=await one('select captain_pickup_receipt($1)',[id(431)]);
   assert.equal(recovered.id,id(431));assert.equal(recovered.revision,changed.revision+1);
   for(const k of Object.keys(recovered))assert.equal(recovered[k],paid[k],k);
   await assert.rejects(one('select captain_confirm_pickup($1,$2,$3)',[id(431),1000,original.revision]),/تغيّرت بيانات/);
   await assert.rejects(one('select captain_confirm_pickup($1,$2,$3)',[id(431),999,changed.revision]),/تغيّرت بيانات/);
   await as('cap2');assert.equal(await one('select captain_pickup_receipt($1)',[id(431)]),null);
   await as('Mira');assert.equal(await one('select captain_pickup_receipt($1)',[id(431)]),null);
   await as('cap1');
   assert.equal(await custody(id(2)),before-10000);
   const repeat=await one('select captain_confirm_pickup($1,$2,$3)',[id(431),1000,changed.revision]);
   assert.equal(Number(repeat.custody_after),Number(paid.custody_after));
   assert.equal(await custody(id(2)),before-10000,'replaying a successful revision debits once');
  });

  await t.test('receipt recovery returns only this captain’s posted IDs and exactly the individual fields',async()=>{
   const batch=ids=>one('select captain_pickup_receipts($1::uuid[])',[ids]);
   const ids=[431,403,401,404,431,410,999].map(n=>id(n));
   const before=await custody(id(2));
   await as('cap1');
   const expected=[];
   for(const n of [401,431])expected.push(await one('select captain_pickup_receipt($1)',[id(n)]));
   assert.ok(expected.every(Boolean));
   assert.deepEqual(await batch(ids),expected,'only paid rows, no duplicates, including the saved and fallback names');
   assert.deepEqual(await batch([]),[]);
   assert.deepEqual(await batch([id(401)]),[expected[0]]);
   await assert.rejects(batch(Array(101).fill(id(401))),/100/);
   for(const role of ['cap2','Mira','sup','admin']){
    await as(role);
    assert.deepEqual(await batch(ids),[],role);
   }
   await db.exec('reset role;set role anon');
   await assert.rejects(batch(ids),/permission denied/);
   assert.equal(await custody(id(2)),before);
  });

  await t.test('the design example reconciles the same request across the marketer, console and captain',async()=>{
   await as('Mira');
   const initial=await one('select earnings_my_statement()');
   const difference=70425-Number(initial.balance);
   await as('admin');
   await one('select earnings_admin_adjust($1,$2,$3,$4,$5)',[id(440),id(120),difference<0?'deduction':'reward',Math.abs(difference),'رصيد معاينة طلب القبض']);
   await one('select earnings_save_settings($1::jsonb)',[JSON.stringify({enabled:true,min:5000,fee:2000})]);
   const topUp=150000-await custody(id(2));
   await raw(`insert into orders(customer_name,customer_phone,captain_id,status,items_total,list_total,owed_amount,delivery_fee,total,delivered_at)
    values('Pickup journey fixture','0933000002',$1,'delivered',$2,$2,$2,0,$2,now())`,[id(2),topUp]);

   const request=id(441);
   const args=[request,50000,area,2000,'مستلمة القبض','0933123456','عند المدخل'];
   await as('Mira');
   const reserved=await one('select marketer_submit_pickup($1,$2,$3,$4,$5,$6,$7)',args);
   const created=reserved.withdrawals.find(row=>row.id===request);
   assert.deepEqual([reserved.balance,reserved.held,created.net,created.status],[20425,50000,48000,'pending']);
   await as('admin');
   const pending=(await one('select earnings_admin_pickups()')).requests.find(row=>row.id===request);
   assert.deepEqual([pending.request_no,pending.status,pending.captain_id,pending.recipient_phone],[created.request_no,'pending',id(2),args[5]]);
   await as('cap1');
   const queue=await one('select captain_withdrawals()');
   const received=queue.open.find(row=>row.id===request);
   assert.deepEqual([received.request_no,received.amount,received.fee,received.net,received.name,queue.custody],
    [created.request_no,50000,2000,48000,args[4],150000]);
   await one('select captain_withdrawal_stage($1,$2,null)',[request,'in_progress']);
   const active=(await one('select captain_withdrawals()')).open.find(row=>row.id===request);
   const receipt=await one('select captain_confirm_pickup($1,$2,$3)',[request,48000,active.revision]);
   assert.deepEqual([receipt.request_no,receipt.amount,receipt.fee,receipt.net,receipt.custody_before,receipt.custody_after],
    [created.request_no,50000,2000,48000,150000,100000]);
   const finished=await one('select captain_withdrawals()');
   assert.equal(finished.custody,100000);
   assert.ok(!finished.open.some(row=>row.id===request)&&finished.done.some(row=>row.id===request));
   await as('admin');
   const settled=(await one('select earnings_admin_pickups()')).requests.find(row=>row.id===request);
   assert.deepEqual([settled.request_no,settled.status,settled.net,settled.custody_after],[created.request_no,'paid',48000,100000]);
   await as('Mira');
   const after=await one('select earnings_my_statement()');
   assert.equal(after.withdrawals.find(row=>row.id===request).status,'paid');
   assert.deepEqual([after.balance,after.held],[20425,0]);
   const payments=await raw('select amount from captain_payments where withdrawal_id=$1',[request]);
   assert.deepEqual(payments.map(row=>Number(row.amount)),[50000]);
  });
 }finally{await db.close();}
});
