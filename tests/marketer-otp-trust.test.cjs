// «تذكّري هذا الجهاز» (owner, 9 December 2026): after a code has verified a sign-in, the marketer may ask this device
// to be remembered, so the next sign-ins on it skip the code until the remembered device expires (30 days by default).
// The device keeps a random token; the database keeps only its salted hash, bound to the account. A password reset
// forgets every remembered device of the account.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,claims,id,seedAccount,userId}=require('./database-fixture.cjs');

test('marketer OTP: a remembered device verifies the next sessions of the same account only, until it expires or the password is reset',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 const ADMIN='trust-admin@example.test',M='0933000111@sales.naturecare.local',N='0933000222@sales.naturecare.local';
 const m=userId(M),n=userId(N),admin=userId(ADMIN);
 const one=async(q,a)=>{const r=(await db.query(q,a)).rows[0];return r?Object.values(r)[0]:undefined;};
 const as=async(email,session,uid=userId(email))=>{
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email,uid,session?{session}:{})]);
 };
 const call=async(fn,args)=>{await db.exec('reset role;set role service_role');const k=Object.keys(args);
  return one('select public.'+fn+'('+k.map((x,i)=>x+' => $'+(i+1)).join(',')+')',k.map(x=>args[x]));};
 const rawSession=async(uid,session)=>{await db.exec('reset role');await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[session,uid]);};
 const remember=(user,session)=>call('marketer_otp_remember',{p_user:user,p_session:session});
 const trust=(token,user,session)=>call('marketer_otp_trust',{p_token:token,p_user:user,p_session:session});
 const required=async(email,session)=>{await as(email,session);return (await one('select marketer_session_check()')).otp_required;};
 try{
  await bootstrap(db);
  for(const email of [ADMIN,M,N])await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id) values('${ADMIN}','${admin}');
   insert into delivery_provinces(id,name) values('${id(1)}','دمشق');
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id) values
    ('${m}','${id(901)}','${admin}','marketer','سلمى','0933000111','${id(1)}'),
    ('${n}','${id(902)}','${admin}','marketer','نور','0933000222','${id(1)}');`);

  // A session that has not passed the code cannot ask to be remembered.
  const S1=id(3001);await rawSession(m,S1);
  assert.equal(await required(M,S1),true);
  assert.equal((await remember(m,S1)).code,'auth');

  // She passes the code on S1, then asks this device to be remembered.
  const started=await call('marketer_otp_start',{p_purpose:'login',p_phone:null,p_user:m,p_session:S1,p_client:'client-key-0123456789'});
  assert.equal((await call('marketer_otp_verify',{p_challenge:started.challenge,p_code:'123456',p_user:m,p_session:S1})).ok,true);
  const r=await remember(m,S1);
  assert.equal(r.ok,true);
  assert.match(r.token,/^[0-9a-f]{64}$/);
  assert.equal(r.days,30);
  await db.exec('reset role');
  assert.equal(await one('select count(*)::int from naturecare_private.otp_trusted_devices where token_hash = $1',[r.token]),0,'only a hash is kept');

  // Next sign-in on the same device: the token verifies the new session without a code.
  const S2=id(3002);await rawSession(m,S2);
  assert.equal(await required(M,S2),true);
  assert.deepEqual(await trust(r.token,m,S2),{ok:true});
  assert.equal(await required(M,S2),false);
  await as(M,S2);
  assert.equal(await one('select current_business_auth_id()'),m);

  // Another account, a session that is not hers, or a made-up token: refused.
  const T1=id(3003);await rawSession(n,T1);
  assert.equal((await trust(r.token,n,T1)).code,'invalid');
  assert.equal(await required(N,T1),true);
  assert.equal((await trust(r.token,m,id(3999))).code,'auth');
  assert.equal((await trust('f'.repeat(64),m,S2)).code,'invalid');

  // Expired: refused.
  const S3=id(3004);await rawSession(m,S3);
  await db.exec("reset role;update naturecare_private.otp_trusted_devices set expires_at = now() - interval '1 minute'");
  assert.equal((await trust(r.token,m,S3)).code,'invalid');
  assert.equal(await required(M,S3),true);

  // A new remembered device, then a password reset forgets it.
  const again=await remember(m,S2);
  assert.equal(again.ok,true);
  assert.equal((await call('marketer_otp_reset_done',{p_user:m})).ok,true);
  const S4=id(3005);await rawSession(m,S4);
  assert.equal((await trust(again.token,m,S4)).code,'invalid');

  // At most five remembered devices per account: the oldest is forgotten.
  const S5=id(3006);await rawSession(m,S5);
  const s5=await call('marketer_otp_start',{p_purpose:'login',p_phone:null,p_user:m,p_session:S5,p_client:'client-key-0123456789'});
  await call('marketer_otp_verify',{p_challenge:s5.challenge,p_code:'123456',p_user:m,p_session:S5});
  // PostgreSQL's now() is constant within a transaction. All six registrations get the same creation time.
  await db.exec('begin');
  const tokens=[];
  for(let i=0;i<6;i++)tokens.push((await remember(m,S5)).token);
  await db.exec('reset role;commit');
  assert.equal(await one('select count(*)::int from naturecare_private.otp_trusted_devices where user_id = $1',[m]),5);
  assert.equal(await one('select count(distinct created_at)::int from naturecare_private.otp_trusted_devices where user_id = $1',[m]),1);
  const S6=id(3007);await rawSession(m,S6);
  assert.equal((await trust(tokens[0],m,S6)).code,'invalid');
  for(const token of tokens.slice(1))assert.deepEqual(await trust(token,m,S6),{ok:true});

  // The app's roles cannot call these functions directly.
  await as(M,S6);
  await assert.rejects(db.query("select public.marketer_otp_remember($1,$2)",[m,S6]),/permission denied/);
 }finally{await db.close();}
});
