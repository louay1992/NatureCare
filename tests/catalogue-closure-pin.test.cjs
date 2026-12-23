// T13 of the change-only catalogue (catalogue-delta spec §9.6): the catalogue code is pinned. The apps keep the cards
// they were sent and only fetch what the change log names, so a migration that changes how a card is computed (any
// function or view in the closure of catalogue_sync_core, commerce_catalog, supervisor_storefront_catalog or
// marketer_availability_catalogue) without saying how the apps catch up would leave stale cards everywhere, silently.
// The md5 of that closure (each function's identity, attributes and body without comments, each view's definition) is
// pinned in tests/fixtures/catalogue-closure.json with the decision of the migration that last changed it:
//   identical  a parity test in the same pull request proves every answer byte-identical;
//   reconcile  some cards may change: the handoff runs `call naturecare_private.catalogue_reconcile()` after deploy,
//              off-peak, which logs exactly the changed cards;
//   replace    the migration ends with `insert into naturecare_private.catalogue_changes(kind) values ('g')`: every app
//              takes a complete set at its next sync;
//   epoch      the card's shape changed: the migration bumps catalogue_log_state.schema_epoch.
// A migration that changes the closure must update the fixture (md5, migration, decision); this test fails until it
// does, and checks that the decision is carried out by the named migration. AGENTS.md states the rule.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {bootstrap}=require('./database-fixture.cjs');

const ENTRIES=['catalogue_sync_core','commerce_catalog','supervisor_storefront_catalog','marketer_availability_catalogue'];
const SCHEMAS=['public','naturecare_private'];
const DECISIONS=['identical','reconcile','replace','epoch'];
const MIGRATIONS=path.join(__dirname,'../supabase/migrations');
const FIXTURE=path.join(__dirname,'fixtures/catalogue-closure.json');
const strip=s=>s.replace(/\/\*[\s\S]*?\*\//g,' ').replace(/--[^\n]*/g,' ').replace(/\s+/g,' ').trim();
const md5=s=>crypto.createHash('md5').update(s,'utf8').digest('hex');

// The closure and its md5, on a database the whole chain ran on.
async function closure(db){
 const q=async(s,a)=>(await db.query(s,a)).rows;
 const fns=await q(`select n.nspname s,p.proname name,p.oid::regprocedure::text sig,p.prokind kind,p.provolatile vol,p.prosecdef sec,
   coalesce(array_to_string(p.proconfig,','),'') cfg,p.prorettype::regtype::text ret,p.prosrc src
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname=any($1) and p.prokind in ('f','p')`,[SCHEMAS]);
 const views=await q(`select n.nspname s,c.relname name,pg_get_viewdef(c.oid) src from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname=any($1) and c.relkind in ('v','m')`,[SCHEMAS]);
 const byName=new Map();
 for(const f of fns){if(!byName.has(f.name))byName.set(f.name,[]);byName.get(f.name).push({...f,line:`${f.sig}|${f.kind}|${f.vol}|${f.sec}|${f.cfg}|${f.ret}|${md5(strip(f.src))}`});}
 for(const v of views){if(!byName.has(v.name))byName.set(v.name,[]);byName.get(v.name).push({...v,line:`view ${v.s}.${v.name}|${md5(strip(v.src))}`});}
 const seen=new Set(),queue=[...ENTRIES],lines=[];
 while(queue.length){
  const name=queue.shift();if(seen.has(name)||!byName.has(name))continue;seen.add(name);
  for(const x of byName.get(name)){
   lines.push(x.line);
   for(const m of strip(x.src).matchAll(/\b[a-z_][a-z0-9_]*\b/g))if(byName.has(m[0])&&!seen.has(m[0]))queue.push(m[0]);
  }
 }
 lines.sort();
 return {md5:md5(lines.join('\n')),names:[...seen].sort(),lines};
}

test('catalogue closure pin | the catalogue code matches its pinned md5 and decision (§9.6)',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db);
 const now=await closure(db);
 assert.ok(now.names.length>60,`${now.names.length} functions and views in the closure`);
 for(const e of ENTRIES)assert.ok(now.names.includes(e),`${e} is in the closure`);
 for(const x of ['offer_map','availability_label','catalogue_changed','catalogue_labels','with_rankings'])
  assert.ok(now.names.includes(x),`${x} is in the closure`);

 const pin=JSON.parse(fs.readFileSync(FIXTURE,'utf8'));
 assert.equal(now.md5,pin.md5,`The catalogue closure changed (md5 ${now.md5}). Update tests/fixtures/catalogue-closure.json with this md5, `
  +'the migration that changed it and one decision (identical, reconcile, replace or epoch), and carry it out (AGENTS.md, catalogue section).');
 assert.ok(DECISIONS.includes(pin.decision),`decision ${pin.decision}`);
 const file=path.join(MIGRATIONS,pin.migration);
 assert.ok(fs.existsSync(file),`${pin.migration} exists`);
 const sql=fs.readFileSync(file,'utf8');
 const epoch=Number((await db.query('select schema_epoch from naturecare_private.catalogue_log_state')).rows[0].schema_epoch);
 assert.equal(epoch,pin.schema_epoch,'the pinned schema epoch is the database\'s');
 if(pin.decision==='replace')assert.match(sql,/insert\s+into\s+naturecare_private\.catalogue_changes\s*\(\s*kind\s*\)\s*values\s*\(\s*'g'\s*\)/i,'a replace ends with a g row');
 if(pin.decision==='epoch')assert.match(sql,/update\s+naturecare_private\.catalogue_log_state\s+set\s+schema_epoch/i,'an epoch migration bumps schema_epoch');

 // The pinned migration is the last one that defines a function of the closure.
 const defines=new RegExp(`create\\s+(or\\s+replace\\s+)?(function|procedure)\\s+(public|naturecare_private)\\.(${now.names.join('|')})\\s*\\(`,'i');
 const renames=new RegExp(`alter\\s+function\\s+(public|naturecare_private)\\.(${now.names.join('|')})\\s*\\(`,'i');
 // One patched in place: its definition read, replaced in part and executed (20261223230200).
 const patched=new RegExp(`'(public|naturecare_private)\\.(${now.names.join('|')})\\([^']*\\)'::regprocedure`,'i');
 const patches=s=>/pg_get_functiondef/i.test(s)&&/\bexecute\s+(pg_catalog\.)?replace\s*\(/i.test(s)&&patched.test(s);
 const last=fs.readdirSync(MIGRATIONS).filter(f=>f.endsWith('.sql')).sort().filter(f=>{
  const s=fs.readFileSync(path.join(MIGRATIONS,f),'utf8');return defines.test(s)||renames.test(s)||patches(s);
 }).at(-1);
 assert.equal(pin.migration,last,`the last migration that changes the closure is ${last}`);
});
