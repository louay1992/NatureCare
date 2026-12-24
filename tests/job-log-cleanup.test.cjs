// 20261224014000: pg_cron keeps a row for every run and never deletes one (139,389 rows, a third of the production database
// on 23 December 2026). naturecare_private.job_log_cleanup deletes the old ones in bounded steps.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap}=require('./database-fixture.cjs');

test('the job log keeps a week of good runs and a month of failed ones',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await bootstrap(db);
  await db.exec(`create schema cron;
   create table cron.job_run_details(runid bigserial primary key,jobid bigint,status text,start_time timestamptz,end_time timestamptz);
   insert into cron.job_run_details(jobid,status,start_time) select 1,'succeeded',now()-make_interval(days=>d) from generate_series(1,40) d;
   insert into cron.job_run_details(jobid,status,start_time) select 1,'failed',now()-make_interval(days=>d) from generate_series(1,40) d;
   insert into cron.job_run_details(jobid,status,start_time) values(1,'starting',null);`);
  await db.query('select naturecare_private.job_log_cleanup()');
  const left=(await db.query('select status,count(*)::int n from cron.job_run_details group by 1 order by 1')).rows;
  assert.deepEqual(left,[{status:'failed',n:29},{status:'starting',n:1},{status:'succeeded',n:6}]);
 }finally{await db.close();}
});
