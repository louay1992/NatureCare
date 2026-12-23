// service_health (20261224015000): the database's part of /api/health. Words only: a visitor learns that the service runs,
// never a number about the business.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap}=require('./database-fixture.cjs');

test('the database says whether it runs, in words, to a visitor without an account',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const ask=async()=>{await db.exec('reset role;set role anon');try{return (await db.query('select service_health() h')).rows[0].h;}finally{await db.exec('reset role');}};
 try{
  await bootstrap(db);
  await t.test('no scheduler here: unknown, and the rest is well',async()=>{
   assert.deepEqual(await ask(),{ok:true,maintenance:false,scheduler:'unknown',connections:'ok'});
  });
  await t.test('jobs that ran a minute ago are on time, and after a quiet quarter of an hour they are late',async()=>{
   await db.exec(`create schema cron;create table cron.job_run_details(runid bigserial primary key,status text,start_time timestamptz);
    insert into cron.job_run_details(status,start_time) values('succeeded',now()-interval '1 day'),('succeeded',now()-interval '1 minute'),('starting',null)`);
   assert.equal((await ask()).scheduler,'ok');
   await db.exec("update cron.job_run_details set start_time=now()-interval '16 minutes' where runid=2");
   assert.equal((await ask()).scheduler,'late');
  });
  await t.test('maintenance is said',async()=>{
   await db.exec('update owner_private.runtime_state set maintenance=true where id');
   assert.equal((await ask()).maintenance,true);
  });
 }finally{await db.close();}
});
