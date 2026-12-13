const assert=require('node:assert/strict');
const test=require('node:test');
const {randomUUID}=require('node:crypto');
const {company,id}=require('./goals-fixture.cjs');
async function exchangeShop(prefix='ex'){
 const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');
 const db=new (await import('@electric-sql/pglite')).PGlite();
 const c=await company(prefix,db,{availability:true,beforeMigration:async file=>{
  if(file.endsWith('_peer_delivery_proofs.sql'))await installPeerStorageFixture(db);
 }});
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 c.rpc=(actor,action,data={})=>c.call(actor,'select public.exchange_api($1,$2::jsonb)',[action,JSON.stringify({role:actor==='admin'?'admin':actor==='cap1'?'captain':'marketer',...data})]);
 c.step=(actor,action,x,data={})=>c.rpc(actor,action,{id:x.id,revision:x.revision,request_id:randomUUID(),note:'test action',...data});
 c.openEx=async(order_id, overrides={})=>{
  const item=(await c.rpc('Mira','context',{order_id})).items[0];
  const input={order_id,item_id:item.item_id,reason:'entry',solution:'other',replacement_id:id(4),qty:1,agreed:56,note:'originally ordered oil',request_id:randomUUID(),photos:[],...overrides};
  const quote=await c.rpc('Mira','preview',input);
  return c.rpc('Mira','submit',{...input,customer_delta:quote.customer_delta,profit_delta:quote.profit_delta});
 };
 c.approve=async(x,data={})=>c.step('admin','offer',x,{solution:x.solution,replacement_id:x.replacement_id,agreed:x.agreed,customer_delta:x.customer_delta,profit_delta:x.quote.profit_delta,customer_confirmed:true,marketer_confirmed:true,marketer_evidence:'confirmed by phone',fee:0,marketer_fee:0,...data});
 c.assign=async(x,data={})=>c.step('admin','assign',x,{captain_id:id(2),funded:true,...data});
 c.finish=async(x)=>c.step('cap1','complete',x.picked?x:await c.step('cap1','pickup',x),{delivered:true,amount:x.customer_delta});
 return c;
}

