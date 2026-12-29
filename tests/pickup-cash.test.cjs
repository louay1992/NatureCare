// The captain's cash before a pickup is assigned to him (idea I13) on the real migration chain: the same custody and the
// same full amount the delivery is checked against, less what he was already asked to pay out.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('the pickup form says which captain can pay it now',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const admin='cash-admin@test',desk='cash-desk@test',money='cash-money@test',orders='cash-orders@test',rounds='cash-rounds@test';
 const as=async(email,rpc='admin_pickup_cash')=>{
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path',$2,false),set_config('request.method','POST',false)",[claims(email),'/rpc/'+rpc]);
 };
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const cash=(request=null)=>one('select admin_pickup_cash($1)',[request]);
 const names=['سامي','نور','وائل','زياد'],C=names.map((_,i)=>id(10+i)),mail=i=>`cash-captain-${i}@test`,W=n=>id(100+n);
 try{
  await bootstrap(db);
  for(const email of [admin,desk,money,orders,rounds,...names.map((_,i)=>mail(i))])await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id,perms) values('${admin}','${userId(admin)}',null),('${desk}','${userId(desk)}',array['console:pickups:write']),
    ('${money}','${userId(money)}',array['console:pickups:read','console:finance:read']),('${orders}','${userId(orders)}',array['console:orders:read']),
    ('${rounds}','${userId(rounds)}',array['console:rounds:read','console:finance:write']);
   set session_replication_role=replica;
   ${names.map((name,i)=>`insert into warehouses(id,name) values('${id(20+i)}','م ${i}');insert into captains(id,name,email,auth_user_id,active,warehouse_id) values('${C[i]}','${name}','${mail(i)}','${userId(mail(i))}',${i!==3},'${id(20+i)}');`).join('')}
   insert into naturecare_private.custody_entries(captain_id,at,kind,amount,currency) values('${C[0]}',now()-interval '2 days','collection',500,'ل.س'),('${C[1]}',now()-interval '2 days','collection',300,'ل.س'),('${C[2]}',now()-interval '2 days','collection',90,'ل.س');
   insert into naturecare_private.withdrawals(id,user_id,amount,fee,area_id,status,captain_id,assigned_at,requested_at,decided_at) values
    ('${W(1)}','${userId(orders)}',200,10,'${id(9)}','pending',null,null,now()-interval '1 hour',null),
    ('${W(2)}','${userId(orders)}',250,10,'${id(9)}','pending','${C[1]}',now()-interval '3 hours',now()-interval '1 day',null),
    ('${W(3)}','${userId(orders)}',100,10,'${id(9)}','pending','${C[1]}',now()-interval '2 hours',now()-interval '1 day',null),
    ('${W(4)}','${userId(orders)}',400,10,'${id(9)}','paid','${C[0]}',now()-interval '2 hours',now()-interval '1 day',now());
   set session_replication_role=origin;`);
  const captain=(r,name)=>r.captains.find(c=>c.name===name);

  await t.test('custody now, what is already promised, and what is missing for the full amount',async()=>{
   await as(admin);
   const r=await cash(W(1));
   assert.deepEqual([r.request.id,r.request.amount,r.request.captain_id],[W(1),200,null]);
   assert.deepEqual(captain(r,'سامي'),{id:C[0],name:'سامي',state:'enough',custody:500,promised:0,promised_count:0,free:500,missing:0});
   assert.deepEqual(captain(r,'نور'),{id:C[1],name:'نور',state:'promised',custody:300,promised:350,promised_count:2,free:-50,missing:250},'he covers this one alone, not with the two he already has');
   assert.deepEqual(captain(r,'وائل'),{id:C[2],name:'وائل',state:'short',custody:90,promised:0,promised_count:0,free:90,missing:110});
   assert.deepEqual(r.captains.map(c=>c.name),['سامي','نور','وائل'],'who can pay comes first; a captain who cannot be assigned is not offered');
  });

  await t.test('the assigned pickups that became short are marked, in the order they were given',async()=>{
   await as(admin);
   const r=await cash();
   assert.equal(r.request,null);
   assert.deepEqual(r.assigned.map(a=>[a.id,a.captain_id,a.state]),[[W(2),C[1],'enough'],[W(3),C[1],'promised']],'a paid one is not listed');
   assert.deepEqual(r.captains.map(c=>[c.name,c.state]),[['سامي','enough'],['وائل','enough'],['نور','short']],'without a request: does he cover what he has');
   const mine=await cash(W(2));
   assert.deepEqual([captain(mine,'نور').promised,captain(mine,'نور').state],[100,'promised'],'his own request is not counted twice');
  });

  await t.test('an account without the finance section reads the state, not the money',async()=>{
   await as(desk);
   const r=await cash(W(1));
   assert.equal(r.figures,false);
   assert.deepEqual(r.captains,[{id:C[0],name:'سامي',state:'enough',promised_count:0},{id:C[1],name:'نور',state:'promised',promised_count:2},{id:C[2],name:'وائل',state:'short',promised_count:0}]);
   await as(money);assert.equal(captain(await cash(W(1)),'سامي').custody,500);
   for(const email of [orders,rounds,mail(0)]){await as(email);await assert.rejects(cash(W(1)),/لا صلاحية لقراءة طلبات القبض/);}
   await db.exec('reset role;set role anon');await assert.rejects(cash(W(1)),/permission denied/);
   await as(admin);await assert.rejects(cash(id(999)),/طلب القبض غير موجود/);await assert.rejects(cash(W(4)),/تمت معالجة طلب القبض/);
  });

  await t.test('the door agrees: short is refused, the rest is paid, and the figure follows',async()=>{
   const deliver=async(i,n)=>{await as(mail(i),'captain_deliver_withdrawal');return one('select captain_deliver_withdrawal($1,190)',[W(n)]);};
   const assign=async c=>{await as(admin,'earnings_admin_assign_withdrawal');await db.query('select earnings_admin_assign_withdrawal($1,$2)',[W(1),c]);};
   await assign(C[2]);await assert.rejects(deliver(2,1),/ينقصك 110/);
   await as(admin);assert.equal((await cash()).assigned.find(a=>a.id===W(1)).state,'short');
   await assign(C[1]);await deliver(1,1);
   await as(admin);
   const after=await cash(W(3));
   assert.deepEqual([captain(after,'نور').custody,captain(after,'نور').state],[100,'promised']);
   assert.deepEqual((await cash()).assigned.map(a=>[a.id,a.state]),[[W(2),'short'],[W(3),'promised']],'100 left: enough for the second alone, not for the first');
  });
 }finally{await db.close();}
});
