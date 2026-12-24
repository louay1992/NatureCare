// The console's large lists read as changes only, on the real migration chain: admin_products_sync(),
// commerce_admin_data_sync() and admin_catalogue_sync() answer with what differs from what the browser holds, and
// console-kept.js puts the list together again. What the console then shows must be, every time, exactly what the whole
// read answers at that moment: same rows, same values, same order.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

// admin_products() orders by name alone, so two products of one name have no order of their own there: the companion takes
// their ids for it.
const FULL={products:'select coalesce(json_agg(p order by p.name,p.id),\'[]\') r from admin_products() p',commerce:'select commerce_admin_data() r',catalogue:'select admin_catalogue() r'};
const SYNC={products:'admin_products_sync',commerce:'commerce_admin_data_sync',catalogue:'admin_catalogue_sync'};

test('console lists | what is put together from the changes is the whole answer of this moment',async t=>{
 const {knownOf,take}=await import('../console-kept.js');
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 t.after(()=>db.close());
 await bootstrap(db);
 const people={admin:['sync-admin@test',null],staff:['sync-staff@test',['console:catalogue:write']]};
 for(const [email,perms] of Object.values(people)){
  await seedAccount(db,email);
  await db.query('insert into public.admins(email,auth_user_id,perms) values($1,$2,$3)',[email,userId(email),perms]);
 }
 const raw=async(sql,params)=>{await db.exec('reset role');return db.query(sql,params);};
 const as=async(who,sql,params,path='')=>{
  await db.exec('reset role');
  await db.query("select set_config('request.path',$1,false),set_config('request.method','POST',false)",[path]);
  const email=people[who]?.[0]||who;
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email,userId(email))]);
  await db.exec('set role authenticated');
  try{return (await db.query(sql,params)).rows[0].r;}finally{await db.exec('reset role');}
 };
 await raw(`insert into public.products(id,name,price,active,app_published)
  select md5('p'||i)::uuid,'منتج '||lpad(i::text,4,'0'),100+i,true,true from generate_series(1,400) i`);
 await raw(`insert into public.product_media(product_id,url,kind,position)
  select md5('p'||i)::uuid,'https://cdn.example/'||i||'-'||k||'.webp','image',k from generate_series(1,400) i,generate_series(0,1) k`);

 const held={},asked={};
 const same=async part=>{
  asked[part]=await as('admin',`select ${SYNC[part]}($1) r`,[JSON.stringify(knownOf(held[part]))]);
  const got=take(held[part],asked[part]);
  assert.ok(got,part+': the answer can be put together');
  held[part]=got.held;
  const whole=await as('admin',FULL[part]);
  assert.deepEqual(part==='products'?got.value.products:got.value,whole,part);
  return JSON.stringify(asked[part]).length;
 };

 await t.test('a browser that holds nothing gets each list whole',async()=>{
  for(const part of Object.keys(FULL)){
   const bytes=await same(part);
   assert.ok(bytes>20000,part+' '+bytes);
  }
 });
 await t.test('nothing changed: a few bytes for each list',async()=>{
  for(const part of Object.keys(FULL)){
   const bytes=await same(part);
   assert.ok(bytes<700,part+' '+bytes);
   assert.ok(Object.values(asked[part].parts).every(p=>p.same===true),part);
  }
 });
 const P=n=>`md5('p${n}')::uuid`;
 const edits={
  'a price':`update public.products set price=price+9 where id=${P(7)}`,
  'a name that moves the product to the top':`update public.products set name='آ أول المنتجات' where id=${P(300)}`,
  'and one that moves it to the end':`update public.products set name='ي آخر المنتجات' where id=${P(300)}`,
  'a new product':`insert into public.products(id,name,price,active,app_published) values('${id(5001)}','منتج 0150 جديد',70,true,true)`,
  'two products with one name':`insert into public.products(id,name,price,active,app_published) values('${id(5002)}','منتج 0150 جديد',71,true,true)`,
  'a product deleted':`delete from public.products where id='${id(5001)}'`,
  'the first and the last product deleted':`delete from public.products where id in (select id from (select id,row_number() over(order by name,id) a,row_number() over(order by name desc,id desc) z from public.products) x where a=1 or z=1)`,
  'a photo added':`insert into public.product_media(product_id,url,kind,position) values(${P(20)},'https://cdn.example/new.webp','image',5)`,
  'photos in another order':`update public.product_media set position=1-position where product_id=${P(21)} and position in (0,1)`,
  'a category':`insert into public.product_categories(name,position) values('قسم جديد',3)`,
  'twenty products at once':`update public.products set price=price+1 where id in (select id from public.products order by id limit 20)`,
  'every product':`update public.products set price=price+1`,
 };
 for(const [name,sql] of Object.entries(edits))await t.test(name,async()=>{
  await raw(sql);
  const bytes={};
  for(const part of Object.keys(FULL))bytes[part]=await same(part);
  if(name==='a price')assert.ok(bytes.products<20000&&bytes.catalogue<20000,'only the changed part travels: '+JSON.stringify(bytes));
 });
 await t.test('a list that became short, and long again',async()=>{
  await raw(`create table public.aside as select * from public.products where name like 'منتج 02%' or name like 'منتج 03%' or name like 'منتج 00%'`);
  await raw(`delete from public.product_media where product_id in (select id from public.aside)`);
  await raw(`delete from public.products where id in (select id from public.aside)`);
  for(const part of Object.keys(FULL))await same(part);
  await raw(`insert into public.products select * from public.aside`);
  await raw('drop table public.aside');
  for(const part of Object.keys(FULL))await same(part);
 });
 await t.test('what the browser says it holds is only compared: anything else brings the list whole',async()=>{
  const whole=await as('admin',FULL.catalogue);
  for(const known of [null,{},[],'x',{products:'x'},{products:Array(128).fill('0')},{products:Array(127).fill('')},{products:{0:1}},{products:Array(5000).fill('a')}]){
   const answer=await as('admin','select admin_catalogue_sync($1) r',[JSON.stringify(known)]);
   assert.deepEqual(take(null,answer)?.value,whole,JSON.stringify(known)?.slice(0,40));
  }
 });
 await t.test('an answer that does not fit what the browser holds is refused, never half applied',async()=>{
  await raw(`update public.products set price=price+3 where id=${P(7)}`);
  const answer=await as('admin','select admin_products_sync($1) r',[JSON.stringify(knownOf(held.products))]);
  assert.ok(answer.parts.products.rows,'a change');
  assert.equal(take(null,answer),null,'without a base');
  const {products}=answer.parts;
  const broken=[{...products,count:products.count+1},{...products,rows:products.rows.slice(1)},{...products,rows:[...products.rows,products.rows[0]]},
   {...products,rows:products.rows.map(([,row])=>[id(77),row])},{...products,marks:{}},{...products,marks:{200:'x'}},{},null,{same:'yes'},{value:[]}];
  for(const part of broken)assert.equal(take(held.products,{schema:1,parts:{products:part}}),null,JSON.stringify(part)?.slice(0,60));
  for(const other of [null,[],{},{schema:2,parts:answer.parts},{schema:1},{schema:1,parts:[]}])assert.equal(take(held.products,other),null);
  await same('products');
 });
 await t.test('the page may change the rows it was given: what is kept stays as the server answered',async()=>{
  const before=await as('admin',FULL.catalogue);
  const answer=await as('admin','select admin_catalogue_sync($1) r',[JSON.stringify(knownOf(held.catalogue))]);
  const first=take(held.catalogue,answer);
  held.catalogue=first.held;
  first.value.products[0].name='تغيّر في الصفحة';first.value.products[1].media.length=0;first.value.products.reverse();first.value.rankings.new_days=-1;
  const again=take(held.catalogue,await as('admin','select admin_catalogue_sync($1) r',[JSON.stringify(knownOf(held.catalogue))]));
  assert.deepEqual(again.value,before);
 });
 await t.test('access is the whole read\'s own: nobody gets a list here that the whole read refuses',async()=>{
  for(const name of Object.values(SYNC)){
   await assert.rejects(as('nobody@test',`select ${name}() r`,[],'/rpc/'+name),/غير مسموح/,name);
   // A section's staff read admin_catalogue() by its own name only (naturecare_private.console_rpc_access).
   await assert.rejects(as('staff',`select ${name}() r`,[],'/rpc/'+name),/غير مسموح/,name);
   const {rows:[g]}=await raw(`select has_function_privilege('anon','public.${name}(jsonb)','execute') a,has_function_privilege('authenticated','public.${name}(jsonb)','execute') b`);
   assert.deepEqual(g,{a:false,b:true},name);
  }
  assert.ok((await as('staff',FULL.catalogue,[],'/rpc/admin_catalogue')).products.length,'the staff member\'s own read still answers');
  const {rows}=await raw(`select p.proname from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='naturecare_private'
   and p.proname in ('console_value_sync','console_answer_sync') and (has_function_privilege('authenticated',p.oid,'execute') or has_function_privilege('anon',p.oid,'execute'))`);
  assert.deepEqual(rows,[]);
 });
});