test('Exchange | quantity, confirmation, revision, privacy, simultaneous return, receipt and repeat claim',async()=>{
 const c=await exchangeShop();
 try {
  const order_id=await c.sell('Mira',id(32),2);
  const ctx=await c.rpc('Mira','context',{order_id});
  const line=ctx.items[0];
  assert.equal(line.paid,112);
  assert.equal(line.profit,2);
  assert.equal(line.remaining,2);
  await assert.rejects(c.rpc('sup','context',{role:'marketer',order_id}));
  await assert.rejects(c.rpc('Mira','context',{role:'admin',order_id}));
  assert.equal((await c.rpc('Mira','products',{order_id,q:'Oil'}))[0].price,55);
  const req={request_id:randomUUID()};
  const x=await c.openEx(order_id,req);
  assert.equal(x.customer_delta,-56);
  assert.equal(x.quote.profit_delta,-1);
  assert.equal((await c.openEx(order_id,req)).id,x.id);
  await assert.rejects(c.openEx(order_id,{qty:2,agreed:112}),/الكمية/);
  await assert.rejects(c.giveBack(order_id),/تبديل/);
  assert.equal((await c.rpc('Mira','context',{order_id})).items[0].remaining,1);
  await assert.rejects(c.step('Mira','reject',x));
  const offered=await c.approve(x,{marketer_confirmed:false,internal:'private comment'});
  assert.equal(offered.status,'offered');
  await assert.rejects(c.assign(offered));
  assert.ok(!JSON.stringify(await c.rpc('Mira','list')).includes('private comment'));
  const ready=await c.step('Mira','accept',offered);
  await assert.rejects(c.step('Mira','accept',offered));
  await assert.rejects(c.assign(ready,{funded:false}));
  const sent=await c.assign(ready);
  assert.equal(await c.rpc('cap1','count'),1);
  const [task]=await c.rpc('cap1','list');
  assert.equal(task.id,sent.id);
  for(const k of ['quote','photos','history','marketer_fee','internal','reason'])assert.ok(!(k in task));
  await assert.rejects(c.step('cap1','complete',task,{delivered:true,amount:-56}));
  const held=await c.step('cap1','pickup',task);
  await assert.rejects(c.step('cap1','complete',held,{delivered:true,amount:56}));
  const done=await c.finish(held);
  assert.equal(done.status,'completed');
  await assert.rejects(c.finish(held));
  assert.equal(await c.rpc('cap1','count'),0);
  const final=await c.step('admin','close',done,{disposition:'damaged'});
  assert.equal(final.status,'closed');
  assert.equal((await c.rpc('Mira','context',{order_id})).items[0].remaining,1);
  const child=await c.openEx(order_id,{parent_id:x.id,solution:'same',reason:'preference',replacement_id:id(4)});
  assert.equal(child.quote.paid,56);
  await assert.rejects(c.approve(child));
  await c.step('admin','reject',child);
 }finally{await c.db.close()}
});
test('Exchange | reasons and private evidence, same SKU, inspection, failure and giveback',async()=>{
 const c=await exchangeShop('photo');
 try {
  const o=await c.sell('Mira',id(31));
  const same={solution:'same',replacement_id:id(1),agreed:null};
  for (const reason of ['defect','wrong','delivery_damage','shipping_damage']) await assert.rejects(c.openEx(o,{...same,reason}),/صورة|الشحن/);
  await c.raw('create schema if not exists storage');
  await c.raw('create table if not exists storage.objects (bucket_id text,name text,metadata jsonb)');
  const request_id=randomUUID(), key=c.who('Mira').uid+'/'+request_id+'/'+randomUUID()+'.jpg';
  const data={...same,request_id,reason:'delivery_damage',photos:[key]};
  await assert.rejects(c.openEx(o,data),/صورة/);
  await c.raw("insert into storage.objects(bucket_id,name,metadata) values ('exchange-evidence',$1,$2)",[key,{size:120,mimetype:'image/jpeg'}]);
  const x=await c.openEx(o,data);
  assert.equal(x.quote.profit_delta,0);
  assert.equal(x.customer_delta,0);
  const evidenceId=randomUUID(),path=c.who('admin').uid+'/'+evidenceId+'/'+randomUUID()+'.jpg';
  await c.call('admin',"insert into storage.objects values ('exchange-evidence',$1,$2) returning name",[path,{mimetype:'image/jpeg',size:120}]);
  const read="select count(*)::int from storage.objects where name=$1";
  assert.equal(await c.call('Mira',read,[path]),0);
  const info=await c.step('admin','info',x);
  const reply=await c.step('Mira','reply',info,{photos:[]});
  const second=await c.sell('Mira',id(37));
  const line=(await c.rpc('admin','context',{order_id:second})).items[0];
  const filed=await c.rpc('admin','submit',{...same,order_id:second,item_id:line.item_id,qty:1,request_id:evidenceId,reason:'defect',photos:[path],note:'opened by support',customer_delta:0,profit_delta:0});
  assert.equal(await c.call('Mira',read,[path]),1);
  assert.equal(await c.call('sup',read,[path]),0);
  await c.step('admin','reject',filed);
  const inspection=await c.step('admin','inspect',reply,{captain_id:id(2)});
  const picked=await c.step('cap1','pickup',inspection);
  assert.equal(picked.status,'review');

  const review=(await c.rpc('admin','list',{order_id:o}))[0];
  await assert.rejects(c.approve(review,{marketer_evidence:''}),/المسوّقة/);
  const offer=await c.approve(review,{marketer_confirmed:false});
  assert.ok(offer.receipt_warehouse_name);
  const objection=await c.step('Mira','reply',offer);
  assert.equal(objection.status,'review');
  assert.equal(objection.picked,true);
  const back=await c.step('admin','reject',objection);
  assert.equal(back.status,'returning');
  const failed=await c.step('cap1','fail',await c.assign(back));
  const retry=await c.step('admin','retry',failed,{captain_id:id(2)});
  assert.equal((await c.finish(retry)).status,'rejected');
  assert.equal((await c.rpc('Mira','context',{order_id:o})).items[0].remaining,1);
 }finally{await c.db.close()}
});

