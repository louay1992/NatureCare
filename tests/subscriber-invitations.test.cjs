const {test}=require('node:test'),assert=require('node:assert/strict');
const {bootstrap,id,claims,seedSession,seedAccount}=require('./database-fixture.cjs');
test('subscriber invitation roles require a recorded send, authoritative email confirmation, a password and active owner approval',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();
 const root=()=>db.exec('reset role');
 const as=async(uid,role='authenticated',method='password')=>{await root();await db.exec('set role '+role);await db.query("select set_config('request.jwt.claims',$1,false)",[claims('forged-claim@example.test',uid,{method,role})]);};
 const scalar=async(sql,args)=>Object.values((await db.query(sql,args)).rows[0])[0];
 const reserve=email=>scalar('select reserve_subscription_admin_invite($1,$2,$3)',[id(901),email,'Subscriber admin']);
 const finish=(r,success,uid=id(902))=>scalar('select finish_subscription_admin_invite($1,$2,$3,$4)',[r.email,r.send_token,success,uid]);
 try{
  await bootstrap(db);await db.query("insert into auth.users(id,email,email_confirmed_at,encrypted_password)values($1,'owner@example.test',now(),'fixture-hash'),($2,'company@example.test',now(),'fixture-hash'),($3,'new@example.test',null,null),($4,'other@example.test',now(),'fixture-hash')",[id(901),id(900),id(902),id(903)]);
  for(const n of [900,901,902,903])await seedSession(db,id(n));
  await db.query('insert into subscription_owners(user_id)values($1)',[id(901)]);await db.query("insert into admins(email,perms,auth_user_id)values('company@example.test',null,$1)",[id(900)]);
  await as(id(900));await assert.rejects(reserve('new@example.test'),/permission denied/);await assert.rejects(scalar('select owner_admin_invites()'),/غير مسموح/);await assert.rejects(db.query('select * from subscription_admin_invites'),/permission denied/);
  assert.equal((await scalar('select admin_setup_access()')).allowed,true,'existing company admins can reset their own passwords');
  await as(id(903));assert.equal((await scalar('select admin_setup_access()')).allowed,false);await assert.rejects(scalar('select complete_admin_setup()'),/الدعوة/);
  await as(id(901),'service_role');let r=await reserve(' NEW@example.test ');assert.equal(r.email,'new@example.test');assert.equal(r.existing_user,true);
  await assert.rejects(reserve('new@example.test'),/انتظر دقيقة/);await assert.rejects(reserve('owner@example.test'),/حساب المالك/);await assert.rejects(reserve('not-an-email'),/بريدًا/);
  assert.equal(await finish(r,false),true);await as(id(902));assert.equal((await scalar('select admin_setup_access()')).allowed,false);await assert.rejects(scalar('select complete_admin_setup()'),/تأكيد البريد/);
  await root();await db.query('update auth.users set email_confirmed_at=now(),encrypted_password=$1 where id=$2',['fixture-hash',id(902)]);await as(id(902));assert.equal((await scalar('select admin_setup_access()')).allowed,false);await assert.rejects(scalar('select complete_admin_setup()'),/الدعوة/,'a failed email cannot activate a new business role');
  await root();await db.exec("update subscription_admin_invites set send_requested_at=now()-interval '2 minutes'");await as(id(901),'service_role');const old=r;r=await reserve('new@example.test');assert.equal(await finish(old,true),false,'stale send completion is rejected');assert.equal(await finish(r,true),true);
  await as(id(902));assert.equal((await scalar('select admin_setup_access()')).allowed,false);await assert.rejects(scalar('select complete_admin_setup()'),/الدعوة/, 'an existing password session cannot activate the invite');
  await as(id(902),'authenticated','recovery');assert.equal((await scalar('select admin_setup_access()')).allowed,true);await assert.rejects(scalar('select complete_admin_setup()'),/الدعوة/, 'fresh mailbox proof still requires a newly set password');
  await root();await db.query('update auth.users set encrypted_password=null where id=$1',[id(902)]);await as(id(902),'authenticated','recovery');await assert.rejects(scalar('select complete_admin_setup()'),/كلمة المرور/);
  await root();await db.query('update auth.users set encrypted_password=$1 where id=$2',['rotated-fixture-hash',id(902)]);await as(id(902),'authenticated','recovery');assert.equal((await scalar('select complete_admin_setup()')).active,true);assert.equal((await scalar('select complete_admin_setup()')).active,true);
  await root();assert.equal(await scalar("select count(*)::int from admins where email='new@example.test' and perms is null"),1);await db.exec("update admins set perms=array['create_orders'] where email='new@example.test'");await as(id(902));await scalar('select complete_admin_setup()');await root();assert.deepEqual(await scalar("select perms from admins where email='new@example.test'"),['create_orders'],'password reset must not restore a demoted role');
  await db.exec("delete from admins where email='new@example.test'");await as(id(902));await assert.rejects(scalar('select complete_admin_setup()'),/الدعوة/,'old activated invitations cannot resurrect a removed account');
  await root();await seedSession(db,id(902));await db.exec("update subscription_admin_invites set send_requested_at=now()-interval '2 minutes'");await as(id(901),'service_role');r=await reserve('new@example.test');assert.equal(await finish(r,false),true);await as(id(902));assert.equal((await scalar('select admin_setup_access()')).allowed,false);await assert.rejects(scalar('select complete_admin_setup()'),/الدعوة/,'a failed re-invitation cannot reuse an old successful send');
  await as(id(901),'service_role');r=await reserve('other@example.test');assert.equal(await finish(r,true,id(903)),true);await root();await db.query('update subscription_owners set active=false where user_id=$1',[id(901)]);await as(id(903));assert.equal((await scalar('select admin_setup_access()')).allowed,false);await assert.rejects(scalar('select complete_admin_setup()'),/الدعوة/);
  await as(id(901));await assert.rejects(scalar('select owner_admin_invites()'),/غير مسموح/);assert.equal((await scalar('select admin_setup_access()')).allowed,false,'owners never enter the subscriber password flow');
  await as(id(902),'anon');await assert.rejects(scalar('select admin_setup_access()'),/permission denied/);
 }finally{await db.close();}
});

