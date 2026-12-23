// «أعد الطلب» with nothing left to order, and on an order that is not hers (A25; ق8): no quote, no order, and the same
// neutral answer as the order screen gives.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const contact={recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء، بناء 4'};

test('customer reorder | nothing left reads «nothing» with the reasons; an order that is not hers reads «not_found»',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const old=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',
  ['00000000-0000-4000-8000-00000000f021',q.quote.id,JSON.stringify(contact)])).order;
 await c.call('admin','select cancel_order($1,$2)',[old.id,'طلب الزبون']);

 // Another customer, an order the seller typed, and an id that is nobody's: the same answer, nothing of hers.
 const reem=await customer('0944300002','ريم');
 await call(reem,'select customer_link($1,false)',[codes.sara]);
 assert.deepEqual(await call(reem,'select customer_reorder_preview($1,$2::jsonb)',[old.id,'{}']),{status:'not_found'});
 const typed=await c.place('Sara',id(71),[{product_id:id(1),qty:1,profit:2}]);
 assert.deepEqual(await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[typed,'{}']),{status:'not_found'});
 assert.deepEqual(await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',['00000000-0000-4000-8000-0000000000ff','{}']),{status:'not_found'});

 // Sara takes the rose out of her store: nothing of the order can be ordered now.
 const s=await c.call('Sara','select showcase_open()');
 await c.call('Sara','select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,hidden:[id(1)]}),s.draft_revision]);
 await c.call('Sara','select showcase_publish($1)',[(await c.call('Sara','select showcase_open()')).draft_revision]);
 const quotes=await c.count('select count(*) n from customer_quotes');
 const r=await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[old.id,'{}']);
 assert.equal(r.status,'nothing');
 assert.deepEqual(r.missing.map(l=>[l.product_id,l.qty,l.reason,l.change]),[[id(1),2,'not_in_store','missing']]);
 assert.equal(r.quote,undefined);
 assert.equal(await c.count('select count(*) n from customer_quotes'),quotes);
 assert.equal(await c.count("select count(*) n from orders where entry_channel='customer'"),1);
});
