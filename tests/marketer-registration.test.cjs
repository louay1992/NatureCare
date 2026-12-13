// Self-registration end to end, isolated: the real marketer-register Edge Function code runs in Node against a
// real PostgreSQL (PGlite) carrying the full migration chain. Only Supabase Auth (createUser/deleteUser) and the
// PostgREST rpc transport are simulated, with Auth writing app_metadata in a later UPDATE as it really does.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const path=require('node:path');
const {pathToFileURL}=require('node:url'),{register}=require('node:module');
const {bootstrap,id,claims,userId,seedAccount,seedSession}=require('./database-fixture.cjs');
const {mockEdgeDiagnostics}=require('./edge-diagnostics-fixture.cjs');

let db,queue=Promise.resolve();
const exclusive=fn=>{const run=queue.then(fn,fn);queue=run.catch(()=>{});return run;};
const one=async(q,a)=>{const r=(await db.query(q,a)).rows[0];return r?Object.values(r)[0]:undefined;};
const as=async(email,uid)=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email,uid)]);};
const rpc=(name,args)=>exclusive(async()=>{
 try{await db.exec('reset role');const k=Object.keys(args);
  const r=await db.query('select public.'+name+'('+k.map((x,i)=>x+' => $'+(i+1)).join(',')+') v',k.map(x=>args[x]));
  return {data:r.rows[0].v,error:null};}catch(e){return {data:null,error:{message:e.message}};}
});
let authMode='update',failAuth=false;
globalThis.__fakeCreateClient=(url,key)=>{
 assert.match(key,/^service-role-key/,'the function only uses the service key on the server');
 return {rpc,auth:{admin:{
  createUser:async u=>exclusive(async()=>{
   await db.exec('reset role');
   if(failAuth)return {data:null,error:{message:'boom'}};
   if((await db.query('select 1 from auth.users where email=$1',[u.email])).rows.length)return {data:null,error:{message:'User already registered'}};
   const uid=crypto.randomUUID();
   try{await db.transaction(async tx=>{
    const first=authMode==='insert'?{provider:'email',...u.app_metadata}:{provider:'email'};
    await tx.query('insert into auth.users(id,email,email_confirmed_at,encrypted_password,raw_app_meta_data) values($1,$2,now(),$3,$4)',[uid,u.email,'hash:'+u.password,first]);
    if(authMode==='update')await tx.query('update auth.users set raw_app_meta_data=raw_app_meta_data||$2::jsonb where id=$1',[uid,JSON.stringify(u.app_metadata)]);
   });}catch{return {data:null,error:{message:'Database error creating new user'}};}
   await seedSession(db,uid);
   return {data:{user:{id:uid,email:u.email}},error:null};
  }),
  deleteUser:async uid=>exclusive(async()=>{await db.exec('reset role');await db.query('delete from auth.users where id=$1',[uid]);return {data:{},error:null};})
 }}};
};
let handler;
async function load(){
 register('data:text/javascript,'+encodeURIComponent(`export async function resolve(s,c,n){
  if(s.startsWith('npm:@supabase/supabase-js'))return {url:'data:text/javascript,'+encodeURIComponent('export const createClient=(...a)=>globalThis.__fakeCreateClient(...a);'),shortCircuit:true};
  return n(s,c);}`),pathToFileURL(__filename));
 const env={SUPABASE_URL:'https://example.supabase.co',SUPABASE_SERVICE_ROLE_KEY:'service-role-key-0123456789abcdef',APP_ORIGIN:'https://dashboard.nature-care.net'};
 globalThis.Deno={env:{get:k=>k==='SUPABASE_SERVICE_ROLE_KEY'?'service-role-key-0123456789abcdef':env[k]},serve:h=>{handler=h;}};
 await import(pathToFileURL(path.resolve('supabase/functions/marketer-register/index.ts')).href);
}
// The phone is verified first (marketer-otp, fixed provider): one register ticket per phone, spent on success.
const tickets={};let otpClients=0;
const otpStart=phone=>exclusive(async()=>{await db.exec('reset role');
 return (await db.query("select marketer_otp_start('register',$1,null,null,$2) v",[phone,'registration-test-'+String(++otpClients).padStart(6,'0')])).rows[0].v;});