test('scoped console invitations keep the approved scope through recovery, resend and email replacement', async () => {
 const { PGlite } = await import('@electric-sql/pglite');
 const db = new PGlite();
 const owner = id(951);
 const operator = id(952);
 const replacement = id(953);
 const combinedUser = id(954);
 const operatorEmail = 'operator@example.test';
 const newEmail = 'operator-new@example.test';
 const combinedEmail = 'ads-combined@example.test';
 const scalar = async (sql, args) => Object.values((await db.query(sql, args)).rows[0])[0];
 const as = async (role, email, user, method = 'password') => {
  await db.exec('reset role');
  await db.query("select set_config('request.jwt.claims', $1, false)", [claims(email, user, { method, role })]);
  await db.exec('set role ' + role);
 };
 const reserve = (email, permissions) => scalar(
  'select reserve_scoped_subscription_admin_invite($1,$2,$3,$4)',
  [owner, email, 'Ads operator', permissions]
 );
 const finish = (invitation, user) => scalar('select finish_subscription_admin_invite($1,$2,true,$3)', [
  invitation.email, invitation.send_token, user
 ]);
 const activeInvitation = async email => (await scalar('select owner_admin_invites()')).find(item => item.email === email);
 try {
  await bootstrap(db);
  await seedAccount(db, 'owner@example.test', owner);
  await seedAccount(db, operatorEmail, operator);
  await seedAccount(db, newEmail, replacement);
  await seedAccount(db, combinedEmail, combinedUser);
  await db.query('insert into subscription_owners(user_id) values($1)', [owner]);

  await as('authenticated', 'owner@example.test', owner);
  await assert.rejects(reserve(operatorEmail, ['ads_operations']), /permission denied/);
  await as('service_role', 'owner@example.test', owner);
  for (const invalid of [null, [], [null], ['view_orders'], ['ads_operations', 'ads_operations']]) {
   await assert.rejects(reserve(operatorEmail, invalid), error => error.code === 'PT400');
  }
  const firstInvite = await reserve(operatorEmail, ['ads_operations']);
  assert.deepEqual(firstInvite.permissions, ['ads_operations']);
  await assert.rejects(reserve(operatorEmail, ['ads_finance']), error => error.code === 'PT409');
  await assert.rejects(reserve(operatorEmail, ['ads_operations']), /انتظر دقيقة/);
  await as('authenticated', 'owner@example.test', owner);
  assert.deepEqual((await activeInvitation(operatorEmail)).permissions, ['ads_operations']);

  await db.exec("reset role; update subscription_admin_invites set send_requested_at=now()-interval '2 minutes'");
  await as('service_role', 'owner@example.test', owner);
  const resent = await scalar('select reserve_subscription_admin_invite($1,$2,$3)', [owner, operatorEmail, null]);
  assert.equal(await finish(firstInvite, operator), false);
  assert.equal(await finish(resent, operator), true);
  await as('authenticated', operatorEmail, operator, 'recovery');
  assert.equal((await scalar('select admin_setup_access()')).allowed, true);
  await assert.rejects(scalar('select complete_admin_setup()'), /الدعوة/);
  await db.exec('reset role');
  await db.query("update auth.users set encrypted_password='scoped-fixture-password' where id=$1", [operator]);
  await as('authenticated', operatorEmail, operator, 'recovery');
  assert.equal((await scalar('select complete_admin_setup()')).active, true);
  assert.deepEqual(await scalar('select my_access()'), { role: 'staff', perms: ['ads_operations'] });
  assert.equal(await scalar('select is_admin()'), false);
  const workspace = await scalar('select ads_admin_workspace()');
  assert.equal(workspace.can_operate, true);
  assert.equal(workspace.can_finance, false);
  assert.equal(workspace.can_settings, false);
  await assert.rejects(scalar('select owner_admin_invites()'), /غير مسموح/);
  await as('service_role', 'owner@example.test', owner);
  await assert.rejects(reserve(operatorEmail, ['ads_finance']), error => error.code === 'PT409');

  await as('authenticated', 'owner@example.test', owner);
  await db.query("select owner_begin_admin_email_change($1,$2,'Ads operator')", [operatorEmail, newEmail]);
  assert.deepEqual((await activeInvitation(newEmail)).permissions, ['ads_operations']);
  await as('service_role', 'owner@example.test', owner);
  await assert.rejects(reserve(newEmail, ['ads_finance']), error => error.code === 'PT409');
  const transferred = await scalar('select reserve_subscription_admin_invite($1,$2,$3)', [owner, newEmail, null]);
  assert.equal(await finish(transferred, replacement), true);
  await as('authenticated', newEmail, replacement, 'recovery');
  assert.equal((await scalar('select admin_setup_access()')).allowed, true);
  await db.exec('reset role');
  await db.query("update auth.users set encrypted_password='replacement-scoped-fixture-password' where id=$1", [replacement]);
  await as('authenticated', newEmail, replacement, 'recovery');
  assert.equal((await scalar('select complete_admin_setup()')).active, true);
  assert.deepEqual(await scalar('select my_access()'), { role: 'staff', perms: ['ads_operations'] });
  await as('authenticated', operatorEmail, operator);
  assert.deepEqual(await scalar('select my_access()'), { role: 'none', perms: [] });

  await as('service_role', 'owner@example.test', owner);
  const combined = await reserve(combinedEmail, ['ads_finance', 'ads_operations']);
  assert.deepEqual(combined.permissions, ['ads_operations', 'ads_finance']);
  assert.equal(await finish(combined, combinedUser), true);
  await as('authenticated', combinedEmail, combinedUser, 'recovery');
  assert.equal((await scalar('select admin_setup_access()')).allowed, true);
  await db.exec("reset role; insert into project_subscription(starts_on,valid_until,renewal_amount,currency) values (current_date-2,current_date-1,0,'SYP')");
  await db.query("update auth.users set encrypted_password='combined-scoped-fixture-password' where id=$1", [combinedUser]);
  await as('authenticated', combinedEmail, combinedUser, 'recovery');
  await assert.rejects(scalar('select complete_admin_setup()'), /الاشتراك غير متاح/);
  await as('service_role', 'owner@example.test', owner);
  await assert.rejects(reserve('expired@example.test', ['ads_finance']), error => error.code === 'PT403');
  await db.exec("reset role; update project_subscription set valid_until=current_date+7");
  await as('authenticated', combinedEmail, combinedUser, 'recovery');
  assert.equal((await scalar('select complete_admin_setup()')).active, true);
  assert.deepEqual(await scalar('select my_access()'), { role: 'staff', perms: ['ads_operations', 'ads_finance'] });
 } finally {
  await db.close();
 }
});

