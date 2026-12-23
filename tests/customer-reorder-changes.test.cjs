// «أعد الطلب» when the store changed since (A25): a dearer line shows both prices, and a line that cannot be ordered now
// is named with its reason and left out of the quote, never dropped quietly.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');

const ROSE=id(1),OIL=id(4);
const contact={recipient:{name:'أحمد',phone:'0944300001'},address:'المزة، شارع الجلاء، بناء 4'};

test('customer reorder | a price rise reads «up» with both prices; a line no longer in her store or out of stock is missing with its reason, and the rest is quoted',async t=>{
 const {c,codes,customer,call}=await shop(t);
 const republish=async change=>{
  const s=await c.call('Sara','select showcase_open()');
  await c.call('Sara','select showcase_save($1::jsonb,$2)',[JSON.stringify(change(s.draft)),s.draft_revision]);
  await c.call('Sara','select showcase_publish($1)',[(await c.call('Sara','select showcase_open()')).draft_revision]);
 };
 await c.call('Sara','select marketer_save_profit($1,$2)',[OIL,8]);
 await republish(d=>d);
 const ahmad=await customer('0944300001','أحمد');
 await call(ahmad,'select customer_link($1,false)',[codes.sara]);
 const q=await call(ahmad,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
  [codes.sara,c.province,c.area,JSON.stringify([{product_id:ROSE,qty:2},{product_id:OIL,qty:1}]),'{}']);
 const old=(await call(ahmad,'select customer_submit_order($1,$2,$3::jsonb)',
  ['00000000-0000-4000-8000-00000000f011',q.quote.id,JSON.stringify(contact)])).order;
 await c.deliver(old.id);

 // Sara raises her profit on the rose and takes the oil out of her store.
 await c.call('Sara','select marketer_save_profit($1,$2)',[ROSE,9]);
 await republish(d=>({...d,hidden:[OIL]}));
 const r=await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[old.id,'{}']);
 assert.equal(r.status,'ok');
 const rose=r.lines.find(l=>l.product_id===ROSE), oil=r.lines.find(l=>l.product_id===OIL);
 assert.deepEqual([rose.qty,rose.then_unit_price,rose.now_unit_price,rose.change],[2,115,119,'up']);
 assert.deepEqual([oil.qty,oil.change,oil.reason,oil.name],[1,'missing','not_in_store','Oil']);
 assert.deepEqual(r.missing.map(l=>[l.product_id,l.reason]),[[OIL,'not_in_store']]);
 assert.deepEqual(r.quote.lines.map(l=>[l.product_id,l.qty,l.unit_price]),[[ROSE,2,119]]);
 assert.deepEqual(r.request.items,[{product_id:ROSE,qty:2}]);
 assert.equal(r.totals.now_total,245);
 assert.equal(await c.count('select count(*) n from customer_quotes where customer_id=(select customer_account_id from orders where id=$1)',[old.id]),2,
  'the preview keeps one quote: its last');

 // The oil is back in her store, but her area's stock is empty.
 await republish(d=>({...d,hidden:[]}));
 await c.raw('update stock set qty=0 where product_id=$1',[OIL]);
 const empty=await call(ahmad,'select customer_reorder_preview($1,$2::jsonb)',[old.id,'{}']);
 assert.deepEqual(empty.missing.map(l=>[l.product_id,l.reason]),[[OIL,'unavailable']]);
 assert.deepEqual(empty.quote.lines.map(l=>l.product_id),[ROSE]);
});
