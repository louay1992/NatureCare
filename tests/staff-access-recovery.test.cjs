// Administrator-assisted access recovery, isolated: the real staff-recover-access Edge Function code against the
// full migration chain in PGlite. Only Supabase Auth's admin calls and the PostgREST transport are simulated.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url'),{register}=require('node:module');
const {createHash}=require('node:crypto');
const hash=pw=>'bcrypt:'+createHash('sha256').update(pw).digest('hex');
const {bootstrap,id,claims,userId,seedAccount,seedSession}=require('./database-fixture.cjs');
const {mockEdgeDiagnostics}=require('./edge-diagnostics-fixture.cjs');

let db,queue=Promise.resolve();
const exclusive=fn=>{const run=queue.then(fn,fn);queue=run.catch(()=>{});return run;};
const one=async(q,a)=>{const r=(await db.query(q,a)).rows[0];return r?Object.values(r)[0]:undefined;};
const tokens=new Map();
const sessions=new Map();
const as=async(email,uid)=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email,uid,{session:sessions.get(uid)||uid})]);};
const rpc=who=>(name,args)=>exclusive(async()=>{
 try{if(who)await as(who.email,who.uid);else await db.exec('reset role');const k=Object.keys(args);
  const r=await db.query('select public.'+name+'('+k.map((x,i)=>x+' => $'+(i+1)).join(',')+') v',k.map(x=>args[x]));
  return {data:r.rows[0].v,error:null};}catch(e){return {data:null,error:{message:e.message}};}finally{await db.exec('reset role');}
});
let failUpdate=false;
globalThis.__fakeCreateClient=(url,key,o)=>{
 const who=tokens.get((o?.global?.headers?.Authorization||'').replace('Bearer ',''));
 const service=key==='service-role-key';
 return {rpc:rpc(service?null:who),auth:{admin:service?{
  getUserById:async uid=>exclusive(async()=>{await db.exec('reset role');const u=(await db.query('select id,email from auth.users where id=$1',[uid])).rows[0];return u?{data:{user:u},error:null}:{data:null,error:{message:'not found'}};}),
  updateUserById:async(uid,{password})=>exclusive(async()=>{if(failUpdate)return {data:null,error:{message:'x'}};await db.exec('reset role');await db.query('update auth.users set encrypted_password=$2 where id=$1',[uid,hash(password)]);return {data:{},error:null};})
 }:undefined}};
};
let handler;
async function load(){
 register('data:text/javascript,'+encodeURIComponent(`export async function resolve(s,c,n){
  if(s.startsWith('npm:@supabase/supabase-js'))return {url:'data:text/javascript,'+encodeURIComponent('export const createClient=(...a)=>globalThis.__fakeCreateClient(...a);'),shortCircuit:true};
  return n(s,c);}`),pathToFileURL(__filename));
 const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_ANON_KEY:'anon-key',SUPABASE_SERVICE_ROLE_KEY:'service-role-key',APP_ORIGIN:'https://dashboard.nature-care.net'};
 globalThis.Deno={env:{get:k=>env[k]},serve:h=>{handler=h;}};
 await import(pathToFileURL(path.resolve('supabase/functions/staff-recover-access/index.ts')).href);
}
const call=async(token,body,origin='https://dashboard.nature-care.net')=>{
 const headers={'content-type':'application/json',authorization:'Bearer '+token};if(origin)headers.origin=origin;
 const r=await handler(new Request('https://example.supabase.co/functions/v1/staff-recover-access',{method:'POST',headers,body:JSON.stringify(body)}));
 return {status:r.status,cache:r.headers.get('cache-control'),body:await r.json()};
};

