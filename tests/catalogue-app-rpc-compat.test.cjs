/* The installed apps against the catalogue eight (acceptance, 21 December 2026). The marketer app 1.9.3 and the
   supervisor app 1.1.2 (both built from 76499b2b, tags marketer-v1.9.3 and supervisor-v1.1.2) and the apps on main
   call their RPCs by name and named arguments. Every public RPC they call whose path reaches a function that the eight
   create or replace (by name, through any chain of calls; found on the chain itself) and that catalogue-sync-compat does
   not already call is called here, for the roles that use it, on the chain as it stood before
   20261221160000_catalogue_rank_snapshot.sql and again after the eight, in one transaction (one now()):
   - every public function keeps its name, its arguments with their defaults, its result type and its grants, so an
     installed app reaches the same function and PostgREST never answers PGRST202 or PGRST203;
   - every answer is the same JSON, errors included; an RPC that places an order or saves a price is compared through
     the rows it writes (the order and its lines without their random key and sequence number), and each call is rolled
     back, so no call changes what the next sees. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {chainAround,P,id}=require('./support/catalogue-delta-fixture.cjs');
const {productionOrder,SUPABASE_DEFAULTS}=require('./support/production-order.cjs');
const {REALTIME_STUB}=require('./realtime-stub.cjs');
const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');

const FIRST='20261221160000_catalogue_rank_snapshot.sql';
const LAST='20261221164500_catalogue_cron.sql';   // the chain stops after the eight: only they lie between the two reads
// The RPCs of the installed apps (1.9.3/1.1.2 and main) that reach a function the eight create or replace and that
// catalogue-sync-compat leaves out. (main's apps add express_submit, marketer_design_quote, seller_commit_pricing,
// showcase_publish, showcase_set_status and supervisor_design_quote.)
const RELEASED=['commerce_quote_order','commerce_quote_order_v2','commerce_submit_order','commerce_submit_order_v2','exchange_api',
 'marketer_decide_order_edit','marketer_monthly_activity','marketer_monthly_activity_prizes','marketer_product_alternatives',
 'marketer_reward_advice','personal_order_quote','personal_order_submit','supervisor_apply_pricing','supervisor_price_apply',
 'supervisor_price_plan','supervisor_pricing_preference','supervisor_quote_sale','supervisor_submit_sale','supervisor_team_pricing'];
const MAIN=['express_submit','marketer_design_quote','seller_commit_pricing','showcase_publish','showcase_set_status','supervisor_design_quote'];

const customer=JSON.stringify({name:'Adel',phone:'0933111222',address:'Mazza street 2',note:''});
const basket=c=>[{product_id:P(1),qty:2,profit:3},{product_id:P(7),qty:3,profit:1},{product_id:c.options[1],qty:1,profit:0},
 {product_id:P(11),qty:2,profit:2},{product_id:c.drop,qty:1,profit:0}];
const plain=c=>basket(c).map(({product_id,qty})=>({product_id,qty}));

// One answer as text, or the error's code and message, in a savepoint that is rolled back.
async function ask(c,role,rpc,expression,params=[]){
 await c.db.exec('savepoint ask');
 try{
  await c.as(role,rpc);
  return (await c.db.query(`select (${expression})::text r`,params)).rows[0].r;
 }catch(e){return `error ${e.code}: ${e.message}`;}
 finally{await c.db.exec('rollback to savepoint ask;release savepoint ask;reset role');}
}
// An order placed after its quote: the order and its lines as written (without the random key, the order number and the
// tracking clock, which is clock_timestamp()).
async function place(c,role,quote,submit){
 await c.db.exec('savepoint ask');
 try{
  await c.as(role,quote.rpc);
  const q=(await c.db.query(`select (${quote.expression}) r`,quote.params)).rows[0].r;
  await c.as(role,submit.rpc);
  const order=(await c.db.query(`select (${submit.expression}) r`,submit.params(q.revision,q))).rows[0].r;
  await c.db.exec('reset role');
  const rows=(await c.db.query(`select to_jsonb(o)-array['id','order_no','tracking_updated_at'] o,(select jsonb_agg(to_jsonb(i)-array['id','order_id']
   order by i.product_id,i.qty,i.unit_price) from public.order_items i where i.order_id=o.id) items from public.orders o where o.id=$1`,[order])).rows[0];
  return JSON.stringify({quote:{...q,revision:undefined},...rows});
 }catch(e){return `error ${e.code}: ${e.message}`;}
 finally{await c.db.exec('rollback to savepoint ask;release savepoint ask;reset role');}
}

const SELLERS=['A1','B1','pending','anon'];
const LEADERS=['sup','supB','deputy','manager','A1'];
async function answers(c){
 const out={};
 const each=async(roles,label,rpc,expression,params)=>{for(const role of roles)out[`${role} · ${label}`]=await ask(c,role,rpc,expression,params);};
 const items=JSON.stringify(basket(c)),list=JSON.stringify(plain(c));
 await each(SELLERS,'commerce_quote_order','commerce_quote_order','commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,items]);
 await each(SELLERS,'commerce_quote_order_v2','commerce_quote_order_v2','commerce_quote_order_v2($1,$2,$3::jsonb,$4::jsonb)',[c.province,c.area,items,'{}']);
 for(const role of ['A1','B1']){
  for(const v of ['','_v2'])out[`${role} · commerce_submit_order${v}`]=await place(c,role,
   {rpc:'commerce_quote_order'+v,expression:`commerce_quote_order${v}($1,$2,$3::jsonb${v?",'{}'::jsonb":''})`,params:[c.province,c.area,items]},
   {rpc:'commerce_submit_order'+v,expression:`commerce_submit_order${v}($1,$2,$3,$4,$5::jsonb,$6::jsonb${v?",'{}'::jsonb":''})`,
    params:r=>[id(3901),r,c.province,c.area,customer,items]});
 }
 await each(['A1','B1','sup'],'personal_order_quote','personal_order_quote','personal_order_quote($1,$2,$3::jsonb)',[c.teams.A,c.area,list]);
 out['A1 · personal_order_submit']=await place(c,'A1',
  {rpc:'personal_order_quote',expression:'personal_order_quote($1,$2,$3::jsonb)',params:[c.teams.A,c.area,list]},
  {rpc:'personal_order_submit',expression:'personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',params:r=>[id(3902),r,c.teams.A,c.area,customer,list]});
 await each(['sup','supB','A1'],'supervisor_quote_sale','supervisor_quote_sale','supervisor_quote_sale($1,$2,$3::jsonb,$4::jsonb)',[c.province,c.area,items,'{}']);
 for(const role of ['sup','supB'])out[`${role} · supervisor_submit_sale`]=await place(c,role,
  {rpc:'supervisor_quote_sale',expression:"supervisor_quote_sale($1,$2,$3::jsonb,'{}'::jsonb)",params:[c.province,c.area,items]},
  {rpc:'supervisor_submit_sale',expression:"supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb,'{}'::jsonb)",params:r=>[id(3903),r,c.province,c.area,customer,items]});
 // Express takes a cash order with a delivery fee and no delivery discount: Balm and Oil, which no free delivery covers.
 const express=JSON.stringify([{product_id:P(7),qty:1,profit:5},{product_id:P(2),qty:1,profit:5}]);
 out['A1 · express_submit']=await place(c,'A1',
  {rpc:'commerce_quote_order_v2',expression:"commerce_quote_order_v2($1,$2,$3::jsonb,'{}'::jsonb)",params:[c.province,c.area,express]},
  {rpc:'express_submit',expression:'express_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb,$7::jsonb,false,$8::jsonb)',
   params:(r,q)=>[id(3904),r,c.province,c.area,customer,express,JSON.stringify({payer:'profit',extra:7,method:'seller',updated:c.expressUpdated,total:q.total}),'{}']});
 await each(SELLERS,'marketer_product_alternatives','marketer_product_alternatives','marketer_product_alternatives($1,$2,$3)',[c.area,P(7),2]);
 for(const channel of ['customer','personal'])
  await each(['A1','B1','sup'],`marketer_reward_advice(${channel})`,'marketer_reward_advice','marketer_reward_advice($1,$2::jsonb,$3,$4,$5,$6)',
   [channel,list,c.area,c.province,channel==='personal'?c.teams.A:null,null]);
 await each(['A1','B1'],'marketer_monthly_activity','marketer_monthly_activity',"marketer_monthly_activity('view')");
 await each(['A1','B1'],'marketer_monthly_activity_prizes','marketer_monthly_activity_prizes',"marketer_monthly_activity_prizes('view')");
 // Exchanges: the context and the replacement products of A1's delivered order.
 for(const action of ['context','products'])
  await each(['A1'],`exchange_api(${action})`,'exchange_api','exchange_api($1,$2::jsonb)',[action,JSON.stringify({role:'marketer',order_id:c.delivered})]);
 // The captain's edit of A1's open order, which she accepts with her profit on the added Toner.
 await each(['A1'],'marketer_decide_order_edit','marketer_decide_order_edit','marketer_decide_order_edit($1,true,$2::jsonb,null,false)',
  [c.editRequest,JSON.stringify({[P(8)]:3})]);
 // The pricing book's writers and previews, with the book's revision of the same instant.
 const revision=JSON.parse(await ask(c,'sup','supervisor_pricing_book','supervisor_pricing_book($1)',[c.teams.A])).revision;
 const plan=JSON.stringify({kind:'percent',rate:13,category:null});
 await each(LEADERS,'supervisor_team_pricing','supervisor_team_pricing',"supervisor_team_pricing($1,'catalog',null,null)",[c.teams.A]);
 const selected=[P(1),P(6),c.drop];
 await each(LEADERS,'supervisor_team_pricing(selected)','supervisor_team_pricing',"supervisor_team_pricing($1,'selected',$2,12)",[c.teams.A,selected]);
 const review=await ask(c,'sup','supervisor_team_pricing',"supervisor_team_pricing($1,'selected',$2,12)",[c.teams.A,selected]);
 await each(LEADERS,'supervisor_apply_pricing','supervisor_apply_pricing',"supervisor_apply_pricing($1,'selected',$2,12,$3)",
  [c.teams.A,selected,review.startsWith('error ')?null:JSON.parse(review).revision]);
 await each(LEADERS,'supervisor_price_plan','supervisor_price_plan','supervisor_price_plan($1,$2::jsonb,$3)',[c.teams.A,plan,revision]);
 const preview=await ask(c,'sup','supervisor_price_plan','supervisor_price_plan($1,$2::jsonb,$3)',[c.teams.A,plan,revision]);
 await each(LEADERS,'supervisor_price_apply','supervisor_price_apply','supervisor_price_apply($1,$2::jsonb,$3)',[c.teams.A,plan,
  preview.startsWith('error ')?revision:JSON.parse(preview).revision]);
 await each(LEADERS,'supervisor_pricing_preference','supervisor_pricing_preference','supervisor_pricing_preference($1,$2::jsonb,$3)',
  [c.teams.A,JSON.stringify({kind:'product',id:P(1),locked:true,mode:'amount'}),revision]);
 // The seller's pricing commit and the showcase's publication and status, from main's apps.
 for(const role of ['A1','B1','sup']){
  // A percent plan on two products without an offer, built from the seller's own workspace and catalogue.
  const space=await ask(c,role,'seller_pricing_workspace','seller_pricing_workspace()');
  const shop=await ask(c,role,role==='sup'?'supervisor_storefront_catalog':'commerce_catalog',role==='sup'?'supervisor_storefront_catalog()':'commerce_catalog()');
  let body={op:'plan',rows:[]};
  if(!space.startsWith('error ')&&!shop.startsWith('error ')){
   const d=JSON.parse(space);
   body={guidance:d.guidance.revision,revision:d.book.revision,op:'plan',choice:{plan:d.book.percent[1],method:'percent',slot:1},rounding:0,
    rows:JSON.parse(shop).products.filter(p=>[P(20),P(21)].includes(p.id)).map(p=>({id:p.id,price:p.price,cap:p.max_profit,previous:null,
     version:null,pinned:false,amount:Math.min(Math.round(p.price*0.12),Math.floor(p.max_profit))}))};
  }
  // The undo ticket is random and each saved row's version is its xmin.
  const saved=await ask(c,role,'seller_commit_pricing','seller_commit_pricing($1::jsonb)',[JSON.stringify(body)]);
  out[`${role} · seller_commit_pricing`]=saved.startsWith('error ')?saved:JSON.stringify(JSON.parse(saved),(k,v)=>
   k==='ticket'?'random':Array.isArray(v)&&v.length===3&&/^\d+$/.test(v[2])?[v[0],v[1],'xmin']:v);
 }
 for(const role of ['A1','B1','sup']){
  const opened=await ask(c,role,'showcase_open','showcase_open()');
  const draft=opened.startsWith('error ')?0:JSON.parse(opened).draft_revision;
  out[`${role} · showcase_publish`]=await ask(c,role,'showcase_publish','showcase_publish($1)',[draft]);
  out[`${role} · showcase_set_status`]=await ask(c,role,'showcase_set_status',"showcase_set_status('paused')");
 }
 for(const [role,rpc] of [['A1','marketer_design_quote'],['B1','marketer_design_quote'],['sup','supervisor_design_quote'],['supB','supervisor_design_quote']])
  out[`${role} · ${rpc}`]=await ask(c,role,rpc,`${rpc}($1,1,$2::jsonb)`,[c.design,items]);
 return out;
}

// Every public function: its arguments with their defaults, its result and who may run it.
async function contracts(db){
 return Object.fromEntries((await db.query(`select p.proname||'('||pg_get_function_identity_arguments(p.oid)||')' f,
   pg_get_function_arguments(p.oid) args,pg_get_function_result(p.oid) result,p.provariadic::int variadic,
   array(select r from unnest(array['anon','authenticated','service_role']) r where has_function_privilege(r,p.oid,'execute')) callers
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' order by 1`)).rows.map(r=>[r.f,r]));
}

// A delivered order of A1 (for the exchanges), her open order that the captain edited, personal orders on with a balance, a design of
// the studio's library for every seller, and express delivery open in the area at a fixed time of day.
async function setup(c){
 await c.call('admin','select earnings_save_settings($1)',[JSON.stringify({personal_orders_enabled:true})]);
 await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',5000,'رصيد للتجربة')",[id(3913),c.who('A1').uid]);
 // Without the store-wide offer, two products have no offer, so the sellers' pricing commit can save them.
 await c.raw('update product_offers set active=false where id=$1',[c.offers.all]);
 await c.raw('insert into public.subscription_owners(user_id) values($1)',[c.who('admin').uid]);
 const design=(action,key,serial,revision,data)=>c.call('admin','select admin_design_change($1,$2,$3,$4,$5::jsonb,$6::uuid[])',
  [action,key,serial,revision,JSON.stringify(data),[]]);
 c.design=await design('save',null,0,null,{title:'مكتبة',layout:0,theme:1,font:0,phrases:[],gallery:true,collection:'library',scope:'all'});
 await design('publish',c.design,1,1,{reviewed_scope:'all',reviewed:true});
 await c.raw("create or replace function naturecare_private.express_local_time() returns timestamp language sql stable as $$ select timestamp '2026-12-16 12:00' $$");
 await c.call('admin','select express_admin($1,$2)',['save',{area:c.area,enabled:true,starts:0,closes:1440,capacity:20}]);
 await c.call('cap1','select express_captain($1,$2)',['shift',{areas:[c.area],minutes:600}]);
 await c.raw("update naturecare_private.express_shift set until_at=now()+interval '10 hours'");
 c.expressUpdated=(await c.call('A1','select express_areas()'))[c.area]?.updated;
 const items=JSON.stringify([{product_id:P(2),qty:2,profit:2},{product_id:P(7),qty:1,profit:1}]);
 const q=await c.call('A1','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,items]);
 c.delivered=await c.call('A1','select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(3910),q.revision,c.province,c.area,customer,items]);
 await c.db.exec('reset role;set session_replication_role=replica');
 await c.db.query("update orders set status='delivered',captain_id=$2,delivered_at=now()-interval '1 day' where id=$1",[c.delivered,id(2)]);
 await c.db.exec('set session_replication_role=origin');
 const open=await c.call('A1','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,items]);
 c.open=await c.call('A1','select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(3911),open.revision,c.province,c.area,customer,items]);
 // The captain adds Toner to it, which waits for A1's profit.
 await c.call('cap1','select captain_edit_order($1,$2::jsonb,$3)',[c.open,
  JSON.stringify([{product_id:P(2),qty:2},{product_id:P(7),qty:1},{product_id:P(8),qty:1}]),'more']);
 c.editRequest=(await c.call('A1','select marketer_order_edit_requests()')).find(r=>r.status==='pending').id;
}

const position=async db=>(await db.query("select attnum from pg_attribute where attrelid='public.orders'::regclass and attname='captain_eta'")).rows[0]?.attnum;

// The comparison, on the chain in filename order or in production's real order (review finding of 2026-12-21: the
// order-writing submits ran only where orders.captain_eta is column 44; on production it is column 56).
async function compare(t,{order,beforeMigration,eta}){
 const {db,c,state}=await chainAround(t,{before:FIRST,until:LAST,order,beforeMigration,inside:async c=>{
  await c.db.exec('rollback');
  await setup(c);
  await c.db.exec('begin');
  return {answers:await answers(c),contracts:await contracts(c.db),eta:await position(c.db)};
 }});
 assert.ok(state,`${FIRST} ran on the chain`);
 assert.equal(state.eta,eta,`orders.captain_eta is column ${eta} on this order`);
 const after=await answers(c);
 const now=await contracts(db);
 await db.exec('rollback');

 await t.test('every public function keeps its arguments, defaults, result and callers',()=>{
  for(const [f,old] of Object.entries(state.contracts))assert.deepEqual(now[f],old,f);
  for(const rpc of [...RELEASED,...MAIN])assert.ok(Object.keys(now).some(f=>f.startsWith(rpc+'(')),rpc+' exists');
 });
 await t.test('every answer and every placed order is the same',()=>{
  assert.deepEqual(Object.keys(after),Object.keys(state.answers));
  for(const key of Object.keys(state.answers))assert.equal(after[key],state.answers[key],key);
 });
 await t.test('each released RPC is called and gives at least one real answer',()=>{
  const real=Object.entries(state.answers).filter(([,v])=>!v?.startsWith('error '));
  const missing=[...RELEASED,...MAIN].filter(rpc=>!real.some(([k])=>k.split(' · ')[1].startsWith(rpc)));
  t.diagnostic('answers: '+Object.keys(state.answers).length+', real: '+real.length+', error-only: '+missing.join(', '));
  assert.deepEqual(missing,[],'every RPC answers at least one role');
 });
}

test('the installed apps\' catalogue RPCs answer as before the catalogue eight, by the same name and arguments',
 t=>compare(t,{eta:44}));

// Production's real order, with Supabase's default privileges in the public schema, the Realtime stub and the Storage
// fixture, as tests/catalogue-production-order.test.cjs builds it.
test('and on production\'s real order and column order',t=>{
 let first=true;
 return compare(t,{order:productionOrder,eta:56,beforeMigration:async(file,db)=>{
  if(first){first=false;await db.exec(REALTIME_STUB);await db.exec(SUPABASE_DEFAULTS);}
  if(file.endsWith('_peer_delivery_proofs.sql'))await installPeerStorageFixture(db);
 }});
});
