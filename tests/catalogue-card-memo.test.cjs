// The per-audience card memo of the change-only catalogue (gap plan step 3a). A narrow change (a text edit, a price
// patch) is synced by every member of a team; the cards of the changed families are the same for all of them, so the
// first syncing member computes them once and keeps them in naturecare_private.catalogue_card_memo with the snapshot
// and the clock they were read under. A later member of the same audience reuses them only when nothing logged for her
// audience separates that snapshot from her own (catalogue_changed between the two, in whichever order), no lane of
// that window touches the memo's cards, and the memo is not older than the pruned log. Every answer stays deep-equal
// to a fresh full read.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture,sync,sleep}=require('./support/catalogue-sync-client.cjs');
const {P}=require('./support/catalogue-delta-fixture.cjs');

const LAYERS=['with_options','commerce_catalog_before_club','commerce_catalog_before_rankings','commerce_catalog_before_offers',
 'commerce_catalog_before_options','commerce_catalog_before_free_pieces','commerce_catalog_before_basket'];
const SUP=new Set(['sup','supB']);

// The function calls of one sync call of `role` from `cursor`, in a transaction that is rolled back (it writes nothing).
async function callsOf(c,role,cursor){
 const rpc=SUP.has(role)?'supervisor_catalogue_sync':'catalogue_sync';
 const stats="select coalesce(jsonb_object_agg(funcname,calls),'{}') x from pg_stat_xact_user_functions";
 await c.db.exec("set track_functions='all'");
 await c.db.exec('begin');
 try{
  const a=(await c.db.query(stats)).rows[0].x;
  await c.as(role,rpc);
  const answer=(await c.db.query(`select ${rpc}($1,null) r`,[cursor])).rows[0].r;
  await c.db.exec('reset role');
  const b=(await c.db.query(stats)).rows[0].x;
  const calls=Object.fromEntries(Object.entries(b).map(([f,n])=>[f,Number(n)-Number(a[f]??0)]).filter(([,n])=>n>0));
  return {calls,answer,layers:LAYERS.reduce((n,f)=>n+(calls[f]??0),0)};
 }finally{await c.db.exec('rollback;reset role');}
}

// A product of the bulk set that the top-level keys do not show (its edits never rebuild the top).
async function plain(c,skip=[]){
 return c.one(`select p.id from products p where p.id=any($1::uuid[]) and p.family_id is null and p.active and p.app_published
  and not p.id in (select x from naturecare_private.catalogue_top_products() x) and not p.id=any($2::uuid[]) order by p.id limit 1`,[c.bulk,skip]);
}

