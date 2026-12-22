/* The SQL of the owner's plan for the night jobs, docs/catalogue-night-jobs.ar.md, by name: each block there starts with
   `-- night:<name>`. The tests run these very blocks, so that what the plan tells the reader to paste is what was tried.
   With them, a stand-in for pg_cron (not in PGlite nor on the test servers) with the columns of its tables. */
const fs=require('node:fs');
const path=require('node:path');

function nightPlan(){
 const text=fs.readFileSync(path.join(__dirname,'../../docs/catalogue-night-jobs.ar.md'),'utf8');
 const blocks={};
 for(const [,sql] of text.matchAll(/```sql\n([\s\S]*?)```/g)){
  const name=/^-- night:([a-z-]+)/.exec(sql)?.[1];
  if(!name)throw Error(`a block of the plan has no name: ${sql.slice(0,80)}`);
  if(blocks[name])throw Error(`two blocks named ${name}`);
  blocks[name]=sql;
 }
 return {text,sql:blocks};
}

const CRON=`create schema cron;
 create table cron.job(jobid bigserial primary key,schedule text,command text,active boolean not null default true,jobname text unique);
 create table cron.job_run_details(jobid bigint,runid bigserial primary key,job_pid integer,database text,username text,command text,
  status text,return_message text,start_time timestamptz,end_time timestamptz);
 create function cron.schedule(p_name text,p_schedule text,p_command text) returns bigint language sql as
  'insert into cron.job(jobname,schedule,command) values(p_name,p_schedule,p_command)
   on conflict (jobname) do update set schedule=excluded.schedule,command=excluded.command returning jobid';
 create function cron.unschedule(p_id bigint) returns boolean language sql as 'delete from cron.job where jobid=p_id returning true';`;

module.exports={nightPlan,CRON};
