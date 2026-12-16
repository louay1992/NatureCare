// The customer's order (docs/customer-app-plan.ar.md, section 4.3; phase 3): she confirms the quote she was shown, and
// the server writes one order for her linked seller, as the seller's own order would be.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const contact={recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء، بناء 4'};

test('customer order | her confirmed quote becomes one order of her seller at the quoted total',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const done=await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',
  ['00000000-0000-4000-8000-00000000c501',q.quote.id,JSON.stringify(contact)]);
 assert.equal(done.status,'ok');
 assert.equal(done.order.total,237);
 const [o]=await c.raw("select order_source,entry_channel,membership_id,seller_role,total::float8 total,customer_name,customer_phone,status from orders where id=$1",[done.order.id]);
 assert.deepEqual(o,{order_source:'marketer_app',entry_channel:'customer',membership_id:c.members.Sara,seller_role:'marketer',
  total:237,customer_name:'أحمد',customer_phone:'0944300001',status:'assigned'});
});

// A linked customer with a quote for two roses in Sara's store.
async function quoted(t,items=[{product_id:id(1),qty:2}],options={}){
 const s=await shop(t);
 const ahmad=await s.customer('0944300001','أحمد');
 await s.call(ahmad,'select customer_link($1,false)',[s.codes.sara]);
 const quote=()=>s.call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [s.codes.sara,s.c.province,s.c.area,JSON.stringify(items),JSON.stringify(options)]);
 const submit=(request,quoteId,who=contact)=>s.call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[request,quoteId,JSON.stringify(who)]);
 return {...s,ahmad,quote,submit,q:await quote()};
}
const key=n=>'00000000-0000-4000-8000-00000000c'+String(n).padStart(3,'0');

test('customer order | the lines keep the seller\'s published profit, the people on the order are kept apart, and she is told once',async t=>{
 const {c,q,submit}=await quoted(t);
 const done=await submit(key(501),q.quote.id,{...contact,recipient:{name:'  سلمى  ',phone:'+963 944 300 009'},contact_phone:'0944300008',backup_phone:'0944300007',note:'بعد العصر'});
 const lines=await c.raw(`select s.marketer_profit::float8 profit,s.seller_role,i.qty,i.unit_price::float8 unit_price
  from order_items i join order_price_snapshots s on s.item_id=i.id where i.order_id=$1`,[done.order.id]);
 assert.deepEqual(lines,[{profit:5,seller_role:'marketer',qty:2,unit_price:115}]);
 const [who]=await c.raw('select recipient_name,recipient_phone,contact_phone,backup_phone,quote_version,confirmed_by,prepared_by from customer_order_contacts where order_id=$1',[done.order.id]);
 assert.deepEqual(who,{recipient_name:'سلمى',recipient_phone:'0944300009',contact_phone:'0944300008',backup_phone:'0944300007',
  quote_version:q.quote.version,confirmed_by:'customer',prepared_by:null});
 const [o]=await c.raw('select customer_name,customer_phone,note from orders where id=$1',[done.order.id]);
 assert.deepEqual(o,{customer_name:'سلمى',customer_phone:'0944300009',note:'بعد العصر'});
 assert.equal(await c.count("select count(*) n from naturecare_private.marketer_notices where order_id=$1 and kind='order'",[done.order.id]),1);
 await assert.rejects(submit(key(502),q.quote.id,{...contact,recipient:{name:'سلمى',phone:'12345'}}));
 await assert.rejects(submit(key(503),q.quote.id,{recipient:{name:'سلمى',phone:'0944300009'}}),/CONTACT/);
});

test('customer order | the same attempt returns the same order, even after a price change or a pause; other content is a conflict',async t=>{
 const {c,q,submit}=await quoted(t);
 const first=await submit(key(511),q.quote.id);
 const twice=await submit(key(511),q.quote.id);
 assert.deepEqual([twice.status,twice.replayed,twice.order],['ok',true,first.order]);
 // The reply was lost; meanwhile Sara republished a new profit and the administration paused new customer orders.
 await c.call('Sara','select marketer_save_profit($1,$2)',[id(1),9]);
 await c.call('Sara','select showcase_publish($1)',[(await c.call('Sara','select showcase_open()')).draft_revision]);
 await c.raw('update customer_app_settings set intake_paused=true');
 assert.deepEqual((await submit(key(511),q.quote.id)).order,first.order);
 assert.deepEqual(await submit(key(511),q.quote.id,{...contact,address:'عنوان آخر تماماً'}),{status:'conflict'});
 assert.deepEqual(await submit(key(512),q.quote.id),{status:'intake_paused'});
 assert.equal(await c.count('select count(*) n from orders'),1);
 assert.equal(await c.count("select count(*) n from naturecare_private.marketer_notices where kind='order'"),1);
 assert.equal(await c.count('select count(*) n from order_items'),1);
});

