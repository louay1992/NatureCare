// Who may read an order's money (docs/customer-app-plan.ar.md, phase 4; ق8): nobody signed out reaches the customer's
// orders or the console's reconciliation, and a console account limited to some sections, even the orders section,
// cannot read the reconciliation, which needs the full administration account.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');
const {claims,seedAccount,userId}=require('./database-fixture.cjs');

test('customer money | anon reaches none of the order money, and a section-limited console account is refused',async t=>{
 const {c}=await shop(t);
 const rpcs=['public.customer_my_orders(text,text,integer)','public.customer_order_view(uuid)','public.admin_order_reconciliation(uuid)'];
 for(const rpc of rpcs)assert.equal(await c.one("select has_function_privilege('anon',$1,'execute')",[rpc]),false,rpc);
 await c.db.exec('reset role;set role anon');
 await assert.rejects(c.db.query("select customer_my_orders('all',null,20)"),/permission denied/);
 await assert.rejects(c.db.query('select customer_order_view($1)',[id(1)]),/permission denied/);
 await assert.rejects(c.db.query('select admin_order_reconciliation($1)',[id(1)]),/permission denied/);
 const email='orders-reader@test';
 await c.db.exec('reset role');
 await seedAccount(c.db,email);
 await c.db.query('insert into public.admins(email,auth_user_id,perms) values($1,$2,$3)',[email,userId(email),['console:orders:read']]);
 await c.db.exec('reset role;set role authenticated');
 await c.db.query("select set_config('request.jwt.claims',$1,false),set_config('request.method','POST',false)",[claims(email)]);
 await c.db.query("select set_config('request.path','/rpc/admin_order_details',false)");
 assert.equal(await c.one('select public.is_admin()'),true,'the account reads its own section');
 await c.db.query("select set_config('request.path','/rpc/admin_order_reconciliation',false)");
 await assert.rejects(c.db.query('select admin_order_reconciliation($1)',[id(1)]),
  e=>e.code==='42501'&&/الإدارة الكامل/.test(e.message));
});
