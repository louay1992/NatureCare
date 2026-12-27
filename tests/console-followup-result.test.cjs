// The follow-up of a postponed order is a call: the console shows the customer's phone to the accounts that may see it, and
// writes what she said on the follow-up itself (20261231033000_followup_result.sql): the appointment is confirmed, a new
// one is agreed, or she did not answer. The rules are the ones of the captain's own functions.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {consolePeople,at,same,id}=require('./support/console-people.cjs');
const {shop}=require('./customer-fixture.cjs');

test('the result of a call on a follow-up',async t=>{
 const {db,raw,call,order,postpone}=await consolePeople();
 const list=async(who='full',filter='postponed')=>(await call(who,'admin_followups',{p_filter:filter})).rows;
 const result=(f,kind,args={},who='followupsWrite')=>call(who,'admin_followup_result',{p_id:f.id,p_result:kind,p_expected_version:f.version,p_request:randomUUID(),...args});
 const stored=async f=>(await raw('select * from naturecare_private.order_followups where id=$1',[f.id]))[0];
 const events=async f=>(await raw('select kind,data,actor_kind from naturecare_private.order_followup_events where followup_id=$1 order by id',[f.id]));
 const history=async o=>(await raw('select status,note,by_email from order_events where order_id=$1 order by created_at,id',[o]));
 const told=async o=>(await raw("select kind,level,title,body from notifications where audience='captain' and order_id=$1 order by created_at,id",[o]));
 let next=0;
 const postponed=async(hours,values)=>{const o=await order(++next);return {o,no:next,f:await postpone(o,hours,values)};};
 try{
  await t.test('the phone is shown to the accounts that may read orders, and to no other',async()=>{
   const {o}=await postponed(20);
   for(const [who,phone] of [['full','0933000001'],['both','0933000001'],['followupsRead',null],['followupsWrite',null]]){
    const row=(await list(who)).find(r=>r.order_id===o);
    assert.equal(row.customer_phone,phone,who);
    // Every field the list had is still there.
    for(const field of ['id','order_id','kind','status','due_at','deliver_from','deliver_to','confirmed','reason','note','shared_note','postpone_count','version','order_no','customer','captain','area','province','order_status','events'])
     assert.ok(field in row,field);
    assert.deepEqual([row.customer,row.captain,row.area,row.province,row.order_status],['هبة قاسم','سامي','المزة','دمشق','in_delivery']);
   }
   for(const who of ['ordersRead','catalogue','captain','marketer',null])await assert.rejects(list(who),undefined,String(who));
  });

  await t.test('only an account that may write in the deferred section records a result',async()=>{
   const {o,f}=await postponed(20);
   for(const who of ['followupsRead','ordersWrite','catalogue','captain','marketer',null])await assert.rejects(result(f,'confirmed',{},who),undefined,String(who));
   assert.equal((await stored(f)).version,1);assert.equal((await history(o)).length,0);
   for(const [who,phone] of [['full','0933000002'],['both','0933000002'],['followupsWrite',null]]){
    const row=await result(await stored(f),'no_answer',{},who);
    assert.equal(row.customer_phone,phone,who);
   }
  });

  await t.test('she confirms the appointment: the follow-up, the order, its history and the captain',async()=>{
   const {o,no,f}=await postponed(20,{p_note:'خلف الصيدلية'});
   const row=await result(f,'confirmed',{p_note:'  تفضّل العصر  '});
   assert.deepEqual([row.id,row.status,row.confirmed,row.outcome,row.version,row.postpone_count,row.note],[f.id,'open',true,'agreed',2,1,'خلف الصيدلية']);
   assert.ok(same(row.due_at,f.due_at)&&same(row.deliver_from,f.deliver_from)&&same(row.deliver_to,f.deliver_to),'the reminder the captain chose is his');
   const [shown]=(await call('ordersRead','admin_order_directory',{p_filters:JSON.stringify({search:String(no)})})).rows;
   assert.deepEqual([shown.status,shown.postponed.confirmed,shown.postponed.version],['in_delivery',true,2]);
   const last=(await events(f)).at(-1);
   assert.deepEqual([last.kind,last.actor_kind,last.data.outcome,last.data.note],['outcome','admin','agreed','تفضّل العصر']);
   const [line,...more]=await history(o);
   assert.equal(more.length,0);assert.equal(line.status,'in_delivery','the order keeps its status');
   assert.match(line.note,/^اتصال من الإدارة: تأكد الموعد .+ من \d\d:\d\d إلى .*\d\d:\d\d · تفضّل العصر$/);assert.equal(line.by_email,'cp-followupsWrite@test');
   const [notice,...others]=await told(o);
   assert.equal(others.length,0);assert.deepEqual([notice.kind,notice.level,notice.title],['order','info','تأكد موعد الطلب #'+no]);
   assert.match(notice.body,/^اتصلت الإدارة بالزبون وتأكد الموعد: .+ من \d\d:\d\d إلى .*\d\d:\d\d\. تفضّل العصر$/);
   assert.doesNotMatch(notice.title+notice.body,/هبة|0933/,'no name and no phone');
   // The reminder he has had already is replaced by the start of the window, as captain_followup_outcome does.
   await raw("update naturecare_private.order_followups set due_at=now()-interval '5 minutes',notified_at=now(),notify_count=2 where id=$1",[f.id]);
   const again=await result(row,'confirmed'),kept=await stored(f);assert.ok(same(again.due_at,f.deliver_from));assert.deepEqual([kept.notified_at,kept.notify_count],[null,0]);
  });

  await t.test('a new appointment moves the postponement as the captain’s own function does',async()=>{
   const {o,no,f}=await postponed(20,{p_reason:'no_answer',p_note:'خلف الصيدلية',p_shared_note:'مسافر اليوم'});
   const from=at(44),to=at(47),row=await result(f,'rescheduled',{p_deliver_from:from,p_deliver_to:to});
   assert.deepEqual([row.id,row.status,row.confirmed,row.outcome,row.reason,row.postpone_count,row.version,row.note,row.shared_note],[f.id,'open',true,'agreed','no_answer',2,2,'خلف الصيدلية',null]);
   assert.equal((await raw('select naturecare_private.incentive_saved_reason($1,$2,now()) r',[o,id(21)]))[0].r,null,'what the administration agreed is not an order he saved');
   assert.ok(same(row.deliver_from,from)&&same(row.deliver_to,to)&&same(row.due_at,at(43)),'the captain is reminded an hour before');
   assert.ok(same(row.first_due_at,f.first_due_at));
   const last=(await events(f)).at(-1);
   assert.deepEqual([last.kind,last.actor_kind,last.data.confirmed,last.data.reason],['changed','admin',true,'customer_request']);
   assert.ok(same(last.data.deliver_from,from)&&same(last.data.deliver_to,to)&&same(last.data.remind_at,at(43)));
   assert.match((await history(o)).at(-1).note,/^اتصال من الإدارة: موعد جديد .+ من \d\d:\d\d إلى .*\d\d:\d\d$/);
   assert.equal((await told(o)).at(-1).title,'موعد جديد للطلب #'+no);
   const notices=await raw('select body from naturecare_private.marketer_notices where order_id=$1 order by created_at,id',[o]);
   assert.equal(notices.length,2,'the marketer hears it as she hears the captain’s');assert.match(notices[1].body,/موعد مؤكد مع الزبون.*مرات التأجيل: 2/);
   // Soon: the reminder is the start of the window, or the time chosen.
   const soon=await result(row,'rescheduled',{p_deliver_from:at(0.5),p_deliver_to:at(2)});assert.ok(same(soon.due_at,soon.deliver_from));
   assert.equal(soon.escalated,true,'three times: the administration is told, as after the captain’s third');
   assert.equal((await raw("select count(*)::int n from notifications where kind='followup_escalated' and order_id=$1",[o]))[0].n,1);
   const chosen=await result(soon,'rescheduled',{p_deliver_from:at(30),p_deliver_to:at(30),p_remind_at:at(10)});assert.ok(same(chosen.due_at,at(10)));
  });

  await t.test('a wrong appointment is refused in the captain’s words, and nothing moves',async()=>{
   const {o,f}=await postponed(20);
   for(const [args,text] of [[{},/اختر موعد توصيل لاحقاً/],[{p_deliver_from:at(-1),p_deliver_to:at(2)},/اختر موعد توصيل لاحقاً/],[{p_deliver_from:at(5)},/نهاية فترة التوصيل قبل بدايتها/],
    [{p_deliver_from:at(5),p_deliver_to:at(4)},/نهاية فترة التوصيل قبل بدايتها/],[{p_deliver_from:at(24*61),p_deliver_to:at(24*61+2)},/خلال 60 يوماً/],
    [{p_deliver_from:at(5),p_deliver_to:at(6),p_remind_at:at(-1)},/اختر موعد تذكير لاحقاً/],[{p_deliver_from:at(5),p_deliver_to:at(6),p_remind_at:at(5.5)},/التذكير يجب أن يسبق بداية فترة التوصيل/]])
    await assert.rejects(result(f,'rescheduled',args),e=>e.code==='PT400'&&text.test(e.message),JSON.stringify(args));
   for(const kind of ['cancelled','',null])await assert.rejects(result(f,kind),{code:'PT400',message:'اختر نتيجة المتابعة'});
   await assert.rejects(result(f,'confirmed',{p_note:'م'.repeat(501)}),/500/);
   await assert.rejects(result(f,'confirmed',{p_request:null}),/معرف العملية مطلوب/);
   assert.equal((await stored(f)).version,1);assert.equal((await history(o)).length,0);assert.equal((await told(o)).length,0);
  });

  await t.test('no answer: the next call is in an hour, never earlier than it was and never after the window opens',async()=>{
   const {o,no,f}=await postponed(20);              // the reminder is in 19 hours
   let row=await result(f,'no_answer',{p_note:'الهاتف مغلق'});
   assert.deepEqual([row.outcome,row.confirmed,row.version,row.postpone_count],['no_answer',false,2,1]);assert.ok(same(row.due_at,f.due_at),'not pulled earlier');
   assert.match((await history(o)).at(-1).note,/^اتصال من الإدارة: لم يرد الزبون · الهاتف مغلق$/);
   const notice=(await told(o)).at(-1);assert.equal(notice.title,'لم يرد زبون الطلب #'+no);assert.match(notice.body,/^اتصلت الإدارة بالزبون ولم يرد\. الهاتف مغلق$/);
   await raw("update naturecare_private.order_followups set due_at=now()-interval '5 minutes',notified_at=now(),notify_count=2 where id=$1",[f.id]);
   row=await result(row,'no_answer');
   assert.ok(Math.abs(new Date(row.due_at)-Date.now()-36e5)<60e3);const kept=await stored(f);assert.deepEqual([kept.notified_at,kept.notify_count],[null,0],'the captain is reminded again');
   assert.ok(same((await events(f)).at(-1).data.next_due,row.due_at));
   row=await result(row,'no_answer',{p_remind_at:at(3)});assert.ok(same(row.due_at,at(3)));
   for(const [when,text] of [[-1,/حدد موعد الاتصال التالي/],[21,/موعد الاتصال يجب أن يسبق بداية فترة التوصيل/]])await assert.rejects(result(row,'no_answer',{p_remind_at:at(when)}),e=>e.code==='PT400'&&text.test(e.message));
   const near=await postponed(0.5,{p_remind_at:at(0.2)});assert.ok(same((await result(near.f,'no_answer')).due_at,near.f.deliver_from));
  });

  await t.test('a window that has opened: no answer is recorded and the follow-up stays due; one that has ended needs a new appointment',async()=>{
   const {o,f}=await postponed(20);
   await raw("update naturecare_private.order_followups set due_at=now()-interval '2 hours',deliver_from=now()-interval '1 hour',deliver_to=now()+interval '2 hours',notified_at=now(),notify_count=2 where id=$1",[f.id]);
   let now=await stored(f),row=await result(now,'no_answer');
   assert.ok(same(row.due_at,now.due_at));assert.equal(row.outcome,'no_answer');assert.equal((await stored(f)).notify_count,2,'no second reminder at once: he has just been told');
   await assert.rejects(result(row,'no_answer',{p_remind_at:at(1)}),e=>e.code==='PT400'&&/بدأت فترة التوصيل/.test(e.message));
   row=await result(row,'confirmed');assert.equal(row.confirmed,true);
   await raw("update naturecare_private.order_followups set deliver_to=now()-interval '10 minutes' where id=$1",[f.id]);
   await assert.rejects(result(row,'confirmed'),e=>e.code==='PT400'&&/انتهت فترة التوصيل؛ حدد موعدًا جديدًا/.test(e.message));
   row=await result(row,'rescheduled',{p_deliver_from:at(20),p_deliver_to:at(23)});assert.equal(row.delivery_due,false);
   assert.equal((await list('full','overdue')).some(r=>r.order_id===o),false);
  });

  await t.test('the same request again changes nothing; an old version is refused, here and in the captain’s app',async()=>{
   const {o,f}=await postponed(20),request=randomUUID();
   const first=await result(f,'rescheduled',{p_deliver_from:at(44),p_deliver_to:at(47),p_request:request});
   const again=await result(f,'rescheduled',{p_deliver_from:at(44),p_deliver_to:at(47),p_request:request});
   assert.deepEqual(again,first);assert.equal((await history(o)).length,1);assert.equal((await told(o)).length,1);assert.equal((await stored(f)).postpone_count,2);
   for(const version of [1,null])await assert.rejects(result(f,'confirmed',{p_expected_version:version}),{code:'PT409',message:'تغيّرت المتابعة على جهاز آخر؛ حدّث الصفحة'});
   await assert.rejects(call('captain','captain_followup_outcome',{p_id:f.id,p_outcome:'agreed',p_expected_version:1}),/تغيّرت المتابعة على جهاز آخر/);
   assert.equal((await call('captain','captain_followup_outcome',{p_id:f.id,p_outcome:'agreed',p_expected_version:first.version})).version,3);
   await assert.rejects(result(first,'confirmed'),{code:'PT409'},'the captain changed it meanwhile');
  });

  await t.test('a closed follow-up or order is left alone',async()=>{
   const {o,f}=await postponed(20);await call('captain','captain_resume_order',{p_order:o});
   await assert.rejects(result(await stored(f),'confirmed'),{code:'PT409',message:'أُغلقت هذه المتابعة؛ حدّث الصفحة'});
   await assert.rejects(result({id:id(999),version:1},'confirmed'),{code:'PT404',message:'المتابعة غير موجودة'});
   const other=await postponed(20);await db.exec('set session_replication_role=replica');
   await raw("update orders set status='delivered' where id=$1",[other.o]);await db.exec('set session_replication_role=origin');
   await assert.rejects(result(other.f,'confirmed'),{code:'PT409',message:'حالة الطلب لا تسمح بهذا الإجراء'});
   assert.equal((await stored(other.f)).version,1);
  });

  await t.test('a call reminder: agreement closes it, no answer moves it, a new appointment turns it into a postponement',async()=>{
   const reminder=async()=>{const o=await order(++next,{status:'no_answer'});return {o,no:next,f:await call('captain','captain_set_call_reminder',{p_order:o,p_due:at(1),p_request:randomUUID()})};};
   const agreed=await reminder(),closed=await result(agreed.f,'confirmed');
   assert.deepEqual([closed.status,closed.outcome,(await stored(agreed.f)).close_reason],['done','agreed','agreed']);
   assert.equal((await history(agreed.o)).at(-1).note,'اتصال من الإدارة: أكّد الزبون الطلب');assert.equal((await told(agreed.o)).at(-1).title,'أكّد الزبون الطلب #'+agreed.no);

   const later=await reminder(),moved=await result(later.f,'no_answer',{p_remind_at:at(30)});assert.ok(same(moved.due_at,at(30)));
   await assert.rejects(result(moved,'no_answer',{p_remind_at:at(24*31)}),/خلال 30 يوماً/);

   const turned=await reminder(),made=await result(turned.f,'rescheduled',{p_deliver_from:at(20),p_deliver_to:at(22)});
   assert.notEqual(made.id,turned.f.id);assert.deepEqual([made.kind,made.status,made.confirmed,made.postpone_count,made.version,made.reason,made.captain],['postpone','open',true,1,1,'customer_request','سامي']);
   assert.deepEqual([(await stored(turned.f)).status,(await stored(turned.f)).close_reason],['done','postponed']);
   assert.deepEqual((await events(made)).map(e=>[e.kind,e.actor_kind]),[['created','admin']]);
   assert.equal((await call('captain','captain_resume_order',{p_order:turned.o})).status,'done','the captain ends it as he ends his own');

   // Both at once: the reminder set after a postponement. The new appointment is the postponement's.
   const both=await reminder(),kept=await postpone(both.o,20);
   const second=await call('captain','captain_set_call_reminder',{p_order:both.o,p_due:at(1),p_request:randomUUID()});
   const joined=await result(second,'rescheduled',{p_deliver_from:at(44),p_deliver_to:at(46)});
   assert.deepEqual([joined.id,joined.postpone_count,(await stored(second)).status],[kept.id,2,'done']);
  });

  await t.test('the function is registered for the section’s writers, and nobody else is granted anything',async()=>{
   assert.deepEqual((await raw("select rpc,section,write_required from naturecare_private.console_rpc_access where rpc in ('admin_followups','admin_followup_result') order by rpc")),
    [{rpc:'admin_followup_result',section:'followups',write_required:true},{rpc:'admin_followups',section:'followups',write_required:false}]);
   const grants=await raw("select p.proname,has_function_privilege('anon',p.oid,'execute') anon,has_function_privilege('authenticated',p.oid,'execute') signed from pg_proc p where p.proname in ('admin_followup_result','followup_admin_row','followup_window_text') order by 1");
   assert.deepEqual(grants,[{proname:'admin_followup_result',anon:false,signed:true},{proname:'followup_admin_row',anon:false,signed:false},{proname:'followup_window_text',anon:false,signed:false}]);
  });

  await t.test('a late order stays late in the captain’s reward whatever the call says',async()=>{
   const [cycle]=await raw(`insert into naturecare_private.captain_incentive_cycles(captain_id,starts_at,ends_at,tiers,plan_source,sla_hours,currency) values($1,now()-interval '10 days',now()+interval '20 days',
    naturecare_private.incentive_cap_plan(2500),'captain',48,naturecare_private.currency_label()) returning id`,[id(21)]);
   const reads=async o=>(await raw('select class from naturecare_private.incentive_classify($1,now()) where order_id=$2',[cycle.id,o]))[0].class;
   const ago=days=>new Date(Date.now()-days*864e5).toISOString();
   for(const [kind,args] of [['no_answer'],['confirmed'],['rescheduled',{p_deliver_from:at(44),p_deliver_to:at(47)}]]){
    const o=await order(++next,{status:'assigned',created_at:ago(5),fulfillment_type:'delivery'});
    await raw("insert into order_events(order_id,status,created_at) values($1,'assigned',$2)",[o,ago(4)]);
    assert.equal(await reads(o),'late');
    await result(await postpone(o,20),kind,args);
    await call('captain','captain_resume_order',{p_order:o}); // what was agreed no longer speaks for it
    assert.equal(await reads(o),'late',kind);
   }
  });

  await t.test('«طلب أنقذته» counts what the captain did on a follow-up, and nothing the administration did on it',async()=>{
   const saved=async o=>(await raw('select naturecare_private.incentive_saved_reason($1,$2,now()) r',[o,id(21)]))[0].r;
   const proposal=()=>postponed(20,{p_reason:'no_answer'}),mine=(f,outcome,due=null)=>call('captain','captain_followup_outcome',{p_id:f.id,p_outcome:outcome,p_next_due:due});
   const reminder=async()=>{const o=await order(++next,{status:'no_answer'});await raw("insert into order_events(order_id,status) values($1,'no_answer')",[o]);
    return {o,f:await call('captain','captain_set_call_reminder',{p_order:o,p_due:at(1),p_request:randomUUID()})};};
   for(const kind of ['no_answer','confirmed']){const {o,f}=await proposal();await result(f,kind);assert.equal(await saved(o),null,kind);}
   for(const [kind,args] of [['confirmed'],['rescheduled',{p_deliver_from:at(20),p_deliver_to:at(22)}]]){const {o,f}=await reminder();await result(f,kind,args);assert.equal(await saved(o),null,'a call reminder: '+kind);}
   // His own call, before or after hers, his own appointment, and the postponement he opened and ended.
   const before=await proposal();await result(await mine(before.f,'no_answer',at(2)),'confirmed');assert.equal(await saved(before.o),'postponed_no_answer');
   const after=await proposal();await result(after.f,'no_answer');await mine(after.f,'agreed');assert.equal(await saved(after.o),'postponed_no_answer');
   const agreed=await postponed(20,{p_reason:'no_answer',p_confirmed:true});await result(agreed.f,'no_answer');assert.equal(await saved(agreed.o),'postponed_no_answer');
   const ended=await proposal();await result(ended.f,'no_answer');assert.equal(await saved(ended.o),null);
   await call('captain','captain_resume_order',{p_order:ended.o});assert.equal(await saved(ended.o),'postponed_no_answer');
  });
 }finally{await db.close();}
});

