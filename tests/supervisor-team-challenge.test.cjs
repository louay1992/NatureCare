// «تحدّي الفريق» in the supervisor app, version 2 (owner's supervisor brief, sections 7.3–7.5): free joining until
// half the duration, counting from the later of the start and her joining, purchases from her balance counted and the
// supervisor's own sales left out, the origin team kept after a transfer, and the payout rules.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const at=minutes=>new Date(Date.now()+minutes*60000).toISOString();

async function studio(prefix){
  const c=await company(prefix);
  await c.marketer('Mira',id(20),id(120),'Mira','0900000301',c.teams.A,'sup');
  await c.marketer('Rana',id(21),id(121),'Rana','0900000302',c.teams.A,'sup');
  await c.call('admin','select admin_goal_settings_save($1::jsonb)',[JSON.stringify({team_challenges_enabled:true,challenge_funding_enabled:true,
    challenge_close_policy:'at_end',challenge_value_basis:'company_price',challenge_settle_hours:24})]);
  await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',100000,'رصيد للاختبار')",[id(410),c.who('sup').uid]);
  c.found=async(role,challenge)=>(await c.call(role,'select team_challenges()')).challenges.find(x=>x.id===challenge);
  c.shift=(challenge,columns)=>c.raw('update naturecare_private.team_challenges set '
    +Object.entries(columns).map(([k,m])=>k+"=now()+interval '"+m+" minutes'").join(',')+' where id=$1',[challenge]);
  return c;
}

test('new dates are checked on save and again on publication without disallowing early registration',async()=>{
  const c=await studio('tvs'), key=id(900);
  const draft={title:'مواعيد الفريق',metric:'orders',target:3,prize:1000,starts_at:at(60),join_closes_at:at(120),ends_at:at(2880)};
  const save=patch=>c.call('sup','select team_challenge_save($1,$2::jsonb)',[key,JSON.stringify({...draft,...patch})]);
  const review=()=>c.call('sup','select team_challenge_check($1)',[key]);
  await assert.rejects(save({starts_at:at(-1)}),/بداية الاحتساب/);
  await assert.rejects(save({join_closes_at:at(-1)}),/إغلاق الانضمام/);
  await assert.rejects(save({ends_at:at(32*1440)}),/أقصى مدة/);
  await assert.rejects(save({join_closes_at:at(1471)}),/نصف المدة/);
  await save({});
  assert.equal((await review()).can_publish,true);
  // The start has passed, but the join deadline and end are both still in the future.
  await c.shift(key,{starts_at:-1});
  const stale=await review();
  assert.equal(stale.can_publish,false);
  assert.deepEqual(stale.blockers.map(b=>b.code),['start_past']);
  await assert.rejects(c.call('sup','select team_challenge_publish($1)',[key]),/بداية الاحتساب/);
  await assert.rejects(c.call('sup','select team_challenge_publish_reviewed($1,$2)',[key,stale.revision]),/بداية الاحتساب/);
  assert.equal(await c.balance('sup'),100000);
  await save({join_closes_at:at(15)});
  const open=await c.call('sup','select team_challenge_publish($1)',[key]);
  assert.ok(Date.parse(open.join_closes_at)<Date.parse(open.starts_at));
  await c.call('Mira','select team_challenge_join($1)',[key]);
  assert.equal((await c.found('Mira',key)).joined,true);
});

