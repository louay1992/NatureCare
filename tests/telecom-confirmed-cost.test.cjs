const test=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {bootstrap,id,seedAccount,userId,claims}=require('./database-fixture.cjs');
const {seedTelecom}=require('./telecom-ledger-fixture.cjs');
const {handler}=require('../supabase/functions/telecom-worker/handler.js');

test('existing holds reconcile exactly once using the original currency, without another order',async t=>{
 const db=new PGlite(); t.after(()=>db.close());
 await bootstrap(db);
 const {one,as,uid,reset}=await seedTelecom(db,{live:true});
 const owner='receipt@example.test';
 await seedAccount(db,owner);
 await db.query('insert into subscription_owners(user_id) values($1)',[userId(owner)]);
 const login=async()=>{
   await db.exec('reset role; set role authenticated');
   await one("select set_config('request.jwt.claims',$1,false)",[claims(owner)]);
 };
 const pid=await one("select provider_id from naturecare_private.telecom_connectors where alias='PRIMARY'");
 const panel=()=>one('select telecom_panel($1)',[pid]);
 const manage=(a,data)=>one('select telecom_manage($1,$2,$3)',[pid,a,data]);
 await db.exec("update naturecare_private.telecom_connectors set live=true;update naturecare_private.telecom_providers set enabled=true");
 const jobs=[];
 let version;
 for(const [currency,fx,unit] of [['USD',160,'0.006666666667'],['SYP',1,'1.07']]){
   await reset();
   await one("select telecom_catalog('PRIMARY',$1)",[{syriatel_cash:{name:'Syriatel Cash',min:10,max:5000,price:unit}}]);
   await login();
   await one("select telecom_save_units($1,$2)",[pid,{service:'syriatel_cash',currency,face_per_unit:1,product_name:'Syriatel Cash',
     evidence:'isolated test',valid_until:new Date(Date.now()+86400000).toISOString(),enabled:true}]);
   version=(await panel()).pricing.rules[0]?.version;
   await one("select telecom_save_pricing($1,$2)",[pid,{service:'syriatel_cash',currency,fx,face_per_unit:1,step:1,bps:500,
     quantities:[100],expected_price:unit,enabled:true,version}]);
   await as('supervisor');
   const offer=(await one('select telecom_home()')).tariffs.find(x=>x.service==='syriatel_cash');
   assert.equal(offer.price,112);
   const send=(n,phone)=>one("select telecom_reserve($1,'syriatel_cash',100,$4,$2,$3)",[id(n),offer.version,uid('supervisor'),phone]);
   if(jobs.length) await assert.rejects(()=>send(799,'0999000111'),/مطابق/);
   await send(710+jobs.length,jobs.length?'0999000333':'0999000111');
   await reset();
   const [job]=await one('select telecom_claim()');
   assert.equal(await one('select telecom_begin_send($1,$2)',[job.id,job.lease]),true);
   await one("select telecom_complete($1,$2,'wait',$3)",[job.id,job.lease,'REF_'+currency]);
   await db.query("update naturecare_private.telecom_dispatch set next_at=now()+interval '1 hour' where id=$1",[job.id]);
   jobs.push(job);
 }
 const key='c'.repeat(64), calls=[];
 let patch={};
 const rpc=async(name,args)=>{
   assert.ok(!['telecom_begin_send','telecom_catalog'].includes(name));
   if(name==='telecom_confirm_cost')calls.push(args);
   return one('select '+name+'('+Object.keys(args).map((k,i)=>k+'=> $'+(i+1)).join(',')+')',Object.values(args));
 };
 const run=handler({env:k=>({TELECOM_WORKER_SECRET:key,TELECOM_SEND_ENABLED:'0',MAHATAPLUS_API_TOKEN:'test'})[k],rpc,
   request:async url=>{
    assert.equal(url.pathname,'/client/api/check');
    const order=url.searchParams.get('orders').slice(1,-1);
    const usd=jobs[0].id===order;
    return Response.json({status:'OK',data:[{status:'accept',order_id:usd?'REF_USD':'REF_SYP',quantity:100,price:usd?'0.69':'109.14',
      product_name:'Syriatel Cash',data:{playerId:usd?'0999000111':'0999000333'},replay_api:usd?'00001234':'00005678',...patch}]});
   }});
 const poll=async()=>{
   await reset();
   await db.exec("update naturecare_private.telecom_dispatch set next_at=now() where next_at is not null; set role service_role");
   assert.equal((await run(new Request('https://local.invalid',{method:'POST',headers:{'x-telecom-key':key}}))).status,204);
   await reset();
 };
 await as('supervisor');
 await assert.rejects(one("select telecom_confirm_cost($1,$2,'X',null,'1',null)",[jobs[0].id,jobs[0].lease]),/permission denied/);
 await assert.rejects(one('select * from naturecare_private.telecom_receipts'),/permission denied/);
 for(patch of [{quantity:101},{product_name:'MTN'},{data:{playerId:'0999000222'}},{order_id:'BAD'},{price:null},{price:'-1'},{currency:'EUR'}]){
   await poll();
   assert.equal(Number(await one('select count(*) from naturecare_private.telecom_receipts')),0);
 }
 patch={currency:'SYP'};
 await poll();
 assert.equal(Number(await one('select count(*) from naturecare_private.telecom_receipts')),1);
 patch={};
 await poll();
 await poll();
 for(const args of [...calls])await rpc('telecom_confirm_cost',args);
 assert.equal(Number(await one('select count(*) from naturecare_private.telecom_receipts')),2);
 assert.equal(Number(await one('select count(*) from naturecare_private.telecom_dispatch where next_at is not null')),0);
 assert.equal(Number(await one("select count(*) from naturecare_private.ledger_entries where kind like 'telecom_%'")),2);
 await assert.rejects(db.exec("update naturecare_private.telecom_receipts set cost=1"),/تُعدَّل/);
 await as('supervisor');
 const wallet=await one('select telecom_home()');
 assert.equal(wallet.available,200000-224);assert.equal(wallet.held,0);
 const history=await one('select telecom_history(null,10)');
 assert.deepEqual(history.map(x=>x.status),['accept','accept']);
 assert.ok(!JSON.stringify(history).includes('vendor_total'));
 await login();
 const data=await panel();
 assert.deepEqual(data.orders.map(o=>[o.quoted_cost,o.cost,o.profit,o.cost_changed,o.vendor_currency,o.currency_from_reply]),
   [[107,109.14,2.86,true,'SYP',true],[107,110.4,1.6,true,'USD',false]]);
 assert.equal(data.summary.due,219.54);assert.equal(data.entries.length,2);
 const paid=await manage('payment',{amount:219.54,request_id:id(777)});
 assert.equal((await panel()).summary.due,0);
 await manage('reverse_payment',{id:paid.id,note:'تصحيح تجريبي'});
 const reversal={key:data.orders[0].key,note:'استرداد تجريبي'};
 await manage('refund',reversal);
 assert.equal((await panel()).summary.pending_credit,109.14);
 await manage('match_credit',reversal);
 await manage('match_credit',reversal);
 assert.equal((await panel()).summary.due,110.4);
});

