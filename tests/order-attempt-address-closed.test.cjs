// «العنوان مغلق» apart from «الهاتف مغلق» (phase 4.2): the captain records an attempt at a closed address as the status
// no_answer with the result address_closed, through captain_record_attempt. set_order_status keeps exactly its name,
// three arguments, grants and search_path for the apps already built (catalogue-sync-compat), and a result that does
// not match its status is refused.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

test('order attempts | an attempt at a closed address is recorded apart from a phone that was off',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const [fn]=await c.raw("select count(*)::int n,bool_and(p.prosecdef) definer,string_agg(array_to_string(p.proconfig,','),';') config from pg_proc p join pg_namespace s on s.oid=p.pronamespace where s.nspname='public' and p.proname='set_order_status' and pg_get_function_identity_arguments(p.oid)='p_order uuid, p_status text, p_note text'");
 assert.deepEqual(fn,{n:1,definer:true,config:'search_path=public'});
 const [can]=await c.raw("select has_function_privilege('authenticated','public.set_order_status(uuid,text,text)','execute') auth, has_function_privilege('anon','public.set_order_status(uuid,text,text)','execute') anon, has_function_privilege('authenticated','public.captain_record_attempt(uuid,text,text,text)','execute') rec, has_function_privilege('anon','public.captain_record_attempt(uuid,text,text,text)','execute') rec_anon");
 assert.deepEqual(can,{auth:true,anon:false,rec:true,rec_anon:false});
 const ahmad=await customer('0944300102','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const o=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[id(9962),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300102'},address:'المزة'})])).order;
 await assert.rejects(c.call('cap1','select captain_record_attempt($1,$2,null,$3)',[o.id,'closed','address_closed']),/لا تطابق/);
 await c.call('cap1','select captain_record_attempt($1,$2,null,$3)',[o.id,'no_answer','address_closed']);
 const [row]=await c.raw('select status,attempt_result from orders where id=$1',[o.id]);
 assert.deepEqual(row,{status:'no_answer',attempt_result:'address_closed'});
 const [ev]=await c.raw("select attempt_result from order_events where order_id=$1 and status='no_answer' order by created_at desc limit 1",[o.id]);
 assert.equal(ev.attempt_result,'address_closed');
});
