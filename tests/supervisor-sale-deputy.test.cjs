// «مشرفة NatureCare», batch 3 on the real migration chain (PGlite): the team deputy, the split of the supervision share on
// every line, and the supervisor's own sale.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('the supervisor promotes one active marketer of her own team as deputy, in force 24 hours later and cancellable until then', async()=>{
 const c=await company('tda');
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 await c.marketer('b1',id(63),id(73),'Dima','0933000073',c.teams.B,'supB');
 const preview=await c.call('sup','select supervisor_deputy_preview($1,$2)',[c.members.m1,20]);
 assert.equal(Number(preview.per_1000),200);
 assert.match(preview.message,/20% من حصتكِ تذهب إلى Lina/);
 const hours=(new Date(preview.effective_at)-Date.now())/3600e3;
 assert.ok(hours>23.9&&hours<=24.01,'in force 24 hours after the server saves it');
 const promote=(key,member,rate)=>c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[key,member,rate]);
 await assert.rejects(promote(id(901),c.members.b1,20),/غير مسموح/,'only a marketer of her own team');
 await assert.rejects(promote(id(901),c.members.m1,0),/النسبة/);
 const term=await promote(id(902),c.members.m1,20);
 assert.deepEqual([term.state,term.kind,Number(term.rate),term.name],['pending','promote',20,'Lina']);
 assert.equal((await promote(id(902),c.members.m1,20)).id,term.id,'a lost reply is answered with the same promotion');
 await assert.rejects(promote(id(902),c.members.m2,20),/استُخدم لعملية أخرى/);
 await assert.rejects(promote(id(903),c.members.m2,10),/للفريق نائبة واحدة/);
 assert.equal(await c.count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title='ترفيع إلى نائبة المشرفة'",[c.members.m1]),1);
 assert.equal(await c.count("select count(*) n from naturecare_private.leader_notices where user_id=$1 and kind='team_deputy'",[c.who('sup').uid]),1);
 assert.equal((await c.call('sup','select supervisor_deputy_cancel($1)',[term.id])).state,'cancelled');
 const second=await promote(id(904),c.members.m2,10);
 await c.raw("update naturecare_private.team_deputy_terms set effective_at=now()-interval '1 minute' where id=$1",[second.id]);
 await assert.rejects(c.call('sup','select supervisor_deputy_cancel($1)',[second.id]),/سرى التغيير/);
 const state=await c.call('sup','select supervisor_deputy_state($1)',[c.teams.A]);
 assert.deepEqual([state.current.name,state.current.state,state.pending,state.history.length],['Rana','active',null,2]);
 const space=await c.call('m2','select marketer_deputy_space()');
 assert.deepEqual([space.post.state,Number(space.post.rate),space.history.length],['active',10,1]);
 assert.equal((await c.call('m1','select marketer_deputy_space()')).post,null,'the cancelled promotion leaves no post');
 await assert.rejects(c.call('supB','select supervisor_deputy_state($1)',[c.teams.A]),/غير مسموح/);
});

test('a 20% deputy takes 2,000 of the 10,000 supervision on a 130,000 sale and 3,000 of 15,000 at a 15% margin, each under its own key', async()=>{
 const c=await company('tdb');
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
 await c.raw("update naturecare_private.team_deputy_terms set effective_at=now()-interval '1 second' where id=$1",[term.id]);
 const line=async o=>(await c.raw(`select i.unit_price,s.marketer_profit,s.supervisor_net_share,s.team_deputy_share,s.team_deputy_auth_id
   from order_items i join order_price_snapshots s on s.item_id=i.id where i.order_id=$1`,[o]))[0];
 const old=await c.place('m1',id(5001),[{product_id:id(1),qty:1,profit:20000}]);
 let l=await line(old);
 assert.deepEqual([Number(l.unit_price),Number(l.marketer_profit),Number(l.supervisor_net_share),Number(l.team_deputy_share),l.team_deputy_auth_id],
  [130000,20000,8000,2000,id(72)]);
 await c.raw('update sales_teams set default_margin=15 where id=$1',[c.teams.A]);
 const fresh=await c.place('m1',id(5002),[{product_id:id(1),qty:1,profit:20000}]);
 l=await line(fresh);
 assert.deepEqual([Number(l.unit_price),Number(l.supervisor_net_share),Number(l.team_deputy_share)],[135000,12000,3000]);
 assert.equal(Number((await line(old)).unit_price),130000,'the earlier order keeps its price and split');
 await c.deliver(old);
 const entries=await c.raw("select role,amount,dedupe_key from naturecare_private.ledger_entries where order_id=$1 and kind='order_profit'",[old]);
 const by=Object.fromEntries(entries.map(e=>[e.role,[Number(e.amount),e.dedupe_key]]));
 assert.deepEqual(by.marketer,[20000,`deliver:${old}:marketer:${id(71)}`]);
 assert.deepEqual(by.supervisor,[8000,`deliver:${old}:supervisor:${c.who('sup').uid}`]);
 assert.deepEqual(by.team_deputy,[2000,`deliver:${old}:team_deputy:${id(72)}`]);
});

