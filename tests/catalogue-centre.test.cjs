// Catalogue centre on the real migration chain: content, tags, media roles, readiness and status, bulk publishing
// that skips unready products, archive, marketing collections with schedule, related products, the marketer app
// catalogue, the product history, and access.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('catalogue centre: collections, content, media roles, readiness, bulk, archive, app catalogue, history',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'cat-admin@test',sup:'cat-sup@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const saveProduct=(pid,create,data)=>one('select commerce_save_product($1,$2,$3::jsonb)',[pid,create,JSON.stringify(data)]);
 const cat=async()=>{await as('admin');return one('select admin_catalogue()');};
 const prod=async pid=>(await cat()).products.find(p=>p.id===pid);
 const img=n=>`https://cdn.example/${n}.webp`;
 let category,team;
 const base=(name,extra={})=>({name,price:'100',price_usd:'1',cost:'40',cost_usd:'0.4',max_order_qty:'5',marketer_points:'0',supervisor_points:'0',category_id:category,
  sales_unit:'قطعة',profit_cap:'20',published:false,media:[],...extra});
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into warehouses(id,name) values('${id(3)}','W1');
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values('${userId(emails.sup)}','${id(81)}','${userId(emails.admin)}','supervisor','Salma','0911000081');`);
  await as('admin');
  const province=await save('province',null,{name:'Damascus'});category=await save('category',null,{name:'Skin'});await save('limits',null,{min:5,max:15});
  team=await save('team',null,{name:'Team',join_code:'CATTEAM26',supervisor_email:emails.sup,default_margin:10});
  const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[id(20),'marketer','Mira','0900000301',province,team,null,[],null,null,null,null,null,null]);
  await db.exec('reset role');
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(120),prepared.email,{nc_staff_request:id(20),sales_role:'marketer'}]);
  await seedSession(db,id(120));managed.marketer={email:prepared.email,uid:id(120)};
  const member=await one('select id from marketer_memberships where auth_user_id=$1',[id(120)]);
  await as('sup');await one('select commerce_decide_member($1,true)',[member]);
  await db.query(`insert into stock(warehouse_id,product_id,qty) select '${id(3)}',x,0 from unnest($1::uuid[]) x`,[[]]);

  const ROSE=id(1),OIL=id(2),SOAP=id(4),OLD=id(5);
  await t.test('content, tags and media with roles are saved; readiness and status are explained',async()=>{
   await as('admin');
   await saveProduct(ROSE,true,base('Rose',{summary:'ماء ورد طبيعي',description:'تفاصيل',usage:'رشّ على الوجه',ingredients:'ماء ورد',warnings:'للاستخدام الخارجي',
    tags:[' ترطيب ','ترطيب','بشرة'],media:[{kind:'image',url:img('detail'),alt:'تفصيل',role:'detail',thumb_url:img('detail-t'),width:1200,height:1200,bytes:120000,mime:'image/webp'},
     {kind:'image',url:img('cover'),alt:'غلاف',role:'card',thumb_url:img('cover-t'),width:800,height:800,bytes:80000,mime:'image/webp'},{kind:'image',url:img('x'),role:'card'}]}));
   let p=await prod(ROSE);
   assert.deepEqual([p.summary,p.usage,p.ingredients,p.warnings],['ماء ورد طبيعي','رشّ على الوجه','ماء ورد','للاستخدام الخارجي']);
   assert.deepEqual(p.tags,['بشرة','ترطيب'],'tags are trimmed and unique');
   assert.deepEqual(p.media.map(m=>m.role),['detail','card',''],'one card cover at most');
   assert.deepEqual([p.media[1].thumb_url,p.media[1].width,Number(p.media[1].bytes),p.media[1].mime],[img('cover-t'),800,80000,'image/webp']);
   assert.deepEqual(p.issues,[]);assert.equal(p.status,'draft');
   await assert.rejects(saveProduct(OIL,true,base('Oil',{media:[{kind:'spin360',frames:[img('f1'),img('f2')]}]})),/check constraint/,'a 360 view needs 8 to 120 frames');
   await saveProduct(OIL,true,base('Oil',{media:[{kind:'video',url:'https://cdn.example/oil.mp4',role:'video_cover'}]}));
   p=await prod(OIL);
   assert.deepEqual(p.issues.sort(),['content','cover'].sort(),'a video alone is not a cover; summary or details needed');
   await saveProduct(SOAP,true,base('Soap',{profit_cap:''}));
   assert.deepEqual((await prod(SOAP)).issues.sort(),['content','cover','profit_cap'].sort());
   const c=await cat();assert.deepEqual(c.tags,['بشرة','ترطيب']);
  });

  await t.test('bulk publishing skips products that are not ready and says why; a published product with gaps is shown as such',async()=>{
   await as('admin');
   const r=await one('select admin_products_bulk($1,$2,null)',[[ROSE,OIL,SOAP],'publish']);
   assert.deepEqual(r.done,[ROSE]);
   assert.deepEqual(r.skipped.map(s=>[s.name,s.issues.sort()]).sort(),[['Oil',['content','cover']],['Soap',['content','cover','profit_cap']]]);
   assert.equal((await prod(ROSE)).status,'published');
   await saveProduct(ROSE,false,base('Rose',{published:true,summary:'',description:'',media:[{kind:'image',url:img('cover'),role:'card'}]}));
   assert.equal((await prod(ROSE)).status,'published_issues','published but missing content: not shown as fully published');
   await saveProduct(ROSE,false,base('Rose',{published:true,summary:'ماء ورد طبيعي',media:[{kind:'image',url:img('cover'),role:'card'}]}));
   assert.equal((await prod(ROSE)).status,'published');
  });

  await t.test('archive keeps the product for order history and never publishes it; stop hides it from sale',async()=>{
   await as('admin');
   await saveProduct(OLD,true,base('Old',{summary:'قديم',media:[{kind:'image',url:img('cover')}]}));
   await assert.rejects(saveProduct(OLD,false,base('Old',{summary:'قديم',archived:true,published:true})),/المؤرشف لا يُنشر/);
   await one('select admin_products_bulk($1,$2,null)',[[OLD],'publish']);
   await one('select admin_products_bulk($1,$2,null)',[[OLD],'archive']);
   let p=await prod(OLD);assert.deepEqual([p.status,p.app_published,!!p.archived_at],['archived',false,true]);
   assert.deepEqual((await one('select admin_products_bulk($1,$2,null)',[[OLD],'publish'])).skipped[0].issues,['archived']);
   await one('select admin_products_bulk($1,$2,null)',[[OLD],'unarchive']);
   assert.equal((await prod(OLD)).status,'draft');
   assert.equal((await prod(OLD)).media[0].shared,1,'the same file is used by another product, so it is never deleted with this one');
   await one('select admin_products_bulk($1,$2,null)',[[OLD],'stop']);assert.equal((await prod(OLD)).status,'stopped');
  });

  await t.test('marketing collections: scheduled, active, ended; only products on sale reach the app',async()=>{
   await as('admin');
   const now=Date.now(),iso=ms=>new Date(now+ms).toISOString();
   const picks=id(61),soon=id(62),past=id(63);
   await one('select admin_save_collection($1,$2::jsonb)',[picks,JSON.stringify({name:'اختيارات الإدارة',kind:'curated',active:true,product_ids:[OIL,ROSE]})]);
   await one('select admin_save_collection($1,$2::jsonb)',[soon,JSON.stringify({name:'حملة الشتاء',kind:'campaign',active:true,starts_at:iso(86400e3),ends_at:iso(10*86400e3),product_ids:[ROSE]})]);
   await one('select admin_save_collection($1,$2::jsonb)',[past,JSON.stringify({name:'حملة منتهية',kind:'campaign',active:true,starts_at:iso(-10*86400e3),ends_at:iso(-86400e3),product_ids:[ROSE]})]);
   await assert.rejects(one('select admin_save_collection($1,$2::jsonb)',[id(64),JSON.stringify({name:'x',starts_at:iso(10),ends_at:iso(5)})]),/بعد بدايتها/);
   const c=await cat();
   assert.deepEqual(c.collections.map(x=>[x.name,x.status]).sort(),[['اختيارات الإدارة','active'],['حملة الشتاء','scheduled'],['حملة منتهية','ended']].sort());
   assert.deepEqual(c.collections.find(x=>x.id===picks).product_ids,[OIL,ROSE],'the administration order');
   assert.deepEqual((await prod(ROSE)).collections.sort(),[picks,soon,past].sort());
   // A product joins and leaves collections from its own form, and in bulk.
   await saveProduct(SOAP,false,base('Soap',{profit_cap:'',collections:[picks]}));
   assert.ok(((await cat()).collections.find(x=>x.id===picks).product_ids).includes(SOAP));
   await one('select admin_products_bulk($1,$2,$3)',[[SOAP],'remove_collection',picks]);
   assert.ok(!((await cat()).collections.find(x=>x.id===picks).product_ids).includes(SOAP));
   await as('marketer');
   const app=await one('select commerce_catalog()');
   assert.deepEqual(app.collections.map(x=>x.name),['اختيارات الإدارة'],'only the active collection');
   assert.deepEqual(app.collections[0].product_ids,[ROSE],'Oil is not published, so it is not shown');
  });

  await t.test('the app catalogue: content, tags, card cover first, related products only when on sale',async()=>{
   await as('admin');
   await saveProduct(ROSE,false,base('Rose',{published:true,summary:'ماء ورد طبيعي',usage:'رشّ',tags:['ترطيب'],complements:[OIL,OLD],alternatives:[OLD],
    media:[{kind:'image',url:img('detail'),role:'detail'},{kind:'image',url:img('cover'),role:'card',thumb_url:img('cover-t')}]}));
   await assert.rejects(saveProduct(ROSE,false,base('Rose',{complements:[ROSE]})),/مرتبط غير صالح/);
   let p=await prod(ROSE);assert.deepEqual([p.complements,p.alternatives],[[OIL,OLD],[OLD]]);
   await as('marketer');
   const app=await one('select commerce_catalog()'),r=app.products.find(x=>x.id===ROSE);
   assert.deepEqual([r.summary,r.usage,r.tags],['ماء ورد طبيعي','رشّ',['ترطيب']]);
   assert.deepEqual(r.media.map(m=>m.role),['card','detail'],'the card cover comes first');
   assert.equal(r.media[0].thumb,img('cover-t'));
   assert.deepEqual([r.complements,r.alternatives],[[],[]],'related products that are not on sale are not suggested');
   assert.equal(Number(r.price),110,'prices unchanged: product price plus the team margin');
   assert.ok(!app.products.some(x=>x.id===OLD),'stopped or archived products are not in the app');
  });

  await t.test('marketer ceilings: tiered per team unit, same preview, protected edits and rollback',async()=>{
   const {marketerCeiling,tierNumber}=await import('../console-supervisor-pricing.js');
   const original=(await cat()).marketer_tiers;
   const update=(x)=>one('select admin_save_marketer_tiers($1::jsonb)',[JSON.stringify(x)]);
   assert.equal(original.enabled,false);
   assert.equal(tierNumber('١٢٫٥٠'),12.5);
   assert.ok(Number.isNaN(tierNumber('12.511')));
   assert.deepEqual(original.product_ids,[]);
   for(const product_ids of [[],[ROSE,ROSE],[id(5555)]]){
    await assert.rejects(update({...original,enabled:true,product_ids}),/اختر|قائمة/);
   }
   const rule=await update({...original,enabled:true,product_ids:[ROSE]});
   assert.deepEqual(rule.product_ids,[ROSE]);
   await assert.rejects(update(original),/جلسة أخرى/);
   for(const bands of [[],[{until:10,rate:2}],[{until:null,rate:-1}],[{until:null,rate:0.001}],
    [{until:20,rate:25},{until:20,rate:30},{until:null,rate:0}]]){
    await assert.rejects(update({...rule,bands}),/شرائح|شريحة|حدود/);
   }
   await db.exec('reset role');
   for(const [price,rate,cap] of [[0.01,50,0],[500,50,250],[501,50,250.35],[900,50,390],[1000,50,425],[1000.05,50,425.01],
    [2000,50,675],[3000,50,825],[3000,7,210],[3000,0,0]]){
    assert.equal(Number(await one('select naturecare_private.marketer_ceiling($1,$2,$3)',[price,rate,ROSE])),cap);
    assert.equal(marketerCeiling(price,rate,rule),cap);
   }
   await as('admin');
   await db.exec('reset role');
   assert.equal(Number(await one('select naturecare_private.marketer_ceiling(900,50,$1)',[OIL])),450);
   await as('admin');
   const next=await update({...rule,bands:[{until:50,rate:10},{until:null,rate:5}]});
   assert.deepEqual((await cat()).marketer_tiers,next);
   const item=async()=>{await as('marketer');return (await one('select commerce_catalog()')).products.find(p=>p.id===ROSE);};
   const row=await item();
   assert.deepEqual([row.price,row.max_profit],[110,8]);
   await assert.rejects(update(next),/صلاحية/);
   await assert.rejects(one('select marketer_save_profit($1,$2)',[ROSE,8.01]),/سقف/);
   await as('admin');
   const changed=await update({...next,product_ids:[OIL]});
   assert.equal((await item()).max_profit,22);
   await as('admin');await update({...original,revision:changed.revision});
   assert.equal((await item()).max_profit,22);
  });

  await t.test('history: who changed which fields, media, collections and relations',async()=>{
   await as('admin');
   const h=await one('select admin_product_history($1)',[ROSE]);
   const update=h.find(e=>e.kind==='products'&&e.action==='UPDATE'&&e.fields.includes('summary'));
   assert.ok(update,'a content change lists the field');assert.equal(update.actor,emails.admin);
   assert.ok(!h.some(e=>e.fields.includes('updated_at')));
   assert.ok(h.some(e=>e.kind==='product_media'&&e.action==='INSERT'));
   assert.ok(h.some(e=>e.kind==='product_collection_items'&&e.collection==='اختيارات الإدارة'));
   assert.ok(h.some(e=>e.kind==='product_relations'));
  });

  await t.test('audit log: filtered and paged on the server, naming the record, the actor and the changed fields',async()=>{
   await as('admin');
   const all=await one('select admin_audit($1::jsonb,$2,$3)',['{}',5,0]);
   assert.ok(Number(all.total)>5&&all.rows.length===5&&all.kinds.includes('product_collections'));
   const rose=await one('select admin_audit($1::jsonb,50,0)',[JSON.stringify({kind:'products',action:'UPDATE',search:'Rose'})]);
   assert.ok(rose.rows.length>0&&rose.rows.every(r=>r.kind==='products'&&r.action==='UPDATE'&&r.name==='Rose'));
   assert.ok(rose.rows.some(r=>r.fields.includes('summary'))&&rose.rows.every(r=>!r.fields.includes('updated_at')));
   assert.equal(rose.rows[0].actor,emails.admin);
   const next=await one('select admin_audit($1::jsonb,$2,$3)',['{}',5,5]);assert.notEqual(next.rows[0].id,all.rows[0].id,'the next page');
   assert.equal(Number((await one('select admin_audit($1::jsonb)',[JSON.stringify({to:'2020-01-01'})])).total),0);
   await assert.rejects(one('select admin_audit($1::jsonb)',[JSON.stringify({from:'x'})]),/تاريخ/);
  });

  await t.test('only the full administration manages the catalogue',async()=>{
   for(const role of ['marketer','sup']){
    await as(role);
    await assert.rejects(one('select admin_catalogue()'),/الإدارة/);
    await assert.rejects(one('select admin_products_bulk($1,$2,null)',[[ROSE],'archive']),/الإدارة/);
    await assert.rejects(one('select admin_save_collection($1,$2::jsonb)',[id(70),'{"name":"x"}']),/الإدارة/);
    await assert.rejects(one("select admin_audit('{}'::jsonb)"),/الإدارة/);
   }
   await db.exec('reset role;set role authenticated');
   await assert.rejects(db.query('select * from product_collections'),/permission denied/);
   await db.exec('reset role');
  });
 }finally{await db.close();}
});
