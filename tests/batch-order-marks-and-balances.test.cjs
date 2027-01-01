const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {orderWorld}=require('./support/console-order-world.cjs');
const {id,uid,email}=require('./support/console-people.cjs');
const {claims}=require('./database-fixture.cjs');

const migration='20270101082000_batch_order_marks_and_balances.sql';
const forward=fs.readFileSync(path.resolve(__dirname,'../supabase/migrations',migration),'utf8');
const back=fs.readFileSync(path.resolve(__dirname,'../docs/verification/batch-order-marks-and-balances-rollback.sql'),'utf8');
const definitions=`select pg_get_functiondef(oid) body, proacl::text acl from pg_proc where oid in (
 'public.order_marks(uuid[])'::regprocedure,
 'naturecare_private.admin_user_directory_before_team_count(text,text,integer,integer)'::regprocedure) order by oid`;

test('order marks and marketer balances match the previous RPCs, including visibility and rollback',async t=>{
 const db=new (await import('@electric-sql/pglite')).PGlite();
 t.after(()=>db.close());
 let original;
 const world=await orderWorld({db,beforeMigration:async f=>{
  if(f===migration)original=(await db.query(definitions)).rows;
 }});
 const {raw,call,fresh}=world;
 const applied=await raw(definitions);
 assert.ok(original);
 assert.deepEqual(applied.map(r=>r.acl),original.map(r=>r.acl));
 // The console grant alone does not imply the legacy view_orders permission.
 await db.query("update public.admins set perms=array['view_orders'] where auth_user_id=$1",[uid('ordersRead')]);
 const ids=[],staffOrders=[];
 for(let n=0;n<28;n++){
  ids.push(await fresh({
   created_by_auth_user_id:n%2===0?uid('ordersRead'):uid('ordersWrite'),
   customer_phone:['0933111222','+963933111222','٠٩٣٣١١١٢٢٢','00963933111222','0944222222','---','0912345678'][n%7],
   status:['assigned','new','delivered','delivered','cancelled','returned','assigned','in_delivery'][n%8],
   membership_id:n%4===0?null:id(41),captain_id:n%3===0?id(22):id(21)
  },n===6||n===13?[]:n%5===0?[[72,1],[71,2]]:n%5===1?[[71,3],[72,4]]:[[71,n+1]]));
  if(n%2===0)staffOrders.push(ids.at(-1));
 }
 await db.exec(`set session_replication_role=replica;
  insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status)
   select md5('member'||n)::uuid,md5('auth'||n)::uuid,'${id(31)}','Member '||n%3,'09220000'||lpad(n::text,2,'0'),'${id(51)}','approved'
   from generate_series(1,18)n;
  insert into naturecare_private.ledger_entries(user_id,role,amount,kind,reason,dedupe_key)
   select md5('auth'||n)::uuid,'marketer',case when n%3=0 then -3.25 when n%2=0 then 1.75 else 5 end,
    'admin_reward','fixture','wallet-sort-'||n||'-'||k from generate_series(1,14)n cross join generate_series(1,2)k;
  set session_replication_role=origin;`);
 const marks=async(who,orders)=>{
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path','/rpc/order_marks',false)",[claims(email(who),uid(who))]);
  await db.exec('set role authenticated');
  try{return (await db.query('select * from public.order_marks($1::uuid[]) order by order_id',[orders])).rows;}
  finally{await db.exec('reset role');}
 };
 const observe=async()=>{
  const results=[];
  for(const who of ['full','captain','captain2','marketer','manager','ordersRead']){
   for(const set of [null,[],ids.slice(0,8),ids.slice(0,9),[...ids,ids[0],null,id(808)]]){
    const rows=await marks(who,set);
    if(who==='full'&&set?.length>20){
     assert.equal(rows.length,ids.length);
     assert.ok(rows.some(r=>r.duplicate_nos.length));
     assert.ok(rows.some(r=>r.trusted_customer));
    }
    if(who==='ordersRead'){
     const visible=staffOrders.filter(id=>set?.includes(id)).sort();
     assert.deepEqual(rows.map(r=>r.order_id),visible);
     if(set?.length>20)assert.ok(visible.length>8);
    }
    if(who==='manager')assert.deepEqual(rows,[]);
    results.push(rows);
   }
  }
  for(const who of ['full','captain','captain2'])results.push(await call(who,'working_orders',{p_history_limit:20,p_captain:null}));
  for(const p_sort of ['balance_asc','balance_desc','name_asc',null]){
   for(const p_search of [null,'Member 1'])for(const p_offset of [0,5]){
    const args={p_role:'marketer',p_search,p_limit:5,p_offset,p_sort};
    results.push(await call('full','admin_user_directory',args));
    await assert.rejects(call('marketer','admin_user_directory',args),/الإدارة/);
   }
  }
  return results;
 };
 const next=await observe();
 await db.exec(back);
 assert.deepEqual(await raw(definitions),original);
 assert.deepEqual(next,await observe());
 await db.exec(forward);
 assert.deepEqual(await raw(definitions),applied);
});
