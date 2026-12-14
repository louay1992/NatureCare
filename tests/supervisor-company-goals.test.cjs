// The shared Plus programme reads real orders, exchanges, retained quantities,
// point snapshots and awards. A supervisor competes as herself and can still
// host a different team challenge without participating in it.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {randomUUID}=require('node:crypto');
const {company,id}=require('./goals-fixture.cjs');
const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');

test('company goals | the supervisor competes on her own primary-team sales',async t=>{
 const db=new (await import('@electric-sql/pglite')).PGlite();
 t.after(()=>db.close());
 const early=id(21000),closed=id(21001),rose=id(1),oil=id(4),collection=id(21400),prize=id(21500);
 const c=await company('cgoal',db,{availability:true,beforeMigration:async file=>{
  if(file.endsWith('_peer_delivery_proofs.sql'))await installPeerStorageFixture(db);
  if(file.endsWith('_supervisor_company_goal_progress.sql')){
   await db.query(`insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric)
    values($1,'هدف سابق','منتج',12,now()-interval '2 days',now()+interval '2 days',true,'units'),
          ($2,'هدف انتهى','منتج',1,now()-interval '3 days',now()-interval '1 day',true,'units')`,[early,closed]);
  }
 }});
 const {call,raw,count,who}=c,me=who('sup').uid;
 let seq=22000;
 const key=()=>id(seq++);
 const programme=(actor='sup')=>call(actor,'select marketer_programme()');
 const refresh=(actor='sup')=>call(actor,'select marketer_club_refresh()');
 const lookup=(doc,goal)=>doc.goals.find(x=>x.id===goal);
 const goal=async(metric,extra={})=>{
  const gid=key();
  await raw(`insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric,
   minimum_contribution,team_id,product_id,collection_id,reward_id,voucher_kind,voucher_value,voucher_cap,voucher_days,max_winners)
   values($1,$2,'جائزة',$3,now()+$4::interval,now()+$5::interval,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,[
   gid,metric,extra.target??1,extra.start??'-1 day',extra.end??'1 day',extra.active??true,metric,
   extra.minimum??1,extra.team??null,extra.product??null,extra.collection??null,extra.prize??null,
   extra.kind??null,extra.kind?10:null,extra.kind==='percent'?100:null,extra.kind?10:null,extra.limit??null]);
  return gid;
 };
 const sell=async(sku,qty=1,phone='0933111111',role='sup',delivered=true)=>{
  const items=JSON.stringify([{product_id:sku,qty,profit:2}]);
  const q=await call(role,'select supervisor_quote_sale($1,$2,$3)',[c.province,c.area,items]);
  const o=await call(role,'select supervisor_submit_sale($1,$2,$3,$4,$5,$6)',
   [key(),q.revision,c.province,c.area,JSON.stringify({name:'Sam',phone,address:'Mazza test'}),items]);
  if(delivered)await c.deliver(o);
  return o;
 };
 await c.marketer('Mira',key(),key(),'Mira','0900000401',c.teams.A,'sup');
 await raw("insert into product_collections(id,name) values($1,'Care set')",[collection]);
 await raw('insert into product_collection_items(collection_id,product_id) values($1,$2)',[collection,rose]);
 await raw("insert into marketer_rewards(id,name,kind,points,quantity,active,company_cost) values($1,'هدية','gift',5,9,true,23)",[prize]);
 const teamA=await goal('orders',{team:c.teams.A,prize}),teamB=await goal('orders',{team:c.teams.B});
 const hidden=[teamB,await goal('units',{active:false}),await goal('orders',{start:'1 day',end:'2 days'}),
  await goal('units',{start:'-30 days',end:'-15 days'})];
 const recent=await goal('units',{start:'-3 days',end:'0 seconds'});
 await t.test('both read paths include old and new goals, active scope and the fourteen-day grace period',async()=>{
  for(const doc of [await programme(),await refresh()]){
   assert.deepEqual(doc.goals.map(x=>x.id).sort(),[early,teamA,recent].sort());
   assert.equal(doc.goals.every(x=>x.seller_role==='supervisor'&&x.progress===0),true);
   assert.equal(lookup(doc,teamA).prize.id,prize);
   assert.equal(lookup(doc,teamA).prize.revision,(await raw(
    'select naturecare_private.club_reward_revision(r) revision from public.marketer_rewards r where r.id=$1',[prize]))[0].revision);
   assert.ok(!JSON.stringify(doc.goals).includes('company_cost'));
   assert.deepEqual([doc.voucher_schema,doc.vouchers,doc.voucher_orders],[1,[],[]]);
   assert.equal(doc.goals.some(x=>hidden.includes(x.id)),false);
  }
  assert.ok(lookup(await programme('Mira'),closed), 'existing members keep their grace period');
  assert.equal((await raw('select naturecare_private.supervisor_goal_progress($1,$2) p',[closed,me]))[0].p,null);
  assert.equal((await raw('select naturecare_private.supervisor_goal_qualified($1,$2) ok',[closed,me]))[0].ok,false);
  await assert.rejects(call('sup','select activated_at from naturecare_private.supervisor_goal_rollout'),/permission denied/);
  assert.equal((await programme('Mira')).goals.some(x=>'seller_role' in x),false);
  assert.equal(lookup(await programme('supB'),teamA),undefined);
  assert.equal(lookup(await programme('supB'),teamB).progress,0);
  assert.equal(await count('select count(*) n from marketer_memberships where auth_user_id=$1',[me]),0);
  for(const role of ['manager','cap1','deputy'])await assert.rejects(refresh(role));
  await assert.rejects(call('Mira','select naturecare_private.supervisor_goal_progress($1,$2)',[teamA,me]),/permission denied/);
 });

 // Pre-window history is a baseline for improvement. It never counts as a
 // qualifying sale. A teammate and another supervisor share the customer phone.
 await sell(oil,1,'0933000001');
 const metrics=['units','orders','repeat','variety','improvement','team_orders','points'];
 const goals={};
 for(const m of metrics)goals[m]=await goal(m,{start:'0 seconds',team:c.teams.A,minimum:m==='team_orders'?3:1});
 const set=await goal('units',{collection,start:'0 seconds'}),oils=await goal('units',{product:oil,start:'0 seconds'});
 const read=async()=>{const doc=await programme();return metrics.map(m=>lookup(doc,goals[m]).progress)};
 await c.sell('Mira',key(),4);
 await sell(rose,4,'0933111111','supB');
 await sell(rose,9,'0933111111','sup',false);
 await t.test('another seller, an unfulfilled order and old activity do not advance her seven metrics',async()=>{
  assert.deepEqual(await read(),[0,0,0,0,0,0,0]);
  assert.equal(lookup(await programme('Mira'),goals.units).progress,4);
  assert.equal(lookup(await programme(),early).progress,1);
 });

 const original=await sell(rose,3),second=await sell(oil,2);
 await t.test('units, orders, repeat, variety, improvement, team_orders and points use her own retained sales',async()=>{
  assert.deepEqual(await read(),[5,2,1,2,1,2,35]);
  const doc=await programme(),team=lookup(doc,goals.team_orders);
  assert.deepEqual([team.contribution,team.eligible],[2,false]);
  assert.deepEqual([lookup(doc,set).progress,lookup(doc,oils).progress],[3,2]);
  const [qualified]=await raw(`select naturecare_private.supervisor_goal_qualified($1,$3) ordinary,
   naturecare_private.supervisor_goal_qualified($2,$3) minimum,
   naturecare_private.supervisor_goal_progress($4,$3) outside`,[goals.orders,goals.team_orders,me,teamB]);
  assert.deepEqual(qualified,{ordinary:true,minimum:false,outside:null});
 });

 await t.test('partial return, completed exchange and full return correct the effective products and points',async()=>{
  const ex=(role,action,data)=>call(role,'select exchange_api($1,$2::jsonb)',[action,JSON.stringify({
    role:role==='admin'?'admin':role==='cap1'?'captain':'marketer',...data})]);
  const step=(role,action,x,data={})=>ex(role,action,{id:x.id,revision:x.revision,request_id:randomUUID(),note:'test',...data});
  const item=(await ex('sup','context',{order_id:original})).items[0];
  const ctx=await call('admin','select order_return_context($1)',[original]);
  await call('admin','select order_return_submit($1,$2,$3,$4,$5,true)',
   [key(),original,ctx.revision,JSON.stringify([{item_id:item.item_id,qty:1}]),'إرجاع قطعة']);
  assert.deepEqual(await read(),[4,2,1,2,1,2,30]);
  const request_id=randomUUID(),path=me+'/'+request_id+'/'+randomUUID()+'.jpg';
  await call('sup',"insert into storage.objects values ('exchange-evidence',$1,$2) returning name",[path,{size:3400,mimetype:'image/jpeg'}]);
  const input={order_id:original,item_id:item.item_id,reason:'entry',solution:'other',replacement_id:oil,
    qty:1,agreed:51,note:'originally ordered oil',request_id,photos:[path]};
  const q=await ex('sup','preview',input);
  const x=await ex('sup','submit',{...input,customer_delta:q.customer_delta,profit_delta:q.profit_delta});
  const offered=await step('admin','offer',x,{solution:'other',replacement_id:oil,agreed:51,customer_delta:-51,profit_delta:-1,
    customer_confirmed:true,fee:7,marketer_fee:3});
  const accepted=await step('sup','accept',offered);
  const assigned=await step('admin','assign',accepted,{captain_id:id(2),funded:true});
  await step('cap1','complete',await step('cap1','pickup',assigned),{delivered:true,amount:-51});
  assert.deepEqual(await read(),[4,2,1,2,1,2,35]);
  const doc=await programme();
  assert.deepEqual([lookup(doc,set).progress,lookup(doc,oils).progress],[1,3]);
  await c.giveBack(second);
  assert.deepEqual(await read(),[2,1,0,2,0,1,15]);
 });

 await t.test('the SKU sold counts for its own goal, and a discount is excluded on the same terms as the marketer',async()=>{
  const family=await call('admin','select admin_save_product_options($1,$2)',[rose,JSON.stringify({
    option_name:'اللون',options:[{id:rose,value:'أحمر'},{value:'وردي'}]})]);
  const pink=family.options[1].id;
  await raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,50)',[id(3),pink]);
  const sku=await goal('units',{product:pink}),other=await goal('units',{product:rose,start:'0 seconds'});
  await sell(pink,2);
  await c.sell('Mira',key(),2,pink);
  const offer=await call('admin','select admin_save_offer(null,$1)',[JSON.stringify({title:'خصم',scope:'products',
   product_ids:[rose],discount_type:'percent',discount_value:10,active:true})]);
  await sell(pink,3);
  await c.sell('Mira',key(),3,pink);
  for(const actor of ['sup','Mira']){
   const doc=await programme(actor);
   assert.deepEqual([lookup(doc,sku).progress,lookup(doc,other).progress],[2,0]);
  }
  await raw('update product_offers set active=false where id=$1',[offer.id]);
 });

 await t.test('the cap is independent of contribution, and earlier winners keep their voucher with the correct seller role',async()=>{
  const first=await goal('orders',{kind:'fixed',limit:1});
  const marketer=await refresh('Mira');
  const mv=marketer.vouchers.find(x=>x.goal_id===first);
  assert.ok(mv);
  assert.equal('seller_role' in mv,false);
  const next=await goal('orders',{kind:'percent',limit:1});
  assert.equal((await programme()).vouchers.length,0,'a read cannot issue the voucher');
  const doc=await refresh(),soldOut=lookup(doc,first),winner=lookup(doc,next);
  assert.deepEqual([soldOut.eligible,soldOut.winner_available,winner.winner_available],[true,false,true]);
  assert.deepEqual(doc.vouchers.map(v=>[v.goal_id,v.seller_role]),[[next,'supervisor']]);
  assert.equal((await refresh('Mira')).vouchers.some(v=>v.goal_id===next),false);
  const newOrder=await sell(oil);
  await c.sell('Mira',key(),2,oil);
  const latest=await programme();
  assert.deepEqual(latest.voucher_orders.map(v=>[v.id,Number(v.base)]),[[newOrder,50]]);
  assert.ok(!JSON.stringify(latest.vouchers).includes(me));
  assert.equal(lookup(latest,next).winner_available,true);
  assert.deepEqual((await programme('supB')).vouchers,[]);
 });

 await t.test('her separate team challenge counts the member only and cannot enrol its sponsor',async()=>{
  await call('admin','select admin_goal_settings_save($1)',[JSON.stringify({team_challenges_enabled:true,challenge_funding_enabled:true,
    challenge_close_policy:'at_end',challenge_value_basis:'company_price',challenge_settle_hours:24})]);
  await call('admin',"select earnings_admin_adjust($1,$2,'reward',100000,'رصيد للاختبار')",[key(),me]);
  const challenge=key();
  await call('sup','select team_challenge_save($1,$2)',[challenge,JSON.stringify({title:'خمسة طلبات',metric:'orders',target:5,prize:1000,
    starts_at:new Date(Date.now()+60000).toISOString(),ends_at:new Date(Date.now()+48*3600000).toISOString()})]);
  await call('sup','select team_challenge_publish($1)',[challenge]);
  await assert.rejects(call('sup','select team_challenge_join($1)',[challenge]));
  await call('Mira','select team_challenge_join($1)',[challenge]);
  await raw("update naturecare_private.team_challenges set starts_at=now()-interval '1 hour',join_closes_at=now()+interval '23 hours' where id=$1",[challenge]);
  const before=lookup(await programme(),goals.orders).progress;
  await sell(oil);
  await c.sell('Mira',key(),1,oil);
  const team=(await call('sup','select team_challenges()')).challenges.find(x=>x.id===challenge);
  assert.deepEqual(team.rows.map(x=>[x.name,Number(x.contribution)]),[['Mira',1]]);
  assert.equal(lookup(await programme(),goals.orders).progress,before+1);
 });

 await t.test('a primary team change never credits the previous supervisor’s sales or another team’s campaign',async()=>{
  await raw('update sales_teams set supervisor_auth_id=$1 where id=$2',[me,c.teams.B]);
  await raw(`insert into naturecare_private.supervisor_profiles(user_id,primary_team_id)
    values($1,$2) on conflict (user_id) do update set primary_team_id=excluded.primary_team_id`,[me,c.teams.B]);
  const switched=await programme();
  assert.equal(lookup(switched,teamA),undefined);
  assert.equal(lookup(switched,teamB).progress,0);
  assert.equal(lookup(switched,early).progress,0);
  await sell(oil);
  assert.equal(lookup(await programme(),teamB).progress,1);
  await raw('update sales_teams set active=false where supervisor_auth_id=$1',[me]);
  await assert.rejects(programme(),/عضوية/);
  await assert.rejects(refresh(),/عضوية/);
 });
});