test('a reviewed challenge can hold only the reviewed prize and schedule, once, for its supervisor',async()=>{
  const c=await studio('tvr'), key=id(900);
  const draft={title:'مراجعة التحدّي',metric:'orders',target:5,prize:1000,starts_at:at(60),join_closes_at:at(120),ends_at:at(2880)};
  const save=()=>c.call('sup','select team_challenge_save($1,$2::jsonb)',[key,JSON.stringify(draft)]);
  const review=()=>c.call('sup','select team_challenge_check($1)',[key]);
  const publish=(revision,role='sup')=>c.call(role,'select team_challenge_publish_reviewed($1,$2)',[key,revision]);
  await save();
  const first=await review();
  assert.equal(typeof first.revision,'string');
  await assert.rejects(publish(null),/تغيّرت المسوّدة/);
  await assert.rejects(publish(first.revision,'supB'),/غير موجود/);
  draft.join_closes_at=at(30);
  await save();
  await assert.rejects(publish(first.revision),/تغيّرت المسوّدة/);
  const next=await review();
  draft.prize=1200;
  await save();
  await assert.rejects(publish(next.revision),/تغيّرت المسوّدة/);
  assert.equal(await c.balance('sup'),100000);
  const latest=await review();
  const open=await publish(latest.revision);
  assert.equal(Date.parse(open.join_closes_at),Date.parse(draft.join_closes_at));
  assert.equal(Number(open.prize),1200);
  assert.equal((await publish(latest.revision)).state,'open');
  assert.equal(await c.balance('sup'),98800);
  assert.equal((await c.raw("select id from naturecare_private.ledger_entries where kind='challenge_hold' and ref_id=$1",[key])).length,1);
});

test('distinct challenges share a team, never a participant, and a reviewed eligible list is private and current',async()=>{
  const c=await studio('tvm');
  const save=n=>c.call('sup','select team_challenge_save($1,$2::jsonb)',[id(n),JSON.stringify({
    title:'تحدّي '+n,team_id:c.teams.A,metric:'orders',target:n-890,prize:1500,starts_at:at(60),ends_at:at(60*48)})]);
  const check=n=>c.call('sup','select team_challenge_check($1)',[id(n)]);
  const publish=(n,review)=>c.call('sup','select team_challenge_publish_reviewed($1,$2)',[id(n),review.revision]);
  const pool=role=>c.call(role,'select team_challenge_eligibility($1)',[c.teams.A]);
  for(const role of ['Mira','supB','manager','deputy'])await assert.rejects(pool(role),/مشرفة الفريق/);
  assert.deepEqual(await pool('sup'),{eligible:2,blocked:[]});
  await save(900);await save(901);
  const old=await check(901), first=await check(900);
  await publish(900,first);
  await c.call('Mira','select team_challenge_join($1)',[id(900)]);
  await assert.rejects(publish(901,old),/قائمة المسوّقات/);
  assert.equal((await publish(900,first)).state,'open','retries survive later enrolments');
  assert.equal(await c.balance('sup'),98500);
  const next=await check(901);
  assert.deepEqual(next.eligibility,{eligible:1,blocked:['Mira']});
  assert.deepEqual(next.eligibility,await pool('sup'));
  assert.deepEqual([next.sharing.marketers,next.sharing.if_equal],[1,1500]);
  await publish(901,next);
  const memberPage=await c.call('Mira','select team_challenges()');
  assert.equal(memberPage.challenges.filter(x=>x.state==='open').length,2);
  assert.equal(memberPage.challenges.find(x=>x.id===id(901)).can_join,false);
  assert.equal('eligibility' in memberPage,false);
  await assert.rejects(c.call('Mira','select team_challenge_join($1)',[id(901)]),/تحدٍّ آخر/);
  await c.call('Rana','select team_challenge_join($1)',[id(901)]);
  const report=await c.call('sup','select supervisor_member_performance($1,$2,30)',[c.teams.A,c.members.Mira]);
  assert.equal(report.challenge.title,'تحدّي 900','the report follows her membership even with two live challenges');
  await save(902);
  const blocked=await check(902);
  assert.deepEqual(blocked.eligibility,{eligible:0,blocked:['Mira','Rana']});
  assert.deepEqual([blocked.sharing.marketers,blocked.sharing.if_equal,blocked.can_publish],[0,null,false]);
  assert.deepEqual(blocked.blockers.map(b=>b.code),['all_busy']);
  await assert.rejects(publish(902,blocked),/مشاركات في تحدّيات/);
  await assert.rejects(c.call('sup','select team_challenge_publish($1)',[id(902)]),/مشاركات في تحدّيات/);
  assert.equal(await c.balance('sup'),97000);
  await c.call('Mira','select team_challenge_leave($1)',[id(900)]);
  const refreshed=await check(902);
  assert.deepEqual(refreshed.eligibility,{eligible:1,blocked:['Rana']});
  assert.equal((await publish(902,refreshed)).state,'open');
  assert.equal(await c.balance('sup'),95500);
});

