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

test('customer addresses | one delivery lookup for thirty edits, parity, retirement and ordered errors',async t=>{
  const {PGlite}=await import('@electric-sql/pglite');
  const db=new PGlite();
  const {c,customer,call}=await shop(t,db,{beforeMigration:async file=>{
    if(!file.endsWith('_address_book_batch.sql'))return;
    const ddl=(await db.query("select pg_get_functiondef('public.customer_address_book(uuid,integer,jsonb)'::regprocedure) ddl")).rows[0].ddl;
    await db.exec(ddl.replace('FUNCTION public.customer_address_book(', 'FUNCTION public.old_address_book('));
  }});
  const a=await customer('0944300101','ريم'), b=await customer('0944300102','هالة');
  const read=(who,rev,items)=>call(who,'select '+(who===a?'old_address_book':'customer_address_book')+'($1,$2,$3::jsonb)',
    [userId(who),rev,items===null?null:JSON.stringify(items)]);
  const rows=Array.from({length:30},(_,i)=>({id:id(701+i),kind:'home',label:' عنوان '+i,province:c.province,area:c.area,detail:' شارع تجريبي '}));
  const compare=async(rev,items)=>{
    const original=await read(a,rev,items);
    assert.deepEqual(await read(b,rev,items),original);
    return original.entries;
  };
  const saved=await compare(0,rows);
  assert.equal(saved.length,30);
  const errors=async(items,message)=>{
    for(const who of [a,b])await assert.rejects(read(who,1,items),message);
  };
  await errors([{...rows[0],label:''},{...rows[1],area:'bad'}],/INVALID_ADDRESS/);
  await errors([{...rows[0],area:'bad'}],/invalid input syntax/);
  await errors([{...rows[0],area:id(991),province:'bad'}],/INVALID_AREA/);
  await errors([{...rows[0],province:'bad'}],/invalid input syntax/);
  await errors([{...rows[0],province:id(933)}],/INVALID_AREA/);
  await errors([...rows,rows[0]],/ADDRESS_LIMIT/);
  await db.exec('reset role; update captains set active=false');
  await errors([rows[0]],/AREA_UNSERVED/);
  await db.exec('reset role; update delivery_areas set active=false');
  await errors([rows[0]],/INVALID_AREA/);
  assert.deepEqual(await compare(1,[saved[12],saved[0]]),[saved[12],saved[0]]);
  assert.deepEqual(await compare(2,[]),[]);
  await db.exec('reset role');
  const src=(await db.query("select prosrc from pg_proc where oid='public.customer_address_book(uuid,integer,jsonb)'::regprocedure")).rows[0].prosrc;
  assert.equal((src.match(/join public\.delivery_areas/g)||[]).length,1);
  assert.doesNotMatch(src,/customer_area_check\(|area_served\(/);
});
