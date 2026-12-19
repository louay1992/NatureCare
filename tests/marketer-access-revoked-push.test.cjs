/* A silent `access_revoked` push (owner, 19 December 2026, plan §5 item 5): when a marketer loses her access (her
   membership suspended or moved off her team, her team or her sales record stopped, or a forced password change after
   an access recovery), the server queues one data-only push to her bound phones, so the open app syncs at once and shows
   the existing rejection screen. Run on the real migration chain; external delivery is the fixture's net.http_post stub
   (net.calls) and a stub FCM transport. The payload carries no personal data, and only installations that said their
   receiver keeps it silent are sent it. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {generateKeyPairSync}=require('node:crypto');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

const MIGRATION='20261219190000_marketer_access_revoked_push.sql';

test('access_revoked: queued on every path that ends her access, silent, and only for capable installations',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'arp-admin@test',supervisor:'arp-supervisor@test',marketer:'arp-marketer@test',other:'arp-other@test',moved:'arp-moved@test'};
 const uid=role=>userId(emails[role]);
 const one=async(q,args)=>Object.values((await db.query(q,args)).rows[0])[0];
 const as=async role=>{
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role])]);
  await db.exec("select set_config('request.path','',false),set_config('request.method','',false)");
 };
 const superuser=()=>db.exec('reset role');
 const calls=async()=>{await superuser();return (await db.query("select payload from net.calls where payload->>'kind'='access_revoked' order by id")).rows.map(r=>r.payload);};
 const clear=async()=>{await superuser();await db.exec('delete from net.calls');};
 const bind=async(inst,role)=>{await superuser();return one("select native_device_action($1::uuid,'marketer',$2,'bind',$4,$3)",[inst,'b'.repeat(64),uid(role),'fcm-'+inst]);};
 const binding=async inst=>{await superuser();return one('select binding_id from native_push_devices where installation_id=$1',[inst]);};
 const enable=async(role,inst,bindingId=null)=>{const b=bindingId??await binding(inst);await as(role);return one('select marketer_enable_access_signal($1,$2)',[inst,b]);};
 const decided=async member=>{await superuser();return one('select decided_at from marketer_memberships where id=$1',[member]);};
 const setActive=async(member,active,team=id(7))=>{const at=await decided(member);await as('admin');return one('select admin_set_marketer_membership_active($1,$2,$3,$4)',[member,active,team,at]);};
 try{
  await bootstrap(db);for(const email of Object.values(emails))await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id,perms) values('${emails.admin}','${uid('admin')}',null);
   insert into delivery_provinces(id,name) values('${id(4)}','Province');
   insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin) values
    ('${id(7)}','Team A','ARPTEAMA','${uid('supervisor')}',10),('${id(17)}','Team B','ARPTEAMB','${uid('supervisor')}',10);
   insert into marketers(id,name,phone) values('${id(8)}','Marketer','0900000001'),('${id(18)}','Other','0900000002'),('${id(28)}','Moved','0900000003');
   insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status,marketer_id,decided_by,decided_at) values
    ('${id(9)}','${uid('marketer')}','${id(7)}','Marketer','0900000001','${id(4)}','approved','${id(8)}','${uid('admin')}','2026-01-01T00:00:00Z'),
    ('${id(19)}','${uid('other')}','${id(7)}','Other','0900000002','${id(4)}','approved','${id(18)}','${uid('admin')}','2026-01-01T00:00:00Z'),
    ('${id(29)}','${uid('moved')}','${id(17)}','Moved','0900000003','${id(4)}','approved','${id(28)}','${uid('admin')}','2026-01-01T00:00:00Z');
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id) values
    ('${uid('marketer')}','${id(12)}','${uid('admin')}','marketer','Marketer','0900000001','${id(4)}'),
    ('${uid('other')}','${id(13)}','${uid('admin')}','marketer','Other','0900000002','${id(4)}'),
    ('${uid('moved')}','${id(14)}','${uid('admin')}','marketer','Moved','0900000003','${id(4)}');
   insert into push_config values('fn_url','https://test.invalid'),('push_secret','synthetic-only') on conflict(key) do update set value=excluded.value;`);
  for(const [inst,role] of [[id(61),'marketer'],[id(62),'other'],[id(63),'moved']])assert.ok(await bind(inst,role));

  await t.test('only her own enabled marketer installation can say its receiver keeps the signal silent',async()=>{
   const mine=await binding(id(61)),theirs=await binding(id(62));
   await db.exec('reset role;set role anon');
   await assert.rejects(db.query('select marketer_enable_access_signal($1,$2)',[id(61),mine]),/permission denied/);
   assert.equal(await enable('marketer',id(61),theirs),false,'another binding');
   assert.equal(await enable('marketer',id(62),theirs),false,'another marketer\'s phone');
   assert.equal(await enable('supervisor',id(61),mine),false,'a supervisor is no member');
   assert.equal(await enable('marketer',id(61),mine),true);
   assert.equal(await enable('moved',id(63)),true);
   await superuser();
   assert.deepEqual((await db.query('select installation_id from native_push_devices where access_signal order by installation_id')).rows.map(r=>r.installation_id),[id(61),id(63)]);
   // The targets are for the push function alone, and keep her device after her access ended (the gate is the binding).
   await as('marketer');await assert.rejects(db.query('select * from marketer_access_signal_targets($1)',[uid('marketer')]),/permission denied/);
   await superuser();
   const targets=(await db.query('select * from marketer_access_signal_targets($1)',[uid('marketer')])).rows;
   assert.deepEqual(targets.map(r=>Object.keys(r).sort()),[['app_scope','binding_id','fcm_token','installation_id']]);
   assert.equal(targets[0].binding_id,mine);
   assert.equal((await db.query('select * from marketer_access_signal_targets($1)',[uid('other')])).rows.length,0,'not capable: nothing');
  });

  await t.test('suspension queues one silent signal with no personal data; reactivation and retries queue none',async()=>{
   await clear();
   await setActive(id(9),false);
   const sent=await calls();
   assert.deepEqual(sent,[{kind:'access_revoked',marketer_user:uid('marketer')}],'only the kind and the recipient');
   for(const forbidden of ['title','body','name','phone','team','order_id','tag'])assert.ok(!(forbidden in sent[0]),forbidden);
   await superuser();
   assert.equal((await db.query('select * from marketer_access_signal_targets($1)',[uid('marketer')])).rows.length,1,'her phone stays a target while suspended');
   await setActive(id(9),false);assert.equal((await calls()).length,1,'the same decision again changes nothing');
   await setActive(id(9),true);assert.equal((await calls()).length,1,'reactivation is no revocation');
   await superuser();assert.equal(await one('select status from marketer_memberships where id=$1',[id(9)]),'approved');
  });

  await t.test('an installation that never said it is capable, or a marketer without a bound phone, is not sent it',async()=>{
   await clear();
   await setActive(id(19),false);
   assert.deepEqual(await calls(),[],'her receiver would show an empty notification: never sent');
   await setActive(id(19),true);
  });

  await t.test('moving her off her team, removing her membership, stopping her team or her sales record each queue it',async()=>{
   await clear();
   await superuser();await db.exec(`update marketer_memberships set team_id='${id(7)}' where id='${id(29)}'`);
   assert.deepEqual(await calls(),[{kind:'access_revoked',marketer_user:uid('moved')}],'team moved');
   await clear();
   await db.exec(`update marketer_memberships set name='Renamed' where id='${id(9)}'`);
   assert.deepEqual(await calls(),[],'an edit that keeps her access queues nothing');
   await db.exec(`update marketers set active=false where id='${id(8)}'`);
   assert.deepEqual(await calls(),[{kind:'access_revoked',marketer_user:uid('marketer')}],'sales record stopped');
   await db.exec(`update marketers set active=true where id='${id(8)}'`);
   await clear();
   await db.exec(`update sales_teams set active=false where id='${id(7)}'`);
   assert.deepEqual((await calls()).map(c=>c.marketer_user).sort(),[uid('marketer'),uid('moved')].sort(),'team stopped: each capable approved member once');
   await db.exec(`update sales_teams set active=true where id='${id(7)}'`);
   await clear();
   await db.exec(`update marketer_memberships set status='rejected' where id='${id(29)}'`);
   assert.deepEqual(await calls(),[{kind:'access_revoked',marketer_user:uid('moved')}],'any status away from approved');
   await clear();
   await db.exec(`delete from marketer_memberships where id='${id(29)}'`);
   assert.deepEqual(await calls(),[],'a membership no longer approved was already signalled');
  });

  await t.test('a forced password change (an access recovery issued) queues it',async()=>{
   await clear();await superuser();
   await db.exec(`insert into naturecare_private.access_recoveries(id,user_id,actor,reason) values('${id(81)}','${uid('marketer')}','${uid('admin')}','lost phone')`);
   assert.deepEqual(await calls(),[],'a request alone changes nothing');
   await db.query('select staff_recovery_finish($1,true)',[id(81)]);
   assert.deepEqual(await calls(),[{kind:'access_revoked',marketer_user:uid('marketer')}]);
   await clear();
   await db.exec(`insert into naturecare_private.access_recoveries(id,user_id,actor,reason) values('${id(82)}','${uid('marketer')}','${uid('admin')}','lost phone')`);
   await db.query('select staff_recovery_finish($1,false)',[id(82)]);
   assert.deepEqual(await calls(),[],'a failed recovery changes nothing');
  });

  await t.test('a rebind forgets the capability, and a missing push configuration never blocks the decision',async()=>{
   await bind(id(61),'other');
   await superuser();assert.equal(await one('select access_signal from native_push_devices where installation_id=$1',[id(61)]),false);
   assert.equal(await enable('other',id(61)),true,'the new binding says it again');
   await superuser();await db.exec("delete from push_config where key='fn_url'");
   await clear();
   await setActive(id(19),false);
   await superuser();assert.equal(await one('select status from marketer_memberships where id=$1',[id(19)]),'suspended');
   assert.deepEqual(await calls(),[]);
  });
 }finally{await db.close();}
});

test('access_revoked: the migration is hand-written, private and keeps the functions locked down',()=>{
 const sql=fs.readFileSync(path.join(__dirname,'../supabase/migrations',MIGRATION),'utf8');
 assert.match(sql,/revoke all on function public\.marketer_access_signal_targets\(uuid\) from public, anon, authenticated;/);
 assert.match(sql,/grant execute on function public\.marketer_access_signal_targets\(uuid\) to service_role;/);
 assert.match(sql,/revoke all on function public\.marketer_enable_access_signal\(uuid, uuid\) from public, anon;/);
 assert.match(sql,/revoke all on function naturecare_private\.push_access_revoked\(uuid\) from public, anon, authenticated;/);
 assert.equal((sql.match(/security definer/g)||[]).length,(sql.match(/security definer set search_path = ''/g)||[]).length,'every definer function pins its search path');
 assert.ok(!/grant[^;]*\bto (?:anon|public)\b/i.test(sql),'nothing is granted to anon or public');
});

test('access_revoked: FCM sends a data-only message with nothing but the kind and the binding',async()=>{
 const {createFcmSender,accessSignalMessage}=await import('../supabase/functions/_shared/fcm.ts');
 const device={installation_id:'i',fcm_token:'device-token',binding_id:'binding-1',app_scope:'marketer',live_tracking:true};
 const message=accessSignalMessage(device,false);
 assert.deepEqual(message,{token:'device-token',data:{kind:'access_revoked',binding_id:'binding-1',app_scope:'marketer'},
  android:{priority:'HIGH',ttl:'3600s',restricted_package_name:'net.naturecare.marketer'}});
 assert.equal(accessSignalMessage(device,true).android.restricted_package_name,'net.naturecare.marketer.preview');
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});
 const sent=[];
 const sender=createFcmSender({project_id:'p',client_email:'e@e',private_key:privateKey.export({type:'pkcs8',format:'pem'})},async(url,options)=>{
  sent.push(options);return Response.json(url.includes('oauth2')?{access_token:'t'}:{name:'messages/m'});
 });
 assert.equal((await sender(device,{signal:'access_revoked',title:'',body:''})).ok,true);
 assert.deepEqual(JSON.parse(sent[1].body).message,message,'the sender sends exactly that message for a signal');
});

test('access_revoked: send-push delivers the signal to the targets and removes unregistered tokens',async()=>{
 const {deliverAccessSignal}=await import('../supabase/functions/_shared/access-signal.ts');
 const devices=[{installation_id:'a',fcm_token:'ta',binding_id:'ba',app_scope:'marketer'},{installation_id:'b',fcm_token:'tb',binding_id:'bb',app_scope:'marketer'},
  {installation_id:'c',fcm_token:'tc',binding_id:'bc',app_scope:'supervisor'}];
 const sent=[],removed=[],asked=[];
 const result=await deliverAccessSignal('00000000-0000-4000-8000-000000000009',{
  targets:async user=>{asked.push(user);return {data:devices,error:null};},
  send:async device=>{sent.push(device.installation_id);return device.installation_id==='b'?{ok:false,unregistered:true}:{ok:true,unregistered:false};},
  remove:async device=>{removed.push(device.installation_id);},
 });
 assert.deepEqual(asked,['00000000-0000-4000-8000-000000000009']);
 assert.deepEqual(sent,['a','b'],'a marketer signal never reaches another app scope');
 assert.deepEqual(removed,['b']);
 assert.deepEqual(result,{fcm_sent:1,fcm_removed:1,fcm_failed:1,native_error:null});
 assert.deepEqual(await deliverAccessSignal('x',{targets:async()=>({data:null,error:{code:'PGRST202'}}),send:async()=>({ok:true}),remove:async()=>{}}),
  {fcm_sent:0,fcm_removed:0,fcm_failed:0,native_error:'NATIVE_MIGRATION_REQUIRED'});
 const index=fs.readFileSync(path.join(__dirname,'../supabase/functions/send-push/index.ts'),'utf8');
 const branch=index.slice(index.indexOf('payload.kind === "access_revoked"'));
 assert.ok(branch.length>0&&branch.indexOf('deliverAccessSignal(')<branch.indexOf('typeof title !== "string"'),'the signal is handled before the title check');
 assert.match(index,/db\.rpc\("marketer_access_signal_targets", \{ p_user: /);
});

// The way back: docs/verification/marketer-access-revoked-push-rollback.sql drops everything the migration added (it is
// additive only), and a suspension then behaves as before it: decided, with no signal queued.
test('access_revoked: the rollback script removes every object the migration added',async()=>{
 const rollback=fs.readFileSync(path.join(__dirname,'..','docs','verification','marketer-access-revoked-push-rollback.sql'),'utf8');
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const admin='arpr-admin@test',marketer='arpr-marketer@test';
 const count=async q=>Number(Object.values((await db.query(q)).rows[0])[0]);
 try{
  await bootstrap(db);for(const email of [admin,marketer])await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id,perms) values('${admin}','${userId(admin)}',null);
   insert into delivery_provinces(id,name) values('${id(4)}','Province');
   insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin) values('${id(7)}','Team A','ARPRTEAM','${userId(admin)}',10);
   insert into marketers(id,name,phone) values('${id(8)}','Marketer','0900000001');
   insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status,marketer_id,decided_by,decided_at) values
    ('${id(9)}','${userId(marketer)}','${id(7)}','Marketer','0900000001','${id(4)}','approved','${id(8)}','${userId(admin)}','2026-01-01T00:00:00Z');
   insert into push_config values('fn_url','https://test.invalid'),('push_secret','synthetic-only') on conflict(key) do update set value=excluded.value;`);
  const objects=`select (select count(*) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where p.proname in
    ('reset_access_signal','marketer_enable_access_signal','marketer_access_signal_targets','push_access_revoked',
     'membership_access_revoked','team_access_revoked','marketer_record_access_revoked','recovery_access_revoked'))
   +(select count(*) from pg_trigger where tgname in ('nc_reset_access_signal','nc_membership_access_revoked','nc_team_access_revoked',
     'nc_marketer_record_access_revoked','nc_recovery_access_revoked'))
   +(select count(*) from information_schema.columns where table_name='native_push_devices' and column_name='access_signal')`;
  assert.equal(await count(objects),14,'eight functions, five triggers and one column before');
  await db.exec(rollback);
  assert.equal(await count(objects),0,'nothing left after the rollback');
  await db.exec(rollback);
  await db.exec('delete from net.calls');
  await db.exec(`update marketer_memberships set status='suspended' where id='${id(9)}'`);
  assert.equal(await count("select count(*) from net.calls where payload->>'kind'='access_revoked'"),0);
  assert.equal(await count(`select count(*) from marketer_memberships where id='${id(9)}' and status='suspended'`),1);
 }finally{await db.close();}
});