test('the deputy share follows the order creation time: none a moment before, kept after removal, a new rate only later, reversed piece by piece', async()=>{
 const c=await company('tdc');
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
 const at=async t=>(await c.raw('select (naturecare_private.team_deputy_at($1,$2::timestamptz)).id',[c.teams.A,t]))[0].id;
 assert.equal(await at(new Date(new Date(term.effective_at)-1000).toISOString()),null,'one second before it is in force');
 assert.equal(await at(term.effective_at),term.id,'in force at the exact moment');
 const share=async o=>Number((await c.raw('select coalesce(sum(s.team_deputy_share*i.qty),0) n from order_items i join order_price_snapshots s on s.item_id=i.id where i.order_id=$1',[o]))[0].n);
 const sell=(role,key,qty)=>c.place(role,key,[{product_id:id(1),qty,profit:20000}]);
 const early=await sell('m1',id(5001),2);
 assert.equal(await share(early),0,'an order created before the promotion is in force has no deputy share');
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[term.id]);
 const two=await sell('m1',id(5002),2);
 const own=await sell('m2',id(5003),1);
 assert.deepEqual([await share(two),await share(own)],[4000,2000],'her own sales count too');
 const rate=await c.call('sup','select supervisor_deputy_rate($1,$2,$3)',[id(902),c.teams.A,25]);
 assert.equal(rate.state,'pending');
 await assert.rejects(c.call('sup','select supervisor_deputy_rate($1,$2,$3)',[id(903),c.teams.A,30]),/ينتظر السريان/);
 assert.equal(await share(await sell('m1',id(5004),1)),2000,'the old rate stays until the new one is in force');
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[rate.id]);
 assert.equal(await share(await sell('m1',id(5005),1)),2500);
 await c.call('sup','select supervisor_deputy_remove($1,$2)',[c.teams.A,'إعادة تنظيم']);
 assert.equal(await share(await sell('m1',id(5006),1)),0,'removal is immediate');
 assert.equal((await c.call('m2','select marketer_deputy_space()')).post,null);
 await c.deliver(two);await c.deliver(own);
 const credited=async(o,role,user)=>Number((await c.raw('select coalesce(sum(amount),0) n from naturecare_private.ledger_entries where order_id=$1 and role=$2 and user_id=$3',[o,role,user]))[0].n);
 assert.equal(await credited(two,'team_deputy',id(72)),4000,'orders created before the removal keep her share when delivered');
 assert.deepEqual([await credited(own,'marketer',id(72)),await credited(own,'team_deputy',id(72))],[20000,2000]);
 const item=(await c.raw('select id from order_items where order_id=$1',[two]))[0].id;
 const giveBack=async(key,qty)=>{const ctx=await c.call('admin','select order_return_context($1)',[two]);
  await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[key,two,ctx.revision,JSON.stringify([{item_id:item,qty}]),'مرتجع',true]);};
 await giveBack(id(41),1);
 assert.deepEqual([await credited(two,'team_deputy',id(72)),await credited(two,'supervisor',c.who('sup').uid)],[2000,8000]);
 await giveBack(id(42),1);
 assert.deepEqual([await credited(two,'team_deputy',id(72)),await credited(two,'supervisor',c.who('sup').uid),await credited(two,'marketer',id(71))],[0,0,0],
  'the reversed entries net to zero for every role');
});

