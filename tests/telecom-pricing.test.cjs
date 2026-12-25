const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,seedAccount,claims,userId}=require('./database-fixture.cjs');
const {seedTelecom}=require('./telecom-ledger-fixture.cjs');

test('automatic SYP tariffs require independent proof, fresh decimal quotes, approval and matching snapshots',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite(); t.after(()=>db.close());
 await bootstrap(db);
 const {one,as,reset,reserve}=await seedTelecom(db,{live:true});
 const owner='owner@example.test';
 await seedAccount(db,owner);
 await db.query('insert into subscription_owners(user_id) values($1)',[userId(owner)]);
 const login=async (conf={})=>{
   await db.exec('reset role; set role authenticated');
   await one("select set_config('request.jwt.claims',$1,false)",[claims(owner,userId(owner),conf)]);
 };
 const pid=await one("select provider_id from naturecare_private.telecom_connectors where alias='PRIMARY'");
 const panel=async()=> (await one('select telecom_panel($1)',[pid])).pricing;
 const data={service:'mtn',fx:'15000',bps:500,step:1000,quantities:[1000],enabled:true,expected_price:'0.007'};
 const save=(changes={})=>one('select telecom_save_pricing($1,$2)',[pid,{...data,...changes}]);
 const item={name:'MTN',min:10,max:5000,price:'0.007'};
 const catalog=(mtn=item)=>one("select telecom_catalog('PRIMARY',$1)",[{mtn,syriatel:{...item,name:'SY',price:'105'}}]);
 const home=async()=> (await one('select telecom_home()')).tariffs;
 const target=()=>one('select telecom_catalog_target($1)',[pid]);
 const tick=await one("insert into naturecare_private.telecom_ticks(expires_at) values(now()+interval '30 seconds') returning nonce");
 await db.exec('set role service_role');
 assert.deepEqual(await one('select telecom_consume_tick($1)',[tick]),['PRIMARY']);
 assert.equal(await one('select telecom_consume_tick($1)',[tick]),null);
 await catalog();
 await one("select telecom_catalog('PRIMARY','{}',now()-interval '10 seconds')");
 await login({aal:'aal1'});
 await assert.rejects(save(),/OWNER_MFA_REQUIRED/);
 await assert.rejects(target(),/OWNER_MFA_REQUIRED/);
 await as('marketer');
 await assert.rejects(save(),/OWNER_MFA_REQUIRED/);
 await assert.rejects(catalog(),/permission denied/);
 await assert.rejects(one('select telecom_consume_tick($1)',[tick]),/permission denied/);
 await login();
 assert.equal(await target(),'PRIMARY');
 assert.equal((await panel()).catalog.mtn.price,item.price);
 await assert.rejects(save(),/أوقف/);
 await reset();
 await db.exec('delete from naturecare_private.telecom_tariffs');
 await login();
 for(const patch of [{quantities:[9]},{quantities:[10,10]},{quantities:[5001]},{fx:'NaN'},{fx:'0.1234567'},
  {fx:'0'},{expected_price:'0.1'},{bps:-1},{step:0},{currency:'USD',face_per_unit:1},{bps:0,step:10000,quantities:[999]}])
   await assert.rejects(save(patch),JSON.stringify(patch));
 let {version}=await save();
 assert.equal((await panel()).rules[0].approved,false);
 await assert.rejects(save(),/TELECOM_STALE/);
 await reset();
 await db.query('update naturecare_private.telecom_providers set enabled=true where id=$1',[pid]);
 await db.exec("update naturecare_private.telecom_connectors set live=true");
 await as('marketer');
 assert.deepEqual(await home(),[]);
 await reset();
 await db.query(`insert into naturecare_private.telecom_units values
   ($1,'mtn','MTN','USD',1,'local fixture',now()+interval '1 hour'),
   ($1,'syriatel','SY','SYP',100,'local fixture',now()+interval '1 hour')`,[pid]);
 await catalog();
 await login();
 assert.equal((await panel()).rules[0].approved,false);
 const sy={service:'syriatel',currency:'SYP',face_per_unit:100,expected_price:'105',quantities:[100]};
 await assert.rejects(save(sy),/TELECOM_CURRENCY/);
 await save({...sy,fx:'1'});
 const proof={currency:'USD',face_per_unit:1};
 ({version}=await save({...proof,version}));
 assert.equal((await panel()).rules.find(x=>x.service==='mtn').approved,true);
 await as('marketer');
 const offers=await home();
 const m=offers.find(x=>x.service==='mtn'),s=offers.find(x=>x.service==='syriatel');
 assert.equal(m.price,110000);assert.equal(s.amount,10000);assert.equal(s.price,11000);
 for(const k of ['fx','cost','currency','terms','bps','profit'])assert.ok(!(k in m));
 await reset();await catalog();
 await as('marketer');
 assert.equal((await home()).find(x=>x.service==='mtn').version,m.version);
 await login();
 ({version}=await save({...proof,version,fx:'15000.000001'}));
 await as('marketer');
 await assert.rejects(reserve(id(909),m.version),/تغيّر/);
 const changed=(await home()).find(x=>x.service==='mtn');
 await reserve(id(909),changed.version);
 await reset();
 const snapshot=()=>one('select terms from naturecare_private.telecom_dispatch');
 assert.equal((await snapshot()).fx,15000.000001);
 await catalog({...item,price:'0.008'});
 await as('marketer');
 assert.equal((await home()).find(x=>x.service==='mtn').price,126000);
 await reset();
 assert.equal((await snapshot()).fx,15000.000001);
 const [job]=await one('select telecom_claim()');
 assert.equal(await one('select telecom_begin_send($1,$2)',[job.id,job.lease]),false);
 await catalog({...item,max:900});
 await as('marketer');
 assert.deepEqual((await home()).map(x=>x.service),['syriatel']);
 assert.equal((await one('select telecom_home()')).available,200000);
 await reset();
 await catalog();
 await db.exec("delete from naturecare_private.telecom_units where service='mtn'");
 await as('marketer');
 assert.deepEqual((await home()).map(x=>x.service),['syriatel']);
 await login();
 await save({version,enabled:false});
 assert.equal((await panel()).rules.find(x=>x.service==='mtn').enabled,false);
});

