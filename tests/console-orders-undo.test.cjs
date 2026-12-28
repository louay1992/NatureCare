// «تراجع» (20261231035200_order_undo.sql): a step of the orders list is taken back, by who did it, for five minutes, while
// nothing else happened to the order. The order returns as it was, its history says what happened, and its captain is told.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {at,same,id,uid}=require('./support/console-people.cjs');
const {orderWorld,states}=require('./support/console-order-world.cjs');
const {company}=require('./goals-fixture.cjs');

// What must be the same after an undo: the order without the counters that only grow, its stock and its open follow-ups.
const scene=({raw,row,reserved})=>async o=>{
 const {tracking_revision,tracking_updated_at,content_revision,...order}=await row(o);
 const followups=await raw(`select kind,captain_id,status,due_at,deliver_from,deliver_to,confirmed,reason,note,shared_note,outcome,postpone_count,first_due_at,notified_at,escalated_at
  from naturecare_private.order_followups where order_id=$1 and status='open' order by kind`,[o]);
 const [{calls,handoffs}]=await raw(`select (select count(*)::int from naturecare_private.marketer_followups where order_id=$1 and closed_at is null) calls,
  (select count(*)::int from naturecare_private.order_handoffs where order_id=$1 and status='pending') handoffs`,[o]);
 return {order,reserved:await reserved(o),followups,calls,handoffs};
};
const setup=async()=>{
 const world=await orderWorld(),{call}=world;
 return {...world,look:scene(world),
  undo:(answer,who='ordersWrite')=>call(who,'admin_orders_undo',{p_request:answer.request}),
  move:(orders,status,args={},who='ordersWrite')=>call(who,'admin_orders_status',{p_orders:orders,p_status:status,p_request:randomUUID(),...args}),
  later:(orders,args={})=>call('ordersWrite','admin_orders_postpone',{p_orders:orders,p_deliver_from:at(24),p_deliver_to:at(30),p_request:randomUUID(),...args})};
};

test('a status changed in the row is done as in the order itself',async t=>{
 const {db,call,fresh,row,history,reserved,move}=await setup();
 try{
  await t.test('one by one, with the reason of each refusal',async()=>{
   const [alone,a,b,closed]=[await fresh({status:'assigned',captain_id:id(21)}),await fresh({status:'assigned',captain_id:id(21)}),await fresh(),await fresh({status:'delivered',captain_id:id(21)})];
   await call('ordersWrite','set_order_status',{p_order:alone,p_status:'in_delivery'});
   const answer=await move([a,b,closed,id(999)],'in_delivery');
   assert.deepEqual([answer.action,answer.done,answer.refused],['status',1,3]);
   assert.deepEqual(answer.results.map(r=>r.reason),[null,'لا يمكن تغيير حالة هذا الطلب','لا يمكن تغيير حالة هذا الطلب','الطلب غير موجود']);
   assert.deepEqual([(await row(a)).status,(await row(a)).fulfillment_warehouse_id,await reserved(a)],['in_delivery',id(11),await reserved(alone)]);
   assert.deepEqual(await history(a),await history(alone));
   assert.deepEqual(states(await move([a],'in_delivery')),['already']);
  });
  await t.test('the same status again in two minutes writes nothing: it says so, and the way back is the first one’s',async()=>{
   const o=await fresh({status:'in_delivery',captain_id:id(21)}),first=await move([o],'no_answer'),lines=(await history(o)).length;
   const again=await move([o],'no_answer');
   assert.deepEqual([states(again),again.undo_until,again.results[0].undo],[['already'],null,false]);assert.equal((await history(o)).length,lines);
   const back=await call('ordersWrite','admin_orders_undo',{p_request:first.request});
   assert.deepEqual(back.results.map(r=>[r.state,r.status]),[['done','in_delivery']]);
   assert.deepEqual(states(await move([o],'no_answer')),['done'],'taken back, it is a new attempt');
  });
  await t.test('a note is asked for where the order asks for it, and the steps that need a question are not here',async()=>{
   const o=await fresh({status:'in_delivery',captain_id:id(21)});
   assert.equal((await move([o],'other')).results[0].reason,'اكتب الملاحظة');
   assert.deepEqual(states(await move([o],'other',{p_note:'ينتظر أخاها'})),['done']);assert.equal((await row(o)).captain_note,'ينتظر أخاها');
   for(const status of ['delivered','cancelled','returned','new','assigned',null])assert.equal((await move([o],status)).results[0].reason,'حالة غير صالحة',status);
   for(const who of ['ordersRead','followupsWrite','catalogue','captain','marketer',null])await assert.rejects(move([o],'closed',{},who),undefined,String(who));
  });
 }finally{await db.close();}
});

