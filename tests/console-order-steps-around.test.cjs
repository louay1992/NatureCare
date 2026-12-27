// What hangs on an order when the console takes a step of the orders list or takes it back (20261231035000_order_batches.sql,
// 20261231035200_order_undo.sql): the captain's reward, the supervisor's reminders, the customer's news, a parcel.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {at,same,id,uid}=require('./support/console-people.cjs');
const {orderWorld}=require('./support/console-order-world.cjs');

const steps=({call,assign})=>({
 assign,
 move:(orders,status)=>call('ordersWrite','admin_orders_status',{p_orders:orders,p_status:status,p_request:randomUUID()}),
 later:orders=>call('ordersWrite','admin_orders_postpone',{p_orders:orders,p_deliver_from:at(24),p_deliver_to:at(30),p_request:randomUUID()}),
 undo:async answer=>(await call('ordersWrite','admin_orders_undo',{p_request:answer.request})).results.map(r=>[r.state,r.reason]),
});

test('a late order stays late: a postponement by the administration, or a step taken back, is no new start for its captain',async t=>{
 const world=await orderWorld(),{db,raw,call,fresh,postpone}=world,{assign,move,later,undo}=steps(world);t.after(()=>db.close());
 const [{cycle}]=await raw(`insert into naturecare_private.captain_incentive_cycles(cycle_no,captain_id,starts_at,ends_at,tiers,plan_source,sla_hours,currency)
  values(1,$1,$2,$3,'[]','global',24,'ل.س') returning id cycle`,[id(21),at(-480),at(240)]);
 const clock=async o=>(await raw('select class,due_at from naturecare_private.incentive_classify($1,now()) where order_id=$2',[cycle,o]))[0];
 // Given to him 90 hours ago, with 24 hours to deliver.
 const late=async()=>{
  const o=await fresh({status:'assigned',captain_id:id(21),created_at:at(-96),status_at:at(-90)});
  await raw("insert into order_events(order_id,status,note,created_at) values($1,'assigned','إسناد حسب المنطقة مع حفظ أجرة الطلب',$2)",[o,at(-90)]);
  const due=await clock(o);assert.equal(due.class,'late');assert.ok(same(due.due_at,at(-66)));
  return o;
 };
 const [his,ours]=[await late(),await late()],before=await clock(his);
 await postpone(his,24);await later([ours]);
 for(const o of [his,ours])await call('captain','captain_resume_order',{p_order:o});
 assert.deepEqual([await clock(his),await clock(ours)],[before,before],'postponed by him, and by the console');
 for(const step of [o=>move([o],'in_delivery'),o=>assign([{order_id:o,captain_id:id(23)}],{p_reason:'تجربة'}),o=>later([o])]){
  const o=await late(),answer=await step(o);
  assert.deepEqual(await undo(answer),[['done',null]]);
  assert.deepEqual(await clock(o),before,answer.action+' taken back');
 }
});

test('a parcel on the shipping path goes back to its captain with its status, its stage and its stock',async t=>{
 const world=await orderWorld(),{db,raw,fresh,row,reserved}=world,{assign,move,undo}=steps(world);t.after(()=>db.close());
 await raw("insert into shipping_companies(id,name) values($1,'النجم')",[id(95)]);
 const parcel=values=>fresh({fulfillment_type:'shipping',shipping_company_id:id(95),captain_id:id(21),...values});
 const look=async o=>{const {tracking_revision,tracking_updated_at,content_revision,...order}=await row(o);return {order,reserved:await reserved(o)};};
 const waiting=await parcel({shipping_stage:'awaiting_confirmation',status:'no_answer',attempt_result:'no_answer',attempt_at:at(-2)});
 const sent=await parcel({shipping_stage:'handed_to_carrier',status:'in_delivery',waybill_no:'AB123',shipping_handed_at:at(-20),fulfillment_warehouse_id:id(11)});
 await raw('insert into stock_reservations(order_id,warehouse_id,product_id,qty) values($1,$2,$3,2)',[sent,id(11),id(71)]);
 for(const o of [waiting,sent]){
  const before=await look(o),answer=await assign([{order_id:o,captain_id:id(23)}],{p_reason:'تجربة'});
  assert.deepEqual(answer.results.map(r=>[r.state,r.undo]),[['done',true]]);
  assert.deepEqual(await undo(answer),[['done',null]]);
  assert.deepEqual(await look(o),before);
 }
 assert.equal((await reserved(sent)).length,1);
 // The way it used is closed again: outside the shipping path a parcel changes no status.
 assert.match((await move([sent],'closed')).results[0].reason,/طلب شحن/);
});

