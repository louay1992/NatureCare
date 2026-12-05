// «أهدافي»: the personal goal on the real migration chain.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('Personal goals',async t=>{
 const c=await company('mg');
 const {call,raw,count,as,one}=c;
 const home=role=>call(role,'select goals_home()');
 const saveGoal=(role,goal,data)=>call(role,'select goal_save($1,$2::jsonb)',[goal,JSON.stringify(data)]);
 const goalOf=(doc,goal)=>doc.goals.find(g=>g.id===goal);
 const day=async(offset=0)=>(await raw("select ((now() at time zone 'Asia/Damascus')::date+$1::int)::text d",[offset]))[0].d;
 const figures=g=>[Number(g.confirmed),Number(g.percent),Number(g.expected),Number(g.remaining)];
 try{
  await c.marketer('Mira',id(20),id(120),'Mira','0900000301',c.teams.A,'sup');
  await c.marketer('Rana',id(21),id(121),'Rana','0900000302',c.teams.A,'sup');
  // The test reads Damascus days once; a run that would cross midnight there starts just after it instead.
  const toMidnight=Number((await raw("select extract(epoch from date_trunc('day',now() at time zone 'Asia/Damascus')+interval '1 day'-(now() at time zone 'Asia/Damascus')) s"))[0].s);
  if(toMidnight<120)await new Promise(r=>setTimeout(r,(toMidnight+1)*1000));
  const today=await day(),monthEnd=await day(29);
  const income={title:'تجهيز ركن العمل',reason:'طاولة وكرسي للتصوير',icon:'home',metric:'profit',target:600,starts_on:today,ends_on:monthEnd};

  await t.test('the section is off until the administration turns it on',async()=>{
   const doc=await home('Mira');
   assert.equal(doc.enabled,false);
   assert.equal('goals' in doc,false,'no goal data while the section is off');
  });

  await t.test('only the administration turns it on; the switch is audited, and no prize is held before its policies are decided',async()=>{
   await assert.rejects(call('Mira',"select admin_goal_settings_save('{\"personal_goals_enabled\":true}'::jsonb)"),/للإدارة فقط/);
   const saved=await call('admin',"select admin_goal_settings_save('{\"personal_goals_enabled\":true}'::jsonb)");
   assert.equal(saved.personal_goals_enabled,true);assert.equal(saved.team_challenges_enabled,false);assert.equal(saved.challenge_funding_enabled,false);
   assert.ok(await count("select count(*) n from commerce_audit_log where entity_kind='goal_settings'")>=1);
   await assert.rejects(call('admin',"select admin_goal_settings_save('{\"challenge_funding_enabled\":true}'::jsonb)"),/سياسة/);
   assert.equal((await home('Mira')).enabled,true);
  });

  await t.test('600 target: 390 confirmed is 65%, 90 waiting stays apart, 210 remain; delivering the rest gives 480 = 80%',async()=>{
   let g=goalOf(await saveGoal('Mira',id(500),income),id(500));
   assert.deepEqual([g.title,g.metric,g.currency,g.state,g.is_primary,g.phase],['تجهيز ركن العمل','profit','SYP','active',true,'running']);
   assert.deepEqual(figures(g),[0,0,0,600]);
   await c.sell('Mira',id(50),195);
   const waiting=await c.place('Mira',id(51),[{product_id:id(1),qty:45,profit:2}]);
   g=goalOf(await home('Mira'),id(500));
   assert.deepEqual(figures(g),[390,65,90,210],'what waits for delivery is never inside the percentage or the remainder');
   assert.deepEqual([Number(g.expected_orders),Number(g.orders)],[1,1]);
   await c.deliver(waiting);
   g=goalOf(await home('Mira'),id(500));
   assert.deepEqual(figures(g),[480,80,0,120]);assert.equal(Number(g.orders),2);
  });

  await t.test('only earned profit moves the goal: not the same delivery again, a withdrawal, a reward, a deduction or a cancelled order',async()=>{
   const delivered=(await raw("select id from orders where status='delivered' order by delivered_at limit 1"))[0].id;
   await as('cap1');await assert.rejects(one('select deliver_order($1,null)',[delivered]));
   await call('admin',"select earnings_save_settings('{\"enabled\":true,\"min\":5}'::jsonb)");
   await call('Mira','select earnings_request_withdrawal($1,100)',[id(401)]);
   await call('admin',"select earnings_admin_adjust($1,$2,'reward',250,'مكافأة شهرية')",[id(402),c.who('Mira').uid]);
   await call('admin',"select earnings_admin_adjust($1,$2,'deduction',40,'تسوية قديمة')",[id(403),c.who('Mira').uid]);
   assert.equal(await c.balance('Mira'),480-100+250-40,'the wallet moved');
   assert.deepEqual(figures(goalOf(await home('Mira'),id(500))),[480,80,0,120],'the earned goal did not');
   const open=await c.place('Mira',id(53),[{product_id:id(1),qty:5,profit:2}]);
   assert.equal(Number(goalOf(await home('Mira'),id(500)).expected),10);
   await call('cap1','select cancel_order($1,$2)',[open,'الزبون ألغى']);
   const g=goalOf(await home('Mira'),id(500));
   assert.deepEqual([Number(g.expected),Number(g.expected_orders)],[0,0],'a cancelled order leaves what was waiting');
  });

  await t.test('each order shows what it added, once; a return shows as a reversal of that order; nobody else can open the page',async()=>{
   const extra=await c.sell('Mira',id(52),10);
   let d=await call('Mira','select goal_details($1)',[id(500)]);
   assert.equal(d.rows.length,3);assert.deepEqual(d.waiting,[]);
   let row=d.rows.find(r=>r.order_id===extra);
   assert.deepEqual([Number(row.amount),row.state,row.status,row.reversal],[20,'confirmed','delivered',null]);
   assert.ok(row.order_no>0&&row.at);
   await c.giveBack(extra);
   assert.deepEqual(figures(goalOf(await home('Mira'),id(500))),[480,80,0,120],'the return took back exactly what its order had added');
   d=await call('Mira','select goal_details($1)',[id(500)]);
   row=d.rows.find(r=>r.order_id===extra);
   assert.deepEqual([Number(row.amount),row.state,row.status,Number(row.reversal.amount)],[20,'reversed','returned',-20]);
   assert.ok(row.reversal.at,'the reversal keeps its own date');assert.match(row.reversal.reason,/مرتجع/);
   assert.deepEqual(figures(d.goal),[480,80,0,120]);
   for(const role of ['Rana','sup','manager','deputy'])await assert.rejects(call(role,'select goal_details($1)',[id(500)]),/غير موجود/);
  });

  await t.test('milestones are recorded once at their crossing, wait to be seen, and stay in history after a return',async()=>{
   let g=goalOf(await home('Mira'),id(500));
   assert.deepEqual(g.events.map(e=>[e.kind,e.seen]),[['quarter',false],['half',false],['three_quarters',false]]);
   const first=g.events.map(e=>e.at);
   g=goalOf(await home('Mira'),id(500));
   assert.deepEqual(g.events.map(e=>e.at),first,'opening the page again records nothing new');
   assert.equal(await call('Mira','select goal_seen($1,$2)',[id(500),['quarter','half']]),true);
   await call('Mira','select goal_seen($1,$2)',[id(500),['quarter','half']]);
   await assert.rejects(call('Rana','select goal_seen($1,$2)',[id(500),['three_quarters']]),/غير موجود/);
   g=goalOf(await home('Mira'),id(500));
   assert.deepEqual(g.events.map(e=>[e.kind,e.seen]),[['quarter',true],['half',true],['three_quarters',false]]);
   assert.equal(g.reached_at,null);
   const closing=await c.sell('Mira',id(54),60);
   g=goalOf(await home('Mira'),id(500));
   assert.deepEqual(figures(g),[600,100,0,0]);
   assert.equal(g.events.at(-1).kind,'reached');assert.ok(g.reached_at);
   assert.deepEqual([Number(g.events.at(-1).value),Number(g.events.at(-1).target)],[600,600]);
   await c.giveBack(closing);
   g=goalOf(await home('Mira'),id(500));
   assert.deepEqual(figures(g),[480,80,0,120],'the result is updated');
   assert.equal(g.events.at(-1).kind,'reached','and the moment she reached it stays in her history');
   assert.equal(await count('select count(*) n from naturecare_private.personal_goal_events where goal_id=$1',[id(500)]),4);
  });

  await t.test('editing is hers alone, keeps the start and the measure, and is logged once with its values',async()=>{
   await assert.rejects(saveGoal('Rana',id(500),{...income,target:100}),/غير موجود/,'another marketer cannot touch it');
   await assert.rejects(saveGoal('Mira',id(500),{...income,metric:'orders'}),/لا يتغير/);
   await assert.rejects(saveGoal('Mira',id(500),{...income,starts_on:await day(-3)}),/لا يتغير/);
   let g=goalOf(await saveGoal('Mira',id(500),{...income,target:800}),id(500));
   assert.deepEqual(figures(g),[480,60,0,320]);
   g=goalOf(await saveGoal('Mira',id(500),{...income,target:800}),id(500));
   const d=await call('Mira','select goal_details($1)',[id(500)]);
   assert.equal(d.changes.length,1,'the same save again logs nothing');
   assert.deepEqual([Number(d.changes[0].before.target),Number(d.changes[0].after.target)],[600,800]);
   assert.equal('reason' in d.changes[0].before,false,'the private reason is not copied into the log she reads');
   assert.equal(g.events.at(-1).kind,'reached','a higher target never rewrites what was reached');
  });

  await t.test('shape: a real name, a known measure and symbol, a positive target, a period of at most a year that starts near today',async()=>{
   await assert.rejects(saveGoal('Mira',id(501),{...income,title:' '}),/اسماً/);
   await assert.rejects(saveGoal('Mira',id(501),{...income,title:'x'.repeat(81)}),/اسماً/);
   await assert.rejects(saveGoal('Mira',id(501),{...income,reason:'x'.repeat(141)}),/140/);
   await assert.rejects(saveGoal('Mira',id(501),{...income,target:0}),/قيمة الهدف/);
   await assert.rejects(saveGoal('Mira',id(501),{...income,target:'كثير'}),/قيمة الهدف/);
   await assert.rejects(saveGoal('Mira',id(501),{...income,metric:'sales'}),/المقياس/);
   await assert.rejects(saveGoal('Mira',id(501),{...income,metric:'orders',target:2.5}),/قيمة الهدف/);
   await assert.rejects(saveGoal('Mira',id(501),{...income,ends_on:await day(-1)}),/الفترة/);
   await assert.rejects(saveGoal('Mira',id(501),{...income,ends_on:await day(400)}),/الفترة/);
   await assert.rejects(saveGoal('Mira',id(501),{...income,starts_on:await day(-60)}),/الفترة/);
   await assert.rejects(saveGoal('Mira',id(501),{...income,icon:'<script>'}),/الرمز/);
   await assert.rejects(saveGoal('Mira',null,income),/معرّف/);
   assert.equal(await count('select count(*) n from naturecare_private.personal_goals where id=$1',[id(501)]),0);
  });

  await t.test('a delivered-orders goal counts orders, drops a returned one, and one main goal leads at a time',async()=>{
   const orders={title:'أربعة طلبات هذا الأسبوع',icon:'bag',metric:'orders',target:4,starts_on:today,ends_on:await day(6)};
   let doc=await saveGoal('Mira',id(502),orders);
   let g=goalOf(doc,id(502));
   assert.deepEqual([Number(g.confirmed),Number(g.percent),Number(g.remaining),g.currency,g.is_primary],[2,50,2,null,false],'her two delivered orders');
   doc=await call('Mira',"select goal_action($1,'primary')",[id(502)]);
   assert.deepEqual([goalOf(doc,id(502)).is_primary,goalOf(doc,id(500)).is_primary],[true,false]);
   assert.equal(doc.goals[0].id,id(502),'the main goal comes first');
   const open=await c.place('Mira',id(55),[{product_id:id(1),qty:1,profit:2}]);
   g=goalOf(await home('Mira'),id(502));
   assert.deepEqual([Number(g.confirmed),Number(g.expected)],[2,1]);
   await c.deliver(open);
   assert.equal(Number(goalOf(await home('Mira'),id(502)).confirmed),3);
   await c.giveBack(open);
   assert.equal(Number(goalOf(await home('Mira'),id(502)).confirmed),2);
   const d=await call('Mira','select goal_details($1)',[id(502)]);
   const row=d.rows.find(r=>r.order_id===open);
   assert.deepEqual([row.state,Number(row.reversal.amount)],['reversed',-1]);
   await assert.rejects(call('Rana',"select goal_action($1,'primary')",[id(500)]),/غير موجود/);
   await assert.rejects(call('Mira',"select goal_action($1,'delete')",[id(500)]),/إجراء/);
  });

  await t.test('pause, resume and archive keep the record; at most five live goals; the page keeps one goal in front',async()=>{
   let doc=await call('Mira',"select goal_action($1,'pause')",[id(502)]);
   assert.equal(goalOf(doc,id(502)).state,'paused');
   doc=await call('Mira',"select goal_action($1,'pause')",[id(502)]);
   assert.equal(goalOf(doc,id(502)).state,'paused','pausing twice is one pause');
   doc=await call('Mira',"select goal_action($1,'resume')",[id(502)]);
   assert.equal(goalOf(doc,id(502)).state,'active');
   for(const n of [503,504,505])await saveGoal('Mira',id(n),{...income,title:'هدف '+n});
   await assert.rejects(saveGoal('Mira',id(506),{...income,title:'سادس'}),/خمسة/);
   doc=await call('Mira',"select goal_action($1,'archive')",[id(502)]);
   assert.equal(goalOf(doc,id(502)).state,'archived');
   assert.deepEqual(doc.goals.filter(g=>g.is_primary).map(g=>g.id),[id(500)],'the oldest live goal steps in front');
   assert.equal(doc.goals.at(-1).id,id(502),'archived goals come last');
   assert.equal(await count('select count(*) n from naturecare_private.personal_goals where id=$1',[id(502)]),1,'archiving deletes nothing');
   await saveGoal('Mira',id(506),{...income,title:'سادس'});
   await assert.rejects(call('Mira',"select goal_action($1,'resume')",[id(502)]),/الأرشيف/);
   await assert.rejects(saveGoal('Mira',id(502),{...income,metric:'orders',target:9}),/غير موجود/,'an archived goal is not edited');
   await assert.rejects(call('Rana',"select goal_action($1,'archive')",[id(500)]),/غير موجود/);
  });

  await t.test('privacy: a goal is read by its owner only, never by a teammate, her supervisor, the manager, or straight from the table',async()=>{
   for(const role of ['Rana','sup','manager','deputy'])assert.equal((await home(role)).goals.length,0,role+' sees none of her goals');
   for(const role of ['admin','cap1'])await assert.rejects(home(role),/حساب مبيعات/,'only a sales account has goals');
   await as('Mira');
   await assert.rejects(one('select count(*) from naturecare_private.personal_goals'),/permission denied/);
   await assert.rejects(one('select naturecare_private.goal_progress(g) from naturecare_private.personal_goals g'),/permission denied/);
   await c.db.exec('reset role;set role anon');
   await assert.rejects(one('select goals_home()'),/permission denied/);
   await assert.rejects(one("select goal_details('"+id(500)+"')"),/permission denied/);
  });

  await t.test('a supervisor’s goal measures her own share, and the period follows Damascus days to the second',async()=>{
   const before=Number(goalOf(await saveGoal('sup',id(520),{...income,title:'هدف المشرفة',target:50000}),id(520)).confirmed);
   await c.sell('Rana',id(56),3);
   assert.equal(Number(goalOf(await home('sup'),id(520)).confirmed)-before,30,'ten per unit on three units, never the marketer’s six');
   await saveGoal('Rana',id(530),{...income,title:'حدود اليوم',starts_on:today,ends_on:today});
   const base=Number(goalOf(await home('Rana'),id(530)).confirmed);
   assert.equal(base,6);
   const order=(await raw("select id from orders where status='delivered' and membership_id=$1 limit 1",[c.members.Rana]))[0].id;
   const add=(key,at)=>raw(`insert into naturecare_private.ledger_entries(user_id,role,kind,amount,order_id,dedupe_key,created_at)
     values($1,'marketer','order_profit',7,$2,$3,($4::date::timestamp at time zone 'Asia/Damascus')+$5::interval)`,[c.who('Rana').uid,order,key,today,at]);
   const edge=async()=>Number(goalOf(await home('Rana'),id(530)).confirmed);
   await add('edge:before','-1 second');
   assert.equal(await edge(),base,'yesterday 23:59:59 in Damascus is outside');
   await add('edge:start','0 seconds');
   assert.equal(await edge(),base+7,'00:00:00 in Damascus is inside');
   await add('edge:after','1 day');
   assert.equal(await edge(),base+7,'the next midnight is outside');
  });

  await t.test('the closest step comes from a real record, with its source and time; every open order waits in one place',async()=>{
   let doc=await home('Rana');
   assert.deepEqual(doc.actions,[],'no signal, no step');
   assert.deepEqual(doc.balance,{yours:0,customer:0,delivery:0,stock:0,admin:0});
   const open=await c.place('Rana',id(57),[{product_id:id(1),qty:1,profit:2}]);
   doc=await home('Rana');
   assert.deepEqual(doc.balance,{yours:0,customer:0,delivery:1,stock:0,admin:0},'an order with its captain waits for delivery, not for her');
   assert.deepEqual(doc.actions,[]);
   await call('cap1',"select set_order_status($1,'no_answer',null)",[open]);
   doc=await home('Rana');
   assert.equal(doc.actions.length,1);
   const step=doc.actions[0];
   assert.deepEqual([step.kind,step.control,step.order_id,step.source],['decision','yours',open,'order_followup']);
   assert.ok(step.id&&step.at&&step.order_no>0);
   assert.deepEqual(doc.balance,{yours:1,customer:0,delivery:0,stock:0,admin:0});
   assert.equal((await home('Rana')).actions[0].id,step.id,'the same step keeps the same id');
   assert.deepEqual((await home('Mira')).actions,[],'never another marketer’s order');
   assert.deepEqual((await home('sup')).actions,[],'a supervisor is not handed her marketers’ follow-ups');
  });

  await t.test('her last thirty days are the only base of an estimate, with the sample it came from',async()=>{
   const b=(await home('Mira')).baseline;
   assert.deepEqual([Number(b.days),Number(b.orders),Number(b.profit)],[30,2,480],'two delivered orders still stand; returned ones are out');
   assert.equal(Number(b.mean_profit),240);
   assert.deepEqual([Number(b.previous.orders),Number(b.previous.profit)],[0,0]);
   const empty=(await home('manager')).baseline;
   assert.deepEqual([Number(empty.orders),empty.mean_profit],[0,null],'no orders, no invented average');
  });

  await t.test('path and weekly rhythm are her own preference: validated, and a refused save changes nothing',async()=>{
   assert.deepEqual((await home('Mira')).profile,{path:null,rhythm:[]});
   let doc=await call('Mira','select goal_profile_save($1::jsonb)',[JSON.stringify({path:'returning',rhythm:[4,0,2]})]);
   assert.deepEqual(doc.profile,{path:'returning',rhythm:[0,2,4]});
   doc=await call('Mira','select goal_profile_save($1::jsonb)',[JSON.stringify({path:'growth'})]);
   assert.deepEqual(doc.profile,{path:'growth',rhythm:[0,2,4]},'a key that was not sent stays');
   await assert.rejects(call('Mira','select goal_profile_save($1::jsonb)',[JSON.stringify({path:'fast'})]),/المسار/);
   await assert.rejects(call('Mira','select goal_profile_save($1::jsonb)',[JSON.stringify({rhythm:[0,9]})]),/الأيام/);
   await assert.rejects(call('Mira','select goal_profile_save($1::jsonb)',[JSON.stringify({rhythm:[1,1]})]),/الأيام/);
   assert.deepEqual((await home('Mira')).profile,{path:'growth',rhythm:[0,2,4]});
   assert.deepEqual((await home('Rana')).profile,{path:null,rhythm:[]});
  });

  await t.test('«if … then …» plans are switched by her with a dated log; what is due is counted from records, never as work done',async()=>{
   let doc=await home('Rana');
   assert.deepEqual(doc.plans.map(p=>[p.rule,p.enabled,Number(p.due)]),[['followup_due',false,1],['postpone_day',false,0],['stock_wait',false,0]]);
   doc=await call('Rana',"select goal_plan_set('followup_due',true)");
   assert.equal(doc.plans.find(p=>p.rule==='followup_due').enabled,true);
   await call('Rana',"select goal_plan_set('followup_due',true)");
   doc=await call('Rana',"select goal_plan_set('followup_due',false)");
   assert.equal(doc.plans.find(p=>p.rule==='followup_due').enabled,false);
   await assert.rejects(call('Rana',"select goal_plan_set('sell_more',true)"),/خطة/);
   assert.equal(await count('select count(*) n from naturecare_private.goal_plan_log where user_id=$1',[c.who('Rana').uid]),2,'on, then off; the repeated switch logs nothing');
   assert.equal((await home('Mira')).plans.every(p=>!p.enabled&&Number(p.due)===0),true);
   assert.equal(Number(goalOf(await home('Rana'),id(530)).confirmed),13,'a plan never adds to a goal');
  });

  await t.test('asking the supervisor for help shares only what she chose, reaches her own supervisor, and closes once',async()=>{
   await call('Mira','select goal_support_request($1,$2,$3,$4)',[id(700),'stock','المنتج الأكثر طلباً غير متوفر',false]);
   await call('Mira','select goal_support_request($1,$2,$3,$4)',[id(700),'stock','المنتج الأكثر طلباً غير متوفر',false]);
   let inbox=await call('sup','select goal_support_inbox()');
   assert.equal(inbox.length,1,'the same request again is one request');
   assert.deepEqual([inbox[0].name,inbox[0].reason,inbox[0].note,inbox[0].shared],['Mira','stock','المنتج الأكثر طلباً غير متوفر',null]);
   await call('Mira','select goal_support_request($1,$2,$3,$4)',[id(701),'plan','',true]);
   inbox=await call('sup','select goal_support_inbox()');
   const shared=inbox.find(r=>r.id===id(701)).shared;
   assert.deepEqual(Object.keys(shared).sort(),['percent','remaining_days'],'a percentage and the days left only');
   assert.deepEqual([Number(shared.percent),Number(shared.remaining_days)],[60,30]);
   const text=JSON.stringify(inbox);
   for(const secret of ['تجهيز ركن العمل','طاولة وكرسي','"target"','"confirmed"'])assert.equal(text.includes(secret),false,'never the name, the reason or an amount: '+secret);
   assert.equal((await home('sup')).support_inbox_open,2);
   assert.deepEqual(await call('supB','select goal_support_inbox()'),[],'another team’s supervisor sees nothing');
   assert.deepEqual(await call('Rana','select goal_support_inbox()'),[],'nor does a teammate');
   await assert.rejects(call('supB','select goal_support_close($1)',[id(700)]),/غير موجود/);
   await assert.rejects(call('Rana','select goal_support_request($1,$2,$3,$4)',[id(700),'plan','',false]),/غير موجود/,'a request id belongs to its sender');
   await call('sup','select goal_support_close($1)',[id(700)]);await call('sup','select goal_support_close($1)',[id(700)]);
   assert.equal((await call('sup','select goal_support_inbox()')).filter(r=>!r.closed_at).length,1);
   await assert.rejects(call('Mira','select goal_support_request($1,$2,$3,$4)',[id(702),'gossip','',false]),/السبب/);
   await assert.rejects(call('sup','select goal_support_request($1,$2,$3,$4)',[id(703),'plan','',false]),/للمسوّقة/);
   const mine=(await home('Mira')).support;
   assert.deepEqual(mine.map(r=>[r.id,r.shared,r.closed_at!==null]).sort(),[[id(700),false,true],[id(701),true,false]]);
   const usage=(await call('admin','select admin_goal_settings()')).usage;
   assert.deepEqual([Number(usage.support_open),Number(usage.owners)>=3,Object.keys(usage).sort()],[1,true,['goals','owners','support_open']],'the administration reads counts, never a goal');
  });

  await t.test('turning the section off hides it and refuses every write, and deletes nothing',async()=>{
   const kept=await count('select count(*) n from naturecare_private.personal_goals');
   await call('admin',"select admin_goal_settings_save('{\"personal_goals_enabled\":false}'::jsonb)");
   const doc=await home('Mira');
   assert.equal(doc.enabled,false);assert.equal('goals' in doc,false);
   await assert.rejects(call('Mira','select goal_details($1)',[id(500)]),/غير مفعّل/);
   await assert.rejects(saveGoal('Mira',id(500),{...income,target:900}),/غير مفعّل/);
   await assert.rejects(call('Mira',"select goal_action($1,'archive')",[id(500)]),/غير مفعّل/);
   await assert.rejects(call('Mira','select goal_seen($1,$2)',[id(500),['three_quarters']]),/غير مفعّل/);
   await assert.rejects(call('Mira',"select goal_plan_set('followup_due',true)"),/غير مفعّل/);
   await assert.rejects(call('Mira','select goal_support_request($1,$2,$3,$4)',[id(704),'plan','',false]),/غير مفعّل/);
   await assert.rejects(call('sup','select goal_support_inbox()'),/غير مفعّل/);
   assert.equal(await count('select count(*) n from naturecare_private.personal_goals'),kept);
   await call('admin',"select admin_goal_settings_save('{\"personal_goals_enabled\":true}'::jsonb)");
   assert.deepEqual(figures(goalOf(await home('Mira'),id(500))),[480,60,0,320],'and it comes back exactly as it was');
  });
 }finally{await c.db.close();}
});