const ticketFor=async phone=>tickets[phone]??=await (async()=>{const s=await otpStart(phone);assert.equal(s.ok,true,phone+' '+s.code);
 return exclusive(async()=>(await db.query('select marketer_otp_verify($1,$2,null,null) v',[s.challenge,s.code])).rows[0].v.ticket);})();
const call=async(body,{ip='10.0.0.1',origin}={})=>{
 if(body.otp_ticket===undefined&&/^09[0-9]{8}$/.test(body.phone))body={...body,otp_ticket:await ticketFor(body.phone)};
 const headers={'content-type':'application/json','x-forwarded-for':ip};if(origin)headers.origin=origin;
 const r=await handler(new Request('https://example.supabase.co/functions/v1/marketer-register',{method:'POST',headers,body:JSON.stringify(body)}));
 return {status:r.status,body:await r.json()};
};

test('a marketer registers herself with the team code and waits for her supervisor',async()=>{
 const diagnostics=mockEdgeDiagnostics();
 const {PGlite}=await import('@electric-sql/pglite');db=new PGlite();
 const ADMIN='reg-admin@test',SUP='0911999001@sales.naturecare.local',SUP2='0911999002@sales.naturecare.local';
 try{
  await bootstrap(db);await load();
  await seedAccount(db,ADMIN);await seedAccount(db,SUP);await seedAccount(db,SUP2);
  const sup=userId(SUP);
  await db.exec(`insert into admins(email,auth_user_id) values('${ADMIN}','${userId(ADMIN)}');
   insert into delivery_provinces(id,name) values('${id(1)}','دمشق');
   insert into delivery_provinces(id,name,active) values('${id(2)}','مغلقة',false);
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id) values
    ('${sup}','${id(901)}','${userId(ADMIN)}','supervisor','مشرفة','0911999001','${id(1)}'),
    ('${userId(SUP2)}','${id(902)}','${userId(ADMIN)}','supervisor','مشرفة ٢','0911999002','${id(1)}');
   insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin) values
    ('${id(10)}','فريق دمشق','DAM2026','${sup}',10),
    ('${id(11)}','فريق موقوف','STOP2026','${userId(SUP2)}',10),
    ('${id(12)}','فريق بلا مشرفة','NOSUP2026',null,10);
   update sales_teams set active=false where id='${id(11)}';`);
  const req=n=>({request:id(500+n),code:'dam2026',name:'  سلمى   محمد ',phone:'0933000111',province_id:id(1),password:'Secret-pass1'});

  // Wrong inputs are refused with a clear message and nothing is created.
  let r=await call({...req(1),phone:'0933000901',code:'NOPE99'});assert.equal(r.status,400);assert.match(r.body.error,/كود الفريق غير صحيح/);
  r=await call({...req(2),phone:'0933000902',code:'STOP2026'},{ip:'10.0.0.2'});assert.match(r.body.error,/لا يستقبل/);
  r=await call({...req(3),phone:'0933000903',code:'NOSUP2026'},{ip:'10.0.0.2'});assert.match(r.body.error,/لا يستقبل/);
  r=await call({...req(4),phone:'12345'},{ip:'10.0.0.2'});assert.match(r.body.error,/09/);
  r=await call({...req(5),phone:'0933000905',province_id:id(2)},{ip:'10.0.0.3'});assert.match(r.body.error,/محافظة/);
  r=await call({...req(6),phone:'0933000906',password:'short'},{ip:'10.0.0.3'});assert.equal(r.status,400);assert.match(r.body.error,/8/);
  r=await call({...req(6),phone:'0933000906',request:'not-a-uuid'},{ip:'10.0.0.3'});assert.equal(r.status,400);
  r=await call({...req(6),phone:'0933000907'},{ip:'10.0.0.3',origin:'https://evil.example'});assert.equal(r.status,403,'a foreign browser origin is refused');
  assert.equal(Number(await one('select count(*) from auth.users where email like $1',['0933000111%'])),0);

  // The happy path: one Auth identity (same scheme as console accounts), a marketer profile, a PENDING membership.
  const samePhoneTicket=await ticketFor('0933000111');
  for(const phone of ['+٩٦٣ ٩٣٣-٠٠٠-١١١','٠٩٣٣٠٠٠١١١','0933000111','+963 933-000-111']){
   r=await call({...req(7),phone,otp_ticket:samePhoneTicket},{ip:'10.0.0.4'});
   assert.deepEqual([r.status,r.body],[200,{created:true}],phone);
  }
  const uid=await one("select id from auth.users where email='0933000111@sales.naturecare.local'");
  assert.ok(uid);
  assert.deepEqual((await db.query('select role,name,phone,created_by from naturecare_private.staff_accounts where user_id=$1',[uid])).rows[0],
   {role:'marketer',name:'سلمى محمد',phone:'0933000111',created_by:uid});
  const m=(await db.query('select status,team_id,marketer_id from marketer_memberships where auth_user_id=$1',[uid])).rows[0];
  assert.deepEqual(m,{status:'pending',team_id:id(10),marketer_id:null});
  // A correct code is not permission to sell: no catalogue, no orders until approval.
  await as('0933000111@sales.naturecare.local',uid);
  assert.equal((await one('select staff_my_profile()')).membership,'pending');
  await assert.rejects(db.query('select commerce_catalog()'),/عضوية/);
  await db.exec('reset role');

  // The same request again (lost reply) answers created without a second account.
  r=await call(req(7),{ip:'10.0.0.4'});assert.deepEqual(r.body,{created:true});
  // The ticket was spent with the account: a new request for the same phone is refused, and no new code is sent to it.
  r=await call(req(8),{ip:'10.0.0.5'});assert.deepEqual([r.status,r.body.code],[400,'otp']);
  assert.equal((await otpStart('0933000111')).code,'registered');
  assert.equal(Number(await one("select count(*) from auth.users where email like '0933000111%'")),1);

  // A console-created marketer's phone and a captain's phone cannot be self-registered.
  const CONSOLE='0944000222@sales.naturecare.local';await seedAccount(db,CONSOLE);
  await db.exec(`insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id)
   values('${userId(CONSOLE)}','${id(903)}','${userId(ADMIN)}','marketer','لوحة','0944000222','${id(1)}')`);
  assert.equal((await otpStart('0944000222')).code,'registered');
  await db.exec(`insert into captains(name,phone) values('كابتن','0955000333')`);
  assert.equal((await otpStart('0955000333')).code,'registered');

  // The supervisor sees the request in her team and approves it; only then can the marketer sell.
  await as(SUP,sup);
  const team=await one('select commerce_team_console($1)',[id(10)]);
  const member=team.members.find(x=>x.phone==='0933000111');
  assert.equal(member.status,'pending','the supervisor sees the pending request');
  await db.query('select commerce_decide_member($1,true)',[member.id]);
  await as('0933000111@sales.naturecare.local',uid);
  assert.equal((await one('select staff_my_profile()')).membership,'approved');
  await db.query('select commerce_catalog()');
  await db.exec('reset role');

  // The app cannot call the database steps itself: they are for the service role only.
  for(const role of ['anon','authenticated']){
   await db.exec('reset role;set role '+role);
   await assert.rejects(db.query("select marketer_register_prepare($1,'DAM2026','x','0933999999',$2,'0123456789abcdef0')",[id(600),id(1)]),/permission denied/);
   await assert.rejects(db.query('select marketer_register_status($1)',[id(600)]),/permission denied/);
  }
  await db.exec('reset role;set role anon');
  assert.equal((await one('select marketer_register_provinces()')).length,1,'the provinces list is public and shows active ones only');
  await db.exec('reset role');

  // Auth variant that writes app_metadata in the insert itself also activates exactly once.
  authMode='insert';
  r=await call({...req(10),phone:'0933000444'},{ip:'10.0.0.7'});assert.deepEqual(r.body,{created:true});
  assert.equal(await one("select m.status from marketer_memberships m join auth.users u on u.id=m.auth_user_id where u.email='0933000444@sales.naturecare.local'"),'pending');
  authMode='update';

  // Auth failing leaves nothing behind and is reported.
  failAuth=true;
  r=await call({...req(11),phone:'0933000555'},{ip:'10.0.0.8'});assert.equal(r.status,409);
  failAuth=false;
  assert.equal(Number(await one("select count(*) from naturecare_private.staff_accounts where phone='0933000555'")),0);
  // ...and the ticket blocks a parallel attempt for that phone only until it expires.
  r=await call({...req(12),phone:'0933000555'},{ip:'10.0.0.8'});assert.match(r.body.error,/قيد الإنشاء/);
  await db.query("update naturecare_private.self_registrations set expires_at=now()-interval '1 second'");
  r=await call({...req(13),phone:'0933000555'},{ip:'10.0.0.9'});assert.deepEqual(r.body,{created:true});

  // Rate limits: 20 attempts per address per 10 minutes (a shared office or carrier address still lets a team
  // onboard), 5 per phone per day.
  for(let i=0;i<20;i++){r=await call({...req(100+i),code:'WRONG'+i+'X',phone:'0933100'+String(i).padStart(3,'0')},{ip:'10.9.9.9'});assert.equal(r.status,400);}
  r=await call({...req(30),phone:'0933200000'},{ip:'10.9.9.9'});assert.equal(r.status,429,'the 21st attempt from the same address waits');
  for(let i=0;i<5;i++)await call({...req(40+i),code:'BAD'+i+'XYZ',phone:'0933300000'},{ip:'10.8.0.'+i});
  r=await call({...req(50),phone:'0933300000'},{ip:'10.7.0.1'});assert.equal(r.status,429,'a phone tried five times today waits');
  // Addresses are stored hashed, never in clear.
  assert.equal(Number(await one("select count(*) from naturecare_private.registration_attempts where client_key like '10.%'")),0);

  // The Google option uses the same phone/password account and a single pending request.
  const googleRequest={...req(71),phone:'0933000666',with_google:true};
  r=await call({...googleRequest,password:''},{ip:'10.0.0.11'});
  assert.equal(r.status,400,'Google cannot bypass password validation');
  r=await call(googleRequest,{ip:'10.0.0.12'});
  assert.deepEqual(r.body,{created:true});
  const email=googleRequest.phone+'@sales.naturecare.local';
  const account=(await db.query('select id,encrypted_password from auth.users where email=$1',[email])).rows[0];
  assert.equal(account.encrypted_password,'hash:'+googleRequest.password);
  const pending=await one('select id from marketer_memberships where auth_user_id=$1',[account.id]);
  await as(email,account.id);
  assert.deepEqual(await one('select marketer_google_signup_status()'),{available:true,eligible:true});
  await assert.rejects(db.query("select admin_user_details('marketer',$1)",[pending]),/يلزم حساب الإدارة الكامل/);
  await assert.rejects(db.query('select commerce_catalog()'),/عضوية/);
  await db.exec('reset role');
  await db.query("insert into auth.identities(provider_id,user_id,identity_data,provider,created_at,updated_at) values($1,$2,$3,'google',now(),now())",
    ['google-enrollment-1',account.id,{email:'signup@example.test',email_verified:true}]);
  r=await call(googleRequest,{ip:'10.0.0.12'});
  assert.deepEqual(r.body,{created:true});
  assert.equal(Number(await one('select count(*) from marketer_memberships where auth_user_id=$1',[account.id])),1);

  // The PostgREST staff route grants the ordinary directory details, not the Google identity.
  const READER='reg-staff-reader@test';
  await seedAccount(db,READER);
  await db.query('insert into admins(email,auth_user_id,perms) values($1,$2,$3)',[READER,userId(READER),['console:staff:read']]);
  await as(READER,userId(READER));
  await db.exec("select set_config('request.path','/rpc/admin_user_details',false), set_config('request.method','POST',false)");
  const delegated=await one("select admin_user_details('marketer',$1)",[pending]);
  assert.equal(delegated.user_id,account.id);
  for(const field of ['google_signup','google_linked','google_email']) assert.equal(Object.hasOwn(delegated,field),false,field);
  await db.exec("select set_config('request.path','',false), set_config('request.method','',false)");

  await as(ADMIN,userId(ADMIN));
  const details=await one("select admin_user_details('marketer',$1)",[pending]);
  assert.equal(details.user_id,account.id);
  assert.equal(details.google_signup,true);
  assert.equal(details.google_linked,true);
  assert.equal(details.google_email,'signup@example.test');
  assert.equal(details.status,'pending');
  await db.exec('reset role');
  await db.query("delete from auth.identities where user_id=$1 and provider='google'",[account.id]);
  await as(ADMIN,userId(ADMIN));
  const afterUnlink=await one("select admin_user_details('marketer',$1)",[pending]);
  assert.equal(afterUnlink.google_signup,true);
  assert.equal(afterUnlink.google_linked,false);
  assert.equal(afterUnlink.google_email,null);

  // Console and self-registered accounts use one identity scheme and appear together in the staff list.
  const staff=(await db.query('select role,phone from staff_directory()')).rows.filter(x=>x.role==='marketer').map(x=>x.phone).sort();
  assert.deepEqual(staff,['0933000111','0933000444','0933000555','0933000666','0944000222']);
 }finally{diagnostics.restore();await db.close();}
});

