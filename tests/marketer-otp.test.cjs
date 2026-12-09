// Marketer OTP (register, two-factor sign-in, password reset) against the real migration chain (PGlite).
// The database judges every step: codes, attempts, expiry, resend wait, rate limits, one-time tickets and the
// verified-session mark that current_business_auth_id() requires for sales-app accounts.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,claims,id,seedAccount,userId}=require('./database-fixture.cjs');

test('marketer OTP: fixed code, attempts, expiry, resend, limits, tickets, claim and session enforcement',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 const ADMIN='otp-admin@example.test',CAPTAIN='0955000777@captain.local',M='0933000111@sales.naturecare.local',SUP='0911000555@sales.naturecare.local';
 const m=userId(M),sup=userId(SUP),cap=userId(CAPTAIN),admin=userId(ADMIN);
 const one=async(q,a)=>{const r=(await db.query(q,a)).rows[0];return r?Object.values(r)[0]:undefined;};
 const as=async(email,session,uid=userId(email))=>{
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email,uid,session?{session}:{})]);
 };
 const service=async()=>db.exec('reset role;set role service_role');
 const call=async(fn,args)=>{await service();const k=Object.keys(args);
  return one('select public.'+fn+'('+k.map((x,i)=>x+' => $'+(i+1)).join(',')+')',k.map(x=>args[x]));};
 const start=(purpose,phone,{user=null,session=null,client='client-key-0123456789'}={})=>
  call('marketer_otp_start',{p_purpose:purpose,p_phone:phone,p_user:user,p_session:session,p_client:client});
 const verify=(challenge,code,{user=null,session=null}={})=>call('marketer_otp_verify',{p_challenge:challenge,p_code:code,p_user:user,p_session:session});
 const resend=(challenge,{user=null,session=null}={})=>call('marketer_otp_resend',{p_challenge:challenge,p_user:user,p_session:session});
 const rawSession=async(uid,session)=>{await db.exec('reset role');await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[session,uid]);};
 try{
  await bootstrap(db);
  for(const email of [ADMIN,CAPTAIN,M,SUP])await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id) values('${ADMIN}','${admin}');
   insert into delivery_provinces(id,name) values('${id(1)}','دمشق');
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id) values
    ('${m}','${id(901)}','${admin}','marketer','سلمى','0933000111','${id(1)}'),
    ('${sup}','${id(902)}','${admin}','supervisor','مشرفة','0911000555','${id(1)}'),
    ('${cap}','${id(903)}','${admin}','captain','كابتن','0955000777','${id(1)}');
   insert into captains(name,phone,email,auth_user_id) values('كابتن','0955000777','${CAPTAIN}','${cap}');`);

  // Sessions the fixture seeds are already verified; a fresh session of a sales account is not.
  await as(M);
  assert.equal(await one('select current_business_auth_id()'),m);
  assert.deepEqual(await one('select marketer_session_check()'),{otp_required:false,phone:'09•• ••• 111'});
  const S2=id(2001);await rawSession(m,S2);
  await as(M,S2);
  assert.equal(await one('select current_business_auth_id()'),null,'an unverified sales session has no business identity');
  assert.equal(await one('select staff_my_profile()'),null,'and gets no profile');
  assert.deepEqual(await one('select marketer_session_check()'),{otp_required:true,phone:'09•• ••• 111'});
  const SUP2=id(2002);await rawSession(sup,SUP2);
  await as(SUP,SUP2);
  assert.equal(await one('select current_business_auth_id()'),null,'supervisors sign in through the sales app too');
  // Captains and console administrators are unaffected.
  const C2=id(2003);await rawSession(cap,C2);
  await as(CAPTAIN,C2);
  assert.equal(await one('select current_business_auth_id()'),cap);
  assert.deepEqual(await one('select marketer_session_check()'),{otp_required:false,phone:null});
  const A2=id(2004);await rawSession(admin,A2);
  await as(ADMIN,A2);
  assert.equal(await one('select is_admin()'),true);
  assert.deepEqual(await one('select marketer_session_check()'),{otp_required:false,phone:null});

  // Only the service role runs the OTP steps (start returns the plain code so the server can send it).
  for(const role of ['anon','authenticated']){
   await db.exec('reset role;set role '+role);
   await assert.rejects(db.query("select marketer_otp_start('register','0933000999',null,null,'client-key-0123456789')"),/permission denied/);
   await assert.rejects(db.query("select marketer_otp_verify($1,'123456',null,null)",[id(1)]),/permission denied/);
   await assert.rejects(db.query("select marketer_otp_ticket_check('x','register',null)"),/permission denied/);
   await assert.rejects(db.query('select count(*) from naturecare_private.otp_challenges'),/permission denied/);
  }
  await db.exec('reset role;set role anon');
  await assert.rejects(db.query('select marketer_session_check()'),/permission denied/);

  // Two-factor sign-in: the challenge is bound to the user and this very session.
  let r=await start('login',null,{user:m,session:S2});
  assert.equal(r.ok,true);
  assert.deepEqual([r.code,r.phone,r.channel,r.provider,r.expires_in,r.resend_in],['123456','09•• ••• 111','sms','fixed',300,30]);
  assert.match(r.challenge,/^[0-9a-f-]{36}$/);
  await db.exec('reset role');
  assert.equal(await one('select code_hash from naturecare_private.otp_challenges where id=$1',[r.challenge]),
   await one("select encode(sha256(convert_to($1||'123456','UTF8')),'hex')",[r.challenge]),'only a salted hash of the code is kept');
  assert.equal((await start('login',null,{user:m,session:id(2999)})).code,'auth','a session that is not hers is refused');
  // Wrong codes count down, then the challenge locks even for the right code.
  let c=r.challenge;
  for(let left=4;left>=1;left--)assert.deepEqual(await verify(c,'000000',{user:m,session:S2}),{ok:false,code:'mismatch',left});
  assert.deepEqual(await verify(c,'000000',{user:m,session:S2}),{ok:false,code:'locked'});
  assert.deepEqual(await verify(c,'123456',{user:m,session:S2}),{ok:false,code:'locked'});
  // A new challenge closes the earlier one; another session cannot use it.
  r=await start('login',null,{user:m,session:S2});c=r.challenge;
  assert.deepEqual(await verify(c,'123456',{user:m,session:id(2998)}),{ok:false,code:'auth'});
  assert.deepEqual(await verify(c,'123456'),{ok:false,code:'auth'});
  assert.deepEqual(await verify(c,'123456',{user:m,session:S2}),{ok:true});
  await db.exec('reset role');
  assert.equal(Number(await one('select count(*) from naturecare_private.otp_verified_sessions where session_id=$1',[S2])),1);
  await as(M,S2);
  assert.equal(await one('select current_business_auth_id()'),m);
  assert.equal((await one('select staff_my_profile()')).role,'marketer');
  assert.deepEqual(await one('select marketer_session_check()'),{otp_required:false,phone:'09•• ••• 111'});
  assert.deepEqual(await verify(c,'123456',{user:m,session:S2}),{ok:false,code:'invalid'},'a used challenge is spent');

  // Registration: a phone that already has an account is refused; expiry; resend wait and count.
  assert.equal((await start('register','0933000111')).code,'registered');
  assert.equal((await start('register','0955000777')).code,'registered','a captain phone is taken too');
  assert.equal((await start('register','12345')).code,'invalid');
  r=await start('register','0933000222');assert.equal(r.ok,true);c=r.challenge;
  r=await resend(c);assert.equal(r.code,'wait');assert.ok(r.resend_in>0&&r.resend_in<=30);
  await db.exec('reset role');await db.query("update naturecare_private.otp_challenges set last_sent_at=now()-interval '31 seconds' where id=$1",[c]);
  r=await resend(c);assert.equal(r.ok,true);assert.equal(r.code,'123456');assert.equal(r.challenge,c);
  for(let i=0;i<3;i++){await db.exec('reset role');await db.query("update naturecare_private.otp_challenges set last_sent_at=now()-interval '31 seconds' where id=$1",[c]);assert.equal((await resend(c)).ok,true);}
  await db.exec('reset role');await db.query("update naturecare_private.otp_challenges set last_sent_at=now()-interval '31 seconds' where id=$1",[c]);
  assert.equal((await resend(c)).code,'limit','five sends per challenge');
  await db.exec('reset role');await db.query("update naturecare_private.otp_challenges set expires_at=now()-interval '1 second' where id=$1",[c]);
  assert.deepEqual(await verify(c,'123456'),{ok:false,code:'expired'});
  assert.equal((await resend(id(4040))).code,'invalid');

  // Tickets: one-time, bound to the purpose and phone, and time-limited.
  r=await start('register','0933000333');
  const reg=await verify(r.challenge,'123456');
  assert.equal(reg.ok,true);assert.match(reg.ticket,/^[0-9a-f]{64}$/);
  await db.exec('reset role');
  assert.equal(await one('select count(*)::int from naturecare_private.otp_challenges where ticket_hash=$1',[reg.ticket]),0,'the ticket is stored hashed');
  assert.equal((await call('marketer_otp_ticket_check',{p_ticket:reg.ticket,p_purpose:'register',p_phone:'0933000333'})).ok,true);
  assert.equal((await call('marketer_otp_ticket_check',{p_ticket:reg.ticket,p_purpose:'register',p_phone:'0933000444'})).code,'invalid');
  assert.equal((await call('marketer_otp_ticket_check',{p_ticket:reg.ticket,p_purpose:'reset',p_phone:null})).code,'invalid');
  assert.equal((await call('marketer_otp_ticket_use',{p_ticket:reg.ticket,p_purpose:'register',p_phone:'0933000333'})).ok,true);
  assert.equal((await call('marketer_otp_ticket_use',{p_ticket:reg.ticket,p_purpose:'register',p_phone:'0933000333'})).code,'invalid','single use');
  assert.equal((await call('marketer_otp_ticket_check',{p_ticket:reg.ticket,p_purpose:'register',p_phone:'0933000333'})).code,'invalid');
  r=await start('register','0933000444');
  const late=await verify(r.challenge,'123456');
  await db.exec('reset role');await db.query("update naturecare_private.otp_challenges set ticket_expires_at=now()-interval '1 second' where id=$1",[r.challenge]);
  assert.equal((await call('marketer_otp_ticket_check',{p_ticket:late.ticket,p_purpose:'register',p_phone:'0933000444'})).code,'expired');

  // Reset: only a sales account; the ticket is used once, every session is signed out and the temporary-password
  // flag is cleared; the next sign-in claims the used ticket instead of asking for a second code.
  assert.equal((await start('reset','0933000999')).code,'unknown');
  assert.equal((await start('reset','0955000777')).code,'unknown','captains do not reset through the sales app');
  await db.exec('reset role');
  await db.query("insert into naturecare_private.access_recoveries(id,user_id,actor,reason,outcome,issued_hash,issued_at) select $1,$2,$3,'نسيت كلمة المرور','issued',encrypted_password,now() from auth.users where id=$2",[id(3001),m,admin]);
  await as(M);assert.equal((await one('select staff_my_profile()')).must_change_password,true);
  r=await start('reset','0933000111');assert.equal(r.ok,true);
  const reset=await verify(r.challenge,'123456');assert.match(reset.ticket,/^[0-9a-f]{64}$/);
  const used=await call('marketer_otp_ticket_use',{p_ticket:reset.ticket,p_purpose:'reset',p_phone:null});
  assert.deepEqual([used.ok,used.user_id,used.phone],[true,m,'0933000111']);
  assert.equal((await call('marketer_otp_reset_done',{p_user:m})).ok,true);
  await db.exec('reset role');
  assert.equal(Number(await one('select count(*) from auth.sessions where user_id=$1',[m])),0,'every session is signed out');
  assert.notEqual(await one('select changed_at from naturecare_private.access_recoveries where id=$1',[id(3001)]),null);
  const S3=id(2005);await rawSession(m,S3);
  await as(M,S3);
  assert.equal(await one('select current_business_auth_id()'),null);
  assert.equal((await call('marketer_otp_claim',{p_ticket:reset.ticket,p_user:sup,p_session:SUP2})).code,'invalid','another account cannot claim it');
  assert.equal((await call('marketer_otp_claim',{p_ticket:reset.ticket,p_user:m,p_session:id(2997)})).code,'auth');
  assert.equal((await call('marketer_otp_claim',{p_ticket:reset.ticket,p_user:m,p_session:S3})).ok,true);
  assert.equal((await call('marketer_otp_claim',{p_ticket:reset.ticket,p_user:m,p_session:S3})).code,'invalid','claimed once');
  await as(M,S3);
  assert.equal(await one('select current_business_auth_id()'),m);
  assert.equal((await one('select staff_my_profile()')).must_change_password,false);
  // An unused ticket cannot be claimed (the password or the account must really have been set first).
  r=await start('reset','0933000111');const unused=await verify(r.challenge,'123456');
  const S4=id(2006);await rawSession(m,S4);
  assert.equal((await call('marketer_otp_claim',{p_ticket:unused.ticket,p_user:m,p_session:S4})).code,'invalid');
  // A released ticket (the password could not be set) can be used again.
  assert.equal((await call('marketer_otp_ticket_use',{p_ticket:unused.ticket,p_purpose:'reset',p_phone:null})).ok,true);
  await call('marketer_otp_ticket_release',{p_ticket:unused.ticket});
  assert.equal((await call('marketer_otp_ticket_use',{p_ticket:unused.ticket,p_purpose:'reset',p_phone:null})).ok,true);

  // Rate limits: five challenges per phone per hour, twenty per client key per hour.
  await db.exec('reset role');await db.query('delete from naturecare_private.otp_challenges');
  for(let i=0;i<5;i++)assert.equal((await start('register','0933000555',{client:'client-phone-'+i+'-0123456789'})).ok,true);
  assert.equal((await start('register','0933000555',{client:'client-phone-9-0123456789'})).code,'limit');
  for(let i=0;i<20;i++)assert.equal((await start('register','09331000'+String(i).padStart(2,'0'),{client:'client-busy-0123456789'})).ok,true);
  assert.equal((await start('register','0933100099',{client:'client-busy-0123456789'})).code,'limit');

  // A real provider gets random six-digit codes and no fixed code.
  await db.exec("reset role;update naturecare_private.otp_settings set provider='sms'");
  r=await start('register','0933000666');
  assert.equal(r.provider,'sms');assert.match(r.code,/^[0-9]{6}$/);
  await db.exec("reset role;update naturecare_private.otp_settings set provider='whatsapp'");
  r=await start('register','0933000667');assert.equal(r.channel,'whatsapp');
 }finally{await db.close();}
});