test('prepaid recovery checks four existing orders only, even after the owner removes a tier',async t=>{
 const db=new PGlite(); t.after(()=>db.close());
 await bootstrap(db);
 const {one,as,uid,reset,provider}=await seedTelecom(db,{live:true});
 // Drop the fixture's manual MTN tariff before setting up the automatic rules.
 await db.query("delete from naturecare_private.telecom_tariffs where provider_id=$1",[provider]);
 const email='prepaid@example.test';
 await seedAccount(db,email);
 await db.query('insert into subscription_owners(user_id) values($1)',[userId(email)]);
 const pid=await one("select provider_id from naturecare_private.telecom_connectors where alias='PRIMARY'");
 const carriers={syriatel:'Syriatel',mtn:'MTN'};
 const catalog=Object.fromEntries(Object.entries(carriers).map(([service,carrier])=>
   [service,{name:carrier+' · مسبق الدفع (وحدات)',min:10,max:5000,price:'1.07'}]));
 await db.exec("update naturecare_private.telecom_providers set enabled=true");
 await one("select telecom_catalog('PRIMARY',$1)",[catalog]);
 const owner=async()=>{
   await db.exec('reset role; set role authenticated');
   await one("select set_config('request.jwt.claims',$1,false)",[claims(email)]);
 };
 const pricing=(service,quantities,version)=>one('select telecom_save_pricing($1,$2)',[pid,
   {service,quantities,version,enabled:true,currency:'SYP',face_per_unit:1,fx:1,step:1,bps:500,expected_price:'1.07'}]);
 await owner();
 const versions={};
 for(const service of Object.keys(carriers)){
   await one('select telecom_save_units($1,$2)',[pid,{service,currency:'SYP',face_per_unit:1,
     product_name:catalog[service].name,evidence:'isolated test',valid_until:new Date(Date.now()+86400000).toISOString(),enabled:true}]);
   versions[service]=(await pricing(service,[10,50])).version;
 }
 await one('select telecom_set_live($1,$2)',[pid,{live:true}]);
 await as('marketer');
 const home=()=>one('select telecom_home_v2()');
 const before=await home();
 assert.equal(before.tariffs.length,4);
 for(const [i,tier] of before.tariffs.entries()){
   await one("select telecom_reserve($1,$2,$3,'0999000111',$4,$5)",[id(970+i),tier.service,tier.amount,tier.version,uid('marketer')]);
 }
 const held=await home();
 assert.equal(held.held,138);
 await reset();
 const orders=new Map();
 for(const [i,job] of (await one('select telecom_claim()')).entries()){
   const order='EXT_'+i;
   assert.equal(await one('select telecom_begin_send($1,$2)',[job.id,job.lease]),true);
   assert.equal(await one('select telecom_record_order($1,$2,$3)',[job.id,job.lease,order]),true);
   await one("select telecom_complete($1,$2,'mismatch')",[job.id,job.lease]);
   orders.set(job.id,{...job,order,ref:'0002000'+i});
 }
 assert.equal(orders.size,4);
 await owner();
 for(const service of Object.keys(carriers)) await pricing(service,[50],versions[service]);
 const key='b'.repeat(64),lookups=[],confirmations=[];
 const rpc=(name,args)=>one('select '+name+'('+Object.keys(args).map((k,i)=>k+'=> $'+(i+1)).join(',')+')',Object.values(args));
 const run=handler({env:k=>({TELECOM_WORKER_SECRET:key,MAHATAPLUS_API_TOKEN:'fixture'})[k],
   rpc:(name,args)=>{
     assert.ok(['telecom_claim','telecom_channels','telecom_confirm_cost','telecom_complete','telecom_recheck_funds'].includes(name));
     if(name==='telecom_confirm_cost')confirmations.push(args);
     return rpc(name,args);
   },
   request:async url=>{
     lookups.push(url.pathname);
     assert.equal(url.pathname,'/client/api/check');
     assert.equal(url.searchParams.get('uuid'),'1');
     const job=orders.get(url.searchParams.get('orders').slice(1,-1));
     return Response.json({status:'OK',data:[{status:'accept',order_id:job.order,quantity:job.quantity,
       product_name:carriers[job.service],data:{playerId:job.phone},price:job.quantity===10?'10.70':'53.50',replay_api:[job.ref]}]});
   }});
 await db.exec("reset role; update naturecare_private.telecom_dispatch set next_at=now(); set role service_role");
 const poll=()=>run(new Request('https://local.invalid',{method:'POST',headers:{'x-telecom-key':key}}));
 assert.equal((await poll()).status,204);
 assert.equal(confirmations.length,4);
 for(const args of confirmations)await rpc('telecom_confirm_cost',args);
 assert.equal((await poll()).status,204);
 assert.deepEqual(lookups,Array(4).fill('/client/api/check'));
 await reset();
 const rows=await db.query(`select t.id,t.status,t.provider_order_id,t.transfer_ref,d.next_at,r.cost,e.amount,l.kind
   from naturecare_private.telecom_transfers t join naturecare_private.telecom_dispatch d using(id)
   join naturecare_private.telecom_receipts r on r.transfer_id=t.id
   join naturecare_private.telecom_provider_entries e on e.transfer_id=t.id
   join naturecare_private.ledger_entries l on l.ref_id=t.id`);
 assert.equal(rows.rows.length,4);
 assert.equal(new Set(rows.rows.map(r=>r.id)).size,4);
 for(const r of rows.rows){
   const job=orders.get(r.id);
   assert.deepEqual([r.status,r.provider_order_id,r.transfer_ref,r.next_at,r.kind],['accept',job.order,job.ref,null,'telecom_hold']);
   assert.equal(Number(r.cost),job.quantity===10?10.7:53.5);
   assert.equal(Number(r.amount),Number(r.cost));
 }
 await as('marketer');
 const after=await home();
 assert.equal(after.held,0);
 assert.equal(after.available,held.available);
 assert.deepEqual(after.tariffs.map(t=>t.amount),[50,50]);
});