test('catalogue card memo | members of one audience share the cards of a narrow change',async t=>{
 const {c,states,check}=await syncFixture(t,{viewers:['A1','A2','B1','sup','supB']});
 await check('first download');
 const used=[];
 const pick=async()=>{const x=await plain(c,used);used.push(x);return x;};
 const syncOne=async role=>{const r=await sync(c,role,states[role]);states[role]=r.state;return r.stats;};

 await t.test('precondition: two members of one team read byte-identical cards, saved personal profits included',async()=>{
  const a=await c.call('A1','select commerce_catalog()'),b=await c.call('A2','select commerce_catalog()');
  assert.equal(JSON.stringify(a),JSON.stringify(b));
  const card=a.products.find(p=>p.max_profit>1);
  await c.call('A2','select marketer_save_profit($1,1)',[card.id]);
  assert.equal(JSON.stringify(await c.call('A2','select commerce_catalog()')),JSON.stringify(a),'a saved personal profit is not in the card');
 });

 await t.test('the second member of a team runs no catalogue layer and gets the same cards',async()=>{
  const x=await pick();
  await c.raw("update products set description='memo one' where id=$1",[x]);
  const first=await syncOne('A1');
  assert.equal(first.cards,1);
  const memo=await c.raw(`select kind,fam from naturecare_private.catalogue_card_memo where maud=$1 and fam=$2`,[c.teams.A,x]);
  assert.deepEqual(memo.map(r=>r.kind),['m'],'A1 kept the cards for team A');
  const second=await callsOf(c,'A2',states.A2.cursor);
  assert.equal(second.layers,0,`A2 runs no catalogue layer (${JSON.stringify(second.calls)})`);
  assert.equal(JSON.stringify(second.answer.cards),JSON.stringify(first.answers[0].cards),'byte-identical cards');
  await check('after the memo hit');
 });

 await t.test('a field patch is served from the memo too',async()=>{
  const x=await pick();
  await c.raw('update products set price=price+3 where id=$1',[x]);
  const first=await syncOne('A1');
  assert.equal(first.patches,1);
  const second=await callsOf(c,'A2',states.A2.cursor);
  assert.equal(second.layers,0,JSON.stringify(second.calls));
  assert.equal(JSON.stringify(second.answer.patches),JSON.stringify(first.answers[0].patches));
  await check('patch from the memo');
 });

 await t.test('an edit between the memo and the viewer forces a recompute, deep-equal to a fresh read',async()=>{
  const x=await pick();
  await c.raw("update products set description='memo two' where id=$1",[x]);
  await syncOne('A1');
  await c.raw("update products set description='memo three' where id=$1",[x]);
  const second=await callsOf(c,'A2',states.A2.cursor);
  assert.ok(second.layers>0,'the memo is stale for A2');
  assert.equal(second.answer.cards[0].description,'memo three');
  await check('after a stale memo');
 });

 await t.test('an offer starting by the clock between the memo and the viewer forces a recompute',async()=>{
  const x=await pick();
  await c.raw(`insert into product_offers(title,kind,scope,product_ids,discount_type,discount_value,active,channels,starts_at,position)
   values('Memo soon','discount','products',array[$1::uuid],'percent',10,true,array['customer','personal'],now()+interval '10 seconds',5)`,[x]);
  // The start lies well after the next check and the memo (a loaded CI runner syncs five viewers in seconds).
  await check('offer written');
  await c.raw("update products set description='memo four' where id=$1",[x]);
  await syncOne('A1');
  const left=Number(await c.one(`select extract(epoch from starts_at-now()) from product_offers where title='Memo soon'`));
  assert.ok(left>0,'precondition: the memo was kept before the offer started');
  await sleep(left*1000+500);
  const second=await callsOf(c,'A2',states.A2.cursor);
  assert.ok(second.layers>0,'the offer boundary lies between the memo and A2');
  await check('after the offer started');
 });

 await t.test('after a real prune the memo is not used',async()=>{
  const x=await pick();
  await c.raw("update products set description='memo five' where id=$1",[x]);
  await syncOne('A1');
  await c.raw(`update naturecare_private.catalogue_changes set at=at-interval '8 days'`);
  await c.raw('select naturecare_private.catalogue_prune()');
  const left=Number(await c.one(`select count(*) from naturecare_private.catalogue_card_memo m, naturecare_private.catalogue_log_state s
   where pg_snapshot_xmin(m.snap)<s.pruned_through`));
  assert.equal(left,0,'the prune drops memos older than the pruned log');
  const second=await callsOf(c,'A2',states.A2.cursor);
  assert.ok(second.layers>0,'no memo after the prune');
  await check('after the prune');
 });

 await t.test("a supervisor never receives another team's memo",async()=>{
  const x=await pick();
  await c.raw(`insert into marketer_point_campaigns(title,product_id,team_id,extra_points,starts_at,ends_at,active)
   values('Memo A only',$1,$2,4,now()-interval '1 hour',now()+interval '1 day',true)`,[x,c.teams.A]);
  await check('campaign of team A');
  await c.raw("update products set description='memo six' where id=$1",[x]);
  await syncOne('sup');
  const keys=await c.raw(`select maud from naturecare_private.catalogue_card_memo where fam=$1 and kind='s'`,[x]);
  assert.deepEqual(keys.map(r=>r.maud),[c.teams.A],"the supervisors' memo is keyed by team");
  const b=await callsOf(c,'supB',states.supB.cursor);
  assert.ok(b.layers>0,"supB computes her own team's cards");
  assert.ok(!JSON.stringify(b.answer.cards).includes('Memo A only'),"team A's campaign never reaches supB");
  await check('supervisors of two teams');
 });

 await t.test('the memo is private',async()=>{
  const r=await c.raw(`select c.relrowsecurity rls,has_table_privilege('authenticated',c.oid,'select') a,has_table_privilege('anon',c.oid,'select') b
   from pg_class c where c.oid='naturecare_private.catalogue_card_memo'::regclass`);
  assert.deepEqual(r[0],{rls:true,a:false,b:false});
 });
});
