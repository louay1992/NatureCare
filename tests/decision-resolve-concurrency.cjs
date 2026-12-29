// A captain's question answered with its action by two people at the same moment, or while he works on the order himself
// (20261231090000_decision_resolve.sql), in real transactions. PGlite has one connection, so these cases live here:
// bash scripts/ci/postgres-17.sh decision_resolve node tests/decision-resolve-concurrency.cjs
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {Client}=require('pg');
const {claims}=require('./database-fixture.cjs');
const {uid,email,id}=require('./support/console-people.cjs');
const {orderWorld}=require('./support/console-order-world.cjs');

(async()=>{
 const connectionString=process.env.PG_TEST_URL;
 if(!connectionString)throw Error('PG_TEST_URL must identify an empty disposable database');
 const [main,a,b]=Array.from({length:3},()=>new Client({connectionString,statement_timeout:20000}));
 try{
  await main.connect();
  assert.equal((await main.query("select count(*)::int n from pg_tables where schemaname='public'")).rows[0].n,0,'Refusing a nonempty database');
  const {raw,call,fresh,row,history}=await orderWorld({db:{exec:q=>main.query(q),query:(q,args)=>main.query(q,args),close:async()=>{}}});
  await raw("update admins set perms=array['console:decisions:write','console:orders:write'] where name='ordersWrite'");
  await Promise.all([a.connect(),b.connect()]);
  const ask=async(client,who,fn,args)=>{
   await client.query('reset role');
   await client.query("select set_config('request.jwt.claims',$1,false),set_config('request.path',$2,false),set_config('request.method','POST',false)",[claims(email(who),uid(who)),'/rpc/'+fn]);
   await client.query('set role authenticated');
   const names=Object.keys(args).map((name,i)=>name+'=>$'+(i+1)).join(',');
   return client.query('select '+fn+'('+names+')',Object.values(args)).then(r=>({ok:Object.values(r.rows[0])[0]}),e=>({code:e.code,message:e.message}));
  };
  const resolve=(client,who,d,action,data={},{note='نعم',request=randomUUID()}={})=>ask(client,who,'admin_decision_resolve',{p_id:d,p_action:action,p_data:JSON.stringify(data),p_note:note,p_request:request});
  const question=async()=>{
   const o=await fresh({status:'in_delivery',captain_id:id(21),map_url:null});
   return [o,(await call('captain','captain_request_decision',{p_order:o,p_reason:'refused',p_note:'غيّرت رأيها',p_request:randomUUID()})).id];
  };
  const told=async o=>(await raw("select kind from notifications where audience='captain' and order_id=$1 order by created_at",[o])).map(n=>n.kind);
  const state=async d=>(await raw('select status,answer,answered_by_name who from naturecare_private.order_decisions where id=$1',[d]))[0];
  const held=async client=>{
   for(let i=0;i<200;i++){
    if((await main.query("select from pg_stat_activity where pid=$1 and wait_event_type='Lock'",[client.processID])).rowCount)return;
    await new Promise(done=>setTimeout(done,25));
   }
   throw Error('the second did not wait for the first');
  };
  const check=async(name,fn)=>{try{await fn();console.log('ok   '+name);}finally{for(const client of [a,b])await client.query('rollback;reset role');}};

  await check('two managers press at once: one is done, the other reads who answered and what',async()=>{
   const [o,d]=await question();
   await a.query('begin');
   const first=await resolve(a,'full',d,'address',{address:'برزة'},{note:'المدخل الخلفي'}),second=resolve(b,'ordersWrite',d,'cancel',{reason:'لا تريد'});
   assert.ok(first.ok,first.message);await held(b);await a.query('commit');
   assert.deepEqual(await second,{code:'PT409',message:'سبق الرد من full: العنوان الجديد: برزة · المدخل الخلفي'});
   assert.deepEqual([(await row(o)).status,(await row(o)).customer_address,(await history(o)).length,await told(o)],['in_delivery','برزة',1,['decision_answer']]);
  });

  await check('the first did not end well: the second is the answer',async()=>{
   const [o,d]=await question();
   await a.query('begin');await resolve(a,'full',d,'address',{address:'برزة'});
   const second=resolve(b,'ordersWrite',d,'cancel',{reason:'لا تريد'});
   await held(b);await a.query('rollback');
   assert.equal((await second).ok?.action,'cancel');assert.equal((await state(d)).who,'ordersWrite');
   assert.deepEqual([(await row(o)).status,await told(o)],['cancelled',['decision_answer']]);
  });

  await check('one press sent twice: one change, one notice, the same answer',async()=>{
   const [o,d]=await question(),options={request:randomUUID()};
   await a.query('begin');
   const first=await resolve(a,'full',d,'cancel',{reason:'لا تريد'},options),second=resolve(b,'full',d,'cancel',{reason:'لا تريد'},options);
   assert.ok(first.ok,first.message);await held(b);await a.query('commit');
   assert.deepEqual(await second,first);assert.deepEqual([(await history(o)).length,await told(o)],[1,['decision_answer']]);
  });

  await check('the captain ends the order while the answer waits for it: his step stays, and nothing is answered',async()=>{
   const [o,d]=await question();
   await a.query('begin');assert.ok(!(await ask(a,'captain','cancel_order',{p_order:o,p_note:'رفضت الاستلام'})).code);
   const answer=resolve(b,'full',d,'address',{address:'برزة'});
   await held(b);await a.query('commit');
   assert.deepEqual(await answer,{code:'PT409',message:'أُلغي الطلب، فلا يتغيّر. يمكن الرد فقط'});
   assert.deepEqual(await state(d),{status:'open',answer:null,who:null});assert.deepEqual(await told(o),[]);
   assert.equal((await resolve(b,'full',d,'reply')).ok?.status,'closed');
  });

  await check('the captain asks something else about the same order at that moment: neither is stopped',async()=>{
   const [,d]=await question(),order=(await raw('select order_id from naturecare_private.order_decisions where id=$1',[d]))[0].order_id;
   await a.query('begin');const asked=await ask(a,'captain','captain_request_decision',{p_order:order,p_reason:'price',p_note:'يطلب خصماً',p_request:randomUUID()});
   assert.ok(asked.ok,asked.message);const answer=resolve(b,'full',d,'address',{address:'برزة'});
   await held(b);
   // The same reason again: his question is still open for him.
   assert.match((await ask(a,'captain','captain_request_decision',{p_order:order,p_reason:'refused',p_note:'مرة ثانية',p_request:randomUUID()})).message,/مفتوح/);
   await a.query('rollback');assert.equal((await answer).ok?.status,'closed');
  });

  await check('the console of before answers at the same moment: whoever comes first is not stopped by the other',async()=>{
   const [o,d]=await question(),old=client=>ask(client,'full','admin_answer_decision',{p_id:d,p_answer:'نتصل بها',p_close:true});
   await a.query('begin');assert.ok((await old(a)).ok);
   const answer=resolve(b,'ordersWrite',d,'cancel',{reason:'لا تريد'});await held(b);await a.query('commit');
   assert.deepEqual(await answer,{code:'PT409',message:'سبق الرد من full: نتصل بها'});assert.equal((await row(o)).status,'in_delivery');
   const [,next]=await question();await a.query('begin');assert.ok((await resolve(a,'ordersWrite',next,'cancel',{reason:'لا تريد'})).ok);
   const later=ask(b,'full','admin_answer_decision',{p_id:next,p_answer:'نتصل بها',p_close:true});await held(b);await a.query('commit');
   // It names no reply that it has seen, so the one that came first stays (20261231101000).
   assert.deepEqual(await later,{code:'PT409',message:'سبق الرد على هذا الطلب من ordersWrite'});
  });

  await check('an order that is held for long: the answer gives up, says so, and holds nothing meanwhile',async()=>{
   const [o,d]=await question();
   await a.query('reset role;begin');await a.query('select from orders where id=$1 for update',[o]);
   const answer=resolve(b,'full',d,'address',{address:'برزة'});await held(b);
   assert.deepEqual(await answer,{code:'PT409',message:'الطلب قيد التعديل الآن؛ إعادة المحاولة بعد لحظات'});
   await a.query('rollback');assert.equal((await state(d)).status,'open');
  });
  console.log('decision resolve concurrency: ok');
 }finally{await Promise.all([main,a,b].map(client=>client.end().catch(()=>{})));}
})().catch(error=>{console.error(error);process.exit(1);});
