/* Team challenge money under real concurrent transactions.
   Destructive only to an explicitly supplied EMPTY disposable PostgreSQL database. */
const assert=require('node:assert/strict');
const {Client}=require('pg');
const {claims}=require('./database-fixture.cjs');
const {company,id}=require('./goals-fixture.cjs');
(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const clients=Array.from({length:3},()=>new Client({connectionString:process.env.PG_TEST_URL}));
 const [main,a,b]=clients;
 try{
  await main.connect();
  assert.equal(Number((await main.query("select count(*) n from pg_tables where schemaname='public'")).rows[0].n),0,'Refuse a nonempty database');
  const c=await company('gc',{exec:q=>main.query(q),query:(q,args)=>main.query(q,args),close:async()=>{}});
  await Promise.all([a.connect(),b.connect()]);
  const on=async(client,role,q,args)=>{
   const w=c.who(role);
   await client.query('reset role;set role authenticated');
   await client.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);
   await client.query('begin');
   try{const value=Object.values((await client.query(q,args)).rows[0])[0];await client.query('commit');return value;}
   catch(e){await client.query('rollback');throw e;}
  };
  const both=(x,y)=>Promise.allSettled([on(a,...x),on(b,...y)]);
  const won=results=>results.filter(r=>r.status==='fulfilled').length;
  const at=minutes=>new Date(Date.now()+minutes*60000).toISOString();
  const draft=(challenge,prize,target,team)=>c.call('sup','select team_challenge_save($1,$2::jsonb)',[challenge,JSON.stringify(
   {title:'تحدّي '+challenge.slice(-3),metric:'orders',target,prize,team_id:team,join_closes_at:at(60),starts_at:at(60),ends_at:at(60*24*3)})]);
  const entries=async(challenge,kind)=>Number((await c.raw('select count(*) n from naturecare_private.ledger_entries where ref_id=$1 and kind=$2',[challenge,kind]))[0].n);
  const reward=(key,amount)=>c.call('admin',"select earnings_admin_adjust($1,$2,'reward',$3,'رصيد للاختبار')",[key,c.who('sup').uid,amount]);

  await c.marketer('Mira',id(601),id(701),'ميرا','0933000001',c.teams.A,'sup');
  await c.marketer('Rana',id(602),id(702),'رنا','0933000002',c.teams.A,'sup');
  // The same supervisor leads a second team, so she can try to hold two prizes at once.
  await c.raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('sup').uid,c.teams.B]);
  await c.marketer('Zeina',id(603),id(703),'زينة','0933000003',c.teams.B,'sup');
  await c.call('admin','select admin_goal_settings_save($1::jsonb)',[JSON.stringify({team_challenges_enabled:true,challenge_close_policy:'at_end',
   challenge_value_basis:'company_price',challenge_settle_hours:0,challenge_funding_enabled:true})]);
  await c.call('admin',"select earnings_save_settings('{\"enabled\":true,\"min\":5}'::jsonb)");
  await reward(id(801),1000);

  // 1. One prize, announced twice at the same moment.
  await draft(id(900),800,2,c.teams.A);
  let r=await both(['sup','select team_challenge_publish($1)',[id(900)]],['sup','select team_challenge_publish($1)',[id(900)]]);
  assert.equal(won(r),2,'the second announcement finds it already open');
  assert.deepEqual([await entries(id(900),'challenge_hold'),await c.balance('sup')],[1,200],'held once');

  // 2. A second prize and a withdrawal both want the 200 that is left.
  await draft(id(901),200,2,c.teams.B);
  r=await both(['sup','select team_challenge_publish($1)',[id(901)]],['sup','select earnings_request_withdrawal($1,$2)',[id(950),200]]);
  assert.equal(won(r),1,'the balance covers one of them');
  assert.match(r.find(x=>x.status==='rejected').reason.message,/رصيدك المتاح|أكبر من الرصيد/);
  assert.equal(await c.balance('sup'),0,'never below zero');

  // 3. Two prizes for two teams, with the balance for one.
  await c.call('admin','select admin_team_challenge_cancel($1,$2)',[id(900),'إعادة ضبط الاختبار']);
  if(await entries(id(901),'challenge_hold'))await c.call('sup','select team_challenge_cancel($1)',[id(901)]);
  else await reward(id(802),200);
  assert.equal(await c.balance('sup'),1000);
  await draft(id(902),700,2,c.teams.A);await draft(id(903),700,2,c.teams.B);
  r=await both(['sup','select team_challenge_publish($1)',[id(902)]],['sup','select team_challenge_publish($1)',[id(903)]]);
  assert.equal(won(r),1,'two prizes of 700 do not fit in 1,000');
  assert.match(r.find(x=>x.status==='rejected').reason.message,/رصيدك المتاح/);
  assert.equal(await c.balance('sup'),300);
  const live=r[0].status==='fulfilled'?id(902):id(903),team=live===id(902)?['Mira','Rana']:['Zeina'];

  // 4. She takes it back while a marketer joins: either the marketer is in and the prize stays, or it is back and nobody is in.
  const first=team[0];
  r=await both(['sup','select team_challenge_cancel($1)',[live]],[first,'select team_challenge_join($1)',[live]]);
  const state=(await c.raw('select state from naturecare_private.team_challenges where id=$1',[live]))[0].state;
  const members=Number((await c.raw('select count(*) n from naturecare_private.team_challenge_members where challenge_id=$1',[live]))[0].n);
  assert.ok((state==='cancelled'&&members===0&&await c.balance('sup')===1000)||(state==='open'&&members===1&&await c.balance('sup')===300),
   'cancel and join never both win: '+state+' with '+members+' joined');

  // 5. The time is up and two people read the challenge together: shares are paid once.
  await c.raw("update sales_teams set supervisor_auth_id=$1 where id=$2",[c.who('supB').uid,c.teams.B]);
  if(state==='open')await c.call('admin','select admin_team_challenge_cancel($1,$2)',[live,'إعادة ضبط الاختبار']);
  await draft(id(904),1000,3,c.teams.A);await c.call('sup','select team_challenge_publish($1)',[id(904)]);
  for(const role of ['Mira','Rana'])await c.call(role,'select team_challenge_join($1)',[id(904)]);
  await c.raw("update naturecare_private.team_challenges set join_closes_at=now(),starts_at=now() where id=$1",[id(904)]);
  await c.sell('Mira',id(1001),1);await c.sell('Mira',id(1002),1);await c.sell('Rana',id(1003),1);
  await c.raw("update naturecare_private.team_challenges set ends_at=now() where id=$1",[id(904)]);
  r=await both(['sup','select team_challenges()',[]],['admin','select admin_team_challenges()',[]]);
  assert.equal(won(r),2);
  const shares=(await c.raw("select amount from naturecare_private.ledger_entries where ref_id=$1 and kind='challenge_share' order by amount desc",[id(904)])).map(x=>Number(x.amount));
  assert.deepEqual(shares,[667,333],'1,000 by 2:1, paid once');
  // 6. A customer gives an order back while the challenge is being settled. The settlement waits for the return and
  //    then decides from what is true after it: one order of the two needed, so the whole prize goes back to her.
  await reward(id(803),300);
  await draft(id(905),300,2,c.teams.A);await c.call('sup','select team_challenge_publish($1)',[id(905)]);
  for(const role of ['Mira','Rana'])await c.call(role,'select team_challenge_join($1)',[id(905)]);
  await c.raw("update naturecare_private.team_challenges set join_closes_at=now(),starts_at=now() where id=$1",[id(905)]);
  await c.sell('Mira',id(1011),1);const back=await c.sell('Rana',id(1012),1);
  await c.raw("update naturecare_private.team_challenges set ends_at=now() where id=$1",[id(905)]);
  const admin=c.who('admin');
  await a.query('reset role;set role authenticated');
  await a.query("select set_config('request.jwt.claims',$1,false)",[claims(admin.email,admin.uid)]);
  await a.query('begin');await a.query('select return_order($1,true,$2)',[back,'الزبون أعاد المنتج']);
  await b.query('reset role');
  const tick=b.query('select public.team_challenges_tick()');
  for(let i=0;i<50;i++){
   if((await c.raw("select 1 from pg_stat_activity where wait_event_type='Lock' and query like '%team_challenges_tick%' and pid<>pg_backend_pid()")).length)break;
   await new Promise(done=>setTimeout(done,100));
  }
  await a.query('commit');await tick;
  const after=(await c.raw('select state,close_reason from naturecare_private.team_challenges where id=$1',[id(905)]))[0];
  assert.deepEqual([after.state,after.close_reason,await entries(id(905),'challenge_share'),await entries(id(905),'challenge_release')],
   ['failed','not_reached',0,1],'one delivered order of two is not a reached target');
  assert.equal(Number((await c.raw("select sum(amount) n from naturecare_private.ledger_entries where ref_id=$1 and kind like 'challenge_%'",[id(905)]))[0].n),0,'the prize is back with her');
  assert.equal(Number((await c.raw("select coalesce(sum(amount),0) n from naturecare_private.ledger_entries where kind like 'challenge_%'"))[0].n),0,
   'every prize that was held is now paid or back with her');
  console.log('Real PostgreSQL verified: a prize is held once; a hold and a withdrawal cannot spend the same balance; two prizes cannot overdraw it; cancel and join never both win; simultaneous readers settle once; a return during settlement is counted before any share is paid.');
 }finally{await Promise.allSettled(clients.map(x=>x.end()));}
})().catch(e=>{console.error(e);process.exit(1);});
