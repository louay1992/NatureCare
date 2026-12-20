const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,claims,id,seedAccount}=require('./database-fixture.cjs');

// The applications' database roles read console accounts and never write them; a refused write leaves every row as it was.
test('application roles hold no write privilege on console accounts, by table or by column',async ()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 const query=async (sql,args)=>Object.values((await db.query(sql,args)).rows[0]||{})[0];
 const email=n=>'grant'+n+'@example.test';
 try {
  await bootstrap(db);
  for(const n of [931,932])await seedAccount(db,email(n),id(n));
  await db.query('insert into public.subscription_owners(user_id) values($1)',[id(931)]);
  await db.query('insert into public.admins(email,name,perms,auth_user_id) values($1,$2,null,$3)',[email(932),'Full',id(932)]);
  for(const role of ['anon','authenticated']){
   for(const privilege of ['INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER'])
    assert.equal(await query('select has_table_privilege($1,$2,$3)',[role,'public.admins',privilege]),false,`${role} ${privilege}`);
   const columns=await db.query(`select column_name,privilege_type from information_schema.column_privileges
    where table_schema='public' and table_name='admins' and grantee=$1 and privilege_type<>'SELECT'`,[role]);
   assert.deepEqual(columns.rows,[],`${role} column privileges`);
  }
  assert.equal(await query("select has_table_privilege('authenticated','public.admins','SELECT')"),true,'console reads stay');
  const snapshot=async ()=>{await db.exec('reset role');return (await db.query('select * from public.admins order by email')).rows;};
  const before=await snapshot();
  for(const [n,aal] of [[932,'aal2'],[931,'aal1'],[931,'aal2']]){
   await db.exec('reset role; set role authenticated');
   await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email(n),id(n),{aal})]);
   for(const sql of ["update public.admins set perms='{}'","update public.admins set name='x'","delete from public.admins",
    "insert into public.admins(email) values('rogue@example.test')"])
    await assert.rejects(db.query(sql),/permission denied/,sql);
  }
  assert.deepEqual(await snapshot(),before,'every row is unchanged');
 } finally {
  await db.close();
 }
});

// The read-only policy that replaces admins_admin_all keeps the 20261219130000 optimisation: is_admin() runs once per
// statement, not once per console account it filters.
test('reading console accounts calls is_admin a fixed number of times, whatever the number of accounts',async ()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 const email=n=>'initplan'+n+'@example.test';
 try {
  await bootstrap(db);
  await seedAccount(db,email(941),id(941));
  await db.query('insert into public.admins(email,name,perms,auth_user_id) values($1,$2,null,$3)',[email(941),'Full',id(941)]);
  const {rows:[policy]}=await db.query(`select cmd,qual,with_check from pg_policies where schemaname='public' and tablename='admins'
   and policyname='admins_admin_read'`);
  assert.equal(policy.cmd,'SELECT');
  assert.equal(policy.with_check,null);
  assert.match(policy.qual,/^\(\s*SELECT\s+is_admin\(\)/i,'the helper is wrapped in a scalar subquery');
  const calls=async ()=>{
   await db.exec("set track_functions='all'");
   await db.exec('begin');
   await db.exec("set local plan_cache_mode='force_generic_plan'");
   await db.exec('set local role authenticated');
   await db.query("select set_config('request.jwt.claims',$1,true)",[claims(email(941),id(941),{aal:'aal2'})]);
   await db.exec('prepare probe as select * from public.admins');
   const count=async ()=>(await db.query("select coalesce(sum(calls),0)::int as n from pg_stat_xact_user_functions where funcname='is_admin'")).rows[0].n;
   await db.exec('execute probe');
   const first=await count();
   const {rows}=await db.query('execute probe');
   const second=await count();
   await db.exec('rollback');
   await db.exec('deallocate probe');
   return {rows:rows.length,calls:second-first};
  };
  // The administrator's own row is allowed by the self-read policy without calling is_admin(), so compare two sizes
  // where the other accounts are read through admins_admin_read.
  const bulk=async from=>{
   await db.exec('set session_replication_role=replica');
   await db.query(`insert into public.admins(email,name,perms) select 'bulk'||g||'@example.test','Bulk',array['console:orders:read']
    from generate_series($1::int,$1::int+299) g`,[from]);
   await db.exec('set session_replication_role=origin');
  };
  await bulk(1);
  const small=await calls();
  await bulk(301);
  const large=await calls();
  assert.equal(large.rows,small.rows+300,'the administrator still reads every console account');
  assert.equal(large.calls,small.calls,'is_admin calls must not grow with the accounts the policy filters');
  assert.ok(large.calls<=5,`is_admin called ${large.calls} times`);
 } finally {
  await db.close();
 }
});
