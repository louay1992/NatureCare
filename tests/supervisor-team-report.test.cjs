const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('team report | published individual goals, net ranking and scoped history', async t=>{
  const c=await company('rpt');
  t.after(()=>c.db.close());
  const a=c.teams.A, b=c.teams.B;
  await c.marketer('m',id(61),id(71),'Lina','0933000071',a,'sup');
  await c.marketer('other',id(62),id(72),'Lina','0933000072',a,'sup');
  const m=c.members.m, order=await c.sell('m',id(5001),4);
  await c.sell('other',id(5002),9);
  const history=(kind='all',cursor={},role='sup',team=a)=>
    c.call(role,'select supervisor_member_timeline($1,$2,$3,$4,$5,$6)',[team,m,kind,cursor.at,cursor.id,cursor.kind]);
  const report=()=>c.call('sup','select supervisor_member_performance($1,$2,$3)',[a,m,30]);
  for(const [team,metric,active] of [[a,'units',true],[b,'units',true],[null,'units',true],[a,'team_orders',true],[a,'units',false]]){
    await c.raw(`insert into marketer_sales_goals(title,reward,target,starts_at,ends_at,active,metric,team_id)
      values('الورد','مكافأة',3,now()-interval '1 day',now()+interval '1 day',$1,$2,$3)`,[active,metric,team]);
  }
  await c.raw(`insert into product_media(product_id,kind,role,url,position)
    values($1,'image','card','https://img.test/rose.jpg',0)`, [id(1)]);
  const first=await report();
  assert.equal(first.best[0].image,'https://img.test/rose.jpg');
  assert.deepEqual([first.count,first.delivered,first.previous_count,first.previous_delivered],[1,1,0,0]);
  assert.equal(first.months.length,6);
  assert.equal(first.months.reduce((n,month)=>n+month.count,0),1);
  assert.equal(first.months.reduce((n,month)=>n+month.value,0),first.value);
  await assert.rejects(c.call('sup','select supervisor_member_performance($1,$2,$3)',[a,m,20]));
  await assert.rejects(c.call('m','select supervisor_member_performance($1,$2,$3)',[a,m,7]));
  assert.equal(first.goals.length,1);
  assert.deepEqual([first.goals[0].progress,first.goals[0].target],[4,3]);
  const ctx=await c.call('admin','select order_return_context($1)',[order]);
  const item=(await c.raw('select id from order_items where order_id=$1',[order]))[0];
  await c.call('admin','select order_return_submit($1,$2,$3,$4,$5,true)',
    [id(771),order,ctx.revision,JSON.stringify([{item_id:item.id,qty:1}]),'إرجاع قطعة']);
  const net=await report();
  assert.equal(net.goals[0].progress,3);
  assert.deepEqual(net.best.map(x=>[x.name,x.qty,x.delivered,x.returned]),[['Rose',3,4,1]]);
  await c.call('sup','select earnings_team_reward($1,$2,2,null)',[id(9401),m]);
  await c.call('sup','select supervisor_voucher_send($1,$2,3,7,null,null)',[id(9402),m]);
  await c.call('sup','select earnings_team_reward($1,$2,4,null)',[id(9403),c.members.other]);
  const all=await history();
  assert.equal(all.more,false);
  assert.deepEqual(all.rows.map(r=>r.kind),['voucher','cash','returned','delivered','created']);
  assert.ok(!JSON.stringify(all).includes('0933'));
  assert.deepEqual((await history('orders')).rows.map(r=>r.order_id),[order,order]);
  assert.deepEqual((await history('returns')).rows.map(r=>r.qty),[1]);
  assert.deepEqual((await history('rewards')).rows.map(r=>r.amount),[3,2]);
  assert.deepEqual((await history('all',all.rows[1])).rows,all.rows.slice(2));
  await assert.rejects(history('private'));
  await assert.rejects(history('all',{id:order}));
  await assert.rejects(history('all',{},'supB'));
  await assert.rejects(history('all',{},'supB',b));
  await assert.rejects(history('all',{},'m'));
  for(let i=0;i<18;i++) await c.call('sup','select earnings_team_reward($1,$2,1,null)',[id(9500+i),m]);
  const page=await history();
  assert.equal(page.rows.length,20);
  assert.equal(page.more,true);
  assert.deepEqual((await history('all',page.rows[19])).rows,all.rows.slice(2));
  await c.call('admin','select marketer_transfer($1,$2,$3,$4)',[id(95004),m,b,'نقل تجريبي']);
  await assert.rejects(history());
  assert.deepEqual((await history('all',{},'supB',b)).rows,[]);
  const moved=await c.call('supB','select supervisor_member_performance($1,$2,$3)',[b,m,30]);
  assert.deepEqual(moved.goals,[]);
  assert.equal(moved.count,0);
  assert.equal(moved.months.reduce((n,month)=>n+month.count,0),0);
  assert.deepEqual(moved.best,[]);
});
