const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,claims,id,seedAccount}=require('./database-fixture.cjs');

// One administrative operation leaves rows that share a correlation id, name the real actor and the channel it came
// through, hold only the changed account fields, and cannot be read or rewritten through the applications' roles.
test('console account changes are audited once per operation, minimally and immutably',async ()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 const query=async (sql,args)=>Object.values((await db.query(sql,args)).rows[0]||{})[0];
 const email=n=>'audit'+n+'@example.test';
 const owner=941,staff=942;
 try {
  await bootstrap(db);
  for(const n of [owner,staff])await seedAccount(db,email(n),id(n));
  await db.query('insert into public.subscription_owners(user_id) values($1)',[id(owner)]);
  await db.query('insert into public.admins(email,name,perms,auth_user_id) values($1,$2,$3,$4)',[email(staff),'Staff',['console:orders:read'],id(staff)]);
  const seeded=(await db.query('select coalesce(array_agg(id),$1::uuid[]) ids from owner_private.admin_audit',[[]])).rows[0].ids;
  await db.exec('reset role; set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email(owner),id(owner))]);
  await query('select owner_save_console_permissions($1,$2,$3,$4)',[email(staff),'custom',['console:orders:write'],['console:orders:read']]);
  await db.exec('reset role');
  const rows=(await db.query("select action,actor_id,channel,correlation_id,old_value,new_value from owner_private.admin_audit where not id=any($1) order by action",[seeded])).rows;
  assert.deepEqual(rows.map(r=>r.action),['admin_row_updated','console_permissions_changed']);
  assert.ok(rows[0].correlation_id,'a correlation id');
  assert.equal(rows[0].correlation_id,rows[1].correlation_id,'one operation, one correlation id');
  for(const row of rows){assert.equal(row.actor_id,id(owner));assert.equal(row.channel,'session');}
  assert.deepEqual(rows[0].old_value,{perms:['console:orders:read']},'only the changed field');
  assert.deepEqual(rows[0].new_value,{perms:['console:orders:write']});
  await db.exec("update public.admins set name='Renamed by maintenance' where email='"+email(staff)+"'");
  const maintenance=(await db.query("select actor_id,channel,correlation_id,new_value from owner_private.admin_audit where new_value ? 'name' and not id=any($1)",[seeded])).rows;
  assert.equal(maintenance.length,1);
  assert.equal(maintenance[0].actor_id,null);
  assert.equal(maintenance[0].channel,'database');
  assert.notEqual(maintenance[0].correlation_id,rows[0].correlation_id,'another operation');
  await db.exec('reset role; set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email(owner),id(owner))]);
  await assert.rejects(db.query('select count(*) from owner_private.admin_audit'),/permission denied/,'not even the owner reads the table directly');
  await db.exec('reset role; set role service_role');
  for(const sql of ["update owner_private.admin_audit set action='x'",'delete from owner_private.admin_audit','truncate owner_private.admin_audit',
   "insert into owner_private.admin_audit(action,email) values('forged','x@example.test')"])
   await assert.rejects(db.query(sql),/permission denied/,sql);
  await db.exec('reset role');
  await assert.rejects(db.query("update owner_private.admin_audit set email='forged@example.test'"),/سجل التدقيق/);
  await assert.rejects(db.query('delete from owner_private.admin_audit'),/سجل التدقيق/);
  await db.query("update owner_private.admin_audit set status='complete',finished_at=now()");
 } finally {
  await db.close();
 }
});