test('Exchange | FIFO holds, failed handoff, separate quarantine, one restock and verified wrong SKU',async()=>{
 const c=await exchangeShop('exstock');
 try {
  const onHand=async p=>c.count('select qty n from public.stock where warehouse_id=$1 and product_id=$2',[id(3),id(p)]);
  const free=async p=>c.count('select naturecare_private.free_units($1,$2) n',[id(3),id(p)]);
  const held=async x=>c.count('select count(*) n from public.stock_reservations where exchange_id=$1',[x.id]);
  const state=async x=>(await c.raw('select product_id,disposition from naturecare_private.exchange_quarantine where exchange_id=$1',[x.id]))[0];
  const order=await c.sell('Mira',id(32),2);
  const before=await onHand(1);
  const ready=await c.approve(await c.openEx(order));
  await c.raw('update public.stock set qty=1 where warehouse_id=$1 and product_id=$2',[id(3),id(4)]);
  // Another pending sale precedes this assignment. Even the last unreserved unit is promised.
  await c.place('Mira',id(33),[{product_id:id(4),qty:1,profit:2}]);
  await assert.rejects(c.assign(ready),/الطلبات السابقة|غير متوفر/);
  assert.equal(await held(ready),0);
  await c.raw('update public.stock set qty=2 where warehouse_id=$1 and product_id=$2',[id(3),id(4)]);
  const assigned=await c.assign(ready);
  assert.equal(await held(assigned),1);
  assert.equal(await free(4),1);
  assert.equal(await onHand(4),2);
  await assert.rejects(c.raw('update public.stock set qty=0 where warehouse_id=$1 and product_id=$2',[id(3),id(4)]),/محجوز/);
  const pickup=await c.step('cap1','pickup',assigned);
  const failed=await c.step('cap1','fail',pickup);
  assert.equal(await held(failed),0);
  assert.deepEqual(await state(failed),{product_id:id(1),disposition:'hold'});
  const retry=await c.step('admin','retry',failed,{captain_id:id(2),funded:true});
  assert.equal(retry.picked,true);
  const done=await c.finish(retry);
  assert.equal(await onHand(4),1);
  assert.equal(await held(done),0);
  const hold=await c.step('admin','close',done,{disposition:'hold'});
  assert.equal(hold.status,'completed');
  assert.equal(await onHand(1),before,'quarantine cannot be sold');
  const close=await c.step('admin','close',hold,{disposition:'restock'});
  assert.equal(close.status,'closed');
  await assert.rejects(c.step('admin','close',close,{disposition:'restock'}));
  assert.equal(await onHand(1),before+1);

  // Invoice said Rose but the customer actually got Oil. Rose was already debited at checkout.
  await c.raw('update public.stock set qty=3 where warehouse_id=$1 and product_id=$2',[id(3),id(4)]);
  await c.raw('create schema if not exists storage');
  await c.raw('create table if not exists storage.objects(bucket_id text,name text,metadata jsonb)');
  const request_id=randomUUID(),key=c.who('Mira').uid+'/'+request_id+'/'+randomUUID()+'.jpg';
  await c.raw("insert into storage.objects(bucket_id,name,metadata) values ('exchange-evidence',$1,$2)",[key,{size:120,mimetype:'image/jpeg'}]);
  const wrong=await c.openEx(order,{request_id,reason:'wrong',solution:'same',actual_id:id(4),replacement_id:id(1),agreed:null,photos:[key]});
  const sent=await c.assign(await c.approve(wrong,{actual_id:id(4),verified:true}));
  const corrected=await c.finish(sent);
  assert.equal(await onHand(1),before+1,'no double debit of the correct product');
  assert.equal(await onHand(4),2,'charge the physical product while quarantined');
  assert.deepEqual(await state(corrected),{product_id:id(4),disposition:'hold'});
  await c.step('admin','close',corrected,{disposition:'restock'});
  assert.equal(await onHand(4),3,'only the received product is restocked');
  assert.equal(await onHand(1),before+1);
  await assert.rejects(c.call('cap1','select * from naturecare_private.exchange_quarantine'),/permission denied/);
 }finally{await c.db.close()}
});
test('exchange posts only signed changes, separates fees, and preserves sale and custody reconciliation',async()=>{
 const c=await exchangeShop('exmoney');
 try {
  await c.call('admin','select earnings_save_settings($1::jsonb)',[JSON.stringify({manager_rate:2,deputy_rate:1})]);
  const o=await c.sell('Mira',id(32),3,id(1));
  const balances=async()=>{const a=[];for(const role of ['Mira','sup','manager','deputy'])a.push(await c.balance(role));return a;};
  assert.deepEqual(await balances(),[6,30,6,3]);
  const x=await c.openEx(o);
  assert.equal(x.customer_delta,-56);assert.equal(x.quote.profit_delta,-1);
  const ready=await c.approve(x,{fee:7,marketer_fee:3});
  const assigned=await c.assign(ready);
  assert.deepEqual(await balances(),[6,30,6,3]);
  const picked=await c.step('cap1','pickup',assigned);
  await assert.rejects(c.step('cap1','complete',picked,{delivered:true,amount:56}));
  assert.equal(await c.count('select count(*) n from naturecare_private.exchange_receipts'),0);
  const input={id:picked.id,revision:picked.revision,request_id:randomUUID(),note:'refund confirmed',amount:-56,delivered:true};
  await c.rpc('cap1','complete',input);
  await c.rpc('cap1','complete',input);
  assert.deepEqual(await balances(),[2,25,5,2.5]);
  assert.equal(await c.count('select count(*) n from naturecare_private.ledger_entries where ref_id=$1',[x.id]),5);
  assert.equal(await c.count('select count(*) n from naturecare_private.exchange_receipts'),1);
  assert.equal(await c.count('select remaining n from naturecare_private.marketer_point_lots where order_id=$1',[o]),20);
  assert.equal(await c.count('select items_total n from public.orders where id=$1',[o]),336);
  assert.equal(await c.count('select sum(qty-wallet_returned_qty) n from naturecare_private.exchange_sale_lines where order_id=$1 and product_id=$2',[o,id(4)]),1);
  assert.equal(await c.count('select sum(qty-wallet_returned_qty) n from naturecare_private.exchange_sale_lines where order_id=$1 and product_id=$2',[o,id(1)]),2);
  const overview=await c.call('cap1','select captain_account_overview()');
  assert.equal(overview.exchange_cash,-56);assert.equal(overview.exchange_fees,7);
  assert.equal(overview.wages.delivery,14);assert.equal(overview.balance,273);
  assert.equal(overview.closing,overview.opening+overview.orders.collected+overview.exchange_cash-overview.exchange_fees);
  const wage=await c.call('cap1',"select captain_issue_statement((now() at time zone 'Asia/Damascus')::date-1,(now() at time zone 'Asia/Damascus')::date,'wages')");
  assert.equal(Number(wage.total_in),14);
  const detail=await c.call('cap1','select captain_statement($1)',[id(2)]);
  assert.equal(detail.wage_rows.find(row=>row.kind==='exchange_fee').exchange_no,x.request_no);
  assert.equal(Number(detail.balance.balance),273);
  const log=await c.call('cap1',"select captain_custody_log(null,null,'exchange_cash')");
  assert.equal(log.rows.length,1);assert.equal(log.rows[0].amount,-56);
  assert.equal(await c.count('select naturecare_private.rebuild_custody() n'),3);
  const audit=(await c.raw('select naturecare_private.custody_audit_snapshot() result'))[0].result;
  assert.equal(audit.summary.issues,0);assert.equal(audit.summary.matched,1);
  assert.equal(Number(await c.call('Mira','select captain_exchange_net($1,false)',[id(2)])),0);
  assert.equal(Number(await c.call('cap1','select captain_exchange_net($1,false)',[id(2)])),-63);
  await assert.rejects(c.call('Mira','select count(*) from naturecare_private.exchange_receipts'),/permission denied/);
 }finally{await c.db.close();}
});
test('exchange with cash collection and spent points settles the debt on subsequent prize rejection',async()=>{
 const c=await exchangeShop('exdebt');
 try{
  const o=await c.sell('Mira',id(38),1,id(4));
  await c.raw("insert into marketer_rewards(id,name,kind,points,quantity,active) values($1,'Scarf','gift',10,1,true)",[id(92)]);
  const claim=id(93);
  await c.call('Mira','select marketer_club_redeem($1,$2,10,$3::jsonb)',[claim,id(92),JSON.stringify({name:'Mira Saleh',phone:'0900000401',address:'Mazza street 1'})]);
  const x=await c.openEx(o,{replacement_id:id(1),agreed:112});
  assert.equal(x.customer_delta,55);
  await c.finish(await c.assign(await c.approve(x)));
  const state=()=>c.call('Mira','select marketer_programme()');
  assert.equal(Number((await state()).debt),5);
  assert.equal(await c.balance('Mira'),2);
  const overview=await c.call('cap1','select captain_account_overview()');
  const row=overview.recent.find(r=>r.kind==='exchange_cash');
  assert.equal(row.amount,55);assert.equal(row.exchange_no,x.request_no);
  const receipt=await c.call('cap1','select captain_custody_entry($1)',[row.seq]);
  assert.equal(receipt.exchange_id,x.id);assert.match(receipt.why,/تحصيل فرق السعر/);
  await c.call('admin','select admin_marketer_reward_decision($1,false,$2)',[claim,'unavailable']);
  const after=await state();
  assert.equal(Number(after.debt),0);assert.equal(Number(after.available),5);
 }finally{await c.db.close();}
});

