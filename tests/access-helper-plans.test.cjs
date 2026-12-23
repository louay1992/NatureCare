// 20261224011000_access_helper_plans.sql rewrites the functions that decide who is calling so that their plans are kept.
// They must decide exactly as before. The old ones are copied into a schema of their own just before the migration runs,
// calling each other there, and both sets are asked the same questions for every kind of session and state of the project.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedSession}=require('./database-fixture.cjs');

const HELPERS={
 public:['is_telecom_session()','current_business_auth_id()','subscription_is_current()','subscription_has_started()','owner_runtime_available()',
  'is_customer_session()','is_subscription_owner()','my_captain_id()','console_can_access(text,boolean)','is_admin()','has_perm(text)','my_access()'],
 naturecare_private:['otp_test_active(uuid)','otp_sales_phone(uuid)','is_customer_user(uuid)','sales_actor()','member_id()','supervisor_storefront_user()',
  'console_full_admin()','console_rpc_allowed()'],
};
const all=Object.entries(HELPERS).flatMap(([schema,list])=>list.map(sig=>({schema,sig,name:sig.slice(0,sig.indexOf('('))})));
const definition=async(db,schema,sig)=>(await db.query(`select pg_get_functiondef(p.oid) def,l.lanname,p.provolatile,p.prosecdef,p.proconfig::text config,p.proacl::text acl,p.proowner::regrole::text "owner",
  pg_get_function_result(p.oid) result,pg_get_function_arguments(p.oid) args from pg_proc p join pg_language l on l.oid=p.prolang where p.oid=$1::regprocedure`,[`${schema}.${sig}`])).rows[0];

