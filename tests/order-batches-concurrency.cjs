// Steps of the orders list at the same moment (20261230035000_order_batches.sql, 20261230035200_order_undo.sql), in real
// transactions. PGlite has one connection, so these cases live here:
// bash scripts/ci/postgres-17.sh order_batches node tests/order-batches-concurrency.cjs
// A step takes its orders by id, then the stock they touch, before it changes anything: two people who choose the same
// orders in another order, or orders that share a warehouse, wait for each other and neither is stopped (deadlock).
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {Client}=require('pg');
const {claims}=require('./database-fixture.cjs');
const {uid,email,id}=require('./support/console-people.cjs');
const {orderWorld,states}=require('./support/console-order-world.cjs');

(async()=>{
 const connectionString=process.env.PG_TEST_URL;
 if(!connectionString)throw Error('PG_TEST_URL must identify an empty disposable database');
 const [main,a,b]=Array.from({length:3},()=>new Client({connectionString,statement_timeout:20000}));
 try{
  await main.connect();
  assert.equal((await main.query("select count(*)::int n from pg_tables where schemaname='public'")).rows[0].n,0,'Refusing a nonempty database');
  const {raw,call,fresh,assign,row,history,reserved}=await orderWorld({db:{exec:q=>main.query(q),query:(q,args)=>main.query(q,args),close:async()=>{}}});
  await raw('update stock set qty=1000');await raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,1000)',[id(12),id(72)]);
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
 }finally{await Promise.allSettled([main,a,b].map(client=>client.end()));}
})().catch(e=>{console.error(e);process.exit(1);});
