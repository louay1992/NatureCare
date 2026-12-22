// T4 of the change-only catalogue (catalogue-delta spec §5.3, §6.5, §6.7): the seller catalogue chain run for a subset
// of families. With the transaction-local settings unset (naturecare.catalogue_fams, naturecare.catalogue_top,
// naturecare.catalogue_viewer) every old RPC and every patched layer answers byte-identically to the chain before
// 20261222101000_catalogue_subset_core.sql (read in bootstrap's beforeMigration hook, in the transaction the later
// migrations run in, so with one now()). With a family set the chain answers exactly the full catalogue's cards of
// those families, relations and card ids remapped outside the subset included, for marketers of two teams and the
// supervisors; the card order, the dropped set and the family coverage of every offer are computed without building
// cards and match the full answers; a viewer memo with a foreign binding is ignored; the new functions are private.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {captureAll,signatures,chainAround,P}=require('./support/catalogue-delta-fixture.cjs');

const FILE='20261222101000_catalogue_subset_core.sql';
const VIEWERS=[['A1','commerce_catalog'],['B1','commerce_catalog'],['sup','supervisor_storefront_catalog'],['supB','supervisor_storefront_catalog']];
const LAYERS=['public.commerce_catalog_before_club()','public.commerce_catalog_before_rankings()','public.commerce_catalog_before_offers()',
 'public.commerce_catalog_before_options()','public.commerce_catalog_before_free_pieces()','public.commerce_catalog_before_basket()',
 'naturecare_private.seller_catalog()','naturecare_private.storefront_catalog()','naturecare_private.catalogue_audience()',
 `naturecare_private.with_options('{"products":[]}'::jsonb)`,"naturecare_private.with_deal_offers(public.commerce_catalog_before_basket(),'personal')"];
const LAYER_ROLES=['A1','A2','B1','sup','supB','deputy','manager','admin'];
const NEW=['catalogue_fams()','catalogue_top()','catalogue_with_top()','catalogue_subset_ids()','catalogue_viewer_bind()','catalogue_member()',
 'catalogue_sale_team_id()','offer_cover_fams(product_offers)','seller_dropped(uuid,uuid[])','catalogue_card_order(uuid)','catalogue_gkey(jsonb)','with_options_subset(jsonb)'];
const REPLACED=['public.commerce_catalog()','public.supervisor_storefront_catalog()','public.commerce_catalog_before_club()',
 'public.commerce_catalog_before_rankings()','public.commerce_catalog_before_offers()','public.commerce_catalog_before_options()',
 'public.commerce_catalog_before_basket()','naturecare_private.with_options(jsonb)','naturecare_private.with_deal_offers(jsonb,text)',
 'naturecare_private.seller_catalog()','naturecare_private.catalogue_audience()','naturecare_private.with_rankings(jsonb)'];

// One answer of a private layer as the viewer: the request's claims are set, the role is the owner's.
async function layer(c,role,expression){
 await c.db.exec('savepoint layer');
 try{
  await c.as(role,'commerce_catalog');
  await c.db.exec('reset role');
  return (await c.db.query(`select (${expression})::text r`)).rows[0].r;
 }catch(e){return `error ${e.code}: ${e.message}`;}
 finally{await c.db.exec('rollback to savepoint layer;release savepoint layer;reset role');}
}
async function layers(c){
 const out={};
 for(const role of LAYER_ROLES)for(const expression of LAYERS)out[`${role} · ${expression}`]=await layer(c,role,expression);
 return out;
}
const acls=async db=>Object.fromEntries((await db.query(`select p.oid::regprocedure::text f,coalesce(p.proacl::text,'') acl,p.prosecdef,
  coalesce(p.proconfig,'{}')::text config,p.provolatile from pg_proc p where p.oid::regprocedure::text = any($1)`,[REPLACED.map(f=>f.replace(/^public\./,''))])).rows.map(r=>[r.f,r]));

