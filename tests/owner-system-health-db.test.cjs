const {test}=require('node:test');
const assert=require('node:assert/strict');
const {readFileSync}=require('node:fs');
const {resolve}=require('node:path');
const {bootstrap,id,claims,seedAccount}=require('./database-fixture.cjs');

test('owner health is a read-only, MFA-gated, redacted snapshot of available sources',async()=>{
  const {PGlite}=await import('@electric-sql/pglite');
  const db=new PGlite();
  const health=async()=> (await db.query('select public.owner_system_health() as data')).rows[0].data;
  const asUser=async(n,options={})=>{
    await db.exec('reset role; set role authenticated');
    await db.query("select set_config('request.jwt.claims',$1,false)",[claims(n+'@example.test',id(n),options)]);
  };
  try {
    await bootstrap(db);
    for (const n of [901,902]) await seedAccount(db,n+'@example.test',id(n));
    await db.query('insert into public.subscription_owners(user_id) values($1)',[id(901)]);
    for (const role of ['anon','service_role']) {
      await db.exec('reset role; set role '+role);
      await assert.rejects(health,/permission denied/);
    }
    await asUser(902);
    await assert.rejects(health,/لمالك النظام فقط/);
    await asUser(901,{aal:'aal1'});
    await assert.rejects(health,/OWNER_MFA_REQUIRED/);
    await asUser(901,{session:id(902)});
    await assert.rejects(health,/لمالك النظام فقط/);
    await db.exec("reset role; update auth.sessions set aal='aal1'");
    await asUser(901);
    await assert.rejects(health,/OWNER_MFA_REQUIRED/);
    await db.exec("reset role; update auth.sessions set aal='aal2'");
    await db.exec('reset role; update public.subscription_owners set active=false');
    await asUser(901);
    await assert.rejects(health,/لمالك النظام فقط/);
    await db.exec('reset role; update public.subscription_owners set active=true');
    await asUser(901);
    const empty=await health();
    assert.ok(Date.parse(empty.checkedAt));
    assert.equal(empty.jobs,null);
    assert.equal(empty.jobsTruncated,null);
    assert.equal(empty.database.slowQueries,null);
    assert.ok(empty.database.maxConnections>0);
    assert.ok(empty.database.sizeBytes>0);
    assert.deepEqual(empty.services.map(s=>s.id),['telecom','tsa','otp','push','ai']);
    assert.ok(empty.services.every(s=>s.state==='unknown'));
    assert.equal(empty.services.find(s=>s.id==='otp').pending,null);
    assert.deepEqual(empty.diagnostics,[]);
    await db.exec(`reset role;
      create schema cron;
      create table cron.job(jobid bigint primary key, jobname text,schedule text,active boolean,command text,
        database text default current_database());
      create table cron.job_run_details(runid bigint primary key, jobid bigint,status text,
        start_time timestamptz,end_time timestamptz,return_message text);
      create table extensions.pg_stat_statements(dbid oid,queryid bigint,calls bigint,mean_exec_time float,max_exec_time float,query text);
      insert into extensions.pg_stat_statements values
        ((select oid from pg_database where datname=current_database()),9012345678901234567,3,20.234,65.1,'PRIVATE_TEXT'),
        (0,900,1,999,999,'PRIVATE_TEXT');
    `);
    await asUser(901);
    assert.deepEqual((await health()).jobs,[]);
    await db.exec(`reset role;
      insert into cron.job values
        (1,'naturecare-queue','*/5 * * * *',true,'PRIVATE_TEXT'),
        (2,'PRIVATE_TEXT','15 seconds',false,'PRIVATE_TEXT'),
        (3,'naturecare-archive','30-59 0 * * *',true,null),
        (4,'naturecare-rare','@yearly',true,null),
        (5,'naturecare-probe','15 seconds',true,null);
      insert into cron.job values (6,'naturecare-other','* * * * *',true,null,'another_database');
      insert into cron.job_run_details values
        (1,1,'succeeded',now()-interval '3 hours',now()-interval '2 hours','PRIVATE_TEXT'),
        (2,1,'failed',now()-interval '2 hours',now()-interval '2 hours','PRIVATE_TEXT'),
        (3,1,'failed',now()-interval '1 hour',now()-interval '1 hour'+interval '2 seconds','statement timeout PRIVATE_TEXT'),
        (4,5,'succeeded',now()-interval '1 minute',now()-interval '1 minute',null);
      insert into naturecare_private.diagnostics_issues(id,fingerprint,app,environment,error_type,error_code,
        operation,severity,latest_version) values
        (gen_random_uuid(),'private-id','owner','production','PRIVATE_TEXT','PRIVATE_TEXT','PRIVATE_TEXT','fatal','1.1.0');
      insert into naturecare_private.diagnostics_events(id,issue_id,app,installation,occurred_at,build,payload)
        select gen_random_uuid(),id,'owner',gen_random_uuid(),now(),10,
          '{"platform":"android","severity":"fatal","version":"1.1.0","message":"PRIVATE_TEXT"}'
        from naturecare_private.diagnostics_issues;
      update naturecare_private.tsa_settings set enabled=true,wallet='PRIVATE_TEXT_12345',
        last_ok=now(),last_error='PRIVATE_TEXT';
      update naturecare_private.customer_push_settings set enabled=true;
      insert into naturecare_private.customer_push_errors(context,code) values ('PRIVATE_TEXT','PRIVATE_TEXT');
      update naturecare_private.telecom_connectors set live=true;
      update naturecare_private.telecom_funds set valid=true,checked_at=now(),attempted_at=now();
      update naturecare_private.otp_settings set provider='sms';
      insert into naturecare_private.otp_challenges(purpose,phone,code_hash,channel,client_key,expires_at,test_window,verified_at)
        values ('register','0990000000','PRIVATE_TEXT','sms','PRIVATE_TEXT_KEY',now()+interval '1 minute',gen_random_uuid(),null),
          ('customer','0990000001','PRIVATE_TEXT','sms','PRIVATE_TEXT_KEY',now()+interval '1 minute',null,null),
          ('register','0990000002','PRIVATE_TEXT','sms','PRIVATE_TEXT_KEY',now()+interval '1 minute',null,now());
      insert into naturecare_private.nature_ai_operations(environment,account_id,operation_id,scope,fingerprint,skill,version,
        plan,kind,provider,reserved_at,expires_at,budget_day,cycle,allowance,units,max_cost,state)
      select 'lab','PRIVATE_TEXT',provider,'{}','PRIVATE_TEXT','provider.check','1','zahra','admin',provider,
        now(),now()+interval '5 minutes',(now() at time zone 'Asia/Damascus')::date,current_date,1,1,1,'unknown'
      from (values('simulation'),('openai')) as sample(provider);
    `);
    await asUser(901);
    await db.exec('begin read only');
    const report=await health();
    await db.exec('commit');
    assert.doesNotMatch(JSON.stringify(report),/PRIVATE_TEXT|@example\.test|private-id|099000000/);
    assert.equal(report.jobsTruncated,false);
    assert.equal(report.jobs.length,5);
    assert.deepEqual(report.database.slowQueries,[{id:'9012345678901234567',calls:3,meanMs:20.23,maxMs:65.1}]);
    const [queue,disabled,archive,rare,probe]=report.jobs;
    assert.equal(queue.durationMs,2000);
    assert.equal(queue.consecutiveFailures,2);
    assert.equal(queue.errorCode,'timeout');
    assert.equal(queue.lastStatus,'failed');
    assert.ok(queue.lastFailure && queue.lastSuccess && queue.late);
    assert.ok(Date.parse(queue.nextRun)>Date.parse(report.checkedAt));
    assert.equal(disabled.nextRun,null);
    assert.equal(disabled.late,null);
    assert.equal(disabled.lastRun,null);
    assert.ok(archive.nextRun);
    assert.equal(rare.nextRun,null);
    assert.equal(probe.late,true);
    assert.equal(probe.nextRun,null);
    assert.equal(report.services.find(s=>s.id==='telecom').state,'ok');
    const otp=report.services.find(s=>s.id==='otp');
    assert.equal(otp.state,'ok');
    assert.equal(otp.pending,1);
    assert.equal(otp.failures,null);
    const ai=report.services.find(s=>s.id==='ai');
    assert.equal(ai.state,'warn');
    assert.equal(ai.pending,1);
    assert.equal(ai.failures,0);
    assert.equal(report.services.find(s=>s.id==='tsa').state,'warn');
    const push=report.services.find(s=>s.id==='push');
    assert.equal(push.failures,1);
    assert.equal(push.state,'warn');
    assert.ok(push.lastError);
    assert.equal(report.diagnostics.length,1);
    assert.equal(report.diagnosticsTruncated,false);
    assert.deepEqual(report.diagnostics[0],{app:'owner',version:'1.1.0',platform:'android',errors:1,fatal:1,lastAt:report.diagnostics[0].lastAt});
    await db.exec(`reset role;
      insert into cron.job_run_details values (5,1,'succeeded',now(),now(),'PRIVATE_TEXT');
    `);
    await asUser(901);
    const recovered=(await health()).jobs[0];
    assert.equal(recovered.consecutiveFailures,0);
    assert.equal(recovered.late,false);
    assert.ok(recovered.lastFailure);
    await db.exec(`reset role;
      insert into cron.job_run_details select 100+i,5,'succeeded',now(),now(),null from generate_series(1,25000) i;
      insert into naturecare_private.diagnostics_events(id,issue_id,app,installation,occurred_at,build,payload)
        select gen_random_uuid(),id,'PRIVATE_TEXT',gen_random_uuid(),now(),10,
          '{"platform":"PRIVATE_TEXT","severity":"error","version":"PRIVATE_TEXT"}'
        from naturecare_private.diagnostics_issues cross join generate_series(1,5000);
    `);
    await asUser(901);
    const capped=await health();
    assert.ok(capped.jobsTruncated && capped.diagnosticsTruncated);
    assert.equal(capped.jobs.length,5);
    assert.equal(capped.jobs[0].lastRun,null);
    assert.equal(capped.diagnostics[0].errors,5000);
    assert.doesNotMatch(JSON.stringify(capped),/PRIVATE_TEXT/);
    await db.exec('reset role');
    await db.exec(readFileSync(resolve(__dirname,'../docs/verification/20261231051000_owner_system_health-rollback.sql'),'utf8'));
    await assert.rejects(health,/does not exist/);
  } finally { await db.close(); }
});
