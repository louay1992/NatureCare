// The cost of the products and what the company keeps of an order (20261231045800_order_cost_access.sql): a full
// administrator reads them as before, and so does an account that may read the catalogue or the profitability report. Any
// other account gets the same answers with those figures null, on every path that carries them. The orders below are made
// by the functions the apps and the console call, with costs that no other figure here can be mistaken for.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {company,id}=require('./goals-fixture.cjs');
const {claims,seedAccount,userId}=require('./database-fixture.cjs');

const ROSE=id(1),OIL=id(4),COSTS={[ROSE]:41.37,[OIL]:23.91};
const DAY=864e5,iso=ms=>new Date(Date.now()+ms).toISOString();
const grants=(write,read=[])=>[...write.map(s=>`console:${s}:write`),...read.map(s=>`console:${s}:read`)];
// The ready set «الطلبات» (owner, 27 December 2026), then accounts that differ from it.
const DESK=[['orders','followups','decisions','shipping'],['stock','coverage']];
const PEOPLE={full:null,desk:grants(...DESK),reader:grants([],['orders']),
 catalogue:grants(DESK[0],[...DESK[1],'catalogue']),profitability:grants(DESK[0],[...DESK[1],'profitability']),
 money:grants(['orders','finance','rounds','captain-requests','pickups','rewards','custody-reconciliation','peer-cash'],['financial-statements','incentives'])};
const HIDDEN=['cost','company_net','company_amount'];
/** An answer with the three figures null wherever it has them. */
const masked=v=>Array.isArray(v)?v.map(masked):v&&typeof v==='object'?Object.fromEntries(Object.entries(v).map(([k,x])=>[k,HIDDEN.includes(k)?null:masked(x)])):v;
/** Every value an answer gives under one of the three names. */
const figures=v=>Array.isArray(v)?v.flatMap(figures):v&&typeof v==='object'?Object.entries(v).flatMap(([k,x])=>HIDDEN.includes(k)?[x]:figures(x)):[];
/** Every number of an answer, also one written as text or inside a sentence. */
const numbers=v=>new Set((JSON.stringify(v).match(/\d+(?:\.\d+)?/g)||[]).map(Number));

async function shop(prefix){
 const c=await company(prefix,null,{availability:true});
 await c.raw('update products set cost=case id when $1 then $2::numeric else $3::numeric end',[ROSE,COSTS[ROSE],COSTS[OIL]]);
 for(const [who,perms] of Object.entries(PEOPLE)){
  const mail=`${prefix}-${who}@test`;await seedAccount(c.db,mail);
  await c.db.query('insert into admins(email,auth_user_id,name,perms) values($1,$2,$3,$4)',[mail,userId(mail),who,perms]);
 }
 // As the console calls: a signed-in account and the path of the function.
 c.rpc=async(who,fn,args={})=>{
  const mail=`${prefix}-${who}@test`;
  await c.db.exec('reset role');
  await c.db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path',$2,false),set_config('request.method','POST',false)",[claims(mail),'/rpc/'+fn]);
  await c.db.exec('set role authenticated');
  const names=Object.keys(args).map((name,i)=>name+'=>$'+(i+1)).join(',');
  try{return Object.values((await c.db.query('select '+fn+'('+names+') answer',Object.values(args))).rows[0])[0];}
  finally{await c.db.exec('reset role');await c.db.query("select set_config('request.path','',false)");}
 };
 c.exchange=(who,action,data={})=>c.rpc(who,'exchange_api',{p_action:action,p_data:JSON.stringify({role:'admin',...data})});
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 await c.call('admin',"select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1,\"enabled\":true,\"personal_orders_enabled\":true}'::jsonb)");
 return c;
}

