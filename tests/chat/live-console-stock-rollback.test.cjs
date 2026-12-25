/* Rollback of the second part of the console on Realtime (docs/verification/console-stock-rollback.sql): the chain up to
   20261225130000 and then the script gives exactly the database of the chain without it, so the first part goes on as it
   was. The rollback of the first part drops functions the new triggers call, so it refuses to run before this one. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrapRealtime}=require('../realtime-stub.cjs');

const root=path.join(__dirname,'../..');
const second='20261225130000_console_live_stock.sql';
const chain=fs.readdirSync(path.join(root,'supabase/migrations')).sort();
const script=name=>fs.readFileSync(path.join(root,'docs/verification',name),'utf8');

const state=async db=>({
 functions:(await db.query(`select pg_get_functiondef(p.oid) d,p.proacl::text a from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','naturecare_private') and (p.proname like 'live\\_%' or p.proname like 'console\\_%') order by p.oid::regprocedure::text`)).rows,
 triggers:(await db.query("select tgrelid::regclass::text t,tgname n,pg_get_triggerdef(oid) d from pg_trigger where not tgisinternal order by 1,2")).rows,
});

test('console stock rollback | the database is the one of the first part',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite(),before=new PGlite();
 try{
  await bootstrapRealtime(db,{migrationFiles:chain.filter(f=>f<=second)});
  await bootstrapRealtime(before,{migrationFiles:chain.filter(f=>f<second)});
  const applied=await state(db);
  assert.ok(applied.triggers.some(t=>t.n==='console_rt_stock_upd'),'the migration ran');
  await assert.rejects(db.exec(script('console-realtime-rollback.sql')),/depend on it/);
  await db.exec('rollback');
  assert.deepEqual(await state(db),applied,'the refused script changed nothing');
  await db.exec(script('console-stock-rollback.sql'));
  const rolled=await state(db),was=await state(before);
  for(const part of Object.keys(was))assert.deepEqual(rolled[part],was[part],part);
  // Stock written afterwards works and signals nothing; an order still signals its section.
  await db.exec(`insert into products(id,name,price) values('00000000-0000-4000-8000-000000000002','x',1);
   insert into warehouses(id,name) values('00000000-0000-4000-8000-000000000003','x');
   insert into stock(warehouse_id,product_id,qty) values('00000000-0000-4000-8000-000000000003','00000000-0000-4000-8000-000000000002',5);
   insert into orders(id,customer_name,customer_phone) values('00000000-0000-4000-8000-000000000001','x','0999555000')`);
  assert.deepEqual((await db.query("select distinct topic from realtime.messages where topic like 'console:%'")).rows,[{topic:'console:orders'}]);
  // Run twice, it still leaves the same database, and the first part can then be taken back too.
  await db.exec(script('console-stock-rollback.sql'));
  assert.deepEqual((await state(db)).functions,was.functions);
  await db.exec(script('console-realtime-rollback.sql'));
 }finally{await db.close();await before.close();}
});