// The RPC as the viewer with the subset settings; the settings and the role are undone afterwards.
async function ask(c,role,rpc,{fams,top=false,memo}={}){
 await c.db.exec('savepoint subset');
 try{
  await c.as(role,rpc);
  if(fams)await c.db.query("select set_config('naturecare.catalogue_fams',$1,true),set_config('naturecare.catalogue_top',$2,true)",
   [`{${fams.join(',')}}`,top?'on':'']);
  if(memo)await c.db.query("select set_config('naturecare.catalogue_viewer',$1,true)",[memo]);
  return (await c.db.query(`select ${rpc}()::text r`)).rows[0].r;
 }catch(e){return `error ${e.code}: ${e.message}`;}
 finally{await c.db.exec('rollback to savepoint subset;release savepoint subset;reset role');}
}
// A private function as the viewer (claims set, owner's role).
async function inside(c,role,sql,params=[],settings=[]){
 await c.db.exec('savepoint inside');
 try{
  await c.as(role,'commerce_catalog');
  await c.db.exec('reset role');
  for(const [k,v] of settings)await c.db.query('select set_config($1,$2,true)',[k,v]);
  return (await c.db.query(sql,params)).rows;
 }finally{await c.db.exec('rollback to savepoint inside;release savepoint inside;reset role');}
}

