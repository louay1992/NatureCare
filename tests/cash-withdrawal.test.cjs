const {test}=require('node:test'),assert=require('node:assert/strict');
const {prepare,as,one,id}=require('./cash-withdrawal-fixture.cjs');
test('cash withdrawal settles both balances together, preserves the source and exposes reconciliation',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const request=(n,amount=100,area=id(5))=>one(db,'select cash_request_withdrawal($1,$2,$3)',[id(n),area,amount]);
 const deliver=(n,amount=100)=>one(db,'select cash_deliver_withdrawal($1,$2)',[id(n),amount]);
 const wallet=()=>one(db,'select cash_my_wallet()');
 try{
  await prepare(db);
  await t.test('requests hold availability without debiting; an exact retry is one request',async()=>{
   assert.equal(await request(30),id(30));assert.equal(await request(30),id(30));
   assert.deepEqual(await wallet(),{schema:1,currency:'SYP',balance:400,reserved:100,available:300});
   await assert.rejects(request(30,101),/بيانات أخرى/);await assert.rejects(request(30,100,null),/بيانات أخرى/);
   await assert.rejects(request(31,301),/غير كاف/);await assert.rejects(request(31,1.001),/دقة/);
   await assert.rejects(request(31,NaN),/صالح/);
  });
  await t.test('only the assigned captain can settle the exact reviewed amount',async()=>{
   await as(db,'admin');await assert.rejects(deliver(30),/كابتن/);
   await as(db,'otherCaptain');await assert.rejects(deliver(30),/غير مسند/);
   assert.equal((await one(db,'select cash_requests()')).length,0);
   await as(db,'captain');await assert.rejects(deliver(30,99),/تغير مبلغ/);
   await assert.rejects(db.query("update cash_withdrawal_requests set amount=1 where id=$1",[id(30)]),/permission denied/);
  });
  await t.test('a failure after the debit aborts the receipt and request status together',async()=>{
   await db.exec(`reset role;create function public.cash_fail_test() returns trigger language plpgsql as $$begin raise exception 'synthetic downstream failure';end$$;
    create trigger cash_fail_test after update on public.cash_withdrawal_requests for each row execute function public.cash_fail_test();`);
   await as(db,'captain');await assert.rejects(deliver(30),/synthetic downstream failure/);
   await db.exec('reset role');assert.equal(Number(await one(db,'select count(*) from cash_withdrawal_receipts')),0);
   assert.equal(await one(db,'select status from cash_withdrawal_requests where id=$1',[id(30)]),'pending');
   await db.exec('drop trigger cash_fail_test on cash_withdrawal_requests;drop function cash_fail_test();');
   await as(db,'marketer');assert.equal((await wallet()).balance,400);
  });
  await t.test('cash handover makes equal debits and retries cannot double-pay',async()=>{
   await as(db,'captain');const r=await deliver(30);assert.equal(r.captain_before,500);assert.equal(r.captain_after,400);assert.equal(r.amount,100);
   assert.equal(r.marketer_before,undefined,'captain must not see the marketer private wallet balance');
   assert.deepEqual(await deliver(30),r);
   await as(db,'marketer');assert.deepEqual(await wallet(),{schema:1,currency:'SYP',balance:300,reserved:0,available:300});
   const mine=await one(db,'select cash_requests()');assert.equal(mine[0].receipt.marketer_before,400);assert.equal(mine[0].receipt.marketer_after,300);
   assert.equal(mine[0].receipt.captain_before,undefined,'marketer must not see captain custody');
   await as(db,'admin');const a=await one(db,'select cash_withdrawal_reconciliation($1)',[id(30)]);assert.equal(a.matched,true);assert.deepEqual(a.issues,[]);
   await db.exec('reset role');assert.equal(Number(await one(db,'select count(*) from cash_withdrawal_receipts')),1);
   assert.equal(Number(await one(db,'select count(*) from captain_payments')),0,'payout is not cash received by the company');
   assert.equal(Number(await one(db,'select count(*) from marketer_payments')),0,'do not create a second debit through the old payment ledger');
   assert.equal(Number(await one(db,'select balance from captain_balances where captain_id=$1',[id(2)])),500,'proposal must not silently replace operational views');
  });
  await t.test('posted cash is immutable; discrepancies are reported rather than silently repaired',async()=>{
   await assert.rejects(db.query('update cash_withdrawal_receipts set amount=1 where request_id=$1',[id(30)]),/لا تعدل/);
   await db.query('update cash_withdrawal_requests set amount=101 where id=$1',[id(30)]);
   await as(db,'admin');const a=await one(db,'select cash_withdrawal_reconciliation($1)',[id(30)]);assert.equal(a.matched,false);assert.ok(a.issues.includes('amount_or_currency_mismatch'));
   await db.exec('reset role');assert.equal(Number(await one(db,'select amount from cash_withdrawal_requests where id=$1',[id(30)])),101);
   await db.query('update cash_withdrawal_requests set amount=100 where id=$1',[id(30)]);
   await as(db,'marketer');await assert.rejects(one(db,'select cash_cancel_withdrawal($1)',[id(30)]),/لا يلغى/);
  });
  await t.test('pending cancellation releases availability; other users cannot access or spend it',async()=>{
   await request(32,200);assert.equal((await wallet()).available,100);
   await as(db,'other');assert.deepEqual(await one(db,'select cash_requests()'),[]);await assert.rejects(one(db,'select cash_cancel_withdrawal($1)',[id(32)]),/غير مسموح/);
   await assert.rejects(request(33,1),/غير كاف/);await assert.rejects(one(db,'select cash_withdrawal_reconciliation($1)',[id(30)]),/غير مسموح/);
   await as(db,'marketer');await one(db,'select cash_cancel_withdrawal($1)',[id(32)]);await one(db,'select cash_cancel_withdrawal($1)',[id(32)]);
   assert.equal((await wallet()).available,300);assert.equal(await request(32,200),id(32),'retrying an old id must not reopen a cancelled request');
  });
  await t.test('insufficient custody blocks settlement without consuming the marketer balance',async()=>{
   await as(db,'marketer');await request(34,200);
   await db.exec('reset role');await db.exec(`insert into captain_payments(captain_id,amount) values('${id(2)}',350);`);
   await as(db,'captain');await assert.rejects(deliver(34,200),/عهدة الكابتن غير كافية/);
   await as(db,'marketer');assert.equal((await wallet()).balance,300);assert.equal((await wallet()).reserved,200);
   await one(db,'select cash_cancel_withdrawal($1)',[id(34)]);
  });
  await t.test('inactive membership and expired company fail closed',async()=>{
   await db.exec('reset role');await db.query("update marketer_memberships set status='suspended' where id=$1",[id(9)]);
   await as(db,'marketer');await assert.rejects(wallet(),/عضوية فعالة/);
   await db.exec("reset role;insert into project_subscription(id,starts_on,valid_until,renewal_amount,currency) values(true,current_date-2,current_date-1,0,'USD');");
   await as(db,'captain');await assert.rejects(deliver(30),/كابتن فعال/);assert.equal(Number(await one(db,'select count(*) from cash_withdrawal_requests')),0);
  });
 }finally{await db.close();}
});
