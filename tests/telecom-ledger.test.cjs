// No real user, e-mail, provider requests or financial activity.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id}=require('./database-fixture.cjs');
const {seedTelecom}=require('./telecom-ledger-fixture.cjs');
test('Telecom ledger: personal cash, provider contracts and settlement',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite({postgresqlconf:'shared_buffers=4MB'});
 try{
  await bootstrap(db);
  const {as,uid,one,reset,provider,other,version,reserve}=await seedTelecom(db);
  const home=()=>one('select telecom_home()');
  const history=()=>one('select telecom_history()');
  const status=(request=id(801))=>one('select telecom_status($1)',[request]);
  const due=async(p=provider)=>Number(await one('select naturecare_private.telecom_due($1)',[p]));
  const worker=()=>db.exec('reset role; set role service_role');
  const settle=(order,state,ref='M-112',p=provider,transfer=null)=>one('select telecom_settle($1,$2,$3,$4,$5)',[order,p,state,ref,transfer]);
  const find=(req=id(801))=>one('select id from naturecare_private.telecom_transfers where request_id=$1 and user_id=$2',[req,uid('marketer')]);
  const reverse=(order,vendor)=>one('select naturecare_private.telecom_reverse($1,$2,$3)',[order,uid('admin'),vendor]);
  const payment=(p,req,amount,note=null)=>one('select naturecare_private.telecom_payment($1,$2,$3,$4,$5)',[p,uid('admin'),req,amount,note]);
  const number=async(sql,args)=>Number(await one(sql,args));
  let first;
  await t.test('Only active personal accounts, no direct access to private tables, quotes, or the worker',async()=>{
    for(const role of ['outsider','captain','manager','admin']){
      await as(role);await assert.rejects(home);await assert.rejects(history);
    }
    await db.exec('reset role; set role anon');await assert.rejects(home,/permission denied/);
    for(const role of ['marketer','supervisor']){
      await as(role);const q=await home();assert.equal(q.available,200000);assert.equal(q.held,0);
      assert.deepEqual(Object.keys(q.tariffs[0]).sort(),['amount','expires_at','price','service','version']);
      assert.equal(q.tariffs[0].price,110000);
      await assert.rejects(()=>db.query('select * from naturecare_private.telecom_transfers'),/permission denied/);
      await assert.rejects(()=>settle(id(1),'accept'),/permission denied/);
      await assert.rejects(()=>payment(provider,id(4),10),/permission denied/);
    }
    await reset();assert.equal(await number('select naturecare_private.telecom_price(105000,500,1000)'),110000);
    await assert.rejects(()=>one('select naturecare_private.telecom_price(1200,1,1000)'),/التقريب/);
  });
  await t.test('Immutable hold, session owner, number format, retry fingerprint and cross-user isolation',async()=>{
    await as('marketer');
    await assert.rejects(()=>reserve(id(801),version,'0999000111',uid('supervisor')),/الحساب/);
    await assert.rejects(()=>reserve(id(801),version,'0912345678'));
    await assert.rejects(()=>reserve(id(801),id(98)),/العرض/);
    const held=await reserve();assert.equal(held.phone,'09••••0111');assert.equal(held.status,'wait');
    for(const key of ['provider_id','id','full_name','cost','profit','user_id','step','bps'])assert.equal(held[key],undefined);
    assert.deepEqual(await reserve(),held);assert.deepEqual(await status(),held);
    await assert.rejects(()=>reserve(id(801),version,'0999000112'),/مختلفة/);
    await assert.rejects(()=>reserve(id(802)),/الرصيد/);
    const h=await home();assert.equal(h.available,90000);assert.equal(h.held,110000);
    await as('supervisor');assert.equal(await status(),null);assert.deepEqual(await history(),[]);
    await reset();assert.equal(await due(),0);first=await find();
    await assert.rejects(()=>db.query("update naturecare_private.telecom_transfers set cost=104999"),/تغيير/);
    await assert.rejects(()=>db.query("delete from naturecare_private.telecom_transfers"),/تُعدَّل/);
  });
  await t.test('Wait, accept, duplicate, late reference and out-of-order status without double capture',async()=>{
    await worker();await assert.rejects(()=>settle(first,'accept','M-112',other),/مطابقة/);
    await settle(first,'wait');await assert.rejects(()=>settle(first,'accept','M-113'),/مطابقة/);
    await settle(first,'accept');await settle(first,'accept');await settle(first,'wait');
    await settle(first,'accept','M-112',provider,'00032');
    await assert.rejects(()=>settle(first,'reject'),/مطابقة/);
    await as('marketer');assert.equal((await status()).transfer_ref,'00032');
    const h=await home();assert.equal(h.available,90000);assert.equal(h.held,0);
    await reset();assert.equal(await due(),105000);
    assert.equal(await number('select count(*) from naturecare_private.ledger_entries where ref_id=$1',[first]),1);
  });
  await t.test('Provider payment, automatic timestamp, overpayment, duplicate, reversal and immutable records',async()=>{
    const x=await payment(provider,id(770),50000,' دفع ');
    assert.ok(Date.parse(x.created_at));assert.equal(x.balance_before,105000);assert.equal(x.balance_after,55000);
    assert.deepEqual(await payment(provider,id(770),50000,'دفع'),x);
    await assert.rejects(()=>payment(provider,id(770),10000),/مختلفة/);
    await assert.rejects(()=>payment(provider,id(771),55001),/تتجاوز/);
    await assert.rejects(()=>db.query('update naturecare_private.telecom_provider_entries set amount=1234'),/تُعدَّل/);
    const undo=(p,b,amount)=>db.query(`insert into naturecare_private.telecom_provider_entries
      (provider_id,actor_id,request_id,kind,amount,balance_before,balance_after,reverses)
      values($1,$2,$3,'payment_reversal',$4,$5,$5::numeric+$4::numeric,$6)`,[p,uid('admin'),id(772),amount,b,x.id]);
    await assert.rejects(()=>undo(other,-150000,50000),/الأصلية/);
    await assert.rejects(()=>undo(provider,55000,20000),/الأصلية/);
    await undo(provider,55000,50000);assert.equal(await due(),105000);
    await assert.rejects(()=>undo(provider,105000,50000),/duplicate/);
  });
  await t.test('Customer reversal and vendor credit are separate and replay-safe',async()=>{
    await assert.rejects(()=>reverse(first,true),/استرداد/);
    await reverse(first,false);await reverse(first,false);assert.equal(await due(),105000);
    await as('marketer');assert.equal((await home()).available,200000);assert.equal((await status()).status,'refunded');
    await reset();await reverse(first,true);await reverse(first,true);assert.equal(await due(),0);
    await worker();await settle(first,'accept');await reset();assert.equal(await due(),0);
    assert.equal(await number('select sum(amount) from naturecare_private.ledger_entries where ref_id=$1',[first]),0);
  });
  await t.test('Changing provider pins pending requests and protects both prepaid funds and wallet value',async()=>{
    await as('marketer');await reserve(id(802));await reset();const order=await find(id(802));
    const revised=await one("update naturecare_private.telecom_tariffs set provider_id=$1 returning version",[other]);
    await as('marketer');assert.equal((await reserve(id(802))).status,'wait');
    await worker();await settle(order,'reject',null);await settle(order,'reject',null);
    await as('marketer');assert.equal((await home()).available,200000);
    const a=await reserve(id(803),revised);assert.equal((await history()).length,3);
    assert.equal((await one('select telecom_history($1,1)',[a.transfer_no]))[0].request_id,id(802));
    await as('supervisor');await assert.rejects(()=>reserve(id(803),revised,'0999111333',uid('supervisor')),/غير متاحة/);
    await reset();const order2=await find(id(803));
    await worker();await settle(order2,'accept','M-112',other);
    await reset();assert.equal(await due(other),-45000);assert.equal(await due(),0);
    await payment(other,id(777),60000);
    await as('supervisor');const b=await reserve(id(803),revised,'0999111333',uid('supervisor'));assert.notEqual(a.transfer_no,b.transfer_no);
    await reset();await db.exec('update naturecare_private.telecom_tariffs set enabled=false');
    await as('supervisor');assert.deepEqual((await home()).tariffs,[]);
    assert.equal((await status(id(803))).status,'wait');
    await reset();assert.equal(await one('select naturecare_private.telecom_available($1)',[uid('supervisor')]),true);
  });
 }finally{await db.close()}
});
