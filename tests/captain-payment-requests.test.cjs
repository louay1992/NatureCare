// Captain payment requests (owner, 6 December 2026): the delivery captain records a payment he made to the company
// (cash with a note, a postal transfer with its receipt, or Sham Cash with its notice) or a work expense he paid to get
// the work done. Nothing touches his balance until the administration approves it from «تأكيد الدفعات والمصاريف»; an
// approved request becomes a receipt against his balance, a rejected one carries its reason back to him. While any
// request waits, the administration cannot record another payment from him before deciding it.
// Runs on the real migration chain, with a minimal Storage schema for the receipt photos.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');

const CHANGE='_captain_payment_requests.sql';
const emails={admin:'pr-admin@test',viewer:'pr-viewer@test',cashier:'pr-cashier@test',other:'pr-other@test',cap:'pr-cap@test',cap2:'pr-cap2@test'};

// Sami (id 2) owes 100000 and Nour (id 6) owes 20000. Lina is a full administrator; the viewer reads the new section,
// the cashier writes «التحصيل», the other account only handles orders.
async function setup(){
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 await bootstrap(db,{beforeMigration:async name=>{if(name.endsWith(CHANGE))await installPeerStorageFixture(db);}});
 for(const e of Object.values(emails))await seedAccount(db,e);
 await db.exec(`insert into admins(email,auth_user_id,name) values('${emails.admin}','${userId(emails.admin)}','Lina');
  insert into admins(email,auth_user_id,perms) values('${emails.viewer}','${userId(emails.viewer)}','{console:captain-requests:read}'),
   ('${emails.cashier}','${userId(emails.cashier)}','{console:finance:write}'),('${emails.other}','${userId(emails.other)}','{console:orders:write}');
  insert into warehouses(id,name) values('${id(3)}','W1'),('${id(4)}','W2');
  insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
   ('${id(2)}','Sami','0944000001','${emails.cap}','${id(3)}','${userId(emails.cap)}',0),
   ('${id(6)}','Nour','0944000002','${emails.cap2}','${id(4)}','${userId(emails.cap2)}',0);
  insert into orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,total,delivered_at) values
   ('${id(50)}','A','0933111111','${id(2)}','delivered',100000,100000,100000,now()),
   ('${id(51)}','B','0933111112','${id(6)}','delivered',20000,20000,20000,now());`);
 const as=async role=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role])]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const balance=async(c=id(2))=>Number((await raw('select balance from captain_balances where captain_id=$1',[c]))[0].balance);
 const submit=(key,kind,method,amount,note,proof=null,scope='delivery')=>one('select captain_payment_request_submit($1,$2,$3,$4,$5,$6,$7)',[key,kind,method,amount,note,proof,scope]);
 return {db,as,one,raw,balance,submit};
}

test('a cash transfer the captain records waits for the administration without touching his balance',async()=>{
 const {db,as,balance,submit}=await setup();
 try{
  await as('cap');
  const cash=await submit(id(100),'transfer','cash',30000,'سلّمتها لليلى في المكتب');
  assert.equal(cash.status,'pending');
  assert.equal(await balance(),100000);
 }finally{await db.close();}
});

test('each kind and method asks for what the administration needs to check it',async()=>{
 const {db,as,submit}=await setup();
 try{
  await as('cap');
  await assert.rejects(submit(id(100),'transfer','cash',5000,''),/ملاحظة/,'cash needs a note');
  await assert.rejects(submit(id(100),'transfer','shamcash',5000,null),/إشعار/,'Sham Cash needs its notice');
  await assert.rejects(submit(id(100),'transfer','postal',5000,null),/إيصال/,'a postal transfer needs its receipt');
  await assert.rejects(submit(id(100),'transfer','bank',5000,'x'),/نوع العملية/);
  await assert.rejects(submit(id(100),'expense',null,5000,''),/تفاصيل/,'an expense needs its details');
  await assert.rejects(submit(id(100),'transfer','cash',0,'سلّمتها لليلى'),/المبلغ/);
 }finally{await db.close();}
});

test('retries are one request, and what he asks for is capped by what he owes less his pending requests',async()=>{
 const {db,as,submit}=await setup();
 try{
  await as('cap');
  await assert.rejects(submit(id(100),'transfer','cash',100000.5,'سلّمتها لليلى'),/يتجاوز/,'not more than he owes');
  const cash=await submit(id(100),'transfer','cash',30000,'سلّمتها لليلى في المكتب');
  assert.ok(cash.request_no>0);
  assert.deepEqual(await submit(id(100),'transfer','cash',30000,'سلّمتها لليلى في المكتب'),cash,'exact retries are one request');
  await assert.rejects(submit(id(100),'transfer','cash',30001,'سلّمتها لليلى في المكتب'),/مرجع/);
  const expense=await submit(id(103),'expense',null,15000,'وقود للسيارة لجولة القدسية');
  assert.equal(expense.kind,'expense');assert.equal(expense.method,null);
  await assert.rejects(submit(id(104),'expense',null,60000,'إصلاح إطار'),/قيد التأكيد/,'100000 owed, 45000 already pending');
 }finally{await db.close();}
});

