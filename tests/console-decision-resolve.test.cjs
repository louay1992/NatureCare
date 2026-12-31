// A captain's question answered and carried out with one button (20261231090000_decision_resolve.sql): the order changes, the
// question closes and the captain hears of it once, or nothing at all happens. The change is the function of the single
// action, so its rules, its history and what the marketer and the customer are told are the same.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {at,same,id,uid,email}=require('./support/console-people.cjs');
const {orderWorld}=require('./support/console-order-world.cjs');
const {seedAccount}=require('./database-fixture.cjs');

const STREET='شارع الجلاء',OLD_MAP='https://maps.example/old';
// The people who answer, and orders with prices as the marketer's application writes them: two pieces at 50, of which 15 each
// are her profit. The captain, the marketer and the customer have a phone that gets notices.
async function decisionWorld(){
 const world=await orderWorld(),{db,raw,call,fresh}=world;
 for(const [who,perms] of Object.entries({answers:['console:decisions:write','console:orders:write'],repliesOnly:['console:decisions:write'],
  repliesSeesOrders:['console:decisions:write','console:orders:read'],decisionsRead:['console:decisions:read','console:orders:write'],other:['console:decisions:write','console:orders:write']})){
  await seedAccount(db,email(who),uid(who));await raw('insert into admins(email,auth_user_id,name,perms) values($1,$2,$3,$4)',[email(who),uid(who),{answers:'لمى',other:'سامر'}[who]??who,perms]);
 }
 await db.exec(`set session_replication_role=replica;
  update settings set value='ل.س' where key='currency';
  insert into push_config(key,value) values('fn_url','https://push.test'),('push_secret','test') on conflict (key) do update set value=excluded.value;
  insert into push_subscriptions(captain_id,app_scope,endpoint,p256dh,auth) values('${id(21)}','captain','https://push.test/c','k','a'),('${id(22)}','captain','https://push.test/c2','k','a');
  insert into push_subscriptions(auth_user_id,app_scope,endpoint,p256dh,auth) values('${uid('marketer')}','marketer','https://push.test/m','k','a');
  insert into push_subscriptions(admin_email,app_scope,endpoint,p256dh,auth) values('${email('full')}','admin','https://push.test/a','k','a');
  insert into customer_accounts(id,user_id,name,phone) values('${id(90)}','${id(91)}','هبة قاسم','0933000900');
  insert into naturecare_private.customer_push_subscriptions(account_id,endpoint,p256dh,auth,consent_version,categories) values('${id(90)}','https://push.test/1','${'k'.repeat(87)}','${'a'.repeat(22)}','1','{}');
  update naturecare_private.customer_push_settings set enabled=true;set session_replication_role=origin;`);
 const sale=async(values={},items)=>{
  const o=await fresh({status:'in_delivery',captain_id:id(21),customer_address:STREET,map_url:OLD_MAP,...values},items);
  await db.exec('set session_replication_role=replica');
  await raw(`insert into order_price_snapshots(item_id,product_name,admin_price,supervisor_margin,marketer_price,marketer_profit,profit_cap,cost,team_id,supervisor_auth_id,membership_id)
   select id,'منتج',30,5,35,15,20,20,$2,$3,$4 from order_items where order_id=$1`,[o,id(31),uid('supervisor'),id(41)]);
  // On its way: later changes are compared with this, and the captain hears of them.
  if(values.status!=='assigned')await raw("insert into naturecare_private.order_revisions(order_id,revision,actor_kind,snapshot) values($1,1,'baseline',naturecare_private.order_snapshot($1))",[o]);
  await db.exec('set session_replication_role=origin');
  return o;
 };
 const customers=(values={})=>sale({entry_channel:'customer',customer_account_id:id(90),...values});
 const ask=async(o,reason='refused',note='غيّرت رأيها ولا تريد الطلب.',who='captain')=>(await call(who,'captain_request_decision',{p_order:o,p_reason:reason,p_note:note,p_request:randomUUID()})).id;
 const resolve=(d,action,data={},{note=null,request=randomUUID(),who='answers'}={})=>call(who,'admin_decision_resolve',{p_id:d,p_action:action,p_data:JSON.stringify(data),p_note:note,p_request:request});
 const decision=async d=>(await raw('select * from naturecare_private.order_decisions where id=$1',[d]))[0];
 // What everybody was told of an order since the mark, on the list and on the phone.
 let since=0;
 const quiet=async()=>{await raw('delete from net.calls');since=(await raw('select clock_timestamp() t'))[0].t;await new Promise(done=>setTimeout(done,5));};
 const captainsTold=o=>raw("select captain_id,kind,level,title,body from notifications where audience='captain' and order_id=$1 and created_at>$2 order by created_at,kind",[o,since]);
 const phones=o=>raw("select payload->>'captain_id' captain,payload->>'marketer_user' marketer,(payload->>'admins')::boolean admins,payload->>'title' title,payload->>'body' body from net.calls where payload->>'order_id'=$1",[o]);
 const others=async o=>({marketer:await raw('select title,body from naturecare_private.marketer_notices where order_id=$1 and created_at>$2 order by created_at',[o,since]),
  marketerPhone:(await phones(o)).filter(p=>p.marketer).map(p=>p.body),
  customer:await raw("select event,detail-'at' detail from naturecare_private.customer_notices where order_id=$1 and created_at>$2 order by created_at,event",[o,since]),
  customerPhone:await raw('select kind,status from naturecare_private.customer_push_outbox where order_id=$1 and dropped is null order by id',[o])});
 return {...world,sale,customers,ask,resolve,decision,quiet,captainsTold,phones,others};
}
// Without what is only of this order or of this moment.
const plain=o=>{const {id:_,order_no,customer_phone,created_at,status_at,captain_note_at,tracking_updated_at,...rest}=o;return rest;};
const nameless=x=>JSON.parse(JSON.stringify(x).replace(/طلب \d+|رقم \d+|#\d+/g,'#'));
const when=(hours,length=8)=>({deliver_from:at(hours),deliver_to:at(hours+length)});

test('one button changes the order, closes the question and tells the captain once',async t=>{
 const w=await decisionWorld(),{db,raw,call,sale,customers,ask,resolve,decision,quiet,captainsTold,phones,others,row,history}=w;t.after(()=>db.close());
 // The order changed by the single action, and one like it changed by the answer: the same order, the same history, the same
 // words to the marketer and to the customer.
 const like=async(make,reason,single,action,data)=>{
  const [alone,o]=[await make(),await make()],d=await ask(o,reason);
  await quiet();await single(alone);const told=await others(alone);
  await quiet();const answer=await resolve(d,action,data,{note:'المدخل من الشارع الخلفي.'});
  assert.deepEqual(nameless(await others(o)),nameless(told),'what the marketer and the customer are told');
  assert.deepEqual(plain(await row(o)),plain(await row(alone)));
  assert.deepEqual((await history(o)).map(h=>[h.status,h.note]),(await history(alone)).map(h=>[h.status,h.note]).filter(h=>!/^طلب الكابتن تعديل/.test(h[1])));
  const list=await captainsTold(o),phone=(await phones(o)).filter(p=>!p.marketer);
  assert.deepEqual(list.map(n=>[n.captain_id,n.kind,n.title]),[[id(21),'decision_answer','رد الإدارة']],'one notice on the list');
  assert.deepEqual(phone.map(p=>[p.captain,p.admins,p.title,p.body]),[[id(21),false,'رد الإدارة',list[0].body]],'and one on his phone, none to the administration');
  const saved=await decision(d);
  assert.deepEqual([saved.status,saved.answered_by,saved.answered_by_name],['closed',uid('answers'),'لمى']);
  assert.equal(saved.answer,answer.line+'\nالمدخل من الشارع الخلفي.');
  assert.equal(list[0].body,'الطلب #'+(await row(o)).order_no+': '+saved.answer);
  assert.deepEqual([answer.id,answer.status,answer.answer,answer.action,answer.reply_note,answer.order_status],[d,'closed',saved.answer,action,'المدخل من الشارع الخلفي.',(await row(o)).status]);
  return {o,answer,told,level:list[0].level};
 };

 await t.test('the address, without the old map link',async()=>{
  const {o,answer,level}=await like(()=>sale(),'address',x=>call('ordersWrite','edit_order',{p_order:x,p_info:JSON.stringify({address:'المزة، شارع المدرسة، البناء الثاني',map_url:null}),p_items:null}),
   'address',{address:' المزة، شارع المدرسة، البناء الثاني ',map:'drop'});
  assert.equal(answer.line,'العنوان الجديد: المزة، شارع المدرسة، البناء الثاني\nحُذف رابط الموقع القديم.');
  assert.deepEqual(answer.change,{address_before:STREET,address:'المزة، شارع المدرسة، البناء الثاني',map_url:null,map:'drop',door:null});
  assert.equal((await row(o)).map_url,null);assert.equal(level,'warning');
  // His own list of changes still has it, to look at before he delivers.
  assert.equal((await raw('select count(*)::int n from naturecare_private.order_revisions where order_id=$1',[o]))[0].n,2);
 });

 await t.test('or with it: whoever answers says which',async()=>{
  const {o,answer}=await like(()=>sale(),'address',x=>call('ordersWrite','edit_order',{p_order:x,p_info:JSON.stringify({address:'برزة، الجادة الثالثة'}),p_items:null}),'address',{address:'برزة، الجادة الثالثة',map:'keep'});
  assert.equal(answer.line,'العنوان الجديد: برزة، الجادة الثالثة\nرابط الموقع القديم باقٍ.');assert.equal((await row(o)).map_url,OLD_MAP);
  const [open,bare]=[await sale(),await sale({map_url:null})],[first,second]=[await ask(open,'address'),await ask(bare,'address')];
  await assert.rejects(resolve(first,'address',{address:'برزة'}),{code:'PT400',message:'اختيار إبقاء رابط الموقع القديم أو حذفه مطلوب'});
  assert.equal((await resolve(second,'address',{address:'برزة'})).line,'العنوان الجديد: برزة','nothing is said of a link there is not');
  // Only the link was wrong.
  assert.equal((await resolve(first,'address',{address:STREET,map:'drop'})).line,'العنوان كما هو: '+STREET+'\nحُذف رابط الموقع القديم.');
 });

 await t.test('an order to the door of the house: the old door stays on it, and the captain reads that too',async()=>{
  const door=JSON.stringify({street:'الجلاء',building:'4',floor:'2',apartment:'7',landmark:'خلف الجامع'}),DOOR='الجلاء، بناء 4، الطابق 2، شقة 7 — خلف الجامع';
  const o=await sale({delivery_mode:'door',door_address:door}),d=await ask(o,'address');
  assert.equal((await call('answers','admin_decision_detail',{p_id:d})).order.door,DOOR,'known before the press');
  const answer=await resolve(d,'address',{address:'المزة، شارع المدرسة',map:'drop'});
  assert.equal(answer.line,'العنوان الجديد: المزة، شارع المدرسة\nحُذف رابط الموقع القديم.\nعنوان باب المنزل القديم باقٍ: '+DOOR+'.');
  assert.equal(answer.change.door,DOOR);assert.deepEqual((await row(o)).door_address,JSON.parse(door));
  const link=await resolve(await ask(await sale({delivery_mode:'door',door_address:door}),'address'),'address',{address:STREET,map:'drop'});
  assert.deepEqual([link.line,link.change.door],['العنوان كما هو: '+STREET+'\nحُذف رابط الموقع القديم.',null],'the address is the same, so its door is not an old one');
 });

 await t.test('the amount, out of the marketer’s profit',async()=>{
  const {o,answer}=await like(()=>sale({map_url:null}),'price',async x=>{
   await call('captain','request_price_change',{p_order:x,p_new_total:75,p_reason:'غيّرت رأيها ولا تريد الطلب.'});
   const [{id:request}]=await raw('select id from price_requests where order_id=$1',[x]);
   await quiet();await call('ordersWrite','decide_price_request',{p_id:request,p_approve:true,p_note:null});
  },'price',{total:75});
  assert.equal(answer.line,'المبلغ الجديد 75 ل.س.');assert.equal(Number((await row(o)).total),75);
  assert.deepEqual(answer.change,{total_before:105,total:75});
  assert.equal(Number((await raw('select sum(marketer_profit) s from order_price_snapshots s join order_items i on i.id=s.item_id where i.order_id=$1',[o]))[0].s),0);
  // It is in the order's own list of amounts asked and decided. The marketer reads the reason beside what came out of her
  // profit, so it is not the captain's words: he wrote them to the administration alone.
  assert.deepEqual((await raw('select captain_id,status,reason,old_total::float a,new_total::float b from price_requests where order_id=$1',[o])),[{captain_id:id(21),status:'approved',reason:'قرار الإدارة',a:105,b:75}]);
  const hers=async(fn,args)=>(await call('marketer',fn,args)).find(x=>x.id===o).adjustments.map(x=>[x.amount,x.reason]);
  assert.deepEqual(await hers('commerce_my_orders'),[[30,'قرار الإدارة']]);
  await db.exec('set session_replication_role=replica');await raw("update orders set status='delivered',delivered_at=now() where id=$1",[o]);await db.exec('set session_replication_role=origin');
  assert.deepEqual(await hers('marketer_order_history',{p_before:null}),[[30,'قرار الإدارة']]);
 });

 await t.test('a postponement, with its day and hours and never as agreed by the customer unless said so',async()=>{
  for(const make of [sale,customers]){
   const {o,answer,told}=await like(()=>make({map_url:null}),'refused',x=>call('ordersWrite','admin_orders_postpone',{p_orders:[x],p_deliver_from:at(48),p_deliver_to:at(56),p_request:randomUUID(),p_reason:'customer_request',p_note:null}),
    'postpone',{...when(48),reason:'customer_request'});
   assert.equal(told.marketer.length,1);if(make===customers)assert.equal(told.customer.length,1);
   const [f]=await raw("select * from naturecare_private.order_followups where order_id=$1 and status='open'",[o]);
   assert.equal(f.confirmed,false);assert.ok(same(f.deliver_from,at(48))&&same(f.deliver_to,at(56)));
   const [{text}]=await raw('select naturecare_private.followup_window_text($1,$2) text',[at(48),at(56)]);
   assert.equal(answer.line,'أُجّل التوصيل إلى '+text+'.');assert.match(answer.line,/\d{1,2} \S+.* من \d\d:\d\d إلى .*\d\d:\d\d\.$/);assert.doesNotMatch(answer.line,/غد|مؤكد|وافق/);
   assert.equal(answer.change.confirmed,false);assert.ok(same(answer.change.deliver_from,at(48))&&same(answer.change.deliver_to,at(56)));
  }
  const agreed=await ask(await sale()),answer=await resolve(agreed,'postpone',{...when(48),confirmed:true});
  assert.equal(answer.change.confirmed,true);assert.match(answer.line,/\nوافق الزبون على الموعد\.$/);
  for(const confirmed of ['true',1,null])assert.equal((await resolve(await ask(await sale()),'postpone',{...when(48),confirmed})).change.confirmed,false,'only the word true says it');
 });

 await t.test('an appointment there already, once the customer agrees on it',async()=>{
  const o=await sale(),d=await ask(o);
  await call('ordersWrite','admin_orders_postpone',{p_orders:[o],p_deliver_from:at(30),p_deliver_to:at(34),p_request:randomUUID()});
  await assert.rejects(resolve(d,'postpone',when(30,4)),{code:'PT409',message:'الطلب مؤجل إلى هذا الموعد؛ لم يتغيّر شيء'});
  await quiet();const answer=await resolve(d,'postpone',{...when(30,4),confirmed:true});
  assert.match(answer.line,/^تأكد موعد التوصيل: .*\nوافق الزبون على الموعد\.$/);assert.equal((await captainsTold(o)).length,1);
 });

 await t.test('a cancellation, with its reason',async()=>{
  for(const make of [sale,customers]){
   const {o,answer,told,level}=await like(()=>make({map_url:null}),'refused',x=>call('ordersWrite','cancel_order',{p_order:x,p_note:'غيّرت رأيها'}),'cancel',{reason:' غيّرت رأيها '});
   assert.deepEqual(told.marketerPhone,['أُلغي']);if(make===customers)assert.equal(told.customer.length,1);
   assert.equal(answer.line,'أُلغي الطلب. السبب: غيّرت رأيها');assert.deepEqual(answer.change,{reason:'غيّرت رأيها'});assert.equal(level,'danger');
   assert.equal((await row(o)).status,'cancelled');
  }
  const d=await ask(await sale());
  await assert.rejects(resolve(d,'cancel',{reason:'  '}),{code:'PT400',message:'سبب الإلغاء مطلوب'});
  await assert.rejects(resolve(d,'cancel',{reason:'س'.repeat(501)}),{code:'PT400',message:'سبب الإلغاء أطول من 500 حرف'});
 });

 await t.test('a reply alone, or the amount as it is: the order is not touched',async()=>{
  const [a,b]=[await sale(),await sale()],[reply,keep]=[await ask(a,'products'),await ask(b,'price')],[before,other]=[await row(a),await row(b)];
  await quiet();
  const answer=await resolve(reply,'reply',{},{note:'\n المنتجات كما هي. \n'});
  assert.deepEqual([answer.line,answer.answer,answer.change,answer.status],[null,'المنتجات كما هي.',null,'closed']);
  assert.deepEqual((await captainsTold(a)).map(n=>[n.kind,n.level,n.body]),[['decision_answer','info','الطلب #'+before.order_no+': المنتجات كما هي.']]);
  await assert.rejects(resolve(await ask(a,'products'),'reply'),{code:'PT400',message:'نص الرد مطلوب'});
  const kept=await resolve(keep,'keep_price');
  assert.deepEqual([kept.line,kept.answer,kept.change],['يبقى المبلغ 105 ل.س.','يبقى المبلغ 105 ل.س.',{total:105}]);
  assert.equal((await captainsTold(b)).length,1);
  assert.deepEqual([await row(a),await row(b)],[before,other]);assert.equal((await history(a)).length+(await history(b)).length,0);
 });

 await t.test('the amount as it is answers the captain’s own request for another one too',async()=>{
  const o=await sale(),d=await ask(o,'price'),before=await row(o);
  await call('captain','request_price_change',{p_order:o,p_new_total:90,p_reason:'خصم'});
  await quiet();assert.equal((await resolve(d,'keep_price')).line,'يبقى المبلغ 105 ل.س.');
  assert.deepEqual((await captainsTold(o)).map(n=>[n.kind,n.level,n.body]),[['decision_answer','info','الطلب #'+before.order_no+': يبقى المبلغ 105 ل.س.']],'he hears it once');
  assert.equal((await phones(o)).length,1);assert.deepEqual(await row(o),before);
  const [request]=await raw('select id,status,admin_note from price_requests where order_id=$1',[o]);
  assert.deepEqual([request.status,request.admin_note],['rejected','يبقى المبلغ كما هو']);
  // Nobody can approve it afterwards, and he may ask for another amount.
  await assert.rejects(call('ordersWrite','decide_price_request',{p_id:request.id,p_approve:true,p_note:null}),/تم البتّ في هذا الطلب مسبقاً/);
  await call('captain','request_price_change',{p_order:o,p_new_total:95,p_reason:'خصم أقل'});
 });
});

test('a change that is refused sends no answer and leaves nothing',async t=>{
 const w=await decisionWorld(),{db,raw,call,sale,customers,fresh,ask,resolve,decision,quiet,captainsTold,phones,others,row}=w;t.after(()=>db.close());
 const TABLES=['public.orders','public.order_items','public.order_events','public.price_requests','public.notifications','public.order_price_snapshots','net.calls',
  ...['order_decisions','order_followups','order_followup_events','order_revisions','marketer_notices','customer_notices','customer_push_outbox','console_order_steps','console_order_photos'].map(x=>'naturecare_private.'+x)];
 const picture=async()=>{const all={};for(const table of TABLES)all[table]=await raw('select md5(string_agg(x::text,chr(10) order by x::text)) h from '+table+' x');return all;};
 const refused=async(d,action,data,error,options)=>{const before=await picture();await assert.rejects(resolve(d,action,data,options),error);assert.deepEqual(await picture(),before,'no trace');};

 await t.test('the rules of the single action answer in their own words',async()=>{
  const o=await sale(),d=await ask(o,'price');
  await refused(d,'price',{total:74},{code:'PT409',message:/^الخصم \(31(\.0+)?\) يتجاوز ربح المسوّقة في هذا الطلب \(30(\.0+)?\)؛ لا يمكن اعتماده$/});
  await refused(d,'price',{total:120},{code:'PT409',message:'زيادة السعر على طلب مسوّقة غير معتمدة؛ يمكن رفض الطلب فقط'});
  await refused(d,'postpone',when(-3),{code:'PT409',message:'اختر موعد توصيل لاحقاً'});
  await refused(d,'postpone',{deliver_from:at(9),deliver_to:at(8)},{code:'PT409',message:'نهاية فترة التوصيل قبل بدايتها'});
  const hers=await ask(await customers(),'price');
  await refused(hers,'price',{total:90},{code:'PT409',message:/أكّده الزبون/});
 });

 await t.test('the captain’s own request for an amount is not decided by who may not change orders',async()=>{
  const o=await sale(),d=await ask(o,'price');await call('captain','request_price_change',{p_order:o,p_new_total:90,p_reason:'خصم'});
  for(const who of ['repliesOnly','repliesSeesOrders'])await refused(d,'keep_price',{},{code:'PT403',message:'للكابتن طلب تعديل سعر ينتظر القرار، ولا صلاحية لتعديل الطلبات. يمكن الرد فقط'},{who});
  assert.equal((await resolve(d,'reply',{},{who:'repliesOnly',note:'نراجع طلبك'})).status,'closed');
  assert.deepEqual(await raw('select status from price_requests where order_id=$1',[o]),[{status:'pending'}],'a reply says nothing of the amount');
 });

 await t.test('what is there already is no change',async()=>{
  const d=await ask(await sale(),'address');
  await refused(d,'address',{address:STREET,map:'keep'},{code:'PT409',message:'هذا هو العنوان المسجّل؛ لم يتغيّر شيء'});
  await refused(d,'price',{total:105},{code:'PT409',message:'هذا هو المبلغ المسجّل؛ لم يتغيّر شيء'});
 });

 await t.test('what is missing or malformed is said before anything is read',async()=>{
  const d=await ask(await sale(),'other');
  for(const [action,data,message] of [['address',{map:'drop'},'العنوان الصحيح مطلوب'],['address',{address:'س'.repeat(501),map:'drop'},'العنوان أطول من 500 حرف'],['address',{address:'برزة',map:'maybe'},'اختيار إبقاء رابط الموقع القديم أو حذفه مطلوب'],
   ['price',{},'المبلغ الجديد مطلوب'],['price',{total:'75'},'المبلغ الجديد مطلوب'],['price',{total:-1},'المبلغ الجديد مطلوب'],['postpone',{deliver_from:at(9)},'بداية الموعد ونهايته مطلوبتان'],['postpone',{deliver_from:'غدًا',deliver_to:at(9)},'بداية الموعد ونهايته مطلوبتان'],
   ['postpone',{...when(9),remind_at:'soon'},'موعد التذكير غير صالح'],['fix',{},'إجراء غير معروف'],[null,{},'إجراء غير معروف'],
   ['address',{address:'\n\t\u00a0',map:'drop'},'العنوان الصحيح مطلوب'],['cancel',{reason:' \r\n'},'سبب الإلغاء مطلوب'],['reply',[],'بيانات الإجراء غير صالحة'],['reply',{x:'س'.repeat(4000)},'بيانات الإجراء غير صالحة'],['postpone',{deliver_from:'2026-13-45T10:00Z',deliver_to:at(9)},'بداية الموعد ونهايته مطلوبتان'],['postpone',{deliver_from:'tomorrow',deliver_to:at(9)},'بداية الموعد ونهايته مطلوبتان']])await refused(d,action,data,{code:'PT400',message});
  await refused(d,'cancel',{reason:'س'},{code:'PT400',message:'الملاحظة أطول من 400 حرف'},{note:'س'.repeat(401)});
  await refused(d,'reply',{},{code:'PT400',message:'نص الرد أطول من 1000 حرف'},{note:'س'.repeat(1001)});
  await refused(d,'reply',{},{code:'PT400',message:'نص الرد مطلوب'},{note:'\n\t'});
  await refused(d,'reply',{},{code:'PT400',message:'معرف العملية مطلوب'},{note:'نعم',request:null});
  await refused(id(999),'reply',{},{code:'PT404',message:'طلب القرار غير موجود'},{note:'نعم'});
 });

 await t.test('an order that ended, or went to another captain, is not changed: a reply still goes',async()=>{
  const world=[[{status:'delivered'},'سُلّم الطلب، فلا يتغيّر. يمكن الرد فقط'],[{status:'cancelled'},'أُلغي الطلب، فلا يتغيّر. يمكن الرد فقط'],[{status:'returned'},'أُرجع الطلب، فلا يتغيّر. يمكن الرد فقط'],
   [{captain_id:id(22)},'الطلب الآن مع الكابتن نور، فلا يتغيّر من هنا. يمكن الرد فقط'],[{captain_id:null,status:'new'},'الطلب الآن بلا كابتن، فلا يتغيّر من هنا. يمكن الرد فقط']];
  for(const [values,message] of world){
   const o=await sale(),d=await ask(o);
   await db.exec('set session_replication_role=replica');
   for(const [key,value] of Object.entries(values))await raw(`update orders set ${key}=$2 where id=$1`,[o,value]);
   await db.exec('set session_replication_role=origin');
   for(const [action,data] of [['address',{address:'برزة',map:'drop'}],['price',{total:90}],['postpone',when(9)],['cancel',{reason:'لا يريد'}]])await refused(d,action,data,{code:'PT409',message});
   await quiet();await resolve(d,'reply',{},{note:'نعم'});
   assert.deepEqual((await captainsTold(o)).map(n=>[n.captain_id,n.kind]),[[id(21),'decision_answer']],'to the captain who asked');
  }
 });

 await t.test('a refusal that waits for the end of the change is a refusal here too',async()=>{
  // The amounts of the lines are checked when the transaction ends (check_app_lines).
  const o=await sale(),d=await ask(o,'price');
  await db.exec('set session_replication_role=replica');await raw('update order_price_snapshots set marketer_price=marketer_price+1 where item_id in (select id from order_items where order_id=$1)',[o]);await db.exec('set session_replication_role=origin');
  await refused(d,'price',{total:95},{code:'PT409',message:'بند المسوّقة يحتاج تثبيت تسعيره على الخادم'});
 });

 await t.test('only the captain who asked is left without the change’s own notice, and only of that order',async()=>{
  // An amount another captain had asked for when the order was his: he hears that it was decided.
  const o=await sale(),d=await ask(o,'price');
  await db.exec('set session_replication_role=replica');
  await raw("insert into price_requests(order_id,captain_id,old_total,new_total,reason) values($1,$2,105,100,'الزبون يطلب خصماً')",[o,id(22)]);await db.exec('set session_replication_role=origin');
  await quiet();await resolve(d,'price',{total:90});
  assert.deepEqual((await captainsTold(o)).map(n=>[n.captain_id,n.kind]).sort(),[[id(21),'decision_answer'],[id(22),'price_decision']]);
  assert.deepEqual((await raw('select new_total::float n,status from price_requests where order_id=$1 order by n',[o])),[{n:90,status:'approved'},{n:100,status:'rejected'}]);
  // News of the same order that the change did not make: the stock it was waiting for has come.
  const waiting=await sale({status:'assigned'}),discount=await ask(waiting,'price');
  await db.exec('set session_replication_role=replica');
  await raw("insert into order_stock_holds(order_id,warehouse_id,product_id,needed,short,state,eta,eta_basis) values($1,$2,$3,2,2,'out',now(),'lead')",[waiting,id(11),id(71)]);await db.exec('set session_replication_role=origin');
  await quiet();await resolve(discount,'price',{total:90});
  assert.deepEqual((await captainsTold(waiting)).map(n=>n.kind).sort(),['decision_answer','stock_ready']);
  // Afterwards every notice goes out as before, in the same transaction too.
  const next=await sale(),address=await ask(next,'address');
  await quiet();await db.exec('begin');await resolve(address,'address',{address:'برزة',map:'drop'});
  await call('ordersWrite','edit_order',{p_order:next,p_info:JSON.stringify({address:'المزة'}),p_items:null});await db.exec('commit');
  assert.deepEqual((await captainsTold(next)).map(n=>n.kind).sort(),['decision_answer','order_edit','order_revision']);
  // His own request of the same amount is the one that is approved, and he hears it once.
  const own=await sale(),asked=await ask(own,'price');await call('captain','request_price_change',{p_order:own,p_new_total:95,p_reason:'خصم'});
  await quiet();await resolve(asked,'price',{total:95});
  assert.deepEqual((await captainsTold(own)).map(n=>n.kind),['decision_answer']);
  assert.deepEqual((await raw('select new_total::float n,status,reason from price_requests where order_id=$1',[own])),[{n:95,status:'approved',reason:'خصم'}]);
 });

 await t.test('an order without a marketer: any amount down to the delivery',async()=>{
  const plainOrder=()=>fresh({status:'in_delivery',captain_id:id(21),order_source:'operations',membership_id:null,area_id:null,province_id:null});
  const d=await ask(await plainOrder(),'price');
  await refused(d,'price',{total:4},{code:'PT409',message:'الإجمالي المطلوب أقل من أجرة التوصيل'});
  assert.equal((await resolve(d,'price',{total:130})).change.total,130);
  assert.equal((await resolve(await ask(await plainOrder(),'price'),'price',{total:5})).change.total,5);
 });
});

test('the same request twice is one answer, and the second manager reads who answered',async t=>{
 const w=await decisionWorld(),{db,raw,call,sale,ask,resolve,decision,quiet,captainsTold,row,history}=w;t.after(()=>db.close());
 const o=await sale(),d=await ask(o,'price'),request=randomUUID(),data={total:90};
 await quiet();const first=await resolve(d,'price',data,{note:'لا يمكن أقل من ذلك.',request});
 // The answer was lost on its way. Since then the captain read it and delivered the order.
 await call('captain','captain_seen_decision',{p_id:d});
 await db.exec('set session_replication_role=replica');await raw("update orders set status='delivered' where id=$1",[o]);await db.exec('set session_replication_role=origin');
 const after=[await row(o),await history(o),await decision(d)];
 assert.deepEqual(await resolve(d,'price',data,{note:' لا يمكن أقل من ذلك. ',request}),first);
 assert.deepEqual([await row(o),await history(o),await decision(d)],after);assert.equal((await captainsTold(o)).length,1);
 await assert.rejects(resolve(d,'price',{total:80},{note:'لا يمكن أقل من ذلك.',request}),{code:'PT409',message:'معرف العملية استُخدم لبيانات مختلفة'});
 await assert.rejects(resolve(await ask(await sale(),'other'),'reply',{},{note:'نعم',request}),{code:'PT409',message:'معرف العملية استُخدم لبيانات مختلفة'});

 const answered=error=>{assert.equal(error.code,'PT409');assert.equal(error.message,'سبق الرد من لمى: المبلغ الجديد 90 ل.س. · لا يمكن أقل من ذلك.');
  const {answered_at,...said}=JSON.parse(error.detail);assert.ok(answered_at);
  assert.deepEqual(said,{status:'closed',answered_by:'لمى',answer:'المبلغ الجديد 90 ل.س.\nلا يمكن أقل من ذلك.',action:'price'});return true;};
 for(const [action,extra] of [['cancel',{reason:'لا يريد'}],['reply',{}]])await assert.rejects(resolve(d,action,extra,{who:'other',note:'نعم'}),answered);
 await assert.rejects(resolve(d,'price',data,{who:'other',note:'لا يمكن أقل من ذلك.',request}),answered,'a request belongs to who sent it');
 // Then somebody writes a second reply, after the one that is there. That is the answer now, and the press did something else.
 const {answered_at:p_seen}=await call('other','admin_decision_detail',{p_id:d});
 await call('repliesOnly','admin_answer_decision',{p_id:d,p_answer:'تصحيح: المبلغ 100',p_close:true,p_seen});
 await assert.rejects(resolve(d,'cancel',{reason:'لا يريد'},{who:'other'}),error=>error.message==='سبق الرد من repliesOnly: تصحيح: المبلغ 100'&&JSON.parse(error.detail).action===null);
 const later=await call('other','admin_decision_detail',{p_id:d});assert.deepEqual([later.answer,later.resolution],['تصحيح: المبلغ 100',null]);
 assert.deepEqual(await resolve(d,'price',data,{note:'لا يمكن أقل من ذلك.',request}),first,'the press sent again still has its own answer');
 // An answer of the console of before counts too, closed or not.
 const old=await ask(await sale());await call('repliesOnly','admin_answer_decision',{p_id:old,p_answer:'نتصل بالزبونة الآن',p_close:false});
 await assert.rejects(resolve(old,'cancel',{reason:'لا يريد'}),error=>error.code==='PT409'&&error.message==='سبق الرد من repliesOnly: نتصل بالزبونة الآن'&&JSON.parse(error.detail).action===null);
});

test('who may answer, and who may change the order',async t=>{
 const w=await decisionWorld(),{db,raw,call,sale,ask,resolve,row}=w;t.after(()=>db.close());
 const o=await sale(),d=await ask(o,'address'),change={address:'برزة',map:'drop'},before=await row(o);
 for(const who of ['decisionsRead','ordersWrite','followupsWrite','captain','marketer'])for(const action of ['reply','address'])
  await assert.rejects(resolve(d,action,change,{who,note:'نعم'}),{code:'PT403',message:'غير مسموح'},who);
 await assert.rejects(resolve(d,'reply',{},{who:null,note:'نعم'}),{code:'42501'});
 for(const who of ['repliesOnly','repliesSeesOrders'])for(const [action,data] of [['address',change],['price',{total:90}],['postpone',when(9)],['cancel',{reason:'لا يريد'}]])
  await assert.rejects(resolve(d,action,data,{who}),{code:'PT403',message:'لا صلاحية لتعديل الطلبات. يمكن الرد فقط'},who+' '+action);
 assert.deepEqual(await row(o),before);
 assert.equal((await resolve(d,'reply',{},{who:'repliesOnly',note:'نعم'})).answered_by,'repliesOnly');
 assert.equal((await resolve(await ask(o,'price'),'keep_price',{},{who:'repliesOnly'})).line,'يبقى المبلغ 105 ل.س.');
 assert.equal((await resolve(await ask(o,'price'),'price',{total:90},{who:'full'})).answered_by,'full');
 // What the change needs is asked of the account for this function only.
 await assert.rejects(call('repliesOnly','edit_order',{p_order:o,p_info:JSON.stringify(change),p_items:null}),/غير مسموح/);
 const grants=await raw(`select p.oid::regprocedure::text f,array(select grantee::regrole::text from aclexplode(p.proacl) where grantee<>p.proowner order by 1) who from pg_proc p
  where p.proname in ('admin_decision_resolve','decision_row','decision_block','decision_order','decision_resolution','decision_time','door_line','order_collection_at','order_items_for','order_price_limits') or p.oid='admin_decisions(text,text,uuid,integer)'::regprocedure order by 1`);
 assert.deepEqual(grants.map(g=>[g.f,g.who]),[['admin_decision_resolve(uuid,text,jsonb,text,uuid)',['authenticated']],['admin_decisions(text,text,uuid,integer)',['authenticated']],
  ...grants.filter(g=>g.f.startsWith('naturecare_private.')).map(g=>[g.f,[]])]);assert.equal(grants.length,11);
});

test('the detail has what the change needs before the press',async t=>{
 const w=await decisionWorld(),{db,raw,call,sale,customers,fresh,ask,resolve,row,history}=w;t.after(()=>db.close());
 const detail=(d,who='answers')=>call(who,'admin_decision_detail',{p_id:d});

 await t.test('the address with its link, the profit and the lowest amount, which is the one the press accepts',async()=>{
  const o=await sale(),d=await ask(o,'price'),x=await detail(d);
  assert.deepEqual(Object.keys(x).sort(),['answer','answered_at','answered_by','can_draft','captain','created_at','customer','id','note','order','order_id','order_no','order_status','reason','resolution','seen','status','total'],'every field of before, and two more');
  assert.deepEqual([x.total,x.can_draft,x.resolution],[105,true,null]);
  assert.deepEqual(x.order,{address:STREET,map_url:OLD_MAP,door:null,can_change:true,why:null,appointment:null,price:{can_change:true,why:null,total:105,profit:30,lowest:75,only_down:true,asked:null}});
  // With an offer, a gift line, a discount on the delivery and an amount decided before.
  const cases=[await sale({discount:7,total:98}),await sale({delivery_discount:5,total:100}),await sale({items_total:150,total:155},[[71,2],[72,1]]),await sale({status:'assigned'}),o];
  await raw('update order_price_snapshots set marketer_profit=7.33,marketer_price=42.67 where item_id in (select id from order_items where order_id=$1 and product_id=$2)',[cases[2],id(72)]);
  for(const [i,order] of cases.entries()){
   const one=i===4?d:await ask(order,'price');if(i===4)await call('ordersWrite','edit_order',{p_order:order,p_info:JSON.stringify({address:'برزة'}),p_items:null});
   const {price}=(await detail(one)).order;assert.ok(price.lowest<price.total);
   await assert.rejects(resolve(one,'price',{total:price.lowest-0.01}),{code:'PT409',message:/يتجاوز ربح المسوّقة/});
   assert.equal((await resolve(one,'price',{total:price.lowest})).total,price.lowest);
   const next=(await detail(await ask(order,'price'))).order.price;
   assert.deepEqual([next.profit,next.lowest,next.can_change,next.why],[0,price.lowest,false,'لم يبقَ للمسوّقة ربح يُخفَّض منه المبلغ']);
  }
 });

 await t.test('a shipping order: the fee its company takes for collecting is in the amount',async()=>{
  await db.exec(`set session_replication_role=replica;insert into shipping_companies(id,name) values('${id(300)}','زاجل');set session_replication_role=origin`);
  // Two for less than 90 of products and delivery, else three. It follows the amount until the parcel is handed over.
  const rule=JSON.stringify({tiers:[{from:0,to:89,fee:2},{from:90,to:null,fee:3}]}),parcel={fulfillment_type:'shipping',shipping_company_id:id(300),carrier_fee_rule:rule,collection_fee:3,total:108};
  const moving=()=>sale({...parcel,shipping_stage:'in_transit'}),waiting=values=>sale({...parcel,status:'assigned',shipping_stage:'awaiting_handoff',...values});
  for(const [make,lowest,fee] of [[moving,78,3],[waiting,77,2],[()=>waiting({payment_method:'shamcash_prepaid',collection_fee:0,total:105}),75,0]]){
   const o=await make(),d=await ask(o,'price'),{price}=(await detail(d)).order;
   assert.deepEqual([price.profit,price.lowest,price.can_change],[30,lowest,true]);
   await assert.rejects(resolve(d,'price',{total:lowest-0.01}),{code:'PT409',message:/يتجاوز ربح المسوّقة/});
   const answer=await resolve(d,'price',{total:90}),saved=await row(o);
   assert.deepEqual([answer.line,answer.change.total,Number(saved.total),Number(saved.collection_fee)],['المبلغ الجديد 90 ل.س.',90,90,fee]);
   assert.match((await history(o)).at(-1).note,/ إلى 90(\.00)?؛/);
   assert.equal((await detail(await ask(o,'address'))).order.price.lowest,lowest,'the lowest is the same after it');
   assert.equal((await resolve(await ask(o,'price'),'price',{total:lowest})).total,lowest);
  }
  // Just under the total, and the captain's own request approved from the order as today.
  assert.equal((await resolve(await ask(await moving(),'price'),'price',{total:106})).total,106);
  const own=await moving();await call('captain','request_price_change',{p_order:own,p_new_total:90,p_reason:'خصم'});
  const [{id:request}]=await raw('select id from price_requests where order_id=$1',[own]);
  await call('ordersWrite','decide_price_request',{p_id:request,p_approve:true,p_note:null});assert.equal(Number((await row(own)).total),90);
  // Between 91.99 and 93 there is no total: the fee goes from two to three.
  const between=await waiting(),d=await ask(between,'price');
  await assert.rejects(resolve(d,'price',{total:92.5}),{code:'PT409',message:'لا يصير إجمالي هذا الطلب 92.50 ل.س، لأن رسوم التحصيل تتغيّر مع المبلغ؛ يلزم مبلغ آخر'});
  assert.deepEqual([Number((await row(between)).total),(await call('answers','admin_decision_detail',{p_id:d})).status],[108,'open']);
  // One of the administration's own.
  const office=await fresh({...parcel,status:'in_delivery',captain_id:id(21),order_source:'operations',membership_id:null,shipping_stage:'in_transit'}),one=await ask(office,'price');
  assert.equal((await detail(one)).order.price.lowest,8);assert.equal((await resolve(one,'price',{total:130})).total,130);
 });

 await t.test('an amount that cannot change says why',async()=>{
  const hers=(await detail(await ask(await customers(),'price'))).order;
  assert.deepEqual([hers.can_change,hers.price.can_change,hers.price.why],[true,false,'أكّد الزبون مبلغ هذا الطلب، فلا يُعدَّل']);
  const free=await fresh({status:'in_delivery',captain_id:id(21),order_source:'operations',membership_id:null,area_id:null,province_id:null}),d=await ask(free,'price');
  assert.deepEqual((await detail(d)).order.price,{can_change:true,why:null,total:105,profit:null,lowest:5,only_down:false,asked:null});
  await call('captain','request_price_change',{p_order:free,p_new_total:95,p_reason:'خصم'});
  assert.equal((await detail(d)).order.price.asked,95,'what he asked for in the order itself');
  // A discount above the delivery: nothing below zero is offered, and zero is accepted.
  const cut=await ask(await fresh({status:'in_delivery',captain_id:id(21),order_source:'operations',membership_id:null,area_id:null,province_id:null,discount:10,total:95}),'price');
  assert.equal((await detail(cut)).order.price.lowest,0);assert.equal((await resolve(cut,'price',{total:0})).total,0);
 });

 await t.test('the appointment it has, and why nothing can be changed',async()=>{
  const o=await sale(),d=await ask(o);
  await call('ordersWrite','admin_orders_postpone',{p_orders:[o],p_deliver_from:at(30),p_deliver_to:at(34),p_request:randomUUID()});
  const {appointment}=(await detail(d)).order;assert.ok(same(appointment.deliver_from,at(30))&&same(appointment.deliver_to,at(34)));assert.equal(appointment.confirmed,false);
  await db.exec('set session_replication_role=replica');await raw("update orders set status='delivered' where id=$1",[o]);await db.exec('set session_replication_role=origin');
  const {order,can_draft}=await detail(d);
  assert.deepEqual([can_draft,order.can_change,order.why,order.price.can_change],[false,false,'سُلّم الطلب، فلا يتغيّر. يمكن الرد فقط',false]);
 });

 await t.test('what an account may see of the order',async()=>{
  const d=await ask(await sale(),'address');
  assert.equal((await detail(d,'repliesOnly')).order,null,'the address, the link and the profit are of the orders section');
  const seen=(await detail(d,'repliesSeesOrders')).order;
  assert.deepEqual([seen.can_change,seen.why,seen.map_url],[false,'لا صلاحية لتعديل الطلبات. يمكن الرد فقط',OLD_MAP]);
  await assert.rejects(detail(d,'ordersWrite'),{code:'42501'});
  assert.equal(await detail(id(999)),null);
 });

 await t.test('and what was done, afterwards',async()=>{
  const d=await ask(await sale(),'address');await resolve(d,'address',{address:'برزة',map:'drop'},{note:'نعم'});
  const x=await detail(d);assert.equal(x.order.can_change,false);
  assert.deepEqual([x.resolution.action,x.resolution.line,x.resolution.reply_note,x.resolution.change.map_url],['address','العنوان الجديد: برزة\nحُذف رابط الموقع القديم.','نعم',null]);
  assert.deepEqual(Object.keys(x.resolution).sort(),['action','change','line','reply_note']);
 });
});

test('the open questions, the one that waits longest first, page by page',async t=>{
 const w=await decisionWorld(),{db,raw,call,resolve}=w;t.after(()=>db.close());
 // One open question of a reason for an order, so each has its own order. Two of each minute: the time alone does not say
 // which is first.
 await db.exec('set session_replication_role=replica');
 await raw(`insert into orders(id,order_no,customer_name,customer_phone,captain_id,status,total) overriding system value
  select ('00000000-0000-4000-9100-'||lpad(n::text,12,'0'))::uuid,5000+n,'زبونة '||n,'0933',$1,'in_delivery',n from generate_series(1,130) n`,[id(21)]);
 await raw(`insert into naturecare_private.order_decisions(id,order_id,captain_id,reason,note,status,created_at)
  select ('00000000-0000-4000-9000-'||lpad(n::text,12,'0'))::uuid,('00000000-0000-4000-9100-'||lpad(n::text,12,'0'))::uuid,$1,'other','سؤال '||n,
   case when n>124 then 'closed' else 'open' end,now()-make_interval(mins=>1000-n/2) from generate_series(1,130) n order by n desc`,[id(21)]);
 await db.exec('set session_replication_role=origin');
 const list=(args={},who='answers')=>call(who,'admin_decisions',{p_status:'open',p_sort:'oldest',p_after:null,p_limit:50,...args}),numbers=page=>page.rows.map(r=>Number(r.note.slice(5)));
 const before=await call('answers','admin_decisions',{p_status:'open',p_offset:0});
 const first=await list();
 assert.deepEqual(numbers(first),Array.from({length:50},(_,i)=>i+1));assert.equal(first.more,true);
 assert.deepEqual(first.counts,{open:124,closed:6});assert.deepEqual(first.counts,before.counts);
 assert.deepEqual(Object.keys(first.rows[0]).sort(),Object.keys(before.rows[0]).sort(),'the fields of the list of before');
 assert.deepEqual([first.rows[0].customer,first.rows[0].captain,first.rows[0].total,first.rows[0].order_status],['زبونة 1','سامي',1,'in_delivery']);
 // One of the page is answered in between: the next page begins where this one ended, and misses none.
 for(const i of [0,49])await resolve(first.rows[i].id,'reply',{},{note:'نعم'});
 const second=await list({p_after:first.rows.at(-1).id}),third=await list({p_after:second.rows.at(-1).id});
 assert.deepEqual([...numbers(second),...numbers(third)],Array.from({length:74},(_,i)=>i+51));assert.deepEqual([second.more,third.more],[true,false]);
 assert.deepEqual(numbers(await list({p_sort:'newest',p_limit:3})),[124,123,122]);
 assert.deepEqual(numbers(await list({p_status:'closed',p_limit:2})),[1,50]);
 const all=[];for(let page={more:true};page.more;all.push(...numbers(page)))page=await list({p_status:'all',p_after:page.rows?.at(-1).id??null,p_limit:9});
 assert.deepEqual(all,Array.from({length:130},(_,i)=>i+1));
 assert.equal((await list({p_limit:2})).rows.length,2,'the next one after an answer is one short call');
 for(const [args,message] of [[{p_sort:'price'},'ترتيب غير معروف'],[{p_status:'new'},'حالة غير معروفة'],[{p_after:id(999)},'بداية الصفحة غير موجودة'],[{p_limit:0},'عدد الأسطر بين 1 و100'],[{p_limit:101},'عدد الأسطر بين 1 و100']])
  await assert.rejects(list(args),{code:'PT400',message});
 for(const who of ['decisionsRead','repliesOnly'])assert.equal((await list({},who)).rows.length,50);
 for(const who of ['ordersWrite','captain'])await assert.rejects(list({},who),/غير مسموح/);
 // The call of before: the newest first, fifty by fifty, as it always was.
 const again=await call('answers','admin_decisions',{p_status:'open',p_offset:0});
 assert.equal(again.rows.length,50);assert.ok(again.rows.every((r,i)=>!i||new Date(r.created_at)<=new Date(again.rows[i-1].created_at)));
 assert.deepEqual(Object.keys(again).sort(),['counts','rows']);
 await db.exec('analyze naturecare_private.order_decisions;set enable_seqscan=off');
 const plan=(await raw("explain select id from naturecare_private.order_decisions where status='open' order by created_at,id limit 51")).map(r=>r['QUERY PLAN']).join('\n');
 assert.match(plan,/Index/);assert.doesNotMatch(plan,/Sort/);
});
