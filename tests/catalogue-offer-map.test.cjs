// The set-based offer engine (docs/offer-engine-performance.ar.md): naturecare_private.offer_map answers, for every
// product at once, exactly what the per-product functions answer one product at a time. The per-product functions stay
// for quotes and orders, so this test also catches a later change to one of them that offer_map does not follow.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap}=require('./database-fixture.cjs');
const {catalogue,P}=require('./catalogue-offer-fixture.cjs');

test('offer engine | offer_map equals offer_for, free_offer_for, multibuy_for and delivery_offer_for on every product',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 const c=await catalogue(db);
 const products=(await c.raw('select id from products order by id')).map(r=>r.id);
 assert.equal(products.length,33);
 // created_at breaks a tie of position (and of price or discount) before the id: in each pair below the older offer
 // has the larger id, so an engine that skipped created_at would pick the other one.
 const winners=Object.fromEntries((await db.query(`select product_id,discount->>'id' discount,free->>'id' free,
   multibuy->>'id' multibuy,delivery->>'id' delivery from naturecare_private.offer_map('customer')`)).rows.map(r=>[r.product_id,r]));
 assert.deepEqual([winners[P(13)]?.discount,winners[P(17)]?.free,winners[P(16)]?.multibuy,winners[P(18)]?.delivery],
  [c.offers[62],c.offers[64],c.offers[66],c.offers[67]]);
 // Both channels, and both audiences: the sellers' (every offer) and the customer app's (customer_app offers only).
 for(const audience of ['','customer_app'])for(const channel of ['customer','personal']){
  await db.exec('begin');
  await db.query("select set_config('naturecare.offer_audience',$1,true)",[audience]);
  const rows=await db.query(`select p.id,naturecare_private.offer_for(p.id,$1,null) discount,naturecare_private.free_offer_for(p.id,$1) free,
    naturecare_private.multibuy_for(p.id,$1) multibuy,naturecare_private.delivery_offer_for(p.id,$1) delivery from products p order by p.id`,[channel]);
  const expected=Object.fromEntries(rows.rows.filter(r=>r.discount||r.free||r.multibuy||r.delivery).map(r=>[r.id,r]));
  const map=await db.query('select product_id id,discount,free,multibuy,delivery from naturecare_private.offer_map($1) order by product_id',[channel]);
  const got=Object.fromEntries(map.rows.map(r=>[r.id,r]));
  assert.deepEqual(got,expected,`${channel} channel, audience «${audience||'sellers'}»`);
  // The JSON text too: the catalogues send these objects as they are.
  for(const id of Object.keys(expected))for(const k of ['discount','free','multibuy','delivery'])
   assert.equal(JSON.stringify(got[id][k]),JSON.stringify(expected[id][k]));
  // A subset of products, and one kind at a time, give the same rows.
  const some=products.filter((_,i)=>i%3===0);
  const part=await db.query('select product_id id,discount,free,multibuy,delivery from naturecare_private.offer_map($1,$2::uuid[]) order by product_id',[channel,some]);
  assert.deepEqual(Object.fromEntries(part.rows.map(r=>[r.id,r])),Object.fromEntries(Object.entries(expected).filter(([id])=>some.includes(id))));
  for(const kind of ['discount','free','multibuy','delivery']){
   const one=await db.query(`select product_id id,${kind} v from naturecare_private.offer_map($1,null,array[$2]) where ${kind} is not null order by product_id`,[channel,kind]);
   assert.deepEqual(Object.fromEntries(one.rows.map(r=>[r.id,r.v])),
    Object.fromEntries(Object.entries(expected).filter(([,r])=>r[kind]).map(([id,r])=>[id,r[kind]])),kind);
  }
  await db.exec('rollback');
 }
});

// T3 of the change-only catalogue (spec §5.2 and §20.4): a delta asks offer_map for a few products, so it must count
// the sold pieces (offer_used) only of the limited offers that cover those products, and its rows must stay exactly
// those of the full map, JSON text included.
test('offer engine | a subset counts offer_used only for the limited offers that cover it, with the full map rows',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 const c=await catalogue(db);
 const products=(await c.raw('select id from products order by id')).map(r=>r.id);
 await db.exec('begin');
 // A counting wrapper around the real offer_used, for this transaction only.
 await db.exec(`alter function naturecare_private.offer_used(uuid, uuid) rename to offer_used_counted;
  create function naturecare_private.offer_used(p_offer uuid, p_except uuid default null) returns bigint
  language plpgsql stable as $f$ begin
    perform set_config('test.offer_used', current_setting('test.offer_used', true) || ',' || p_offer, true);
    return naturecare_private.offer_used_counted(p_offer, p_except);
  end $f$;`);
 const calls=async(sql,params)=>{
  await db.query("select set_config('test.offer_used','',true)");
  const rows=(await db.query(sql,params)).rows;
  const seen=(await db.query("select current_setting('test.offer_used',true) s")).rows[0].s.split(',').filter(Boolean);
  return {rows,seen};
 };
 const mapSql='select product_id id,discount::text,free::text,multibuy::text,delivery::text from naturecare_private.offer_map($1,$2::uuid[]) order by product_id';
 // The limited offers of offer_map's kinds (not delivery, which has no limit, nor basket) that hold now on the channel and cover one of the products, by offer_covers.
 const covering=async(channel,ids)=>(await db.query(`select distinct f.id from public.product_offers f join public.products p on p.id = any($2::uuid[])
   where f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now()) and $1 = any(f.channels)
     and f.total_limit is not null and f.kind in ('discount', 'bundle', 'gift', 'multibuy') and naturecare_private.offer_covers(f, p)
   order by f.id`,[channel,ids])).rows.map(r=>r.id);
 for(const channel of ['customer','personal']){
  const full=await calls(mapSql,[channel,null]);
  const limited=await covering(channel,products);
  assert.ok(limited.length>=5,`${channel}: ${limited.length} limited offers`);
  assert.deepEqual([...full.seen].sort(),limited,`${channel}: the full map counts each covering limited offer once`);
  const byId=Object.fromEntries(full.rows.map(r=>[r.id,r]));
  const subsets=[...products.map(id=>[id]),products.filter((_,i)=>i%3===0),products.filter((_,i)=>i%5===1),[]];
  for(const ids of subsets){
   const part=await calls(mapSql,[channel,ids]);
   assert.deepEqual(part.rows,ids.filter(id=>byId[id]).sort().map(id=>byId[id]),`${channel} ${ids.length} ids: rows`);
   const want=await covering(channel,ids);
   assert.deepEqual([...part.seen].sort(),want,`${channel} ${ids.join(',')}: offer_used only for the covering limited offers`);
   assert.equal(new Set(part.seen).size,part.seen.length,'once per offer');
  }
  // One product asks far less than the full map (a sold-out offer still covers its products: it must be counted to
  // know that it is sold out), and an empty subset asks nothing.
  const fewest=Math.min(...await Promise.all(products.map(async id=>(await covering(channel,[id])).length)));
  assert.ok(fewest<=1&&fewest<limited.length,`${channel}: ${fewest} of ${limited.length}`);
  assert.deepEqual((await calls(mapSql,[channel,[]])).seen,[]);
 }
 await db.exec('rollback');
});