test('the cost and what the company keeps, for whoever may read them',async t=>{
 const c=await shop('cost');
 const customer={name:'هبة قاسم',phone:'0933000101',address:'المزة، شارع 1',note:''};
 try{
  // A sale with a gift, a direct order with a gift, a purchase from her balance and a captain's own sale.
  await c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify({title:'هدية 200',description:'هدية مع السلة',kind:'basket',min_total:200,gift_product_id:OIL,get_qty:1,
   starts_at:iso(-DAY),ends_at:iso(3*DAY),active:true})]);
  const app=await c.place('Mira',id(501),[{product_id:ROSE,qty:3,profit:5},{basket_gift:OIL}]);
  await c.deliver(app);
  const where={p_province:c.province,p_area:c.area,p_items:JSON.stringify([{product_id:ROSE,qty:2},{basket_gift:OIL}])};
  const quote=who=>c.rpc(who,'commerce_admin_quote_direct_order',where);
  const submit=(who,request,revision)=>c.rpc(who,'commerce_admin_submit_direct_order',{p_request:request,p_revision:revision,...where,p_customer:JSON.stringify(customer)});
  const direct=await submit('full',id(502),(await quote('full')).revision);
  await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',1000,'رصيد')",[id(201),c.who('Mira').uid]);
  const own=JSON.stringify([{product_id:ROSE,qty:1}]);
  const {revision}=await c.call('Mira','select personal_order_quote($1,$2,$3::jsonb)',[c.teams.A,c.area,own]);
  const personal=await c.call('Mira','select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(503),revision,c.teams.A,c.area,JSON.stringify(customer),own]);
  const {order_id:sale}=await c.call('cap1','select captain_sale_submit($1,$2::jsonb,null)',[id(504),JSON.stringify([{product_id:ROSE,qty:1,profit:7}])]);
  // A customer of hers wants another product instead of one of her two roses.
  const plain=await c.place('Mira',id(505),[{product_id:ROSE,qty:2,profit:5}]);
  await c.deliver(plain);
  const marketer=(action,data={})=>c.call('Mira','select exchange_api($1,$2::jsonb)',[action,JSON.stringify({role:'marketer',...data})]);
  const line=(await marketer('context',{order_id:plain})).items.find(i=>i.product_id===ROSE);
  const ask={order_id:plain,item_id:line.item_id,reason:'entry',solution:'other',replacement_id:OIL,qty:1,agreed:56,note:'كان الطلب زيتًا'};
  const {customer_delta,profit_delta}=await marketer('preview',ask);
  const swap=await marketer('submit',{...ask,request_id:randomUUID(),customer_delta,profit_delta});
  const step={id:swap.id,revision:swap.revision,request_id:randomUUID(),note:'وافقت الزبونة',solution:'other',replacement_id:OIL,agreed:56,customer_delta,profit_delta,
   customer_confirmed:true,marketer_confirmed:true,marketer_evidence:'هاتفيًا',fee:0,marketer_fee:0};

  // The balances of the profits have a rule of their own (rewards), so they are left out of the comparison.
  const details=async(who,order)=>{
   const {can_view_profit_balances,profits,...rest}=await c.rpc(who,'admin_order_details',{p_order:order});
   return {...rest,profits:profits.map(({balance_before,balance_after,...p})=>p)};
  };
  const READS={
   'the list of orders':who=>c.rpc(who,'admin_order_directory',{p_filters:'{}'}),
   'an order of a marketer':who=>details(who,app),
   'a direct order':who=>details(who,direct),
   'a purchase from a balance':who=>details(who,personal),
   'a sale of a captain':who=>details(who,sale),
   'the export':who=>c.rpc(who,'admin_order_export',{p_filters:'{}',p_limit:500}),
   'the pages of the export':who=>c.rpc(who,'admin_order_export',{p_filters:'{}',p_limit:500,p_after_at:null,p_after_id:null}),
   'the exchanges':who=>c.exchange(who,'list'),
   'the exchanges of an order':who=>c.exchange(who,'context',{order_id:plain}),
   'an exchange being decided':who=>c.exchange(who,'preview',{...ask,...step}),
  };

  await t.test('an exchange decided by the desk: the answer hides the cost, the settlement keeps it',async()=>{
   const decided=await c.exchange('desk','offer',step);
   assert.deepEqual([decided.quote.terms.old.cost,decided.quote.terms.new.cost],[null,null]);
   assert.deepEqual(await c.exchange('desk','offer',step),decided,'the same step sent again');
   const [{terms}]=await c.raw("select quote->'terms' terms from naturecare_private.exchanges where id=$1",[swap.id]);
   assert.deepEqual([Number(terms.old.cost),Number(terms.new.cost)],[COSTS[ROSE],COSTS[OIL]]);
   assert.deepEqual((await c.exchange('full','list'))[0].quote.terms,terms);
   assert.ok(!('terms' in (await marketer('list'))[0].quote),'and the marketer still gets no terms at all');
   step.revision=decided.revision;
  });

  await t.test('a full administrator reads every figure',async()=>{
   const d=await c.rpc('full','admin_order_details',{p_order:app});
   // Three roses at 100 and one free oil: the manager takes 2 and the deputy 1 of each rose, and the company pays for both.
   const cost=3*COSTS[ROSE]+COSTS[OIL];
   assert.deepEqual(d.items.map(i=>[i.product_id,Number(i.cost)]).sort(),[[ROSE,COSTS[ROSE]],[OIL,COSTS[OIL]]]);
   assert.deepEqual([d.breakdown.cost,d.breakdown.product_value,d.breakdown.company_net,d.company_amount].map(Number),[cost,300,300-cost-9,330].map(n=>Number(n.toFixed(2))));
   for(const [name,read] of Object.entries(READS)){const seen=figures(await read('full'));assert.ok(seen.length&&seen.every(v=>v!==null),name);}
  });

  for(const who of ['catalogue','profitability'])await t.test(`an account that may read «${who}» reads them too`,async()=>{
   for(const [name,read] of Object.entries(READS))assert.deepEqual(await read(who),await read('full'),name);
  });

  for(const who of ['desk','reader','money'])await t.test(`the account «${who}» gets the same answers with the figures null`,async()=>{
   for(const [name,read] of Object.entries(READS)){
    const answer=await read(who);
    assert.deepEqual(answer,masked(await read('full')),name);
    assert.ok(figures(answer).length&&figures(answer).every(v=>v===null),name+': null, not zero and not left out');
   }
  });

  await t.test('the shares of the people stay, and without a cost they do not give the profit away',async()=>{
   const d=await c.rpc('desk','admin_order_details',{p_order:app}),rose=d.items.find(i=>i.product_id===ROSE);
   assert.deepEqual([rose.admin_price,rose.supervisor_share,rose.marketer_profit,rose.manager_share,rose.deputy_share].map(Number),[100,10,5,2,1]);
   assert.deepEqual([d.breakdown.product_value,d.breakdown.supervisor,d.breakdown.marketer,d.breakdown.manager,d.breakdown.deputy].map(Number),[300,30,15,6,3]);
   assert.deepEqual(d.profits.map(p=>[p.role,Number(p.profit)]),[['marketer',15],['supervisor',30],['manager',6],['deputy',3]]);
  });

  await t.test('no read of the desk carries a cost or a profit under another name',async()=>{
   const secrets=new Set();
   for(const read of Object.values(READS))for(const v of figures(await read('full')))secrets.add(Number(v));
   for(const v of Object.values(COSTS))for(let n=1;n<=5;n++)secrets.add(Number((v*n).toFixed(2)));
   // A whole number is a sum of prices, which the desk reads anyway; every cost here, and every sum with one, has decimals.
   for(const v of secrets)if(Number.isInteger(v))secrets.delete(v);
   assert.ok(secrets.size>10);
   const one=(fn,args)=>['desk',fn,args],warehouse={p_warehouse:id(3)},CALLS=[
    ...DESK.flat().map(p_section=>one('console_section_data',{p_section})),
    ...[app,direct,personal,sale].flatMap(p_order=>[one('admin_order_trace',{p_order}),one('admin_order_revisions',{p_order}),one('order_return_context',{p_order})]),
    one('order_return_preview',{p_order:plain,p_items:JSON.stringify([{item_id:line.item_id,qty:1}])}),one('personal_return_context',{p_order:personal}),
    ...['options','products'].map(p_action=>one('exchange_api',{p_action,p_data:JSON.stringify({role:'admin',order_id:plain,q:''})})),
    one('commerce_admin_quote_direct_order',where),one('commerce_admin_quote_order',{p_member:c.members.Mira,...where,p_items:JSON.stringify([{product_id:ROSE,qty:3,profit:5},{basket_gift:OIL}])}),
    one('admin_customer_by_phone',{p_phone:customer.phone}),one('admin_team_filters'),one('admin_followups'),one('admin_decisions'),
    ...['coverage','fees','orders','overview','reassignments','settlements'].map(part=>one('admin_shipping_'+part)),one('admin_area_coverage_options'),
    one('admin_availability_settings'),one('admin_inventory_warehouses'),one('admin_inventory_page',warehouse),one('admin_inventory_movements',warehouse),one('admin_low_stock_draft',warehouse),
    one('admin_stock_attention'),one('admin_wait_supply_drafts'),
   ];
   for(const [name,read] of Object.entries(READS)){const seen=numbers(await read('desk'));assert.deepEqual([...secrets].filter(v=>seen.has(v)),[],name);}
   for(const call of CALLS){const seen=numbers(await c.rpc(...call));assert.deepEqual([...secrets].filter(v=>seen.has(v)),[],call[1]);}
  });

  await t.test('the tables that keep a cost answer the desk nothing',async()=>{
   const table=async sql=>{
    await c.db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path','/order_item_capital',false),set_config('request.method','GET',false)",[claims('cost-desk@test')]);
    await c.db.exec('set role authenticated');
    try{return (await c.db.query(sql)).rows;}finally{await c.db.exec('reset role');}
   };
   for(const name of ['order_item_capital','order_price_snapshots','order_profits','order_items'])assert.deepEqual(await table('select * from '+name),[],name);
   await assert.rejects(table('select cost from products'),{code:'42501'});
  });

  await t.test('a new order: its gift has no cost in the summary, and the summary is accepted as it was shown',async()=>{
   const all=await quote('full'),own=await quote('desk');
   assert.equal(Number(all.items.find(i=>i.product_id===OIL).cost),COSTS[OIL]);
   assert.deepEqual({...own,revision:null},{...masked(all),revision:null});
   // The number of a summary is a digest of what it says: with the cost for whoever reads it, and never for the others, who
   // could try every cost against it.
   assert.match(own.revision,/^[0-9a-f]{32}$/);assert.notEqual(own.revision,all.revision);
   const cost=value=>c.raw('update products set cost=$2 where id=$1',[OIL,value]);
   await cost(24.13);
   assert.deepEqual([(await quote('desk')).revision===own.revision,(await quote('full')).revision===all.revision],[true,false]);
   await cost(COSTS[OIL]);
   assert.equal((await quote('full')).revision,all.revision);
   await assert.rejects(submit('desk',id(602),all.revision),/تغيّر السعر/);
   const placed=await submit('desk',id(601),own.revision);
   const [gift]=await c.raw('select p.cost from order_item_capital p join order_items i on i.id=p.item_id where i.order_id=$1 and i.product_id=$2',[placed,OIL]);
   assert.equal(Number(gift.cost),COSTS[OIL],'the order keeps the cost for the reports');
  });
 }finally{await c.db.close();}
});