test('the access helpers with kept plans decide exactly as the ones they replace',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const before=new Map();
 const u=n=>id(500+n);
 try{
  await bootstrap(db,{beforeMigration:async file=>{
   if(!/_access_helper_plans\.sql$/.test(file))return;
   await db.exec('create schema old_access');
   for(const f of all)before.set(f.sig,await definition(db,f.schema,f.sig));
   const old=text=>all.reduce((s,f)=>s.replaceAll(`${f.schema}.${f.name}(`,`old_access.${f.name}(`),text);
   await db.exec('set check_function_bodies=off');for(const f of all)await db.exec(old(before.get(f.sig).def));await db.exec('set check_function_bodies=on');
  }});
  assert.equal(before.size,all.length,'the migration that keeps the plans is in the chain');

  await t.test('only the language changes: arguments, result, rights, owner and settings stay',async()=>{
   for(const f of all){
    const was=before.get(f.sig),is=await definition(db,f.schema,f.sig);
    assert.equal(was.lanname,'sql');assert.equal(is.lanname,'plpgsql',f.sig);
    for(const k of ['provolatile','prosecdef','config','acl','owner','result','args'])assert.deepEqual(is[k],was[k],`${f.sig} ${k}`);
   }
  });

  // One person of each kind. `s` is the session: by default a verified one of the same id.
  const people=['owner','full','limited','stranger','captain','idleCaptain','marketer','pendingMarketer','closedTeam','idleMarketer','supervisor','manager','sellingManager','deputy','customer','telecomByUser','telecomByEmail','unverified','testWindow','staffAdmin'];
  const uid=Object.fromEntries(people.map((p,i)=>[p,u(i+1)]));
  await db.exec('set session_replication_role=replica');
  for(const p of people){
   await db.query("insert into auth.users(id,email,email_confirmed_at,encrypted_password) values($1,$2,now(),'x')",[uid[p],`${p}@Access.test`]);
   if(p==='unverified'||p==='testWindow')await db.query('insert into auth.sessions(id,user_id) values($1,$2)',[uid[p],uid[p]]);else await seedSession(db,uid[p]);
  }
  await db.exec(`
   insert into subscription_owners(user_id,active) values('${uid.owner}',true);
   insert into project_subscription(id,starts_on,valid_until,renewal_amount,currency) values(true,'2026-01-01','2030-01-01',0,'USD') on conflict(id) do update set starts_on='2026-01-01',valid_until='2030-01-01';
   insert into admins(email,auth_user_id,perms) values('full@access.test','${uid.full}',null),('limited@access.test','${uid.limited}',array['view_orders','console:orders:read','console:stock:write']),('staff@access.test','${uid.staffAdmin}',null);
   insert into captains(id,name,auth_user_id,active,delivery_fee) values('${id(601)}','C','${uid.captain}',true,1),('${id(602)}','D','${uid.idleCaptain}',false,1);
   insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin,team_no,active) overriding system value values('${id(611)}','A','ACCESS001','${uid.supervisor}',5,901,true),('${id(612)}','B','ACCESS002',null,5,902,false),('${id(613)}','C','ACCESS003','${uid.sellingManager}',5,903,true);
   insert into marketers(id,name,phone,active) values('${id(621)}','m1','0900000001',true),('${id(622)}','m2','0900000002',true),('${id(623)}','m3','0900000003',true),('${id(624)}','m4','0900000004',false),('${id(625)}','m5','0900000005',true);
   insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status,marketer_id) values
    ('${id(631)}','${uid.marketer}','${id(611)}','m1','0900000001','${id(699)}','approved','${id(621)}'),
    ('${id(632)}','${uid.pendingMarketer}','${id(611)}','m2','0900000002','${id(699)}','pending','${id(622)}'),
    ('${id(633)}','${uid.closedTeam}','${id(612)}','m3','0900000003','${id(699)}','approved','${id(623)}'),
    ('${id(634)}','${uid.idleMarketer}','${id(611)}','m4','0900000004','${id(699)}','approved','${id(624)}'),
    ('${id(635)}','${uid.unverified}','${id(611)}','m5','0900000005','${id(699)}','approved','${id(625)}');
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
    ${[['marketer','marketer'],['pendingMarketer','marketer'],['closedTeam','marketer'],['idleMarketer','marketer'],['unverified','marketer'],['testWindow','marketer'],['supervisor','supervisor'],['manager','manager'],['sellingManager','manager'],['deputy','deputy'],['staffAdmin','marketer']]
     .map(([p,role],i)=>`('${uid[p]}','${id(640+i)}','${uid.full}','${role}','${p}','09110006${10+i}')`).join(',')};
   insert into naturecare_private.sales_profiles(user_id,assigned_by) values('${uid.sellingManager}','${uid.full}');
   insert into customer_accounts(user_id,phone,name) values('${uid.customer}','0933000001','customer');
   insert into naturecare_private.telecom_members(provider_id,user_id,email,name,status,invited_by,expires_at) values('${id(691)}','${uid.telecomByUser}','other@access.test','telecom one','active','${uid.owner}',now()+interval '1 day'),
    ('${id(691)}',null,'telecombyemail@access.test','telecom two','failed','${uid.owner}',now()+interval '1 day');`);
  await db.exec(`insert into naturecare_private.otp_test_window(singleton,revision) values(true,1) on conflict do nothing;
   update naturecare_private.otp_test_window set window_id='${id(695)}',device_tag='test',pin_hash='x',actor='${uid.owner}',ends_at=now()+interval '1 hour' where singleton;
   insert into naturecare_private.otp_verified_sessions(session_id,user_id,test_window) values('${uid.testWindow}','${uid.testWindow}','${id(695)}');
   set session_replication_role=origin;`);

  // Each question, as a set of columns: old and new side by side in one statement, under the same settings.
  const calls=[...all.filter(f=>f.sig.endsWith('()')).map(f=>[f,'']),
   ...['orders','stock','home','nothing'].flatMap(s=>['false','true','null'].map(w=>[{schema:'public',name:'console_can_access'},`'${s}',${w}`])),
   ...['view_orders','console:orders:read','x'].map(p=>[{schema:'public',name:'has_perm'},`'${p}'`]),[{schema:'public',name:'has_perm'},'null'],
   ...people.flatMap(p=>[[{schema:'naturecare_private',name:'otp_sales_phone'},`'${uid[p]}'`],[{schema:'naturecare_private',name:'is_customer_user'},`'${uid[p]}'`]]),
   [{schema:'naturecare_private',name:'otp_sales_phone'},'null'],[{schema:'naturecare_private',name:'is_customer_user'},'null'],
   [{schema:'naturecare_private',name:'otp_test_active'},`'${id(695)}'`],[{schema:'naturecare_private',name:'otp_test_active'},`'${id(696)}'`]];
  const sql=schemaOf=>'select jsonb_build_array('+calls.map(([f,a])=>`to_jsonb(${schemaOf(f)}.${f.name}(${a}))`).join(',')+') r';
  const half=calls.length>90?calls.length:0;assert.equal(half,0,'one statement holds every question');
  const oldSql=sql(()=>'old_access'),newSql=sql(f=>f.schema);
  const seen=new Map();
  const compare=async(who,label,settings={})=>{
   const options={...settings};const jwt=who===null?'':claims(`${who}@Access.test`,uid[who],options);
   await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path',$2,false),set_config('request.method',$3,false),set_config('naturecare.team_view',$4,false)",
    [jwt,settings.path||'',settings.method||'POST',settings.team||'']);
   const was=(await db.query(oldSql)).rows[0].r,is=(await db.query(newSql)).rows[0].r;
   calls.forEach(([f,a],i)=>{assert.deepEqual(is[i],was[i],`${label}: ${f.name}(${a}) for ${who}`);const k=`${f.name}(${a})`;(seen.get(k)||seen.set(k,new Set()).get(k)).add(JSON.stringify(is[i]));});
  };
  const everyone=async(label,settings)=>{await compare(null,label,settings);for(const p of people)await compare(p,label,settings);};

  await t.test('every kind of account, on its own session and on somebody else\'s',async()=>{
   await everyone('own session');
   await everyone('no such session',{session:id(698)});
   await everyone('another person\'s session',{session:uid.full});
   for(const [path,method] of [['/rpc/admin_order_directory','POST'],['/rpc/admin_order_directory','PATCH'],['/rpc/nothing','GET']])await everyone(`path ${method} ${path}`,{path,method});
   for(const p of ['supervisor','marketer','manager','sellingManager','full'])await compare(p,'a supervisor looks at a member',{team:id(631)});
  });
  await t.test('closed doors: expired session, subscription, maintenance, sign-in cut-off, test window',async()=>{
   const during=async(label,set,undo)=>{await db.exec(`set session_replication_role=replica;${set};set session_replication_role=origin`);await everyone(label);await db.exec(`set session_replication_role=replica;${undo};set session_replication_role=origin`);};
   await during('session over',"update auth.sessions set not_after=now()-interval '1 minute' where true",'update auth.sessions set not_after=null where true');
   await during('session ends later',"update auth.sessions set not_after=now()+interval '1 day' where true",'update auth.sessions set not_after=null where true');
   await during('subscription over',"update project_subscription set valid_until='2026-01-02' where id","update project_subscription set valid_until='2030-01-01' where id");
   await during('subscription not started',"update project_subscription set starts_on='2029-01-01' where id","update project_subscription set starts_on='2026-01-01' where id");
   await during('maintenance','update owner_private.runtime_state set maintenance=true where id','update owner_private.runtime_state set maintenance=false where id');
   await during('everyone must sign in again',"update owner_private.runtime_state set session_cutoff=now()+interval '1 hour' where id",'update owner_private.runtime_state set session_cutoff=null where id');
   await during('a cut-off already passed',"update owner_private.runtime_state set session_cutoff=now()-interval '1 day' where id",'update owner_private.runtime_state set session_cutoff=null where id');
   await during('test window over',"update naturecare_private.otp_test_window set ends_at=now()-interval '1 minute' where singleton","update naturecare_private.otp_test_window set ends_at=now()+interval '1 hour' where singleton");
   await during('owner switched off','update subscription_owners set active=false where true','update subscription_owners set active=true where true');
  });
  await t.test('the questions told the sessions apart',()=>{
   for(const [k,least] of [['current_business_auth_id()',12],['is_admin()',2],['my_captain_id()',2],['member_id()',2],['sales_actor()',8],['is_telecom_session()',2],['is_customer_session()',2],
    ['console_rpc_allowed()',2],['console_full_admin()',2],['my_access()',4],["has_perm('view_orders')",2],["console_can_access('orders',false)",2],["console_can_access('stock',true)",2],
    ['owner_runtime_available()',2],['subscription_is_current()',2],['subscription_has_started()',2],['is_subscription_owner()',2],['supervisor_storefront_user()',2]])
    assert.ok((seen.get(k)?.size??0)>=least,`${k} gave only ${seen.get(k)?.size} different answers`);
  });
  await t.test('nobody gained the right to call the private ones',async()=>{
   for(const f of all.filter(f=>f.schema==='naturecare_private'))for(const role of ['anon','authenticated'])
    assert.equal((await db.query('select has_function_privilege($1,$2,$3) r',[role,`${f.schema}.${f.sig}`,'execute'])).rows[0].r,false,`${role} ${f.sig}`);
  });
 }finally{await db.close();}
});
