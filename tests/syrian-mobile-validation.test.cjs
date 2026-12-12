// Real migration-chain tests: browser input cannot bypass server validation, and SQL/Edge/native/web share one policy.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

const variants=['0941234567','٠٩٤١٢٣٤٥٦٧','+963 941-234-567','+٩٦٣ ٩٤١-٢٣٤-٥٦٧','٠9٤12٣٤5٦7'];
const invalid=['','0','09','094123456','09412345678','+96394123456','+9639412345678','+9630941234567','+964941234567',
 '09412a34567','7654321490','0941234567+','++963941234567','0911234567','0921234567','0971234567'];

test('Syrian mobile database validation, identity compatibility, duplicate protection and transport parity',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const {validateSyrianMobile}=await import('../supabase/functions/_shared/syrian-mobile.ts');
 const db=new PGlite();
 const ADMIN='mobile-admin@example.test',LEGACY='0911234567@sales.naturecare.local',SUP='0939000001@sales.naturecare.local';
 const one=async(q,a)=>(await db.query(q,a)).rows[0]?.v;
 const raw=()=>db.exec('reset role');
 const as=async(email)=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);};
 const service=async()=>db.exec('reset role;set role service_role');
 const result=(v,options={})=>one('select public.syrian_mobile_result($1,$2,$3) v',[v,!!options.allowLegacyPrefix,!!options.allowLegacyFormat]);
 try{
  await bootstrap(db,{beforeMigration:async file=>{
   if(file==='20261209233000_syrian_mobile_validation.sql')
    await db.query("insert into orders(id,customer_name,customer_phone,order_source,note) values($1,'Historical customer','needs manual review','marketer_app','kept')",[id(600)]);
  }});

  await t.test('SQL and shared TypeScript return identical values, error codes and Arabic messages',async()=>{
   const cases=[...variants,...invalid,'+','+9','+96','+963','+9639','00963941234567','963941234567','941234567',
    '۰۹۴۱۲۳۴۵۶۷','+963 94.1234567','+963(941)234567','٠٩٤١٢٣٤٥٦٧x','0941234567\u200b','0941234567\ufeff'];
   for(const prefix of '0123456789')cases.push(`09${prefix}1234567`,`+9639${prefix}1234567`);
   // Every whitelisted separator/control is tested individually; unknown invisibles stay invalid.
   const points=[9,10,11,12,13,32,0x85,0xa0,0x1680,...Array.from({length:11},(_,i)=>0x2000+i),0x2028,0x2029,0x202f,0x205f,0x3000,
    0x61c,0x200e,0x200f,...Array.from({length:5},(_,i)=>0x202a+i),...Array.from({length:4},(_,i)=>0x2066+i),
    0x2d,...Array.from({length:6},(_,i)=>0x2010+i),0x2212,0xfe63,0xff0d];
   for(const c of points)cases.push(`+96394${String.fromCodePoint(c)}1234567`);
   for(const options of [{},{allowLegacyPrefix:true},{allowLegacyPrefix:true,allowLegacyFormat:true}])
    for(const input of cases)assert.deepEqual(await result(input,options),validateSyrianMobile(input,options),JSON.stringify({input,options}));
   assert.equal((await result('0901234567')).canonical,'+963901234567','090 is allocated in the 2026 plan');
  });

  await raw();
  for(const email of [ADMIN,LEGACY,SUP])await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id) values('${ADMIN}','${userId(ADMIN)}');
   insert into delivery_provinces(id,name) values('${id(1)}','دمشق');
   insert into products(id,name,price,cost) values('${id(2)}','Synthetic product',100,20);
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id) values
    ('${userId(LEGACY)}','${id(50)}','${userId(ADMIN)}','marketer','Historical account','0911234567','${id(1)}'),
    ('${userId(SUP)}','${id(51)}','${userId(ADMIN)}','supervisor','Supervisor','0939000001','${id(1)}');
   insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin)
    values('${id(3)}','Synthetic team','MOB2026','${userId(SUP)}',10);`);

  await t.test('equivalent registration inputs reuse one local identity and canonical duplicate checks',async()=>{
   await service();
   const prepare=(request,phone)=>one('select marketer_register_prepare($1,$2,$3,$4,$5,$6) v',[request,'MOB2026','Synthetic marketer',phone,id(1),'phone-test-client-0001']);
   for(const phone of variants)assert.deepEqual(await prepare(id(100),phone),{ok:true,email:'0941234567@sales.naturecare.local'});
   await raw();
   assert.equal(await one('select count(*)::int v from naturecare_private.self_registrations'),1);
   const uid=id(101);
   await db.query("insert into auth.users(id,email,email_confirmed_at,encrypted_password,raw_app_meta_data) values($1,'0941234567@sales.naturecare.local',now(),'same-password-hash','{}')",[uid]);
   await db.query("update auth.users set raw_app_meta_data=jsonb_build_object('nc_self_registration',$2::text,'sales_role','marketer') where id=$1",[uid,id(100)]);
   const before=await one('select jsonb_build_object(\'id\',id,\'email\',email,\'password\',encrypted_password) v from auth.users where id=$1',[uid]);
   await service();
   for(const [i,phone] of variants.entries())assert.match((await prepare(id(110+i),phone)).error,i===variants.length-1?/محاولات كثيرة لهذا الرقم/:/مسجّل مسبقاً/);
   await raw();
   assert.deepEqual(await one('select jsonb_build_object(\'id\',id,\'email\',email,\'password\',encrypted_password) v from auth.users where id=$1',[uid]),before);
   assert.equal(await one('select count(*)::int v from naturecare_private.staff_accounts where phone=$1',['0941234567']),1);
   // A historical captain written internationally is the same reserved identity.
   await db.query("insert into captains(name,phone) values('Historical captain','+٩٦٣ ٩٥١-٢٣٤-٥٦٧')");
   await service();assert.match((await prepare(id(120),'0951234567')).error,/مسجّل مسبقاً/);
  });

  await t.test('OTP accepts equivalent inputs, binds one canonical ticket and retains historical sign-in/reset',async()=>{
   await service();
   const start=(purpose,phone)=>one('select marketer_otp_start($1,$2,null,null,$3) v',[purpose,phone,'phone-test-otp-0001']);
   for(const phone of variants)assert.equal((await start('register',phone)).code,'registered');
   for(const phone of ['0911234567','+٩٦٣ ٩١١-٢٣٤-٥٦٧']){
    const r=await start('reset',phone);assert.equal(r.ok,true);assert.equal(r.to,'0911234567');
   }
   assert.equal((await start('register','0911234567')).code,'invalid','historical access does not permit new use of an unused prefix');
   const ch=await start('register','+٩٦٣ ٩٨١-٢٣٤-٥٦٧');assert.equal(ch.to,'0981234567');
   const ticket=await one('select marketer_otp_verify($1,$2,null,null) v',[ch.challenge,ch.code]);assert.ok(ticket.ticket);
   for(const phone of ['0981234567','+963981234567','٠٩٨١٢٣٤٥٦٧']){
    const checked=await one('select marketer_otp_ticket_check($1,$2,$3) v',[ticket.ticket,'register',phone]);
    assert.equal(checked.ok,true);assert.equal(checked.phone,'0981234567');
   }
   assert.equal((await one('select marketer_otp_ticket_check($1,$2,$3) v',[ticket.ticket,'register','09812a34567'])).code,'invalid');
   for(const phone of invalid)assert.equal((await start('register',phone)).code,'invalid',phone);
  });

  await t.test('new orders store a clean number and reuse the equivalent historical customer key',async()=>{
   await raw();await db.query("insert into customers(phone,name) values('+963 993-234-567','Historical customer')");
   await as(ADMIN);
   const create=(phone,note)=>one('select create_order($1,$2,$3,null,$4::jsonb) v',
    ['Synthetic customer',phone,note,JSON.stringify([{product_id:id(2),qty:1}])]);
   const a=await create('٠٩٩٣٢٣٤٥٦٧','first format');
   const b=await create('+٩٦٣ ٩٩٣-٢٣٤-٥٦٧','second format');
   assert.deepEqual((await db.query('select customer_phone from orders where id=any($1::uuid[])',[[a,b]])).rows.map(x=>x.customer_phone),['0993234567','0993234567']);
   await raw();assert.equal(await one("select count(*)::int v from customers where canonical_syrian_mobile(phone,true,true)='+963993234567'"),1);
   assert.equal(await one("select phone v from customers where canonical_syrian_mobile(phone,true,true)='+963993234567'"),'+963 993-234-567','the historical key stays intact');
   await as(ADMIN);
   for(const phone of invalid)await assert.rejects(create(phone,'invalid '+phone),/رقم|بادئة|أدخلي|راجعي|موبايل/,phone);
  });

  await t.test('equivalent request retries and pre-migration raw fingerprints keep one order',async()=>{
   const details={p_name:'Retry customer',p_phone:'0948888888',p_note:'same logical request',p_items:[{product_id:id(2),qty:1}]};
   const submit=(key,payload)=>one('select submit_order($1,$2,$3::jsonb) v',[key,'delivery',JSON.stringify(payload)]);
   await as(ADMIN);
   const created=await submit(id(700),details);
   assert.equal(await submit(id(700),{...details,p_phone:'+٩٦٣ ٩٤٨-٨٨٨-٨٨٨'}),created);
   await assert.rejects(submit(id(700),{...details,p_name:'Another customer',p_phone:'+963948888888'}),/تغيّرت بيانات/);
   const historic={...details,p_phone:'+963 949-999-999',p_note:'pre migration fingerprint'};
   const old=await submit(id(701),historic);
   // Reconstruct a real row from before the migration: its request hash and stored phone used raw formatting.
   await raw();
   await db.query("update order_submissions set fingerprint=sha256(convert_to('delivery:'||$2::jsonb::text,'UTF8')) where request_id=$1",[id(701),JSON.stringify(historic)]);
   await db.query('update orders set customer_phone=$2 where id=$1',[old,historic.p_phone]);
   await as(ADMIN);
   assert.equal(await submit(id(701),historic),old,'the exact raw pre-migration retry is still accepted');
   assert.equal(await submit(id(701),{...historic,p_phone:'٠٩٤٩٩٩٩٩٩٩'}),old,'an equivalent new spelling reconstructs the saved old fingerprint');
   await assert.rejects(submit(id(701),{...historic,p_phone:'0949999999',p_note:'changed note'}),/تغيّرت بيانات/);
   await raw();
   assert.equal(await one('select count(*)::int v from orders where id=any($1::uuid[])',[[created,old]]),2);
   assert.equal(await one('select customer_phone v from orders where id=$1',[old]),historic.p_phone,'recognizing a replay never rewrites the historical order');
  });

  await t.test('direct marketer-order writes cannot bypass validation and old unrelated edits still work',async()=>{
   await raw();
   for(const phone of invalid)await assert.rejects(db.query("insert into orders(customer_name,customer_phone,order_source) values('Synthetic',$1,'marketer_app')",[phone]),/رقم|بادئة|أدخلي|راجعي|موبايل/,phone);
   await db.query("insert into orders(id,customer_name,customer_phone,order_source) values($1,'Synthetic','+٩٦٣ ٩٤٢-٢٣٤-٥٦٧','marketer_app')",[id(610)]);
   assert.equal(await one('select customer_phone v from orders where id=$1',[id(610)]),'0942234567');
   await assert.rejects(db.query("update orders set customer_phone='0942xx234567' where id=$1",[id(610)]),/أحرف/);
   await db.query("update orders set note='history preserved' where id=$1",[id(600)]);
   assert.equal(await one('select customer_phone v from orders where id=$1',[id(600)]),'needs manual review');
   await db.query("update orders set customer_phone='needs manual review',note='same phone' where id=$1",[id(600)]);
   assert.equal(await one('select customer_phone v from orders where id=$1',[id(600)]),'needs manual review');
  });

  await t.test('ambiguous historical customer identities are reported without a silent merge',async()=>{
   await raw();await db.query("insert into customers(phone,name) values('0935123456','First'),('+963935123456','Second')");
   await as(ADMIN);
   await assert.rejects(one('select create_order($1,$2,$3,null,$4::jsonb) v',['Synthetic customer','+963935123456','collision',JSON.stringify([{product_id:id(2),qty:1}])]),/أكثر من سجل زبون/);
   await raw();assert.equal(await one("select count(*)::int v from customers where canonical_syrian_mobile(phone,true,true)='+963935123456'"),2);
  });

  await t.test('public callers cannot access registration internals or data through pure validation helpers',async()=>{
   for(const role of ['anon','authenticated']){
    await db.exec('reset role;set role '+role);
    assert.equal((await result('٠٩٤١٢٣٤٥٦٧')).canonical,'+963941234567');
    await assert.rejects(db.query("select marketer_register_prepare($1,'MOB2026','Name','0942234567',$2,'phone-test-client-0001')",[id(130),id(1)]),/permission denied/);
    await assert.rejects(db.query('select * from naturecare_private.staff_accounts'),/permission denied/);
   }
  });
 }finally{await db.close();}
});
