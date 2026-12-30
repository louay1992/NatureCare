// Whose lines of the activity log an account reads (20261231105500_audit_log_scope.sql).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {consolePeople,uid,email}=require('./support/console-people.cjs');
const {seedAccount}=require('./database-fixture.cjs');

test('an account that is no full administrator reads the kinds of its own sections',async t=>{
 const {db,raw,call}=await consolePeople();t.after(()=>db.close());
 const grants=['console:activity:read','console:activity:write','console:catalogue:read'];
 await seedAccount(db,email('log'),uid('log'));
 await db.query('insert into admins(email,auth_user_id,name,perms) values($1,$2,$3,$4)',[email('log'),uid('log'),'log',grants]);
 await db.exec('delete from commerce_audit_log');
 for(const kind of ['products','user_captain','a_kind_no_section_has'])
  await raw("insert into commerce_audit_log(entity_kind,entity_id,action,after_data) values($1,'1','INSERT','{}')",[kind]);
 const kinds=async who=>(await call(who,'admin_audit')).rows.map(r=>r.kind).sort();
 assert.equal((await kinds('full')).length,3);
 assert.deepEqual(await kinds('log'),['products']);
 // The owner of the subscription is a full administrator, whatever sections their own row names.
 await db.query('insert into subscription_owners(user_id) values($1)',[uid('log')]);
 assert.equal((await kinds('log')).length,3);
});
