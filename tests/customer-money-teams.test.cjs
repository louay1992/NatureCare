// The same customer order after its seller moves team, its team's deputy changes and new customer orders are paused
// (docs/customer-app-plan.ar.md, phase 4; study A26 and A27): she still tracks it, the captain still postpones and
// delivers it, the console still takes a return; every share goes once to the person the order's snapshot names.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const contact={recipient:{name:'أحمد',phone:'0944300001'},address:'المزة'};

test('customer money | after a team move, a deputy change and a pause, the order is served and each share is paid once',async t=>{
 const {c,codes,customer,call}=await shop(t);
 await c.call('admin',"select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1}'::jsonb)");
 await c.raw('update products set price=168000 where id=$1',[id(1)]);
 // Since 20261227000000 her published store follows a saved profit at once (published-price-follow.test.cjs).
 await c.call('Sara','select marketer_save_profit($1,$2)',[id(1),200]);
 assert.equal((await c.call('Sara','select showcase_open()')).changes.count,0);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const quote=()=>call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',['00000000-0000-4000-8000-00000000f301',(await quote()).quote.id,JSON.stringify(contact)])).order;

 await c.raw('update marketer_memberships set team_id=$2 where id=$1',[c.members.Sara,c.teams.B]);
 await c.raw('update sales_teams set deputy_id=null where id=$1',[c.teams.A]);
 await c.raw('update customer_app_settings set intake_paused=true');
 const late=await quote().catch(e=>e);
 const refused=late instanceof Error?late.message:(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',
  ['00000000-0000-4000-8000-00000000f302',late.quote.id,JSON.stringify(contact)])).status;
 assert.match(String(refused),/intake_paused|INTAKE_PAUSED/);

 assert.equal((await call(ahmad,'select customer_order_view($1)',[o.id])).status,'ok');
 const from=new Date(Date.now()+86400000), to=new Date(from.getTime()+7200000), remind=new Date(Date.now()+3600000);
 await c.call('cap1','select captain_postpone_order($1,$2,$3,$4,$5,$6,$7,true,$8)',
  [o.id,'customer_request',null,null,from.toISOString(),to.toISOString(),remind.toISOString(),id(98)]);
 await c.deliver(o.id);
 const ctx=await c.call('admin','select order_return_context($1)',[o.id]);
 await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',
  [id(99),o.id,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'أعاد قطعة']);

 const r=await c.call('admin','select admin_order_reconciliation($1)',[o.id]);
 const who=role=>c.who(role).uid;
 assert.deepEqual(r.shares.map(s=>[s.role,s.user,s.entries,s.net]),[
  ['marketer',id(120),2,200],['supervisor',who('sup'),2,16800],['manager',who('manager'),2,3360],['deputy',who('deputy'),2,1680]]);
 assert.equal(r.balanced,true);
 assert.equal(r.channel,'customer');
});
