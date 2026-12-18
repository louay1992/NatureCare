const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,claims,id,seedAccount}=require('./database-fixture.cjs');

test('unassigned marketer directory filters on the server under the staff read grant',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 const one=async (sql,args)=>Object.values((await db.query(sql,args)).rows[0])[0];
 const email=n=>'directory'+n+'@example.test';
 const path='/rpc/admin_marketers_without_team';
 const as=async (n,endpoint=path,method='POST')=>{
  await db.exec('reset role; set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path',$2,false),set_config('request.method',$3,false)",
   [claims(email(n),id(n)),endpoint,method]);
 };
 const page=(search=null,limit=50,offset=0)=>one('select public.admin_marketers_without_team($1,$2,$3)',[search,limit,offset]);
 try{
  await bootstrap(db);
  for(const n of [1,2,3,4,11,12,13,14,15,16,17])await seedAccount(db,email(n),id(n));
  for(const [n,grants] of [[1,null],[2,['console:staff:read']],[3,['console:teams:write']],[4,['console:staff:write']]]){
   await db.query('insert into public.admins(email,auth_user_id,perms) values($1,$2,$3)',[email(n),id(n),grants]);
  }
  await db.query("insert into public.delivery_provinces(id,name) values($1,'Province')",[id(31)]);
  await db.query("insert into public.sales_teams(id,name,join_code,default_margin,active) values($1,'Inactive','DATA01',5,false)",[id(32)]);
  for(const n of [11,12,13,14,15,16,17]){
   await db.query(`insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id)
    values($1,$2,$3,'marketer',$4,$5,$6)`,[id(n),id(100+n),id(1),n===13?'B':'A','09334000'+n,id(31)]);
  }
  for(const [n,status] of [[14,'pending'],[15,'approved'],[16,'rejected'],[17,'suspended']]){
   await db.query(`insert into public.marketer_memberships(auth_user_id,team_id,name,phone,province_id,status)
    values($1,$2,'A',$3,$4,$5)`,[id(n),id(32),'09334000'+n,id(31),status]);
  }

  await t.test('matches the canonical directory, paginates equal names, returns global counts and filtered totals',async()=>{
   await as(1,'');
   const all=await one("select public.admin_user_directory('marketer',null,100,0)");
   const expected=all.rows.filter(row=>row.status==='no_team');
   assert.deepEqual(expected.map(row=>row.id),[id(11),id(12),id(13)]);
   const first=await page(null,2,-1),second=await page(null,2,2);
   assert.deepEqual([...first.rows,...second.rows],expected);
   assert.deepEqual(first.counts,all.counts);
   assert.equal(first.offset,0);assert.equal(second.offset,2);assert.equal(second.total,3);
   assert.deepEqual((await page(null,1000,3)).rows,[]);
   assert.equal((await page(null,1000)).limit,100);
   assert.equal((await page(null,0)).limit,1);
   assert.equal((await page(' a ')).total,2);
   assert.equal((await page('0933400012')).rows[0].id,id(12));
   assert.equal((await page('%')).total,0);
   assert.equal((await page('_')).total,0);
  });

  await t.test('admits only authorized staff readers and writers on this RPC',async()=>{
   for(const n of [2,4]){
    await as(n);
    assert.equal((await page()).total,3);
    assert.equal(await one('select public.is_admin()'),false);
   }
   for(const args of [[3],[11],[2,''],[2,'/rpc/admin_user_directory'],[2,path,'DELETE']]){
    await as(...args);
    await assert.rejects(page(),{code:'PT403'});
   }
   await db.exec('reset role; set role anon');
   await assert.rejects(page(),{code:'42501'});
  });

  await t.test('a newly pending membership removes the account even with a stale saved filter',async()=>{
   await db.exec('reset role');
   await db.query(`insert into public.marketer_memberships(auth_user_id,team_id,name,phone,province_id,status)
    values($1,$2,'B','0933400013',$3,'pending')`,[id(13),id(32),id(31)]);
   await as(2);
   assert.equal((await page()).total,2);
   assert.equal((await page('0933400013')).total,0);
  });
 }finally{await db.close();}
});
