// The per-audience memo of the top-level keys (gap plan step 3b). A top-level change (a basket tier, a collection, a
// rank) is synced by every member of a team; the top-level keys are the same for all of them, so the first syncing
// member builds them once and keeps them in naturecare_private.catalogue_top_memo with the snapshot and the clock they
// were read under. A later member of the same audience reuses them only when catalogue_changed between that snapshot
// and hers shows no top-level change, nothing complete or wide, and no lane item (a limited offer's count) they show.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture,sync}=require('./support/catalogue-sync-client.cjs');

const TOP=['basket_tiers','order_tiers','daily_deals','combo_list','price_guidance'];
// The top-level keys of an answer: every key (`top`) or the changed ones (`top_patch`, gap plan step 3b).
const topOf=a=>a.top??a.top_patch;

// The function calls of one sync call of `role` from `cursor`, in a transaction that is rolled back (it writes nothing).
async function callsOf(c,role,cursor){
 const stats="select coalesce(jsonb_object_agg(funcname,calls),'{}') x from pg_stat_xact_user_functions";
 await c.db.exec("set track_functions='all'");
 await c.db.exec('begin');
 try{
  const a=(await c.db.query(stats)).rows[0].x;
  await c.as(role,'catalogue_sync');
  const answer=(await c.db.query('select catalogue_sync($1,null) r',[cursor])).rows[0].r;
  await c.db.exec('reset role');
  const b=(await c.db.query(stats)).rows[0].x;
  const calls=Object.fromEntries(Object.entries(b).map(([f,n])=>[f,Number(n)-Number(a[f]??0)]).filter(([,n])=>n>0));
  return {calls,answer,builders:TOP.reduce((n,f)=>n+(calls[f]??0),0)};
 }finally{await c.db.exec('rollback;reset role');}
}

test('catalogue top memo | the top-level keys are built once per audience',async t=>{
 const {c,states,check}=await syncFixture(t,{viewers:['A1','A2','B1']});
 await check('first download');
 const syncOne=async role=>{const r=await sync(c,role,states[role]);states[role]=r.state;return r.stats;};

 await t.test('the second member of a team builds no top-level key',async()=>{
  await c.raw(`insert into product_offers(title,kind,scope,min_total,discount_type,discount_value,active,channels,starts_at,position)
   values('Memo basket','basket','all',333,'percent',3,true,array['customer','personal'],now()-interval '1 hour',5)`);
  const first=await syncOne('A1');
  assert.ok(topOf(first.answers[0]),'A1 gets the new top-level keys');
  const second=await callsOf(c,'A2',states.A2.cursor);
  assert.equal(second.builders,0,`A2 builds no top-level key (${JSON.stringify(second.calls)})`);
  assert.equal(JSON.stringify(topOf(second.answer)),JSON.stringify(topOf(first.answers[0])));
  await check('top from the memo');
 });

 await t.test('a change between the memo and the viewer is never hidden',async()=>{
  await c.raw("update product_offers set min_total=444 where title='Memo basket'");
  await syncOne('A1');
  await c.raw("update product_offers set min_total=555 where title='Memo basket'");
  const third=await callsOf(c,'A2',states.A2.cursor);
  assert.ok(third.builders>0,'the memo is stale for A2');
  assert.ok(JSON.stringify(topOf(third.answer)).includes('555'),'the newer tier, not the memo');
  await check('top after a stale memo');
 });

 await t.test('the memo is private',async()=>{
  const r=await c.raw(`select c.relrowsecurity rls,has_table_privilege('authenticated',c.oid,'select') a,has_table_privilege('anon',c.oid,'select') b
   from pg_class c where c.oid='naturecare_private.catalogue_top_memo'::regclass`);
  assert.deepEqual(r[0],{rls:true,a:false,b:false});
 });
});