test('she may join after the start until half the duration, and only what she sells after joining counts', async()=>{
  const c=await studio('tva');
  await c.call('sup','select team_challenge_save($1,$2::jsonb)',[id(900),JSON.stringify({title:'عشرة طلبات',metric:'orders',target:10,prize:1000,
    starts_at:at(1),ends_at:at(60*48)})]);
  const d=await c.call('sup','select team_challenge_publish($1)',[id(900)]);
  await c.call('Mira','select team_challenge_join($1)',[id(900)]);
  await c.shift(id(900),{starts_at:-60,join_closes_at:1400});
  await c.sell('Mira',id(60),1);
  await c.sell('Rana',id(61),1);
  await c.call('Rana','select team_challenge_join($1)',[id(900)]);
  await c.sell('Rana',id(62),1);
  const s=await c.found('sup',id(900));
  assert.deepEqual({closes:Date.parse(d.join_closes_at),total:Number(s.total),rows:s.rows.map(r=>[r.name,Number(r.contribution)])},
    {closes:Math.floor(Date.parse(d.starts_at)+(Date.parse(d.ends_at)-Date.parse(d.starts_at))/2),total:2,rows:[['Mira',1],['Rana',1]]});
});

test('her purchases from her balance count, and the supervisor\'s own sale does not', async()=>{
  const c=await studio('tvb');
  await c.raw('update public.commerce_settings set personal_orders_enabled=true where id');
  await c.raw(`select naturecare_private.ledger_add($1,'marketer','admin_reward',1000,null,null,'fixture',null,'tvb-seed')`,[id(120)]);
  await c.call('sup','select team_challenge_save($1,$2::jsonb)',[id(900),JSON.stringify({title:'خمسة طلبات',metric:'orders',target:5,prize:1000,
    starts_at:at(1),ends_at:at(60*48)})]);
  const d=await c.call('sup','select team_challenge_publish($1)',[id(900)]);
  await c.call('Mira','select team_challenge_join($1)',[id(900)]);
  await c.shift(id(900),{starts_at:-60,join_closes_at:1400});
  const items=JSON.stringify([{product_id:id(1),qty:1}]);
  const q=await c.call('Mira','select personal_order_quote($1,$2,$3)',[c.teams.A,c.area,items]);
  await c.deliver(await c.call('Mira','select personal_order_submit($1,$2,$3,$4,$5,$6)',[id(70),q.revision,c.teams.A,c.area,
    JSON.stringify({name:'Mira',phone:'0900000301',address:'Mazza street 1'}),items]));
  const sale=JSON.stringify([{product_id:id(1),qty:1,profit:5}]);
  const sq=await c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,sale]);
  await c.deliver(await c.call('sup','select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(71),sq.revision,c.province,c.area,
    JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),sale]));
  const s=await c.found('sup',id(900));
  assert.deepEqual({version:d.terms.version,source:d.terms.counts.source,total:Number(s.total),rows:s.rows.map(r=>[r.name,Number(r.contribution)])},
    {version:2,source:'customer_and_balance',total:1,rows:[['Mira',1]]});
});

test('it closes when the target is reached, before the end, and pays at once by contribution whatever the administration had set', async()=>{
  const c=await studio('tvc');
  await c.call('sup','select team_challenge_save($1,$2::jsonb)',[id(900),JSON.stringify({title:'طلبان',metric:'orders',target:2,prize:1001,
    starts_at:at(1),ends_at:at(60*48)})]);
  const d=await c.call('sup','select team_challenge_publish($1)',[id(900)]);
  for(const role of ['Mira','Rana'])await c.call(role,'select team_challenge_join($1)',[id(900)]);
  await c.shift(id(900),{starts_at:-60,join_closes_at:1400});
  await c.sell('Mira',id(60),1);
  await c.sell('Rana',id(61),1);
  const s=await c.found('sup',id(900));
  const paid=await c.raw("select user_id,amount from naturecare_private.ledger_entries where ref_id=$1 and kind='challenge_share' order by amount desc",[id(900)]);
  assert.deepEqual({policy:d.terms.close_policy,hours:d.terms.settle_hours,state:s.state,shares:s.rows.map(r=>[r.name,Number(r.share)]),
    paid:paid.map(e=>[e.user_id,Number(e.amount)])},
    {policy:'at_target',hours:0,state:'settled',shares:[['Mira',501],['Rana',500]],paid:[[c.who('Mira').uid,501],[c.who('Rana').uid,500]]});
});

