// A stale cart revision (20261227104000): customer_cart_save still refuses with CART_REVISION, but never with an SQLSTATE
// of class 40. PostgREST retries a 40001 itself, so a refusal raised with it made the isolated lab retry the save about
// 540 times a second, on and on after the browser had left. And no function anon or authenticated may call raises 40001
// (serialization_failure) by hand.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('customer cart | a stale revision is refused once, never with a retryable SQLSTATE',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const save=(items,revision)=>call(ahmad,'select customer_cart_save($1,$2::jsonb,$3)',[codes.sara,JSON.stringify(items),revision]);
 await save([{product_id:id(1),qty:1}],0);
 const stale=await save([{product_id:id(1),qty:2}],0).catch(e=>e);
 assert.match(stale.message,/CART_REVISION/);
 assert.ok(stale.code&&!stale.code.startsWith('40'),'SQLSTATE '+stale.code);
 await c.db.exec('reset role');
 const raisers=await c.raw(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','naturecare_private') and p.prokind='f'
   and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute'))
   and p.prosrc ~* '(errcode\\s*=\\s*''40001''|raise\\s+(exception\\s+)?serialization_failure)' order by 1`);
 assert.deepEqual(raisers.map(r=>r.f),[]);
});
