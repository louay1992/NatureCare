// Steps of the orders list at the same moment (20261231035000_order_batches.sql, 20261231035200_order_undo.sql), in real
// transactions. PGlite has one connection, so these cases live here:
// bash scripts/ci/postgres-17.sh order_batches node tests/order-batches-concurrency.cjs
// A step takes its orders, their follow-ups, their captains and the stock before it changes anything, and lets go of all of it
// when it waits long for one of them: two people who choose the same orders in another order, or orders that share a
// warehouse, a captain's own sale and the reminders' job wait for each other, and nobody is stopped (deadlock).
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {Client}=require('pg');
const {claims}=require('./database-fixture.cjs');
const {uid,email,id,at}=require('./support/console-people.cjs');
const {orderWorld,states}=require('./support/console-order-world.cjs');

(async()=>{
 const connectionString=process.env.PG_TEST_URL;
 if(!connectionString)throw Error('PG_TEST_URL must identify an empty disposable database');
 const [main,a,b]=Array.from({length:3},()=>new Client({connectionString,statement_timeout:20000}));
 try{
  await main.connect();
  assert.equal((await main.query("select count(*)::int n from pg_tables where schemaname='public'")).rows[0].n,0,'Refusing a nonempty database');
  const {raw,call,fresh,assign,row,history,reserved,postpone}=await orderWorld({db:{exec:q=>main.query(q),query:(q,args)=>main.query(q,args),close:async()=>{}}});
  await raw('update stock set qty=1000');await raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,1000)',[id(12),id(72)]);
  // The orders written here have their own numbers; a sale takes its number from the counter.
  await raw("select setval(pg_get_serial_sequence('orders','order_no'),100000)");
  await Promise.all([a.connect(),b.connect()]);
  const ask=async(client,who,fn,args)=>{
   await client.query('reset role');
   await client.query("select set_config('request.jwt.claims',$1,false),set_config('request.path',$2,false),set_config('request.method','POST',false)",[claims(email(who),uid(who)),'/rpc/'+fn]);
   await client.query('set role authenticated');
   const names=Object.keys(args).map((name,i)=>name+'=>$'+(i+1)).join(',');
   return client.query('select '+fn+'('+names+')',Object.values(args)).then(r=>({ok:Object.values(r.rows[0])[0]}),e=>({code:e.code,message:e.message}));
  };
  const give=(client,who,items,args={})=>ask(client,who,'admin_orders_assign',{p_items:JSON.stringify(items),p_request:randomUUID(),...args});
  const held=async client=>{
   for(let i=0;i<200;i++){
    if((await main.query("select from pg_stat_activity where pid=$1 and wait_event_type='Lock'",[client.processID])).rowCount)return;
    await new Promise(done=>setTimeout(done,25));
   }
   throw Error('the second did not wait for the first');
  };
  const check=async(name,fn)=>{try{await fn();console.log('ok   '+name);}finally{for(const client of [a,b])await client.query('rollback;reset role');}};
  const many=async n=>{const list=[];while(list.length<n)list.push(await fresh({},[[71,1],[72,1]]));return list;};

  await check('two people give the same orders, listed the other way round: one does it, the other reads that it is so',async()=>{
   const orders=await many(12),items=orders.map(order_id=>({order_id}));
   const [first,second]=await Promise.all([give(a,'ordersWrite',items),give(b,'full',[...items].reverse())]);
   assert.ok(first.ok&&second.ok,first.message||second.message);
   assert.equal(first.ok.done+second.ok.done,12);assert.equal(first.ok.already+second.ok.already,12);
   for(const o of orders)assert.equal((await history(o)).length,1);
  });

  await check('orders on their way move between two warehouses in both directions at once',async()=>{
   for(let round=0;round<4;round++){
    const [east,west]=[await many(8),await many(8)];
    await assign(east);await assign(west.map(order_id=>({order_id,captain_id:id(23)})),{p_reason:'تجربة'});
    for(const o of [...east,...west])await call('ordersWrite','set_order_status',{p_order:o,p_status:'in_delivery'});
    const [first,second]=await Promise.all([give(a,'ordersWrite',east.map(order_id=>({order_id,captain_id:id(23)})),{p_reason:'تبديل'}),
     give(b,'full',west.map(order_id=>({order_id,captain_id:id(22)})).reverse(),{p_reason:'تبديل'})]);
    assert.ok(first.ok&&second.ok,first.message||second.message);
    assert.deepEqual([first.ok.done,second.ok.done],[8,8]);
    for(const o of [...east,...west])assert.deepEqual(await reserved(o),[]);
   }
  });

  await check('one press sent twice: one step, the same answer',async()=>{
   const orders=await many(3),args={p_request:randomUUID()},items=orders.map(order_id=>({order_id}));
   await a.query('begin');
   const first=await give(a,'ordersWrite',items,args),second=give(b,'ordersWrite',items,args);
   await held(b);await a.query('commit');
   assert.deepEqual(await second,first);assert.deepEqual(states(first.ok),['done','done','done']);
   assert.equal((await history(orders[0])).length,1);
  });

  await check('the captain starts a delivery while the step waits for its order: his start is kept, the others are done',async()=>{
   const orders=await many(3);await assign(orders);
   await a.query('begin');
   const started=await ask(a,'captain','captain_record_attempt',{p_order:orders[1],p_status:'in_delivery'});
   assert.ok(!started.code,started.message);
   const step=give(b,'ordersWrite',orders.map(order_id=>({order_id,captain_id:id(23)})),{p_reason:'تبديل'});
   await held(b);await a.query('commit');
   const answer=await step;
   assert.deepEqual(states(answer.ok),['done','done','done'],answer.message);
   assert.equal((await row(orders[1])).captain_id,id(23));
  });

  await check('old replies survive removal of undo snapshots without reassigning the order',async()=>{
   const o=await fresh(),items=[{order_id:o}],args={p_request:randomUUID()};
   const assigned=await give(a,'ordersWrite',items,args);
   const back=await ask(b,'ordersWrite','admin_orders_undo',args);
   assert.equal(back.ok?.done,1,back.message);
   await raw("update naturecare_private.console_order_steps set created_at=now()-interval '3 days' where request_id=$1",[args.p_request]);
   assert.deepEqual(await give(b,'ordersWrite',items,args),assigned);
   assert.deepEqual(await ask(a,'ordersWrite','admin_orders_undo',args),back);
   assert.equal((await give(b,'ordersWrite',items,{...args,p_reason:'سبب آخر'})).code,'PT409');
   assert.equal((await row(o)).status,'new');
   assert.equal((await history(o)).length,2);
   assert.equal((await raw('select 1 from naturecare_private.console_order_photos p join naturecare_private.console_order_steps s on p.step_id=s.id where s.request_id=$1',[args.p_request])).length,0);
  });

  await check('«تراجع» meets the captain who started: his start stays, the rest goes back',async()=>{
   const orders=await many(3),given=await give(b,'ordersWrite',orders.map(order_id=>({order_id})));
   await a.query('begin');await ask(a,'captain','captain_record_attempt',{p_order:orders[1],p_status:'in_delivery'});
   const back=ask(b,'ordersWrite','admin_orders_undo',{p_request:given.ok.request});
   await held(b);await a.query('commit');
   assert.deepEqual(states((await back).ok),['done','refused','done']);
   assert.deepEqual(await Promise.all(orders.map(o=>main.query('select status from orders where id=$1',[o]).then(r=>r.rows[0].status))),['new','in_delivery','new']);
  });

  await check('«تراجع» pressed twice at once: once done',async()=>{
   const orders=await many(3),given=await give(a,'ordersWrite',orders.map(order_id=>({order_id})));
   const [first,second]=await Promise.all([a,b].map(client=>ask(client,'ordersWrite','admin_orders_undo',{p_request:given.ok.request})));
   assert.equal(first.ok?.done,3,first.message);assert.deepEqual(second,first);
   assert.equal((await history(orders[0])).length,2);
  });

  await check('«تراجع» meets the captain who agrees on the appointment: what he agreed stays',async()=>{
   const order=await fresh({status:'assigned',captain_id:id(21)}),appointment=await postpone(order,20);
   const step=await ask(b,'ordersWrite','admin_orders_postpone',{p_orders:[order],p_deliver_from:at(24),p_deliver_to:at(30),p_request:randomUUID()});
   await a.query('begin');
   const agreed=await ask(a,'captain','captain_followup_outcome',{p_id:appointment.id,p_outcome:'agreed',p_note:'اتفقنا'});assert.ok(agreed.ok,agreed.message);
   const back=ask(b,'ordersWrite','admin_orders_undo',{p_request:step.ok.request});
   await held(b);await a.query('commit');
   const answer=await back;
   assert.deepEqual(answer.ok&&answer.ok.results.map(r=>r.reason),['تغيّر الطلب بعد هذا الإجراء؛ لا يمكن التراجع عنه'],answer.message);
   assert.deepEqual((await raw('select confirmed,outcome from naturecare_private.order_followups where id=$1',[appointment.id]))[0],{confirmed:true,outcome:'agreed'});
  });

  await check('new prices meet an order of the office that is being edited: neither is stopped',async()=>{
   const office={order_source:'operations',membership_id:null,status:'assigned',captain_id:id(21)};
   const edit=(order,n)=>ask(a,'ordersWrite','edit_order',{p_order:order,p_info:null,p_items:JSON.stringify([{product_id:id(n),qty:1,unit_price:50}])});
   for(const args of [{p_preview:true},{p_request:randomUUID(),p_preview:false}]){
    const orders=[await fresh(office,[[71,1]]),await fresh(office,[[72,1]])];
    await a.query('begin');const first=await edit(orders[0],72);assert.ok(!first.code,first.message);
    const save=ask(b,'catalogue','admin_product_prices_save',{p_items:JSON.stringify([71,72].map(n=>({id:id(n),was:{cost:20,price:50},set:{cost:21}}))),...args});
    await held(b);const second=await edit(orders[1],71);await a.query(second.code?'rollback':'commit');
    const answer=await save;
    assert.ok(!second.code,'the edit: '+second.message);assert.deepEqual(answer.ok&&states(answer.ok),Array(2).fill(args.p_preview?'ready':'done'),'the prices: '+answer.message);
   }
  });

  await check('a captain’s own sale takes him, then the stock (with the availability gate the stock first): neither it nor the step is stopped',async()=>{
   const him="select from captains where id='"+id(21)+"' for update",stock="select lock_stock(array['"+id(11)+"']::uuid[],array['"+id(71)+"']::uuid[])";
   for(const [first,second] of [[him,stock],[stock,him]]){
    const orders=[];for(let i=0;i<3;i++)orders.push(await fresh({status:'assigned',captain_id:id(23)},[[71,1]]));
    await a.query('reset role;begin');await a.query(first);
    const step=give(b,'ordersWrite',orders.map(order_id=>({order_id,captain_id:id(21)})),{p_reason:'تبديل'});
    await held(b);
    const sale=await a.query(second).then(()=>ask(a,'captain','captain_sale_submit',{p_request:randomUUID(),p_items:JSON.stringify([{product_id:id(71),qty:1,profit:0}]),p_note:null}),e=>({code:e.code,message:e.message}));
    await a.query(sale.ok?'commit':'rollback');const answer=await step;
    assert.ok(sale.ok,'the sale: '+sale.message);assert.deepEqual(answer.ok&&states(answer.ok),['done','done','done'],'the step: '+answer.message);
   }
  });

  await check('the reminders’ job takes a follow-up, then its order: it reminds, and the step goes on',async()=>{
   for(const step of [p_orders=>ask(b,'ordersWrite','admin_orders_postpone',{p_orders,p_deliver_from:at(24),p_deliver_to:at(30),p_request:randomUUID()}),
     orders=>give(b,'ordersWrite',orders.map(order_id=>({order_id,captain_id:id(23)})),{p_reason:'تبديل'})]){
    const orders=[];for(let i=0;i<2;i++)orders.push(await fresh({status:'no_answer',captain_id:id(21),attempt_result:'no_answer'}));orders.sort();
    for(const o of orders)await raw(`insert into naturecare_private.order_followups(order_id,captain_id,kind,due_at,deliver_from,deliver_to,reason,first_due_at,postpone_count,created_by)
     values($1,$2,'postpone',now()-interval '1 minute',now()+interval '1 hour',now()+interval '3 hours','other',now(),1,$3)`,[o,id(21),uid('captain')]);
    await a.query('reset role;begin');await a.query('select from naturecare_private.order_followups where order_id=$1 for update',[orders[1]]);
    const moving=step(orders);await held(b);
    const job=await a.query('select naturecare_private.followups_tick()').then(()=>({ok:true}),e=>({message:e.message}));
    await a.query(job.ok?'commit':'rollback');const answer=await moving;
    assert.ok(job.ok,'the job: '+job.message);assert.deepEqual(answer.ok&&states(answer.ok),['done','done'],'the step: '+answer.message);
    assert.ok((await raw("select count(*)::int n from notifications where audience='captain' and kind like 'followup%' and order_id=any($1)",[orders]))[0].n>0,'he was reminded');
   }
  });

  await check('a handoff between captains, a supervisor’s reminder and the fast deliveries’ job take their own row, then the order: neither is stopped',async()=>{
   const assignIt=orders=>give(b,'ordersWrite',orders.map(order_id=>({order_id,captain_id:id(23)})),{p_reason:'تبديل'});
   const moveIt=p_orders=>ask(b,'ordersWrite','admin_orders_status',{p_orders,p_status:'in_delivery',p_request:randomUUID()});
   const job=sql=>()=>a.query('reset role').then(()=>a.query(sql)).then(()=>({ok:true}),e=>({code:e.code,message:e.message}));
   const handoff=(order,h)=>raw('insert into naturecare_private.order_handoffs(id,order_id,from_captain,to_captain) values($1,$2,$3,$4)',[h,order,id(21),id(22)]);
   const reminder=due=>(order,h)=>raw(`insert into naturecare_private.supervisor_follow_ups(id,supervisor_auth_id,team_id,kind,ref_id,order_id,due_at) values($1,$2,$3,'late_order',$4,$4,$5)`,[h,uid('supervisor'),id(31),order,due]);
   const express=async order=>{
    await main.query('set session_replication_role=replica');
    await raw(`insert into naturecare_private.express_contract(id,seller,policy,selection,payer,extra,original_total,base_fee,base_profit,phase,required,products,waiting_since)
     values($1,$2,'{"messages":true,"customer_wait":10,"reminder":5,"events":[],"cooldown":10}','{}','regular',0,105,5,10,'regular',false,'[]',now()-interval '1 hour')`,[order,id(41)]);
    await main.query('set session_replication_role=origin');
   };
   for(const [what,write,table,run,step] of [
    ['withdrawn handoff',handoff,'order_handoffs',(o,h)=>ask(a,'captain','captain_handoff_withdraw',{p_handoff:h}),assignIt],
    ['refused handoff',handoff,'order_handoffs',(o,h)=>ask(a,'captain2','captain_handoff_decide',{p_handoff:h,p_accept:false}),assignIt],
    ['supervisor’s reminders',reminder(at(-1)),'supervisor_follow_ups',job('select naturecare_private.supervisor_follow_up_tick()'),moveIt],
    ['reminder set again',reminder(at(3)),'supervisor_follow_ups',o=>ask(a,'supervisor','supervisor_follow_up',{p_request:randomUUID(),p_team:id(31),p_kind:'late_order',p_ref:o,p_at:at(5)}),moveIt],
    ['fast deliveries',express,'express_contract',job("select public.express_worker('tick')"),moveIt]]){
    const orders=[],h=randomUUID();for(let i=0;i<3;i++)orders.push(await fresh({status:'assigned',captain_id:id(21),created_at:at(-96),origin_team_id:id(31),seller_role:'marketer'}));
    orders.sort();await write(orders[1],h);
    await a.query('reset role;begin');await a.query('select from naturecare_private.'+table+' where id=$1 for update',[table==='express_contract'?orders[1]:h]);
    const moving=step(orders);await held(b);
    const other=await run(orders[1],h);await a.query(other.code?'rollback':'commit');const answer=await moving;
    assert.ok(!other.code,what+': '+other.message);assert.deepEqual(answer.ok&&states(answer.ok),['done','done','done'],what+', the step: '+answer.message);
   }
  });
 }finally{await Promise.allSettled([main,a,b].map(client=>client.end()));}
})().catch(e=>{console.error(e);process.exit(1);});