test('a Sham Cash notice photo is private, serves one request, and cannot be replaced once submitted',async()=>{
 const {db,as,one,raw,submit}=await setup();
 try{
  assert.equal((await raw("select public from storage.buckets where id='captain-payment-proofs'"))[0].public,false);
  await as('cap');
  const intent=await one('select captain_payment_proof_intent($1,$2,$3,$4)',[id(300),'notice.jpg','image/jpeg',2048]);
  assert.equal(intent.bucket,'captain-payment-proofs');
  await assert.rejects(one('select captain_payment_proof_confirm($1)',[intent.id]),/لم يكتمل/);
  assert.equal(await one('select captain_payment_proof_storage_access($1,true)',[intent.path]),true,'he uploads his own photo');
  await db.query('insert into storage.objects values($1,$2,$3::jsonb)',[intent.bucket,intent.path,JSON.stringify({size:2048,mimetype:'image/jpeg'})]);
  assert.equal((await one('select captain_payment_proof_confirm($1)',[intent.id])).id,intent.id);
  await as('cap2');
  assert.equal(await one('select captain_payment_proof_storage_access($1,false)',[intent.path]),false,'another captain cannot read it');
  await assert.rejects(submit(id(101),'transfer','shamcash',1000,null,intent.id),/الصورة/);
  await as('cap');
  const sham=await submit(id(101),'transfer','shamcash',20000,'رقم العملية 7781',intent.id);
  assert.equal(sham.proof.path,intent.path);
  await assert.rejects(submit(id(102),'transfer','postal',1000,null,intent.id),/طلب آخر/,'one photo, one request');
  assert.equal(await one('select captain_payment_proof_storage_access($1,true)',[intent.path]),false,'a confirmed photo cannot be replaced');
  await as('viewer');
  assert.equal(await one('select captain_payment_proof_storage_access($1,false)',[intent.path]),true,'the administration reads it');
 }finally{await db.close();}
});

test('the captain cancels a pending request and sees only his own list; the administration is told of each request',async()=>{
 const {db,as,one,raw,submit}=await setup();
 try{
  await as('cap');
  await submit(id(100),'transfer','cash',30000,'سلّمتها لليلى في المكتب');
  await submit(id(105),'expense',null,1000,'مياه للجولة');
  const cancelled=await one('select captain_payment_request_cancel($1)',[id(105)]);
  assert.equal(cancelled.status,'cancelled');
  assert.deepEqual(await one('select captain_payment_request_cancel($1)',[id(105)]),cancelled,'the same actor can recover the original cancellation');
  const mine=await one('select captain_payment_requests(null)');
  assert.equal(mine.rows.length,2);assert.equal(Number(mine.balance.pending),30000);assert.equal(Number(mine.balance.total),100000);
  await as('cap2');
  assert.equal((await one('select captain_payment_requests(null)')).rows.length,0);
  await assert.rejects(one('select captain_payment_request_cancel($1)',[id(100)]),/غير متاح/);
  const notices=await raw("select title from notifications where audience='admin' and kind='payment_request' order by created_at");
  assert.equal(notices.length,2);assert.match(notices[0].title,/دفعة نقدية من Sami/);
  await as('cap');
  await assert.rejects(db.query('select * from naturecare_private.captain_payment_requests'),/permission denied/);
 }finally{await db.close();}
});

test('«تأكيد الدفعات والمصاريف» lists pending requests for its readers and «التحصيل»; other accounts see nothing',async()=>{
 const {db,as,one,submit}=await setup();
 try{
  await as('cap');
  await submit(id(100),'transfer','cash',30000,'سلّمتها لليلى في المكتب');
  await submit(id(103),'expense',null,15000,'وقود للسيارة');
  await as('cap2');
  await submit(id(110),'transfer','cash',5000,'في المستودع');
  await as('other');
  await assert.rejects(one('select admin_captain_payment_requests($1::jsonb,50,0)',['{}']),/صلاحيات/);
  await as('viewer');
  const list=await one('select admin_captain_payment_requests($1::jsonb,50,0)',['{"status":"pending"}']);
  assert.deepEqual(list.rows.map(r=>r.request_no),[1,2,3],'oldest first while waiting');
  assert.equal(list.counts.pending,3);assert.equal(Number(list.pending_total),50000);assert.equal(list.can_decide,false);
  assert.equal(Number(list.pending_by_captain[id(2)].total),45000);
  assert.equal((await one('select admin_captain_payment_requests($1::jsonb,50,0)',[JSON.stringify({captain:id(6)})])).rows.length,1);
  assert.equal((await one('select admin_captain_payment_requests($1::jsonb,50,0)',['{"kind":"expense"}'])).rows[0].note,'وقود للسيارة');
  const detail=await one('select admin_captain_payment_request($1)',[id(100)]);
  assert.equal(detail.captain,'Sami');assert.equal(Number(detail.captain_balance),100000);assert.equal(detail.others.length,1);
  await as('cashier');
  assert.equal((await one('select admin_captain_payment_requests($1::jsonb,50,0)',['{}'])).can_decide,true);
 }finally{await db.close();}
});

