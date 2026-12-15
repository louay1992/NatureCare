const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,seedAccount,claims,userId}=require('./database-fixture.cjs');
const {seedTelecom}=require('./telecom-ledger-fixture.cjs');

// The owner runs the whole telecom setup from the console: proof of each unit, then
// pricing, then the charging switch. Every step needs an MFA session and is audited.
async function setup(t){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite(); t.after(()=>db.close());
 await bootstrap(db);
 const {one,as,reset}=await seedTelecom(db,{live:true});
 await db.exec('delete from naturecare_private.telecom_tariffs');
 const owner='owner@example.test';
 await seedAccount(db,owner);
 await db.query('insert into subscription_owners(user_id) values($1)',[userId(owner)]);
 const login=async (conf={})=>{
  await db.exec('reset role; set role authenticated');
  await one("select set_config('request.jwt.claims',$1,false)",[claims(owner,userId(owner),conf)]);
 };
 const pid=await one("select provider_id from naturecare_private.telecom_connectors where alias='PRIMARY'");
 const item={name:'MTN',min:10,max:5000,price:'0.007'};
 const catalog=(mtn=item)=>one("select telecom_catalog('PRIMARY',$1)",[{mtn}]);
 const later=days=>new Date(Date.now()+days*86400000).toISOString();
 const proof={service:'mtn',product_name:'MTN',currency:'USD',face_per_unit:1,evidence:'كشف محطة بلس للتحويل 15/12',valid_until:later(90),enabled:true};
 const units=(changes={})=>one('select telecom_save_units($1,$2)',[pid,{...proof,...changes}]);
 const live=on=>one('select telecom_set_live($1,$2)',[pid,{live:on}]);
 const panel=async()=> (await one('select telecom_panel($1)',[pid])).pricing;
 const pricing=changes=>one('select telecom_save_pricing($1,$2)',[pid,{service:'mtn',fx:'15000',bps:500,step:1000,quantities:[1000],
  enabled:true,expected_price:'0.007',currency:'USD',face_per_unit:1,...changes}]);
 const home=async()=> (await one('select telecom_home()')).tariffs;
 await catalog();
 return {db,one,as,reset,login,pid,catalog,later,units,live,panel,pricing,home};
}

test('the owner proves each unit from the console, and a changed proof withdraws its prices',async t=>{
 const {db,one,as,reset,login,pid,catalog,later,units,live,panel,pricing,home}=await setup(t);
 await login({aal:'aal1'});
 await assert.rejects(units(),/OWNER_MFA_REQUIRED/);
 await assert.rejects(live(true),/OWNER_MFA_REQUIRED/);
 await as('marketer');
 await assert.rejects(units(),/OWNER_MFA_REQUIRED/);
 await assert.rejects(live(false),/OWNER_MFA_REQUIRED/);
 await login();
 for(const patch of [{currency:'EUR'},{face_per_unit:0},{face_per_unit:1.5},{face_per_unit:'1'},{face_per_unit:1000001},
  {evidence:'قصير'},{evidence:' '.repeat(20)},{valid_until:later(-1)},{valid_until:'غداً'},{valid_until:later(400)},
  {service:'other'},{enabled:'yes'}])
  await assert.rejects(units(patch),/TELECOM_INPUT/,JSON.stringify(patch));
 await assert.rejects(units({product_name:'Other'}),/TELECOM_STALE/);
 await reset();
 await db.exec("update naturecare_private.telecom_connectors set checked_at=now()-interval '5 minutes'");
 await login();
 await assert.rejects(units(),/TELECOM_STALE/);
 await reset();
 await catalog();
 await db.query('update naturecare_private.telecom_providers set enabled=true where id=$1',[pid]);
 await login();
 assert.deepEqual(await units(),{ok:true});
 const shown=await panel();
 assert.equal(shown.units.mtn.evidence,'كشف محطة بلس للتحويل 15/12');
 assert.equal(shown.units.mtn.face_per_unit,1);
 assert.equal(shown.units.mtn.product_name,'MTN');
 assert.equal(shown.catalog.mtn.currency,'USD');
 await pricing();
 assert.equal((await panel()).rules.find(r=>r.service==='mtn').approved,true);
 await live(true);
 await as('marketer');
 assert.deepEqual((await home()).map(x=>x.amount),[1000]);
 await login();
 await units({face_per_unit:2});
 assert.equal((await panel()).rules.find(r=>r.service==='mtn').approved,false);
 await as('marketer');
 assert.deepEqual(await home(),[]);
 await login();
 await units({enabled:false});
 assert.equal((await panel()).units.mtn,undefined);
 await reset();
 assert.equal(await one("select count(*)::int from naturecare_private.telecom_units"),0);
 assert.deepEqual(await one("select array_agg(event order by id) from naturecare_private.telecom_audit where event in ('units','live')"),
  ['units','live','units','units']);
});

test('charging starts only when a service is proven and priced, and stops at once',async t=>{
 const {db,one,as,reset,login,pid,live,units,panel,pricing,home}=await setup(t);
 await login();
 await assert.rejects(live(true),/TELECOM_NOT_READY/);
 await assert.rejects(one('select telecom_set_live($1,$2)',[pid,{live:'on'}]),/TELECOM_INPUT/);
 await units();
 await pricing();
 await assert.rejects(live(true),/TELECOM_NOT_READY/,'the provider is still disabled');
 await reset();
 await db.query('update naturecare_private.telecom_providers set enabled=true where id=$1',[pid]);
 await login();
 assert.deepEqual(await live(true),{ok:true,live:true});
 assert.equal((await panel()).live,true);
 assert.deepEqual(await live(true),{ok:true,live:true},'repeating a switch is harmless');
 await as('marketer');
 assert.equal((await home()).length,1);
 await login();
 assert.deepEqual(await live(false),{ok:true,live:false});
 assert.equal((await panel()).live,false);
 await as('marketer');
 assert.deepEqual(await home(),[]);
 await reset();
 const events=await one("select jsonb_agg(jsonb_build_array(event,after_data->'live') order by id) from naturecare_private.telecom_audit where event='live'");
 assert.deepEqual(events,[['live',true],['live',false]]);
});

test('the panel reports the dispatcher, and the worker key can be kept in Vault alone',async t=>{
 const {db,one,reset,login,panel}=await setup(t);
 await login();
 assert.equal((await panel()).dispatch,false);
 await reset();
 const key='e'.repeat(64),check=k=>one('select telecom_worker_key($1)',[k]);
 await db.exec('set role service_role');
 assert.equal(await check(key),false,'no Vault, no key');
 await reset();
 await db.exec(`create schema vault;create table vault.decrypted_secrets(name text,decrypted_secret text);
  create schema cron;create table cron.job(jobname text,active boolean);
  insert into cron.job values('naturecare-telecom-v1',true)`);
 await db.query("insert into vault.decrypted_secrets values('telecom_worker_secret',$1)",[key]);
 await login();
 assert.equal((await panel()).dispatch,true);
 await assert.rejects(check(key),/permission denied/);
 await reset();
 await db.exec('set role service_role');
 assert.equal(await check(key),true);
 for(const wrong of ['f'.repeat(64),key.toUpperCase(),key.slice(1),'',null])assert.equal(await check(wrong),false);
 await reset();
 await db.query("update vault.decrypted_secrets set decrypted_secret='short'");
 await db.exec('set role service_role');
 assert.equal(await check('short'),false,'a malformed stored key never matches');
});
