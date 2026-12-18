const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount}=require('./database-fixture.cjs');

test('backup center separates owners, timed claims, history, file integrity and protected operations',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const val=async(sql,args=[])=>Object.values((await db.query('select '+sql,args)).rows[0])[0];
 const as=async(n,aal='aal2')=>{
  await db.exec('reset role; set role authenticated');
  await val("set_config('request.jwt.claims',$1,false)",[claims(n+'@example.test',id(n),{aal})]);
 };
 try{
  await bootstrap(db);
  for(const n of [901,902])await seedAccount(db,n+'@example.test',id(n));
  await db.exec(`insert into public.subscription_owners(user_id) values('${id(901)}');
   insert into owner_private.backup_catalog(object_key,created_at,size_bytes,verified,sha256,metadata)
   select 'file-'||i,'2026-12-01 22:00Z',100,i<=21,repeat('a',64),case when i=23 then '{"present":false}' else '{}' end::jsonb from generate_series(1,23) i;
   insert into owner_private.backup_jobs(actor_id,action,object_key,status,result)
   values('${id(901)}','download','file-1','succeeded',jsonb_build_object('url','SECRET','expires_at',now()+interval '10 minutes','internal','hidden'));
   update owner_private.backup_plan set worker_ready=true,next_due=now()-interval '1 day'`);
  await as(902);
  await assert.rejects(val('owner_backup_dashboard()'),/غير مسموح/);
  await assert.rejects(val("owner_backup_control('verify','file-1')"),/غير مسموح/);
  await as(901,'aal1');
  for(const action of ['cancel','schedule','verify'])await assert.rejects(val('owner_backup_control($1)',[action]),/OWNER_MFA_REQUIRED/);
  assert.ok(!JSON.stringify(await val("owner_backup_dashboard('jobs')")).includes('SECRET'));
  await assert.rejects(val("owner_private.begin_backup_run('schedule')"),/permission denied/);
  await as(901);
  const files=await val('owner_backup_dashboard()');
  assert.equal(files.summary.verified,21);assert.equal(files.summary.missing,1);assert.equal(files.summary.bytes,2100);
  assert.equal(files.rows.length,20);
  const next=await val("owner_backup_dashboard('files',1)");
  assert.equal(new Set([...files.rows,...next.rows].map(x=>x.object_key)).size,23);
  assert.equal((await val("owner_backup_dashboard('files',0,'verified','2026-12-02')")).total,21);
  const jobs=await val("owner_backup_dashboard('jobs',0,'','','file-1')");
  assert.equal(jobs.rows[0].download.url,'SECRET');assert.ok(!JSON.stringify(jobs).includes('hidden'));
  await assert.rejects(val("owner_backup_control('verify','file-23')"),/موثقة/);
  await assert.rejects(val("owner_backup_control('previous','file-23')"),/متاح/);
  const v=await val("owner_backup_control('verify','file-1')");
  assert.equal((await val("owner_backup_control('verify','file-1')")).id,v.id);
  await val("owner_backup_control('cancel',$1)",[v.id]);
  await assert.rejects(val("owner_backup_control('cancel',$1)",[v.id]),/إلغاء/);
  await assert.rejects(val("owner_backup_control('schedule',null,0,3,200,0)"),/موعد/);
  await val("owner_backup_control('schedule',null,0,12,360,6)");
  await assert.rejects(val("owner_backup_control('schedule',null,0,12,360,0)"),/تغيّر/);
  await db.exec('reset role');
  assert.equal(await val("owner_private.begin_backup_run('schedule')"),null);
  assert.equal(await val("owner_private.next_backup('2026-12-18 02:00:00Z',24,300)='2026-12-19 02:00:00Z'"),true);
  assert.equal(await val("owner_private.next_backup('2026-12-18 02:10:00Z',6,1020)='2026-12-18 08:00:00Z'"),true);
  await as(901);await val("owner_backup_control('schedule',null,1,12,360,0)");
  await db.exec('reset role;update owner_private.runtime_state set maintenance=true');
  assert.equal(await val("owner_private.begin_backup_run('schedule')"),null);
  await db.exec('update owner_private.runtime_state set maintenance=false');
  const op=await val("owner_private.begin_backup_run('schedule')");assert.ok(op);
  assert.equal(await val("owner_private.begin_backup_run('schedule')"),null);
  await as(901);
  await assert.rejects(val("owner_backup_control('cancel',$1)",[op]),/إلغاء/);
  await db.exec(`reset role;update owner_private.backup_jobs set status='succeeded',result='{"object_key":"file-5"}' where id='${op}'`);
  assert.equal(await val("owner_private.begin_backup_run('schedule')"),null);
  await as(901);
  assert.equal((await val("owner_backup_dashboard('files',0,'schedule')")).rows[0].object_key,'file-5');
  assert.equal((await val("owner_backup_dashboard('jobs',0,'','','file-5')")).total,1);
  await db.exec(`reset role;update owner_private.backup_catalog set metadata=metadata||'{"previous_count":1,"previous_bytes":100}'::jsonb where object_key='file-23'`);
  await as(901);
  assert.equal((await val("owner_backup_dashboard()")).summary.previous_bytes,100);
  assert.ok((await val("owner_backup_control('previous','file-23')")).id);
 }finally{await db.close();}
});

test('owner backup link belongs with system settings and never enters ordinary navigation', async()=>{
 const {organize}=await import('../console-presentation.js')
 const {ROUTES}=await import('../console-model.js')
 const group=routes=>organize(routes).filter(([,rows])=>rows.some(([key])=>key==='backups')).map(([label])=>label)
 assert.deepEqual(group(ROUTES),[])
 assert.deepEqual(group([...ROUTES,['backups','النسخ الاحتياطي']]),['النظام'])
})