test('a supervisor’s reminder about a late order runs again when the step that ended it is taken back',async t=>{
 const world=await orderWorld(),{db,raw,fresh}=world,{move,undo}=steps(world);t.after(()=>db.close());
 const o=await fresh({status:'assigned',captain_id:id(21)}),notice=randomUUID();
 await raw(`insert into naturecare_private.supervisor_follow_ups(id,supervisor_auth_id,team_id,kind,ref_id,order_id,due_at) values(gen_random_uuid(),$1,$2,'late_order',$3,$3,$4)`,[uid('supervisor'),id(31),o,at(3)]);
 await raw("insert into naturecare_private.marketer_notices(id,member_id,kind,order_id,title,body,created_at) values($1,$2,'order',$3,'تذكير','طلب متأخر',$4)",[notice,id(41),o,at(-1)]);
 await raw("insert into naturecare_private.supervisor_reminders(id,supervisor_auth_id,team_id,kind,ref_id,order_id,member_id,notice_id) values(gen_random_uuid(),$1,$2,'late_order',$3,$3,$4,$5)",[uid('supervisor'),id(31),o,id(41),notice]);
 const reminder=async()=>[await raw('select id,due_at,cancelled_at,cancel_reason from naturecare_private.supervisor_follow_ups where order_id=$1 order by created_at',[o]),
  (await raw('select read_at from naturecare_private.marketer_notices where id=$1',[notice]))[0].read_at];
 const before=await reminder(),answer=await move([o],'in_delivery'),ended=await reminder();
 assert.equal(ended[0][0].cancel_reason,'resolved');assert.ok(ended[1],'the notice of the marketer is read with it');
 assert.deepEqual(await undo(answer),[['done',null]]);
 assert.deepEqual(await reminder(),before);
 // What the supervisor cancelled herself, or the marketer read, stays so.
 await raw("update naturecare_private.supervisor_follow_ups set cancelled_at=$2,cancel_reason='cancelled' where order_id=$1",[o,at(-1)]);
 await raw('update naturecare_private.marketer_notices set read_at=$2 where id=$1',[notice,at(-1)]);
 const own=await reminder();
 assert.deepEqual(await undo(await move([o],'in_delivery')),[['done',null]]);
 assert.deepEqual(await reminder(),own);
});

test('news the customer had not read, and a push that had not left, are there again after the step that replaced them',async t=>{
 const world=await orderWorld(),{db,raw,call,fresh,postpone}=world,{move,later,undo}=steps(world);t.after(()=>db.close());
 await db.exec(`set session_replication_role=replica;
  insert into customer_accounts(id,user_id,name,phone) values('${id(90)}','${id(91)}','هبة قاسم','0933000900');
  insert into naturecare_private.customer_push_subscriptions(account_id,endpoint,p256dh,auth,consent_version,categories) values('${id(90)}','https://push.test/1','${'k'.repeat(87)}','${'a'.repeat(22)}','1','{}');
  update naturecare_private.customer_push_settings set enabled=true;set session_replication_role=origin;`);
 const mine={status:'in_delivery',captain_id:id(21),entry_channel:'customer',customer_account_id:id(90)};
 const news=async o=>[await raw('select id,event,detail,created_at,read_at from naturecare_private.customer_notices where order_id=$1 order by created_at,event',[o]),
  await raw('select id,kind,status,due_at from naturecare_private.customer_push_outbox where order_id=$1 and dropped is null order by id',[o])];
 const kinds=([notices,pushes])=>[notices.map(n=>n.detail?.kind??n.event),pushes.map(p=>p.kind)];
 // The appointment her captain agreed with her, then a postponement by mistake.
 const agreed=await fresh(mine);await postpone(agreed,20,{p_confirmed:true});
 const appointment=await news(agreed);assert.deepEqual(kinds(appointment),[['confirmed'],['appointment']]);
 const wrong=await later([agreed]);assert.deepEqual(kinds(await news(agreed)),[['proposed'],['appointment']]);
 assert.deepEqual(await undo(wrong),[['done',null]]);
 assert.deepEqual(await news(agreed),appointment);
 // The captain found nobody, then a status by mistake.
 const missed=await fresh(mine);await call('captain','captain_record_attempt',{p_order:missed,p_status:'no_answer'});
 const attempt=await news(missed);assert.deepEqual(kinds(attempt),[['missed'],['missed']]);
 assert.deepEqual(await undo(await move([missed],'closed')),[['done',null]]);
 assert.deepEqual(await news(missed),attempt);
});