test('shared profile limits protect all six services, owner notifications, retries and receipts',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite(); t.after(()=>db.close());
 await bootstrap(db);
 const {one,as,reset,provider,reserve}=await seedTelecom(db);
 const owner='funds@example.test';
 await seedAccount(db,owner);
 await db.query('insert into subscription_owners(user_id) values($1)',[userId(owner)]);
 const login=async()=>{
  await db.exec('reset role; set role authenticated');
  await one("select set_config('request.jwt.claims',$1,false)",[claims(owner)]);
 };
 const routes=['mtn','syriatel','mtn_cash','syriatel_cash','syriatel_bill','mtn_bill'];
 await db.exec(`insert into push_config values('fn_url','https://abcdefghijklmnopqrst.supabase.co/functions/v1/send-push'),('push_secret','synthetic-only')
   on conflict(key) do update set value=excluded.value`);
 await one("select telecom_catalog('TEST_ONE',$1)",[Object.fromEntries(routes.map(k=>[k,{name:k==='mtn'?'MTN':k,min:1,max:5000,price:105}]))]);
 for(const service of routes.slice(1)){
  await db.query(`insert into naturecare_private.telecom_contracts(provider_id,service,amount,cost,quantity,unit_price,product_name,valid_until)
    values($1,$2,100,10500,100,105,$2,now()+interval '1 hour')`,[provider,service]);
  await db.query(`insert into naturecare_private.telecom_tariffs(service,amount,provider_id,cost,bps,step,enabled,expires_at)
    values($2,100,$1,10500,500,1,true,now()+interval '1 hour')`,[provider,service]);
 }
 const home=()=>one('select telecom_home_v2()');
 const read=async balance=>{await one("select set_config('fixture.profile',$1,false)",[JSON.stringify(balance)]);return home();};
 const save=data=>one('select telecom_save_limits($1,$2)',[provider,data]);
 const panel=async()=> (await one('select telecom_panel($1)',[provider])).pricing.funds;
 const alerts=()=>one("select coalesce(jsonb_agg(payload),'[]') from net.calls where payload->>'kind'='telecom_owner'");
 await as('marketer');
 await assert.rejects(save({warn:100,reserve:0}),/OWNER_MFA_REQUIRED/);
 await assert.rejects(one("select * from telecom_owner_targets()"),/permission denied/);
 await assert.rejects(one('select * from naturecare_private.telecom_funds'),/permission denied/);
 assert.equal((await read({balance:'105100.00'})).tariffs.length,6);
 const partial=await read({balance:'105099.999'});
 assert.deepEqual(partial.unavailable,[{service:'mtn',amount:1000}]);
 assert.equal(partial.tariffs.length,5);
 assert.doesNotMatch(JSON.stringify(partial),/105099|balance|warn|reserve|provider|alias/i);
 await assert.rejects(reserve(),/غير متاحة/);
 await login();
 const f=await panel();
 assert.deepEqual([f.warn,f.reserve],[1000,100]);
 await assert.rejects(save({warn:99,reserve:100,revision:f.revision}),/حد التنبيه/);
 await save({warn:1200,reserve:100,revision:f.revision});
 await assert.rejects(save({warn:1500,reserve:101,revision:f.revision}),/تغيّرت/);
 await one("select telecom_owner_subscribe($1,$2,$3)",['https://fcm.googleapis.com/fcm/send/testing','a'.repeat(87),'b'.repeat(22)]);
 await as('supervisor');
 for(const profile of [{balance:1200},{balance:100},{balance:0},{},{balance:999999,currency:'USD'}])
  assert.equal((await read(profile)).tariffs.length,0);
 await reset();
 assert.equal((await alerts()).length,1);
 assert.doesNotMatch(JSON.stringify(await alerts()),/1200|105099|admins|user_id/);
 await as('marketer');
 assert.equal((await read({balance:105100})).tariffs.length,6);
 await reserve();
 assert.equal((await home()).tariffs.length,0);
 await read({balance:0});
 await reserve(); // retry returns the original receipt despite the low reading
 await reset();
 const [job]=await one('select telecom_claim()');
 assert.equal(await one('select telecom_begin_send($1,$2)',[job.id,job.lease]),false);
 assert.equal((await alerts()).length,2);
 await as('marketer');
 assert.equal((await one('select telecom_history_v2()'))[0].status,'reject');
 assert.equal((await home()).available,200000);
 await reset();
 await db.query('update subscription_owners set active=false where user_id=$1',[userId(owner)]);
 assert.equal(Number(await one('select count(*) from telecom_owner_targets()')),0);
});
