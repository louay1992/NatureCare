const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {bootstrap}=require('./database-fixture.cjs');
const {catalogue,id}=require('./catalogue-offer-fixture.cjs');

test('query paths: nine targeted indexes, independent decision rows, identical admin catalogue and rollback',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite(); t.after(()=>db.close());
 const files=fs.readdirSync('supabase/migrations').sort();
 const read=path=>fs.readFileSync(path,'utf8');
 const file=files.find(f=>f.endsWith('_query_path_indexes.sql'));
 const admin=files.find(f=>f.endsWith('_admin_catalogue_stock_totals.sql'));
 assert.ok(file && admin);
 await bootstrap(db,{availability:true,migrationFiles:files.filter(f=>f<file)});
 const c=await catalogue(db);
 await db.exec('reset role;begin');
 const meta=async()=> (await db.query(`select pg_get_functiondef(oid) body,proacl::text acl
  from pg_proc where oid='public.admin_catalogue_before_rankings()'::regprocedure`)).rows[0];
 const snapshot=async()=>{
  const a=await c.call('admin','select public.admin_catalogue()::text');
  await db.exec('reset role');
  return a;
 };
 // Product 101 has 40 units in the first warehouse. Two stock rows
 // and three holds must not multiply one another in the catalogue.
 await db.query("insert into warehouses(id,name) values($1,'W2')",[id(980)]);
 await db.query("insert into stock(warehouse_id,product_id,qty) values($1,$2,17)",[id(980),id(101)]);
 await db.query(`insert into orders(id,customer_name,customer_phone,status,items_total,total,list_total)
  select order_id,'Client '||n,'093300000'||n,'new',0,0,0 from unnest($1::uuid[]) with ordinality as o(order_id,n)`,[[id(981),id(982),id(983)]]);
 await db.query(`insert into stock_reservations(order_id,warehouse_id,product_id,qty)
  values($1,$4,$6,2),($2,$4,$6,3),($3,$5,$6,7)`,[id(981),id(982),id(983),id(3),id(980),id(101)]);
 const before=await meta();
 const old=await snapshot();
 assert.deepEqual(JSON.parse(old).products.find(p=>p.id===id(101)).stock,{on_hand:57,reserved:12});
 const oldIndexes=(await db.query("select indexdef from pg_indexes where schemaname in ('public','naturecare_private') order by 1")).rows;
 const run=async()=>{await db.exec(read('supabase/migrations/'+file));await db.exec(read('supabase/migrations/'+admin));};
 await run();
 const indexes=(await db.query("select indexdef from pg_indexes where schemaname in ('public','naturecare_private') order by 1")).rows;
 assert.equal(indexes.length,oldIndexes.length+10);
 for(const key of ['membership_events_team_at','membership_events_from_team','staff_accounts_by_province','marketer_notices_by_pickup','marketer_notices_by_campaign','marketer_notices_by_quote','marketer_notices_by_province','leader_notices_by_team','product_media_image_first'])
  assert.ok(indexes.some(i=>i.indexdef.includes('INDEX '+key+' ON ')),key);
 assert.equal((await meta()).acl,before.acl);
 assert.notEqual((await meta()).body,before.body);
 assert.deepEqual(await snapshot(),old);
 // The old append uses five positional fields and repeated events must remain valid.
 await db.query('insert into naturecare_private.design_decisions values(null,null,$1,\'review\',now()),(null,null,$1,\'review\',now())',[id(972)]);
 assert.equal((await db.query('select count(distinct decision_id)::int n from naturecare_private.design_decisions')).rows[0].n,2);
 await db.exec(read('docs/verification/admin-catalogue-stock-totals-rollback.sql'));
 await db.exec(read('docs/verification/query-path-indexes-rollback.sql'));
 assert.deepEqual(await meta(),before);
 assert.deepEqual((await db.query("select indexdef from pg_indexes where schemaname in ('public','naturecare_private') order by 1")).rows,oldIndexes);
 assert.deepEqual(await snapshot(),old);
 await run();
 assert.deepEqual(await snapshot(),old);
 await db.exec('rollback');
});
