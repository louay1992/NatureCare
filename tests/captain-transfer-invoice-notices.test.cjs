const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

const admin='notice-admin@test', captain='notice-captain@test';
const source=id(10), destination=id(11), receiver=id(20), product=id(30);
const as=(db,email)=>db.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);
const one=async(db,sql,params=[])=>(await db.query(sql,params)).rows[0].v;
const action=(db,transfer,request,revision,name,payload={})=>one(db,'select stock_transfer_action($1,$2,$3,$4,$5::jsonb) v',
  [transfer,id(request),revision,name,JSON.stringify(payload)]);

test('captain is notified and pushed when a transfer ships, closes or is cancelled, and when an invoice is decided',async()=>{
  const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
  try{
    await bootstrap(db);
    for(const email of [admin,captain])await seedAccount(db,email);
    await db.exec(`insert into admins(email,auth_user_id) values('${admin}','${userId(admin)}');
      update warehouses set is_main=false where is_main;
      insert into warehouses(id,name,is_main) values('${source}','الرئيسي',true),('${destination}','المزة',false);
      insert into captains(id,name,email,warehouse_id,auth_user_id) values('${receiver}','كابتن الوجهة','${captain}','${destination}','${userId(captain)}');
      insert into products(id,name,price) values ('${product}','منتج أول',100);
      insert into stock(warehouse_id,product_id,qty) values ('${source}','${product}',100);
      insert into push_config values('fn_url','https://test.invalid'),('push_secret','synthetic-only') on conflict(key) do update set value=excluded.value;
      insert into push_subscriptions(endpoint,p256dh,auth,captain_id) values('https://test.invalid/captain','key','auth','${receiver}');`);
    const owner=async(sql,params=[])=>{
      const role=(await db.query('select current_user v')).rows[0].v;
      await db.exec('reset role');
      try{return (await db.query(sql,params)).rows;}finally{if(role!=='postgres')await db.exec(`set role ${role}`);}
    };
    const notices=()=>owner(`select kind,level,title,body,stock_transfer_id,inventory_invoice_id from notifications
      where captain_id=$1 order by created_at,title`,[receiver]);
    const pushes=async()=>(await owner('select payload from net.calls order by id')).map(r=>r.payload);

    await db.exec('set role authenticated');
    await as(db,admin);
    const draft={source_id:source,captain_id:receiver,items:[{product_id:product,qty:30}]};
    await action(db,id(100),1,0,'create',draft);
    await action(db,id(100),2,1,'prepare',{items:draft.items});
    assert.deepEqual(await notices(),[],'drafts and preparation stay silent');
    await action(db,id(100),3,2,'dispatch',{reference:'SHIP-1'});
    await action(db,id(100),3,2,'dispatch',{reference:'SHIP-1'});
    let rows=await notices();
    assert.equal(rows.length,1,'a replayed dispatch sends one notice');
    assert.equal(rows[0].kind,'stock_transfer');
    assert.equal(rows[0].level,'info');
    assert.equal(rows[0].stock_transfer_id,id(100));
    assert.match(rows[0].body,/^30 قطعة من الرئيسي في الطريق/);
    const push=(await pushes()).at(-1);
    assert.equal(push.captain_id,receiver);
    assert.equal(push.title,rows[0].title);

    await as(db,captain);
    assert.equal((await action(db,id(100),4,3,'receive',{items:[{product_id:product,received:30,damaged:0,missing:0,excess:0}]})).status,'completed');
    rows=await notices();
    assert.equal(rows.length,2);
    assert.equal(rows[1].level,'success');
    assert.match(rows[1].body,/أُغلقت المناقلة/);
    const visible=(await db.query('select kind,stock_transfer_id from notifications where captain_id=$1',[receiver])).rows;
    assert.equal(visible.length,2,'the captain reads both notices through the table policy');

    await as(db,admin);
    await action(db,id(101),5,0,'create',draft);
    await action(db,id(101),6,1,'prepare',{items:draft.items});
    await action(db,id(101),7,2,'cancel',{note:'تغيّر المسار'});
    rows=await notices();
    assert.equal(rows.length,3);
    assert.deepEqual([rows[2].level,rows[2].stock_transfer_id],['warn',id(101)]);
    await action(db,id(102),8,0,'create',draft);
    await action(db,id(102),9,1,'cancel',{note:'مسودة'});
    assert.equal((await notices()).length,3,'cancelling a draft the captain never saw stays silent');

    await db.exec(`reset role;
      insert into naturecare_private.inventory_invoices(id,warehouse_id,warehouse_name,reference,source,received_on,note,items,submitted_by,captain_id,submitter_name)
      values('${id(200)}','${destination}','المزة','INV-7','المورد',current_date,'','[]','${userId(captain)}','${receiver}','كابتن الوجهة'),
            ('${id(201)}','${destination}','المزة','INV-8','المورد',current_date,'','[]','${userId(captain)}','${receiver}','كابتن الوجهة');`);
    assert.equal((await notices()).filter(n=>n.inventory_invoice_id).length,0,'a captain is not told about their own submission');
    await db.exec(`update naturecare_private.inventory_invoices set status='approved',decided_at=now(),decided_by='${userId(admin)}' where id='${id(200)}';
      update naturecare_private.inventory_invoices set status='rejected',decided_at=now(),decided_by='${userId(admin)}',decision_note='الكمية لا تطابق' where id='${id(201)}';
      update naturecare_private.inventory_invoices set note='تعديل لاحق' where id='${id(200)}';`);
    const invoices=(await notices()).filter(n=>n.inventory_invoice_id);
    assert.equal(invoices.length,2,'a later edit of a decided invoice sends nothing');
    const approved=invoices.find(n=>n.inventory_invoice_id===id(200)), rejected=invoices.find(n=>n.inventory_invoice_id===id(201));
    assert.deepEqual([approved.kind,approved.level],['invoice_approved','success']);
    assert.match(approved.body,/مخزون المزة/);
    assert.deepEqual([rejected.kind,rejected.level],['invoice_rejected','warn']);
    assert.match(rejected.body,/^السبب: الكمية لا تطابق\. /);
    assert.equal((await pushes()).length,5,'each notice is pushed once');
    await db.exec(`insert into naturecare_private.inventory_invoices(id,warehouse_id,warehouse_name,reference,source,received_on,note,items,submitted_by,submitter_name,submitted_by_admin)
      values('${id(202)}','${destination}','المزة','INV-9','المورد',current_date,'','[]','${userId(admin)}','الإدارة',true)`);
    const added=(await notices()).filter(n=>n.inventory_invoice_id===id(202));
    assert.deepEqual(added.map(n=>[n.kind,n.level]),[['invoice_added','info']]);
    await db.exec('set role authenticated');
    await assert.rejects(db.query("select naturecare_private.notify_captain($1,'x','info','t','b')",[receiver]),/permission denied/);
  }finally{await db.close();}
});
