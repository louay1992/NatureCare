// «أهدافي» in «مشرفة NatureCare» (review NC355-13, decision 13): her own sale is an order in which she has a share, so her
// personal goals count it from the moment she sends it, confirm it on delivery and take it back on a return, like any
// order of her team. On the real migration chain (PGlite).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const customer=JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'});

async function goals(c,role){
 await c.call('admin',"select admin_goal_settings_save('{\"personal_goals_enabled\":true}'::jsonb)");
 const day=async(offset=0)=>(await c.raw("select ((now() at time zone 'Asia/Damascus')::date+$1::int)::text d",[offset]))[0].d;
 const today=await day(),end=await day(6);
 const save=(key,metric,target)=>c.call(role,'select goal_save($1,$2::jsonb)',[key,JSON.stringify({title:'هدفي',icon:'bag',metric,target,starts_on:today,ends_on:end})]);
 const read=async key=>{const d=await c.call(role,'select goal_details($1)',[key]);
  return {confirmed:Number(d.goal.confirmed),expected:Number(d.goal.expected),rows:d.rows.map(r=>[r.order_id,r.state]),
   waiting:d.waiting.map(w=>[w.order_id,Number(w.amount)])};};
 return {save,read};
}

test('her own sale counts in her personal goals: waiting when sent, confirmed on delivery, reversed on a return (NC355-13)', async()=>{
 const c=await company('sgo');
 try{
  const g=await goals(c,'sup');
  await g.save(id(600),'orders',2);
  await g.save(id(601),'profit',40);
  const items=JSON.stringify([{product_id:id(1),qty:1,profit:10}]);
  const q=await c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,items]);
  const o=await c.call('sup','select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(5001),q.revision,c.province,c.area,customer,items]);
  assert.deepEqual(await g.read(id(600)),{confirmed:0,expected:1,rows:[],waiting:[[o,1]]},'sent: one order on its way');
  assert.deepEqual(await g.read(id(601)),{confirmed:0,expected:10,rows:[],waiting:[[o,10]]},'and its profit expected');
  await c.deliver(o);
  assert.deepEqual(await g.read(id(600)),{confirmed:1,expected:0,rows:[[o,'confirmed']],waiting:[]},'delivered: one order confirmed');
  assert.deepEqual(await g.read(id(601)),{confirmed:10,expected:0,rows:[[o,'confirmed']],waiting:[]},'and its profit');
  await c.giveBack(o);
  assert.deepEqual(await g.read(id(600)),{confirmed:0,expected:0,rows:[[o,'reversed']],waiting:[]},'returned: taken back, with its line');
  assert.deepEqual(await g.read(id(601)),{confirmed:0,expected:0,rows:[[o,'reversed']],waiting:[]},'and its profit');
 }finally{await c.db.close()}
});

test('her team deputy has a share in the orders of the team, so her goals count them as her supervisor goals do (NC355-13)', async()=>{
 const c=await company('sgd');
 try{
  await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
  await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
  const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
  await c.raw("update naturecare_private.team_deputy_terms set effective_at=now()-interval '1 second' where id=$1",[term.id]);
  const g=await goals(c,'m2');
  await g.save(id(600),'orders',2);
  await g.save(id(601),'profit',40);
  const o=await c.place('m1',id(5001),[{product_id:id(1),qty:1,profit:2}]);
  const share=Number((await c.raw('select s.team_deputy_share n from order_items i join order_price_snapshots s on s.item_id=i.id where i.order_id=$1',[o]))[0].n);
  assert.ok(share>0,'the order carries her share');
  assert.deepEqual(await g.read(id(600)),{confirmed:0,expected:1,rows:[],waiting:[[o,1]]},'sent: one order of her team on its way');
  assert.deepEqual(await g.read(id(601)),{confirmed:0,expected:share,rows:[],waiting:[[o,share]]},'and her share expected');
  await c.deliver(o);
  assert.deepEqual(await g.read(id(600)),{confirmed:1,expected:0,rows:[[o,'confirmed']],waiting:[]},'delivered: confirmed');
  assert.deepEqual(await g.read(id(601)),{confirmed:share,expected:0,rows:[[o,'confirmed']],waiting:[]},'and her share');
 }finally{await c.db.close()}
});