test('a supervisor registers with the assignment code and her first team, and waits for the administration',async()=>{
 const diagnostics=mockEdgeDiagnostics();
 const {PGlite}=await import('@electric-sql/pglite');db=new PGlite();
 const MGR='0911999003@sales.naturecare.local';
 try{
  await bootstrap(db);await load();await seedAccount(db,MGR);
  await db.exec(`insert into delivery_provinces(id,name) values('${id(1)}','دمشق');
   insert into naturecare_private.leader_assignments(code,manager_auth_id,holder) values('NCMGR001','${userId(MGR)}','manager');`);
  const r=await call({kind:'supervisor',request:id(700),code:'ncmgr001',name:'هديل',phone:'0933000700',province_id:id(1),
   password:'Secret-pass1',team_name:'فريق النخبة',team_code:'482913'});
  assert.deepEqual([r.status,r.body],[200,{created:true}]);
  assert.equal(await one('select status from naturecare_private.supervisor_applications where id=$1',[id(700)]),'pending');
 }finally{diagnostics.restore();await db.close();}
});

test('before she registers, the assignment code shows its holder, her role and her line',async()=>{
 const diagnostics=mockEdgeDiagnostics();
 const {PGlite}=await import('@electric-sql/pglite');db=new PGlite();
 const MGR='0911999004@sales.naturecare.local';
 try{
  await bootstrap(db);await load();await seedAccount(db,MGR);
  await db.exec(`insert into naturecare_private.leader_assignments(code,manager_auth_id,holder) values('NCMGR002','${userId(MGR)}','manager');`);
  const r=await call({kind:'supervisor',check:'code',code:'ncmgr002'});
  assert.deepEqual([r.status,r.body.ok,r.body.holder_label],[200,true,'مديرة المبيعات']);
 }finally{diagnostics.restore();await db.close();}
});
