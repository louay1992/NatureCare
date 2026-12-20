/* Row-level security must evaluate its helper functions (is_admin, my_captain_id, my_warehouse_id, my_access,
   current_business_auth_id…) once per statement, not once per row, and the change that does so must not alter who may
   read or write what. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap,claims,id,seedAccount,userId}=require('./database-fixture.cjs');

const MIGRATION='20261219130000_rls_helper_initplan.sql';
const migrationsDir=path.join(__dirname,'..','supabase','migrations');
const TABLES=['admins','captain_payments','captains','carrier_payments','carriers','customers','marketer_payments','marketers',
 'notifications','order_events','order_item_capital','order_items','orders','price_requests','products','settings',
 'shipment_events','stock','stock_invoice_items','stock_invoices','stock_movements','warehouses'];

// Every call of a function without arguments in a policy expression, unless it is the whole body of a scalar subquery
// (pg_policies prints `( SELECT fn() AS fn)` or `( SELECT (fn() ->> 'x'))` for the wrapped form).
function unwrappedCalls(expression){
 const found=[];
 const re=/([a-z_][a-z0-9_]*(?:\.[a-z_][a-z0-9_]*)?)\(\)/g;
 let m;
 while((m=re.exec(expression))){
  if(/\(\s*SELECT\s+\(?\s*$/i.test(expression.slice(0,m.index)))continue;
  found.push(m[1]);
 }
 return found;
}

async function freshDatabase(files){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 await bootstrap(db,{migrationFiles:files});
 return db;
}

test('no row-level security policy calls an argument-free helper once per row',async()=>{
 const db=await freshDatabase();
 try{
  const {rows}=await db.query(`select schemaname||'.'||tablename||'.'||policyname as name,coalesce(qual,'') as qual,
   coalesce(with_check,'') as with_check from pg_policies order by 1`);
  assert.ok(rows.length>200,'the whole chain must be built');
  const wrapped=rows.filter(r=>/\(\s*SELECT\s+\(?\s*[a-z_]+\(\)/i.test(r.qual+r.with_check));
  assert.ok(wrapped.length>0,'the scanner must recognise the wrapped form already used by the chain');
  const offenders=rows.flatMap(r=>[...unwrappedCalls(r.qual),...unwrappedCalls(r.with_check)].map(fn=>`${r.name}: ${fn}()`));
  assert.deepEqual(offenders,[],'wrap these calls as (select public.fn())');
 }finally{await db.close();}
});

const W1=id(9101),W2=id(9102),P1=id(9111),P2=id(9112),P3=id(9113),CA=id(9121),CB=id(9122),CC=id(9123);
const O1=id(9131),O2=id(9132),O3=id(9133),I1=id(9141),I2=id(9142),I3=id(9143);
const people={
 admin:'rls-admin@example.test',staff:'rls-staff@example.test',owner:'rls-owner@example.test',
 captainA:'rls-captain-a@example.test',captainB:'rls-captain-b@example.test',captainC:'rls-captain-c@example.test',
 marketer:'rls-marketer@example.test',customer:'rls-customer@example.test',outsider:'rls-outsider@example.test',
};

// Rows for every table the policies guard, written below the policies (as the database owner, triggers off) so each
// role has something it may and something it may not see.
async function seed(db){
 for(const email of Object.values(people))await seedAccount(db,email);
 const u=key=>userId(people[key]);
 await db.query('insert into subscription_owners(user_id) values($1)',[u('owner')]);
 await db.exec('set session_replication_role=replica');
 await db.query('insert into admins(email,auth_user_id) values($1,$2)',[people.admin,u('admin')]);
 await db.query("insert into admins(email,auth_user_id,perms) values($1,$2,array['console:orders:read'])",[people.staff,u('staff')]);
 await db.query(`insert into warehouses(id,name) values($1,'RLS W1'),($2,'RLS W2')`,[W1,W2]);
 await db.query(`insert into captains(id,name,email,auth_user_id,warehouse_id,active) values
  ($1,'RLS A',$4,$7,$10,true),($2,'RLS B',$5,$8,$11,true),($3,'RLS C',$6,$9,$10,false)`,
  [CA,CB,CC,people.captainA,people.captainB,people.captainC,u('captainA'),u('captainB'),u('captainC'),W1,W2]);
 await db.query(`insert into products(id,name,price) values($1,'RLS P1',100),($2,'RLS P2',200),($3,'RLS P3',300)`,[P1,P2,P3]);
 await db.query('insert into stock(warehouse_id,product_id) values($1,$3),($1,$4),($2,$3)',[W1,W2,P1,P2]);
 await db.query(`insert into stock_movements(warehouse_id,product_id,qty,kind) values($1,$3,5,'invoice'),($2,$3,4,'invoice')`,[W1,W2,P1]);
 await db.query('insert into stock_invoices(id,warehouse_id,invoice_no) overriding system value values($1,$3,880001),($2,$4,880002)',[id(9151),id(9152),W1,W2]);
 await db.query('insert into stock_invoice_items(invoice_id,product_id,qty) values($1,$3,2),($2,$3,3)',[id(9151),id(9152),P1]);
 await db.query(`insert into orders(id,order_no,customer_name,customer_phone,captain_id) overriding system value values
  ($1,770001,'RLS one','0999000001',$4),($2,770002,'RLS two','0999000002',$5),($3,770003,'RLS three','0999000003',null)`,
  [O1,O2,O3,CA,CB]);
 await db.query(`insert into order_items(id,order_id,product_id,qty,unit_price,list_price) values
  ($1,$4,$7,1,100,100),($2,$5,$7,2,100,100),($3,$6,$8,1,200,200)`,[I1,I2,I3,O1,O2,O3,P1,P2]);
 await db.query('insert into order_item_capital(item_id) values($1),($2)',[I1,I2]);
 await db.query(`insert into order_events(order_id,status) values($1,'new'),($2,'new'),($3,'new')`,[O1,O2,O3]);
 await db.query(`insert into price_requests(order_id,reason,captain_id) values($1,'rls a',$3),($2,'rls b',$4)`,[O1,O2,CA,CB]);
 await db.query(`insert into shipment_events(order_id,ship_status) values($1,'sent'),($2,'sent')`,[O1,O2]);
 await db.query(`insert into notifications(audience,kind,title,captain_id) values
  ('admin','rls','admin one',null),('admin','rls','admin two',null),
  ('captain','rls','captain a',$1),('captain','rls','captain a two',$1),('captain','rls','captain b',$2)`,[CA,CB]);
 await db.query('insert into captain_payments(captain_id,amount) values($1,10),($2,20)',[CA,CB]);
 await db.query(`insert into carriers(id,name) values($1,'RLS carrier')`,[id(9161)]);
 await db.query('insert into carrier_payments(carrier_id,amount) values($1,5)',[id(9161)]);
 await db.query(`insert into customers(phone) values('0999000009')`);
 await db.query(`insert into marketers(id,name) values($1,'RLS marketer')`,[id(9171)]);
 await db.query('insert into marketer_payments(marketer_id,amount) values($1,7)',[id(9171)]);
 await db.query(`insert into settings(key,value) values('rls_probe_setting','1'),('usd_exchange_rate','15000') on conflict (key) do nothing`);
 await db.query(`insert into marketer_memberships(team_id,name,phone,province_id,auth_user_id) values($1,'RLS member','0999000010',$2,$3)`,
  [id(9181),id(9182),u('marketer')]);
 await db.query(`insert into customer_accounts(user_id,phone,name,status) values($1,'0999000011','RLS customer','active')`,[u('customer')]);
 await db.exec('set session_replication_role=origin');
}

const PERSONAS=[
 {name:'anon',role:'anon'},
 {name:'outsider',email:people.outsider},
 {name:'admin',email:people.admin},
 {name:'staff-plain',email:people.staff},
 {name:'staff-console-rpc',email:people.staff,path:'/rpc/admin_order_directory',method:'POST'},
 {name:'owner',email:people.owner},
 {name:'captainA',email:people.captainA},
 {name:'captainB',email:people.captainB},
 {name:'captainC-inactive',email:people.captainC},
 {name:'marketer',email:people.marketer},
 {name:'customer',email:people.customer},
];

// Changes applied, inside a transaction that is rolled back, before every persona is tried.
const STATES=[
 {name:'normal',apply:async()=>{}},
 {name:'revoked',apply:async db=>{
  await db.query('delete from auth.sessions where user_id=$1',[userId(people.admin)]);
  await db.query("update admins set perms=array['console:catalogue:read'] where email=$1",[people.staff]);
  await db.query('update captains set active=false where id=$1',[CA]);
  await db.query('delete from customer_accounts');
 }},
 {name:'maintenance',apply:async db=>{await db.query('update owner_private.runtime_state set maintenance=true where id');}},
 {name:'expired-subscription',apply:async db=>{
  await db.query(`insert into project_subscription(id,plan_code,starts_on,valid_until,renewal_amount,currency)
   values(true,'rls',current_date-60,current_date-30,1,'USD')
   on conflict(id) do update set starts_on=excluded.starts_on,valid_until=excluded.valid_until`);
 }},
];

async function insertSql(db,table){
 const cols=(await db.query(`select column_name from information_schema.columns where table_schema='public' and table_name=$1
  and is_generated='NEVER' and coalesce(identity_generation,'')<>'ALWAYS' order by ordinal_position`,[table])).rows.map(r=>r.column_name);
 const row=(await db.query(`select to_jsonb(t) as r from public.${table} t order by 1 limit 1`)).rows[0].r;
 const overrides={id:id(9999),key:'rls_probe_insert',order_no:779999,invoice_no:889999,email:'rls-probe@example.test',
  phone:'0999000099',auth_user_id:null,product_id:table==='stock'?P3:row.product_id};
 for(const [k,v] of Object.entries(overrides))if(k in row)row[k]=v;
 const list=cols.map(c=>`"${c}"`).join(',');
 return {sql:`insert into public.${table}(${list}) select ${list} from jsonb_populate_record(null::public.${table},$1::jsonb)`,
  params:[JSON.stringify(row)],first:cols[0]};
}

// What each persona reads (row fingerprints) and what each write does (rows affected or the error), per state.
async function matrix(db,personas){
 const inserts={};
 for(const table of TABLES)inserts[table]=await insertSql(db,table);
 const out={};
 for(const state of STATES){
  out[state.name]={};
  await db.exec('begin');
  await state.apply(db);
  for(const p of personas){
   const res={};
   await db.exec('savepoint persona');
   await db.exec(`set local role ${p.role??'authenticated'}`);
   await db.query("select set_config('request.jwt.claims',$1,true)",[p.email?claims(p.email):'']);
   await db.query("select set_config('request.path',$1,true)",[p.path??'']);
   await db.query("select set_config('request.method',$1,true)",[p.method??'']);
   const attempt=async(label,sql,params)=>{
    await db.exec('savepoint probe');
    try{
     const r=await db.query(sql,params);
     res[label]=label.endsWith(':read')?r.rows[0].rows:`ok:${r.affectedRows??r.rows.length}`;
    }catch(e){
     // A missing privilege is reported for whichever object PostgreSQL checks first: for anon, which has no grant on
     // the table nor on the helper, a per-row helper used to fail on the function and an InitPlan fails on the table.
     // Both are the same denial (42501, nothing read), so the object named does not count as a difference.
     const message=String(e.message).replace(/^permission denied for (function|table) \S+$/,'permission denied');
     res[label]=`err:${e.code}:${message.slice(0,80)}`;
    }
    await db.exec('rollback to savepoint probe');
   };
   for(const table of TABLES){
    await attempt(`${table}:read`,`select coalesce(array_agg(md5(t::text) order by md5(t::text)),'{}') as rows from public.${table} t`);
    await attempt(`${table}:insert`,inserts[table].sql,inserts[table].params);
    const col=inserts[table].first;
    await attempt(`${table}:update`,`update public.${table} set "${col}"="${col}"`);
    await attempt(`${table}:delete`,`delete from public.${table}`);
   }
   await db.exec('rollback to savepoint persona');
   out[state.name][p.name]=res;
  }
  await db.exec('rollback');
 }
 return out;
}

test('the policy migration keeps every role reading, writing, allowed and denied exactly as before',{timeout:900000},async()=>{
 const files=fs.readdirSync(migrationsDir).sort();
 const db=await freshDatabase(files.filter(f=>f<MIGRATION));
 try{
  await seed(db);
  const before=await matrix(db,PERSONAS);
  // The fixture only proves something if it separates the roles.
  const n=before.normal;
  assert.equal(n.admin['orders:read'].length,3);
  assert.equal(n.captainA['orders:read'].length,1);
  assert.equal(n.captainB['orders:read'].length,1);
  assert.notDeepEqual(n.captainA['orders:read'],n.captainB['orders:read']);
  assert.equal(n.captainA['notifications:read'].length,2);
  assert.equal(n.captainB['notifications:read'].length,1);
  assert.equal(n.admin['notifications:read'].length,2);
  assert.equal(n.captainA['stock:read'].length,2);
  assert.equal(n.captainB['stock:read'].length,1);
  assert.equal(n.captainA['price_requests:read'].length,1);
  assert.equal(n['captainC-inactive']['orders:read'].length,0);
  assert.equal(n.outsider['orders:read'].length,0);
  assert.equal(n.marketer['orders:read'].length,0);
  assert.equal(n['staff-plain']['customers:read'].length,0);
  assert.equal(n['staff-console-rpc']['customers:read'].length,1);
  assert.equal(before.revoked.admin['orders:read'].length,0);
  assert.equal(before.revoked.captainA['orders:read'].length,0);
  assert.equal(before.maintenance.admin['orders:read'].length,0);
  assert.equal(before['expired-subscription'].captainB['orders:read'].length,0);

  assert.ok(files.includes(MIGRATION),`${MIGRATION} must exist`);
  await db.exec(fs.readFileSync(path.join(migrationsDir,MIGRATION),'utf8'));
  assert.deepEqual(await matrix(db,PERSONAS),before,'forward account order');
  // One connection switching accounts in the other order must not reuse another account's answer.
  assert.deepEqual(await matrix(db,[...PERSONAS].reverse()),before,'reverse account order');
 }finally{await db.close();}
});

test('a captain and an administrator call each helper a fixed number of times, whatever the number of rows',async()=>{
 const db=await freshDatabase();
 try{
  await seed(db);
  // Calls made while executing the statement, not while planning it: the planner may evaluate a stable helper to
  // estimate selectivity, as often as table statistics lead it to. The statement is prepared with a generic plan and
  // run twice; the second run reuses the plan, so its calls are the executor's alone.
  const calls=async(email,sql)=>{
   const counts=async()=>Object.fromEntries((await db.query(`select funcname,calls::int from pg_stat_xact_user_functions
    where funcname in ('is_admin','my_captain_id','my_warehouse_id','current_business_auth_id')`)).rows.map(r=>[r.funcname,r.calls]));
   await db.exec("set track_functions='all'");
   await db.exec('begin');
   await db.exec("set local plan_cache_mode='force_generic_plan'");
   await db.exec('set local role authenticated');
   await db.query("select set_config('request.jwt.claims',$1,true)",[claims(email)]);
   await db.exec(`prepare probe as ${sql}`);
   await db.exec('execute probe');
   const first=await counts();
   await db.exec('execute probe');
   const second=await counts();
   await db.exec('rollback');
   await db.exec('deallocate probe');
   return Object.fromEntries(Object.keys(second).sort().map(fn=>[fn,second[fn]-(first[fn]??0)]).filter(([,n])=>n>0));
  };
  const sample=async()=>({
   captainNotifications:await calls(people.captainA,'select * from notifications order by created_at desc limit 150'),
   captainOrders:await calls(people.captainA,'select * from orders'),
   captainStock:await calls(people.captainA,'select * from stock'),
   captainPriceRequests:await calls(people.captainA,'select * from price_requests'),
   adminNotifications:await calls(people.admin,'select * from notifications order by created_at desc limit 100'),
   adminOrders:await calls(people.admin,'select * from orders'),
  });
  const small=await sample();
  await db.exec('set session_replication_role=replica');
  await db.query(`insert into notifications(audience,kind,title,captain_id)
   select case when g%3=0 then 'admin' else 'captain' end,'rls','bulk',case when g%3=1 then $1::uuid when g%3=2 then $2::uuid end
   from generate_series(1,600) g`,[CA,CB]);
  await db.query(`insert into orders(customer_name,customer_phone,captain_id)
   select 'bulk','0999',case when g%2=0 then $1::uuid else $2::uuid end from generate_series(1,400) g`,[CA,CB]);
  await db.query(`insert into products(name,price) select 'bulk '||g,1 from generate_series(1,300) g`);
  await db.query(`insert into stock(warehouse_id,product_id) select $1,id from products where name like 'bulk %'`,[W2]);
  await db.exec('set session_replication_role=origin');
  const large=await sample();
  // Per-row evaluation called the helpers hundreds of times here (is_admin 505, my_captain_id 714 for 400 orders).
  assert.deepEqual(large,small,'helper calls must not grow with the rows a policy filters');
  for(const [label,counts] of Object.entries(large))
   for(const [fn,n] of Object.entries(counts))assert.ok(n<=20,`${label}: ${fn} called ${n} times`);
 }finally{await db.close();}
});

// The captain app and the console read notifications and price requests through the table API. Row-level security
// alone decides what they get, but without a filter of their own the database has to walk every row of the table and
// test each against the policy. Each app now names the rows it wants, so the query can use the index on
// (audience, captain_id, created_at) or on captain_id. One sign-in is either an administrator or a captain, never both
// (bind_business_identity), so the filter must leave exactly the rows the policies already allow.
const flat=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8').replace(/\s+/g,'');
const CLIENT_READS=[
 {file:'apps/captain/src/services/api.ts',table:'notifications',filter:'.eq("audience","captain").eq("captain_id",captain.id)'},
 {file:'apps/captain/src/services/api.ts',table:'price_requests',filter:'.eq("captain_id",captain.id)'},
 {file:'captain-app.js',table:'notifications',filter:'.eq("audience","captain").eq("captain_id",me.id)'},
 {file:'captain-app.js',table:'price_requests',filter:'.eq("captain_id",me.id)'},
 {file:'console-data.js',table:'notifications',filter:".eq('audience','admin')"},
];

test('the apps filter their notification and price request reads to exactly the rows the policies allow',async()=>{
 for(const read of CLIENT_READS){
  const source=flat(read.file);
  const quote=read.file==='console-data.js'?"'":'"';
  const start=source.indexOf(`.from(${quote}${read.table}${quote})`);
  assert.ok(start>=0,`${read.file} reads ${read.table}`);
  const statement=source.slice(start,source.indexOf('.order(',start));
  assert.ok(statement.includes(read.filter),`${read.file} must filter ${read.table} with ${read.filter}`);
 }
 const db=await freshDatabase();
 try{
  await seed(db);
  const rows=async(email,sql,params=[])=>{
   await db.exec('begin');
   await db.exec('set local role authenticated');
   await db.query("select set_config('request.jwt.claims',$1,true)",[claims(email)]);
   const {rows:out}=await db.query(sql,params);
   await db.exec('rollback');
   return out.map(r=>r.id).sort();
  };
  for(const [who,captain] of [['captainA',CA],['captainB',CB],['captainC',CC]]){
   const email=people[who];
   const all=await rows(email,'select id from notifications');
   assert.deepEqual(await rows(email,"select id from notifications where audience='captain' and captain_id=$1",[captain]),all,who);
   const requests=await rows(email,'select id from price_requests');
   assert.deepEqual(await rows(email,'select id from price_requests where captain_id=$1',[captain]),requests,who);
  }
  assert.equal((await rows(people.captainA,'select id from notifications')).length,2,'captain A sees its own two notices');
  for(const who of ['admin','staff','owner','outsider']){
   const all=await rows(people[who],'select id from notifications');
   assert.deepEqual(await rows(people[who],"select id from notifications where audience='admin'"),all,who);
  }
  assert.equal((await rows(people.admin,'select id from notifications')).length,2,'the administrator sees the two admin notices');
 }finally{await db.close();}
});

// The safe way back: docs/verification/rls-helper-initplan-rollback.sql puts every policy back as it was before the
// migration, character for character, so the change can be undone without touching who may do what. This is the
// historical check, on the chain as it stood when the migration was written; the final state of every policy is
// checked above (no unwrapped helper call) and by the migrations that change a policy later.
const ROLLBACK_SQL=path.join(__dirname,'..','docs','verification','rls-helper-initplan-rollback.sql');
const dumpPolicies=async db=>(await db.query(`select tablename,policyname,permissive,cmd,roles::text,qual,with_check
 from pg_policies order by schemaname,tablename,policyname`)).rows;
test('the rollback script restores every policy the migration changed exactly as it was',async()=>{
 const rollback=fs.readFileSync(ROLLBACK_SQL,'utf8');
 const dump=dumpPolicies;
 const all=fs.readdirSync(migrationsDir).filter(f=>f.endsWith('.sql')).sort();
 const db=await freshDatabase(all.filter(f=>f<MIGRATION));
 try{
  const before=await dump(db);
  await db.exec(fs.readFileSync(path.join(migrationsDir,MIGRATION),'utf8'));
  const changed=(await dump(db)).filter((p,i)=>p.qual!==before[i].qual||p.with_check!==before[i].with_check);
  assert.equal(changed.length,32,'the migration changes 32 policies');
  await db.exec(rollback);
  assert.deepEqual(await dump(db),before);
 }finally{await db.close();}
});

// Later migrations may replace one of the 32 policies (20261220110000 drops admins_admin_all for a read-only policy that
// keeps the wrapped form). The rollback must still run on the whole chain and put every remaining policy back as it was.
test('the rollback script still runs on the whole chain and restores every policy that remains',async()=>{
 const rollback=fs.readFileSync(ROLLBACK_SQL,'utf8');
 const all=fs.readdirSync(migrationsDir).filter(f=>f.endsWith('.sql')).sort();
 const historical=await freshDatabase(all.filter(f=>f<MIGRATION));
 let before;
 try{before=await dumpPolicies(historical);}finally{await historical.close();}
 const db=await freshDatabase(all);
 try{
  const key=p=>`${p.tablename}.${p.policyname}`;
  const now=new Map((await dumpPolicies(db)).map(p=>[key(p),p]));
  const changed=before.filter(p=>now.has(key(p))&&(now.get(key(p)).qual!==p.qual||now.get(key(p)).with_check!==p.with_check));
  assert.ok(changed.length>=31,`the migration's policies are still wrapped (${changed.length})`);
  await db.exec(rollback);
  const after=new Map((await dumpPolicies(db)).map(p=>[key(p),p]));
  for(const p of changed)assert.deepEqual(after.get(key(p)),p,key(p));
 }finally{await db.close();}
});