test('Exchange | net profitability, investment, goals, Plus and a refund of the replacement',async()=>{
 const c=await exchangeShop('exbenefits');
 try{
  const report=async()=> (await c.call('admin',"select admin_profitability_report('{}')")).totals;
  const checkReport=async(expected)=>{
   const t=await report();
   assert.deepEqual([t.qty,t.revenue,t.cost,t.returned_qty,t.unrecovered_cost,t.expenses,t.profit],expected);
  };
  // The wheel installed before exchanges must also see the revised sale, not just the legacy progress RPC.
  await c.raw('insert into public.subscription_owners(user_id) values($1)',[c.who('admin').uid]);
  const campaign=await c.call('admin','select public.admin_reward_wheel_create($1)',[JSON.stringify({
   operation:randomUUID(),title:'صافي المبيعات',condition:'sales',threshold:150,spins_per_member:1,
   starts_at:new Date(Date.now()-3600000).toISOString(),ends_at:new Date(Date.now()+86400000).toISOString(),
   bloom:{max_spins:1,grace_days:1,budget:10},
   prizes:[{kind:'points',label:'نقاط',value:10,quantity:1,points_days:10,unit_cost:10}]
  })]);
  await c.call('admin','select public.admin_reward_wheel_set_state($1,$2)',[campaign,'active']);
  const wheel=async()=>{
   const state=await c.call('Mira','select public.marketer_reward_wheel()');
   return [state.progress,state.spins];
  };
  const order=await c.sell('Mira',id(37),2);
  assert.deepEqual(await wheel(),[224,1]);
  const x=await c.openEx(order);
  await checkReport([2,200,80,0,0,0,120]);
  const done=await c.finish(await c.assign(await c.approve(x,{fee:7,marketer_fee:3})));
  const progress=async()=>await c.raw(`with vars as (select $1::uuid member,$2::uuid sku,now()-interval '1 day' a,now()+interval '1 day' b)
  select naturecare_private.reward_wheel_progress(member,'orders',a,b,null,null)::int orders,
   naturecare_private.reward_wheel_progress(member,'sales',a,b,null,null)::int sales,
   naturecare_private.reward_wheel_progress(member,'product',a,b,sku,null)::int units,
   (naturecare_private.goal_metric_progress(jsonb_populate_record(null::public.marketer_sales_goals,jsonb_build_object('metric','units','target',3,'product_id',sku,'starts_at',a,'ends_at',b)),member)->>'progress')::int goal,
   (select coalesce(sum(amount),0)::int from naturecare_private.monthly_activity_candidates(member,jsonb_populate_record(null::naturecare_private.monthly_activity_steps,'{"metric":"value"}'),a,b,now(),array[]::uuid[],false,null)) activity,
   (select qty from naturecare_private.invest_item_view($3)) investment
   from vars`,[c.members.Mira,id(4),x.item_id]);
  assert.deepEqual(await progress(),[{orders:1,sales:168,units:1,goal:1,activity:168,investment:1}]);
  assert.deepEqual(await wheel(),[168,1]);
  await checkReport([2,150,60,1,40,4,46]);
  await c.step('admin','close',done,{disposition:'restock'});
  await checkReport([2,150,60,1,0,4,86]);
  const request_id=randomUUID(), path=c.who('Mira').uid+'/'+request_id+'/'+randomUUID()+'.jpg';
  await c.call('Mira',"insert into storage.objects values ('exchange-evidence',$1,$2) returning name",[path,{size:3400,mimetype:'image/jpeg'}]);
  const child=await c.openEx(order,{parent_id:x.id,solution:'same',request_id,photos:[path],reason:'defect',replacement_id:id(4)});
  const again=await c.finish(await c.assign(await c.approve(child,{solution:'refund',profit_delta:-1,customer_delta:-56})));
  await checkReport([1,100,40,2,20,4,36]);
  assert.deepEqual(await progress(),[{orders:1,sales:112,units:0,goal:0,activity:112,investment:1}]);
  assert.deepEqual(await wheel(),[112,0]);
  await c.step('admin','close',again,{disposition:'restock'});
  await checkReport([1,100,40,2,0,4,56]);
  assert.equal(await c.count("select count(*) n from naturecare_private.exchange_receipts where order_id=$1",[order]),2);
 }finally{await c.db.close()}
});

