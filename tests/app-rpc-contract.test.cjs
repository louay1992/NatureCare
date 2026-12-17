/* Characterization of the app ↔ server contract on the actual migration chain: every server function the marketer app,
   the captain app and the web root (console, site, owner pages) call by a literal name exists in the public schema and
   the signed-in role may execute it; and the console's section registry names only functions that exist.
   Observed before writing (scratch run on the migration chain): 376 names over 777 files, none missing, none without
   EXECUTE for authenticated; the only literal names that are not functions are console-exchanges.js's actions, which
   its local `rpc` wrapper forwards to exchange_api. Calls whose name is a variable (the apps' generic helpers) are out
   of reach of a literal scan and are covered by the callers' own literal names. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap}=require('./database-fixture.cjs');

const root=path.resolve(__dirname,'..');
const skipDirs=new Set(['node_modules','build','dist','out','.expo','android','ios','vendor','web-build']);
function sources(dir,extensions){
 const found=[];
 const walk=d=>{for(const e of fs.readdirSync(d,{withFileTypes:true})){
  if(skipDirs.has(e.name))continue;
  const p=path.join(d,e.name);
  if(e.isDirectory())walk(p);
  else if(extensions.test(e.name)&&!/\.test\./.test(e.name))found.push(p);
 }};
 walk(dir);return found;
}
// A literal call: any helper whose name contains rpc/Rpc (client.rpc, backend.rpc, requestRpc, optionalRpc, ...).
const call=/\b([A-Za-z_.]*[Rr]pc[A-Za-z]*)\(\s*['"`]([a-z_0-9]+)['"`]/g;
// Local wrappers whose first argument is an action of one server function, not a function name.
const dispatchers={'console-exchanges.js':{callee:'rpc',server:'exchange_api'}};
// The registry grants the console's section predicate on /rpc/<name>, so a row without its function would hand that
// grant to any later function of the same name. 20261213140000 removed the two rows the carrier settlements left.
const staleRegistry=[];

function literalCalls(){
 const files=[
  ...sources(path.join(root,'apps/marketer/src'),/\.(ts|tsx)$/),
  ...sources(path.join(root,'packages/naturecare-ui/src/telecom'),/\.(ts|tsx)$/),
  ...sources(path.join(root,'apps/captain/src'),/\.(ts|tsx|js)$/),
  ...fs.readdirSync(root).filter(f=>f.endsWith('.js')).map(f=>path.join(root,f)),
 ];
 const uses=new Map();
 for(const file of files){
  const rel=path.relative(root,file),local=dispatchers[rel];
  for(const [,callee,name] of fs.readFileSync(file,'utf8').matchAll(call)){
   if(local&&callee===local.callee)continue;
   if(!uses.has(name))uses.set(name,new Set());
   uses.get(name).add(rel);
  }
 }
 for(const [file,{server}] of Object.entries(dispatchers)){
  assert.match(fs.readFileSync(path.join(root,file),'utf8'),new RegExp(`rpc\\(\\s*['"\`]${server}['"\`]`),`${file} still forwards to ${server}`);
 }
 return uses;
}

test('every server function the apps and the console call by name exists and the signed-in role may run it',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await bootstrap(db);
  const functions=new Map((await db.query(`select p.proname name,bool_or(has_function_privilege('authenticated',p.oid,'execute')) signed_in
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' group by 1`)).rows.map(r=>[r.name,r]));
  const uses=literalCalls();

  await t.test('the scan still sees the apps',()=>{
   assert.ok(uses.size>300,`only ${uses.size} literal names found: the scan no longer matches the apps' call helpers`);
   // One literal name from each source: the marketer app, the captain app and the console.
   for(const name of ['marketer_watch_availability','peer_stock_request_page','exchange_api','telecom_reserve','captain_telecom_reserve'])assert.ok(uses.has(name),name);
  });

  await t.test('no app calls a function the migrations do not create',()=>{
   const missing=[...uses].filter(([name])=>!functions.has(name)).map(([name,files])=>`${name} ← ${[...files].join(', ')}`);
   assert.deepEqual(missing,[]);
  });

  await t.test('the signed-in role may execute every function an app calls',()=>{
   const closed=[...uses].filter(([name])=>functions.get(name)?.signed_in===false).map(([name,files])=>`${name} ← ${[...files].join(', ')}`);
   assert.deepEqual(closed,[]);
  });

  await t.test('the console section registry names only existing functions, apart from the known stale rows',async()=>{
   const stale=(await db.query(`select a.rpc from naturecare_private.console_rpc_access a where not exists(select 1 from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=a.rpc) order by 1`)).rows.map(r=>r.rpc);
   assert.deepEqual(stale,staleRegistry);
  });
 }finally{await db.close();}
});
