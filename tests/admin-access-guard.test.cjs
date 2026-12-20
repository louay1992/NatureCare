const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,claims,id,seedAccount}=require('./database-fixture.cjs');

// Console accounts keep the exact scope the owner granted and change only through the owner's audited routines.
test('console accounts keep their granted scope and change only through owner routines',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 const query=async (sql,args)=>Object.values((await db.query(sql,args)).rows[0]||{})[0];
 const email=n=>'guard'+n+'@example.test';
 const as=async (n,options={})=>{
  await db.exec('reset role; set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path','',false),set_config('request.method','',false)",[
   claims(email(n),id(n),options),
  ]);
 };
 const service=()=>db.exec('reset role; set role service_role');
 const owner=901,full=902,staff=903,adsOld=904,adsNew=905,customOld=906,customNew=907;
 try {
  await bootstrap(db);
  for(const n of [owner,full,staff,adsOld,adsNew,customOld,customNew])await seedAccount(db,email(n),id(n));
  await db.query('insert into public.subscription_owners(user_id) values($1)',[id(owner)]);
  await db.query('insert into public.admins(email,name,perms,auth_user_id) values($1,$2,null,$3),($4,$5,$6,$7)',[
   email(full),'Full',id(full),email(staff),'Staff',['console:orders:read'],id(staff),
  ]);
  // An email change carries the invitation's scope to the new address.
  await t.test('an email change keeps the ads or section scope of a pending invitation',async ()=>{
   const cases=[
    [adsOld,adsNew,'select reserve_scoped_subscription_admin_invite($1,$2,$3,$4)',[id(owner),email(adsOld),'Ads',['ads_operations']],['ads_operations']],
    [customOld,customNew,'select reserve_console_admin_invite($1,$2,$3,$4,$5)',[id(owner),email(customOld),'Orders','custom',['console:orders:read']],['console:orders:read']],
   ];
   for(const [before,after,reserve,args,grants] of cases){
    await service();
    await query(reserve,args);
    await as(owner);
    await query('select owner_begin_admin_email_change($1,$2,$3)',[email(before),email(after),'Renamed']);
    const listed=(await query('select owner_admin_invites()')).find(row=>row.email===email(after));
    assert.equal(listed.role,'staff','the owner sees the replacement as scoped');
    assert.deepEqual(listed.permissions,grants);
    await service();
    const sent=await query('select reserve_subscription_admin_invite($1,$2,$3)',[id(owner),email(after),'Renamed']);
    await query('select finish_subscription_admin_invite($1,$2,true,$3)',[sent.email,sent.send_token,id(after)]);
    await as(after,{method:'otp'});
    assert.equal((await query('select admin_setup_access()')).allowed,true);
    await db.exec('reset role');
    await db.query("update auth.users set encrypted_password='changed-in-test' where id=$1",[id(after)]);
    await as(after,{method:'otp'});
    assert.equal((await query('select complete_admin_setup()')).active,true);
    assert.equal(await query('select is_admin()'),false,'the new address never becomes a full admin');
    assert.deepEqual((await query('select my_access()')).perms,grants);
   }
  });
  // Console accounts change only through the owner's audited, MFA-protected routines; the table takes no direct writes.
  await t.test('nobody changes console accounts directly through the table',async ()=>{
   const writes=[
    ["insert into public.admins(email,name,perms) values('rogue@example.test','Rogue',null)"],
    ['update public.admins set perms=null where email=$1',[email(staff)]],
    ['update public.admins set name=$2 where email=$1',[email(staff),'Changed']],
    ['delete from public.admins where email=$1',[email(staff)]],
   ];
   for(const [n,options] of [[full,{}],[owner,{aal:'aal1'}],[owner,{}]]){
    await as(n,options);
    for(const [sql,args] of writes)await assert.rejects(db.query(sql,args),/permission denied/,`${n} ${sql}`);
    assert.ok(await query('select count(*)::int from public.admins')>0,'reads are unchanged');
   }
   await as(owner);
   const saved=await query('select owner_save_console_permissions($1,$2,$3,$4)',[email(staff),'custom',['console:orders:write'],['console:orders:read']]);
   assert.deepEqual(saved.permissions,['console:orders:write']);
   await db.exec('reset role');
   assert.equal(await query("select count(*)::int from owner_private.admin_audit where email=$1 and action='console_permissions_changed'",[email(staff)]),1);
   assert.deepEqual(await query('select perms from public.admins where email=$1',[email(staff)]),['console:orders:write']);
  });
  // Only an identity that belongs to the target account can be bound to it or have its password set.
  await t.test('a password reset target must not belong to another kind of account',async ()=>{
   const customer=911,seller=912,free=913,linked=914,driver=915;
   for(const n of [customer,seller,free,linked,driver])await seedAccount(db,email(n),id(n));
   await db.exec('reset role');
   await db.query("insert into public.customer_accounts(user_id,phone,name) values($1,'0991000001','زبون الاختبار')",[id(customer)]);
   await db.query("insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values($1,$2,$3,'marketer','مسوق الاختبار','0991000002')",[
    id(seller),id(812),id(owner),
   ]);
   await db.query('insert into public.admins(email,name,perms) values($1,$2,null),($3,$4,null),($5,$6,null)',[
    email(customer),'Customer target',email(seller),'Seller target',email(free),'Free target',
   ]);
   await db.query('insert into public.admins(email,name,perms,auth_user_id) values($1,$2,null,$3)',[email(linked),'Linked',id(linked)]);
   await db.query("insert into public.captains(id,name,phone,email,auth_user_id) values($1,'كابتن الاختبار','0991000003',$2,$1)",[id(driver),email(driver)]);
   const conflict='select business_identity_conflict($1,$2,$3)';
   await as(full);
   await assert.rejects(db.query(conflict,[id(customer),null,email(customer)]),/permission denied/);
   await service();
   assert.equal(await query(conflict,[id(customer),null,email(customer)]),'customer');
   assert.equal(await query(conflict,[id(seller),null,email(seller)]),'staff');
   assert.equal(await query(conflict,[id(owner),null,email(owner)]),'owner');
   assert.equal(await query(conflict,[id(free),null,email(free)]),null);
   assert.equal(await query(conflict,[id(linked),null,email(linked)]),null,'an administrator keeps resetting their own account');
   assert.equal(await query(conflict,[id(linked),null,email(free)]),'admin');
   assert.equal(await query(conflict,[id(driver),id(driver),null]),null,'a captain keeps resetting their own account');
   assert.equal(await query(conflict,[id(driver),null,email(free)]),'captain');
   assert.equal(await query(conflict,[id(linked),id(driver),null]),'admin');
   await assert.rejects(db.query('select bind_business_identity($1,null,$2)',[id(seller),email(seller)]),/هوية|حساب/);
   assert.equal(await query('select bind_business_identity($1,null,$2)',[id(free),email(free)]),true);
   await db.exec('reset role');
   assert.equal(await query('select auth_user_id from public.admins where email=$1',[email(seller)]),null);
  });
 } finally {
  await db.close();
 }
});