test('what the customer and the marketer see of the administration’s call on an order of the store',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const buyer=await customer('0944300103','أحمد');await call(buyer,'select customer_link($1,false)',[codes.sara]);
 let key=9980;
 const order=async()=>{
  const q=await call(buyer,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
  return (await call(buyer,'select customer_submit_order($1,$2,$3::jsonb)',[id(++key),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300103'},address:'المزة'})])).order.id;
 };
 const attempt=(o,kind)=>c.call('cap1','select captain_record_attempt($1,$2,null,$3)',[o,'no_answer',kind]);
 const result=(f,kind,from=null,to=null)=>c.call('admin','select admin_followup_result($1,$2,null,$3,$4,null,$5,$6)',[f.id,kind,from,to,f.version,randomUUID()]);
 const seen=async o=>(await call(buyer,'select customer_order_view($1)',[o])).order;
 const steps=async o=>(await seen(o)).timeline.map(x=>x.stage);
 const marketer=async o=>(await c.call('Sara','select commerce_my_order_events($1)',[o])).map(e=>[e.kind,e.status]);

 await t.test('a call is not a new failed attempt',async()=>{
  const o=await order();await attempt(o,'address_closed');
  const reminder=await c.call('cap1','select captain_set_call_reminder($1,$2,$3)',[o,at(1),randomUUID()]),before=[await steps(o),await marketer(o)];
  assert.equal(before[0].at(-1),'address_closed');
  const missed=await result(reminder,'no_answer'),agreed=await result(missed,'rescheduled',at(24),at(27));
  await result(agreed,'confirmed');
  assert.deepEqual(await steps(o),before[0],'the customer’s steps');
  assert.deepEqual(await marketer(o),before[1],'the marketer’s steps: her application names a step by the order’s status alone');
 });

 await t.test('nor after another line of the order, for the customer or for the attempt the captain sends again',async()=>{
  const o=await order();await attempt(o,'address_closed');
  const reminder=await c.call('cap1','select captain_set_call_reminder($1,$2,$3)',[o,at(1),randomUUID()]),lines=async()=>(await c.raw('select count(*)::int n from order_events where order_id=$1',[o]))[0].n;
  await result(reminder,'no_answer');const count=await lines();
  await attempt(o,'address_closed');assert.equal(await lines(),count,'his answer was lost and he sent it again: one attempt, with the call in between');
  await c.call('admin','select set_order_note($1,$2)',[o,'اتصل قبل الوصول']);const before=await steps(o);
  await result((await c.call('admin',"select admin_followups('calls')")).rows.find(r=>r.order_id===o),'rescheduled',at(24),at(27));
  assert.deepEqual(await steps(o),before);
 });

 await t.test('a captain who types the administration’s words has written an attempt, and everybody sees it',async()=>{
  const o=await order(),before=[await steps(o),await marketer(o)];
  await c.call('cap1','select captain_record_attempt($1,$2,$3)',[o,'closed','اتصال من الإدارة: لم يرد الزبون']);
  assert.deepEqual([await steps(o),await marketer(o)],[[...before[0],'phone_off'],[...before[1],['status','closed']]]);
 });

 await t.test('an appointment confirmed after a newer failed attempt is the one she reads on her order',async()=>{
  const missedAfter=async()=>{
   const o=await order(),f=await c.call('cap1','select captain_postpone_order($1,$2,null,null,$3,$4,$5,false,$6)',[o,'not_available',at(5),at(8),at(4),randomUUID()]);
   assert.deepEqual([(await seen(o)).stage,(await seen(o)).appointment.kind],['postponed','proposed']);
   await attempt(o,'address_closed');assert.deepEqual([(await seen(o)).stage,(await seen(o)).appointment],['address_closed',null],'the attempt is newer than the proposal');
   return {o,f};
  };
  const shown=async o=>{const v=await seen(o);assert.equal(v.stage,'scheduled');assert.equal(v.appointment.kind,'confirmed');assert.ok(same(v.appointment.from,at(5))&&same(v.appointment.to,at(8)));};
  const one=await missedAfter(),missed=await result(one.f,'no_answer');
  assert.deepEqual([(await seen(one.o)).stage,(await seen(one.o)).appointment],['address_closed',null],'a call she did not answer confirms nothing');
  await result(missed,'confirmed');await shown(one.o);
  // The captain's own agreement on the phone says the same.
  const two=await missedAfter();await c.call('cap1','select captain_followup_outcome($1,$2)',[two.f.id,'agreed']);await shown(two.o);
  // An agreement written once the window has ended brings no past appointment back.
  const late=await missedAfter();
  await c.raw("update naturecare_private.order_followups set due_at=now()-interval '3 hours',deliver_from=now()-interval '2 hours',deliver_to=now()-interval '1 hour' where id=$1",[late.f.id]);
  await c.call('cap1','select captain_followup_outcome($1,$2)',[late.f.id,'agreed']);assert.deepEqual([(await seen(late.o)).stage,(await seen(late.o)).appointment],['address_closed',null]);
 });
});