test('the supervisor sells at the administration price plus her profit (120,000) with no supervision or deputy, and buys at 100,000 from her balance', async()=>{
 const c=await company('tdd');
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[term.id]);
 const items=JSON.stringify([{product_id:id(1),qty:1,profit:20000}]);
 const q=await c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,items]);
 assert.deepEqual([Number(q.items[0].price),Number(q.items[0].unit_price),Number(q.items_total),q.team_id],[100000,120000,120000,c.teams.A],
  'the administration price, then her own profit, on her primary team');
 await assert.rejects(c.call('sup','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:id(1),qty:1,profit:20001}])]),/السقف/);
 await assert.rejects(c.call('m2','select supervisor_quote_sale($1,$2,$3::jsonb)',[c.province,c.area,items]),/فريقاً معتمداً/);
 const customer=JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'});
 const submit=key=>c.call('sup','select supervisor_submit_sale($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,c.province,c.area,customer,items]);
 const o=await submit(id(5001));
 assert.equal(await submit(id(5001)),o,'a lost reply returns the same order');
 const row=(await c.raw('select seller_auth_id,seller_role,origin_team_id,membership_id,items_total from orders where id=$1',[o]))[0];
 assert.deepEqual([row.seller_auth_id,row.seller_role,row.origin_team_id,row.membership_id,Number(row.items_total)],[c.who('sup').uid,'supervisor',c.teams.A,null,120000]);
 const line=(await c.raw('select admin_price,marketer_price,marketer_profit,supervisor_auth_id,team_deputy_share,manager_auth_id from order_price_snapshots s join order_items i on i.id=s.item_id where i.order_id=$1',[o]))[0];
 assert.deepEqual([Number(line.admin_price),Number(line.marketer_price),Number(line.marketer_profit),line.supervisor_auth_id,Number(line.team_deputy_share)],[100000,100000,20000,null,0]);
 assert.equal(line.manager_auth_id,c.who('manager').uid,'the leaders of her primary team keep their shares');
 await c.deliver(o);
 const roles=await c.raw("select role,user_id,amount from naturecare_private.ledger_entries where order_id=$1 and kind='order_profit' order by role",[o]);
 assert.deepEqual(roles.filter(r=>r.user_id===c.who('sup').uid).map(r=>[r.role,Number(r.amount)]),[['supervisor_sale',20000]]);
 assert.equal(roles.some(r=>r.role==='team_deputy'||r.role==='supervisor'||r.role==='marketer'),false,'no supervision, no deputy, no marketer on her own sale');
 const mine=await c.call('sup','select supervisor_my_sales(null,null,10)');
 assert.deepEqual(mine.map(s=>[s.id,Number(s.profit),Number(s.credited)]),[[o,20000,20000]]);
 const wallet=JSON.stringify([{product_id:id(1),qty:1}]);
 await c.call('admin','select earnings_save_settings($1::jsonb)',[JSON.stringify({personal_orders_enabled:true})]);
 await c.raw("select naturecare_private.ledger_add($1,'supervisor','admin_reward',100000,null,null,'منحة اختبار',null,'test-reward')",[c.who('sup').uid]);
 const pq=await c.call('sup','select personal_order_quote($1,$2,$3::jsonb)',[c.teams.A,c.area,wallet]);
 assert.equal(Number(pq.items[0].unit_price),100000,'her own purchase is at the administration price, no profit for herself');
 const p=await c.call('sup','select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(5002),pq.revision,c.teams.A,c.area,customer,wallet]);
 const hold=await c.raw("select amount from naturecare_private.ledger_entries where order_id=$1 and kind='personal_order_hold'",[p]);
 assert.deepEqual(hold.map(h=>Number(h.amount)),[-100007],'the price and the delivery fee are held from her balance');
});
