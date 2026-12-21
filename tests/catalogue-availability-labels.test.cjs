// T11 of the change-only catalogue (catalogue-delta spec §5.6, §7): the availability labels.
// - naturecare_private.catalogue_labels(null) is exactly marketer_availability_catalogue()'s `products`, on the delta
//   fixture with a geography of three warehouses (one governorate served by two of them), manual labels of every
//   state, a reservation, open orders and a box with sachets;
// - catalogue_labels(ids) is the restriction of that map to the visible ids, for any subset;
// - no function or view in the closure of the labels reads the clock, so a label stays valid until an input changes;
// - the sync's labels lane (§7): a viewer that merges `labels` (dictionary, `set`, `del`, `all`) holds exactly
//   marketer_availability_catalogue() after every change, including a box whose sachets follow it (pack expansion), a
//   product hidden and deleted, a geography change (only the labels that flipped, with the governorates' list, at the
//   very next sync while the stale labels are few) and more than 400 changed products (`all: true`).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture,sync,assembleLabels}=require('./support/catalogue-sync-client.cjs');
const {D,P,id}=require('./support/catalogue-delta-fixture.cjs');

const TIME=/\b(now|clock_timestamp|statement_timestamp|transaction_timestamp|timeofday)\s*\(|\bcurrent_(date|time|timestamp)\b|\blocaltime(stamp)?\b/i;

// Three warehouses: W1 (the fixture's, Damascus «Mazza»), W2 (Aleppo «Aziziyeh») and W3 (Damascus «Midan»), so that
// Damascus is served by two warehouses (labels by area there) and Aleppo by one.
async function geography(c){
 await c.raw(`insert into warehouses(id,name,province_id) values($1,'W2',$3),($2,'W3',$4)`,[D(30),D(31),c.provinceB,c.province]);
 await c.raw(`insert into captains(id,name,phone,email,warehouse_id,delivery_fee,active) values
  ($1,'Ward','0944000031','lbl-w2@test',$3,0,true),($2,'Nour','0944000032','lbl-w3@test',$4,0,true)`,[D(32),D(33),D(30),D(31)]);
 c.areaB=await c.save('area',null,{name:'Aziziyeh',province_id:c.provinceB,delivery_fee:9});
 c.areaC=await c.save('area',null,{name:'Midan',province_id:c.province,delivery_fee:8});
 await c.call('admin','select save_captain_areas($1,$2,$3)',[D(32),[c.areaB],[]]);
 await c.call('admin','select save_captain_areas($1,$2,$3)',[D(33),[c.areaC],[]]);
 // Stock in different warehouse sets: W2 only, W3 only, W1 and W3, nowhere.
 const sets=[[D(30)],[D(31)],[id(3),D(31)],[]];
 for(const [k,ids] of [[0,c.bulk.slice(0,20)],[1,c.bulk.slice(20,40)],[2,c.bulk.slice(40,60)],[3,c.bulk.slice(60,70)]]){
  await c.raw('update stock set qty=0 where product_id=any($1::uuid[])',[ids]);
  for(const w of sets[k])await c.raw(`insert into stock(warehouse_id,product_id,qty) select $1,x,6 from unnest($2::uuid[]) x
   on conflict (warehouse_id,product_id) do update set qty=excluded.qty`,[w,ids]);
 }
 // Manual labels: soon with a date, by governorate and area, out and hidden, unavailable with a text.
 await c.raw(`insert into product_availability(product_id,mode,state,soon_line,eta_date,eta_source,blocked_visibility,label_text) values
  ($1,'manual','soon',true,current_date+5,'شحنة',default,null),
  ($2,'manual','provinces',false,null,null,default,null),
  ($3,'manual','out',false,null,null,'hide','نفد مؤقتاً'),
  ($4,'manual','unavailable',false,null,null,'show','غير متوفر'),
  ($5,'auto','available',true,null,null,default,null)`,[c.bulk[80],c.bulk[81],c.bulk[82],c.bulk[83],c.bulk[84]]);
 await c.raw('insert into product_availability_provinces(product_id,province_id) values($1,$2),($1,$3)',[c.bulk[81],c.province,c.provinceB]);
 await c.raw('insert into product_availability_areas(product_id,area_id) values($1,$2)',[c.bulk[81],c.areaC]);
 // A reservation and an open order line (exceptions computed product by product).
 await c.raw(`insert into stock_reservations(warehouse_id,product_id,qty,order_id) values($1,$2,2,$3)`,[id(3),c.bulk[90],c.orders.A1]);
}

// The labels map of a full read, without checked_at.
const labels=async(c,role='A1')=>{const r=await c.call(role,'select marketer_availability_catalogue()');delete r.checked_at;return r;};
const mapOf=async(c,ids)=>(await c.raw(`select coalesce(jsonb_object_agg(product_id,label),'{}') m from naturecare_private.catalogue_labels($1::uuid[])`,[ids]))[0].m;

async function setup(t){
 const f=await syncFixture(t,{viewers:['A1','sup']});
 await geography(f.c);
 // Labels are not part of the card check: every viewer is checked against marketer_availability_catalogue().
 const checkLabels=async label=>{
  const out={};
  for(const v of f.viewers){
   const r=await sync(f.c,v,f.states[v]);
   f.states[v]=r.state;out[v]=r.stats;
   assert.deepEqual(assembleLabels(r.state),await labels(f.c,v),`${label} · ${v}`);
   const lane=r.stats.answers.map(a=>a.labels).filter(Boolean);
   out[v].lane=lane;
   for(const l of lane)assert.ok(l.checked_at,`${label} · ${v}: checked_at`);
  }
  return out;
 };
 return {...f,checkLabels};
}

test('catalogue labels | the set-based labels equal the full read, for all and for any subset',async t=>{
 const {c}=await setup(t);
 const full=(await labels(c)).products;
 assert.deepEqual(await mapOf(c,null),full,'catalogue_labels(null) equals marketer_availability_catalogue');
 const kinds=new Set(Object.values(full).map(l=>JSON.stringify(l)));
 assert.ok(kinds.size>=8,`varied labels: ${kinds.size}`);
 const visible=Object.keys(full);
 const hidden=(await c.raw('select id from products where not app_published or not active limit 5')).map(r=>r.id);
 const subsets=[[],[c.box,c.sachet],[c.bulk[80],c.bulk[81],c.bulk[82],c.bulk[90],P(2)],visible.filter((_,i)=>i%7===0),
  [...visible.slice(0,30),...hidden,D(999)]];
 for(const ids of subsets){
  const want=Object.fromEntries(ids.filter(x=>x in full).map(x=>[x,full[x]]));
  assert.deepEqual(await mapOf(c,ids),want,`subset of ${ids.length}`);
 }
 const key=(await c.raw(`select naturecare_private.catalogue_label_key($1::jsonb) k`,[JSON.stringify(full[P(1)])]))[0].k;
 assert.match(key,/^[0-9a-f]{12}$/);
 // Private: nobody but the owner can run them.
 const grants=await c.raw(`select p.proname,r.rolname from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  cross join (values ('public'),('anon'),('authenticated')) r(rolname)
  where n.nspname='naturecare_private' and p.proname in ('catalogue_labels','catalogue_label_key','catalogue_label_lane')
   and has_function_privilege(case r.rolname when 'public' then 'anon' else r.rolname end,p.oid,'execute')`);
 assert.deepEqual(grants,[]);
});

// §20.4, found by the load model (T15): the labels of a few products must not read the whole catalogue. A sale or a
// stock move sends this lane to every session that syncs after it, so it is the most frequent answer after "nothing".
test('catalogue labels | a few products: no scan of products, the provinces checked once each',async t=>{
 const {c}=await setup(t);
 const work=async ids=>{
  await c.db.exec("reset role;begin;set local track_functions='all'");
  try{
   const q=`select
    (select coalesce(sum(seq_scan),0) from pg_stat_xact_user_tables where schemaname='public' and relname='products')::int seq,
    (select coalesce(sum(calls),0) from pg_stat_xact_user_functions where funcname='province_multi_warehouse')::int multi`;
   const a=(await c.db.query(q)).rows[0];
   await c.db.query('select naturecare_private.catalogue_label_body($1::uuid[])',[ids]);
   const b=(await c.db.query(q)).rows[0];
   return {seq:b.seq-a.seq,multi:b.multi-a.multi};
  }finally{await c.db.exec('rollback');}
 };
 const provinces=Number((await c.raw('select count(distinct s.province_id) n from naturecare_private.served_areas() s'))[0].n);
 const areas=Number((await c.raw('select count(*) n from naturecare_private.served_areas() s'))[0].n);
 assert.ok(areas>provinces,`the geography has more areas (${areas}) than provinces (${provinces})`);
 // An empty set computes no label: what is left is the multi_provinces list, one check per province.
 const none=await work([]);
 assert.ok(none.multi<=provinces,`multi_provinces: province_multi_warehouse ran ${none.multi} times for ${provinces} provinces`);
 // One product is read by key. (Larger sets join on pack_of and stock, where this small fixture's planner may prefer a
 // scan; the load model measures them at 2,000 and 5,200 SKUs on PostgreSQL 17.)
 assert.equal((await work([P(1)])).seq,0,'one product: no sequential scan of products');
});

test('catalogue labels | nothing in the closure reads the clock',async t=>{
 const {c}=await setup(t);
 const fns=await c.raw(`select n.nspname||'.'||p.proname name,p.prosrc src from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','naturecare_private')`);
 const views=await c.raw(`select n.nspname||'.'||c.relname name,pg_get_viewdef(c.oid) src from pg_class c
  join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('v','m') and n.nspname in ('public','naturecare_private')`);
 const byName=new Map();
 for(const x of [...fns,...views]){if(!byName.has(x.name))byName.set(x.name,[]);byName.get(x.name).push(x.src);}
 const seen=new Set(),queue=['naturecare_private.catalogue_labels','naturecare_private.availability_label'];
 const offenders=[];
 while(queue.length){
  const name=queue.shift();
  if(seen.has(name)||!byName.has(name))continue;
  seen.add(name);
  for(const src of byName.get(name)){
   if(TIME.test(src))offenders.push(name);
   for(const m of src.matchAll(/\b(public|naturecare_private)\.([a-z_][a-z0-9_]*)/g))queue.push(m[1]+'.'+m[2]);
  }
 }
 assert.ok(seen.has('naturecare_private.warehouse_net')&&seen.has('naturecare_private.queued_units'),'the closure was followed');
 assert.deepEqual([...new Set(offenders)],[],'labels must not depend on the time');
});

test('catalogue labels | the sync lane keeps every viewer exact',async t=>{
 const {c,checkLabels}=await setup(t);
 const first=await checkLabels('first download');
 for(const [v,x] of Object.entries(first)){
  assert.equal(x.lane.length,1,`${v}: one labels lane on the complete set`);
  assert.equal(x.lane[0].all,true,v);
  assert.ok(Object.keys(x.lane[0].dict).length<Object.keys(x.lane[0].set).length/4,`${v}: labels interned`);
 }
 const quiet=await checkLabels('no change');
 for(const [v,x] of Object.entries(quiet))assert.deepEqual(x.lane,[],`${v}: no labels lane when nothing changed`);

 const step=async(label,write,expect)=>{await write();const s=await checkLabels(label);if(expect)for(const [v,x] of Object.entries(s))expect(x,v);return s;};
 const narrow=ids=>(x,v)=>{
  assert.equal(x.lane.length,1,`${v}: one lane`);
  assert.ok(!x.lane[0].all,`${v}: not every label`);
  const sent=[...Object.keys(x.lane[0].set||{}),...(x.lane[0].del||[])];
  for(const i of ids)assert.ok(sent.includes(i),`${v}: ${i} sent`);
  assert.ok(sent.length<=12,`${v}: ${sent.length} labels sent`);
  // multi_provinces travels only with every label (gap plan step 4): a narrow lane leaves it out.
  assert.ok(!('multi_provinces' in x.lane[0])||Array.isArray(x.lane[0].multi_provinces),v);
 };
 await step('stock moves to W2',async()=>{
  await c.raw('update stock set qty=0 where product_id=$1',[c.bulk[100]]);
  await c.raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,4) on conflict (warehouse_id,product_id) do update set qty=4',[D(30),c.bulk[100]]);
 },narrow([c.bulk[100]]));
 await step('box sold out: the sachets follow',()=>c.raw('update stock set qty=0 where product_id=$1',[c.box]),narrow([c.box,c.sachet]));
 await step('box back',()=>c.raw('update stock set qty=7 where product_id=$1',[c.box]),narrow([c.box,c.sachet]));
 await step('manual label',()=>c.raw(`insert into product_availability(product_id,mode,state,blocked_visibility,label_text) values($1,'manual','unavailable','show','قريباً')`,[c.bulk[101]]),narrow([c.bulk[101]]));
 await step('manual label back to auto',()=>c.raw('delete from product_availability where product_id=$1',[c.bulk[101]]),narrow([c.bulk[101]]));
 // A released reservation that leaves the label as it was (still available) is no flip (gap plan step 4): no viewer
 // gets a lane, not even the one who computed it again, and every viewer stays exact.
 await step('reservation released',()=>c.raw('delete from stock_reservations where product_id=$1',[c.bulk[90]]),
  (x,v)=>assert.deepEqual(x.lane,[],`${v}: no label flipped, no lane`));
 await step('order assigned',()=>c.raw("update orders set status='assigned' where id=$1",[c.orders.A1]));
 await step('product hidden',()=>c.raw('update products set app_published=false where id=$1',[c.bulk[102]]),(x,v)=>{
  assert.ok((x.lane[0]?.del||[]).includes(c.bulk[102]),`${v}: hidden product deleted from the labels`);
 });
 await step('product shown',()=>c.raw('update products set app_published=true where id=$1',[c.bulk[102]]),narrow([c.bulk[102]]));
 await step('new product',()=>c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
  values($1,'Label new',30,10,$2,20,true,now(),'n')`,[D(950),c.care]),narrow([D(950)]));
 await step('product deleted',()=>c.raw('delete from products where id=$1',[D(950)]),(x,v)=>{
  assert.ok((x.lane[0]?.del||[]).includes(D(950)),`${v}: deleted product removed from the labels`);
 });
 await step('category off',()=>c.raw('update product_categories set active=false where id=$1',[c.hair]));
 await step('category on',()=>c.raw('update product_categories set active=true where id=$1',[c.hair]));
 // A geography change: every viewer is exact at its very next sync (the stale labels are fewer than
 // naturecare.catalogue_label_slice_over, so the first sync computes them all), yet the lane carries only the labels
 // that flipped and the governorates' list, not every label (re-measure of 21 December: about 117 KB gzip a session).
 const before=(await c.raw('select pg_current_xact_id()::text x'))[0].x;
 const closed=await step('an area closes: the labels that flipped',()=>c.raw('update delivery_areas set active=false where id=$1',[c.areaC]),(x,v)=>{
  assert.equal(x.lane.length,1,`${v}: one lane`);
  assert.notEqual(x.lane[0].all,true,`${v}: not every label`);
  assert.ok(Array.isArray(x.lane[0].multi_provinces),`${v}: with the governorates' list`);
 });
 const geoFlips=Number((await c.raw(`select count(distinct key) n from naturecare_private.catalogue_changes where kind='L' and xid>$1::xid8`,[before]))[0].n);
 for(const [v,x] of Object.entries(closed)){
  const n=Object.keys(x.lane[0].set||{}).length;
  assert.ok(n>0&&n<=geoFlips,`${v}: ${n} labels sent, ${geoFlips} flipped`);
 }
 await step('the area opens again',()=>c.raw('update delivery_areas set active=true where id=$1',[c.areaC]));
 // Each label is kept per product (catalogue_label_cache), so many changed products cost their own labels only: the
 // lane stays a subset until it would carry more than half the visible products (the load model found that a switch
 // to every label at 100 ids sent every label to most sessions of a busy hour).
 const mid=await step('more than 100 products change',()=>c.raw(`update stock set qty=qty+1 where warehouse_id=$1
  and product_id in (select id from products where id<>all($2::uuid[]) order by id limit 150)`,[id(3),[c.box,c.sachet]]));
 // One more unit flips few labels (gap plan step 4, and the owner's condition: only the states that changed): the
 // first viewer computes the 150 labels again and, like every other viewer, is sent only those that flipped (a
 // sold-out product back in stock), as a subset.
 const count=l=>l?Object.keys(l.set||{}).length+(l.del||[]).length:0;
 const flipped=Number(await c.one(`select count(distinct key) from naturecare_private.catalogue_changes where kind='L'
  and xid>=(select max(xid) from naturecare_private.catalogue_changes where kind='a')`));
 assert.ok(flipped>0&&flipped<100,`precondition: a few of the 150 labels flipped (${flipped})`);
 for(const [v,x] of Object.entries(mid)){
  assert.equal(x.lane[0]?.all,false,`${v}: 150 changed products are a subset`);
  assert.equal(count(x.lane[0]),flipped,`${v}: ${count(x.lane[0])} labels sent, ${flipped} flipped`);
 }
 const wide=await step('more than 400 products change',async()=>{
  await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
   select gen_random_uuid(),'Label bulk '||n,20,5,$1,20,true,now()-interval '30 days','b' from generate_series(1,120) n`,[c.care]);
  await c.raw(`insert into stock(warehouse_id,product_id,qty) select $1,id,3 from products
   on conflict (warehouse_id,product_id) do update set qty=stock.qty+1`,[D(31)]);
 });
 assert.ok(Number((await c.raw('select count(*) n from products'))[0].n)>400);
 for(const [v,x] of Object.entries(wide))assert.equal(x.lane[0]?.all,true,`${v}: more than half the products changed: the lane carries every label`);
 // A stock move that changes no label (gap plan step 4): the first viewer computes it again and, like the others, gets
 // no lane at all (the owner's condition: only the states that changed).
 const stale=Number(await c.one('select cardinality(naturecare_private.catalogue_label_stale($1::uuid[]))',[[c.bulk[200]]]));
 assert.equal(stale,0,'precondition: no stale label before the move');
 const sale=await step('a stock move that changes no label',()=>c.raw('update stock set qty=qty+1 where product_id=$1 and warehouse_id=$2',[c.bulk[200],id(3)]));
 assert.equal(Number(await c.one('select cardinality(naturecare_private.catalogue_label_stale($1::uuid[]))',[[c.bulk[200]]])),0,
  'the first viewer computed the label again');
 for(const [v,x] of Object.entries(sale))assert.deepEqual(x.lane,[],`${v}: no label flipped, no lane`);
});

// Every label (a complete set, a geography change, many products) is the same for every viewer: it is computed once
// per change and kept, product by product, in naturecare_private.catalogue_label_cache with the snapshot it was computed
// under, so 10,000 sessions after an area closes cost one computation, not 10,000, and a sale or a stock move computes
// again only the labels of the products it touched (the load model found that one memo of every label, dropped by each
// order, cost seconds a sync at 10,000 sessions). A read-only transaction computes without writing.
test('catalogue labels | every label is computed once per change, not once per viewer',async t=>{
 const {c}=await setup(t);
 const lane=async({readOnly=false}={})=>{
  await c.db.exec(`reset role;begin${readOnly?' read only':''};set local track_functions='all'`);
  try{
   // The view also holds counts not yet flushed from earlier transactions: take the difference. A computation is a
   // run of availability_label (a manual label) or of catalogue_label_batch (every other label, in one pass); the
   // labels it kept are the cache rows this transaction wrote.
   const count=async()=>Number((await c.db.query("select coalesce(sum(calls),0) n from pg_stat_xact_user_functions where funcname in ('availability_label','catalogue_label_batch')")).rows[0].n);
   const before=await count();
   const l=(await c.db.query('select naturecare_private.catalogue_label_lane(null) l')).rows[0].l;
   const runs=await count()-before;
   const kept=Number((await c.db.query('select count(*) n from naturecare_private.catalogue_label_cache where xmin=pg_current_xact_id()::xid')).rows[0].n);
   await c.db.exec('commit');
   return {runs,kept,map:Object.fromEntries(Object.entries(l.set).map(([k,v])=>[k,l.dict[v]])),lane:l};
  }catch(e){await c.db.exec('rollback');throw e;}
 };
 const exact=async(x,label)=>assert.deepEqual(x.map,(await labels(c)).products,label);
 const first=await lane();
 assert.ok(first.runs>0);await exact(first,'first');
 const second=await lane();
 assert.equal(second.runs,0,'the second viewer reads the memo');await exact(second,'memo');
 assert.ok(second.lane.checked_at&&second.lane.all===true&&Array.isArray(second.lane.multi_provinces));
 await c.raw('update products set price=price+1 where id=$1',[P(1)]);
 assert.equal((await lane()).runs,0,'a price change keeps the labels');
 await c.raw('update stock set qty=0 where product_id=$1',[c.bulk[5]]);
 const moved=await lane();
 assert.ok(moved.runs>0,'a stock change computes them again');await exact(moved,'after a stock change');
 assert.ok(moved.kept>=1&&moved.kept<=2,`only the moved product's label is computed again (${moved.kept} kept)`);
 assert.equal((await lane()).runs,0);
 await c.raw('update delivery_areas set active=false where id=$1',[c.areaB]);
 const ro=await lane({readOnly:true});
 assert.ok(ro.runs>0);await exact(ro,'read only');
 const after=await lane();
 assert.ok(after.runs>0,'the read-only call wrote no memo');await exact(after,'after read only');
 const memo=await c.raw(`select relrowsecurity rls,(select count(*) from information_schema.role_table_grants g
  where g.table_schema='naturecare_private' and g.table_name='catalogue_label_cache' and g.grantee in ('anon','authenticated','PUBLIC'))::int grants
  from pg_class where oid='naturecare_private.catalogue_label_cache'::regclass`);
 assert.deepEqual(memo,[{rls:true,grants:0}]);
});
