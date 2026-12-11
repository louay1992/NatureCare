const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');
const {claims,seedAccount,userId}=require('./database-fixture.cjs');
const keys=(v,...k)=>k.map(k=>Number(v[k]));
test('product profitability uses original invoice allocations and real expense sources, without ledger double counts',async t=>{
 const c=await company('profit');
 const report=(p={})=>c.call('admin','select admin_profitability_report($1::jsonb)',[JSON.stringify(p)]);
 const expense=(key,data)=>c.call('admin','select admin_profitability_expense($1,$2::jsonb)',[key,JSON.stringify(data)]);
 let mixed,plain,offer,original;
 try{
  await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
  await t.test('both read and write permissions are checked; anonymous users cannot run reports',async()=>{
   await c.as('Mira');await assert.rejects(c.one("select admin_profitability_report('{}')"),{code:'PT403'});
   await assert.rejects(c.one('select admin_profitability_options()'),{code:'PT403'});
   await c.db.exec('reset role;set role anon');await assert.rejects(c.one('select admin_profitability_options()'),{code:'42501'});
   await c.raw('select 1');await seedAccount(c.db,'profit-reader@test');await c.raw("insert into admins(email,auth_user_id,perms) values('profit-reader@test',$1,array['console:profitability:read'])",[userId('profit-reader@test')]);
   await c.db.exec('set role authenticated');await c.db.query("select set_config('request.jwt.claims',$1,false)",[claims('profit-reader@test')]);
   assert.ok((await c.one('select admin_profitability_options()')).products.length===2);
   assert.equal((await c.one('select admin_profitability_options()')).can_write,false);
   await assert.rejects(c.one('select admin_profitability_expense($1,$2::jsonb)',[id(99),'{}']),{code:'PT403'});
  });
  await c.call('admin',"select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1}'::jsonb)");
  offer=await c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify({title:'خصم فاتورة',kind:'basket',min_total:100,channels:['customer'],starts_at:new Date(Date.now()-86400000).toISOString(),active:true,discount_type:'amount',discount_value:10.01,free_delivery:true})]);
  mixed=await c.place('Mira',id(501),[{product_id:id(1),qty:2,profit:2},{product_id:id(4),qty:2,profit:0}]);await c.deliver(mixed);
  await t.test('order discount and free delivery are included exactly once; company leadership is separate',async()=>{
   const r=await report();assert.equal(r.rows.length,2);
   assert.equal(Number(r.totals.revenue),289.99);
   assert.equal(Number(r.totals.cost),120);
   assert.equal(Number(r.totals.order_discount),10.01);
   assert.equal(Number(r.totals.delivery_support),7);
   assert.equal(Number(r.totals.leadership),9);
   assert.equal(Number(r.totals.profit),153.99);
   assert.equal(r.offers[0].name,'خصم فاتورة');
   original=r.rows;
   const rose=(await report({product:id(1)})).rows[0];
   assert.deepEqual(rose,r.rows.find(x=>x.id===id(1)),'filtering keeps the original allocation');
   assert.equal(Number(rose.order_discount),6.67);
   assert.equal(Number(rose.delivery_support),4.69);
  });
  await t.test('dates, source, dimensions, sorting and pagination all apply on the server',async()=>{
   const r=await report({province:c.province,area:c.area,team:c.teams.A,captain:id(2),warehouse:id(3),source:'marketer_app',fulfillment:'delivery',offer:'with',returns:'without',quality:'complete',funding:'company',search:'Rose',sort:'name',limit:1});
   assert.equal(r.total,1);assert.equal(r.rows[0].id,id(1));
   assert.equal((await report({province:id(999)})).total,0);
   assert.equal((await report({search:'%'})).total,0,'search wildcards are literal');
   const p=await report({limit:1});assert.equal(p.rows.length,1);assert.equal(p.has_more,true);
   assert.notEqual((await report({offset:1,limit:1})).rows[0].id,p.rows[0].id);
   assert.deepEqual(p.totals,(await report()).totals,'paging does not change totals');
   await assert.rejects(report({from:'2026-12-11',to:'2026-12-01'}),{code:'PT400'});
   await assert.rejects(report({sort:'drop table'}),{code:'PT400'});
   assert.equal((await report({from:'1999-01-01',to:'1999-01-02'})).total,0);
  });
  await t.test('manual expenses are idempotent and reverse once without moving any wallet or custody',async()=>{
   const day=new Intl.DateTimeFormat('sv-SE',{timeZone:'Asia/Damascus',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
   const data={at:day,category:'packaging',amount:3.25,reference:'INV-TEST-1',reason:'تغليف منتج',product:id(1)};
   const before=await c.raw('select balance from captain_balances where captain_id=$1',[id(2)]);
   await expense(id(600),data);await expense(id(600),data);
   let r=await report();assert.equal(Number(r.totals.expenses),3.25);assert.equal(Number(r.totals.profit),150.74);
   assert.deepEqual(await c.raw('select balance from captain_balances where captain_id=$1',[id(2)]),before);
   await assert.rejects(expense(id(600),{...data,amount:9}),{code:'PT409'});
   await assert.rejects(expense(id(601),data),{code:'23505'});
   await expense(id(602),{...data,product:'',reference:'INV-TEST-2',category:'operating',amount:5});
   r=await report();assert.equal(Number(r.unallocated),5);assert.equal(Number((await report({product:id(1)})).unallocated),0);
   await expense(id(600),{action:'reverse',reason:'تصحيح التوثيق'});await expense(id(600),{action:'reverse',reason:'تصحيح التوثيق'});
   assert.equal(Number((await report()).totals.expenses),0);
  });
  await t.test('approved captain expenses enter once, but transfers and pending expenses never do',async()=>{
   const req=await c.call('cap1','select captain_payment_request_submit($1,$2,$3,$4,$5,$6,$7)',[id(610),'expense',null,4,'مصاريف عمل',null,'delivery']);
   await c.call('admin','select admin_decide_captain_payment_request($1,true,null)',[id(610)]);
   await c.call('cap1','select captain_payment_request_submit($1,$2,$3,$4,$5,$6,$7)',[id(611),'transfer','cash',5,'تحويل نقد',null,'delivery']);
   await c.call('admin','select admin_decide_captain_payment_request($1,true,null)',[id(611)]);
   await c.call('cap1','select captain_payment_request_submit($1,$2,$3,$4,$5,$6,$7)',[id(612),'expense',null,2,'لم يعتمد بعد',null,'delivery']);
   const r=await report();assert.equal(r.costs.filter(x=>x.kind==='captain_expense').length,1);assert.equal(Number(r.unallocated),9);
   assert.equal(Number(r.totals.profit),153.99,'unallocated costs never get charged to every product');
   assert.equal((await report({province:c.province})).costs.length,0,'a cost without historical province is not guessed into the filter');
  });
  await t.test('partial returns reverse saved revenue and shares; non-restocked cost remains visible',async()=>{
   const items=await c.raw('select id from order_items where order_id=$1 and product_id=$2',[mixed,id(1)]);
   const ctx=await c.call('admin','select order_return_context($1)',[mixed]);
   await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[id(620),mixed,ctx.revision,JSON.stringify([{item_id:items[0].id,qty:1}]),'قيد فحص المنتج',false]);
   const r=(await report({product:id(1)})).rows[0];assert.equal(Number(r.returned_qty),1);assert.equal(Number(r.unrecovered_cost),40);
   assert.equal(Number(r.cost),40);assert.equal(Number(r.revenue),96.66);assert.equal(Number(r.delivery_support),4.69,'the performed delivery stays paid');
   assert.equal((await report({returns:'with'})).total,1);
  });
  await t.test('search never substitutes current product cost',async()=>{
   await c.raw('update products set cost=999 where id=$1',[id(1)]);
   assert.equal(Number((await report({product:id(1)})).rows[0].cost),40);
  });
  await t.test('Damascus date boundaries apply to the requested cohort independently of the host timezone',async()=>{
   await c.raw("update orders set created_at='2026-12-01T22:30:00Z',delivered_at='2026-12-02T21:30:00Z' where id=$1",[mixed]);
   assert.equal((await report({from:'2026-12-02',to:'2026-12-02',date_basis:'created'})).orders.length,1);
   assert.equal((await report({from:'2026-12-03',to:'2026-12-03',date_basis:'delivered'})).orders.length,1);
   assert.equal((await report({from:'2026-12-02',to:'2026-12-02',date_basis:'delivered'})).orders.length,0);
  });
  await t.test('free pieces carry their cost exactly once, with zero company revenue and a stable gift filter',async()=>{
   await c.call('admin','select admin_save_offer(null,$1::jsonb)',[JSON.stringify({title:'هدية مع كل قطعة',kind:'bundle',scope:'products',product_ids:[id(1)],buy_qty:1,get_qty:1,starts_at:new Date(Date.now()-86400000).toISOString(),active:true,channels:['customer']})]);
   const giftOrder=await c.place('Mira',id(635),[{product_id:id(1),qty:1,profit:2}]);await c.deliver(giftOrder);
   const r=await report({search:String((await c.raw('select order_no from orders where id=$1',[giftOrder]))[0].order_no)});
   assert.equal(Number(r.totals.free_qty),1);assert.equal(Number(r.totals.cost),1998,'both pieces use their new 999 snapshot');assert.equal(Number(r.totals.revenue),100,'a gift adds no company revenue');assert.equal(Number(r.totals.line_discount),0,'gift retail value is not a second cash discount');assert.equal(Number(r.offers.reduce((sum,o)=>sum+Number(o.free_cost),0)),999);
  });
  await t.test('missing historical cost remains visible and blocks a final profit instead of becoming zero',async()=>{
   await c.raw('delete from order_item_capital where item_id in (select id from order_items where order_id=$1 and product_id=$2)',[mixed,id(1)]);
   const r=await report({product:id(1)});assert.equal(r.rows.length,1);assert.equal(Number(r.totals.missing),1);assert.equal(r.totals.profit,null);assert.equal(r.orders.find(o=>o.id===mixed).profit,null);assert.ok(r.offers.some(o=>o.profit===null));
   assert.equal((await report({product:id(1),quality:'missing'})).total,1);
   assert.equal((await report({product:id(1),quality:'complete'})).orders.some(o=>o.id===mixed),false);
   await c.raw('delete from order_price_snapshots where item_id in (select id from order_items where order_id=$1)',[mixed]);
   const noPrice=await report({product:id(4)});assert.equal(Number(noPrice.totals.missing),1);assert.equal(noPrice.totals.profit,null,'a capital record alone cannot prove historical leadership shares');
  });
 }finally{await c.db.close();}
});