test('customer order | a price that changed since her quote creates no order: she sees before and after and agrees again',async t=>{
 const {c,q,submit}=await quoted(t);
 // An offer ends between the quote and the confirmation: here, NatureCare starts a 20% discount, and the area fee rises.
 await c.call('admin','select admin_save_offer($1,$2::jsonb)',[null,JSON.stringify({title:'خصم الورد',description:'',kind:'discount',
  scope:'products',product_ids:[id(1)],discount_type:'percent',discount_value:20,starts_at:new Date(Date.now()-86400000).toISOString(),
  ends_at:new Date(Date.now()+86400000).toISOString(),active:true})]);
 await c.raw('update delivery_areas set delivery_fee=9 where id=$1',[c.area]);
 const changed=await submit(key(521),q.quote.id);
 assert.equal(changed.status,'changed');
 assert.deepEqual([changed.before.total,changed.after.total],[237,195]);
 assert.deepEqual([changed.before.delivery.fee,changed.after.delivery.fee],[7,9]);
 assert.deepEqual([changed.before.lines[0].unit_price,changed.after.lines[0].unit_price],[115,93]);
 assert.notEqual(changed.quote.version,q.quote.version);
 assert.equal(await c.count('select count(*) n from orders'),0);
 // Her new consent is the new quote, on a new attempt.
 const done=await submit(key(522),changed.quote.id);
 assert.deepEqual([done.status,done.order.total],['ok',195]);
});

test('customer order | the last pieces go to one order, and the other customer gets the reason and no order',async t=>{
 const {c,codes,customer,call,q,submit}=await quoted(t);
 await c.raw('update commerce_settings set availability_gate=true');
 await c.raw('update stock set qty=2 where product_id=$1',[id(1)]);
 const reem=await customer('0944300002','ريم');
 await call(reem,'select customer_link($1,false)',[codes.sara]);
 const hers=await call(reem,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 assert.equal((await submit(key(531),q.quote.id)).status,'ok');
 const late=await call(reem,'select customer_submit_order($1,$2,$3::jsonb)',[key(532),hers.quote.id,JSON.stringify({...contact,recipient:{name:'ريم',phone:'0944300002'}})]);
 assert.equal(late.status,'unavailable');
 assert.ok(late.reason.length>0);
 assert.deepEqual(late.availability.map(a=>[a.product_id,a.state,a.short]),[[id(1),'unavailable',2]]);
 assert.equal(await c.count('select count(*) n from orders'),1);
 assert.equal(await c.count('select count(*) n from customer_order_submissions'),1);
});

test('customer order | an order from a supervisor\'s own store is her own sale, and she is told once',async t=>{
 const {c,customer,call}=await shop(t);
 await c.call('sup','select marketer_save_profit($1,$2)',[id(1),10]);
 await c.call('sup','select showcase_publish($1)',[(await c.call('sup','select showcase_open()')).draft_revision]);
 const code=(await c.call('sup','select showcase_open()')).store.code;
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[code]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [code,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
 const done=await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',[key(541),q.quote.id,JSON.stringify(contact)]);
 assert.equal(done.order.total,117);
 const [o]=await c.raw('select membership_id,seller_role,seller_auth_id,origin_team_id,entry_channel from orders where id=$1',[done.order.id]);
 assert.deepEqual(o,{membership_id:null,seller_role:'supervisor',seller_auth_id:c.who('sup').uid,origin_team_id:c.teams.A,entry_channel:'customer'});
 const [line]=await c.raw('select s.marketer_profit::float8 profit,s.seller_role from order_items i join order_price_snapshots s on s.item_id=i.id where i.order_id=$1',[done.order.id]);
 assert.deepEqual(line,{profit:10,seller_role:'supervisor'});
 assert.equal(await c.count("select count(*) n from naturecare_private.leader_notices where order_id=$1",[done.order.id]),1);
});

test('customer order | a later profit or team change leaves the confirmed order as it was, and the existing views read it',async t=>{
 const {c,q,submit}=await quoted(t,[{product_id:id(1),qty:2}],{delivery_mode:'street'});
 const done=await submit(key(551),q.quote.id);
 await c.call('Sara','select marketer_save_profit($1,$2)',[id(1),9]);
 await c.call('Sara','select showcase_publish($1)',[(await c.call('Sara','select showcase_open()')).draft_revision]);
 await c.raw('update marketer_memberships set team_id=$2 where id=$1',[c.members.Sara,c.teams.B]);
 const [line]=await c.raw('select s.marketer_profit::float8 profit,s.team_id from order_items i join order_price_snapshots s on s.item_id=i.id where i.order_id=$1',[done.order.id]);
 assert.deepEqual(line,{profit:5,team_id:c.teams.A});
 // The captain and the seller see the order and its amount in the views their current apps already read.
 const captain=(await c.call('cap1','select working_orders(10,$1)',[id(2)])).find(o=>o.id===done.order.id);
 assert.equal(Number(captain.total),237);
 const mine=(await c.call('Sara','select commerce_my_orders()')).find(o=>o.id===done.order.id);
 assert.equal(Number(mine.total),237);
});

test('customer order | the lines she ordered leave her account\'s cart, and a line kept aside stays',async t=>{
 const {c,codes,ahmad,call,submit}=await quoted(t);
 await call(ahmad,'select customer_cart_save($1,$2::jsonb,$3)',[codes.sara,JSON.stringify([{product_id:id(1),qty:2},{product_id:id(4),qty:1}]),0]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 assert.equal((await submit(key(561),q.quote.id)).status,'ok');
 const s=await call(ahmad,'select customer_session($1)',[codes.sara]);
 assert.deepEqual(s.cart,{items:[{product_id:id(4),qty:1}],revision:2});
});