test('Exchange | a packing correction, a damaged replacement and a refund never create a second sale',async()=>{
 const c=await exchangeShop('exrepair');
 try{
  const order=await c.sell('Mira',id(37),1);
  const report=async()=> (await c.call('admin',"select admin_profitability_report('{}')")).totals;
  let parent_id=null;
  for(const stage of ['wrong','defect','refund']){
   const request_id=randomUUID(),path=c.who('Mira').uid+'/'+request_id+'/'+randomUUID()+'.jpg';
   await c.call('Mira',"insert into storage.objects values ('exchange-evidence',$1,$2) returning name",[path,{size:3400,mimetype:'image/jpeg'}]);
   const x=await c.openEx(order,{request_id,parent_id,reason:stage==='refund'?'defect':stage,solution:'same',
    actual_id:stage==='wrong'?id(4):id(1),replacement_id:id(1),agreed:null,photos:[path]});
   const decision=stage==='wrong'?{actual_id:id(4),verified:true}:stage==='refund'?{solution:'refund',customer_delta:-112,profit_delta:-2}:{};
   const corrected=await c.finish(await c.assign(await c.approve(x,decision)));
   const t=await report();
   const kept=stage==='refund'?0:1;
   assert.deepEqual([t.qty,t.revenue,t.cost],[kept,100*kept,40*kept]);
   assert.equal(t.expenses,stage==='wrong'?20:40);
   assert.equal(t.unrecovered_cost,stage==='refund'?40:0);
   assert.equal(await c.count('select qty n from naturecare_private.invest_item_view($1)',[x.item_id]),kept);
   assert.equal(await c.count("select naturecare_private.reward_wheel_progress($1,'orders',now()-interval '1 day',now()+interval '1 day',null,null) n",[c.members.Mira]),kept);
   await c.step('admin','close',corrected,{disposition:stage==='defect'?'damaged':'restock'});
   assert.equal((await report()).profit,stage==='wrong'?60:stage==='defect'?20:-40);
   parent_id=x.id;
  }
 }finally{await c.db.close()}
});