test('a full administrator recovers a sales account with a one-time password, fully audited',async()=>{
 const diagnostics=mockEdgeDiagnostics();
 const {PGlite}=await import('@electric-sql/pglite');db=new PGlite();
 const ADMIN='rec-admin@test',LIMITED='rec-limited@test',M='0933000111@sales.naturecare.local',CAP='0955000333@captain.local';
 try{
  await bootstrap(db);await load();
  for(const e of [ADMIN,LIMITED,M,CAP])await seedAccount(db,e);
  tokens.set('admin',{email:ADMIN,uid:userId(ADMIN)});tokens.set('limited',{email:LIMITED,uid:userId(LIMITED)});tokens.set('marketer',{email:M,uid:userId(M)});
  await db.exec(`insert into admins(email,auth_user_id) values('${ADMIN}','${userId(ADMIN)}');
   insert into admins(email,auth_user_id,perms) values('${LIMITED}','${userId(LIMITED)}',array['orders']);
   insert into delivery_provinces(id,name) values('${id(1)}','دمشق');
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id) values
    ('${userId(M)}','${id(901)}','${userId(ADMIN)}','marketer','سلمى','0933000111','${id(1)}'),
    ('${userId(CAP)}','${id(902)}','${userId(ADMIN)}','captain','كابتن','0955000333','${id(1)}');
   update auth.users set encrypted_password='bcrypt:old-secret' where id='${userId(M)}';`);
  const mUid=userId(M);
  const body=n=>({request:id(700+n),user_id:mUid,reason:'فقدت الهاتف وطلبت عبر المشرفة'});

  // Refusals: foreign or missing origin, limited administrator, the marketer herself, captain account, no reason.
  assert.equal((await call('admin',body(1),'https://evil.example')).status,403);
  assert.equal((await call('admin',body(1),null)).status,403,'no origin (not a console browser) is refused');
  assert.match((await call('limited',body(1))).body.error,/الإدارة الكامل/);
  assert.match((await call('marketer',body(1))).body.error,/الإدارة الكامل/);
  assert.match((await call('admin',{...body(1),user_id:userId(CAP)})).body.error,/فريق المبيعات/);
  assert.match((await call('admin',{...body(1),reason:'x'})).body.error,/سبب/);
  assert.equal(await one("select encrypted_password from auth.users where id=$1",[mUid]),'bcrypt:old-secret','nothing changed');

  // The happy path: a random temporary password, returned once and never cached; sessions revoked.
  const r=await call('admin',body(2));
  assert.equal(r.status,200);assert.equal(r.cache,'no-store');
  assert.match(r.body.password,/^[a-km-zA-HJ-NP-Z2-9]{4}-[a-km-zA-HJ-NP-Z2-9]{4}-[a-km-zA-HJ-NP-Z2-9]{4}$/);
  assert.equal(await one("select encrypted_password from auth.users where id=$1",[mUid]),hash(r.body.password));
  assert.equal(Number(await one('select count(*) from auth.sessions where user_id=$1',[mUid])),0,'every session of the account is signed out');
  const r2=await call('admin',body(3));assert.notEqual(r2.body.password,r.body.password,'no fixed or repeated password');
  // The same request id cannot issue a second password.
  assert.match((await call('admin',body(3))).body.error,/استُخدم/);

  // Nothing secret is stored: no password text anywhere in the recovery table or the audit log.
  const dump=JSON.stringify((await db.query("select * from naturecare_private.access_recoveries")).rows)+JSON.stringify((await db.query("select * from commerce_audit_log where entity_kind='access_recovery'")).rows);
  assert.ok(!dump.includes(r2.body.password)&&!dump.includes('old-secret'),'no password in the records');
  const events=(await db.query("select after_data->>'event' e from commerce_audit_log where entity_kind='access_recovery' order by id")).rows.map(x=>x.e);
  assert.deepEqual(events,['requested','issued','requested','issued']);

  // The old session is gone (checked above); she signs in again with the temporary password.
  await db.exec('reset role');await seedSession(db,mUid,id(801));sessions.set(mUid,id(801));
  // The marketer must pick her own password; saying "changed" without changing it does nothing.
  await as(M,mUid);
  assert.equal((await one('select staff_my_profile()')).must_change_password,true);
  assert.equal((await one('select staff_password_changed()')).must_change_password,true);
  await db.exec('reset role');
  await db.query("update auth.users set encrypted_password='bcrypt:her-own-choice' where id=$1",[mUid]);
  await as(M,mUid);
  assert.equal((await one('select staff_password_changed()')).must_change_password,false);
  assert.equal((await one('select staff_my_profile()')).must_change_password,false);
  await db.exec('reset role');

  // The administrator sees the history with reasons, outcomes and times.
  await as(ADMIN,userId(ADMIN));
  const history=await one('select staff_recovery_history($1)',[mUid]);
  assert.equal(history.length,2);assert.ok(history[0].changed_at,'the latest recovery is closed by her change');
  assert.equal(history[0].actor,ADMIN);
  await db.exec('reset role');

  // Auth failing to set the password is recorded as failed and does not ask for a change.
  failUpdate=true;
  const f=await call('admin',body(4));assert.equal(f.status,503);failUpdate=false;
  assert.equal(diagnostics.events.length,1,'the intentional server failure is automatically reported in memory');
  assert.equal(diagnostics.events[0].operation,'staff-recover-access');
  assert.equal(diagnostics.events[0].error_code,'HTTP_503');
  assert.ok(!JSON.stringify(diagnostics.events).includes(r2.body.password),'the report contains no generated password');
  assert.equal(await one("select outcome from naturecare_private.access_recoveries where id=$1",[id(704)]),'failed');
  await as(M,mUid);assert.equal((await one('select staff_my_profile()')).must_change_password,false);await db.exec('reset role');

  // The finish step is for the server only.
  await db.exec('set role authenticated');
  await assert.rejects(db.query('select staff_recovery_finish($1,true)',[id(705)]),/permission denied/);
  await db.exec('reset role');
 }finally{diagnostics.restore();await db.close();}
});