test('two sections open the cost, and nothing else does',async()=>{
 const c=await shop('costw');
 try{
  const sees=async mail=>{
   await c.raw("select set_config('request.jwt.claims',$1,false)",[mail?claims(mail,c.who('Mira').email===mail?c.who('Mira').uid:undefined):'{}']);
   return (await c.raw('select naturecare_private.console_sees_cost() s'))[0].s;
  };
  const holds=async perms=>{await c.raw("update admins set perms=$1 where name='reader'",[perms]);return sees('costw-reader@test');};
  const open=[];
  for(const {s} of await c.raw('select unnest(naturecare_private.console_sections()) s'))for(const level of ['read','write'])if(await holds([`console:${s}:${level}`]))open.push(s+':'+level);
  assert.deepEqual(open.sort(),['catalogue:read','catalogue:write','profitability:read','profitability:write']);
  assert.deepEqual([await holds(null),await holds(['stock']),await holds([])],[true,false,false],'a full administrator, an older permission, none');
  for(const mail of [c.who('Mira').email,c.emails.cap1,c.emails.sup,null])assert.equal(await sees(mail),false,mail);
  // Nobody calls the helpers from outside.
  assert.deepEqual(await c.raw(`select p.proname,r.rolname from pg_proc p cross join pg_roles r where p.pronamespace='naturecare_private'::regnamespace
   and p.proname in ('console_sees_cost','without_cost','console_cost_view','direct_quote_view') and r.rolname in ('anon','authenticated') and has_function_privilege(r.oid,p.oid,'execute')`),[]);
 }finally{await c.db.close();}
});
