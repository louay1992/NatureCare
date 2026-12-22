// The incremental re-sort after a rename (owner's decision of 2026-12-20). A rename, an option name or a position (`pos`
// in the change log: the card may only move, nothing can appear or vanish) used to make the first syncing viewer of
// each audience compute the whole card order again (every visible product read, team_price_valid for each, the drop
// rule for every limited discount). The order memo now keeps each entry's sort key, and a window with `pos` families
// only re-sorts those families' entries in place: database work is bounded by the families that moved, and the order,
// its hash and every assembled catalogue stay exactly those of a full read.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture}=require('./support/catalogue-sync-client.cjs');
const {bootstrap}=require('./database-fixture.cjs');
const {deltaCatalogue,id}=require('./support/catalogue-delta-fixture.cjs');

// Grow the catalogue to `total` SKUs as catalogue-subset-work does: blocks of a head with two options and three
// standalone products, published long ago, with stock, a third of the heads pinned by team B.
async function grow(c,total){
 const have=Number((await c.raw('select count(*) n from products'))[0].n);
 const n=total-have;
 if(n<=0)return;
 const start=c.grown??0;
 const ids=Array.from({length:n},(_,i)=>id(300000+start+i));
 c.grown=start+Math.ceil(n/6)*6;
 const role=i=>{const k=i%6;return k===0?'head':k<3?'option':'solo';};
 const heads=[],isHead=[],options=[];
 ids.forEach((x,i)=>{if(role(i)==='option')options.push([x,i]);else{heads.push(x);isHead.push(role(i)==='head');}});
 await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description,family_name,option_name,option_value,option_position)
  select g.id,'Grown '||lpad((g.n+$5)::text,5,'0'),15+(g.n*13)%600,5+(g.n*7)%90,case when g.n%2=0 then $2::uuid else $3::uuid end,20,true,
   now()-interval '40 days','grown '||g.n,
   case when g.head then 'Grown '||g.n end,case when g.head then 'الحجم' end,case when g.head then 'صغير' end,0
  from unnest($1::uuid[],$4::boolean[]) with ordinality g(id,head,n)`,[heads,c.care,c.hair,isHead,start]);
 await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description,family_id,option_value,option_position)
  select o.id,'Grown option '||o.i,20+(o.i*11)%500,6,$3::uuid,20,true,now()-interval '40 days','option '||o.i,o.head,'خيار '||o.k,o.k
  from unnest($1::uuid[],$2::uuid[],$4::int[],$5::int[]) o(id,head,i,k)`,
  [options.map(([x])=>x),options.map(([,i])=>ids[i-(i%6)]),c.care,options.map(([,i])=>start+i),options.map(([,i])=>i%6)]);
 await c.raw('insert into stock(warehouse_id,product_id,qty) select $1,x,4 from unnest($2::uuid[]) x',[id(3),ids]);
 await c.raw(`insert into team_product_margins(team_id,product_id,margin) select $1,x,6+(n%9) from unnest($2::uuid[]) with ordinality u(x,n) where n%3=0`,
  [c.teams.B,heads]);
 await c.raw('analyze');
}

// The work of the audience's card order (catalogue_order_of) in a transaction that is rolled back: product rows read
// and the price and drop calls (team_price_valid, team_margin, seller_dropped, offer_used).
async function orderWork(c,team){
 const q=`select (select coalesce(sum(coalesce(seq_tup_read,0)+coalesce(idx_tup_fetch,0)),0) from pg_stat_xact_user_tables
   where schemaname='public' and relname='products')::int rows,
  (select coalesce(sum(calls),0) from pg_stat_xact_user_functions
   where funcname in ('team_price_valid','team_margin','seller_dropped','offer_used'))::int calls`;
 await c.db.exec("reset role;begin;set local track_functions='all'");
 try{
  const a=(await c.db.query(q)).rows[0];
  const keys=(await c.db.query(`select keys from naturecare_private.catalogue_order_of('m',$1,$1,$1)`,[team])).rows[0].keys;
  const b=(await c.db.query(q)).rows[0];
  const full=(await c.db.query('select keys from naturecare_private.catalogue_order($1)',[team])).rows[0].keys;
  assert.deepEqual(keys,full,'the order is the order of a full read');
  return {rows:b.rows-a.rows,calls:b.calls-a.calls};
 }finally{await c.db.exec('rollback');}
}

