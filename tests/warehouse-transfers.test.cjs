const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

const admin='transfer-admin@test', captain='transfer-captain@test', other='transfer-neighbor@test';
const source=id(10), destination=id(11), receiver=id(20), product=id(30), product2=id(31);
const item=(product_id,qty)=>({product_id,qty});
const receipt=(received,damaged=0,missing=0,excess=0,product_id=product)=>({product_id,received,damaged,missing,excess});
const draft={source_id:source,captain_id:receiver,items:[item(product,100),item(product2,10)]};

async function fixture(db){
  await bootstrap(db);
  for(const email of [admin,captain,other])await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id) values('${admin}','${userId(admin)}');
    update warehouses set is_main=false where is_main;
    insert into warehouses(id,name,is_main) values('${source}','الرئيسي',true),('${destination}','المزة',false);
    insert into captains(id,name,email,warehouse_id,auth_user_id) values
      ('${receiver}','كابتن الوجهة','${captain}','${destination}','${userId(captain)}'),
      ('${id(21)}','كابتن آخر','${other}','${destination}','${userId(other)}');
    insert into products(id,name,price) values ('${product}','منتج أول',100),('${product2}','منتج ثانٍ',200);
    insert into stock(warehouse_id,product_id,qty) values ('${source}','${product}',100),('${source}','${product2}',5);`);
}
const as=(db,email)=>db.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);
const one=async(db,sql,params=[])=>(await db.query(sql,params)).rows[0].v;
const action=(db,transfer,request,revision,name,payload={})=>one(db,'select stock_transfer_action($1,$2,$3,$4,$5::jsonb) v',
  [transfer,id(request),revision,name,JSON.stringify(payload)]);
const details=(db,transfer)=>one(db,'select stock_transfer_details($1) v',[transfer]);
const inventory=(db,warehouse)=>one(db,'select admin_inventory_page($1) v',[warehouse]);
const page=(db,warehouse=null,status='all')=>one(db,'select stock_transfer_page($1,$2) v',[warehouse,status]);

test('warehouse transfer reserves shared stock, ships once, receives partial counts and settles with full audit',async()=>{
  const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
  const transfer=id(100);
  try{
    await fixture(db);
    await db.exec('set role authenticated');
    await as(db,admin);
    assert.equal((await action(db,transfer,201,0,'create',draft)).status,'draft');
    const label=(await details(db,transfer)).transfer_no;
    assert.equal((await action(db,transfer,201,0,'create',draft)).revision,1);
    await assert.rejects(action(db,transfer,201,0,'create',{...draft,note:'different'}),/مفتاح الإرسال/);
    await assert.rejects(action(db,transfer,202,1,'prepare',{items:draft.items}),/غير كافية/);
    assert.equal((await inventory(db,source)).rows.find(x=>x.product_id===product).reserved,0);
    assert.equal((await details(db,transfer)).revision,1);
    await action(db,transfer,203,1,'edit',{...draft,note:'عد القطع'});
    assert.equal((await details(db,transfer)).transfer_no,label);
    const prepared={items:[item(product,100),item(product2,0)]};
    await action(db,transfer,204,2,'prepare',prepared);
    const counts=async (warehouse,p=product)=>{
      const row=(await inventory(db,warehouse)).rows.find(x=>x.product_id===p);
      return [row.qty,row.reserved,row.available];
    };
    assert.deepEqual(await counts(source),[100,100,0]);
    await assert.rejects(db.query('select adjust_stock($1,$2,99,null)',[source,product]),/محجوز/);
    await assert.rejects(db.query('select transfer_stock($1,$2,$3,1,null)',[source,destination,product]),/محجوز/);
    await as(db,captain);
    assert.deepEqual((await page(db)).rows,[]);
    await assert.rejects(details(db,transfer),/غير متاحة/);
    await as(db,admin);
    await action(db,transfer,205,3,'reopen');
    assert.deepEqual(await counts(source),[100,0,100]);
    await action(db,transfer,206,4,'prepare',prepared);
    await action(db,transfer,207,5,'dispatch',{reference:'SHIP-100'});
    await action(db,transfer,207,5,'dispatch',{reference:'SHIP-100'});
    assert.deepEqual(await counts(source),[0,0,0]);
    assert.deepEqual(await counts(destination),[0,0,0]);
    assert.equal((await page(db,destination,'in_transit')).rows[0].remaining,100);
    await as(db,other);
    assert.equal((await page(db)).total,0);
    await assert.rejects(details(db,transfer),/غير متاحة/);
    await assert.rejects(action(db,transfer,208,6,'receive',{items:[receipt(2)]}),/غير متاحة/);
    await as(db,captain);
    await assert.rejects(db.query('select * from stock_transfer_events'),/permission denied/);
    await assert.rejects(action(db,transfer,208,6,'settle'),/غير مسموح/);
    await assert.rejects(action(db,transfer,208,6,'receive',{items:[receipt(101)]}),/تتجاوز/);
    await assert.rejects(action(db,transfer,208,6,'receive',{items:[receipt(65,2,0,1)]}),/سبب فرق/);
    await assert.rejects(action(db,transfer,208,6,'receive',{items:[receipt(65),receipt(1,0,0,0,product2)]}),/كميات العد/);
    assert.equal((await details(db,transfer)).items.find(i=>i.product_id===product).received,0);
    const first={items:[receipt(65)]};
    assert.equal((await action(db,transfer,208,6,'receive',first)).status,'partial');
    const second={items:[receipt(31,2,2,1)],note:'تلف قطعتين ونقص قطعتين وقطعة إضافية من شحنة أخرى'};
    assert.equal((await action(db,transfer,209,7,'receive',second)).status,'partial');
    assert.equal((await action(db,transfer,208,6,'receive',first)).revision,7);
    await assert.rejects(action(db,transfer,210,7,'receive',second),/تغيّرت/);
    const partial=(await details(db,transfer)).items.find(i=>i.product_id===product);
    assert.deepEqual([partial.shipped,partial.remaining,partial.received,partial.damaged,partial.missing,partial.excess],[100,0,96,2,2,1]);
    await as(db,admin);
    assert.deepEqual(await counts(destination),[96,0,96]);
    const settle=(request,revision,bucket,outcome,qty)=>action(db,transfer,request,revision,'settle',
      {product_id:product,bucket,outcome,qty,note:'تسوية بعد مطابقة الجرد'});
    await assert.rejects(settle(210,8,'excess','receive',1),/لا يطابق/);
    await settle(210,8,'damaged','write_off',2);
    await settle(211,9,'missing','receive',1);
    await settle(212,10,'missing','return',1);
    assert.equal((await settle(213,11,'excess','close_excess',1)).status,'completed');
    await assert.rejects(action(db,transfer,214,12,'receive',{items:[receipt(1)]}),/غير مفتوحة/);
    const final=await details(db,transfer), finalItem=final.items.find(i=>i.product_id===product);
    assert.deepEqual([finalItem.received,finalItem.returned,finalItem.written_off],[97,1,2]);
    assert.deepEqual(await counts(source),[1,0,1]);
    assert.deepEqual(await counts(destination),[97,0,97]);
    assert.equal(final.events.filter(e=>e.action==='receive').length,2);
    assert.equal(final.events.find(e=>e.revision===8).payload.items[0].excess,1);
    assert.equal(final.events.find(e=>e.revision===8).actor,'كابتن الوجهة');
    const movements=await one(db,'select admin_inventory_movements($1) v',[destination]);
    assert.deepEqual(movements.rows.map(r=>r.qty).sort((a,b)=>a-b),[1,31,65]);
    assert.ok(movements.rows.every(m=>m.stock_transfer_id===transfer&&m.transfer_no===label));
    assert.equal((await settle(214,12,'received','reverse_receipt',3)).status,'partial');
    assert.deepEqual(await counts(destination),[94,0,94]);
    const corrected=await details(db,transfer);
    assert.equal(corrected.items.find(i=>i.product_id===product).remaining,3);
    assert.equal(corrected.events.find(e=>e.revision===8).payload.items[0].received,31);
  }finally{await db.close();}
});

test('cancellation releases a hold and a shipped return restores only confirmed source pieces',async()=>{
  const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
  try{
    await fixture(db);
    await db.exec('set role authenticated');
    await as(db,admin);
    const payload={...draft,items:[item(product,100)]};
    const create=async(transfer)=>{
      await action(db,transfer,301,0,'create',payload);
      await action(db,transfer,302,1,'prepare',{items:payload.items});
    };
    await create(id(101));
    await action(db,id(101),303,2,'cancel',{note:'إلغاء قبل خروج الشحنة'});
    await create(id(102));
    await action(db,id(102),303,2,'dispatch',{reference:'REF-102'});
    const returned={product_id:product,bucket:'remaining',outcome:'return',qty:40,note:'عادت سليمة إلى المستودع الرئيسي'};
    assert.equal((await action(db,id(102),304,3,'settle',returned)).status,'partial');
    await action(db,id(102),304,3,'settle',returned);
    const result=(await details(db,id(102))).items[0];
    assert.deepEqual([result.remaining,result.returned],[60,40]);
    assert.equal((await inventory(db,source)).rows.find(r=>r.product_id===product).qty,40);
    assert.equal((await inventory(db,destination)).rows.find(r=>r.product_id===product).qty,0);
  }finally{await db.close();}
});