test('before announcing she reads the exact terms and the rules in words, and nothing waits for a policy the brief already settled', async()=>{
  const c=await company('tvd');
  await c.marketer('Mira',id(20),id(120),'Mira','0900000301',c.teams.A,'sup');
  await c.call('admin','select admin_goal_settings_save($1::jsonb)',[JSON.stringify({team_challenges_enabled:true,challenge_funding_enabled:true})]);
  await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',5000,'رصيد للاختبار')",[id(410),c.who('sup').uid]);
  await c.call('sup','select team_challenge_save($1,$2::jsonb)',[id(900),JSON.stringify({title:'ثلاثة طلبات',metric:'orders',target:3,prize:900,
    starts_at:at(10),ends_at:at(60*24)})]);
  const k=await c.call('sup','select team_challenge_check($1)',[id(900)]);
  const d=await c.call('sup','select team_challenge_publish($1)',[id(900)]);
  const {stock:_a,...announced}=d.terms,{stock:_b,...previewed}=k.terms||{};
  assert.deepEqual({blockers:k.blockers.map(b=>b.code),terms:previewed,rules:(k.rules||[]).map(r=>r.code),worded:(k.rules||[]).every(r=>r.text.length>20)},
    {blockers:[],terms:announced,rules:['join','counts','returns','close','payout','after_payout','transfer'],worded:true});
});

