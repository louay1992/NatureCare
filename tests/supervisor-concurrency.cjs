/* Supervisor batch 1 under real concurrent transactions: the cap of active marketers per team, opposite transfers,
   and two administration decisions on one application. Destructive only to an EMPTY disposable PostgreSQL database. */
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {claims,seedSession}=require('./database-fixture.cjs');
const {company,id}=require('./goals-fixture.cjs');
(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const clients=Array.from({length:3},()=>new Client({connectionString:process.env.PG_TEST_URL}));
 const [main,a,b]=clients;
 try{
  await main.connect();
  assert.equal(Number((await main.query("select count(*) n from pg_tables where schemaname='public'")).rows[0].n),0,'Refuse a nonempty database');
  const db={exec:q=>main.query(q),query:(q,args)=>main.query(q,args),close:async()=>{}};
  const c=await company('sc',db);
  await Promise.all([a.connect(),b.connect()]);
  const on=async(client,who,q,args)=>{
   const w=typeof who==='string'?c.who(who):who;
   await client.query('reset role');
   if(w){await client.query('set role authenticated');await client.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);}
   await client.query('begin');
   try{const value=Object.values((await client.query(q,args)).rows[0]??{x:null})[0];await client.query('commit');return value;}
   catch(e){await client.query('rollback');throw e;}
  };
  const both=(x,y)=>Promise.allSettled([on(a,...x),on(b,...y)]);
  const won=results=>results.filter(r=>r.status==='fulfilled').length;
  const reason=results=>results.find(r=>r.status==='rejected')?.reason.message;
  const pending=async(n,team)=>{
   const uid=id(7000+n),email='m'+n+'@sales.test',phone='09550'+String(n).padStart(5,'0');
   await c.raw('insert into auth.users(id,email,email_confirmed_at) values($1,$2,now())',[uid,email]);await seedSession(db,uid);
   await c.raw("insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values($1,$2,$1,'marketer',$3,$4)",[uid,id(7500+n),'مسوّقة '+n,phone]);
   return (await c.raw('insert into marketer_memberships(auth_user_id,team_id,name,phone,province_id) values($1,$2,$3,$4,$5) returning id',[uid,team,'مسوّقة '+n,phone,c.province]))[0].id;
  };
  const active=async team=>Number((await c.raw("select count(*) n from marketer_memberships where team_id=$1 and status='approved'",[team]))[0].n);

  // 1. The last place: two approvals of two pending marketers at the same moment.
  await c.raw('update commerce_settings set team_capacity=2,team_capacity_warn=1');
  const [m1,m2,m3]=[await pending(1,c.teams.A),await pending(2,c.teams.A),await pending(3,c.teams.A)];
  await on(a,'sup','select supervisor_member_decide($1,true,null)',[m1]);
  let r=await both(['sup','select supervisor_member_decide($1,true,null)',[m2]],['sup','select commerce_decide_member($1,true)',[m3]]);
  assert.equal(won(r),1,'one place, one activation');
  assert.match(reason(r),/الفريق مكتمل/);
  assert.equal(await active(c.teams.A),2);

  // 2. A reactivation and an approval race for the place a stop freed.
  const stopped=r[0].status==='fulfilled'?m2:m3,waiting=stopped===m2?m3:m2;
  await on(a,'sup','select supervisor_member_set_active($1,false,$2)',[m1,'غياب']);
  r=await both(['sup','select supervisor_member_set_active($1,true,$2)',[m1,'عادت']],['sup','select supervisor_member_decide($1,true,null)',[waiting]]);
  assert.equal(won(r),1);assert.equal(await active(c.teams.A),2);

  // 3. Opposite transfers between two teams below the cap never deadlock and never pass it.
  await c.raw('update commerce_settings set team_capacity=3,team_capacity_warn=2');
  const [b1,b2]=[await pending(11,c.teams.B),await pending(12,c.teams.B)];
  await on(a,'supB','select supervisor_member_decide($1,true,null)',[b1]);await on(a,'supB','select supervisor_member_decide($1,true,null)',[b2]);
  const fromA=(await c.raw("select id from marketer_memberships where team_id=$1 and status='approved' limit 1",[c.teams.A]))[0].id;
  r=await both([null,'update marketer_memberships set team_id=$2 where id=$1',[fromA,c.teams.B]],[null,'update marketer_memberships set team_id=$2 where id=$1',[b1,c.teams.A]]);
  assert.equal(won(r),2,'both fit: each team stays at its size');
  assert.deepEqual([await active(c.teams.A),await active(c.teams.B)],[2,2]);
  const [x1,x2]=[await pending(13,c.teams.B),await pending(14,c.teams.B)];
  await on(a,'supB','select supervisor_member_decide($1,true,null)',[x1]);
  r=await both([null,'update marketer_memberships set team_id=$2 where id=$1',[stopped,c.teams.B]],['supB','select supervisor_member_decide($1,true,null)',[x2]]);
  assert.ok(await active(c.teams.B)<=3,'the cap holds when a transfer and an approval meet');

  // 4. Two decisions on one application: different keys, one wins; the same key twice, both are answered.
  await c.call('admin','select admin_leader_assignment_save($1,$2::jsonb)',[id(700),JSON.stringify({manager_auth_id:c.who('manager').uid,holder:'manager',code:'NCMGR001'})]);
  for(const [n,phone,team] of [[1,'0955000101','111111'],[2,'0955000102','222222']]){
   const t=(await c.raw('select supervisor_register_prepare($1,$2,$3,$4,$5,$6,$7,$8) r',[id(9000+n),'NCMGR001','مشرفة '+n,phone,c.province,'فريق '+n,team,'supervisor-concurrency-'+n+'-000000']))[0].r;
   await c.raw('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(9500+n),t.email,{nc_supervisor_registration:id(9000+n)}]);
  }
  const decide=(app,key,approve,data={})=>['admin','select admin_supervisor_application_decide($1,$2,$3,$4::jsonb)',[app,key,approve,JSON.stringify(data)]];
  r=await both(decide(id(9001),id(801),true),decide(id(9001),id(802),false,{reason:'قرار آخر'}));
  assert.equal(won(r),1);assert.match(reason(r),/سبق اتخاذ قرار/);
  r=await both(decide(id(9002),id(803),true),decide(id(9002),id(803),true));
  assert.equal(won(r),2,'a repeated decision is answered');
  assert.equal(r[0].value.team_id,r[1].value.team_id);
  assert.equal(Number((await c.raw('select count(*) n from sales_teams where supervisor_auth_id=$1',[id(9502)]))[0].n),1,'one team, never two');
  // 4b. A relink approved on the parties the administration reviewed, while the replacement assignment changes: the
  // decision is compared under the leadership lock, so it either creates the team with exactly those parties or is
  // refused with the application still pending and nothing relinked (review NC355-73).
  const save=(key,data)=>c.call('admin','select admin_leader_assignment_save($1,$2::jsonb)',[key,JSON.stringify(data)]);
  const manager=c.who('manager').uid,deputy=c.who('deputy').uid;
  await save(id(701),{manager_auth_id:manager,holder:'manager',code:'NCREL001'});
  await save(id(702),{manager_auth_id:manager,deputy_auth_id:deputy,holder:'manager',code:'NCREL002'});
  const t6=(await c.raw('select supervisor_register_prepare($1,$2,$3,$4,$5,$6,$7,$8) r',[id(9006),'NCREL001','مشرفة 6','0955000106',c.province,'فريق 6','666666','supervisor-concurrency-6-000000']))[0].r;
  await c.raw('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(9506),t6.email,{nc_supervisor_registration:id(9006)}]);
  await c.call('admin','select admin_leader_assignment_stop($1)',[id(701)]);
  const reviewed={manager_auth_id:manager,deputy_auth_id:deputy,holder:'manager'};
  r=await both(['admin','select admin_leader_assignment_save($1,$2::jsonb)',[id(702),JSON.stringify({...reviewed,holder:'deputy',code:'NCREL002'})]],
   decide(id(9006),id(806),true,{relink_assignment_id:id(702),confirm_relink:true,relink_parties:reviewed}));
  assert.equal(r[0].status,'fulfilled','the assignment change always goes through');
  const relinked=(await c.raw('select status,history,team_id from naturecare_private.supervisor_applications where id=$1',[id(9006)]))[0];
  if(r[1].status==='fulfilled'){
   const team=(await c.raw('select manager_id m,deputy_id d,leader_shares_swapped s from sales_teams where id=$1',[relinked.team_id]))[0];
   assert.deepEqual([team.m,team.d,team.s],[manager,deputy,false],'the team was made with the parties reviewed');
  }else{
   assert.match(r[1].reason.message,/تغيّرت أطراف التعيين البديل/);
   assert.deepEqual([relinked.status,relinked.history.map(h=>h.event)],['pending',['submitted']],'pending, nothing relinked');
  }

  // 5. Two registrations reserving the same team code at the same moment.
  r=await both([null,'select supervisor_register_prepare($1,$2,$3,$4,$5,$6,$7,$8)',[id(9003),'NCMGR001','مشرفة 3','0955000103',c.province,'فريق 3','333333','supervisor-concurrency-3-000000']],
   [null,'select supervisor_register_prepare($1,$2,$3,$4,$5,$6,$7,$8)',[id(9004),'NCMGR001','مشرفة 4','0955000104',c.province,'فريق 4','333333','supervisor-concurrency-4-000000']]);
  assert.equal(r.filter(x=>x.status==='fulfilled'&&x.value.ok).length,1,'one code, one reservation');

  // 6. A voucher, a cash reward and a second voucher race for the same available balance: one reserves it.
  await c.raw('update commerce_settings set team_capacity=50,team_capacity_warn=40');
  const v1=await pending(21,c.teams.A);
  await on(a,'sup','select supervisor_member_decide($1,true,null)',[v1]);
  const supUid=c.who('sup').uid,held=async()=>Number((await c.raw('select naturecare_private.ledger_balance($1) n',[supUid]))[0].n);
  await c.raw(`select naturecare_private.ledger_add($1,'supervisor','admin_reward',30,null,null,'fixture',null,'sc-voucher-seed')`,[supUid]);
  r=await both(['sup','select supervisor_voucher_send($1,$2,20,7,null,null)',[id(910),v1]],['sup','select earnings_team_reward($1,$2,20,$3)',[id(911),v1,'مكافأة']]);
  assert.equal(won(r),1,'one balance, one of the voucher and the reward');
  r=await both(['sup','select supervisor_voucher_send($1,$2,10,7,null,null)',[id(912),v1]],['sup','select supervisor_voucher_send($1,$2,10,7,null,null)',[id(913),v1]]);
  assert.equal(won(r),1,'ten left, one of the two vouchers');
  assert.equal(await held(),0,'never below zero');
  // 7. Announcing a challenge holds its whole prize from the same available balance as a voucher and a withdrawal: of each
  // pair one wins, and the balance never goes below zero.
  await c.call('admin','select admin_goal_settings_save($1::jsonb)',[JSON.stringify({team_challenges_enabled:true,challenge_funding_enabled:true})]);
  await c.call('admin',"select earnings_save_settings('{\"enabled\":true,\"min\":5}'::jsonb)");
  await c.raw(`select naturecare_private.ledger_add($1,'supervisor','admin_reward',50,null,null,'fixture',null,'sc-challenge-seed')`,[supUid]);
  await on(a,'sup','select team_challenge_save($1,$2::jsonb)',[id(920),JSON.stringify({title:'تحدٍّ على الرصيد نفسه',metric:'orders',target:2,prize:40,
   starts_at:new Date(Date.now()+60000).toISOString(),ends_at:new Date(Date.now()+86400000).toISOString()})]);
  r=await both(['sup','select team_challenge_publish($1)',[id(920)]],['sup','select supervisor_voucher_send($1,$2,40,7,null,null)',[id(921),v1]]);
  assert.equal(won(r),1,'fifty available: the prize or the voucher, never both');
  r=await both(['sup','select earnings_request_withdrawal($1,10)',[id(922)]],['sup','select supervisor_voucher_send($1,$2,10,7,null,null)',[id(923),v1]]);
  assert.equal(won(r),1,'ten left: the withdrawal or the voucher');
  assert.equal(await held(),0,'never below zero');
  // 8. Her own purchase from her balance holds its products and delivery from the same available balance as a voucher.
  await c.call('admin','select earnings_save_settings($1::jsonb)',[JSON.stringify({personal_orders_enabled:true})]);
  const wallet=JSON.stringify([{product_id:id(1),qty:1}]),buyer=JSON.stringify({name:'Sara',phone:'0933000091',address:'Mazza street 9'});
  const pq=await on(a,'sup','select personal_order_quote($1,$2,$3::jsonb)',[c.teams.A,c.area,wallet]);
  await c.raw(`select naturecare_private.ledger_add($1,'supervisor','admin_reward',$2,null,null,'fixture',null,'sc-purchase-seed')`,[supUid,Number(pq.total)+5]);
  r=await both(['sup','select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(930),pq.revision,c.teams.A,c.area,buyer,wallet]],['sup','select supervisor_voucher_send($1,$2,10,7,null,null)',[id(931),v1]]);
  assert.equal(won(r),1,'the purchase or the voucher, never both');
  assert.ok(await held()>=0,'never below zero');
  await require('./marketer-transfer-fixture.cjs').race(main,a,b);
  console.log('supervisor concurrency: all checks passed');
 }finally{await Promise.allSettled(clients.map(x=>x.end()));}
})().catch(e=>{console.error(e);process.exit(1);});
