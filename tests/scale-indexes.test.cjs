// Production's own counters (pg_stat_user_tables, 23 December 2026) named these columns: they are searched, joined or
// followed by a foreign key, and every one was answered by reading its whole table.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap}=require('./database-fixture.cjs');

test('the columns production searches lead an index',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await bootstrap(db);
  const leads=(await db.query(`select distinct x.indrelid::regclass::text||'.'||a.attname k from pg_index x
    join pg_attribute a on a.attrelid=x.indrelid and a.attnum=x.indkey[0]
    where x.indpred is null or pg_get_expr(x.indpred,x.indrelid) ~ 'IS NOT NULL' or a.attname='due_at'`)).rows.map(r=>r.k);
  const missing=['naturecare_private.marketer_point_lots.order_ref','naturecare_private.marketer_point_lots.adjustment_ref',
   'naturecare_private.pickup_events.withdrawal_id','naturecare_private.order_decisions.order_id','naturecare_private.order_decisions.captain_id',
   'naturecare_private.order_followups.order_id','naturecare_private.order_followups.due_at','price_requests.order_id',
   'naturecare_private.marketer_notices.order_id','naturecare_private.marketer_notices.product_id',
   'naturecare_private.withdrawals.delivered_by_captain','naturecare_private.withdrawals.handoff_from',
   'naturecare_private.reward_delivery_payments.captain_id','naturecare_private.captain_incentive_ledger.captain_id',
   'orders.captain_id','captain_payments.captain_id','stock_reservations.warehouse_id'].filter(k=>!leads.includes(k));
  assert.deepEqual(missing,[]);
  // The console opens with the last 100 of these two: from an index, in its order, and not by sorting the whole table.
  await db.exec('set enable_seqscan=off;set enable_sort=off');
  for(const last of ['captain_payments',"notifications where audience='admin'"]){
   const plan=(await db.query('explain select * from '+last+' order by created_at desc limit 100')).rows.map(r=>r['QUERY PLAN']).join('\n');
   assert.doesNotMatch(plan,/Sort|Seq Scan/,last);
  }
 }finally{await db.close();}
});