test('Exchange | already paid investors retain their payout while only replaced units become disputed',async()=>{
 const c=await exchangeShop('exfund');
 try{
  const report=()=>c.call('admin',"select admin_profitability_report('{}')");
  await c.marketer('Jen',id(21),id(121),'Jen','0900000402',c.teams.B,'supB');
  await c.call('admin',"select earnings_admin_adjust($1,$2,'reward',110,'رصيد قبول اصطناعي')",[id(730),id(121)]);
  const settings=await c.call('admin','select invest_admin_settings(null)');
  await c.call('admin','select invest_admin_settings($1::jsonb)',[JSON.stringify({enabled:true,settlement_enabled:true,selected_enabled:true,transfers_enabled:true,revision:settings.revision})]);
  const terms=await c.call('admin','select invest_admin_save_product_terms($1,$2,$3::jsonb)',[id(720),id(1),JSON.stringify({enabled:true,unit_cost:40,unit_profit:7,min_pieces:1,max_pieces:10,eligible_qty:20,reserve_qty:0,team_policy:'exclude'})]);
  await c.call('Jen',"select invest_transfer($1,'to_invest',100)",[id(721)]);
  await c.call('Jen','select invest_selected_confirm($1,$2,2,$3)',[id(722),id(1),terms.id]);
  const order=await c.sell('Mira',id(723),2);
  await c.call('admin',"select invest_admin_run_settlement($1,'now')",[id(724)]);
  const links=()=>c.raw("select qty,status from naturecare_private.invest_links order by status");
  const cash=()=>c.count('select naturecare_private.invest_balance($1) n',[id(121)]);
  assert.deepEqual(await links(),[{qty:2,status:'settled'}]);
  assert.equal(await cash(),114);
  for(let i=0;i<2;i++){
   const x=await c.openEx(order);
   const done=await c.finish(await c.assign(await c.approve(x)));
   await c.step('admin','close',done,{disposition:'restock'});
   assert.deepEqual(await links(),[{qty:1,status:'disputed'},{qty:1,status:i?'disputed':'settled'}]);
   const totals=(await report()).totals;
   assert.equal(totals.disputes,i+1);
   assert.equal(totals.investment_paid,14);
   assert.equal(totals.profit,i?46:76);
   assert.equal(await cash(),114);
   assert.equal(await c.count('select sum(principal) n from naturecare_private.invest_payouts'),80);
  }
 }finally{await c.db.close()}
});

test('Exchange | private uploads, shipment damage, refund, only administration settles the parcel',async()=>{
 const c=await exchangeShop('exship');
 try{
  const zone=await c.call('admin','select commerce_save($1,null,$2::jsonb)',['area',JSON.stringify({name:'Qudsaya',province_id:c.province,delivery_fee:15})]);
  const carrier=await c.call('admin','select admin_save_shipping_company(null,$1::jsonb)',[JSON.stringify({name:'Zajil',tracking_url:'https://zajil.example/t/{waybill}',remit_days:5,cod_fee_percent:2,return_loss_bearer:'captain'})]);
  await c.call('admin','select admin_set_fulfillment($1,$2,$3,$4,$5,$6,$7)',[null,[zone],'shipping',carrier,id(2),15,3]);
  await c.as('Mira');const list=JSON.stringify([{product_id:id(1),qty:3,profit:2}]);
  const q=await c.one('select commerce_quote_order($1,$2,$3::jsonb)',[c.province,zone,list]);
  const o=await c.one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(35),q.revision,c.province,zone,JSON.stringify({name:'Adel',phone:'0933111111',address:'Qudsaya 1'}),list]);
  await c.call('cap1','select shipping_contact($1,$2,null,true,true)',[o,'confirmed']);
  const rid=crypto.randomUUID();
  await c.raw(`insert into naturecare_private.shipping_receipts(id,order_id,actor_id,request_id,object_name,file_name,mime_type,size_bytes,kind,confirmed_at)
   values($1,$2,$3,$4,$5,'notice.jpg','image/jpeg',1000,'handoff',now())`,[rid,o,c.who('cap1').uid,crypto.randomUUID(),o+'/'+rid]);
  await c.call('cap1','select shipping_handoff($1,$2,$3,null)',[o,'ZJ-7001',rid]);
  await c.call('cap1','select shipping_deliver($1,null)',[o]);
  const ctx=await c.rpc('Mira','context',{order_id:o});
  assert.equal(ctx.shipping,true);
  const same={solution:'same',replacement_id:id(1),agreed:null};
  await assert.rejects(c.openEx(o,{...same,reason:'delivery_damage'}),/التوصيل/);
  await assert.rejects(c.openEx(o,{...same,reason:'shipping_damage'}),/صورة/);
  const request_id=randomUUID(), path=c.who('Mira').uid+'/'+request_id+'/'+randomUUID()+'.jpg';
  const storageQuery="insert into storage.objects values ('exchange-evidence',$1,$2) returning name";
  const file=[path,{size:3400,mimetype:'image/jpeg'}];
  await assert.rejects(c.call('cap1',storageQuery,file));
  assert.equal(await c.call('Mira',storageQuery,file),path);
  const read="select count(*)::int from storage.objects where name=$1";
  assert.equal(await c.call('admin',read,[path]),1);
  assert.equal(await c.call('sup',read,[path]),0);
  assert.equal(await c.call('cap1',read,[path]),0);
  assert.equal(await c.call('Mira',"with d as(delete from storage.objects where name=$1 returning name) select count(*)::int from d",[path]),0);
  const x=await c.openEx(o,{...same,reason:'shipping_damage',request_id,photos:[path]});
  const refund=await c.rpc('admin','preview',{id:x.id,solution:'refund'});
  assert.equal(refund.customer_delta,-112);
  assert.equal(refund.terms.points_delta,-5);
  const ready=await c.approve(x,{solution:'refund',customer_delta:-112,profit_delta:-2});
  const sent=await c.assign(ready,{tracking:'T-55',carrier_name:'Zajil',warehouse_id:id(3)});
  assert.equal(sent.captain_id,null);
  await assert.rejects(c.step('cap1','pickup',sent));
  const picked=await c.step('admin','pickup',sent);
  const done=await c.step('admin','complete',picked,{amount:-112,delivered:true});
  assert.equal(done.status,'completed');
  assert.equal(await c.count('select count(*) n from naturecare_private.exchange_custody where exchange_id=$1',[x.id]),0);
  assert.equal((await c.rpc('Mira','context',{order_id:o})).items[0].remaining,2);
 }finally{await c.db.close()}
});

