// T6 of the change-only catalogue (spec §4, §14): a missed capture is a card that silently stops updating, so the change
// log must cover everything the seller catalogue reads. After the whole chain, the test walks the closure of the seller
// catalogue functions in pg_proc (every function whose name appears in a body, from commerce_catalog,
// supervisor_storefront_catalog, marketer_availability_catalogue and, once they exist, catalogue_sync_core and
// catalogue_labels), collects every table it names (views are resolved to their base columns through pg_depend) and
// every column of those tables whose name appears in the closure. Each such table must have catalogue_cap_ triggers for
// INSERT, UPDATE, DELETE and TRUNCATE whose watched columns cover those columns, or be listed with a reason in
// tests/catalogue-capture-allowlist.json. The watched columns of an UPDATE capture are its column list (row triggers) or
// the old-row columns its function compares (`o.<column>` for transition tables). A new table or column read by the
// closure therefore fails here until it is captured or explained, and a stale allow-list entry fails too.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap}=require('./database-fixture.cjs');

const ENTRIES=['commerce_catalog','supervisor_storefront_catalog','marketer_availability_catalogue','catalogue_sync_core','catalogue_labels'];
const SCHEMAS=['public','naturecare_private','owner_private','auth'];
const allow=JSON.parse(fs.readFileSync(path.join(__dirname,'catalogue-capture-allowlist.json'),'utf8'));
const strip=s=>s.replace(/\/\*[\s\S]*?\*\//g,' ').replace(/--[^\n]*/g,' ').replace(/'(?:[^']|'')*'/g,"''");
const OPS={INSERT:4,DELETE:8,UPDATE:16,TRUNCATE:32};

test('catalogue trigger coverage | every table and column the seller closure reads is captured or explained',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 const q=async(s,a)=>(await db.query(s,a)).rows;

 const fns=await q(`select p.oid,n.nspname s,p.proname name,p.prosrc src from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname=any($1) and p.prokind in ('f','p')`,[SCHEMAS]);
 const byName=new Map();for(const f of fns){if(!byName.has(f.name))byName.set(f.name,[]);byName.get(f.name).push(f);}
 const rels=await q(`select c.oid,n.nspname s,c.relname r,c.relkind k from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname=any($1) and c.relkind in ('r','v','m','p')`,[SCHEMAS]);
 const relByName=new Map();for(const r of rels){if(!relByName.has(r.r))relByName.set(r.r,[]);relByName.get(r.r).push(r);}
 const cols=await q(`select a.attrelid rel,a.attname col from pg_attribute a join pg_class c on c.oid=a.attrelid join pg_namespace n on n.oid=c.relnamespace
  where n.nspname=any($1) and c.relkind in ('r','v','m','p') and a.attnum>0 and not a.attisdropped`,[SCHEMAS]);
 const colsOf=new Map();for(const c of cols){if(!colsOf.has(c.rel))colsOf.set(c.rel,[]);colsOf.get(c.rel).push(c.col);}

 // The closure: functions reachable by name, the identifiers they use, the relations they name.
 const seen=new Set(),queue=ENTRIES.filter(e=>byName.has(e)),tokens=new Set(),dynamic=[];
 assert.deepEqual(ENTRIES.slice(0,3).filter(e=>!byName.has(e)),[],'the seller catalogue functions exist');
 while(queue.length){
  const name=queue.shift();if(seen.has(name))continue;seen.add(name);
  for(const f of byName.get(name)??[]){
   const src=strip(f.src);
   if(/\bexecute\s+(?!function|procedure)/i.test(src))dynamic.push(name);
   for(const m of src.matchAll(/\b[a-z_][a-z0-9_]*\b/g)){tokens.add(m[0]);if(byName.has(m[0])&&!seen.has(m[0]))queue.push(m[0]);}
  }
 }
 assert.ok(seen.size>60,`${seen.size} functions in the closure`);
 assert.deepEqual(dynamic,[],'no dynamic SQL in the closure (its tables could not be checked)');
 for(const absent of Object.keys(allow.absent))assert.ok(!tokens.has(absent.split('.')[1]),`${absent} is not read by the seller closure`);

 // Required columns per base table. A view's base columns come from pg_depend (every column the view's rule reads).
 const required=new Map();
 const need=(rel,list)=>{const key=`${rel.s}.${rel.r}`;if(!required.has(key))required.set(key,{rel,cols:new Set()});for(const c of list)required.get(key).cols.add(c);};
 for(const tok of tokens)for(const rel of relByName.get(tok)??[]){
  if(rel.k==='v'||rel.k==='m'){
   const deps=await q(`select distinct c.oid,n.nspname s,c.relname r,c.relkind k,a.attname col from pg_rewrite w
    join pg_depend d on d.classid='pg_rewrite'::regclass and d.objid=w.oid and d.refclassid='pg_class'::regclass
    join pg_class c on c.oid=d.refobjid and c.oid<>w.ev_class join pg_namespace n on n.oid=c.relnamespace
    join pg_attribute a on a.attrelid=c.oid and a.attnum=d.refobjsubid where w.ev_class=$1`,[rel.oid]);
   for(const d of deps)need({oid:d.oid,s:d.s,r:d.r,k:d.k},[d.col]);
  }else need(rel,(colsOf.get(rel.oid)??[]).filter(c=>tokens.has(c)));
 }
 assert.ok(required.has('public.products')&&required.has('public.stock')&&required.has('public.order_stock_holds'),'the closure reaches products, stock and the holds view');

 // The captures: catalogue_cap_ triggers, their operations, and the columns their UPDATE branch watches.
 const triggers=await q(`select n.nspname s,c.relname r,t.tgname,t.tgtype,t.tgattr::int2[] attrs,p.prosrc src,p.proname fn
  from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace join pg_proc p on p.oid=t.tgfoid
  where not t.tgisinternal and t.tgname like 'catalogue\\_cap\\_%'`);
 const caps=new Map();
 for(const tr of triggers){
  const key=`${tr.s}.${tr.r}`;
  assert.match(tr.fn,/^catalogue_cap_/,`${tr.tgname} runs a catalogue_cap_ function`);
  if(!caps.has(key))caps.set(key,{ops:new Set(),watched:new Set()});
  const cap=caps.get(key);
  for(const [op,bit] of Object.entries(OPS))if(tr.tgtype&bit)cap.ops.add(op);
  if(tr.tgtype&OPS.UPDATE){
   const rel=rels.find(r=>r.s===tr.s&&r.r===tr.r);const names=colsOf.get(rel.oid);
   if(tr.attrs?.length){
    const attnames=await q('select attname from pg_attribute where attrelid=$1 and attnum=any($2)',[rel.oid,tr.attrs]);
    for(const a of attnames)cap.watched.add(a.attname);
   }else for(const m of strip(tr.src).matchAll(/\b(?:o|old)\.([a-z_][a-z0-9_]*)/g))if(names.includes(m[1]))cap.watched.add(m[1]);
  }
 }

 const problems=[];
 for(const [key,{cols:need}] of [...required].sort(([a],[b])=>a.localeCompare(b))){
  if(allow.tables[key]){if(caps.has(key))problems.push(`${key} is allow-listed but also captured`);continue;}
  const cap=caps.get(key);
  if(!cap){problems.push(`${key} is read by the closure (${[...need].join(', ')}) and has no catalogue_cap_ trigger`);continue;}
  for(const op of Object.keys(OPS)){
   const excused=allow.ops[key]?.[op];
   if(!cap.ops.has(op)&&!excused)problems.push(`${key}: no ${op} capture`);
   if(cap.ops.has(op)&&excused)problems.push(`${key}: ${op} is captured, drop its allow-list entry`);
  }
  for(const col of need){
   const excused=allow.columns[key]?.[col];
   if(!cap.watched.has(col)&&!excused)problems.push(`${key}.${col}: read by the closure, not watched by the UPDATE capture`);
   if(cap.watched.has(col)&&excused)problems.push(`${key}.${col}: watched, drop its allow-list entry`);
  }
 }
 for(const key of Object.keys(allow.tables))if(!required.has(key))problems.push(`allow-list table ${key} is no longer read by the closure`);
 for(const [key,list] of Object.entries(allow.columns))for(const col of Object.keys(list))
  if(!required.get(key)?.cols.has(col))problems.push(`allow-list column ${key}.${col} is no longer read by the closure`);
 for(const [key,list] of Object.entries(allow.ops))if(!required.has(key)||!Object.keys(list).every(op=>op in OPS))problems.push(`allow-list ops of ${key} are stale`);
 for(const reason of [...Object.values(allow.tables),...Object.values(allow.columns).flatMap(Object.values),...Object.values(allow.ops).flatMap(Object.values)])
  if(typeof reason!=='string'||reason.length<20)problems.push(`every allow-list entry needs a reason: ${JSON.stringify(reason)}`);
 t.diagnostic(`${seen.size} functions, ${required.size} tables (${caps.size} captured, ${Object.keys(allow.tables).length} allow-listed)`);
 assert.deepEqual(problems,[]);

 // The capture functions never read the catalogue chain: each does one set-based insert from its own rows.
 const chain=['commerce_catalog','supervisor_storefront_catalog','seller_catalog','storefront_catalog','with_options','offer_map','with_rankings','marketer_availability_catalogue'];
 for(const tr of triggers){
  const used=[...strip(tr.src).matchAll(/\b[a-z_][a-z0-9_]*\b/g)].map(m=>m[0]);
  assert.deepEqual(chain.filter(f=>used.includes(f)),[],`${tr.fn} reads no catalogue layer`);
 }
});