test('moved to another team she stays in the challenge she joined and her orders keep counting; one live challenge at a time; a new supervisor reads it', async()=>{
  const c=await studio('tve');
  await c.marketer('Zeina',id(24),id(124),'Zeina','0900000305',c.teams.B,'supB');
  await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',5000,'رصيد للاختبار')",[id(411),c.who('supB').uid]);
  const save=(role,key,title)=>c.call(role,'select team_challenge_save($1,$2::jsonb)',[key,JSON.stringify({title,metric:'orders',target:5,prize:500,
    starts_at:at(1),ends_at:at(60*48)})]);
  await save('sup',id(900),'خمسة طلبات');await c.call('sup','select team_challenge_publish($1)',[id(900)]);
  await save('supB',id(901),'خمسة طلبات للفريق ب');await c.call('supB','select team_challenge_publish($1)',[id(901)]);
  await c.call('Mira','select team_challenge_join($1)',[id(900)]);
  for(const k of [900,901])await c.shift(id(k),{starts_at:-60,join_closes_at:1400});
  await c.call('admin','select marketer_transfer($1,$2,$3,$4)',[id(800),c.members.Mira,c.teams.B,'قرب السكن']);
  await c.sell('Mira',id(60),1);
  await assert.rejects(c.call('Mira','select team_challenge_join($1)',[id(901)]),/تحدٍّ آخر/);
  await c.raw('update public.sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('supB').uid,c.teams.A]);
  const s=await c.found('sup',id(900)),mine=await c.found('Mira',id(900)),next=await c.found('supB',id(900));
  assert.deepEqual({total:Number(s.total),rows:s.rows.map(r=>[r.name,Number(r.contribution)]),hers:mine&&Number(mine.my.contribution),
    next:next&&[next.mine,Number(next.total)]},{total:1,rows:[['Mira',1]],hers:1,next:[false,1]});
  await assert.rejects(c.call('sup','select team_challenge_eligibility($1)',[c.teams.A]),/مشرفة الفريق/);
  assert.equal((await c.call('sup','select team_challenge_check($1)',[id(900)])).eligibility,null);
  assert.deepEqual(await c.call('supB','select team_challenge_eligibility($1)',[c.teams.B]),{eligible:1,blocked:['Mira']});
  for(const n of [61,62,63,64])await c.sell('Mira',id(n),1);
  assert.equal((await c.found('sup',id(900))).state,'settled');
  assert.equal((await c.found('Mira',id(901))).can_join,true);
  assert.equal((await c.call('Mira','select team_challenge_join($1)',[id(901)])).joined,true);
});

test('a moved marketer\'s page names the team she is in now, so the app can say the challenge she stays in is her former team\'s', async()=>{
  const c=await studio('tvm');
  await c.call('admin','select marketer_transfer($1,$2,$3,$4)',[id(801),c.members.Mira,c.teams.B,'قرب السكن']);
  assert.deepEqual([(await c.call('Mira','select team_challenges()')).my_team_id,(await c.call('Rana','select team_challenges()')).my_team_id],[c.teams.B,c.teams.A]);
});

test('a piece returned after the prize was shared takes nothing back from her share, reverses her usual profit, and signals the administration', async()=>{
  const c=await studio('tvf');
  await c.call('sup','select team_challenge_save($1,$2::jsonb)',[id(900),JSON.stringify({title:'طلب واحد',metric:'orders',target:1,prize:300,
    starts_at:at(1),ends_at:at(60*48)})]);
  await c.call('sup','select team_challenge_publish($1)',[id(900)]);
  await c.call('Mira','select team_challenge_join($1)',[id(900)]);
  await c.shift(id(900),{starts_at:-60,join_closes_at:1400});
  const o=await c.sell('Mira',id(60),2);
  assert.equal((await c.found('sup',id(900))).state,'settled');
  const before=await c.balance('Mira');
  const ctx=await c.call('admin','select order_return_context($1)',[o]);
  await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[id(61),o,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'أعادت الزبونة قطعة',true]);
  const row=(await c.call('admin','select admin_team_challenges()')).challenges.find(x=>x.id===id(900));
  const shares=await c.raw("select amount from naturecare_private.ledger_entries where ref_id=$1 and kind='challenge_share'",[id(900)]);
  assert.deepEqual({lost:before-await c.balance('Mira'),shares:shares.map(e=>Number(e.amount)),signals:row.signals},
    {lost:2,shares:[300],signals:[{code:'returned_after_settlement',count:1}]});
});

test('the supervisor is told in her own inbox when a marketer joins, when the prize is shared, and when it comes back to her', async()=>{
  const c=await studio('tvg');
  const announce=async(key,title,target)=>{
    await c.call('sup','select team_challenge_save($1,$2::jsonb)',[key,JSON.stringify({title,metric:'orders',target,prize:200,starts_at:at(1),ends_at:at(60*48)})]);
    await c.call('sup','select team_challenge_publish($1)',[key]);
  };
  await announce(id(900),'طلب واحد',1);
  await c.call('Mira','select team_challenge_join($1)',[id(900)]);
  await c.shift(id(900),{starts_at:-60,join_closes_at:1400});
  await c.sell('Mira',id(60),1);
  await c.found('sup',id(900));
  await announce(id(901),'لم تنضم أحد',3);
  await c.shift(id(901),{starts_at:-60,join_closes_at:-1});
  await c.found('sup',id(901));
  const inbox=await c.raw("select kind,ref_id,body from naturecare_private.leader_notices where user_id=$1 and kind like 'challenge%' order by created_at",[c.who('sup').uid]);
  assert.deepEqual(inbox.map(n=>[n.kind,n.ref_id]),[['challenge_joined',id(900)],['challenge_settled',id(900)],['challenge_failed',id(901)]]);
  assert.match(inbox[0].body,/Mira/);
  assert.match(inbox[2].body,/200/);
});

test('the administration sees whether the scheduler that shares and returns prizes is installed and when it last ran, instead of assuming it', async()=>{
  const c=await studio('tvh');
  const {scheduler}=await c.call('admin','select admin_team_challenges()');
  assert.deepEqual(scheduler,{installed:false,job:'naturecare-team-challenges',schedule:null,active:null,last_run_at:null,last_status:null});
});
