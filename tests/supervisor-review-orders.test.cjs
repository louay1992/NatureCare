// Finding NC355-07 of the first review round on pull request #355 (real migration chain, PGlite): each home figure
// opens a list of exactly the orders it counts, by the same date rule. Observed before the fix: with a cancellation
// and an order delivered 45 days ago, created_count 0 opened a list of 2 and delivered_count 0 a list of 1.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');

test('an order created 40 days ago and delivered this week is on the delivered list the delivered figure counts', async()=>{
 const c=await company('rmo');
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 const older=await c.place('m1',id(5101),[{product_id:id(1),qty:1,profit:2}]);await c.deliver(older);
 await c.raw("update orders set created_at=clock_timestamp()-interval '40 days' where id=$1",[older]);
 const home=await c.call('sup','select supervisor_home($1,30)',[c.teams.A]);
 const page=await c.call('sup','select supervisor_team_orders($1,$2,30,null,null,null,30)',[c.teams.A,'delivered']);
 assert.equal(home.figures.delivered_count,1);
 assert.deepEqual(page.rows.map(o=>o.id),[older]);
});

test('every list matches its figure through pages of one, with the same cutoff, ties included, cancellations apart', async()=>{
 const c=await company('rmp');
 await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 const line=[{product_id:id(1),qty:1,profit:2}];
 const older=await c.place('m1',id(5201),line);await c.deliver(older);
 await c.raw("update orders set created_at=clock_timestamp()-interval '40 days' where id=$1",[older]);
 const recent=await c.place('m1',id(5202),line);await c.deliver(recent);
 const open=await c.place('m1',id(5203),line);
 const twin=await c.place('m1',id(5204),line);
 await c.raw('update orders set created_at=(select created_at from orders where id=$1) where id=$2',[open,twin]);
 const cancelled=await c.place('m1',id(5205),line);
 await c.raw("update orders set status='cancelled' where id=$1",[cancelled]);
 const f=(await c.call('sup','select supervisor_home($1,30)',[c.teams.A])).figures;
 const list=async state=>{
  let page=await c.call('sup','select supervisor_team_orders($1,$2,30,null,null,null,1)',[c.teams.A,state]);
  const since=page.since,rows=[];
  while(page.rows.length){
   rows.push(...page.rows);
   const last=page.rows.at(-1);
   page=await c.call('sup','select supervisor_team_orders($1,$2,30,$3,$4,$5,1)',[c.teams.A,state,since,last.at,last.id]);
   assert.equal(page.since,since,'the same cutoff on every page');
  }
  return rows.map(o=>o.id);
 };
 const all=await list('all'),delivered=await list('delivered'),opened=await list('open'),gone=await list('cancelled');
 assert.deepEqual([all.length,new Set(all).size],[f.created_count,f.created_count]);
 assert.deepEqual(new Set(all),new Set([recent,open,twin]));
 assert.deepEqual([delivered.length,new Set(delivered)],[f.delivered_count,new Set([older,recent])]);
 assert.deepEqual([opened.length,new Set(opened)],[f.open_count,new Set([open,twin])],'two orders with one time, on two pages, both shown once');
 assert.deepEqual(gone,[cancelled]);
});
