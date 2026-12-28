// Several orders in one step (20261231035000_order_batches.sql): given to the captain of their area or to a chosen one, or
// postponed. Each order goes through the function of the single action, so its rules, its stock, its history and its notices
// are the same; the answer says per order what happened, and one refused order never stops the others.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {at,same,id}=require('./support/console-people.cjs');
const {orderWorld,states}=require('./support/console-order-world.cjs');

test('several orders are assigned in one step',async t=>{
 const {db,raw,call,fresh,assign,row,history,told,reserved}=await orderWorld();
 try{
  await t.test('each to the captain of its area, exactly as the single action does it',async()=>{
   const [alone,a,b]=[await fresh(),await fresh(),await fresh()];
   await call('ordersWrite','assign_order',{p_order:alone,p_captain:id(21)});
   const answer=await assign([a,b]);
   assert.deepEqual([answer.done,answer.already,answer.refused,answer.action],[2,0,0,'assign']);
   assert.deepEqual(answer.results.map(r=>[r.order_id,r.state,r.reason,r.captain_id,r.captain,r.status]),
    [a,b].map(o=>[o,'done',null,id(21),'سامي','assigned']));
   assert.deepEqual(answer.results.map(r=>r.order_no),[2,3]);
   const shape=async o=>{const {captain_id,status,total,delivery_fee,assignment_reason}=await row(o);
    return {order:{captain_id,status,total,delivery_fee,assignment_reason},history:await history(o),told:(await told(o)).map(n=>({...n,title:n.title.replace(/\d+/,''),body:n.body.replace(/شارع \d+|0933\d+/g,'')}))};};
   const single=await shape(alone);
   assert.equal(single.history.length,1);assert.equal(single.told.length,1);
   assert.deepEqual(await shape(a),single);assert.deepEqual(await shape(b),single);
  });

  await t.test('or each to the captain chosen for it, with a reason when he is not the one of the area',async()=>{
   const [a,b]=[await fresh(),await fresh({area_id:id(62)})];
   const refused=await assign([{order_id:a,captain_id:id(21)},{order_id:b,captain_id:id(23)}]);
   assert.deepEqual(states(refused),['done','refused']);
   assert.equal(refused.results[1].needs_reason,true);assert.match(refused.results[1].reason,/سبب/);
   assert.equal((await row(b)).captain_id,null);
   const answer=await assign([{order_id:b,captain_id:id(23)}],{p_reason:'كابتن المنطقة مجاز'});
   assert.deepEqual(answer.results.map(r=>[r.state,r.captain]),[['done','جاد']]);
   const after=await row(b);
   assert.deepEqual([after.captain_id,after.status,after.assignment_reason],[id(23),'assigned','كابتن المنطقة مجاز']);
   assert.match((await history(b)).at(-1).note,/^أعاد الإداري إسناد الطلب إلى جاد — كابتن المنطقة مجاز$/);
  });

  await t.test('one refused order never stops the others, and each refusal says why',async()=>{
   const [good,closed,nobody,other]=[await fresh(),await fresh({status:'delivered',captain_id:id(21)}),await fresh({area_id:id(62)}),await fresh({status:'assigned',captain_id:id(23)})];
   const missing=id(999),answer=await assign([closed,good,nobody,missing,other]);
   const by=new Map(answer.results.map(r=>[r.order_id,r]));
   assert.deepEqual([closed,good,nobody,missing,other].map(o=>by.get(o).state),['refused','done','refused','refused','refused']);
   assert.deepEqual(answer.results.map(r=>r.order_id),[closed,good,nobody,missing,other],'in the order they were sent');
   assert.deepEqual([answer.done,answer.already,answer.refused],[1,0,4]);
   assert.equal(by.get(closed).reason,'لا يمكن إسناد هذا الطلب');
   assert.equal(by.get(nobody).reason,'لا كابتن فعال لمنطقة الطلب؛ يلزم اختيار كابتن');
   assert.deepEqual([by.get(missing).reason,by.get(missing).order_no],['الطلب غير موجود',null]);
   assert.match(by.get(other).reason,/^الطلب مع الكابتن جاد؛ يلزم سبب لنقله$/);
   assert.equal((await row(good)).captain_id,id(21));assert.equal((await row(other)).captain_id,id(23));
   assert.equal((await history(nobody)).length+(await history(other)).length+(await told(other)).length,0,'a refused order has no trace');
   const stopped=await assign([{order_id:nobody,captain_id:id(24)}],{p_reason:'تجربة'});
   assert.equal(stopped.results[0].reason,'اختر كابتناً فعالاً مرتبطاً بمستودع');
  });

  await t.test('an order that is with him already is said to be so and is left alone',async()=>{
   const o=await fresh({status:'in_delivery',captain_id:id(21)}),before=await row(o);
   const answer=await assign([o,{order_id:await fresh({status:'no_answer',captain_id:id(21)}),captain_id:id(21)}]);
   assert.deepEqual(states(answer),['already','already']);assert.equal(answer.already,2);
   assert.deepEqual(await row(o),before);assert.equal((await history(o)).length,0);
  });

  await t.test('moving an order that left with another captain frees the stock he held for it',async()=>{
   const o=await fresh();
   await assign([o]);await call('ordersWrite','set_order_status',{p_order:o,p_status:'in_delivery'});
   assert.deepEqual(await reserved(o),[{warehouse_id:id(11),product_id:id(71),qty:2}]);
   const answer=await assign([{order_id:o,captain_id:id(22)}],{p_reason:'تعطلت سيارته'});
   assert.deepEqual(states(answer),['done']);
   const after=await row(o);
   assert.deepEqual([after.captain_id,after.status,after.fulfillment_warehouse_id],[id(22),'assigned',null]);
   assert.deepEqual(await reserved(o),[]);
   assert.deepEqual((await told(o)).slice(-2).map(n=>[n.captain_id,n.kind]).sort(),[[id(21),'order_removed'],[id(22),'new_order']].sort());
   assert.equal((await raw("select count(*)::int n from commerce_audit_log where entity_kind='order_captain' and entity_id=$1",[o]))[0].n,1);
  });

  await t.test('the availability gate refuses the order his warehouse does not cover, and only that one',async()=>{
   await raw('update commerce_settings set availability_gate=true');
   try{
    const [enough,short]=[await fresh(),await fresh({},[[72,3]])];
    const answer=await assign([{order_id:enough,captain_id:id(23)},{order_id:short,captain_id:id(23)}],{p_reason:'توزيع الحمل'});
    assert.deepEqual(states(answer),['done','refused']);
    assert.match(answer.results[1].reason,/لا يغطي كامل الطلب/);
   }finally{await raw('update commerce_settings set availability_gate=false');}
  });

  await t.test('the same request again answers the same and does nothing twice',async()=>{
   const [a,b]=[await fresh(),await fresh({area_id:id(62)})],request=randomUUID();
   const first=await assign([a,b],{p_request:request}),before=[await row(a),await history(a),await told(a)];
   await raw('update delivery_areas set captain_id=$1 where id=$2',[id(22),id(62)]);
   try{
    assert.deepEqual(await assign([a,b],{p_request:request}),first);
    assert.deepEqual([await row(a),await history(a),await told(a)],before);assert.equal((await row(b)).captain_id,null);
    await assert.rejects(assign([a],{p_request:request}),{message:'معرف العملية استُخدم لبيانات مختلفة'});
    // The id belongs to the account that used it: another one starts its own step with it.
    assert.deepEqual(states(await assign([a,b],{p_request:request},'full')),['already','done']);
   }finally{await raw('update delivery_areas set captain_id=null where id=$1',[id(62)]);}
  });

  await t.test('only an account that may write orders, 50 orders at most, each once',async()=>{
   const o=await fresh();
   for(const who of ['ordersRead','followupsWrite','both','catalogue','captain','marketer',null])await assert.rejects(assign([o],{},who),undefined,String(who));
   assert.equal((await row(o)).captain_id,null);
   await assert.rejects(assign([o,o]),{message:'تكرّر طلب في القائمة'});
   await assert.rejects(assign([]),{message:'لم يُحدَّد أي طلب'});
   await assert.rejects(assign(Array.from({length:51},(_,i)=>id(500+i))),{message:'الحد 50 طلبًا في المرة الواحدة'});
   await assert.rejects(assign([o],{p_request:null}),{message:'معرف العملية مطلوب'});
   await assert.rejects(assign([{order_id:'x'}]),{message:'قائمة الطلبات غير صالحة'});
   assert.deepEqual(states(await assign([o],{},'full')),['done']);
  });

  await t.test('the tables behind it are closed to the API',async()=>{
   for(const table of ['console_order_steps','console_order_photos']){
    const [t]=await raw(`select c.relrowsecurity rls,has_table_privilege('authenticated',c.oid,'select') or has_table_privilege('anon',c.oid,'select') open
     from pg_class c where c.oid=('naturecare_private.'||$1)::regclass`,[table]);
    assert.deepEqual(t,{rls:true,open:false});
   }
   const [{open}]=await raw("select has_function_privilege('anon','public.admin_orders_assign(jsonb,uuid,text)','execute') or has_function_privilege('anon','public.admin_orders_postpone(uuid[],timestamptz,timestamptz,uuid,text,text,timestamptz,boolean)','execute') open");
   assert.equal(open,false);
  });
 }finally{await db.close();}
});

