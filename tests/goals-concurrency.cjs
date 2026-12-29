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

  // A second device revises the draft while the first confirms the offer it reviewed.
  // Either the edit wins with no hold, or the reviewed prize alone is posted and the edit is refused.
  await draft(id(899),600,2,c.teams.A);
  const review=await c.call('sup','select team_challenge_check($1)',[id(899)]);
  const race=await both(['sup','select team_challenge_save($1,$2::jsonb)',[id(899),JSON.stringify(
   {title:'تعديل من جهاز آخر',metric:'orders',target:3,prize:900,team_id:c.teams.A,starts_at:at(120),ends_at:at(180)})]],
   ['sup','select team_challenge_publish_reviewed($1,$2)',[id(899),review.revision]]);
  assert.equal(won(race),1,'a revised prize cannot be held with an old approval');
  const edited=race[0].status==='fulfilled';
  assert.match(race[edited?1:0].reason.message,edited?/تغيّرت المسوّدة/:/لا تتغير بعد إعلانه/);
  assert.deepEqual([await entries(id(899),'challenge_hold'),await c.balance('sup')],edited?[0,1000]:[1,400]);
  await c.call('sup','select team_challenge_cancel($1)',[id(899)]);
  assert.equal(await c.balance('sup'),1000);

  // Two pre-existing drafts of the same team race while there is enough money for both.
  await draft(id(896),200,2,c.teams.A);
  await draft(id(897),200,2,c.teams.A);
  const reviewA=await c.call('sup','select team_challenge_check($1)',[id(896)]);
  const reviewB=await c.call('sup','select team_challenge_check($1)',[id(897)]);
  const simultaneous=await both(['sup','select team_challenge_publish_reviewed($1,$2)',[id(896),reviewA.revision]],
   ['sup','select team_challenge_publish_reviewed($1,$2)',[id(897),reviewB.revision]]);
  assert.equal(won(simultaneous),2,'same team: distinct challenges allowed with separate funding');
  const oldTeamChallenge=id(896);
  assert.equal(await entries(id(896),'challenge_hold'),1);
  assert.equal(await entries(id(897),'challenge_hold'),1);
  assert.equal(await c.balance('sup'),600);
  const enrol=await both(['Mira','select team_challenge_join($1)',[id(896)]],['Mira','select team_challenge_join($1)',[id(897)]]);
  assert.equal(won(enrol),1,'two distinct live challenges cannot both enrol the same member');
  assert.match(enrol.find(x=>x.status==='rejected').reason.message,/تحدٍّ آخر/);
  const participation=await c.raw('select challenge_id from naturecare_private.team_challenge_members where member_id=$1',[c.members.Mira]);
  assert.equal(participation.length,1);
  // A stale check cannot hold a third prize after the last available marketer joins elsewhere.
  await draft(id(895),200,2,c.teams.A);
  const lastFree=await c.call('sup','select team_challenge_check($1)',[id(895)]);
  assert.deepEqual(lastFree.eligibility,{eligible:1,blocked:['ميرا']});
  const ranaIdentity=c.who('Rana');
  await a.query('reset role;set role authenticated');
  await a.query("select set_config('request.jwt.claims',$1,false)",[claims(ranaIdentity.email,ranaIdentity.uid)]);
  await a.query('begin');
  await a.query('select team_challenge_join($1)',[id(897)]);
  const pendingHold=Promise.allSettled([on(b,'sup','select team_challenge_publish_reviewed($1,$2)',[id(895),lastFree.revision])]);
  let pendingMember=false;
  for(let i=0;i<100&&!pendingMember;i++){
   pendingMember=(await c.raw("select 1 from pg_stat_activity where pid=$1 and wait_event_type='Lock'",[b.processID])).length===1;
   if(!pendingMember)await new Promise(done=>setTimeout(done,40));
  }
  await a.query('commit');
  const [unavailable]=await pendingHold;
  assert.ok(pendingMember,'publish waits for the pending enrolment');
  assert.equal(unavailable.status,'rejected');
  assert.match(unavailable.reason.message,/مشاركات في تحدّيات/);
  assert.equal(await entries(id(895),'challenge_hold'),0);
  await c.call('sup','select team_challenge_cancel($1)',[id(895)]);
  await c.call('Rana','select team_challenge_leave($1)',[id(897)]);
  await c.call('Mira','select team_challenge_leave($1)',[participation[0].challenge_id]);
  await c.call('sup','select team_challenge_cancel($1)',[id(897)]);
  await draft(id(898),200,2,c.teams.B);
  await c.call('sup','select team_challenge_publish($1)',[id(898)]);

  // The transfer is uncommitted. Both devices must wait and then see the same membership.
  await c.as('admin');
  await main.query('begin');
  await main.query('select marketer_transfer($1,$2,$3,$4)',[id(850),c.members.Mira,c.teams.B,'تبديل الفريق']);
  const joins=both(['Mira','select team_challenge_join($1)',[oldTeamChallenge]],['Mira','select team_challenge_join($1)',[id(898)]]);
  await main.query('reset role');
  let waiting=false;
  for(let i=0;i<100&&!waiting;i++){
   await main.query('select pg_stat_clear_snapshot()');
   const locks=await main.query("select count(*) n from pg_stat_activity where pid=any($1::int[]) and wait_event_type='Lock'",[[a.processID,b.processID]]);
   waiting=Number(locks.rows[0].n)===2;
   if(!waiting)await new Promise(done=>setTimeout(done,40));
  }
  await main.query('commit');
  const joined=await joins;
  assert.ok(waiting,'both joins wait for the pending transfer');
  assert.deepEqual(joined.map(x=>x.status),['rejected','fulfilled']);
  assert.match(joined[0].reason.message,/غير موجود/);
  assert.equal((await c.raw('select challenge_id from naturecare_private.team_challenge_members where member_id=$1',[c.members.Mira])).length,1);
  assert.equal((await c.call('Mira','select team_challenge_join($1)',[id(898)])).joined,true);
  await c.call('admin','select marketer_transfer($1,$2,$3,$4)',[id(851),c.members.Mira,c.teams.A,'العودة إلى الفريق الأول']);
  await assert.rejects(c.call('Mira','select team_challenge_join($1)',[oldTeamChallenge]),/تحدٍّ آخر/);
  await c.call('admin','select admin_team_challenge_cancel($1,$2)',[id(898),'إعادة ضبط الاختبار']);
  assert.equal((await c.call('Mira','select team_challenge_join($1)',[oldTeamChallenge])).joined,true);
  await c.call('admin','select admin_team_challenge_cancel($1,$2)',[oldTeamChallenge,'إعادة ضبط الاختبار']);
  assert.equal(await c.balance('sup'),1000);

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

  // Ads must contend for the same wallet as withdrawals and investment transfers. All rows here
  // are test fixtures and the campaign references stand in for operator-verified Meta evidence.
  const adsSql='select ads_member_action($1,$2,$3::jsonb,$4)';
  const adsAdminSql='select ads_admin_action($1,$2,$3::jsonb,$4)';
  const adsArgs=(action,entity,data,request=null)=>[action,entity,JSON.stringify(data),request];
  const adMember=(role,...args)=>c.call(role,adsSql,adsArgs(...args));
  const adAdmin=(...args)=>c.call('admin',adsAdminSql,adsArgs(...args));
  await c.raw('insert into public.subscription_owners(user_id) values($1)',[c.who('admin').uid]);
  await c.raw("update public.settings set value='ل.س' where key='currency'");
  await adAdmin('update_settings',null,{enabled:true});
  const investSettings=await c.call('admin','select invest_admin_settings(null)');
  await c.call('admin','select invest_admin_settings($1::jsonb)',[JSON.stringify({enabled:true,revision:investSettings.revision})]);
  const memberReward=async(role,key,want)=>c.call('admin',"select earnings_admin_adjust($1,$2,'reward',$3,'رصيد تجربة إعلان')",
   [key,c.who(role).uid,want-await c.balance(role)]);
  await memberReward('Mira',id(4001),1000);
  await memberReward('Rana',id(4002),1000);
  const ownPage=async(role,page,identity)=>{
   await adMember(role,'request_page',null,{platform:'facebook',url:'https://www.facebook.com/nc.'+role,label:'صفحة المسوّقة '+role},page);
   await adAdmin('page_awaiting_meta',page,{note:'إرسال التفويض'});
   await adMember(role,'page_confirm',page,{});
   await adAdmin('page_verify',page,{meta_page_id:identity,note:'هوية الصفحة مطابقة'});
  };
  const makeQuote=async(role,page,ad)=>{
   await adMember(role,'save_draft',null,{page_id:page,title:'حملة اختبار',creative_type:'post',
    creative_url:'https://www.facebook.com/nc.'+role+'/posts/1850',region:'Damascus',destination:'رسائل الصفحة',budget:1000,duration_days:2},ad);
   await adMember(role,'submit',ad,{});
   const workspace=await adAdmin('quote',ad,{media_budget:1000,currency:'SYP',fx_rate:1,expires_at:at(60)});
   const q=workspace.campaigns.find(item=>item.id===ad).quote;
   assert.equal(q.requires_provider_spent,false,'the configured wallet is SYP');
   return q.id;
  };
  const miro=id(4101), rano=id(4102), miraAd=id(4201), ranaAd=id(4202);
  await ownPage('Mira',miro,'870188441');await ownPage('Rana',rano,'870188442');
  const miraQuote=await makeQuote('Mira',miro,miraAd);
  const ranaQuote=await makeQuote('Rana',rano,ranaAd);
  r=await both(['Mira',adsSql,adsArgs('accept_quote',miraAd,{quote_id:miraQuote},id(4301))],
   ['Mira','select earnings_request_withdrawal($1,$2)',[id(4302),1000]]);
  assert.equal(won(r),1,'an ad hold and withdrawal cannot both spend the same 1,000');
  assert.equal(await c.balance('Mira'),0);
  assert.match(r.find(x=>x.status==='rejected').reason.message,/الرصيد/);

  r=await both(['Rana',adsSql,adsArgs('accept_quote',ranaAd,{quote_id:ranaQuote},id(4303))],
   ['Rana','select invest_transfer($1,$2,$3)',[id(4304),'to_invest',1000]]);
  assert.equal(won(r),1,'an ad hold and investment cannot both spend the same 1,000');
  assert.equal(await c.balance('Rana'),0);
  if(r[0].status==='fulfilled')await adMember('Rana','cancel',ranaAd,{});
  else await c.call('Rana','select invest_transfer($1,$2,$3)',[id(4305),'to_wallet',1000]);
  assert.equal(await c.balance('Rana'),1000);

  const actualAd=id(4203), actualQuote=await makeQuote('Rana',rano,actualAd);
  r=await both(['Rana',adsSql,adsArgs('accept_quote',actualAd,{quote_id:actualQuote},id(4306))],
   ['Rana',adsSql,adsArgs('accept_quote',actualAd,{quote_id:actualQuote},id(4307))]);
  assert.equal(won(r),2,'both devices get the same accepted quote');
  assert.deepEqual([await entries(actualAd,'ad_campaign_hold'),await c.balance('Rana')],[1,0]);
  await adAdmin('meta_review',actualAd,{meta_campaign_id:'551200010',meta_identity_id:'870188442',note:'معاينة مؤكدة'});
  await adAdmin('stop_confirm',actualAd,{note:'انتهى التشغيل وتوفر الإثبات'});
  const closeArgs=adsArgs('settle',actualAd,{spent:820,note:'تقرير مصروف نهائي مطابق'},id(4308));
  r=await both(['admin',adsAdminSql,closeArgs],['admin',adsAdminSql,closeArgs]);
  assert.equal(won(r),2,'two settlement retries both get the same receipt: '+r.map(x=>x.reason?.message??'ok').join(' / '));
  assert.deepEqual([await entries(actualAd,'ad_campaign_release'),await entries(actualAd,'ad_campaign_capture'),await c.balance('Rana')],[1,1,180]);
  await memberReward('Rana',id(4003),1000);
  const overrunAd=id(4204), overrunQuote=await makeQuote('Rana',rano,overrunAd);
  await adMember('Rana','accept_quote',overrunAd,{quote_id:overrunQuote},id(4309));
  await adAdmin('meta_review',overrunAd,{meta_campaign_id:'551200011',meta_identity_id:'870188442',note:'معاينة مؤكدة'});
  await adAdmin('stop_confirm',overrunAd,{note:'انتهى التشغيل وتوفر الإثبات'});
  const overrunArgs=adsArgs('settle_overrun',overrunAd,{spent:1125,note:'أكد المالك تغطية الفرق',
   evidence_url:'https://business.facebook.com/adsmanager',cover_company_variance:true},id(4310));
  r=await both(['admin',adsAdminSql,overrunArgs],['admin',adsAdminSql,overrunArgs]);
  assert.equal(won(r),2,'both overrun retries return the same approved receipt');
  assert.deepEqual([await entries(overrunAd,'ad_campaign_release'),await entries(overrunAd,'ad_campaign_capture'),await c.balance('Rana')],[1,1,0]);
  const final=(await c.raw('select spent,actual_media_spent,company_covered_amount from naturecare_private.ads_receipts where campaign_id=$1',[overrunAd]))[0];
  assert.deepEqual(Object.values(final).map(Number),[1000,1125,125]);
  console.log('Real PostgreSQL verified: ads compete safely with withdrawal and investment; concurrent acceptance holds once; normal and overrun settlements charge once and respect the approved cap.');
 }finally{await Promise.allSettled(clients.map(x=>x.end()));}
})().catch(e=>{console.error(e);process.exit(1);});