test('«تراجع» puts an order back as it was',async t=>{
 const {db,raw,call,fresh,assign,row,history,told,reserved,postpone,look,undo,move,later}=await setup();
 const back=async(o,step,who)=>{
  const before=await look(o),answer=await step();
  assert.deepEqual(answer.results.filter(r=>r.order_id===o).map(r=>[r.state,r.undo,r.undo_reason]),[['done',true,null]],JSON.stringify(answer.results));
  assert.notDeepEqual(await look(o),before);
  const undone=await undo(answer,who);
  assert.deepEqual(undone.results.filter(r=>r.order_id===o).map(r=>[r.state,r.reason]),[['done',null]]);
  assert.deepEqual(await look(o),before);
  return {answer,undone};
 };
 try{
  await t.test('orders just given to a captain wait again, and he is told',async()=>{
   const [a,b]=[await fresh(),await fresh({order_source:'operations',membership_id:null,area_id:null,delivery_fee:0,total:100})];
   const before=[await look(a),await look(b)];
   const answer=await assign([a,{order_id:b,captain_id:id(23)}]);
   assert.deepEqual(states(answer),['done','done']);assert.equal(Number((await row(b)).total),109,'an order of the office takes the wage of its captain');
   assert.ok(same(answer.undo_until,new Date(new Date((await raw('select created_at from naturecare_private.console_order_steps where request_id=$1',[answer.request]))[0].created_at).getTime()+3e5)));
   const undone=await undo(answer);
   assert.deepEqual([undone.action,undone.undone,undone.done,undone.refused,undone.request],['undo','assign',2,0,answer.request]);
   assert.deepEqual(undone.results.map(r=>[r.order_id,r.state,r.reason,r.captain,r.status]),[[a,'done',null,null,'new'],[b,'done',null,null,'new']]);
   assert.deepEqual([await look(a),await look(b)],before);
   // The history keeps the step, says it was taken back, and shows it as no step of the order.
   assert.deepEqual((await history(a)).map(e=>[e.status,e.note]),[['new','خطوة تراجعت عنها الإدارة: إسناد حسب المنطقة مع حفظ أجرة الطلب'],['new','تراجعت الإدارة عن إسناد الطلب إلى سامي، وعاد كما كان']]);
   assert.equal((await history(a))[1].by_email,'cp-ordersWrite@test');
   for(const [o,captain] of [[a,id(21)],[b,id(23)]]){
    const notices=await told(o);
    assert.deepEqual(notices.map(n=>[n.captain_id,n.kind]),[[captain,'new_order'],[captain,'order_removed']]);
    assert.doesNotMatch(notices[1].body,/كابتن آخر/);assert.match(notices[1].body,/أعادت الإدارة الطلب إلى الانتظار/);
   }
   // Her list of steps is as before, and what she had not read yet is gone.
   assert.equal((await raw('select count(*)::int n from naturecare_private.marketer_notices where order_id=$1',[a]))[0].n,0);
   const steps=await call('marketer','commerce_my_order_events',{p_order:a});
   assert.deepEqual(steps,[]);
  });

  await t.test('an order that was on its way returns to its captain with its stock, its appointment and its times',async()=>{
   const o=await fresh({},[[71,2],[72,1]]);
   await assign([o]);await move([o],'in_delivery');await postpone(o,20,{p_note:'خلف الصيدلية'});
   await raw(`update orders set status_at=now()-interval '3 hours',public_note='قرب الدوار',public_note_at=now()-interval '2 hours',captain_eta=now()+interval '1 hour' where id=$1`,[o]);
   await raw('insert into naturecare_private.order_handoffs(id,order_id,from_captain,to_captain) values(gen_random_uuid(),$1,$2,$3)',[o,id(21),id(22)]);
   assert.equal((await reserved(o)).length,2);
   await back(o,()=>assign([{order_id:o,captain_id:id(23)}],{p_reason:'تجربة'}));
   assert.deepEqual((await told(o)).filter(n=>/new_order|order_removed/.test(n.kind)).slice(-4).map(n=>[n.captain_id,n.kind]).sort(),[[id(21),'order_removed'],[id(21),'new_order'],[id(23),'new_order'],[id(23),'order_removed']].sort());
   assert.deepEqual((await raw("select before_data->>'captain_id' b,after_data->>'captain_id' a from commerce_audit_log where entity_kind='order_captain' and entity_id=$1 order by id",[o])),
    [{b:id(21),a:id(23)},{b:id(23),a:id(21)}]);
  });

  await t.test('so does one nobody answered, whose stock is held with no new start of the delivery',async()=>{
   const o=await fresh();
   await assign([o]);await move([o],'in_delivery');await move([o],'no_answer',{p_note:'رن ثلاث مرات'});
   assert.equal((await look(o)).calls,1);
   await back(o,()=>assign([{order_id:o,captain_id:id(22)}],{p_reason:'تجربة'}));
   assert.equal((await row(o)).captain_note,'رن ثلاث مرات');
  });

  await t.test('a postponement: the new one is gone, the older one has its first appointment again',async()=>{
   const o=await fresh({status:'no_answer',captain_id:id(21),attempt_result:'no_answer'});
   await call('captain','captain_set_call_reminder',{p_order:o,p_due:at(3),p_request:randomUUID()});
   assert.deepEqual((await look(o)).followups.map(f=>f.kind),['call']);
   await back(o,()=>later([o]));
   const kinds=async()=>(await raw('select f.status,f.close_reason,f.reason,v.kind from naturecare_private.order_followups f join naturecare_private.order_followup_events v on v.followup_id=f.id where f.order_id=$1 and f.kind=$2',[o,'postpone']));
   assert.deepEqual(await kinds(),[{status:'cancelled',close_reason:'undone',reason:null,kind:'undone'}]);
   const notice=(await told(o)).at(-1);
   assert.deepEqual([notice.captain_id,notice.kind],[id(21),'order']);assert.match(notice.title,/^تراجعت الإدارة عن تأجيل الطلب #\d+$/);
   assert.match((await history(o)).at(-1).note,/^تراجعت الإدارة عن تأجيل التوصيل، وعاد الطلب كما كان$/);

   const p=await fresh({status:'in_delivery',captain_id:id(21)});await postpone(p,20,{p_note:'خلف الصيدلية',p_shared_note:'بعد العصر'});
   await back(p,()=>later([p],{p_reason:'not_available'}));
   assert.match((await told(p)).at(-1).body,/^موعده كما كان: /);
  });

  await t.test('a status: what it reserved is free, what it closed is open again',async()=>{
   const start=await fresh({status:'assigned',captain_id:id(21)});
   await back(start,()=>move([start],'in_delivery'));
   assert.deepEqual(await reserved(start),[]);assert.equal((await row(start)).fulfillment_warehouse_id,null);
   const called=await fresh({status:'no_answer',captain_id:id(21),attempt_result:'address_closed',attempt_at:at(-2),status_at:at(-2)});
   await raw('insert into naturecare_private.marketer_followups(order_id,opened_at) values($1,$2)',[called,at(-2)]);
   await call('captain','captain_set_call_reminder',{p_order:called,p_due:at(3),p_request:randomUUID()});
   await back(called,()=>move([called],'in_delivery'));
   await back(called,()=>move([called],'closed'));
   await back(called,()=>move([called],'other',{p_note:'تجربة'}));
   const lines=(await history(called)).slice(-2).map(e=>[e.status,e.note]);
   assert.deepEqual(lines,[['no_answer','خطوة تراجعت عنها الإدارة: ملاحظة أخرى · تجربة'],['no_answer','تراجعت الإدارة عن الحالة «ملاحظة أخرى»، وعاد الطلب كما كان']]);
   assert.match((await told(called)).at(-1).body,/لم يتم الرد/,'the captain reads the status it has again');
  });

  await t.test('the customer never hears of a step she had not heard of, and reads what is true when she had',async()=>{
   await db.exec(`set session_replication_role=replica;
    insert into customer_accounts(id,user_id,name,phone) values('${id(90)}','${id(91)}','هبة قاسم','0933000900');
    insert into naturecare_private.customer_push_subscriptions(account_id,endpoint,p256dh,auth,consent_version,categories) values('${id(90)}','https://push.test/1','${'k'.repeat(87)}','${'a'.repeat(22)}','1','{}');
    update naturecare_private.customer_push_settings set enabled=true;set session_replication_role=origin;`);
   const o=await fresh({status:'in_delivery',captain_id:id(21),entry_channel:'customer',customer_account_id:id(90)});
   const news=async()=>(await raw('select event from naturecare_private.customer_notices where order_id=$1 order by created_at',[o])).map(n=>n.event);
   const pushes=async()=>(await raw('select kind from naturecare_private.customer_push_outbox where order_id=$1 and dropped is null order by id',[o])).map(p=>p.kind);
   const wrong=await move([o],'no_answer');
   assert.deepEqual([await news(),await pushes()],[['missed'],['missed']]);
   await undo(wrong);
   assert.deepEqual([await news(),await pushes()],[[],[]]);
   const seen=await move([o],'no_answer');
   await raw('update naturecare_private.customer_notices set read_at=now() where order_id=$1',[o]);
   await raw('update naturecare_private.customer_push_outbox set sent_at=now(),claimed_at=now() where order_id=$1 and dropped is null',[o]);
   await undo(seen);
   assert.deepEqual([await news(),await pushes()],[['missed','on_the_way'],['missed','on_the_way']]);
  });

  await t.test('with the availability gate on too',async()=>{
   await raw('update commerce_settings set availability_gate=true');
   try{
    const o=await fresh();
    await back(o,()=>assign([o]));
    await assign([o]);await move([o],'in_delivery');
    await back(o,()=>assign([{order_id:o,captain_id:id(23)}],{p_reason:'تجربة'}));
    await back(o,()=>move([o],'closed'));
   }finally{await raw('update commerce_settings set availability_gate=false');}
  });
 }finally{await db.close();}
});

test('«تراجع» leaves alone what it cannot put back',async t=>{
 const {db,raw,call,fresh,assign,row,history,told,look,undo,move,later}=await setup();
 const reasons=a=>a.results.map(r=>r.reason);
 try{
  await t.test('an order something else happened to, and only that one',async()=>{
   const [a,b,c]=[await fresh(),await fresh(),await fresh()],answer=await assign([a,b,c]);
   await call('captain','captain_record_attempt',{p_order:b,p_status:'in_delivery'});
   await call('captain','captain_postpone_order',{p_order:c,p_reason:'customer_request',p_note:null,p_shared_note:null,p_deliver_from:at(5),p_deliver_to:at(6),p_remind_at:at(4),p_confirmed:false,p_request:randomUUID()});
   const before=[await look(b),await look(c)],undone=await undo(answer);
   assert.deepEqual([undone.done,undone.refused],[1,2]);
   assert.deepEqual(reasons(undone),[null,'تغيّر الطلب بعد هذا الإجراء؛ لا يمكن التراجع عنه','تغيّر الطلب بعد هذا الإجراء؛ لا يمكن التراجع عنه']);
   assert.equal((await row(a)).status,'new');assert.deepEqual([await look(b),await look(c)],before);
  });

  await t.test('the step of somebody else, an old one, and one that is unknown',async()=>{
   const o=await fresh(),answer=await assign([o]),before=await look(o);
   for(const who of ['ordersRead','followupsWrite','captain','marketer',null])await assert.rejects(undo(answer,who),undefined,String(who));
   await assert.rejects(undo(answer,'full'),{message:'الإجراء غير موجود أو نفّذه حساب آخر'});
   await assert.rejects(undo({request:randomUUID()}),{message:'الإجراء غير موجود أو نفّذه حساب آخر'});
   await raw("update naturecare_private.console_order_steps set created_at=created_at-interval '6 minutes' where request_id=$1",[answer.request]);
   await assert.rejects(undo(answer),{message:'انتهت مهلة التراجع (5 دقائق)'});
   assert.deepEqual(await look(o),before);
  });

  await t.test('pressed twice: the same answer, once done; and it cannot be undone back',async()=>{
   const o=await fresh(),answer=await assign([o]),first=await undo(answer),lines=(await history(o)).length,notices=(await told(o)).length;
   assert.deepEqual(await undo(answer),first);
   assert.deepEqual([(await history(o)).length,(await told(o)).length,(await row(o)).status],[lines,notices,'new']);
   await raw("update naturecare_private.console_order_steps set created_at=created_at-interval '6 minutes' where request_id=$1",[answer.request]);
   assert.deepEqual(await undo(answer),first,'the lost answer of an undo that was done is still there');
   assert.deepEqual(states(await assign([o])),['done'],'the order can be given again');
  });

  await t.test('a box that was opened for it stays open, and the step says so at once',async()=>{
   await db.exec(`set session_replication_role=replica;
    insert into products(id,name,price,cost,pack_of,pack_size) values('${id(73)}','علبة أقنعة',90,40,null,null),('${id(74)}','ظرف قناع',10,4,'${id(73)}',10);
    insert into stock(warehouse_id,product_id,qty) values('${id(11)}','${id(73)}',5);set session_replication_role=origin;`);
   const o=await fresh({status:'assigned',captain_id:id(21)},[[74,2]]),answer=await move([o],'in_delivery');
   assert.deepEqual(answer.results.map(r=>[r.state,r.undo,r.undo_reason]),[['done',false,'فُتحت علبة من المستودع لهذا الطلب']]);
   assert.equal(answer.undo_until,null);
   const before=await look(o);
   assert.deepEqual(reasons(await undo(answer)),['لا يمكن التراجع: فُتحت علبة من المستودع لهذا الطلب']);
   assert.deepEqual(await look(o),before);
  });

  await t.test('stock another order took in between',async()=>{
   const [o,other]=[await fresh({},[[72,3]]),await fresh({status:'assigned',captain_id:id(21)},[[72,2]])];
   await assign([o]);await move([o],'in_delivery');
   const [{held}]=await raw('select coalesce(sum(qty),0)::int held from stock_reservations where warehouse_id=$1 and product_id=$2',[id(11),id(72)]);
   await raw('update stock set qty=$3 where warehouse_id=$1 and product_id=$2',[id(11),id(72),held+1]);
   const answer=await assign([{order_id:o,captain_id:id(23)}],{p_reason:'تجربة'});
   assert.deepEqual(states(await move([other],'in_delivery')),['done']);
   const before=await look(o);
   assert.deepEqual(reasons(await undo(answer)),['المخزون الذي كان محجوزًا للطلب لم يعد متاحًا']);
   assert.deepEqual(await look(o),before);
   await raw('update stock set qty=20 where warehouse_id=$1',[id(11)]);
  });

  await t.test('a fast delivery that has left',async()=>{
   const o=await fresh({status:'assigned',captain_id:id(21)});
   await db.exec('set session_replication_role=replica');
   await db.query(`insert into naturecare_private.express_contract(id,seller,policy,selection,payer,extra,original_total,base_fee,base_profit,phase,applied,required,start_by,due,products)
    values($1,$2,'{}','{}','customer',10,105,5,10,'accepted',true,false,now()+interval '1 hour',now()+interval '3 hours','[]')`,[o,id(41)]);
   await db.exec('set session_replication_role=origin');
   const answer=await move([o],'in_delivery');
   assert.deepEqual(answer.results.map(r=>[r.state,r.undo,r.undo_reason]),[['done',false,'بدأ تنفيذ طلب التوصيل السريع']]);
   assert.deepEqual(states(await undo(answer)),['refused']);assert.equal((await row(o)).status,'in_delivery');
  });
 }finally{await db.close();}
});

test('a step that would hold the captains up for seconds is refused before it begins, with how many can go at once',async t=>{
 const {db,call,fresh,assign,row,history,move}=await setup();t.after(()=>db.close());
 // Ninety orders wait for a product with twenty pieces: each order that changes makes the system look again at all of them.
 const waiting=[];for(let i=0;i<90;i++)waiting.push(await fresh({status:'assigned',captain_id:id(21)}));
 const refused=/^طلبات كثيرة تنتظر المنتجات نفسها؛ الحد الآن في المرة الواحدة: (\d+)$/;let most;
 await assert.rejects(move(waiting.slice(0,50),'no_answer'),e=>{assert.equal(e.code,'PT409');[,most]=e.message.match(refused);return true;});
 assert.equal((await row(waiting[0])).status,'assigned');assert.equal((await history(waiting[0])).length,0);
 const answer=await move(waiting.slice(0,+most),'no_answer');
 assert.ok(+most>=40&&+most<50,most);assert.deepEqual([answer.done,answer.refused],[+most,0],'the number it gives goes through');
 // The same orders of a product there is enough of, and one order alone, always go.
 const plenty=[];await db.query('update stock set qty=5000 where product_id=$1',[id(72)]);
 for(let i=0;i<50;i++)plenty.push(await fresh({status:'assigned',captain_id:id(21)},[[72,2]]));
 assert.equal((await move(plenty,'no_answer')).done,50);
 // Given to a captain it is less work, until many more wait.
 assert.equal((await assign(waiting.slice(50,60).map(order_id=>({order_id,captain_id:id(22)})),{p_reason:'تجربة'})).done,10);
 for(let i=0;i<90;i++)waiting.push(await fresh({status:'assigned',captain_id:id(21)}));
 const news=[];for(let i=0;i<50;i++)news.push(await fresh());
 await assert.rejects(assign(news),{code:'PT409',message:refused});assert.equal((await row(news[0])).status,'new');
 assert.equal((await call('ordersWrite','admin_orders_assign',{p_items:JSON.stringify([{order_id:news[0]}]),p_request:randomUUID()})).done,1);
});

test('the marketer hears of a step that is taken back in one push that says so',async t=>{
 const {db,raw,fresh,assign,undo,move}=await setup();t.after(()=>db.close());
 await db.exec(`set session_replication_role=replica;insert into push_config(key,value) values('fn_url','https://push.test'),('push_secret','s') on conflict(key) do update set value=excluded.value;
  insert into push_subscriptions(endpoint,p256dh,auth,app_scope,auth_user_id) values('https://push.test/m','k','a','marketer','${uid('marketer')}');set session_replication_role=origin;`);
 const heard=async()=>{const all=await raw("select payload->>'body' body from net.calls where payload->>'marketer_user' is not null order by id");await db.exec('delete from net.calls');return all.map(x=>x.body);};
 const o=await fresh({status:'no_answer',captain_id:id(21),attempt_at:at(-1),status_at:at(-1)});
 const again=await move([o],'no_answer');assert.deepEqual(await heard(),['محاولة توصيل جديدة، لم يردّ الزبون']);
 await undo(again);assert.deepEqual(await heard(),['تراجعت الإدارة عن الحالة «لم يتم الرد»، وعاد الطلب كما كان']);
 const moved=await assign([{order_id:o,captain_id:id(23)}],{p_reason:'أقرب إلى الزبون'});await heard();
 await undo(moved);assert.deepEqual(await heard(),['تراجعت الإدارة عن إسناد الطلب إلى جاد، وعاد كما كان']);
});

test('an order with a prize goes back when only its own prize holds the rest of the stock',async t=>{
 const c=await company('up',null,{availability:true}),{raw,call}=c;t.after(()=>c.db.close());let key=2000;const next=()=>id(++key);
 await c.marketer('Mira',next(),next(),'Mira','0900000301',c.teams.A,'sup');await raw('insert into subscription_owners(user_id) values($1)',[c.who('admin').uid]);
 const wheel=await call('admin','select admin_reward_wheel_create($1)',[JSON.stringify({operation:next(),title:'هدية',starts_at:at(-1),ends_at:at(24),condition:'orders',threshold:1,spins_per_member:1,
  prizes:[{kind:'gift_min',label:'هدية',value:1,quantity:10,terms:{valid_days:30,channels:['personal','customer'],min_products:100,product_id:id(1),units:1}}]})]);
 await call('admin','select admin_reward_wheel_set_state($1,$2)',[wheel,'active']);
 await c.deliver(await c.place('Mira',next(),[{product_id:id(4),qty:1,profit:0}]));
 const {next_request}=await call('Mira','select marketer_reward_wheel()'),prize=(await call('Mira','select marketer_spin_reward_wheel($1,$2)',[wheel,next_request])).draw.id;
 const o=await c.place('Mira',next(),[{product_id:id(1),qty:1,profit:2},{reward_voucher:prize}]);
 const held=()=>raw('select order_id,reward_order_id,qty from stock_reservations where product_id=$1 order by order_id',[id(1)]),before=await held();
 assert.deepEqual(before,[{order_id:null,reward_order_id:o,qty:2}]);await raw('update stock set qty=2 where product_id=$1',[id(1)]); // the two pieces of the order, and nothing more
 for(const status of ['no_answer','in_delivery']){
  const step=await call('admin','select admin_orders_status($1,$2,$3)',[[o],status,randomUUID()]);
  assert.deepEqual(step.results.map(r=>[r.state,r.undo]),[['done',true]]);
  assert.deepEqual((await call('admin','select admin_orders_undo($1)',[step.request])).results.map(r=>[r.state,r.reason,r.status]),[['done',null,'assigned']],status);
  assert.deepEqual(await held(),before);
 }
});
