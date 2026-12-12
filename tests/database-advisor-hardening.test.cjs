// Supabase security advisor on production (read 12 December 2026): two helpers ran with a role-mutable search path
// (public.norm_phone, public.status_ar), and the order trigger function public.trg_customer was executable by every
// role, anonymous included, as a SECURITY DEFINER function. The fix pins the helpers' search path and leaves the
// trigger function callable only by its owner; the trigger itself keeps firing, and both helpers keep their results.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap}=require('./database-fixture.cjs');

test('advisor hardening: fixed search paths and a trigger function nobody can call directly',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const rows=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 try{
  await bootstrap(db);

  await t.test('norm_phone and status_ar run with a fixed search path',async()=>{
   for(const name of ['norm_phone','status_ar']){
    const [fn]=await rows("select p.proconfig from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=$1",[name]);
    assert.ok(fn,name+' exists');
    assert.ok((fn.proconfig||[]).some(c=>/^search_path=/.test(c)),name+' has a fixed search_path');
   }
  });

  await t.test('both helpers still give the same results',async()=>{
   const [r]=await rows("select public.norm_phone('٠٩٤١٢٣٤٥٦٧') a,public.norm_phone('+963 941 234 567') b,public.norm_phone(null) c,public.status_ar('delivered') d,public.status_ar('unknown') e");
   assert.deepEqual(r,{a:'0941234567',b:'0941234567',c:'',d:'مُسلَّم',e:'unknown'});
  });

  await t.test('no role but the owner may execute trg_customer, and its trigger stays on orders',async()=>{
   for(const role of ['anon','authenticated','service_role','public']){
    const [r]=await rows(role==='public'
     ?"select exists(select 1 from aclexplode((select proacl from pg_proc where oid='public.trg_customer()'::regprocedure)) a where a.grantee=0 and a.privilege_type='EXECUTE') ok"
     :"select has_function_privilege($1,'public.trg_customer()','execute') ok",role==='public'?[]:[role]);
    assert.equal(r.ok,false,role+' must not execute trg_customer');
   }
   const [trigger]=await rows("select tgenabled from pg_trigger where tgfoid='public.trg_customer()'::regprocedure and tgrelid='public.orders'::regclass");
   assert.ok(trigger,'the customer trigger is still attached to orders');
   assert.notEqual(trigger.tgenabled,'D');
  });
 }finally{await db.close();}
});
