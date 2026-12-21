// Automatic catalogue rankings on the real migration chain: «وصل حديثاً» from the first publication date and
// «الأكثر طلباً» from delivered pieces net of returns in a window the administration sets. The marketer sees ranks
// and the «new» flag, never company sales figures.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('catalogue rankings: first publication, best sellers net of returns, settings and access',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'rank-admin@test',sup:'rank-sup@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const saveProduct=(pid,create,data)=>one('select commerce_save_product($1,$2,$3::jsonb)',[pid,create,JSON.stringify(data)]);
 const adminCat=async()=>{await as('admin');return one('select admin_catalogue()');};
 // The app's ranks and ranking settings come from the nightly snapshot (20261221160000_catalogue_rank_snapshot.sql):
 // these rules are the night's, so run the night before reading. The daytime behaviour is in catalogue-rank-snapshot.
 const appCat=async()=>{await db.exec('reset role');await db.query('select naturecare_private.refresh_catalogue_ranks()');
  await as('marketer');return one('select commerce_catalog()');};
 const img=n=>`https://cdn.example/${n}.webp`;
 let category;
 const ready=(name,extra={})=>({name,price:'100',price_usd:'1',cost:'40',cost_usd:'0.4',max_order_qty:'50',marketer_points:'0',supervisor_points:'0',category_id:category,
  sales_unit:'قطعة',profit_cap:'20',summary:'ملخص',media:[{kind:'image',url:img(name),role:'card'}],published:true,...extra});
 const A=id(1),B=id(2),C=id(3),D=id(4),E=id(5);
 let orderNo=500;
 const deliver=async(items,{status='delivered',daysAgo=1,returned={}}={})=>{
  const oid=id(orderNo++);
  await db.exec('reset role');
  await db.query(`insert into orders(id,customer_name,customer_phone,status,items_total,list_total,total,delivered_at)
   values($1,'Customer '||$4,'0999'||lpad($4,6,'0'),$2,0,0,0,case when $2 in ('delivered','returned') then now()-make_interval(days=>$3) end)`,[oid,status,daysAgo,String(orderNo)]);
  // A recorded partial return, as the return path leaves it (its own guard flag).
  await db.query("select set_config('naturecare.personal_return',$1,false)",[oid]);
  for(const [pid,qty] of Object.entries(items))
   await db.query('insert into order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty) values($1,$2,$3,100,100,$4)',[oid,pid,qty,returned[pid]||0]);
  await db.query("select set_config('naturecare.personal_return','',false)");
 };
 try{
  await bootstrap(db,{beforeMigration:async file=>{
   if(!file.endsWith('_catalogue_stability.sql'))return;
   await db.exec(`insert into public.products(id,name,price,active,app_published,published_at)
     values ('${id(901)}','Launch',100,false,false,'2026-12-18T23:59:59+03'),
            ('${id(902)}','After launch',100,false,false,'2026-12-19T00:00:00+03'),
            ('${id(903)}','Imported draft',100,false,false,null);
     insert into naturecare_private.marketer_tier_versions(revision,enabled,bands)
       select 6,false,bands from naturecare_private.marketer_tier_versions where revision=1;
     insert into naturecare_private.marketer_tier_products(revision,product_id) values(6,'${id(903)}'),(6,'${id(904)}');`);
  }});
  await t.test('freeze the launch cohort and imported drafts but leave later additions eligible',async()=>{
   const ids=await one('select jsonb_agg(product_id order by product_id) from naturecare_private.initial_catalogue');
   assert.deepEqual(ids,[id(901),id(903)]);
   assert.equal(await one('select published_at from products where id=$1',[id(903)]),null);
  });
  for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values('${userId(emails.sup)}','${id(81)}','${userId(emails.admin)}','supervisor','Salma','0911000081');`);
  await as('admin');
  const province=await save('province',null,{name:'Damascus'});category=await save('category',null,{name:'Skin'});await save('limits',null,{min:5,max:15});
  const team=await save('team',null,{name:'Team',join_code:'RANKTEAM26',supervisor_email:emails.sup,default_margin:10});
  const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[id(20),'marketer','Mira','0900000301',province,team,null,[],null,null,null,null,null,null]);
  await db.exec('reset role');
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(120),prepared.email,{nc_staff_request:id(20),sales_role:'marketer'}]);
  await seedSession(db,id(120));managed.marketer={email:prepared.email,uid:id(120)};
  const member=await one('select id from marketer_memberships where auth_user_id=$1',[id(120)]);
  await as('sup');await one('select commerce_decide_member($1,true)',[member]);

  await t.test('the first publication is stamped once; saving, hiding and publishing again keep it',async()=>{
   await as('admin');
   for(const [pid,name] of [[A,'Aloe'],[B,'Basil'],[C,'Cedar'],[D,'Date']])await saveProduct(pid,true,ready(name));
   await saveProduct(E,true,ready('Elder',{published:false}));
   let products=(await adminCat()).products;
   const stamp=pid=>products.find(p=>p.id===pid).published_at;
   assert.ok(stamp(A),'publishing stamps the date');
   assert.equal(stamp(E),null,'a draft has no publication date');
   await db.exec('reset role');
   await db.query("update products set published_at=now()-interval '20 days' where id=$1",[C]);
   const first=(await adminCat()).products.find(p=>p.id===C).published_at;
   await saveProduct(C,false,ready('Cedar',{published:false}));
   await saveProduct(C,false,ready('Cedar'));
   products=(await adminCat()).products;
   assert.equal(stamp(C),first,'hiding and publishing again keep the first publication');
  });

  await t.test('best sellers count delivered pieces net of returns inside the window; new means published within the window',async()=>{
   await deliver({[A]:5},{returned:{[A]:2}});
   await deliver({[B]:4});
   await deliver({[C]:9},{status:'cancelled'});
   await deliver({[C]:6},{status:'returned'});
   await deliver({[D]:10},{daysAgo:40});
   await deliver({[A]:1,[B]:1},{status:'in_delivery'});
   const app=await appCat(),p=pid=>app.products.find(x=>x.id===pid);
   assert.deepEqual(app.rankings,{new_count:20,new_days:30,popular_days:30,popular_count:12});
   assert.deepEqual([p(B).popular_rank,p(A).popular_rank,p(C).popular_rank,p(D).popular_rank],[1,2,null,null],
    'B sold 4, A sold 5 minus 2 returned; cancelled, returned and old orders do not count');
   assert.deepEqual([p(A).fresh,p(C).fresh],[true,true],'published today and 20 days ago are both new in a 30-day window');
   assert.ok(app.products.every(x=>!('sold' in x)&&!('sold_30d' in x)&&!('published_at' in x)),'no sales figures or dates reach the marketer');
   assert.equal(p(E),undefined,'a draft is not in the app catalogue');
   const admin=(await adminCat()).products,q=pid=>admin.find(x=>x.id===pid);
   assert.deepEqual([q(A).sold_30d,q(B).sold_30d,q(C).sold_30d,q(D).sold_30d].map(Number),[3,4,0,0],'the console shows delivered pieces net of returns');
   assert.deepEqual([q(B).popular_rank,q(A).popular_rank,q(E).popular_rank],[1,2,null]);
  });

  await t.test('the administration sets the windows and the size of the list; values are checked; only the administration saves them',async()=>{
   await as('marketer');
   await assert.rejects(one('select admin_save_catalogue_rankings($1::jsonb)',[JSON.stringify({new_days:7,popular_days:60,popular_count:3})]),/غير مسموح|الإدارة/);
   await as('admin');
   for(const bad of [{new_days:0,popular_days:30,popular_count:12},{new_days:30,popular_days:400,popular_count:12},{new_days:30,popular_days:30,popular_count:1},{new_days:'x',popular_days:30,popular_count:12}])
    await assert.rejects(one('select admin_save_catalogue_rankings($1::jsonb)',[JSON.stringify(bad)]),/أيام|عدد|قيمة/);
   const saved=await one('select admin_save_catalogue_rankings($1::jsonb)',[JSON.stringify({new_days:7,popular_days:60,popular_count:3})]);
   assert.deepEqual(saved,{new_count:20,new_days:7,popular_days:60,popular_count:3});
   assert.deepEqual((await adminCat()).rankings,{new_count:20,new_days:7,popular_days:60,popular_count:3});
   const app=await appCat(),p=pid=>app.products.find(x=>x.id===pid);
   assert.deepEqual([p(D).popular_rank,p(B).popular_rank,p(A).popular_rank],[1,2,3],'a 60-day window takes in the older order');
   assert.deepEqual([p(A).fresh,p(C).fresh],[true,false],'a 7-day window drops the product published 20 days ago');
   const olderProduct=(await adminCat()).products.find(x=>x.id===D);
   assert.equal(olderProduct.popular_rank,1,'the console uses the configured ranking window too');
   assert.equal(olderProduct.sold_30d,0,'the console count still uses its separate 30-day window');
   await as('admin');
   await one('select admin_save_catalogue_rankings($1::jsonb)',[JSON.stringify({new_days:7,popular_days:60,popular_count:2})]);
   assert.equal((await appCat()).products.find(x=>x.id===A).popular_rank,null,'only the chosen number of products is ranked');
  });

  await t.test('the change is written to the commerce audit log',async()=>{
   await db.exec('reset role');
   const n=await one("select count(*)::int from commerce_audit_log where entity_kind='commerce_settings'");
   assert.ok(n>=2,'settings changes are recorded');
  });

  await t.test('only the newest eligible family qualifies, initial and imported products are excluded',async()=>{
   await db.exec('reset role');
   await db.query('insert into naturecare_private.initial_catalogue(product_id) values ($1),($2)',[B,D]);
   await as('admin');
   const set=n=>one('select admin_save_catalogue_rankings($1::jsonb)',[JSON.stringify({new_count:n,new_days:30,popular_days:30,popular_count:10})]);
   for(const invalid of [0,101,null])await assert.rejects(set(invalid),/عدد المنتجات الجديدة/);
   assert.equal((await set(1)).new_count,1);
   const latest=await appCat();
   assert.deepEqual(latest.products.filter(p=>p.fresh).map(p=>[p.id,p.fresh_rank]),[[A,1]]);
   assert.equal(latest.products.some(p=>'arrival_excluded' in p),false);
   const admin=await adminCat();
   assert.equal(admin.products.find(p=>p.id===B).arrival_excluded,true);
   assert.equal(admin.products.find(p=>p.id===B).fresh,false);
   await as('marketer');await assert.rejects(one('select * from naturecare_private.initial_catalogue'),/permission denied/);
  });
 }finally{await db.close();}
});