test('Exchange | a single-product voucher is used once across correction and ordinary returns',async()=>{
 const c=await exchangeShop('exvoucher');
 const {call,raw,who}=c,key=randomUUID;
 const customer={name:'مستلمة الجائزة',phone:'0933111111',address:'المزة شارع الاختبار'};
 const items=(qty=1,product=id(1))=>[{product_id:product,qty,profit:2}];
 const tagged=(it,v)=>[...it,{reward_voucher:v}];
 const quote=(it,v)=>call('Mira','select commerce_quote_order($1,$2,$3)',[c.province,c.area,JSON.stringify(tagged(it,v))]);
 const submit=(q,it,v,request=key())=>call('Mira','select commerce_submit_order($1,$2,$3,$4,$5,$6)',[request,q.revision,c.province,c.area,JSON.stringify(customer),JSON.stringify(tagged(it,v))]);
 const issue=async(kind,value,terms={})=>{
  const campaign=await call('admin','select admin_reward_wheel_create($1)',[JSON.stringify({operation:key(),title:kind,starts_at:new Date(Date.now()-3600000).toISOString(),ends_at:new Date(Date.now()+86400000).toISOString(),condition:'orders',threshold:1,spins_per_member:1,prizes:[{kind,label:kind,value,quantity:10,terms:{valid_days:30,channels:kind==='product_delivery'||kind==='product_credit'?['personal']:['personal','customer'],...terms}}]})]);
  await call('admin','select admin_reward_wheel_set_state($1,$2)',[campaign,'active']);
  const before=await call('Mira','select marketer_reward_wheel()');
  assert.deepEqual([before.progress,before.spins],[0,0],'the pre-activation order cannot earn a voucher');
  await c.sell('Mira',key());
  const state=await call('Mira','select marketer_reward_wheel()');
  assert.deepEqual([state.progress,state.spins],[1,1]);
  const result=await call('Mira','select marketer_spin_reward_wheel($1,$2)',[campaign,state.next_request]);
  const replay=await call('Mira','select marketer_spin_reward_wheel($1,$2)',[campaign,state.next_request]);assert.deepEqual(replay.draw,result.draw);
  await call('admin','select admin_reward_wheel_set_state($1,$2)',[campaign,'closed']);return result.draw.id;
 };
 try{
  await raw('insert into subscription_owners(user_id) values($1)',[who('admin').uid]);
  await c.sell('Mira',key());
  const v=await issue('product_amount',40,{min_unit:100});
  const it=items(3), q=await quote(it,v), o=await submit(q,it,v);
  await c.deliver(o);
  const claim=await c.openEx(o);
  assert.equal(claim.quote.paid,72);
  await assert.rejects(c.openEx(o),/القسيمة/);
  await c.finish(await c.assign(await c.approve(claim)));
  const ctx=await call('admin','select order_return_context($1)',[o]);
  assert.equal(ctx.items[0].remaining_qty,2);
  const ret=await call('admin','select order_return_preview($1,$2)',[o,JSON.stringify([{item_id:claim.item_id,qty:1}])]);
  assert.equal(ret.refund,112);
  const second=await c.openEx(o);
  assert.equal(second.quote.paid,112);
 }finally{await c.db.close()}
});