// The function calls of one sync call of `role` from `cursor`, in a transaction that is rolled back.
async function workOf(c,role,cursor){
 const rpc=role.startsWith('sup')?'supervisor_catalogue_sync':'catalogue_sync';
 const q=`select (select coalesce(jsonb_object_agg(funcname,calls),'{}') from pg_stat_xact_user_functions) f`;
 await c.db.exec("set track_functions='all'");
 await c.db.exec('begin');
 try{
  const a=(await c.db.query(q)).rows[0];
  await c.as(role,rpc);
  const answer=(await c.db.query(`select ${rpc}($1,null) r`,[cursor])).rows[0].r;
  await c.db.exec('reset role');
  const b=(await c.db.query(q)).rows[0];
  const calls=Object.fromEntries(Object.entries(b.f).map(([f,n])=>[f,Number(n)-Number(a.f[f]??0)]).filter(([,n])=>n>0));
  return {calls,answer};
 }finally{await c.db.exec('rollback;reset role');}
}

test('catalogue order re-sort | a rename re-sorts the moved families only',async t=>{
 const {c,states,check}=await syncFixture(t,{viewers:['A1','A2','sup']});
 await check('first download');
 const visible=Number(await c.one(`select count(*) from products where active and app_published and archived_at is null`));

 await t.test('the first viewer after a rename reads the moved family, not the catalogue',async()=>{
  const x=await c.one(`select p.id from products p where p.id=any($1::uuid[]) and p.family_id is null order by p.id limit 1`,[c.bulk]);
  await c.raw("update products set name='Aaa re-sorted first' where id=$1",[x]);
  for(const v of ['A1','sup']){
   const w=await workOf(c,v,states[v].cursor);
   assert.ok(w.answer.order_hash,`${v}: precondition, the rename sends the order hash`);
   assert.equal(w.calls.catalogue_card_order??0,0,`${v}: no whole card order (${JSON.stringify(w.calls)})`);
   assert.ok((w.calls.team_margin??0)<visible/4,`${v}: team_margin ${w.calls.team_margin} calls for ${visible} visible products`);
  }
  await check('after a rename');
 });

 await t.test('renames in two families, then a family member moved by position: still the order of a full read',async()=>{
  const [a,b]=(await c.raw(`select p.id from products p where p.id=any($1::uuid[]) and p.family_id is null order by p.id offset 3 limit 2`,[c.bulk])).map(r=>r.id);
  await c.raw("update products set name='Zzz last' where id=$1",[a]);
  await c.raw("update products set name='Mmm middle' where id=$1",[b]);
  await check('two renames');
  const m=await c.one(`select q.id from products q where q.family_id is not null and q.option_value is not null and q.id<>q.family_id order by q.id limit 1`);
  await c.raw("update products set option_position=option_position+7, name='Aab moved member' where id=$1",[m]);
  await check('a member renamed and moved');
 });

 await t.test('the memo order equals the order computed from scratch for every audience',async()=>{
  for(const k of (await c.raw(`select maud::text maud,kind,keys from naturecare_private.catalogue_order_memo`))){
   const team=k.kind==='m'?k.maud:null;
   const full=(await c.raw('select keys from naturecare_private.catalogue_order($1::uuid)',[team]))[0].keys;
   assert.deepEqual(k.keys,full,`${k.kind} ${k.maud}`);
  }
 });
});

// §20.4 for the order: at 2,000 and 5,200 SKUs, the re-sort after a rename reads the moved family, not the catalogue,
// and its work does not grow with the catalogue beyond index depth; the whole order (no memo) grows with every SKU.
test('catalogue order re-sort | the same work at 2,000 and 5,200 SKUs',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 const c=await deltaCatalogue(db);
 const team=c.teams.A;
 const at={};
 for(const total of [2000,5200]){
  await grow(c,total);
  // The audience's memo as of now (the whole order, kept), then a rename.
  await c.raw('delete from naturecare_private.catalogue_order_memo');
  await c.raw(`select naturecare_private.catalogue_order_of('m',$1,$1,$1)`,[team]);
  const whole=await orderWork(c,team);
  const x=await c.one(`select id from products where name like 'Grown 0%' and family_name is null and family_id is null order by name limit 1 offset $1`,[total===2000?3:9]);
  await c.raw("update products set name=name||' renamed' where id=$1",[x]);
  at[total]={whole,resort:await orderWork(c,team)};
  // The memo dropped: the whole order again (the old path), for the comparison.
  await c.raw('delete from naturecare_private.catalogue_order_memo');
  at[total].full=await orderWork(c,team);
 }
 t.diagnostic(JSON.stringify(at));
 for(const total of [2000,5200]){
  assert.ok(at[total].resort.calls<=10,`${total}: ${at[total].resort.calls} price and drop calls`);
  assert.ok(at[total].resort.rows<200,`${total}: ${at[total].resort.rows} product rows read`);
  assert.ok(at[total].full.rows>=total,`${total}: the whole order reads every product (${at[total].full.rows})`);
 }
 assert.ok(at[5200].resort.rows<=at[2000].resort.rows+40,`no growth with the catalogue: ${at[2000].resort.rows} -> ${at[5200].resort.rows}`);
});
