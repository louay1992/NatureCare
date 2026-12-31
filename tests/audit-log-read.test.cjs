// 20261225120000_audit_log_read.sql: the console's activity log asks who is calling once, not once for every line of it.
// The function it replaces is kept beside it, and both answer the same questions for every kind of administrator.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap,claims,id,seedAccount}=require('./database-fixture.cjs');

const SIG='public.admin_audit(jsonb,integer,integer)';
const ROLLBACK=path.join(__dirname,'../docs/verification/20261225120000-rollback.sql');

test('the activity log answers as before and checks the caller once',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const facts=async()=>(await db.query(`select p.prosrc,p.provolatile,p.prosecdef,p.proconfig::text config,p.proacl::text acl,p.proowner::regrole::text "owner",
  pg_get_function_arguments(p.oid) args,pg_get_function_result(p.oid) result from pg_proc p where p.oid=$1::regprocedure`,[SIG])).rows[0];
 let was;
 try{
  await bootstrap(db,{beforeMigration:async file=>{
   if(!/_audit_log_read\.sql$/.test(file))return;
   was=await facts();
   await db.exec('create schema old_audit;grant usage on schema old_audit to authenticated');
   await db.exec((await one('select pg_get_functiondef($1::regprocedure)',[SIG])).replace('FUNCTION public.admin_audit(','FUNCTION old_audit.admin_audit('));
  }});
  assert.ok(was,'the migration is in the chain');

  await t.test('only the body changes: arguments, result, rights, owner and settings stay',async()=>{
   const {prosrc,...is}=await facts(),{prosrc:old,...before}=was;
   assert.deepEqual(is,before);assert.notEqual(prosrc,old);
  });

  // One administrator of each kind, and the people whose names stand in the log.
  const people={owner:901,full:902,unnamed:903,activity:904,catalogue:905,orders:906,mixed:907,captain:908,plain:909},gone=id(999);
  for(const [name,n] of Object.entries(people))await seedAccount(db,`${name}@audit.test`,id(n));
  await db.query('insert into subscription_owners(user_id) values($1)',[id(people.owner)]);
  const grants={full:null,unnamed:null,activity:['console:activity:read'],catalogue:['console:activity:read','console:catalogue:read'],
   orders:['console:orders:write'],mixed:['console:activity:read','console:teams:write','console:staff:read','console:settings:read']};
  await db.exec('set session_replication_role=replica');
  for(const [name,perms] of Object.entries(grants))
   await db.query('insert into admins(email,auth_user_id,perms,name) values($1,$2,$3,$4)',[`${name}@audit.test`,id(people[name]),perms,name==='unnamed'?'':`Admin ${name}`]);
  await db.query("update auth.users set raw_user_meta_data='{\"name\":\"Captain 100%_x\"}' where id=$1",[id(people.captain)]);
  await db.exec('delete from commerce_audit_log');
  const actors=[null,null,null,id(people.full),id(people.unnamed),id(people.captain),id(people.plain),gone];
  const kinds=['products','product_media','marketer_memberships','sales_teams','commerce_settings','user_captain','order_captain','delivery_areas','a_kind_no_section_has'];
  await db.query(`insert into commerce_audit_log(actor_id,entity_kind,entity_id,action,before_data,after_data,created_at)
   select ($1::uuid[])[1+g%8],($2::text[])[1+g%9],g::text,(array['INSERT','UPDATE','DELETE'])[1+(g/9)%3],
    case when (g/9)%3=0 then null when g%5=0 then jsonb_build_object('name','Old '||g,'a',1,'updated_at',g) else jsonb_build_object('a',1,'b',g,'status_at',g) end,
    case when (g/9)%3=2 then null when g%4=0 then jsonb_build_object('customer_name','زبونة '||g,'a',2) when g%7=0 then jsonb_build_object('a',1) else jsonb_build_object('name','Item_'||g||'%','a',g%2,'b',g+1,'updated_at',g+1) end,
    timestamptz '2026-12-01 20:30+00'+(g/3)*interval '37 minutes' from generate_series(1,300) g`,[actors,kinds]);
  await db.exec('set session_replication_role=origin');

  const as=async name=>{
   await db.exec('reset role;set role authenticated');
   await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path','/rpc/admin_audit',false),set_config('request.method','POST',false)",[claims(`${name}@audit.test`,id(people[name]))]);
  };
  const answer=async(schema,[filters,limit,offset])=>{
   try{return {ok:await one(`select ${schema}.admin_audit($1::jsonb,$2,$3)`,[filters===null?null:JSON.stringify(filters),limit,offset])};}
   catch(e){return {code:e.code,message:e.message};}
  };
  const questions=[
   ...[null,{},{kind:'products'},{kind:'commerce_settings'},{kind:'nothing'},{action:'UPDATE'},{kind:'sales_teams',action:'DELETE'},
    {from:'2026-12-05'},{to:'2026-12-05'},{from:'2026-12-02',to:'2026-12-02'},{from:'2027-01-01'},{kind:'',action:'',from:'',to:'',search:'  '},
    {search:'item_1'},{search:'زبونة 1'},{search:'OLD'},{search:'%'},{search:'_'},{search:'\\'},{search:'النظام'},{search:'admin full'},{search:'unnamed@'},
    {search:'captain 100%_x'},{search:'plain@audit'},{search:'مستخدم'},{search:'no such words'},{search:'نظام',kind:'products',action:'UPDATE',from:'2026-12-03',to:'2026-12-20'},
    {from:'x'},{to:'2026-1-1'},{from:'2026-13-45'}].map(f=>[f,50,0]),
   [{},5,0],[{},5,5],[{},100,250],[{},100,5000],[{},0,-3],[{},5000,0],[{},null,null],[{search:'item'},7,14],
  ];

  await t.test('every filter and page, for every kind of administrator',async()=>{
   const seen={};
   for(const name of Object.keys(people)){
    await as(name);
    for(const q of questions){
     const before=await answer('old_audit',q),now=await answer('public',q);
     assert.deepEqual(now,before,`${name} ${JSON.stringify(q)}`);
     if(q===questions[1])seen[name]=before.ok?.total??before.message;
     if(before.ok&&q[0]?.search&&!['no such words','\\'].includes(q[0].search)&&name==='full')assert.ok(before.ok.total>0,`the search «${q[0].search}» has something to find`);
    }
   }
   // The seed tells the kinds apart, so the comparison is not of equal answers.
   assert.equal(seen.full,300);assert.equal(seen.unnamed,300);assert.equal(seen.activity,0);
   assert.ok(seen.catalogue>0&&seen.mixed>seen.catalogue&&seen.mixed<300);
   for(const name of ['orders','captain','plain'])assert.match(String(seen[name]),/الإدارة/);
  });

  await t.test('the caller is checked a fixed number of times, however long the log is',async()=>{
   // Every check is counted (console_full_admin took the place of console_scoped with 20261231105500), and the counting ones
   // stay stable as the real ones are: a volatile one would keep the planner from moving a check down to every line, and
   // hide exactly that.
   const checks=[['naturecare_private','console_scoped','',''],['naturecare_private','console_full_admin','',''],['public','console_can_access','p_section text,p_write boolean default false','p_section,p_write']];
   await db.exec('reset role;create sequence old_audit.asked;grant usage on sequence old_audit.asked to authenticated');
   for(const [schema,name,args,pass] of checks)await db.exec(`alter function ${schema}.${name}(${args.replace(' default false','')}) rename to ${name}_real;
    create function ${schema}.${name}(${args}) returns boolean language plpgsql stable security definer set search_path='' as
     $$begin perform pg_catalog.nextval('old_audit.asked');return ${schema}.${name}_real(${pass});end $$;
    grant execute on function ${schema}.${name}(${args.replace(' default false','')}) to authenticated;`);
   const asked=async(schema,name,filters)=>{
    await db.exec("reset role;select setval('old_audit.asked',1,false)");await as(name);
    assert.ok((await answer(schema,[filters,50,0])).ok);await db.exec('reset role');
    return await one('select case when is_called then last_value else 0 end::integer from old_audit.asked');
   };
   for(const name of ['full','catalogue'])for(const filters of [{},{search:'item'}]){
    assert.ok(await asked('old_audit',name,filters)>=300,'the count sees the old way');
    const n=await asked('public',name,filters);
    assert.ok(n<=kinds.length+5,`${name} ${JSON.stringify(filters)}: ${n} checks for ${kinds.length} kinds`);
   }
   for(const [schema,name,args] of checks)await db.exec(`drop function ${schema}.${name}(${args.replace(' default false','')});alter function ${schema}.${name}_real(${args.replace(' default false','')}) rename to ${name}`);
  });

  await t.test('anon stays out, and the rollback restores the earlier function',async()=>{
   await db.exec('reset role;set role anon');
   await assert.rejects(one("select public.admin_audit('{}')"),{code:'42501'});
   await db.exec('reset role');
   await db.exec(fs.readFileSync(ROLLBACK,'utf8'));
   assert.deepEqual(await facts(),was);
  });
 }finally{await db.close();}
});
