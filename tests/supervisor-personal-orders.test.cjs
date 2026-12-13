const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {company,id}=require('./goals-fixture.cjs');
const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');

test('Same seller RPCs for personal sales, scoped by the real supervisor and the origin team',async t=>{
 const db=new (await import('@electric-sql/pglite')).PGlite();
 t.after(()=>db.close());
 const c=await company('psale',db,{availability:true,beforeMigration:async file=>{
  if(file.endsWith('_peer_delivery_proofs.sql'))await installPeerStorageFixture(db);
 }});
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 const {call,raw,count}=c;
 const me=c.who('sup').uid;
 const place=async(key,qty=1,role='sup',area=c.area)=>{
  const items=JSON.stringify([{product_id:id(1),qty,profit:2}]);
  const q=await call(role,'select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,area,items]);
  return call(role,'select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',
   [id(key),q.revision,c.province,area,JSON.stringify({name:'Sam'+key,phone:'09331110'+key,address:'Mazza test'}),items]);
 };
 const history=(actor='sup')=>call(actor,'select marketer_order_history(null,null)');
 const live=async(actor='sup')=>(await call(actor,'select marketer_live_orders()')).orders;
 const edit=(actor,oid,key=36,status='assigned')=>call(actor,'select marketer_edit_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [id(key),oid,status,JSON.stringify([{product_id:id(1),qty:2}]),JSON.stringify({name:'Sami',address:'Mazza 22',phone:'0933111133'})]);
 const cancel=(actor,oid,key=37)=>call(actor,'select marketer_cancel_order($1,$2,$3,$4)',[id(key),oid,'assigned','تراجع الزبون']);
 const memberOrder=await c.place('Mira',id(31),[{product_id:id(1),qty:1,profit:2}]);
 const otherOrder=await place(32,1,'supB');
 const own=await place(33);

 await t.test('Today, history, tracking, customer details and repeat use only her sales',async()=>{
  assert.equal(await count('select count(*) n from marketer_memberships where auth_user_id=$1',[me]),0);
  assert.equal(await count(`select count(*) n from orders where seller_auth_id=$1 and seller_role='supervisor'
    and membership_id is null and origin_team_id=$2 and (created_at at time zone 'Asia/Damascus')::date=
    (now() at time zone 'Asia/Damascus')::date`,[me,c.teams.A]),1);
  const h=await history();
  assert.deepEqual(h.map(o=>o.id),[own]);
  assert.equal(h[0].customer_name,'Sam33');
  assert.equal(h[0].items[0].unit_price,102);
  assert.deepEqual(await call('sup','select marketer_order_history($1,$2)',[h[0].created_at,h[0].id]),[]);
  assert.deepEqual((await history('Mira')).map(o=>o.id),[memberOrder]);
  assert.deepEqual((await history('supB')).map(o=>o.id),[otherOrder]);
  // Older servers only expose single-page history and one follow-up per order.
  // With the batched readers installed, keep exactly the same owner boundary.
  const batched=await raw("select to_regprocedure('public.marketer_order_window(timestamptz,uuid)') is not null as enabled");
  if(batched[0].enabled){
   const window=actor=>call(actor,'select marketer_order_window(null,null)');
   const cards=actor=>call(actor,'select marketer_card_followups($1::uuid[])',[[own,otherOrder,memberOrder]]);
   for(const [actor,oid] of [['sup',own],['supB',otherOrder],['Mira',memberOrder]]){
    assert.deepEqual(await window(actor),{rows:await history(actor),has_more:false});
    assert.deepEqual(await cards(actor),{[oid]:null});
   }
   await assert.rejects(window('manager'),/يتطلب عضوية/);
   await assert.rejects(cards('manager'),/يتطلب عضوية/);
   // Same timestamp on both sides of the cursor. A colleague's earlier orders
   // must neither be returned nor keep the supervisor's last page open.
   await raw('begin');
   try{
    await raw("select set_config('naturecare.seller',$1,true)",[JSON.stringify({role:'supervisor',auth:me,team:c.teams.A})]);
    await raw(`insert into public.orders overriding user value
     select (jsonb_populate_record(o,jsonb_build_object('id',gen_random_uuid()))).*
       from public.orders o cross join generate_series(1,300) where o.id=$1`,[own]);
    const expected=await raw('select id from orders where seller_auth_id=$1 order by created_at desc,id desc',[me]);
    assert.equal(expected.length,301);
    let cursor=[null,null];
    const seen=[];
    for(const n of [300,1]){
     const page=await call('sup','select marketer_order_window($1,$2)',cursor);
     assert.equal(page.rows.length,n);
     assert.equal(page.has_more,n===300);
     const last=page.rows.at(-1);
     cursor=[last.created_at,last.id];
     seen.push(...page.rows.map(o=>o.id));
    }
    assert.deepEqual(seen,expected.map(o=>o.id));
    assert.deepEqual((await window('supB')).rows.map(o=>o.id),[otherOrder]);
    assert.deepEqual((await window('Mira')).rows.map(o=>o.id),[memberOrder]);
   }finally{await db.exec('rollback');}
  }
  assert.deepEqual((await call('sup','select commerce_my_orders()')).map(o=>o.id),[own]);
  assert.deepEqual(await call('sup','select marketer_order_stock_holds()'),{});
  const active=await live();
  assert.deepEqual(active.map(o=>[o.id,o.profit]),[[own,2]]);
  assert.ok(!JSON.stringify(active).includes('Sam33'));
  assert.equal((await call('sup','select marketer_repeat_order($1)',[own])).customer.name,'Sam33');
  assert.equal((await call('sup','select commerce_my_order_events($1)',[own]))[0].kind,'created');
  assert.ok((await call('sup','select marketer_order_revisions($1)',[own])).revision!=null);
  assert.equal(await call('sup','select marketer_order_followup($1)',[own]),null);
  for(const [actor,oid] of [['sup',memberOrder],['sup',otherOrder],['supB',own],['Mira',own]]){
   for(const name of ['marketer_repeat_order','marketer_order_revisions','marketer_order_followup','commerce_my_order_events'])
    await assert.rejects(call(actor,'select '+name+'($1)',[oid]),/الطلب غير/);
   await assert.rejects(edit(actor,oid),/الطلب غير/);
   await assert.rejects(cancel(actor,oid),/الطلب غير/);
  }
  await assert.rejects(history('manager'),/يتطلب عضوية/);
 });

 await t.test('Edit and cancel use the stored price, respect status and are replay-safe',async()=>{
  await assert.rejects(edit('sup',own,35,'new'),{code:'NC409'});
  const changed=await edit('sup',own);
  assert.equal(changed.total,211);
  assert.deepEqual(await edit('sup',own),changed);
  const revised=(await history()).find(o=>o.id===own);
  assert.equal(revised.customer_name,'Sami');
  assert.equal(revised.items[0].qty,2);
  assert.equal(revised.items[0].unit_price,102);
  const cancelled=await cancel('sup',own);
  assert.equal(cancelled.status,'cancelled');
  assert.deepEqual(await cancel('sup',own),cancelled);
  const events=await call('sup','select commerce_my_order_events($1)',[own]);
  assert.equal(await count("select count(*) n from order_events where order_id=$1 and (note like 'عدّلت المشرفة الطلب%' or note like 'ألغت المشرفة الطلب%')",[own]),2);
  assert.equal(events.filter(x=>x.kind==='edit').length,1);
  assert.equal(events.filter(x=>x.kind==='marketer_cancel').length,1);
  await assert.rejects(edit('sup',own,38),{code:'NC409'});
 });

 await t.test('A missed call opens one private contact task, repeat confirmation is harmless',async()=>{
  const oid=await place(39);
  await call('cap1',"select set_order_status($1,'no_answer',null)",[oid]);
  const [task]=await raw('select id from naturecare_private.marketer_followups where order_id=$1 and closed_at is null',[oid]);
  assert.ok(task);
  const activity=actor=>call(actor,'select marketer_activity()');
  assert.equal((await activity('sup')).followups[0].id,task.id);
  assert.equal((await activity('supB')).followups.length,0);
  assert.equal((await activity('Mira')).followups.length,0);
  assert.equal(await count("select count(*) n from naturecare_private.leader_notices where user_id=$1 and order_id=$2 and body like '%لم يردّ%'",[me,oid]),1);
  const confirm=actor=>call(actor,'select marketer_confirm_customer($1,$2)',[oid,task.id]);
  await assert.rejects(confirm('supB'),/الطلب غير/);
  await assert.rejects(confirm('Mira'),/الطلب غير/);
  await confirm('sup');await confirm('sup');
  assert.equal((await activity('sup')).followups.length,0);
  assert.equal(await count("select count(*) n from notifications where order_id=$1 and title like 'أكّد الزبون%' and captain_id=$2",[oid,id(2)]),1);
  await assert.rejects(cancel('sup',oid,40),{code:'NC409'});
 });

 await t.test('The captain’s postponed delivery reaches her inbox once, including a shared note',async()=>{
  const oid=await place(49);
  await call('cap1',"select set_order_status($1,'in_delivery',null)",[oid]);
  const postpone=()=>call('cap1',`select captain_postpone_order($1,'customer_request',null,$2,
   now()+interval '2 days',now()+interval '2 days 3 hours',now()+interval '1 day',true,$3)`,[oid,'الزبون مسافر',id(50)]);
  await postpone();await postpone();
  const updates=async actor=>(await call(actor,'select marketer_activity()')).notices.filter(n=>n.order_id===oid&&n.body.includes('الزبون مسافر'));
  assert.equal((await updates('sup')).length,1);
  assert.equal((await updates('supB')).length,0);
  const followup=await call('sup','select marketer_order_followup($1)',[oid]);
  assert.equal(followup.confirmed,true);
  assert.equal(followup.shared_note,'الزبون مسافر');
 });

 await t.test('Partial return and exchange reconcile the same frozen sale without a membership or supervisor commission',async()=>{
  const oid=await place(41,3);
  await c.deliver(oid);
  const sellerBalance=()=>count("select sum(amount) n from naturecare_private.ledger_entries where order_id=$1 and role='supervisor_sale' and user_id=$2",[oid,me]);
  const points=()=>count('select points n from naturecare_private.supervisor_point_rows($1) where order_id=$2',[me,oid]);
  assert.equal(await sellerBalance(),6);
  assert.equal(await points(),15);
  const rpc=(actor,action,data={})=>call(actor,'select exchange_api($1,$2::jsonb)',[action,JSON.stringify({
    role:actor==='admin'?'admin':actor==='cap1'?'captain':'marketer',...data})]);
  const step=(actor,action,x,data={})=>rpc(actor,action,{id:x.id,revision:x.revision,request_id:randomUUID(),note:'test action',...data});
  const context=actor=>rpc(actor,'context',{order_id:oid});
  await assert.rejects(context('supB'),/الطلب غير متاح/);
  await assert.rejects(context('Mira'),/الطلب غير متاح/);
  await assert.rejects(rpc('sup','context',{order_id:memberOrder}),/الطلب غير متاح/);
  await assert.rejects(rpc('sup','context',{order_id:oid,role:'admin'}),/صلاحية/);
  const item=(await context('sup')).items[0];
  const ctx=await call('admin','select order_return_context($1)',[oid]);
  await call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',
   [id(42),oid,ctx.revision,JSON.stringify([{item_id:item.item_id,qty:1}]),'internal test note']);
  const receipt=(await history()).find(x=>x.id===oid).returns[0];
  assert.equal(receipt.profit,2);
  assert.equal(receipt.points,5);
  assert.ok(!JSON.stringify(receipt).includes('internal'));
  assert.equal(await sellerBalance(),4);
  assert.equal(await points(),10);
  assert.equal((await context('sup')).items[0].remaining,2);
  const request_id=randomUUID(), path=me+'/'+request_id+'/'+randomUUID()+'.jpg';
  const save="insert into storage.objects values ('exchange-evidence',$1,$2) returning name";
  const evidence=[path,{size:3400,mimetype:'image/jpeg'}];
  await assert.rejects(call('supB',save,evidence));
  assert.equal(await call('sup',save,evidence),path);
  const input={order_id:oid,item_id:item.item_id,reason:'entry',solution:'other',replacement_id:id(4),
    qty:1,agreed:51,note:'originally ordered oil',request_id,photos:[path]};
  await assert.rejects(rpc('sup','preview',{...input,qty:3}));
  const quote=await rpc('sup','preview',input);
  assert.equal(quote.customer_delta,-51);
  assert.equal(quote.profit_delta,-1);
  const send=()=>rpc('sup','submit',{...input,customer_delta:quote.customer_delta,profit_delta:quote.profit_delta});
  const x=await send();
  assert.equal((await send()).id,x.id);
  assert.deepEqual(await rpc('supB','list'),[]);
  assert.equal((await rpc('sup','list'))[0].id,x.id);
  for(const [actor,expected] of [['sup',1],['admin',1],['supB',0],['Mira',0],['cap1',0]])
   assert.equal(await call(actor,'select count(*)::int from storage.objects where name=$1',[path]),expected);
  const offered=await step('admin','offer',x,{solution:'other',replacement_id:id(4),agreed:51,customer_delta:-51,profit_delta:-1,
    customer_confirmed:true,fee:7,marketer_fee:3});
  await assert.rejects(step('supB','accept',offered),/الطلب غير متاح/);
  const accepted=await step('sup','accept',offered);
  const assigned=await step('admin','assign',accepted,{captain_id:id(2),funded:true});
  const picked=await step('cap1','pickup',assigned);
  const finish=()=>step('cap1','complete',picked,{delivered:true,amount:-51,request_id:id(43)});
  await finish();await finish();
  assert.equal(await sellerBalance(),0);
  assert.equal(await points(),15);
  assert.equal(await count('select count(*) n from naturecare_private.exchange_receipts where order_id=$1',[oid]),1);
  assert.equal(await count("select count(*) n from naturecare_private.ledger_entries where order_id=$1 and role in ('marketer','team_deputy','supervisor')",[oid]),0);
  assert.equal(await count('select count(*) n from naturecare_private.marketer_point_lots where order_id=$1',[oid]),0);
  assert.equal((await live()).find(o=>o.id===oid).profit,3);
 });

 await t.test('Captain additions use the supervisor’s admin price, cap and private saved profit',async()=>{
  const oid=await place(44);
  const add=order=>call('cap1','select captain_edit_order($1,$2::jsonb,null)',[order,
   JSON.stringify([{product_id:id(1),qty:1},{product_id:id(4),qty:1}])]);
  const result=await add(oid);
  assert.ok(result.request);
  assert.equal(await count("select count(*) n from naturecare_private.leader_notices where user_id=$1 and order_id=$2 and body like '%تسعير%'",[me,oid]),1);
  const requests=role=>call(role,'select marketer_order_edit_requests()');
  assert.deepEqual(await requests('Mira'),[]);
  assert.deepEqual(await requests('supB'),[]);
  const [pending]=await requests('sup');
  assert.equal(pending.id,result.request);
  assert.equal(pending.items[0].price,50);
  assert.equal(pending.items[0].max_profit,10);
  assert.ok(JSON.stringify(await call('admin','select admin_attention()')).includes(result.request));
  const decide=(actor,amount=4)=>call(actor,'select marketer_decide_order_edit($1,true,$2::jsonb,null,true)',
    [result.request,JSON.stringify({[id(4)]:amount})]);
  await assert.rejects(decide('supB'),/الطلب غير موجود/);
  await assert.rejects(decide('Mira'),/الطلب غير موجود/);
  await assert.rejects(decide('sup',11));
  assert.equal((await decide('sup')).status,'approved');
  assert.equal((await call('sup','select marketer_profit_preferences()'))[id(4)],4);
  assert.equal((await call('supB','select marketer_profit_preferences()'))[id(4)],undefined);
  const next=await place(45);
  assert.equal((await add(next)).request,null);
  assert.equal(await count(`select count(*) n from order_price_snapshots s join order_items i on i.id=s.item_id
   where i.order_id in ($1,$2) and i.product_id=$3 and i.unit_price=54 and s.seller_auth_id=$4
    and s.seller_role='supervisor' and s.team_id=$5 and s.membership_id is null
    and s.team_deputy_auth_id is null and s.supervisor_auth_id is null`,[oid,next,id(4),me,c.teams.A]),2);
 });

 await t.test('Only the seller can see the shipment number and read the private receipt',async()=>{
  const zone=await call('admin','select commerce_save($1,null,$2::jsonb)',['area',JSON.stringify({name:'Qudsaya',province_id:c.province,delivery_fee:15})]);
  const carrier=await call('admin','select admin_save_shipping_company(null,$1::jsonb)',[JSON.stringify({name:'Zajil',tracking_url:'https://zajil.example/t/{waybill}',remit_days:5,cod_fee_percent:2,return_loss_bearer:'captain'})]);
  await call('admin','select admin_set_fulfillment($1,$2,$3,$4,$5,$6,$7)',[null,[zone],'shipping',carrier,id(2),15,3]);
  const oid=await place(46,1,'sup',zone),rid=randomUUID();
  await call('cap1','select shipping_contact($1,$2,null,true,true)',[oid,'confirmed']);
  const path=oid+'/'+rid;
  await raw(`insert into naturecare_private.shipping_receipts(id,order_id,actor_id,request_id,object_name,file_name,mime_type,size_bytes,kind,confirmed_at)
   values($1,$2,$3,$4,$5,'notice.jpg','image/jpeg',1000,'handoff',now())`,[rid,oid,c.who('cap1').uid,randomUUID(),path]);
  await call('cap1','select shipping_handoff($1,$2,$3,null)',[oid,'ZJ-7001',rid]);
  assert.equal((await call('sup','select marketer_shipping_orders()'))[0].waybill_no,'ZJ-7001');
  assert.equal((await call('sup','select marketer_shipping_notice($1)',[oid])).receipts[0].path,path);
  assert.equal(await call('sup','select shipping_receipt_storage_access($1,false)',[path]),true);
  assert.equal(await call('sup','select shipping_receipt_storage_access($1,true)',[path]),false);
  for(const actor of ['Mira','supB']){
   assert.deepEqual(await call(actor,'select marketer_shipping_orders()'),[]);
   await assert.rejects(call(actor,'select marketer_shipping_notice($1)',[oid]),/غير مسموح/);
   assert.equal(await call(actor,'select shipping_receipt_storage_access($1,false)',[path]),false);
  }
 });
 await t.test('Reassigning the origin team cannot transfer customer access or replay old successful actions',async()=>{
  await raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[me,c.teams.B]);
  await raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[c.who('supB').uid,c.teams.A]);
  assert.deepEqual(await history(),[]);
  assert.deepEqual(await history('supB'),[]);
  assert.deepEqual(await live(),[]);
  assert.deepEqual(await call('sup','select marketer_shipping_orders()'),[]);
  await assert.rejects(edit('sup',own),/الطلب غير متاح/);
  await assert.rejects(cancel('sup',own),/الطلب غير متاح/);
  await assert.rejects(call('supB','select marketer_repeat_order($1)',[own]),/الطلب غير/);
  await assert.rejects(call('sup','select marketer_repeat_order($1)',[otherOrder]),/الطلب غير/);
 });
});