test('owner invitation endpoint validates identity and owner role, pins redirect, and records email failures without granting a role',async()=>{
 const {createOwnerInviteHandler}=await import('../supabase/functions/_shared/owner-invite-admin.ts');
 async function run(options={}){
  const calls=[];const q={select:()=>q,eq:()=>q,maybeSingle:async()=>({data:options.denied?null:{active:true},error:options.ownerError?{}:null})};
  const service={from:()=>q,auth:{getUser:async()=>({data:{user:{id:'owner-fixture'}},error:options.badToken?{}:null}),admin:{inviteUserByEmail:async(email,opt)=>{calls.push({method:'invite',email,opt});return {data:{user:{id:'new-user'}},error:options.sendError?{code:'smtp_failed'}:null}}}},rpc:async(name,args)=>{
   calls.push({method:name,args});
   if(name==='finish_subscription_admin_invite')return {data:!options.recordError,error:options.recordError?{}:null};
   return {data:{email:args.p_email,send_token:'reservation',existing_user:options.existing,auth_user_id:options.existing?'existing-user':null,permissions:options.withoutScopeAck?undefined:args.p_permissions},error:options.limited?{message:'انتظر دقيقة'}:null};
  }};
  const publicAuth={resetPasswordForEmail:async(email,opt)=>{calls.push({method:'recovery',email,opt});return {error:options.sendError?{}:null}}};
  const userClient=()=>({rpc:async name=>({data:name==='owner_has_strong_session'&&!options.weakSession,error:null})});
  const handler=createOwnerInviteHandler({allowedOrigin:options.allowedOrigin||'https://app.example.test',service,publicAuth,userClient});
  const response=await handler(new Request('https://function.example.test',{method:'POST',headers:{authorization:'Bearer fixture-session',origin:options.origin||(options.foreign?'https://foreign.example.test':'https://app.example.test')},body:JSON.stringify(options.payload||{email:options.invalid?'bad':' NEW@example.test ',name:'Name'})}));
  return {calls,status:response.status,body:await response.json(),allowOrigin:response.headers.get('access-control-allow-origin')};
 }
 for(const options of [{denied:true},{badToken:true},{ownerError:true},{foreign:true},{invalid:true}]){const r=await run(options);assert.ok(r.status>=400);assert.equal(r.calls.some(c=>c.method==='invite'||c.method==='recovery'),false);}
 const weak=await run({weakSession:true});assert.equal(weak.status,403);assert.equal(weak.body.code,'OWNER_MFA_REQUIRED');assert.equal(weak.calls.length,0);
 let r=await run();assert.equal(r.status,200);assert.equal(r.calls.find(c=>c.method==='invite').opt.redirectTo,'https://app.example.test/account-setup.html');assert.equal(r.calls.find(c=>c.method==='finish_subscription_admin_invite').args.p_success,true);assert.deepEqual(r.body,{ok:true,email:'new@example.test'});assert.doesNotMatch(JSON.stringify(r.body),/token|reservation|new-user/);
 r=await run({existing:true});assert.equal(r.status,200);assert.ok(r.calls.some(c=>c.method==='recovery'));assert.equal(r.calls.some(c=>c.method==='invite'),false);
 r=await run({sendError:true});assert.equal(r.status,502);assert.equal(r.calls.find(c=>c.method==='finish_subscription_admin_invite').args.p_success,false);
 r=await run({recordError:true});assert.equal(r.status,503);assert.doesNotMatch(JSON.stringify(r.body),/fixture-session/);
 r=await run({limited:true});assert.equal(r.status,429);assert.equal(r.calls.some(c=>c.method==='invite'),false);
 const scopedPayload={scoped_email:' NEW@example.test ',name:'Name',permissions:['ads_finance']};
 r=await run({payload:scopedPayload});assert.equal(r.status,200);assert.deepEqual(r.body,{ok:true,email:'new@example.test',permissions:['ads_finance']});assert.equal(r.calls[0].method,'reserve_scoped_subscription_admin_invite');assert.deepEqual(r.calls[0].args.p_permissions,['ads_finance']);
 r=await run({payload:scopedPayload,weakSession:true});assert.equal(r.status,403);assert.equal(r.body.code,'OWNER_MFA_REQUIRED');assert.equal(r.calls.length,0);
 r=await run({payload:scopedPayload,withoutScopeAck:true});assert.equal(r.status,503);assert.equal(r.calls.some(c=>c.method==='invite'||c.method==='recovery'),false);
 for(const payload of [{...scopedPayload,permissions:null},{...scopedPayload,permissions:[]},{...scopedPayload,permissions:['full']},{email:'new@example.test',permissions:['ads_finance']},{...scopedPayload,email:'new@example.test'}]){
  r=await run({payload});assert.equal(r.status,400);assert.equal(r.calls.length,0);
 }
 for(const origin of ['https://naturecare-operations.netlify.app','https://control.nature-care.net']){
  r=await run({allowedOrigin:'https://naturecare-operations.netlify.app',origin});assert.equal(r.status,200);assert.equal(r.allowOrigin,origin);assert.equal(r.calls.find(c=>c.method==='invite').opt.redirectTo,'https://dashboard.nature-care.net/account-setup.html','email callback remains pinned to the administrative domain');
 }
 r=await run({allowedOrigin:'https://naturecare-operations.netlify.app',origin:'https://naturecare-operations.netlify.app.attacker.test'});assert.equal(r.status,403);assert.equal(r.calls.length,0);
 r=await run({origin:'https://naturecare-operations.netlify.app'});assert.equal(r.status,403,'other environments do not inherit production origins');
});
