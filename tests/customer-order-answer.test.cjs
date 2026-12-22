// An order whose answer was lost (migration 20261222191000; owner's acceptance request of 22 December 2026, section 2):
// the customer asks whether it arrived without placing one, and may close the attempt so it can never arrive later.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {shop,id}=require('./customer-fixture.cjs');

const contact=JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء، بناء 4'});
const key=n=>'00000000-0000-4000-8000-00000000d'+String(n).padStart(3,'0');

/** A customer linked to Sara's store with a reviewed quote, and the ways to send it, ask about it and close it. */
async function world(t){
 const s=await shop(t),ahmad=await s.customer('0944300001','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 const quote=()=>s.call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [s.codes.sara,s.c.province,s.c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const submit=(n,q)=>s.call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[key(n),q.quote.id,contact]);
 const answer=(n,close=false,who=ahmad)=>s.call(who,'select customer_order_answer($1,$2)',[key(n),close]);
 const orders=async()=>Number((await s.c.raw('select count(*) n from orders'))[0].n);
 return {...s,ahmad,quote,submit,answer,orders};
}

test('order answer | the order that arrived comes back, one that never did is «none», and asking places nothing',async t=>{
 const {quote,submit,answer,orders,c}=await world(t);
 const done=await submit(1,await quote()),held=await orders();
 assert.deepEqual(await answer(1),{status:'placed',order:done.order});
 assert.deepEqual(await answer(2),{status:'none'});
 assert.equal(await orders(),held,'asking placed no order');
 assert.equal(Number((await c.raw('select count(*) n from customer_order_submissions'))[0].n),1,'and wrote nothing');
});

test('order answer | a closed attempt never becomes an order, even when its send arrives late, and a new one goes through',async t=>{
 const {quote,submit,answer,orders}=await world(t);
 const q=await quote(),held=await orders();
 assert.deepEqual(await answer(11,true),{status:'closed'});
 assert.deepEqual(await answer(11,true),{status:'closed'},'closing twice is one closing');
 assert.deepEqual(await answer(11),{status:'closed'});
 assert.deepEqual(await submit(11,q),{status:'conflict'},'the send that arrives late is refused');
 assert.equal(await orders(),held,'and placed nothing');
 assert.equal((await submit(12,q)).status,'ok','her next order has its own attempt');
 assert.equal(await orders(),held+1);
});

test('order answer | closing an attempt that did arrive gives its order back and leaves it as it was',async t=>{
 const {quote,submit,answer,orders,c}=await world(t);
 const q=await quote(),done=await submit(21,q);
 assert.deepEqual(await answer(21,true),{status:'placed',order:done.order});
 assert.deepEqual((await submit(21,q)).order,done.order,'the same send still gives the same order');
 assert.equal(await orders(),1);
 // What its foreign key leaves when an order is deleted.
 await c.raw('update customer_order_submissions set order_id=null where request_id=$1',[key(21)]);
 assert.deepEqual(await answer(21),{status:'gone'},'an order removed since is not called one that never arrived');
});

test('order answer | twenty attempts closed in a day, and no more: asking, closing one again and ordering still work',async t=>{
 const {quote,submit,answer,orders,customer,c}=await world(t);
 const closed=async()=>Number((await c.raw("select count(*) n from customer_order_submissions where fingerprint=''::bytea"))[0].n);
 for(let n=0;n<20;n++)assert.deepEqual(await answer(100+n,true),{status:'closed'});
 await assert.rejects(answer(120,true),e=>/TOO_MANY/.test(e.message)&&/خلال يوم/.test(e.detail));
 assert.equal(await closed(),20,'the refused one left no row');
 assert.deepEqual([await answer(120),await answer(119,true)],[{status:'none'},{status:'closed'}]);
 assert.equal((await submit(121,await quote())).status,'ok','an order of hers is no closed attempt');
 assert.equal((await answer(121,true)).status,'placed');
 assert.equal(await orders(),1);
 const reem=await customer('0944300002','ريم');
 assert.deepEqual(await answer(120,true,reem),{status:'closed'},'each customer has her own');
 await c.raw("update customer_order_submissions set created_at=now()-interval '25 hours' where request_id=$1",[key(100)]);
 assert.deepEqual(await answer(120,true),{status:'closed'},'yesterday counts no more');
});

test('order answer | another customer, a guest, a seller and the staff learn nothing of her attempt',async t=>{
 const {quote,submit,answer,customer,c,ahmad,call}=await world(t);
 await submit(31,await quote());
 const reem=await customer('0944300002','ريم');
 assert.deepEqual(await answer(31,false,reem),{status:'none'});
 assert.deepEqual(await answer(31,true,reem),{status:'closed'},'closing under the same id closes her own only');
 assert.equal((await answer(31)).status,'placed','his is as it was');
 for(const role of ['Sara','sup','admin'])await assert.rejects(c.call(role,'select customer_order_answer($1,false)',[key(31)]),/CUSTOMER_REQUIRED/,role);
 await c.db.exec("reset role;set role anon;select set_config('request.jwt.claims','',false)");
 await assert.rejects(c.db.query('select customer_order_answer($1,false)',[key(31)]),/permission denied/);
 await assert.rejects(call(ahmad,'select customer_order_answer($1,false)',[null]),/REQUEST/);
 const [f]=await c.raw(`select p.prosecdef definer,p.proconfig config,has_function_privilege('anon',p.oid,'execute') anon,
  has_function_privilege('authenticated',p.oid,'execute') customer from pg_proc p where p.proname='customer_order_answer'`);
 assert.deepEqual(f,{definer:true,config:['search_path=""'],anon:false,customer:true});
});

test('order answer | the rollback takes the function away and nothing else: a closed attempt stays closed, and it can be applied again',async t=>{
 const {quote,submit,answer,orders,c}=await world(t);
 const read=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
 const q=await quote();
 await answer(41,true);
 const placed=(await submit(42,q)).order,held=await orders();
 const others=()=>c.raw("select md5(string_agg(pg_get_functiondef(oid)||coalesce(proacl::text,''),'' order by oid)) m from pg_proc where pronamespace in ('public'::regnamespace,'naturecare_private'::regnamespace) and prokind='f' and proname<>'customer_order_answer'");
 await c.db.exec('reset role');
 const before=await others();
 await c.db.exec(read('docs/verification/order-reconfirm-rollback.sql'));
 assert.deepEqual(await c.raw("select oid from pg_proc where proname='customer_order_answer'"),[]);
 assert.deepEqual(await others(),before,'every other function and its grants are as they were');
 assert.deepEqual(await submit(41,q),{status:'conflict'});
 assert.deepEqual((await submit(42,q)).order,placed);
 assert.equal(await orders(),held);
 await c.db.exec('reset role');
 await c.db.exec(read('supabase/migrations/20261222191000_order_reconfirm.sql'));
 assert.deepEqual(await answer(41),{status:'closed'});
 assert.equal((await answer(42)).status,'placed');
});