const gkey=card=>card.family?'f:'+card.family.id:'s:'+card.id;
function rng(seed){return()=>{seed|=0;seed=seed+0x6D2B79F5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}

test('catalogue subset core | old path byte-identical, subsets exact, order, drop rule, coverage, memo and grants',async t=>{
 // The chain stops at this file: later files add their own public RPCs (the sync, 20261222103000), which
 // tests/catalogue-sync-compat.test.cjs checks on the whole chain.
 const {db,c,state}=await chainAround(t,{before:FILE,until:FILE,inside:async c=>({answers:await captureAll(c),layers:await layers(c),
  names:await signatures(c.db),acls:await acls(c.db)})});
 assert.ok(state,`${FILE} ran on the chain`);

 await t.test('settings unset: every old RPC and every patched layer answers byte-identically',async()=>{
  const answers=await captureAll(c);
  assert.deepEqual(Object.keys(answers),Object.keys(state.answers));
  for(const key of Object.keys(state.answers))assert.equal(answers[key],state.answers[key],key);
  const now=await layers(c);
  for(const key of Object.keys(state.layers))assert.equal(now[key],state.layers[key],key);
  for(const text of [...Object.values(answers),...Object.values(now)])assert.ok(!String(text).includes('"_vis"'),'no _vis key');
  assert.deepEqual(await signatures(db),state.names,'no public function added, removed or changed');
  assert.deepEqual(await acls(db),state.acls,'grants and attributes of every replaced function unchanged');
 });

 const famOf=Object.fromEntries((await c.raw('select id,coalesce(family_id,id) fam from products')).map(r=>[r.id,r.fam]));
 const families=[...new Set(Object.values(famOf))].sort();
 assert.ok(families.length>=300,`${families.length} families`);
 const random=rng(161000);
 const pick=k=>{const a=[...families];for(let i=a.length-1;i>0;i--){const j=Math.floor(random()*(i+1));[a[i],a[j]]=[a[j],a[i]];}return a.slice(0,k);};
 const special=[c.hiddenHead,c.drop,c.loose[0],famOf[P(1)],famOf[P(2)],c.box,c.sachet];
 const sets=[['k=1',pick(1)],['k=10',pick(10)],['k=50',pick(50)],['k=300',pick(300)],['hidden head, option, drop, loose, relations, pack',special],
  ['Rose alone (relations outside the subset)',[famOf[P(1)]]],['drop family alone',[c.drop]],['an unknown key',['00000000-0000-4000-8000-0000deadbeef']]];

 const full={};
 for(const [role,rpc] of VIEWERS){
  full[role]=await ask(c,role,rpc);
  assert.ok(!full[role].startsWith('error'),`${role}: ${full[role]}`);
 }

 await t.test('a subset answers exactly the full cards of its families, in order, with nothing else',async()=>{
  for(const [role,rpc] of VIEWERS){
   const doc=JSON.parse(full[role]);
   for(const [label,fams] of sets){
    const want=doc.products.filter(p=>fams.includes(famOf[p.id]));
    const text=await ask(c,role,rpc,{fams});
    assert.ok(!text.startsWith('error'),`${role} ${label}: ${text}`);
    assert.ok(!text.includes('"_vis"'),`${role} ${label}: no _vis key`);
    const got=JSON.parse(text);
    assert.deepEqual(Object.keys(got).sort(),['products','schema'],`${role} ${label}: only the cards`);
    assert.equal(JSON.stringify(got.products),JSON.stringify(want),`${role} ${label}`);
   }
  }
 });

 await t.test('with catalogue_top on, the top-level keys equal the full answer\'s',async()=>{
  for(const [role,rpc] of VIEWERS){
   const doc=JSON.parse(full[role]);
   const got=JSON.parse(await ask(c,role,rpc,{fams:sets[1][1],top:true}));
   assert.equal(JSON.stringify(got.products),JSON.stringify(doc.products.filter(p=>sets[1][1].includes(famOf[p.id]))),role);
   delete got.products;delete doc.products;
   assert.equal(JSON.stringify(got),JSON.stringify(doc),`${role}: top-level keys`);
  }
 });

 await t.test('the relations and collections of a subset point at the full answer\'s card ids',async()=>{
  const doc=JSON.parse(full.B1);
  const rose=doc.products.find(p=>p.id===P(1));
  assert.ok(rose&&rose.complements.length+rose.alternatives.length>0,'Rose has relations');
  const got=JSON.parse(await ask(c,'B1','commerce_catalog',{fams:[famOf[P(1)]]}));
  assert.deepEqual(got.products.find(p=>p.id===P(1)),rose);
  // B loses Drop999 to the drop rule, so it is not among Rose's alternatives for B; A keeps it.
  assert.ok(!rose.alternatives.includes(c.drop),'B: the dropped target is left out');
  const roseA=JSON.parse(full.A1).products.find(p=>p.id===P(1));
  assert.ok(roseA.alternatives.includes(c.drop),'A: the target is kept');
 });

 await t.test('catalogue_card_order equals the full answer\'s order, and catalogue_gkey the cards\' group keys',async()=>{
  const teams={A1:c.teams.A,B1:c.teams.B,sup:null,supB:null};
  for(const [role] of VIEWERS){
   const doc=JSON.parse(full[role]);
   const order=await inside(c,role,'select pos,gkey,card from naturecare_private.catalogue_card_order($1) order by pos',[teams[role]]);
   assert.deepEqual(order.map(r=>r.pos),order.map((_,i)=>i+1),`${role}: positions`);
   assert.deepEqual(order.map(r=>r.gkey),doc.products.map(gkey),`${role}: group keys`);
   assert.deepEqual(order.map(r=>r.card),doc.products.map(p=>p.id),`${role}: card ids`);
   const keys=await inside(c,role,'select naturecare_private.catalogue_gkey(x) k from jsonb_array_elements($1::jsonb) with ordinality e(x,n) order by n',[JSON.stringify(doc.products)]);
   assert.deepEqual(keys.map(r=>r.k),doc.products.map(gkey),`${role}: catalogue_gkey`);
  }
 });

 await t.test('seller_dropped returns exactly the products the discount drop rule removes',async()=>{
  for(const [role,team] of [['A1',c.teams.A],['B1',c.teams.B],['sup',null]]){
   const before=JSON.parse(await layer(c,role,'public.commerce_catalog_before_offers()')).products.map(p=>p.id);
   const after=new Set(JSON.parse(await layer(c,role,'public.commerce_catalog_before_options()')).products.map(p=>p.id));
   const dropped=before.filter(x=>!after.has(x)).sort();
   const got=(await inside(c,role,'select d from naturecare_private.seller_dropped($1,$2::uuid[]) d order by 1',[team,before])).map(r=>r.d);
   assert.deepEqual(got,dropped,role);
   if(role==='B1')assert.ok(dropped.includes(c.drop),'B drops Drop999');
  }
 });

 await t.test('offer_cover_fams equals the families offer_covers covers, for every offer kind and scope',async()=>{
  const rows=await c.raw(`select f.id,f.kind,f.scope,
    array(select distinct coalesce(p.family_id,p.id) from products p where naturecare_private.offer_covers_before_customer_app(f,p) order by 1)::text want,
    array(select x from naturecare_private.offer_cover_fams(f) x order by 1)::text got from product_offers f order by f.id`);
  assert.ok(new Set(rows.map(r=>r.scope)).size>=4,'every scope');
  assert.ok(new Set(rows.map(r=>r.kind)).size>=5,'every kind');
  for(const r of rows)assert.equal(r.got,r.want,`${r.kind}/${r.scope} ${r.id}`);
 });

 await t.test('the viewer memo is used only with its own binding',async()=>{
  const A1=(await inside(c,'A1','select naturecare_private.member_id() m, naturecare_private.catalogue_viewer_bind() b'))[0];
  assert.equal(A1.m,c.members.A1);
  const foreign=`${'0'.repeat(32)}|${c.members.B1}|${c.teams.B}|m`;
  assert.equal((await inside(c,'A1','select naturecare_private.catalogue_member() m',[],[['naturecare.catalogue_viewer',foreign]]))[0].m,c.members.A1);
  assert.equal(await ask(c,'A1','commerce_catalog',{memo:foreign}),full.A1,'a foreign memo changes nothing');
  const own=`${A1.b}|${c.members.B1}|${c.teams.B}|m`;
  assert.equal((await inside(c,'A1','select naturecare_private.catalogue_member() m',[],[['naturecare.catalogue_viewer',own]]))[0].m,c.members.B1,'its own binding is read');
  // Another account's binding differs, so a memo copied into its request is ignored too.
  const B1=(await inside(c,'B1','select naturecare_private.catalogue_viewer_bind() b'))[0];
  assert.notEqual(B1.b,A1.b);
  const sup=(await inside(c,'sup','select (naturecare_private.supervisor_sale_team()).id t, naturecare_private.catalogue_viewer_bind() b'))[0];
  assert.equal((await inside(c,'sup','select naturecare_private.catalogue_sale_team_id() t',[],[['naturecare.catalogue_viewer',`${'0'.repeat(32)}||${c.teams.B}|s`]]))[0].t,sup.t);
  assert.equal((await inside(c,'sup','select naturecare_private.catalogue_sale_team_id() t',[],[['naturecare.catalogue_viewer',`${sup.b}||${c.teams.B}|s`]]))[0].t,c.teams.B);
 });

 await t.test('the new functions are private: no execute for public, anon or authenticated',async()=>{
  const rows=await c.raw(`select p.oid::regprocedure::text f,coalesce(p.proacl::text,'') acl,
    array(select r from unnest(array['anon','authenticated']) r where has_function_privilege(r,p.oid,'execute'))::text callers
    from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='naturecare_private'
     and regexp_replace(p.oid::regprocedure::text,'^naturecare_private\\.','') = any($1)`,[NEW]);
  assert.equal(rows.length,NEW.length,rows.map(r=>r.f).join(', '));
  for(const r of rows){
   assert.equal(r.callers,'{}',r.f);
   assert.ok(!/(^|[{,])=X/.test(r.acl),`${r.f}: no PUBLIC execute (${r.acl})`);
  }
 });
 await db.exec('rollback');
});