test('several orders are postponed in one step',async t=>{
 const {db,raw,call,fresh,row,history,told,postpone}=await orderWorld();
 const later=(orders,args={},who='ordersWrite')=>call(who,'admin_orders_postpone',{p_orders:orders,p_deliver_from:at(24),p_deliver_to:at(30),p_request:randomUUID(),...args});
 const open=async o=>(await raw("select * from naturecare_private.order_followups where order_id=$1 and status='open' order by kind",[o]));
 try{
  await t.test('each with its captain, by the rules and the records of his own postponement',async()=>{
   const [mine,a,b]=[await fresh({status:'assigned',captain_id:id(21)}),await fresh({status:'no_answer',captain_id:id(21)}),await fresh({status:'in_delivery',captain_id:id(22)})];
   await call('captain','captain_postpone_order',{p_order:mine,p_reason:'other',p_note:'تأجيل من الإدارة',p_shared_note:null,p_deliver_from:at(24),p_deliver_to:at(30),p_remind_at:at(23),p_confirmed:false,p_request:randomUUID()});
   const answer=await later([a,b]);
   assert.deepEqual([answer.action,answer.done,answer.refused],['postpone',2,0]);
   assert.deepEqual(answer.results.map(r=>[r.order_id,r.state,r.reason,r.captain,r.status]),[[a,'done',null,'سامي','no_answer'],[b,'done',null,'نور','in_delivery']]);
   const plain=([f,...more])=>{assert.equal(more.length,0);return [f.kind,f.due_at,f.deliver_from,f.deliver_to,f.confirmed,f.reason,f.note,f.shared_note,f.postpone_count,f.version];};
   const own=plain(await open(mine));
   assert.deepEqual(plain(await open(a)),own);assert.deepEqual(plain(await open(b)),own);
   assert.deepEqual([(await open(a))[0].captain_id,(await open(b))[0].captain_id],[id(21),id(22)]);
   const story=async o=>raw('select kind,data,actor_kind from naturecare_private.order_followup_events where order_id=$1',[o]);
   const [event]=await story(a);
   assert.deepEqual([event.kind,event.actor_kind,event.data],['created','admin',(await story(mine))[0].data]);
   // The order keeps its status; its history and its captain say who postponed it.
   assert.equal((await row(a)).status,'no_answer');
   const [line]=await history(a);
   assert.match(line.note,/^أجّلت الإدارة التوصيل إلى .+ من \d\d:\d\d إلى .*\d\d:\d\d · تأجيل من الإدارة$/);assert.equal(line.by_email,'cp-ordersWrite@test');
   const [notice,...others]=await told(a);
   assert.equal(others.length,0);assert.deepEqual([notice.kind,notice.captain_id],['order',id(21)]);
   assert.match(notice.title,/^أجّلت الإدارة الطلب #\d+$/);assert.doesNotMatch(notice.body,/هبة|0933/);
   // The marketer hears it from the trigger she already has.
   assert.equal((await raw("select count(*)::int n from naturecare_private.marketer_notices where order_id=$1 and body like 'أُجّل التوصيل إلى %'",[a]))[0].n,1);
  });

  await t.test('an order postponed already moves to the new appointment and is counted once more',async()=>{
   const o=await fresh({status:'assigned',captain_id:id(21)}),f=await postpone(o,20,{p_note:'خلف الصيدلية'});
   assert.deepEqual(states(await later([o],{p_reason:'customer_request',p_note:null})),['done']);
   const [now,...more]=await open(o);
   assert.equal(more.length,0);assert.deepEqual([now.id,now.postpone_count,now.version],[f.id,2,2]);assert.ok(same(now.deliver_from,at(24)));
   assert.deepEqual(states(await later([o])),['already'],'the same appointment is no second postponement');
   for(const hours of [25,26])assert.deepEqual(states(await later([o],{p_deliver_from:at(hours)})),['done']);
   assert.equal((await raw("select count(*)::int n from notifications where kind='followup_escalated' and order_id=$1",[o]))[0].n,1,'the third postponement alerts the administration once');
  });

  await t.test('the same appointment, agreed on with the customer now, is confirmed and is no second postponement',async()=>{
   const o=await fresh({status:'assigned',captain_id:id(21)}),f=await postpone(o,24,{p_deliver_to:at(30),p_reason:'no_answer',p_note:'خلف الصيدلية'});
   const said=await later([o],{p_note:'اتصل قبلها'});
   assert.deepEqual([said.results[0].state,said.results[0].reason],['already','الطلب مؤجل إلى الموعد نفسه؛ لم تُسجَّل الملاحظة أو موعد التذكير'],'what was not written is said');
   assert.deepEqual(states(await later([o],{p_confirmed:true,p_note:'اتصل قبلها'})),['done']);
   const [now]=await open(o);
   assert.deepEqual([now.id,now.confirmed,now.outcome,now.postpone_count,now.reason,now.note],[f.id,true,'agreed',1,'no_answer','خلف الصيدلية']);assert.ok(same(now.due_at,f.due_at),'the captain’s own reminder');
   assert.match((await history(o)).at(-1).note,/^اتصال من الإدارة: تأكد الموعد .+ · اتصل قبلها$/);assert.match((await told(o)).at(-1).title,/^تأكد موعد الطلب #\d+$/);
   const again=await later([o],{p_confirmed:true});assert.deepEqual([again.results[0].state,again.results[0].reason],['already',null]);
   assert.deepEqual(states(await later([o])),['already']);assert.equal((await open(o))[0].confirmed,true,'what was agreed is not taken away by the same appointment');
  });

  await t.test('a new appointment nobody agreed on forgets the answer about the one before',async()=>{
   const o=await fresh({status:'assigned',captain_id:id(21)}),now=async()=>{const [f]=await open(o);return [f.confirmed,f.outcome];};
   await later([o]);await later([o],{p_confirmed:true});assert.deepEqual(await now(),[true,'agreed']);
   await later([o],{p_deliver_from:at(48),p_deliver_to:at(50),p_confirmed:false});assert.deepEqual(await now(),[false,null]);
  });

  await t.test('an appointment the administration set is not moved by what the captain had sent before it',async()=>{
   const his=(p_order,p_request,values={})=>call('captain','captain_postpone_order',{p_order,p_reason:'no_answer',p_note:null,p_shared_note:null,p_deliver_from:at(5),p_deliver_to:at(8),p_remind_at:at(4),p_confirmed:false,p_request,...values});
   const window=async o=>{const [f]=await open(o);return [f.deliver_from,f.version].map(String);};
   // His answer was lost and he sends the same request again; or presses again: his application makes a new request and knows of no postponement.
   const o=await fresh({status:'no_answer',captain_id:id(21)}),request=randomUUID();await his(o,request);await later([o]);const ours=await window(o);
   assert.ok(same((await his(o,request)).deliver_from,at(24)));assert.deepEqual(await window(o),ours);
   await assert.rejects(his(o,randomUUID()),/تغيّر التأجيل على جهاز آخر؛ حدّث الطلب/);assert.deepEqual(await window(o),ours);
   // Once he has read it, he may move it as before, and then again as his own.
   assert.equal((await his(o,randomUUID(),{p_expected_version:(await open(o))[0].version})).postpone_count,3);
   assert.equal((await his(o,randomUUID(),{p_deliver_from:at(6)})).postpone_count,4);
  });

  await t.test('an order the administration postponed is not one its captain saved, until he follows it up himself',async()=>{
   const saved=async o=>(await raw('select naturecare_private.incentive_saved_reason($1,$2,now()) r',[o,id(21)]))[0].r;
   const missed=async()=>{const o=await fresh({status:'no_answer',captain_id:id(21)});await raw("insert into order_events(order_id,status) values($1,'no_answer')",[o]);return o;};
   const [agreed,resumed,reminded,his]=[await missed(),await missed(),await missed(),await missed()];
   await later([agreed],{p_confirmed:true});
   await later([resumed]);await call('captain','captain_resume_order',{p_order:resumed});
   await call('captain','captain_set_call_reminder',{p_order:reminded,p_due:at(1),p_request:randomUUID()});await later([reminded]); // closes his reminder
   for(const o of [agreed,resumed,reminded])assert.equal(await saved(o),null);
   await later([his]);await call('captain','captain_followup_outcome',{p_id:(await open(his))[0].id,p_outcome:'agreed'});assert.equal(await saved(his),'no_answer');
  });

  await t.test('what cannot be postponed is refused alone',async()=>{
   const [good,nobody,done]=[await fresh({status:'assigned',captain_id:id(21)}),await fresh(),await fresh({status:'delivered',captain_id:id(21)})];
   const answer=await later([nobody,done,id(999),good]);
   assert.deepEqual(answer.results.map(r=>r.reason),['الطلب بلا كابتن؛ يلزم إسناده قبل التأجيل','حالة الطلب لا تسمح بهذا الإجراء','الطلب غير موجود',null]);
   assert.equal((await open(good)).length,1);
   for(const [args,reason] of [[{p_deliver_from:at(-1)},'اختر موعد توصيل لاحقاً'],[{p_deliver_to:at(20)},'نهاية فترة التوصيل قبل بدايتها'],[{p_deliver_from:at(24*61),p_deliver_to:at(24*61+1)},'اختر موعداً خلال 60 يوماً'],
     [{p_deliver_from:at(26),p_remind_at:at(27)},'التذكير يجب أن يسبق بداية فترة التوصيل'],[{p_deliver_from:at(26),p_reason:'x'},'اختر سبب التأجيل']])
    assert.deepEqual((await later([good],args)).results.map(r=>r.reason),[reason]);
   assert.equal((await open(good))[0].version,1);
  });

  await t.test('the same request again, and who may ask',async()=>{
   const o=await fresh({status:'assigned',captain_id:id(21)}),request=randomUUID(),first=await later([o],{p_request:request});
   assert.deepEqual(await later([o],{p_request:request}),first);assert.equal((await open(o))[0].version,1);
   for(const who of ['ordersRead','followupsWrite','catalogue','captain','marketer',null])await assert.rejects(later([o],{},who),undefined,String(who));
   assert.equal((await later([o],{p_deliver_from:at(26)},'full')).done,1);
  });
 }finally{await db.close();}
});
