// «أرباحي من الفريق» on the real migration chain (PGlite): the supervision of her teams split into the deputy's share and
// her net, each as expected, credited and reversed.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

const num=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k,Number(v)]));
const split=x=>({gross:num(x.gross),deputy:num(x.deputy),net:num(x.net)});

test('a delivered order splits her supervision into the deputy share and her net', async()=>{
 const c=await company('sea');
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[term.id]);
 const o1=await c.place('m1',id(5001),[{product_id:id(1),qty:1,profit:20000}]);await c.deliver(o1);
 const all=await c.call('sup','select supervisor_earnings($1,$2)',[null,30]);
 assert.deepEqual(split(all.totals),{
  gross:{expected:0,credited:10000,reversed:0},
  deputy:{expected:0,credited:2000,reversed:0},
  net:{expected:0,credited:8000,reversed:0}});
});

// A shipping order handed to the carrier: delivered, its money still owed by the company, so nothing is credited yet.
async function shipped(c,o){
 await c.db.exec(`reset role;set session_replication_role=replica;
  insert into public.shipping_companies(id,name) values('${id(950)}','Carrier') on conflict do nothing;
  update public.orders set status='delivered',fulfillment_type='shipping',shipping_company_id='${id(950)}',
   shipping_stage='delivered_by_carrier',cod_state='due_from_carrier',delivered_at=now() where id='${o}';
  set session_replication_role=origin`);
}

test('a shipping order the carrier delivered stays expected until the company is paid, on home and in the deputy space', async()=>{
 const c=await company('seb');
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[term.id]);
 const o=await c.place('m1',id(5003),[{product_id:id(1),qty:1,profit:20000}]);await shipped(c,o);
 const home=await c.call('sup','select supervisor_home($1,$2)',[c.teams.A,30]);
 assert.deepEqual([Number(home.figures.expected),Number(home.figures.deputy_expected)],[8000,2000]);
 assert.equal(Number((await c.call('m2','select marketer_deputy_space()')).waiting),2000);
 assert.equal(Number((await c.call('sup','select supervisor_team_earnings($1,$2)',[c.teams.A,30])).expected),8000);
 const awaiting=await c.call('sup','select supervisor_earnings($1,$2)',[c.teams.A,30]);
 assert.deepEqual(split(awaiting.totals).gross,{expected:10000,credited:0,reversed:0});
 await c.db.exec(`reset role;update public.orders set cod_state='settled' where id='${o}'`);
 const paid=await c.call('sup','select supervisor_earnings($1,$2)',[c.teams.A,30]);
 assert.deepEqual(split(paid.totals),{gross:{expected:0,credited:10000,reversed:0},deputy:{expected:0,credited:2000,reversed:0},
  net:{expected:0,credited:8000,reversed:0}},'the carrier money moves it from expected to credited');
 assert.equal(Number((await c.call('m2','select marketer_deputy_space()')).waiting),0);
});

test('every marketer and team card equals the order rows it opens, with returns reversed, paging and only her own teams', async()=>{
 const c=await company('sec');
 await c.raw('update products set price=100000 where id=$1',[id(1)]);
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 await c.marketer('m2',id(62),id(72),'Rana','0933000072',c.teams.A,'sup');
 const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.m2,20]);
 await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[term.id]);
 const sell=(role,key,qty)=>c.place(role,key,[{product_id:id(1),qty,profit:20000}]);
 const o1=await sell('m1',id(5001),1);await c.deliver(o1);
 const o2=await sell('m2',id(5002),2);
 const o3=await sell('m1',id(5003),1);await shipped(c,o3);
 const o4=await sell('m1',id(5004),2);await c.deliver(o4);
 const item=(await c.raw('select id from order_items where order_id=$1',[o4]))[0].id;
 const ctx=await c.call('admin','select order_return_context($1)',[o4]);
 await c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[id(41),o4,ctx.revision,JSON.stringify([{item_id:item,qty:1}]),'مرتجع',true]);

 const all=await c.call('sup','select supervisor_earnings($1,$2)',[null,30]);
 assert.deepEqual(split(all.totals),{gross:{expected:30000,credited:30000,reversed:10000},
  deputy:{expected:6000,credited:6000,reversed:2000},net:{expected:24000,credited:24000,reversed:8000}});
 assert.deepEqual(all.teams.map(t=>t.team_id),[c.teams.A]);
 assert.deepEqual(all.by_team.map(t=>[t.team_id,split(t)]),[[c.teams.A,split(all.totals)]]);
 const lina=all.by_marketer.find(m=>m.member_id===c.members.m1),rana=all.by_marketer.find(m=>m.member_id===c.members.m2);
 assert.deepEqual(split(lina).gross,{expected:10000,credited:30000,reversed:10000});
 assert.deepEqual([rana.name,split(rana).gross,split(rana).deputy],['Rana',{expected:20000,credited:0,reversed:0},{expected:4000,credited:0,reversed:0}],
  'the deputy\'s own sales carry her share too');
 assert.equal(all.by_marketer.length,2,'every marketer, not the top five');

 const rows=(member,state,limit=50,offset=0)=>c.call('sup','select supervisor_earnings_orders($1,$2,$3,$4,$5,$6)',[null,member,30,state,limit,offset]);
 const sum=(list,part,field)=>list.reduce((a,r)=>a+Number(r[part][field]),0);
 const linaRows=(await rows(c.members.m1,'all')).rows;
 assert.deepEqual(linaRows.map(r=>r.order_id).sort(),[o1,o3,o4].sort());
 for(const part of ['gross','deputy','net'])for(const field of ['expected','credited','reversed'])
  assert.equal(sum(linaRows,part,field),Number(lina[part][field]),`Lina ${part}.${field} equals her order rows`);
 const expected=(await rows(null,'expected')).rows;
 assert.deepEqual(expected.map(r=>r.order_id).sort(),[o2,o3].sort());
 assert.equal(sum(expected,'gross','expected'),30000);
 assert.deepEqual(['state','member_name','team_id'].map(k=>expected.find(r=>r.order_id===o3)[k]),['awaiting_carrier','Lina',c.teams.A]);
 assert.deepEqual((await rows(null,'reversed')).rows.map(r=>[r.order_id,r.state,Number(r.net.reversed),Number(r.deputy.reversed)]),[[o4,'partly_reversed',8000,2000]]);
 const page=await rows(null,'all',3,0),rest=await rows(null,'all',3,3);
 assert.deepEqual([page.total,page.rows.length,rest.rows.length],[4,3,1]);
 assert.equal(new Set([...page.rows,...rest.rows].map(r=>r.order_id)).size,4,'no order repeated or skipped across pages');

 await assert.rejects(c.call('supB','select supervisor_earnings($1,$2)',[c.teams.A,30]),/غير مسموح/);
 await assert.rejects(c.call('supB','select supervisor_earnings_orders($1,$2,$3,$4,$5,$6)',[c.teams.A,null,30,'all',50,0]),/غير مسموح/);
 await assert.rejects(c.call('m1','select supervisor_earnings($1,$2)',[null,30]),/غير مسموح/);
 await assert.rejects(rows(null,'nope'),/الحالة غير معروفة/);
 const other=await c.call('supB','select supervisor_earnings($1,$2)',[null,30]);
 assert.deepEqual(split(other.totals).gross,{expected:0,credited:0,reversed:0},'another supervisor sees none of it');
});