test('Exchange notice | exact FCM tag, restricted projection, active assignment and two independent captains',async()=>{
 const {seedAccount,userId}=require('./database-fixture.cjs');
 const c=await exchangeShop('exnotice');
 try {
  c.emails.cap2='second-courier@test';
  await c.db.exec('reset role');
  await seedAccount(c.db,c.emails.cap2);
  await c.raw('insert into public.captains(id,name,email,warehouse_id,auth_user_id,active) values($1,$2,$2,$3,$4,true)',
    [id(85),c.emails.cap2,id(3),userId(c.emails.cap2)]);
  await c.raw("insert into public.push_config(key,value) values ('fn_url','https://push.example.test'),('push_secret','fixture') on conflict(key) do update set value=excluded.value");
  await c.raw(`insert into public.native_push_devices(installation_id,app_scope,secret_hash,fcm_token,user_id,captain_id,binding_id,enabled)
    values($1,'captain',repeat('a',64),'demo',$2,$3,$4,true)`,[id(811),c.who('cap1').uid,id(2),id(812)]);
  const task=await c.assign(await c.approve(await c.openEx(await c.sell('Mira',id(32),2))));
  const [notice]=await c.raw("select id,order_id,captain_id from public.notifications where exchange_id=$1",[task.id]);
  assert.equal(notice.captain_id,id(2));
  assert.equal(notice.order_id,null);
  const [push]=await c.raw("select payload from net.calls where payload->>'tag'=$1",['exchange:'+task.id+':'+notice.id]);
  assert.equal(push.payload.captain_id,id(2));
  assert.equal(push.payload.url,'/captain.html');
  const read=(who,n=notice.id,x=task.id)=>c.call(who,'select public.captain_exchange_notice($1,$2)',[n,x]);
  const [assigned]=await c.rpc('cap1','list');
  assert.deepEqual(await read('cap1'),assigned);
  for(const other of ['cap2','Mira','admin'])assert.equal(await read(other),null);
  assert.equal(await read('cap1',id(855)),null);
  assert.equal(await read('cap1',notice.id,id(855)),null);
  await c.db.exec('reset role;set role anon');
  await assert.rejects(c.one('select public.captain_exchange_notice($1,$2)',[notice.id,task.id]),/permission denied/);
  await c.raw('update naturecare_private.exchanges set captain_id=$1 where id=$2',[id(85),task.id]);
  assert.equal(await read('cap1'),null);
  assert.equal(await read('cap2'),null,'new assignee cannot use the old account’s notice');
  await c.raw('update naturecare_private.exchanges set captain_id=$1 where id=$2',[id(2),task.id]);
  const held=await c.step('cap1','pickup',assigned);
  assert.equal((await read('cap1')).revision,held.revision);
  await c.finish(held);
  assert.equal(await read('cap1'),null);
 } finally {await c.db.close();}
});

test('availability | v2 peer claim beats an exchange, private sale and unrelated transfer',async()=>{
 const c=await exchangeShop('expeer');
 try{
  const {raw,call}=c;
  const prev=await c.sell('Mira',id(301),1), sku=id(4), wh=id(3);
  await raw('update commerce_settings set direct_supply_provinces=array[$1::uuid] where id',[c.province]);
  await raw("insert into warehouses(id,name,province_id) values($1,'Other',$2)",[id(501),c.province]);
  await raw("insert into captains(id,name,phone,warehouse_id,delivery_fee,active) values($1,'Second','0944334444',$2,0,true)",[id(502),id(501)]);
  await c.as('admin');
  const area=await c.save('area',null,{name:'Malki',province_id:c.province,delivery_fee:7});
  await call('admin','select save_captain_areas($1,$2,$3)',[id(502),[area],[]]);
  await raw('update stock set qty=1 where warehouse_id=$1 and product_id=$2',[wh,sku]);
  const line={product_id:sku,qty:1,profit:0};
  const q=await call('Mira','select commerce_quote_order_v2($1,$2,$3,$4)',[c.province,area,JSON.stringify([line]),'{}']);
  const send=wait=>call('Mira','select commerce_submit_order_v2($1,$2,$3,$4,$5,$6,$7)',
    [id(302),q.revision,c.province,area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),JSON.stringify([{...line,wait}]),'{}']);
  await assert.rejects(send(null),e=>e.hint==='availability');
  await send({area_id:area,province_id:c.province,qty:1});
  assert.equal((await raw('select naturecare_private.exchange_free($1,$2) n',[wh,sku]))[0].n,0);
  await assert.rejects((async()=>c.assign(await c.approve(await c.openEx(prev))))(),/مت[او]|مخزون|كاف|الكمية|متوف/);
  await assert.rejects(call('cap1','select captain_sale_submit($1,$2,null)',[id(311),JSON.stringify([line])]),/المتاح/);
  assert.equal(Number((await raw('select naturecare_private.warehouse_net($1,$2) n',[wh,sku]))[0].n),0);
  await call('admin','select transfer_stock($1,$2,$3,1,null)',[wh,id(501),sku]);
  assert.equal(await c.count("select count(*) n from order_supply_claims where status='open'"),0);
 }finally{await c.db.close()}
});
