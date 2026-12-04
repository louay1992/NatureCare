// «تحدّي الفريق»: a challenge the team's supervisor pays for from her own balance, on the real migration chain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('Team challenges',async t=>{
 const c=await company('tc');
 const {call,raw,count,as,one}=c;
 const page=role=>call(role,'select team_challenges()');
 const settings=data=>call('admin','select admin_goal_settings_save($1::jsonb)',[JSON.stringify(data)]);
 const saveDraft=(role,challenge,data)=>call(role,'select team_challenge_save($1,$2::jsonb)',[challenge,JSON.stringify(data)]);
 const found=async(role,challenge)=>(await page(role)).challenges.find(x=>x.id===challenge);
 const at=minutes=>new Date(Date.now()+minutes*60000).toISOString();
 const reward=(key,role,amount)=>call('admin',"select earnings_admin_adjust($1,$2,'reward',$3,'رصيد للاختبار')",[key,c.who(role).uid,amount]);
 const ledger=(challenge,kind)=>raw('select user_id,amount,dedupe_key from naturecare_private.ledger_entries where ref_id=$1 and kind=$2 order by id',[challenge,kind]);
 // The clock cannot be waited for: a published challenge is moved in time by shifting its own dates.
 const shift=(challenge,columns)=>raw('update naturecare_private.team_challenges set '+Object.entries(columns).map(([k,m])=>k+"=now()+interval '"+m+" minutes'").join(',')+' where id=$1',[challenge]);
 // Announces a challenge of the first team's supervisor, lets the named marketers join, and starts it.
 const start=async(challenge,data,joiners)=>{
  await saveDraft('sup',challenge,data);await call('sup','select team_challenge_publish($1)',[challenge]);
  for(const role of joiners)await call(role,'select team_challenge_join($1)',[challenge]);
  await shift(challenge,{join_closes_at:0,starts_at:0});
 };
 const byOrders=(title,target,prize)=>({title,metric:'orders',target,prize,join_closes_at:at(60),starts_at:at(60),ends_at:at(60*24*5)});
 try{
  await c.marketer('Mira',id(20),id(120),'Mira','0900000301',c.teams.A,'sup');
  await c.marketer('Rana',id(21),id(121),'Rana','0900000302',c.teams.A,'sup');
  await c.marketer('Lina',id(22),id(122),'Lina','0900000303',c.teams.A,'sup');
  await c.marketer('Dana',id(23),id(123),'Dana','0900000304',c.teams.A,'sup');
  await c.marketer('Zeina',id(24),id(124),'Zeina','0900000305',c.teams.B,'supB');
  const units={title:'أربعون عبوة ورد',metric:'product_units',target:40,product_id:id(1),prize:500000,join_closes_at:at(60),starts_at:at(60),ends_at:at(60*24*7)};

  await t.test('the section is off until the administration turns it on',async()=>{
   assert.deepEqual(await page('Mira'),{enabled:false});
   assert.deepEqual(await page('sup'),{enabled:false});
  });

  await t.test('a draft is the supervisor’s alone, holds no money, and must make sense before it is saved',async()=>{
   await assert.rejects(saveDraft('sup',id(900),units),/غير مفعّل/);
   await settings({team_challenges_enabled:true});
   const doc=await page('sup');
   assert.deepEqual([doc.enabled,doc.funding_enabled,doc.role,doc.teams.map(x=>Number(x.marketers))],[true,false,'sponsor',[4]]);
   assert.deepEqual([(await page('Mira')).role,(await page('manager')).role],['member','none']);
   const d=await saveDraft('sup',id(900),units);
   assert.deepEqual([d.state,d.phase,d.mine,d.metric,Number(d.target),Number(d.prize),d.currency,d.product.name,d.team],['draft','draft',true,'product_units',40,500000,'SYP','Rose','Team A']);
   assert.equal(await c.balance('sup'),0,'a draft moves nothing');
   assert.equal((await saveDraft('sup',id(900),{...units,title:'أربعون عبوة'})).title,'أربعون عبوة','a draft can be rewritten');
   assert.deepEqual((await page('sup')).challenges.map(x=>x.id),[id(900)]);
   assert.deepEqual((await page('Mira')).challenges,[],'her marketers do not see a draft');
   await assert.rejects(saveDraft('Mira',id(901),units),/مشرفة الفريق/);
   await assert.rejects(saveDraft('supB',id(901),{...units,team_id:c.teams.A}),/مشرفة الفريق/,'not another team’s supervisor');
   await assert.rejects(saveDraft('supB',id(900),{...units,team_id:c.teams.B}),/غير موجود/,'nor someone else’s draft');
   await assert.rejects(saveDraft('sup',id(901),{...units,title:''}),/اسماً/);
   await assert.rejects(saveDraft('sup',id(901),{...units,metric:'profit'}),/المقياس/);
   await assert.rejects(saveDraft('sup',id(901),{...units,target:2.5}),/هدف التحدّي/);
   await assert.rejects(saveDraft('sup',id(901),{...units,product_id:null}),/منتج/);
   await assert.rejects(saveDraft('sup',id(901),{...units,prize:1000.5}),/الجائزة/);
   await assert.rejects(saveDraft('sup',id(901),{...units,prize:0}),/الجائزة/);
   await assert.rejects(saveDraft('sup',id(901),{...units,ends_at:at(30)}),/المواعيد/);
   await assert.rejects(saveDraft('sup',id(901),{...units,join_closes_at:at(120)}),/المواعيد/);
   assert.equal(await count('select count(*) n from naturecare_private.team_challenges'),1);
  });

  await t.test('before announcing she sees what it will do: her balance before and after, the stock, the sharing rule, and every blocker in words',async()=>{
   const check=challenge=>call('sup','select team_challenge_check($1)',[challenge]);
   let k=await check(id(900));
   assert.deepEqual(k.blockers.map(b=>b.code),['funding_off','policy_close','policy_settle','balance']);
   assert.ok(k.blockers.every(b=>b.message.length>10));assert.equal(k.can_publish,false);
   assert.deepEqual([Number(k.balance.available),Number(k.balance.prize),Number(k.balance.after),k.balance.enough],[0,500000,-500000,false]);
   assert.deepEqual([k.stock.state,Number(k.stock.required),Number(k.stock.free)],['ok',40,2000]);
   assert.deepEqual([Number(k.sharing.marketers),k.sharing.rule,Number(k.sharing.if_equal),Number(k.sharing.if_one)],[4,'by_contribution',125000,500000]);
   await settings({challenge_close_policy:'at_end',challenge_value_basis:'company_price',challenge_settle_hours:0,challenge_funding_enabled:true});
   await reward(id(410),'sup',600000);
   k=await check(id(900));
   assert.deepEqual([k.blockers,k.can_publish,Number(k.balance.after)],[[],true,100000]);
   await saveDraft('sup',id(902),{...units,title:'سبعون عبوة زيت',product_id:id(4),target:70});
   k=await check(id(902));
   assert.deepEqual([k.blockers.map(b=>b.code),k.stock.state,Number(k.stock.required),Number(k.stock.free)],[['stock_short'],'short',70,60]);
   await saveDraft('sup',id(902),{...units,title:'طلبات بعبوتَي زيت',metric:'product_orders',product_id:id(4),min_qty:2,target:31});
   assert.deepEqual([(await check(id(902))).stock.state,Number((await check(id(902))).stock.required)],['short',62],'thirty-one orders of two need sixty-two');
   await saveDraft('sup',id(902),{...units,title:'طلبات بعبوتَي زيت',metric:'product_orders',product_id:id(4),min_qty:2,target:30});
   assert.deepEqual((await check(id(902))).blockers,[]);
   await raw('update warehouses set province_id=null');
   k=await check(id(902));
   assert.deepEqual([k.blockers.map(b=>b.code),k.stock.state,k.stock.free],[['stock_unknown'],'unknown',null],'no data is not a pass');
   await raw('update warehouses set province_id=$1',[c.province]);
   await saveDraft('sup',id(902),{title:'عشرون طلباً',metric:'orders',target:20,prize:1000,join_closes_at:at(60),starts_at:at(60),ends_at:at(60*24*5)});
   assert.equal((await check(id(902))).stock.state,'not_needed');
   await settings({challenge_max_prize:400000,challenge_max_days:3});
   assert.deepEqual((await check(id(900))).blockers.map(b=>b.code),['too_long','prize_cap']);
   await settings({challenge_max_prize:null,challenge_max_days:31});
   await shift(id(902),{join_closes_at:-1});
   assert.deepEqual((await check(id(902))).blockers.map(b=>b.code),['join_past']);
   await assert.rejects(call('supB','select team_challenge_check($1)',[id(900)]),/غير موجود/);
   assert.equal(await c.balance('sup'),600000,'checking moves nothing');
  });

  await t.test('announcing holds the whole prize in the same step, once; without the balance or the administration’s switch nothing is announced',async()=>{
   const publish=(role,challenge)=>call(role,'select team_challenge_publish($1)',[challenge]);
   await saveDraft('sup',id(903),{...units,title:'جائزة أكبر من الرصيد',prize:700000});
   await assert.rejects(publish('sup',id(903)),/لا يكفي/);
   assert.deepEqual([await c.balance('sup'),(await found('sup',id(903))).state],[600000,'draft']);
   await settings({challenge_funding_enabled:false});
   await assert.rejects(publish('sup',id(900)),/لم تفعّل الإدارة/);
   await settings({challenge_funding_enabled:true});
   await assert.rejects(publish('supB',id(900)),/غير موجود/);
   const d=await publish('sup',id(900));
   assert.deepEqual([d.state,d.phase,d.stock.state],['open','joining','ok']);
   assert.deepEqual([Number(d.hold.held),Number(d.hold.released),Number(d.hold.paid)],[500000,0,0]);
   assert.deepEqual([d.terms.close_policy,d.terms.settle_hours,d.terms.sharing,d.terms.counts.new_orders_only,Number(d.terms.prize)],['at_end',0,'by_contribution',true,500000]);
   assert.equal(await c.balance('sup'),100000);
   assert.deepEqual((await ledger(id(900),'challenge_hold')).map(e=>[e.user_id,Number(e.amount),e.dedupe_key]),[[c.who('sup').uid,-500000,'challenge:hold:'+id(900)]]);
   await publish('sup',id(900));
   assert.equal(await c.balance('sup'),100000,'announcing twice holds once');
   const statement=await call('sup','select earnings_my_statement()');
   assert.deepEqual([Number(statement.balance),Number(statement.challenge_held)],[100000,500000]);
   assert.ok(statement.entries.some(e=>e.kind==='challenge_hold'&&Number(e.amount)===-500000));
   assert.equal(Number((await call('Mira','select earnings_my_statement()')).challenge_held),0);
   await assert.rejects(saveDraft('sup',id(900),{...units,prize:1}),/لا تتغير/,'announced terms are final');
   await saveDraft('sup',id(902),{title:'عشرون طلباً',metric:'orders',target:20,prize:1000,join_closes_at:at(60),starts_at:at(60),ends_at:at(60*24*5)});
   await assert.rejects(publish('sup',id(902)),/تحدٍّ معلن/,'one announced challenge per team');
   const seen=await found('Mira',id(900));
   assert.deepEqual([seen.state,seen.mine,seen.sponsor,'hold' in seen,'stock' in seen,'stock' in seen.terms],['open',false,'هدى المشرفة',false,false,false]);
   assert.equal(await found('Zeina',id(900)),undefined,'another team does not see it');
   assert.equal(await count("select count(*) n from naturecare_private.marketer_notices where kind='system' and title like 'تحدٍّ جديد%'"),4,'each marketer of the team is told');
   await call('admin',"select earnings_save_settings('{\"enabled\":true,\"min\":5}'::jsonb)");
   await assert.rejects(call('sup','select earnings_request_withdrawal($1,200000)',[id(420)]),/أكبر من الرصيد/,'held money cannot be withdrawn');
  });

  await t.test('joining is her choice until the announced time; the list shows who joined, never what each added',async()=>{
   const join=(role,challenge)=>call(role,'select team_challenge_join($1)',[challenge]);
   let d=await found('Mira',id(900));
   assert.deepEqual([d.joined,d.can_join,d.can_leave,d.members],[false,true,false,[]]);
   d=await join('Mira',id(900));
   assert.deepEqual([d.joined,d.can_join,d.can_leave,d.members],[true,false,true,[{name:'Mira',me:true}]]);
   await join('Mira',id(900));
   assert.equal(await count('select count(*) n from naturecare_private.team_challenge_members where challenge_id=$1',[id(900)]),1,'joining twice is one place');
   await join('Rana',id(900));
   d=await call('Rana','select team_challenge_leave($1)',[id(900)]);
   assert.deepEqual([d.joined,d.members],[false,[{name:'Mira',me:false}]],'she may step back while joining is open');
   for(const role of ['Rana','Lina','Dana'])await join(role,id(900));
   await assert.rejects(join('Zeina',id(900)),/غير موجود/,'not a marketer of another team');
   await assert.rejects(join('sup',id(900)),/للمسوّقات/,'not the supervisor who pays for it');
   await assert.rejects(join('Mira',id(902)),/غير موجود/,'not a draft');
   d=await found('sup',id(900));
   assert.deepEqual([d.can_join,d.joined,d.members.map(m=>m.name)],[false,false,['Mira','Rana','Lina','Dana']]);
   assert.equal(JSON.stringify((await found('Mira',id(900))).members).includes('contribution'),false);
   await shift(id(900),{join_closes_at:-2,starts_at:-1});
   await c.marketer('Nour',id(25),id(125),'Nour','0900000306',c.teams.A,'sup');
   await assert.rejects(join('Nour',id(900)),/انتهى وقت الانضمام/,'the server’s clock decides');
   await assert.rejects(call('Dana','select team_challenge_leave($1)',[id(900)]),/أُغلق الانضمام/);
   d=await found('Nour',id(900));
   assert.deepEqual([d.phase,d.can_join,d.joined,d.members.length],['running',false,false,4]);
  });

  await t.test('progress counts delivered new customer orders of those who joined; she sees the team’s total and her own part only',async()=>{
   await c.sell('Mira',id(60),16);
   await c.sell('Rana',id(61),12);
   await c.sell('Lina',id(62),5);
   await c.sell('Nour',id(63),9);
   await c.sell('Zeina',id(64),7);
   await c.place('Dana',id(65),[{product_id:id(1),qty:4,profit:2}]);
   await c.sell('Dana',id(66),3,id(4));
   let d=await found('Mira',id(900));
   assert.deepEqual([Number(d.total),Number(d.percent),Number(d.my.contribution)],[33,82,16],'not Nour who did not join, not another team, not an order still on its way, not another product');
   assert.deepEqual(Object.keys(d.my).sort(),['contribution','estimated_share','share','share_state']);
   assert.equal('rows' in d,false,'a marketer never gets the others’ contributions');
   assert.equal(Number((await found('Dana',id(900))).my.contribution),0);
   d=await found('sup',id(900));
   assert.deepEqual(d.rows.map(r=>[r.name,Number(r.contribution)]),[['Mira',16],['Rana',12],['Lina',5],['Dana',0]]);
   const back=await c.sell('Lina',id(67),3);
   assert.equal(Number((await found('sup',id(900))).total),36);
   await c.giveBack(back);
   assert.equal(Number((await found('sup',id(900))).total),33,'a returned order adds nothing');
   await raw("update orders set created_at=now()-interval '3 hours' where id=(select id from orders where membership_id=$1 and status='delivered' limit 1)",[c.members.Rana]);
   assert.equal(Number((await found('sup',id(900))).total),21,'an order placed before the challenge started is not counted');
   await raw("update orders set created_at=now() where membership_id=$1",[c.members.Rana]);
   assert.equal(Number((await call('sup','select earnings_my_statement()')).challenge_held),500000,'the prize stays held while the challenge runs');
  });

  await t.test('at the end with the target reached the prize is shared by contribution: 500,000 × [16,12,8,4] ÷ 40, and the supervisor pays once',async()=>{
   const split=async(prize,parts)=>(await raw('select naturecare_private.challenge_split($1,$2::numeric[]) s',[prize,parts]))[0].s.map(Number);
   assert.deepEqual(await split(500000,[16,12,8,4]),[200000,150000,100000,50000]);
   assert.deepEqual(await split(1000,[1,1,1]),[334,333,333],'the pound left over goes to whoever joined first');
   assert.deepEqual(await split(100,[1,1,1,1,1,1,1]),[15,15,14,14,14,14,14]);
   assert.deepEqual(await split(1000,[0,3,0]),[0,1000,0]);
   assert.deepEqual([await split(500,[]),await split(500,[0,0])],[[],[]]);
   await c.sell('Lina',id(68),3);
   await c.deliver((await raw("select id from orders where membership_id=$1 and status not in ('delivered','cancelled','returned')",[c.members.Dana]))[0].id);
   let d=await found('Mira',id(900));
   assert.deepEqual([Number(d.total),Number(d.percent),d.state,Number(d.my.estimated_share),d.my.share],[40,100,'open',200000,null],'until the end it is an estimate');
   assert.deepEqual(await ledger(id(900),'challenge_share'),[]);
   await shift(id(900),{ends_at:0});
   d=await found('sup',id(900));
   assert.deepEqual([d.state,d.phase,Number(d.total)],['settled','done',40]);
   assert.deepEqual(d.rows.map(r=>[r.name,Number(r.contribution),Number(r.share),r.share_state]),[['Mira',16,200000,'paid'],['Rana',12,150000,'paid'],['Lina',8,100000,'paid'],['Dana',4,50000,'paid']]);
   assert.deepEqual([Number(d.hold.held),Number(d.hold.paid),Number(d.hold.released)],[500000,500000,0]);
   const paid=await ledger(id(900),'challenge_share');
   assert.deepEqual(paid.map(e=>Number(e.amount)),[200000,150000,100000,50000]);
   assert.deepEqual(paid.map(e=>e.user_id),['Mira','Rana','Lina','Dana'].map(r=>c.who(r).uid));
   assert.equal(paid[0].dedupe_key,'challenge:share:'+id(900)+':'+c.members.Mira);
   assert.equal(await count("select count(*) n from naturecare_private.ledger_entries where ref_id=$1 and user_id=$2",[id(900),c.who('sup').uid]),1,'only the hold: she is not charged a second time');
   assert.equal(Number((await call('sup','select earnings_my_statement()')).challenge_held),0);
   await page('Mira');await page('sup');
   assert.equal((await ledger(id(900),'challenge_share')).length,4,'reading it again pays nothing again');
   d=await found('Mira',id(900));
   assert.deepEqual([d.state,Number(d.my.share),d.my.share_state,d.my.estimated_share,'rows' in d],['settled',200000,'paid',null,false]);
   assert.ok((await call('Mira','select earnings_my_statement()')).entries.some(e=>e.kind==='challenge_share'&&Number(e.amount)===200000));
   assert.equal(await count('select count(*) n from naturecare_private.team_challenge_orders where challenge_id=$1',[id(900)]),5);
   assert.equal(await count("select count(*) n from naturecare_private.marketer_notices where title='اكتمل تحدّي الفريق'"),4);
  });

  await t.test('a target that is not reached gives the whole prize back, once: three of four orders is not three quarters of the prize',async()=>{
   const before=await c.balance('sup');
   await start(id(902),byOrders('أربعة طلبات',4,1000),['Mira','Rana','Lina']);
   assert.equal(await c.balance('sup'),before-1000);
   for(const [role,key] of [['Mira',70],['Rana',71],['Lina',72]])await c.sell(role,id(key),1);
   let d=await found('sup',id(902));
   assert.deepEqual([d.state,Number(d.total),Number(d.percent)],['open',3,75]);
   await shift(id(902),{ends_at:0});
   d=await found('sup',id(902));
   assert.deepEqual([d.state,d.close_reason,d.phase],['failed','not_reached','done']);
   assert.deepEqual([Number(d.hold.held),Number(d.hold.released),Number(d.hold.paid)],[1000,1000,0]);
   assert.deepEqual((await ledger(id(902),'challenge_release')).map(e=>[e.user_id,Number(e.amount),e.dedupe_key]),[[c.who('sup').uid,1000,'challenge:release:'+id(902)]]);
   assert.deepEqual(await ledger(id(902),'challenge_share'),[],'nobody is paid a part of an unreached target');
   await page('sup');await page('Mira');
   assert.equal((await ledger(id(902),'challenge_release')).length,1,'released once');
   assert.equal(await c.balance('sup')-before,30,'the prize is back in full; only her own profit on the three orders was added');
   d=await found('Mira',id(902));
   assert.deepEqual([d.state,d.my.share,Number(d.my.contribution)],['failed',null,1]);
   assert.equal(await count("select count(*) n from naturecare_private.marketer_notices where title='انتهى تحدّي الفريق'"),3,'those who joined are told, without blame');
   await saveDraft('sup',id(904),byOrders('لم تنضم أي مسوّقة',2,500));await call('sup','select team_challenge_publish($1)',[id(904)]);
   await shift(id(904),{join_closes_at:-2,starts_at:-1});
   d=await found('sup',id(904));
   assert.deepEqual([d.state,d.close_reason,Number(d.hold.released)],['failed','no_members',500]);
  });

  await t.test('closing at the target: counting stops with the order that reached it, a return in the waiting time reopens it, and shares are final only after that time',async()=>{
   await settings({challenge_close_policy:'at_target',challenge_settle_hours:24});
   await start(id(905),{...units,title:'عشر عبوات',target:10,prize:1000},['Mira','Rana','Lina']);
   await settings({challenge_close_policy:'at_end',challenge_settle_hours:0});
   await c.sell('Mira',id(80),4);const second=await c.sell('Rana',id(81),4);
   assert.equal((await found('sup',id(905))).state,'open');
   await c.sell('Lina',id(82),4);
   let d=await found('sup',id(905));
   assert.deepEqual([d.state,d.phase,Number(d.total),d.terms.close_policy,d.terms.settle_hours],['reached','settling',12,'at_target',24],'what was announced holds after the administration changes its policy');
   assert.equal(new Date(d.settle_due_at)-new Date(d.reached_at),24*3600*1000);
   assert.deepEqual(await ledger(id(905),'challenge_share'),[],'nothing is paid in the waiting time');
   await c.giveBack(second);
   d=await found('sup',id(905));
   assert.deepEqual([d.state,Number(d.total),d.reached_at],['open',8,null],'under the target again, with time left to reach it');
   await c.sell('Rana',id(83),4);
   await c.sell('Mira',id(84),6);
   d=await found('sup',id(905));
   assert.deepEqual([d.state,Number(d.total),d.rows.map(r=>Number(r.contribution)),d.rows.map(r=>Number(r.estimated_share))],['reached',12,[4,4,4],[334,333,333]],'the order after the one that reached the target is not counted');
   assert.equal(Number((await found('Mira',id(905))).my.estimated_share),334);
   // A day and an hour later.
   await raw("update orders set created_at=created_at-interval '25 hours',delivered_at=delivered_at-interval '25 hours' where id in (select order_id from naturecare_private.challenge_rows((select x from naturecare_private.team_challenges x where x.id=$1)))",[id(905)]);
   await raw("update naturecare_private.team_challenges set join_closes_at=join_closes_at-interval '25 hours',starts_at=starts_at-interval '25 hours' where id=$1",[id(905)]);
   d=await found('sup',id(905));
   assert.deepEqual([d.state,Number(d.total),d.rows.map(r=>[r.name,Number(r.share)])],['settled',12,[['Mira',334],['Rana',333],['Lina',333]]],'1,000 over three equal parts; the real total of 12 is used, not the target of 10');
   assert.deepEqual([Number(d.hold.held),Number(d.hold.paid),Number(d.hold.released)],[1000,1000,0]);
   const events=(await raw('select kind from naturecare_private.team_challenge_events where challenge_id=$1 order by id',[id(905)])).map(e=>e.kind).filter(k=>k!=='joined');
   assert.deepEqual(events,['published','reached','reopened','reached','settled']);
  });

  await t.test('a return after the shares were paid takes nothing back; the administration sees it as a signal, with every challenge and where its prize is',async()=>{
   await assert.rejects(call('sup','select admin_team_challenges()'),/للإدارة فقط/);
   const before=await c.balance('Mira');
   const order=(await raw('select order_id from naturecare_private.team_challenge_orders where challenge_id=$1 and member_id=$2',[id(905),c.members.Mira]))[0].order_id;
   await c.giveBack(order);
   assert.equal(before-await c.balance('Mira'),8,'only the profit of the returned order goes back, never her share');
   assert.equal((await ledger(id(905),'challenge_share')).length,3);
   let admin=await call('admin','select admin_team_challenges()');
   let row=admin.challenges.find(x=>x.id===id(905));
   assert.deepEqual([row.state,row.signals,row.rows.map(r=>Number(r.share))],['settled',[{code:'returned_after_settlement',count:1}],[334,333,333]]);
   assert.deepEqual(row.events.map(e=>e.kind),['published','reached','reopened','reached','settled']);
   assert.deepEqual(admin.challenges.map(x=>x.id).sort(),[id(900),id(902),id(904),id(905)],'drafts are not the administration’s business');
   assert.deepEqual(admin.challenges.find(x=>x.id===id(900)).signals,[]);
   assert.deepEqual([Number(admin.held_total),admin.settings.challenge_funding_enabled],[0,true]);
   await start(id(906),byOrders('طلب واحد',1,200),['Mira','Rana']);
   assert.equal(Number((await call('admin','select admin_team_challenges()')).held_total),200);
   await c.sell('Mira',id(85),1);
   await shift(id(906),{ends_at:0});
   admin=await call('admin','select admin_team_challenges()');
   row=admin.challenges.find(x=>x.id===id(906));
   assert.deepEqual([row.state,row.signals,Number(admin.held_total)],['settled',[{code:'one_marketer_most',share:200}],0],'reading the list moves a challenge whose time has come');
  });

  await t.test('she can take back a draft, or a challenge nobody has joined yet; after that only the administration stops it, for a written reason, and the prize returns whole',async()=>{
   const cancel=(role,challenge)=>call(role,'select team_challenge_cancel($1)',[challenge]);
   const stop=(role,challenge,reason)=>call(role,'select admin_team_challenge_cancel($1,$2)',[challenge,reason]);
   let d=await cancel('sup',id(903));
   assert.deepEqual([d.state,d.close_reason],['cancelled','draft_discarded']);
   assert.equal(await found('sup',id(903)),undefined,'a discarded draft leaves her list');
   assert.equal(await count('select count(*) n from naturecare_private.ledger_entries where ref_id=$1',[id(903)]),0);
   await assert.rejects(cancel('supB',id(900)),/غير موجود/);
   const before=await c.balance('sup');
   await saveDraft('sup',id(907),byOrders('تراجعت عنه',3,300));await call('sup','select team_challenge_publish($1)',[id(907)]);
   assert.equal(await c.balance('sup'),before-300);
   d=await cancel('sup',id(907));
   assert.deepEqual([d.state,d.close_reason,Number(d.hold.released)],['cancelled','sponsor_before_join',300]);
   await cancel('sup',id(907));
   assert.deepEqual([await c.balance('sup'),(await ledger(id(907),'challenge_release')).length],[before,1]);
   await saveDraft('sup',id(908),byOrders('انضمّت إليه مسوّقة',3,400));await call('sup','select team_challenge_publish($1)',[id(908)]);
   await call('Mira','select team_challenge_join($1)',[id(908)]);
   await assert.rejects(cancel('sup',id(908)),/من الإدارة فقط/,'she cannot take a prize back from marketers who joined');
   await assert.rejects(stop('sup',id(908),'سبب كافٍ للإلغاء'),/للإدارة فقط/);
   await assert.rejects(stop('admin',id(908),'  '),/سبب الإلغاء/);
   await assert.rejects(stop('admin',id(902+1000),'تحدٍّ غير موجود'),/غير موجود/);
   assert.equal(await stop('admin',id(908),'خطأ في شروط التحدّي'),true);
   assert.equal(await stop('admin',id(908),'خطأ في شروط التحدّي'),false,'stopping twice releases once');
   d=await found('sup',id(908));
   assert.deepEqual([d.state,d.close_reason,Number(d.hold.released),await c.balance('sup')],['cancelled','خطأ في شروط التحدّي',400,before]);
   assert.equal(await count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and body like '%أُلغي التحدّي%'",[c.members.Mira]),1);
   assert.equal(await stop('admin',id(900),'محاولة بعد صرف الحصص'),false,'a settled challenge is never undone');
   assert.equal((await ledger(id(900),'challenge_share')).length,4);
  });

  await t.test('a share that cannot be paid waits for the administration, which pays it or returns it to the supervisor; the prize always adds up',async()=>{
   const settle=(role,challenge,member,action,reason)=>call(role,'select admin_team_challenge_share($1,$2,$3,$4)',[challenge,member,action,reason]);
   const suspend=(role,status)=>raw('update marketer_memberships set status=$2 where id=$1',[c.members[role],status]);
   const before=await c.balance('sup');
   await start(id(910),byOrders('حصة تنتظر',4,1000),['Mira','Rana','Lina']);
   for(const [role,key,qty] of [['Mira',120,1],['Mira',121,1],['Rana',122,1],['Lina',123,1]])await c.sell(role,id(key),qty);
   await suspend('Rana','suspended');
   const rana=await c.balance('Rana');
   await shift(id(910),{ends_at:0});
   let d=await found('sup',id(910));
   assert.deepEqual([d.state,d.rows.map(r=>[Number(r.share),r.share_state])],['settled',[[500,'paid'],[250,'held'],[250,'paid']]]);
   assert.deepEqual([Number(d.hold.held),Number(d.hold.paid),Number(d.hold.released)],[1000,750,0],'her part is not spread over the others');
   assert.equal(await c.balance('Rana'),rana);
   assert.equal(Number((await call('sup','select earnings_my_statement()')).challenge_held),250);
   let admin=await call('admin','select admin_team_challenges()');
   assert.deepEqual([admin.challenges.find(x=>x.id===id(910)).signals,Number(admin.held_total)],[[{code:'share_held',count:1}],250]);
   await assert.rejects(settle('sup',id(910),c.members.Rana,'pay','عاد حسابها فعّالاً'),/للإدارة فقط/);
   await assert.rejects(settle('admin',id(910),c.members.Rana,'burn','عاد حسابها فعّالاً'),/إجراء غير معروف/);
   await assert.rejects(settle('admin',id(910),c.members.Rana,'pay','لا'),/اكتب السبب/);
   await assert.rejects(settle('admin',id(910),c.members.Dana,'pay','لم تنضم أصلاً'),/الحصة غير موجودة/);
   assert.equal(await settle('admin',id(910),c.members.Mira,'release','حصة مصروفة سابقاً'),false,'a paid share is never touched');
   await suspend('Rana','approved');
   assert.equal(await settle('admin',id(910),c.members.Rana,'pay','عاد حسابها فعّالاً'),true);
   assert.equal(await settle('admin',id(910),c.members.Rana,'pay','عاد حسابها فعّالاً'),false);
   assert.equal(await settle('admin',id(910),c.members.Rana,'release','محاولة ثانية'),false,'decided once');
   assert.equal(await c.balance('Rana'),rana+250);
   admin=await call('admin','select admin_team_challenges()');
   d=admin.challenges.find(x=>x.id===id(910));
   assert.deepEqual([d.signals,Number(admin.held_total),Number(d.hold.paid),d.events.at(-1).kind,d.events.at(-1).data.reason],[[],0,1000,'share_pay','عاد حسابها فعّالاً']);
   await start(id(911),byOrders('حصة تعود',2,601),['Mira','Lina']);
   await c.sell('Mira',id(124),1);await c.sell('Lina',id(125),1);
   await suspend('Lina','suspended');
   await shift(id(911),{ends_at:0});
   d=await found('sup',id(911));
   assert.deepEqual(d.rows.map(r=>[Number(r.share),r.share_state]),[[301,'paid'],[300,'held']]);
   assert.equal(await settle('admin',id(911),c.members.Lina,'release','غادرت الفريق نهائياً'),true);
   await suspend('Lina','approved');
   d=await found('sup',id(911));
   assert.deepEqual([Number(d.hold.held),Number(d.hold.paid),Number(d.hold.released),d.rows[1].share_state],[601,301,300,'released'],'held = paid + released');
   assert.deepEqual((await ledger(id(911),'challenge_release')).map(e=>[e.user_id,Number(e.amount),e.dedupe_key]),[[c.who('sup').uid,300,'challenge:release:'+id(911)+':'+c.members.Lina]]);
   assert.equal(Number((await call('sup','select earnings_my_statement()')).challenge_held),0);
   assert.equal(await c.balance('sup')-before,-1000-301+60,'she paid what was shared, got back what was not, and earned her own profit on six orders');
   assert.equal(await count("select count(*) n from naturecare_private.ledger_entries where kind like 'challenge_%' and ref_id in ($1,$2) and amount<>0",[id(910),id(911)]),7,'two holds, four shares and one release: nothing else moved');
  });

  await t.test('nobody reaches a challenge from outside: another team sees nothing, a marketer never sees the prize ledger or another marketer’s part, and the tables are closed',async()=>{
   const mine=await found('Mira',id(910));
   assert.deepEqual([mine.rows,mine.hold,mine.stock,Object.keys(mine.my).sort()],[undefined,undefined,undefined,['contribution','estimated_share','share','share_state']]);
   assert.deepEqual(mine.members.map(m=>Object.keys(m).sort().join()),['me,name','me,name','me,name']);
   assert.equal((JSON.stringify(mine).match(/"contribution"/g)||[]).length,1,'only her own part is in what she receives');
   for(const role of ['Zeina','supB']){
    const other=await page(role);
    assert.deepEqual(other.challenges.filter(x=>x.team_id===c.teams.A),[],role+' is in another team');
   }
   assert.deepEqual([(await page('manager')).role,(await page('manager')).challenges],['none',[]],'a manager over the team is not its sponsor');
   await assert.rejects(call('Zeina','select team_challenge_join($1)',[id(910)]),/غير موجود/);
   await assert.rejects(call('supB','select team_challenge_check($1)',[id(910)]),/غير موجود/);
   await assert.rejects(call('supB','select team_challenge_save($1,$2::jsonb)',[id(910),JSON.stringify(byOrders('ليس لها',2,10))]),/غير موجود/);
   await assert.rejects(call('Mira','select team_challenge_save($1,$2::jsonb)',[id(930),JSON.stringify(byOrders('مسوّقة تموّل',2,10))]),/مشرف/);
   await as('Mira');
   for(const table of ['team_challenges','team_challenge_members','team_challenge_shares','team_challenge_orders','team_challenge_events','goal_settings'])
    await assert.rejects(one('select count(*) from naturecare_private.'+table),/permission denied/,table);
   await assert.rejects(one("select naturecare_private.challenge_advance('"+id(910)+"')"),/permission denied/);
   await assert.rejects(one("select naturecare_private.challenge_split(100,array[1,1]::numeric[])"),/permission denied/);
   await assert.rejects(one('select team_challenges_tick()'),/permission denied|does not exist/);
   await c.db.exec('reset role;set role anon');
   for(const q of ['select team_challenges()',"select team_challenge_join('"+id(910)+"')",'select admin_team_challenges()',"select admin_team_challenge_cancel('"+id(910)+"','سبب')"])
    await assert.rejects(one(q),/permission denied/,q);
   await c.db.exec('reset role');
   assert.equal(await count("select count(*) n from pg_tables where schemaname='naturecare_private' and tablename like 'team_challenge%' and not rowsecurity"),0);
  });

  await t.test('the scheduler moves challenges without anyone opening the page; turning the section off refuses every new step and never strands a held prize',async()=>{
   const tick=async()=>{await c.db.exec('reset role;set role service_role');return one('select team_challenges_tick()');};
   const before=await c.balance('sup');
   await start(id(912),byOrders('يغلقه المؤقّت',1,100),['Mira']);
   await c.sell('Mira',id(130),1);
   await shift(id(912),{ends_at:0});
   assert.equal(await tick(),1);
   assert.deepEqual((await raw('select state from naturecare_private.team_challenges where id=$1',[id(912)]))[0].state,'settled');
   assert.deepEqual([(await ledger(id(912),'challenge_share')).length,await tick()],[1,0],'nothing is left for the next run');
   await start(id(913),byOrders('أُوقف القسم وهو جارٍ',2,400),['Mira','Rana']);
   await c.sell('Mira',id(131),1);
   await saveDraft('sup',id(914),byOrders('مسودة قبل الإيقاف',2,50));
   await assert.rejects(settings({team_challenges_enabled:false}),/حجز الجوائز/,'funding is switched off first, or together');
   await settings({team_challenges_enabled:false,challenge_funding_enabled:false});
   assert.deepEqual(await page('sup'),{enabled:false});
   assert.deepEqual(await page('Mira'),{enabled:false});
   for(const [role,q,a] of [
     ['sup','select team_challenge_save($1,$2::jsonb)',[id(914),JSON.stringify(byOrders('تعديل',2,60))]],
     ['sup','select team_challenge_check($1)',[id(914)]],['sup','select team_challenge_publish($1)',[id(914)]],
     ['sup','select team_challenge_cancel($1)',[id(914)]],
     ['Lina','select team_challenge_join($1)',[id(913)]],['Rana','select team_challenge_leave($1)',[id(913)]]])
    await assert.rejects(call(role,q,a),/غير مفعّل/,q);
   let admin=await call('admin','select admin_team_challenges()');
   assert.deepEqual([Number(admin.held_total),admin.challenges.find(x=>x.id===id(913)).state],[400,'open'],'the administration still sees the held prize');
   await shift(id(913),{ends_at:0});
   assert.equal(await tick(),1);
   admin=await call('admin','select admin_team_challenges()');
   assert.deepEqual([Number(admin.held_total),admin.challenges.find(x=>x.id===id(913)).close_reason],[0,'not_reached']);
   assert.equal(await c.balance('sup')-before,-100+20,'the unreached prize came back while the section was off');
   await settings({team_challenges_enabled:true});
   const back=await page('sup');
   assert.deepEqual([back.enabled,back.funding_enabled,back.challenges.find(x=>x.id===id(914)).state],[true,false,'draft']);
   assert.deepEqual((await call('sup','select team_challenge_check($1)',[id(914)])).blockers.map(b=>b.code),['funding_off']);
  });
  await t.test('a supervisor never joins her own challenge, and one challenge that cannot move does not stop the others or strand a prize',async()=>{
   const tick=async()=>{await c.db.exec('reset role;set role service_role');return one('select team_challenges_tick()');};
   const stuck=async()=>Number((await raw("select count(*) n from naturecare_private.team_challenge_events where challenge_id=$1 and kind='stuck'",[id(921)]))[0].n);
   await settings({challenge_funding_enabled:true});
   await reward(id(830),'sup',500);
   // A marketer who was also made her team's supervisor cannot be a participant of the prize she pays.
   await raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('Zeina').uid,c.teams.B]);
   await reward(id(831),'Zeina',300);
   await saveDraft('Zeina',id(920),{...byOrders('تحدّي زينة',1,200),team_id:c.teams.B});
   await call('Zeina','select team_challenge_publish($1)',[id(920)]);
   await assert.rejects(call('Zeina','select team_challenge_join($1)',[id(920)]),/لا تنضمّين إلى تحدٍّ تموّلينه/);
   // Team A's challenge is broken on purpose; the scheduler still returns team B's unreached prize and records the stuck one.
   await saveDraft('sup',id(921),{...byOrders('تحدّي معطوب',2,100),team_id:c.teams.A});
   await call('sup','select team_challenge_publish($1)',[id(921)]);
   await raw("update naturecare_private.team_challenges set terms=terms||'{\"settle_hours\":\"x\"}' where id=$1",[id(921)]);
   await shift(id(920),{join_closes_at:-2,starts_at:-2,ends_at:0});
   await tick();
   assert.equal((await raw('select state from naturecare_private.team_challenges where id=$1',[id(920)]))[0].state,'failed');
   assert.equal(await stuck(),1,'recorded once for the administration');
   await tick();
   assert.equal(await stuck(),1,'not once per run');
   // Terms with no closing rule or waiting time close at the end instead of waiting for ever.
   await raw("update naturecare_private.team_challenges set terms=terms-'settle_hours'-'close_policy' where id=$1",[id(921)]);
   for(const role of ['Mira','Rana'])await call(role,'select team_challenge_join($1)',[id(921)]);
   await shift(id(921),{join_closes_at:0,starts_at:0});
   await c.sell('Mira',id(1201),1);await c.sell('Rana',id(1202),1);
   await shift(id(921),{ends_at:0});
   await tick();
   assert.deepEqual((await ledger(id(921),'challenge_share')).map(x=>Number(x.amount)),[50,50]);
   await raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('supB').uid,c.teams.B]);
  });
  await t.test('the value of sales is counted on the basis the administration chose: the company’s price, the marketer’s price, or what the customer is invoiced',async()=>{
   await reward(id(840),'sup',100);
   for(const basis of ['company_price','marketer_price','customer_invoice'])await settings({challenge_value_basis:basis});
   await assert.rejects(settings({challenge_value_basis:'anything'}),/أساس قيمة المبيعات غير معروف/);
   await start(id(930),{title:'قيمة المبيعات',metric:'sales_value',target:1000000,prize:100,team_id:c.teams.A,join_closes_at:at(60),starts_at:at(60),ends_at:at(60*24*5)},['Mira']);
   const order=await c.sell('Mira',id(1301),3);
   const unit=(await raw('select s.admin_price,s.marketer_price,s.marketer_profit from order_items i join order_price_snapshots s on s.item_id=i.id where i.order_id=$1',[order]))[0];
   const [company,marketer,profit]=[Number(unit.admin_price),Number(unit.marketer_price),Number(unit.marketer_profit)];
   assert.ok(company<marketer&&profit>0,'the three bases differ in this order');
   const total=async basis=>{
    await raw("update naturecare_private.team_challenges set terms=terms||jsonb_build_object('value_basis',$2::text) where id=$1",[id(930),basis]);
    return Number((await found('sup',id(930))).total);
   };
   assert.deepEqual([await total('company_price'),await total('marketer_price'),await total('customer_invoice')],[3*company,3*marketer,3*(marketer+profit)]);
   await call('admin','select admin_team_challenge_cancel($1,$2)',[id(930),'انتهى الاختبار']);
  });
 }finally{await c.db.close();}
});
