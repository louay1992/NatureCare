const {test}=require('node:test');
const assert=require('node:assert/strict');
const {shop,id}=require('./customer-fixture.cjs');
const {userId}=require('./database-fixture.cjs');

test('customer addresses | owner only, edits, concurrent version, validity, deletion and both delivery gates',async t=>{
  const {c,codes,customer,call}=await shop(t);
  const a=await customer('0944300001','أحمد'), b=await customer('0944300002','ليلى');
  const book=(who, revision=null, rows=null)=>call(who,'select customer_address_book($1,$2,$3::jsonb)',
    [userId(who),revision,rows && JSON.stringify(rows)]);
  const entry={id:id(701),kind:'home',label:'المنزل',province:c.province,area:c.area,detail:'شارع تجريبي'};
  assert.deepEqual(await book(a),{revision:0,entries:[]});
  assert.equal((await book(a,0,[entry])).entries[0].areaName,'Mazza');
  assert.deepEqual((await book(b)).entries,[]);
  await assert.rejects(call(b,'select customer_address_book($1)',[userId(a)]),/CUSTOMER_CHANGED/);
  await assert.rejects(book(a,0,[]),/ADDRESS_REVISION/);
  await assert.rejects(book(a,1,[entry,entry]),/ADDRESS_ID/);
  await assert.rejects(book(a,1,[{...entry,province:id(865)}]),/INVALID_AREA/);
  await assert.rejects(book(a,1,[{...entry,detail:'  '}]),/INVALID_ADDRESS/);
  assert.equal((await book(a,1,[{...entry,id:id(702),kind:'work',label:'العمل'},entry])).entries[0].label,'العمل');
  assert.deepEqual((await book(a,2,[])).entries,[]);
  await call(a,'select customer_link($1,false)',[codes.sara]);
  await c.db.exec('reset role');
  await c.raw("update delivery_provinces set name='دمشق' where id=$1",[c.province]);
  assert.equal((await c.raw("select naturecare_private.customer_zone_allowed('صابون / ريف دمشق فقط','دمشق') ok"))[0].ok,false);
  const quote=()=>call(a,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',
    [codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
  const q=await quote();
  assert.equal(q.status,'ok');
  await c.db.exec('reset role');
  await c.raw("update products set name='صابون / غير متوفر دمشق حمص' where id=$1",[id(1)]);
  await assert.rejects(quote(),/AREA_UNSERVED/);
  await assert.rejects(call(a,'select customer_submit_order($1,$2,$3::jsonb)',
    [id(771),q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone:'0944300001'},address:entry.detail})]),/AREA_UNSERVED/);
  assert.equal(await c.count('select count(*) n from orders'),0);
});
