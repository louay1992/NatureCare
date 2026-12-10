const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('captain period components are ledger movements, including same-period corrections and returns', async()=>{
 const {PGlite}=await import('@electric-sql/pglite'); const db=new PGlite();
 try {
  await bootstrap(db);
  const email='financial-audit-captain@test';const cap=id(9401),warehouse=id(9402);
  await seedAccount(db,email);
  await db.exec(`insert into warehouses(id,name) values('${warehouse}','Audit warehouse');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id) values('${cap}','Audit','0933123456','${email}','${warehouse}','${userId(email)}');
   alter table orders disable trigger captain_sale_transition;
   insert into orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,total,owed_amount,delivered_at,order_source)
   values('${id(9410)}','Corrected','0933123450','${cap}','delivered',100,100,100,100,now(),'captain_sale');
   update orders set owed_amount=90 where id='${id(9410)}';`);
  const asCaptain=async()=>{await db.exec('reset role; set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);};
  const one=async(q)=>Object.values((await db.query(q)).rows[0])[0];
  await asCaptain();
  let summary=await one('select captain_account_overview()');
  assert.equal(Number(summary.orders.collected),100,'original 100 plus adjustment -10, never current 90 plus -10');
  assert.equal(Number(summary.adjustments.total),-10);
  assert.equal(Number(summary.closing),90);
  const equation=(s)=>Number(s.opening)+Number(s.orders.collected)+Number(s.invest_deposits?.total||0)+Number(s.peer_in||0)-Number(s.peer_out||0)-Number(s.pickups.deducted)-Number(s.payments.total)-Number(s.wallet_fees||0)-Number(s.reward_delivery_fees||0)+Number(s.adjustments.total);
  assert.equal(equation(summary),Number(summary.closing));
  await db.exec(`reset role;update orders set status='returned' where id='${id(9410)}'`);
  await asCaptain();summary=await one('select captain_account_overview()');
  assert.equal(Number(summary.orders.collected),100,'return does not erase the period original collection');
  assert.equal(Number(summary.adjustments.total),-100);
  assert.equal(Number(summary.closing),0); assert.equal(equation(summary),0);
  const log=await one('select captain_custody_log()');
  assert.equal(log.rows.length,3);
  assert.deepEqual(log.rows.map(r=>r.kind),['collection','collection_adjust','collection_reversal']);
  const statement=await one("select captain_issue_statement((now() at time zone 'Asia/Damascus')::date,(now() at time zone 'Asia/Damascus')::date,'all')");
  assert.equal(Number(statement.closing),Number(statement.opening)+Number(statement.total_in)-Number(statement.total_out));
  await db.exec(`reset role;
   insert into orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,total,owed_amount,delivered_at,order_source)
    values('${id(9411)}','Cash for expense','0933123451','${cap}','delivered',200,200,200,200,now(),'captain_sale');
   insert into captain_payments(id,captain_id,amount,note) values('${id(9420)}','${cap}',10,'مصروف عمل موثق');
   insert into naturecare_private.captain_payment_requests(id,captain_id,actor_id,kind,amount,note,status,decided_at,decided_by,payment_id)
    values('${id(9421)}','${cap}','${userId(email)}','expense',10,'مصروف عمل موثق','approved',now(),'${userId(email)}','${id(9420)}');`);
  await asCaptain();
  const expenseLog=await one('select captain_custody_log()');
  const expense=expenseLog.rows.find(r=>r.payment_id===id(9420));
  assert.equal(expense.title,'مصاريف عمل معتمدة'); assert.equal(expense.payment_type,'expense');
  const receipt=await one('select captain_custody_entry('+expense.seq+')');
  assert.match(receipt.why,/دون تسليم نقدي للإدارة/);
  const legacy=await one("select captain_statement('"+cap+"')");
  assert.ok(Array.isArray(legacy.wage_rows));
  assert.equal(Number(legacy.balance.balance),190);
  await assert.rejects(db.query('select naturecare_private.rebuild_custody()'),/permission denied/);

 } finally {await db.close();}
});