test('an order does not go back to a captain who has stopped since, or works from another warehouse now',async t=>{
 const world=await orderWorld(),{db,raw,fresh,row,assign}=world,{undo}=steps(world);t.after(()=>db.close());
 const given=async()=>{const o=await fresh({status:'assigned',captain_id:id(21)});return [o,await assign([{order_id:o,captain_id:id(23)}],{p_reason:'توقف'})];};
 const [[a,first],[b,second],[c,third]]=[await given(),await given(),await given()];
 await raw('update captains set active=false where id=$1',[id(21)]);
 assert.deepEqual(await undo(first),[['refused','الكابتن سامي لم يعد فعالًا؛ يمكن إسناد الطلب إلى كابتن آخر']]);
 await raw('update captains set active=true,warehouse_id=$2 where id=$1',[id(21),id(12)]);
 assert.deepEqual(await undo(second),[['refused','تغيّر مستودع الكابتن سامي بعد هذا الإجراء؛ لا يمكن التراجع عنه']]);
 assert.deepEqual([(await row(a)).captain_id,(await row(b)).captain_id],[id(23),id(23)]);
 await raw('update captains set warehouse_id=$2 where id=$1',[id(21),id(11)]);
 assert.deepEqual(await undo(third),[['done',null]]);assert.equal((await row(c)).captain_id,id(21));
});

test('with the availability gate on, an order that waited for stock goes back to wait, and nobody else passes the gate by it',async t=>{
 const world=await orderWorld(),{db,raw,call,fresh,row,assign}=world,{undo}=steps(world);t.after(()=>db.close());
 await raw('update commerce_settings set availability_gate=true');await raw('update stock set qty=100 where warehouse_id=$1',[id(12)]);
 const waiting=await fresh({status:'assigned',captain_id:id(21)},[[71,30]]),answer=await assign([{order_id:waiting,captain_id:id(23)}],{p_reason:'مخزون'});
 assert.deepEqual(answer.results.map(r=>[r.state,r.undo]),[['done',true]]);
 const other=await fresh({status:'assigned',captain_id:id(23)},[[71,30]]);
 assert.deepEqual(await undo(answer),[['done',null]]);
 assert.deepEqual([(await row(waiting)).captain_id,(await row(waiting)).status],[id(21),'assigned']);
 await assert.rejects(call('ordersWrite','admin_order_reassign',{p_order:other,p_captain:id(21),p_reason:'تجربة'}),/لا يغطي كامل الطلب/);
});

test('every table a step reads by order has an index that starts with it, closed rows included',async t=>{
 const {db,raw}=await orderWorld();t.after(()=>db.close());
 const leads=(await raw(`select x.indrelid::regclass::text||'.'||a.attname k from pg_index x join pg_attribute a on a.attrelid=x.indrelid and a.attnum=x.indkey[0]
  where x.indpred is null or pg_get_expr(x.indpred,x.indrelid)='(order_id IS NOT NULL)'`)).map(r=>r.k);
 const read=['order_events','stock_reservations','stock_movements','order_supply_claims','notifications',...['order_followups','order_followup_events','order_handoffs',
  'order_edit_requests','order_decisions','marketer_followups','marketer_notices','leader_notices','customer_notices','customer_push_outbox'].map(table=>'naturecare_private.'+table)];
 assert.deepEqual(read.filter(table=>!leads.includes(table+'.order_id')),[]);
});
