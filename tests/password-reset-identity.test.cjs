const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,claims,id,seedAccount}=require('./database-fixture.cjs');

// A password is set only for an identity reserved for that reset: the reservation checks the person and the kind of
// account, keeps every other link away from the identity until it ends, and both ends are audited under one id.
test('a password reset reserves the identity of the target account and audits both ends',async ()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 const query=async (sql,args)=>Object.values((await db.query(sql,args)).rows[0]||{})[0];
 const email=n=>'reset'+n+'@example.test';
 const owner=951,full=952,staffWriter=953,reader=954,driver=955,otherDriver=956,customer=957,admin=958,unbound=959;
 const begin='select password_reset_begin($1,$2,$3,$4)';
 const finish='select password_reset_finish($1,$2)';
 // The console maps these codes: PT403 for who may reset, PT409 for an identity it may not take now.
 const refused=(promise,code,pattern,message)=>assert.rejects(promise,e=>e.code===code&&pattern.test(e.message),message);
 // Both ends of one reset may share a timestamp on a fast runner: within the same instant the start comes first.
 const audit=correlation=>db.query(`select action,actor_id,channel from owner_private.admin_audit where correlation_id=$1
   order by created_at,(action<>'password_reset_started'),action`,[correlation]).then(r=>r.rows);
 try {
  await bootstrap(db);
  for(const n of [owner,full,staffWriter,reader,driver,otherDriver,customer,admin,unbound])await seedAccount(db,email(n),id(n));
  await db.query('insert into public.subscription_owners(user_id) values($1)',[id(owner)]);
  await db.query('insert into public.admins(email,name,perms,auth_user_id) values($1,$2,null,$3),($4,$5,$6,$7),($8,$9,$10,$11),($12,$13,null,$14),($15,$16,null,null)',[
   email(full),'Full',id(full),email(staffWriter),'Writer',['console:staff:write'],id(staffWriter),email(reader),'Reader',['console:orders:read'],id(reader),
   email(admin),'Admin',id(admin),email(unbound),'Unbound',
  ]);
  await db.query("insert into public.captains(id,name,phone,email,auth_user_id) values($1,'كابتن أ','0991000011',$2,$1),($3,'كابتن ب','0991000012',$4,null)",[
   id(driver),email(driver),id(otherDriver),email(otherDriver),
  ]);
  await db.query("insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values($1,$2,$3,'captain','كابتن أ','0991000011')",[
   id(driver),id(855),id(owner),
  ]);
  await db.query("insert into public.customer_accounts(user_id,phone,name) values($1,'0991000013','زبون')",[id(customer)]);
  await db.exec('reset role; set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email(full),id(full))]);
  await assert.rejects(db.query(begin,[id(full),id(driver),id(driver),null]),/permission denied/);
  await db.exec('reset role; set role service_role');
  await refused(db.query(begin,[id(reader),id(driver),id(driver),null]),'PT403',/غير مسموح/,'a reader resets no captain');
  await refused(db.query(begin,[id(full),id(admin),null,email(admin)]),'PT403',/المالك/,'only the owner resets an administrator');
  await refused(db.query(begin,[id(owner),id(owner),null,email(owner)]),'PT403',/المالك/,'the owner account is never a target');
  await refused(db.query(begin,[id(full),id(customer),id(otherDriver),null]),'PT409',/حساب من نوع آخر/,'a customer identity keeps its password');
  await refused(db.query(begin,[id(full),id(otherDriver),id(driver),null]),'PT409',/لا تطابق/,'an identity belongs to its own captain');
  const started=await query(begin,[id(staffWriter),id(driver),id(driver),null]);
  assert.match(started,/^[0-9a-f-]{36}$/,'the captain keeps a sales record of its own');
  await refused(db.query(begin,[id(full),id(driver),id(driver),null]),'PT409',/قيد تعيين كلمة المرور/,'one reset at a time');
  await db.exec('reset role');
  await assert.rejects(db.query("insert into public.customer_accounts(user_id,phone,name) values($1,'0991000014','زبون محجوز')",[id(driver)]),/قيد تعيين كلمة المرور/,
   'no other account takes the identity while it is reserved');
  await db.exec('reset role; set role service_role');
  assert.equal(await query(finish,[started,true]),true);
  await db.exec('reset role');
  assert.deepEqual(await audit(started),[
   {action:'password_reset_started',actor_id:id(staffWriter),channel:'service'},
   {action:'password_reset_completed',actor_id:id(staffWriter),channel:'service'},
  ]);
  await db.exec('reset role; set role service_role');
  const bound=await query(begin,[id(full),id(otherDriver),id(otherDriver),null]);
  assert.equal(await query(finish,[bound,true]),true);
  await db.exec('reset role');
  assert.equal(await query('select auth_user_id from public.captains where id=$1',[id(otherDriver)]),id(otherDriver),'a finished reset links the captain');
  await db.exec('reset role; set role service_role');
  const owned=await query(begin,[id(owner),id(unbound),null,email(unbound)]);
  assert.equal(await query(finish,[owned,false]),true);
  await db.exec('reset role');
  assert.equal(await query('select auth_user_id from public.admins where email=$1',[email(unbound)]),null,'a failed reset links nothing');
  assert.deepEqual((await audit(owned)).map(r=>r.action),['password_reset_started','password_reset_failed']);
  await db.query("insert into public.customer_accounts(user_id,phone,name) values($1,'0991000015','زبون لاحق')",[id(unbound)]);
 } finally {
  await db.close();
 }
});
