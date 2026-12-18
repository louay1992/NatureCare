const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomBytes,createHash}=require('node:crypto');
const {bootstrap,claims,id,seedAccount,userId}=require('./database-fixture.cjs');

test('owner OTP window is isolated by client, purpose, live session and time',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite(),owner='owner@example.test',admin='admin@example.test',sales='0933000111@sales.naturecare.local';
 const uid=userId(sales),sid=id(670);
 const secret=randomBytes(32).toString('hex'),tag=createHash('sha256').update(secret).digest('hex').slice(0,20);
 const pin='034567',client='otp-window-fixture-client';
 const one=async(q,a=[])=>Object.values((await db.query(q,a)).rows[0]||{})[0];
 const as=async(email,options={})=>{
  await db.exec('reset role; set role authenticated');
  await one("select set_config('request.jwt.claims',$1,false)",[claims(email,userId(email),options)]);
 };
 const service=async(q,a)=>{await db.exec('reset role; set role service_role');return one(q,a);};
 const save=(rev,mins,device=tag,code=pin)=>one('select owner_set_otp_window($1,$2,$3,$4)',[rev,mins,device,code]);
 const status=()=>one('select owner_otp_window()');
 const paired=(purpose,phone=null,key=secret,session=null)=>service('select marketer_otp_test_start($1,$2,$3,$4,$5,$6)',[key,purpose,phone,session?uid:null,session,client]);
 const normal=(purpose,phone,session=null)=>service('select marketer_otp_start($1,$2,$3,$4,$5)',[purpose,phone,session?uid:null,session,client]);
 const check=(r,code=pin,session=null)=>service('select marketer_otp_verify($1,$2,$3,$4)',[r.challenge,code,session?uid:null,session]);
 const retry=r=>service('select marketer_otp_resend($1,null,null)',[r.challenge]);
 try{
  await bootstrap(db);
  for(const email of [owner,admin,sales])await seedAccount(db,email);
  await db.query('insert into subscription_owners(user_id) values($1)',[userId(owner)]);
  await db.query('insert into admins(email,auth_user_id) values($1,$2)',[admin,userId(admin)]);
  await db.exec(`insert into auth.sessions(id,user_id) values('${sid}','${uid}');
   insert into delivery_provinces(id,name) values('${id(701)}','دمشق');
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id)
    values('${uid}','${id(901)}','${userId(admin)}','marketer','اختبار','0933000111','${id(701)}');
   update naturecare_private.otp_settings set provider='whatsapp';`);
  await t.test('owner and MFA required, no unprivileged reads, stale writes or unbounded timers',async()=>{
   await db.exec('set role anon');
   await assert.rejects(status,/permission denied/);
   await as(admin);
   await assert.rejects(status,/OWNER_ONLY/);
   await assert.rejects(()=>save(0,5),/غير مسموح/);
   await as(owner,{aal:'aal1'});
   assert.equal((await status()).ends_at,null);
   await assert.rejects(()=>save(0,15),/OWNER_MFA_REQUIRED/);
   await as(owner);
   await assert.rejects(()=>one('select * from naturecare_private.otp_test_window'),/permission denied/);
   await assert.rejects(()=>one("select marketer_otp_test_start('x','register',null,null,null,null)"),/permission denied/);
   for(const args of [[0,60],[0,null],[0,0],[0,5,'malformed'],[0,5,tag,'00000'],[0,5,tag,null]])await assert.rejects(()=>save(...args),/OTP_WINDOW_INPUT/);
   const started=await save(0,15);
   assert.equal(started.revision,1); assert.equal(started.provider,'whatsapp');
   assert.ok(Date.parse(started.ends_at)-Date.parse(started.checked_at)>=899000);
   for(const unsafe of [pin,tag,secret])assert.ok(!JSON.stringify(started).includes('"'+unsafe+'"'));
   await assert.rejects(()=>save(0,15),/OTP_WINDOW_CHANGED/);
  });
  let challenge,ticket;
  await t.test('normal devices and recovery always use real delivery, proof alone does not grant access',async()=>{
   assert.equal((await paired('customer','0933000111')).code,'invalid');
   assert.equal((await paired('reset','0933000111')).code,'invalid');
   assert.equal((await paired('register','0933000222','b'.repeat(64))).code,'test_inactive');
   assert.equal((await paired('login')).code,'auth');
   assert.equal((await paired('register','0933000111')).code,'registered');
   const recovery=await normal('reset','0933000111');
   assert.equal(recovery.provider,'whatsapp');
   await db.exec('reset role');
   await assert.rejects(()=>db.query('update naturecare_private.otp_challenges set test_window=(select window_id from naturecare_private.otp_test_window) where id=$1',[recovery.challenge]),
    e=>e.code==='23514'&&e.constraint==='otp_test_no_reset');
   assert.equal((await normal('register','0933000222')).provider,'whatsapp');
   assert.equal((await normal('login',null,sid)).provider,'whatsapp');
  });
  await t.test('a single private PIN works across registrations and login, without code disclosure or device trust',async()=>{
   challenge=await paired('register','0933000222');
   assert.equal(challenge.provider,'owner_test');assert.equal(challenge.code,undefined);
   assert.equal((await retry(challenge)).code,'wait');
   await db.exec("reset role;update naturecare_private.otp_challenges set last_sent_at=now()-interval '31 seconds' where test_window is not null");
   const again=await retry(challenge);
   assert.equal(again.provider,'owner_test');assert.equal(again.code,undefined);
   assert.equal((await check(challenge,'000000')).code,'mismatch');
   const verified=await check(challenge);
   assert.ok(verified.ticket);ticket=verified.ticket;
   assert.equal((await check(challenge)).code,'invalid');
   assert.equal((await service("select marketer_otp_ticket_check($1,'reset',null)",[ticket])).code,'invalid');
   assert.equal((await service("select marketer_otp_ticket_check($1,'register','0933000222')",[ticket])).ok,true);
   challenge=await paired('register','0933000333');
   const login=await paired('login',null,secret,sid);
   assert.equal((await check(login,pin,uid)).code,'auth');
   assert.equal((await check(login,pin,sid)).ok,true);
   await as(sales,{session:sid});
   assert.equal(await one('select current_business_auth_id()'),uid);
   assert.equal((await one('select marketer_session_check()')).otp_required,false);
   assert.equal((await service('select marketer_otp_remember($1,$2)',[uid,sid])).code,'auth');
  });
  await t.test('stop invalidates pending requests, registration tickets and paired sessions only',async()=>{
   await as(owner);assert.equal((await save(1,0,null,null)).ends_at,null);
   assert.equal((await check(challenge)).code,'expired');
   assert.equal((await service("select marketer_otp_ticket_use($1,'register','0933000222')",[ticket])).code,'expired');
   await as(sales,{session:sid});
   assert.equal(await one('select current_business_auth_id()'),null);
   assert.equal((await one('select marketer_session_check()')).otp_required,true);
   await as(sales);assert.equal(await one('select current_business_auth_id()'),uid);
   await as(owner);await save(2,5);
   assert.equal((await check(challenge)).code,'expired');
   const real=await normal('login',null,sid);
   assert.equal((await check(real,real.code,sid)).ok,true);
   await as(sales,{session:sid});assert.equal(await one('select current_business_auth_id()'),uid);
  });
  await t.test('automatic expiry is server-enforced without cron and operation audit excludes PIN and proof',async()=>{
   const r=await paired('register','0933000444');
   const another=id(671);
   await db.exec('reset role');
   await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[another,uid]);
   const login=await paired('login',null,secret,another);
   assert.equal((await check(login,pin,another)).ok,true);
   await as(sales,{session:another});
   assert.equal(await one('select current_business_auth_id()'),uid);
   await db.exec("reset role;update naturecare_private.otp_test_window set ends_at=now()-interval '1 second';update naturecare_private.otp_challenges set last_sent_at=now()-interval '31 seconds' where test_window is not null");
   const audit=await one("select jsonb_agg(new_value) from owner_private.admin_audit where action like 'otp_test_%'");
   assert.equal(audit.length,3);for(const v of audit)assert.deepEqual(Object.keys(v).sort(),['ends_at','minutes','revision']);
   await as(owner);assert.equal((await status()).ends_at,null);
   assert.equal((await paired('register','0933000444')).code,'test_inactive');
   assert.equal((await check(r)).code,'expired');
   assert.equal((await retry(r)).code,'expired');
   assert.equal((await normal('register','0933000444')).provider,'whatsapp');
   await as(sales,{session:another});
   assert.equal(await one('select current_business_auth_id()'),null);
   assert.equal((await one('select marketer_session_check()')).otp_required,true);
   await as(sales,{session:sid});assert.equal(await one('select current_business_auth_id()'),uid);
  });
  await t.test('delivery is owner-MFA only, audited, independently versioned and preserves fixed preview',async()=>{
   const setMode=(rev,mode)=>one('select owner_set_sales_otp_delivery($1,$2)',[rev,mode]);
   await as(admin);
   await assert.rejects(()=>setMode(0,'choice'));
   await assert.rejects(()=>one('select sales_otp_delivery()'),/permission denied/);
   await as(owner,{aal:'aal1'});
   await assert.rejects(()=>setMode(0,'choice'),/OWNER_MFA_REQUIRED/);
   await as(owner);
   const rev=(await status()).revision;
   assert.equal((await status()).delivery,'whatsapp_first');
   await assert.rejects(()=>setMode(0,'fixed'),/OTP_MODE_INVALID/);
   for(const [i,mode] of ['choice','sms_first','sms_only','whatsapp_first'].entries()){
    const updated=await setMode(i,mode);
    assert.equal(updated.delivery,mode);assert.equal(updated.delivery_revision,i+1);
    assert.equal(updated.revision,rev);
    await assert.rejects(()=>setMode(i,mode),/OTP_MODE_CHANGED/);
    assert.equal(await service('select sales_otp_delivery()'),mode);
    await as(owner);
   }
   await db.exec("reset role;update naturecare_private.otp_settings set provider='fixed'");
   assert.equal(await one("select count(*)::int from owner_private.admin_audit where action='sales_otp_delivery_changed'"),4);
   await as(owner);await assert.rejects(()=>setMode(4,'choice'),/OTP_MODE_CHANGED/);
  });
 }finally{await db.close();}
});
