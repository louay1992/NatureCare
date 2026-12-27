const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,claims,id,seedAccount}=require('./database-fixture.cjs');

test('quick count | warehouse-only grants, atomic switch, private invalidations and no inventory write', async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite(), email=n=>'count'+n+'@example.test';
 const one=async(sql,args)=>Object.values((await db.query(sql,args)).rows[0])[0];
 const as=async n=>{
  await db.exec('reset role; set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path','/rpc/admin_stock_attention',false),set_config('request.method','POST',false)",[claims(email(n),id(n))]);
 };
 const gate=()=>one('select public.captain_quick_count_enabled()');
 const view=()=>one("select public.admin_stock_attention()->'quick_count'");
 const set=(enabled,revision)=>one('select public.admin_set_captain_quick_count($1,$2)',[enabled,revision]);
 const stock=()=>one('select jsonb_build_array((select sum(qty) from stock),(select count(*) from stock_movements))');
 try{
  await bootstrap(db);
  for(const n of [1,2,3,4,5])await seedAccount(db,email(n),id(n));
  await db.exec(`
   insert into public.admins(email,auth_user_id,perms) values
    ('${email(1)}','${id(1)}','{console:stock:write}'), ('${email(2)}','${id(2)}','{console:stock:read}'),
    ('${email(3)}','${id(3)}','{console:orders:write}');
   insert into public.warehouses(id,name) values('${id(9)}','W');
   insert into public.captains(id,name,email,auth_user_id,warehouse_id,active) values
    ('${id(14)}','سامي','${email(4)}','${id(4)}','${id(9)}',true),
    ('${id(15)}','يزن','${email(5)}','${id(5)}','${id(9)}',false);
   insert into public.products(id,name,price,cost) values('${id(20)}','صابونة',100,10);
   insert into public.stock(warehouse_id,product_id,qty) values('${id(9)}','${id(20)}',31);
   create schema if not exists realtime;
   create table test_count_signals(payload jsonb,topic text,private boolean);
   create or replace function realtime.send(payload jsonb,event text,topic text,private boolean default true)
    returns void language plpgsql as $$begin insert into public.test_count_signals values(payload,topic,private);end$$;
  `);
  const baseline=await stock();
  await db.exec('set role anon');
  await assert.rejects(gate(),{code:'42501'});
  await assert.rejects(set(false,1),{code:'42501'});
  await as(4);
  assert.equal(await gate(),true);
  await assert.rejects(view(),/غير مسموح/);
  await assert.rejects(set(false,1),{code:'PT403'});
  await assert.rejects(db.exec('update naturecare_private.captain_quick_count set enabled=false'),{code:'42501'});
  await as(5);
  assert.equal(await gate(),false);
  await as(3);
  await assert.rejects(set(false,1),{code:'PT403'});
  await as(2);
  assert.deepEqual(await view(),{enabled:true,revision:1});
  await assert.rejects(set(false,1),{code:'PT403'});
  await as(1);
  assert.equal(await gate(),false);
  await assert.rejects(set(null,1),{code:'PT400'});
  assert.deepEqual(await set(false,1),{enabled:false,revision:2});
  await assert.rejects(set(true,1),{code:'PT409'});
  assert.deepEqual(await set(false,2),{enabled:false,revision:2});
  assert.deepEqual(await view(),{enabled:false,revision:2});
  await as(4);
  assert.equal(await gate(),false);
  assert.equal((await one("select public.captain_stock_page('{}',0)")).rows[0].on_hand,31);
  await db.exec('reset role');
  const sent=(await db.query("select * from test_count_signals where topic like 'captain:%'")).rows;
  assert.deepEqual(sent,[{topic:'captain:'+id(14),private:true,payload:{kind:'quick_count',id:null,revision:2}}]);
  await as(1);
  assert.deepEqual(await set(true,2),{enabled:true,revision:3});
  await as(4);
  assert.equal(await gate(),true);
  await db.exec('reset role');
  assert.deepEqual(await stock(),baseline);
 }finally{await db.close();}
});