test('recording a payment from a captain waits until his pending requests are decided',async()=>{
 const {db,as,one,submit}=await setup();
 try{
  await as('cap');
  await submit(id(100),'transfer','cash',30000,'سلّمتها لليلى في المكتب');
  await as('admin');
  await assert.rejects(one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(200),id(2),1000,'','delivery']),/قيد التأكيد/);
  assert.equal(await one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(201),id(6),1000,'','delivery']),id(201),'a captain with nothing pending pays as before');
 }finally{await db.close();}
});

test('an approved transfer becomes one receipt against his balance; the captain is told once',async()=>{
 const {db,as,one,raw,balance,submit}=await setup();
 const decide=(key,approve,reason=null)=>one('select admin_decide_captain_payment_request($1,$2,$3)',[key,approve,reason]);
 try{
  await as('cap');
  await submit(id(100),'transfer','cash',30000,'سلّمتها لليلى في المكتب');
  await as('viewer');
  await assert.rejects(decide(id(100),true),/صلاحيات/,'read access cannot decide');
  await as('admin');
  const approved=await decide(id(100),true);
  assert.equal(approved.status,'approved');assert.ok(approved.payment_id);assert.equal(approved.decided_by_name,'Lina');
  assert.deepEqual(await decide(id(100),true),approved,'approving twice is one receipt');
  await assert.rejects(decide(id(100),false,'مكرر'),/قُرّر/);
  assert.equal(await balance(),70000);
  const pay=(await raw('select amount,kind,scope,note from captain_payments where id=$1',[approved.payment_id]))[0];
  assert.equal(Number(pay.amount),30000);assert.equal(pay.kind,'payment');assert.equal(pay.scope,'delivery');
  assert.match(pay.note,/دفعة نقدية #1 · سلّمتها لليلى/);
  const told=await raw("select title from notifications where audience='captain' and captain_id=$1",[id(2)]);
  assert.equal(told.length,1);assert.match(told[0].title,/اعتُمد طلب دفعة نقدية/);
  assert.equal(await one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(202),id(2),5000,'','delivery']),id(202),'nothing pending: receipts again');
 }finally{await db.close();}
});

test('a work expense approved by an «التحصيل» writer is deducted; a rejection needs its reason and moves nothing',async()=>{
 const {db,as,one,raw,balance,submit}=await setup();
 const decide=(key,approve,reason=null)=>one('select admin_decide_captain_payment_request($1,$2,$3)',[key,approve,reason]);
 try{
  await as('cap');
  await submit(id(103),'expense',null,15000,'وقود للسيارة');
  await submit(id(104),'transfer','cash',20000,'في المكتب');
  await as('cashier');
  const exp=await decide(id(103),true);
  assert.equal(exp.status,'approved');assert.equal(await balance(),85000);
  assert.match((await raw('select note from captain_payments where id=$1',[exp.payment_id]))[0].note,/مصاريف عمل #1/);
  await as('admin');
  await assert.rejects(decide(id(104),false,''),/سبب الرفض/);
  const rejected=await decide(id(104),false,'لم يصل المبلغ إلى المكتب');
  assert.equal(rejected.status,'rejected');assert.equal(await balance(),85000);
  assert.deepEqual(await decide(id(104),false,'لم يصل المبلغ إلى المكتب'),rejected,'the same rejection again is the same');
  await as('cap');
  const mine=(await one('select captain_payment_requests(null)')).rows.find(r=>r.id===id(104));
  assert.equal(mine.reason,'لم يصل المبلغ إلى المكتب');
  const told=await raw("select title,body from notifications where audience='captain' and captain_id=$1 and level='warning'",[id(2)]);
  assert.equal(told.length,1);assert.match(told[0].body,/لم يصل المبلغ/);
 }finally{await db.close();}
});

test('an approval re-checks his balance at the time of the decision',async()=>{
 const {db,as,one,submit}=await setup();
 const decide=(key,approve,reason=null)=>one('select admin_decide_captain_payment_request($1,$2,$3)',[key,approve,reason]);
 try{
  await as('cap');
  await submit(id(106),'transfer','cash',90000,'كامل المبلغ تقريباً');
  await db.exec('reset role');await db.query('update orders set items_total=60000,total=60000,list_total=60000 where id=$1',[id(50)]);
  await as('admin');
  await assert.rejects(decide(id(106),true),/يتجاوز/);
  assert.equal((await decide(id(106),false,'المبلغ أكبر من المطلوب')).status,'rejected');
  await as('cap');
  await submit(id(107),'expense',null,1000,'مياه');
  await one('select captain_payment_request_cancel($1)',[id(107)]);
  await as('admin');
  await assert.rejects(decide(id(107),true),/ألغى/);
 }finally{await db.close();}
});