test('personal wallet offers and investment reports use their own immutable snapshots and preserve principal',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');const db=new PGlite();const {investWorld}=require('./invest-fixture.cjs');
 const w=await investWorld(db);const {as,one,raw,uid,P}=w;
 const report=async(p={})=>{await as('admin');return one('select admin_profitability_report($1::jsonb)',[JSON.stringify(p)]);};
 const place=async(role,n,qty=1)=>{await as(role);const items=JSON.stringify([{product_id:P.one,qty,profit:2}]);const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[w.province,w.area,items]);return one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(n),q.revision,w.province,w.area,JSON.stringify({name:'Test',phone:'0933111111',address:'Mazza'}),items]);};
 const deliver=async order=>{await as('captain');await one("select set_order_status($1,'in_delivery',null)",[order]);await one('select deliver_order($1,null)',[order]);};
 try{
  await t.test('personal purchases subtract their saved discount and waived delivery, retaining other beneficiary shares',async()=>{
   await as('admin');await one('select earnings_save_settings($1::jsonb)',[JSON.stringify({personal_orders_enabled:true,manager_rate:2})]);await one('select admin_save_offer(null,$1::jsonb)',[JSON.stringify({title:'خصم رصيد',kind:'basket',min_total:100,channels:['personal'],starts_at:new Date(Date.now()-86400000).toISOString(),active:true,discount_type:'amount',discount_value:10,free_delivery:true})]);
   await as('m1');const items=JSON.stringify([{product_id:P.one,qty:2}]),customer=JSON.stringify({name:'Personal',phone:'0933111111',address:'Mazza'});
   const q=await one('select personal_order_quote($1,$2,$3::jsonb)',[w.teamA,w.area,items]);assert.equal(Number(q.discount),10);
   const order=await one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(710),q.revision,w.teamA,w.area,customer,items]);await deliver(order);
   const r=await report({source:'personal_wallet'});assert.equal(Number(r.totals.revenue),190);assert.equal(Number(r.totals.cost),80);assert.equal(Number(r.totals.leadership),4);assert.equal(Number(r.totals.delivery_support),7);assert.equal(Number(r.totals.profit),99);
  });
  let position,order;
  await t.test('a funded sale deducts only the promised profit, with settled principal outside the profit formula',async()=>{
   await w.settings({enabled:true,settlement_enabled:true,selected_enabled:true,transfers_enabled:true});
   await as('admin');const terms=await one('select invest_admin_save_product_terms($1,$2,$3::jsonb)',[id(720),P.one,JSON.stringify({enabled:true,unit_cost:40,unit_profit:7,min_pieces:1,max_pieces:10,eligible_qty:20,reserve_qty:0,team_policy:'exclude'})]);
   await as('m1');await one("select invest_transfer($1,'to_invest',100)",[id(721)]);
   position=await one('select invest_selected_confirm($1,$2,2,$3)',[id(722),P.one,terms.id]);
   order=await place('m2',723,2);await deliver(order);
   await as('admin');await one("select invest_admin_run_settlement($1,'now')",[id(724)]);
   const r=await report({funding:'investment'});assert.equal(Number(r.totals.investment),14);assert.equal(Number(r.totals.investment_paid),14);assert.equal(Number(r.totals.cost),80);assert.equal(Number(r.totals.profit),102);
   await raw();const payout=await one('select sum(principal) from naturecare_private.invest_payouts');assert.equal(Number(payout),80);
   await as('admin');await one("select invest_admin_run_settlement($1,'now')",[id(724)]);
   assert.equal(Number((await report({funding:'investment'})).totals.investment),14);
  });
  await t.test('current product costs never change already delivered rows',async()=>{
   await raw();await db.query('update products set cost=999 where id=$1',[P.one]);assert.equal(Number((await report({source:'personal_wallet'})).totals.cost),80);
  });
  await t.test('foreign investment currency remains visible and blocks misleading mixed totals',async()=>{
   await raw();await db.exec("update naturecare_private.invest_positions set currency='USD'");
   const r=await report({funding:'investment'});assert.equal(r.totals.profit,null);assert.equal(Number(r.coverage.investment_incomplete),1);assert.equal(r.investments.length,1);assert.equal(r.investments[0].investment,null);assert.equal(r.orders[0].profit,null);
  });
 }finally{await db.close();}
});
