const test=require('node:test');
const assert=require('node:assert/strict');
const {PGlite}=require('@electric-sql/pglite');
const {bootstrap,id,seedAccount,userId,claims}=require('./database-fixture.cjs');
const {seedTelecom}=require('./telecom-ledger-fixture.cjs');
const {handler,catalog}=require('../supabase/functions/telecom-worker/handler.js');

test('both bill routes: proof, approval, reservation, identity, release and confirmed cost',async t=>{
 const db=new PGlite(); t.after(()=>db.close());
 await bootstrap(db);
 const {one,as,uid,reset}=await seedTelecom(db,{live:true});
 const email='billing@test.local';
 await seedAccount(db,email);
 await db.query('insert into subscription_owners(user_id) values($1)',[userId(email)]);
 const owner=async()=>{
   await db.exec('reset role; set role authenticated');
   await one("select set_config('request.jwt.claims',$1,false)",[claims(email)]);
 };
 const pid=await one("select provider_id from naturecare_private.telecom_connectors where alias='PRIMARY'");
 const products=['Syriatel','MTN'].map((carrier,i)=>({id:100000681+i,available:true,
   name:carrier+' لاحق الدفع · لاحق الدفع (فاتورة)',params:['رقم الخط'],product_type:'amount',
   price:'1.07',qty_values:{min:i?100:10,max:5000}}));
 await db.exec("update naturecare_private.telecom_providers set enabled=true");
 await one("select telecom_catalog('PRIMARY',$1)",[catalog(products)]);
 await owner();
 const panel=()=>one('select telecom_panel($1)',[pid]);
 const services=['syriatel_bill','mtn_bill'];
 const tiers=[[10,12],[100,113],[500,562],[1000,1124],[5000,5618]];
 const {autoPrice,previewPrice}=await import('../console-telecom-pricing.js');
 for(const [i,service] of services.entries()){
   const proof={service,currency:'SYP',face_per_unit:1,product_name:products[i].name,
     evidence:'isolated test',valid_until:new Date(Date.now()+86400000).toISOString(),enabled:true};
   await one('select telecom_save_units($1,$2)',[pid,proof]);
   const price=quantities=>one('select telecom_save_pricing($1,$2)',[pid,{service,currency:'SYP',fx:1,
     face_per_unit:1,step:1,bps:500,quantities,expected_price:'1.07',enabled:true}]);
   await assert.rejects(()=>price([i?10:9]),/TELECOM_QUANTITY/);
   await assert.rejects(()=>price([5001]),/TELECOM_QUANTITY/);
   const quantities=tiers.slice(i).map(([amount])=>amount);
   const {rows}=autoPrice({quantities:quantities.join('، '),rate:'5',step:'1'},
     {service,product:catalog(products)[service],currency:'SYP',face:1});
   assert.deepEqual(rows.map(({amount,price})=>[amount,price]),tiers.slice(i));
   await price(quantities);
 }
 await one('select telecom_set_live($1,$2)',[pid,{live:true}]);
 const key='c'.repeat(64), orders=new Map();
 let mismatch=true;
 const run=handler({env:k=>({TELECOM_WORKER_SECRET:key,MAHATAPLUS_API_TOKEN:'test'})[k],
   rpc:(name,args)=>one('select '+name+'('+Object.keys(args).map((k,i)=>k+'=> $'+(i+1)).join(',')+')',Object.values(args)),
   request:async url=>{
     const q=url.searchParams;
     if(url.pathname.endsWith('/products'))return Response.json(products);
     if(url.pathname.includes('/newOrder/')){
       const i=orders.size;
       assert.ok(url.pathname.endsWith('/newOrder/'+products[i].id+'/params'));
       assert.equal(q.get('qty'),'100');
       assert.equal(q.get('playerId'),'0999000111');
       orders.set(q.get('order_uuid'),i);
       return Response.json({status:'OK',data:{order_id:'EXT_'+i,data:{playerId:'0999000111'}}});
     }
     assert.equal(url.pathname,'/client/api/check');
     const i=orders.get(q.get('orders').slice(1,-1));
     return Response.json({status:'OK',data:[{status:i?'accept':'reject',order_id:'EXT_'+i,quantity:100,price:'107',
       product_name:i?'MTN لاحق الدفع':'Syriatel',data:{playerId:mismatch?'0999000999':'0999000111'},
       replay_api:i?'000001111':['الخط مسبق الدفع']}]});
   }});
 async function cycle(){
   await db.exec("reset role; update naturecare_private.telecom_dispatch set next_at=now() where next_at is not null; set role service_role");
   assert.equal((await run(new Request('https://local.invalid',{method:'POST',headers:{'x-telecom-key':key}}))).status,204);
   await reset();
 }
 for(const [i,role] of ['marketer','supervisor'].entries()){
   const service=services[i];
   await as(role);
   const home=await one('select telecom_home_v2()');
   assert.equal(home.tariffs.length,9);
   assert.deepEqual(home.tariffs.filter(t=>t.service===service).map(t=>[t.amount,t.price]),tiers.slice(i));
   assert.equal((await one('select telecom_home()')).tariffs.length,0);
   const offer=home.tariffs.find(t=>t.service===service&&t.amount===100);
   const reserve=()=>one("select telecom_reserve($1,$2,100,'0999000111',$3,$4)",[id(940+i),service,offer.version,uid(role)]);
   const receipt=await reserve();
   assert.equal(receipt.transfer_no,(await reserve()).transfer_no);
   assert.equal(receipt.price,113);
   assert.equal(offer.price,receipt.price);
   assert.equal(previewPrice(107,500,1,service).price,receipt.price);
   assert.equal(previewPrice(107,500,1,'mtn').price,112);
   await cycle();
   assert.equal(await one('select status from naturecare_private.telecom_transfers where service=$1',[service]),i?'accept':'wait');
   assert.equal(await one('select provider_order_id from naturecare_private.telecom_transfers where service=$1',[service]),'EXT_'+i);
   if(!i){
     await as(role);
     const pending=await one('select telecom_status($1)',[id(940)]);
     assert.equal(pending.issue,'verification');
     assert.equal(pending.status,'wait');
     await reset();
     assert.ok(await one("select next_at<=now()+interval '3 seconds' from naturecare_private.telecom_dispatch where last_event='mismatch'"));
     mismatch=false;
     await cycle();
   }
   await cycle();
   await as(role);
   const [r]=await one('select telecom_history_v2()');
   assert.equal(r.status,i?'accept':'reject');
   assert.equal(r.issue,i?null:'line');
   assert.deepEqual(await one('select telecom_history()'),[]);
   const after=await one('select telecom_home_v2()');
   assert.equal(after.held,0);
   assert.equal(after.available,home.available-(i?113:0));
   await reset();
   assert.match(await one("select naturecare_private.telecom_statement_detail(t,'telecom_hold')->>'title' from naturecare_private.telecom_transfers t where service=$1",[service]),/فاتورة/);
 }
 assert.equal(orders.size,2);
 assert.equal(Number(await one("select count(*) from naturecare_private.ledger_entries where kind='telecom_release'")),1);
 await owner();
 const report=await panel();
 assert.equal(report.orders.find(x=>x.service==='syriatel_bill').issue,'line');
 assert.equal(report.summary.charges,107);
});
