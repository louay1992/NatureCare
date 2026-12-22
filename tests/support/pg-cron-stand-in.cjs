/* A small stand-in for the scheduler of pg_cron, for the night of the change-only catalogue on a real PostgreSQL 17
   (docs/catalogue-night-jobs.ar.md). It does what the public source does (citusdata/pg_cron v1.6.4, src/pg_cron.c, read on
   22 December 2026) when cron.use_background_workers is off:
   - a new client connection for every run, one command sent once (PQsendQuery), closed when it ends;
   - a job never runs twice at once: a run starts only from CRON_TASK_WAITING;
   - a minute that comes while the job still runs is not lost: pendingRunCount grows and the next run starts as soon as
     this one ends (StartPendingRuns, CRON_TASK_DONE). It lives in the scheduler's memory, so restart() forgets it;
   - at most cron.max_running_jobs (32) runs together, and one row of cron.job_run_details for each run.
   The clock is the caller's: `minuteMs` real milliseconds a minute, from `from` (UTC, as pg_cron reads its schedules).
   The tables are those of tests/support/night-plan-sql.cjs (CRON). */
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const field=(spec,n)=>spec.split(',').some(part=>{
 const [range,step]=part.split('/'),[a,b]=range==='*'?[0,Infinity]:range.split('-').map(Number);
 return n>=a&&n<=(b??a)&&(n-a)%Number(step||1)===0;
});
const due=(schedule,minute)=>{
 const [m,h,...rest]=schedule.trim().split(/\s+/);
 if(rest.join(' ')!=='* * *')throw Error(`not a nightly schedule: ${schedule}`);
 return field(m,minute%60)&&field(h,Math.floor(minute/60)%24);
};

class CronStandIn{
 constructor({admin,connect,from,minuteMs=60000,maxRunning=32}){
  Object.assign(this,{admin,connect,minuteMs,maxRunning});
  const [h,m]=from.split(':').map(Number);
  this.minute=h*60+m-1;this.tasks=new Map();this.runs=[];
 }
 get running(){return [...this.tasks.values()].filter(t=>t.run).length;}
 restart(){for(const t of this.tasks.values())t.pending=0;}
 async refresh(){
  const {rows}=await this.admin.query('select jobid,jobname,schedule,command,active from cron.job order by jobid');
  for(const [id,t] of this.tasks)if(!rows.some(r=>String(r.jobid)===id))t.job=null;
  for(const r of rows){const id=String(r.jobid),t=this.tasks.get(id)||{pending:0};t.job=r.active?r:null;this.tasks.set(id,t);}
 }
 start(task){
  const {jobid,jobname,command}=task.job,run={jobname,command,at:this.minute,t0:performance.now()};
  task.pending-=1;this.runs.push(run);
  task.run=(async()=>{
   const {rows:[{runid}]}=await this.admin.query(`insert into cron.job_run_details(jobid,command,status,start_time) values($1,$2,'running',clock_timestamp()) returning runid`,[jobid,command]);
   let status='failed',message='connection failed';
   try{
    const client=await this.connect();run.pid=client.processID;run.client=client;
    try{const r=await client.query(command);status='succeeded';message=r.command||'';}
    catch(e){message=`ERROR: ${e.message}`;run.code=e.code;}
    await client.end().catch(()=>{});
   }catch(e){message=e.message;}
   Object.assign(run,{status,message,ms:performance.now()-run.t0});delete run.client;
   await this.admin.query('update cron.job_run_details set status=$2,return_message=$3,end_time=clock_timestamp() where runid=$1',[runid,status,message]);
   if(!task.job)task.pending=0;
  })().finally(()=>{task.run=null;});
 }
 /* Minutes pass until `until` (UTC) or until stop() says so; the runs that wait then start and end too, as in pg_cron. */
 async run({until,stop=async()=>false,drain=true}){
  const [h,m]=until.split(':').map(Number),end=h*60+m;
  let next=performance.now();
  while(this.minute<end||(drain&&[...this.tasks.values()].some(t=>t.run||t.pending))){
   if(this.minute<end&&performance.now()>=next){
    await this.refresh();this.minute+=1;next+=this.minuteMs;
    for(const t of this.tasks.values())if(t.job&&due(t.job.schedule,this.minute))t.pending+=1;
   }
   for(const t of this.tasks.values())if(t.job&&!t.run&&t.pending>0&&this.running<this.maxRunning)this.start(t);
   if(await stop(this))break;
   await sleep(Math.min(20,this.minuteMs/10));
  }
  await Promise.all([...this.tasks.values()].map(t=>t.run));
  return this.runs;
 }
}
module.exports={CronStandIn,due};
