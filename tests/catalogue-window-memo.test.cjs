// The narrow part of a window too large for the card memo (doc §26.6, §26.8 item 6, §27). At 5,200 SKUs a 400-product
// re-price is about 440 families, above the card memo's cap of 300 families per audience, so the card memo kept none of
// them: every viewer computed the 440 cards again (the control: 22 timeouts in 1,000 sessions), and during a wide event
// every wait retry did (about 0.8 s, 1.46M rows each: 993 of 1,000 sessions timed out at 8 s). The fix (option (b) of
// §26.8 item 6): the narrow part of such a window is kept per audience in a short-lived shared memo, so that it is
// computed once per audience and window, then read back by every later call of the audience (another member, the same
// member's retry) while nothing logged between separates it from the viewer's snapshot.
//
// Here the card memo's cap is 3 families, so a re-price of 12 products stands for the 400. Each call is measured as
// database work (rows read from every table, the catalogue layers' calls), and every viewer's catalogue stays deep-equal
// to a fresh full read.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture}=require('./support/catalogue-sync-client.cjs');

const LAYERS=['with_options','commerce_catalog_before_club','commerce_catalog_before_rankings','commerce_catalog_before_offers',
 'commerce_catalog_before_options','commerce_catalog_before_free_pieces','commerce_catalog_before_basket'];
const SUP=new Set(['sup','supB']);

// One sync call of `role` from `cursor` (the first page), as database work: the rows read from every table
// (pg_stat_xact_user_tables), the products rows, and the catalogue layers' calls. Committed when `keep` (a memo it writes
// stays), else rolled back.
async function work(c,role,cursor,{keep=false}={}){
 const rpc=SUP.has(role)?'supervisor_catalogue_sync':'catalogue_sync';
 const stats=`select
   (select coalesce(sum(coalesce(seq_tup_read,0)+coalesce(idx_tup_fetch,0)),0) from pg_stat_xact_user_tables)::bigint rows,
   (select coalesce(sum(coalesce(seq_tup_read,0)+coalesce(idx_tup_fetch,0)),0) from pg_stat_xact_user_tables where schemaname='public' and relname='products')::bigint products,
   (select coalesce(jsonb_object_agg(funcname,calls),'{}') from pg_stat_xact_user_functions) calls`;
 await c.db.exec("reset role;begin;set local track_functions='all'");
 try{
  const a=(await c.db.query(stats)).rows[0];
  await c.as(role,rpc);
  const answer=(await c.db.query(`select ${rpc}($1,null) r`,[cursor])).rows[0].r;
  await c.db.exec('reset role');
  const b=(await c.db.query(stats)).rows[0];
  const calls=Object.fromEntries(Object.entries(b.calls).map(([f,n])=>[f,Number(n)-Number(a.calls[f]??0)]).filter(([,n])=>n>0));
  return {answer,rows:Number(b.rows)-Number(a.rows),products:Number(b.products)-Number(a.products),calls,
   layers:LAYERS.reduce((n,f)=>n+(calls[f]??0),0)};
 }finally{await c.db.exec(keep?'commit;reset role':'rollback;reset role');}
}
const narrow=a=>({cards:a.cards||[],patches:a.patches||[],dict:a.dict||{},removed:[...(a.removed||[])].sort()});

test('catalogue window memo | a narrow window above the card memo cap is computed once per audience',async t=>{
 const {c,states,check}=await syncFixture(t,{viewers:['A1','A2','B1','sup']});
 await check('first download');
 await c.db.exec("set naturecare.catalogue_card_memo_cap = '3'");
 // Twelve standalone products of the bulk set that the top-level keys do not show, re-priced in one statement (as the
 // console's bulk edit does): a window of twelve families, four times the card memo's cap.
 const repriced=(await c.raw(`select p.id from products p where p.id=any($1::uuid[]) and p.family_id is null and p.active and p.app_published
  and not p.id in (select x from naturecare_private.catalogue_top_products() x) order by p.id limit 12`,[c.bulk])).map(r=>r.id);
 assert.equal(repriced.length,12);
 const cursors=Object.fromEntries(Object.entries(states).map(([v,s])=>[v,s.cursor]));
 await c.raw('update products set price=price+3 where id=any($1::uuid[])',[repriced]);

 let first;
 await t.test('the first call of the audience computes the window',async()=>{
  first=await work(c,'A1',cursors.A1,{keep:true});
  assert.ok(first.layers>0,'the cards are computed');
  const sent=narrow(first.answer).patches.flatMap(b=>b.r.map(r=>r[0]));
  for(const x of repriced)assert.ok(sent.includes('s:'+x),`the re-priced ${x} is sent`);
 });

 await t.test("the same call again (a retry) reads the window back: no catalogue layer, a small share of the first call's rows",async()=>{
  const again=await work(c,'A1',cursors.A1);
  assert.equal(again.layers,0,`no catalogue layer on the retry (${JSON.stringify(again.calls)})`);
  assert.ok(again.rows*20<first.rows,`the retry reads ${again.rows} rows, under 5% of the first call's ${first.rows}`);
  assert.deepEqual(narrow(again.answer),narrow(first.answer),'the same narrow part');
 });

 await t.test('another member of the audience reads it too: the re-price is not computed per viewer',async()=>{
  const a2=await work(c,'A2',cursors.A2);
  assert.equal(a2.layers,0,`A2 runs no catalogue layer (${JSON.stringify(a2.calls)})`);
  assert.deepEqual(narrow(a2.answer),narrow(first.answer),'the same narrow part as A1');
 });

 await t.test('another audience computes its own, and every viewer is exact',async()=>{
  const b1=await work(c,'B1',cursors.B1);
  assert.ok(b1.layers>0,'team B computes its own cards (its own margins)');
  await check('after the re-price');
 });

 await t.test('a change to a family of the window between the memo and the viewer is computed again, exactly',async()=>{
  // A1 keeps the window again from the cursors (the check above moved every viewer's cursor past the re-price).
  await c.raw('update products set price=price+2 where id=any($1::uuid[])',[repriced]);
  const kept=Object.fromEntries(Object.entries(states).map(([v,s])=>[v,s.cursor]));
  await work(c,'A1',kept.A1,{keep:true});
  await c.raw('update products set price=price+5 where id=$1',[repriced[0]]);
  await c.raw('update products set app_published=false where id=$1',[repriced[1]]);
  const a2=await work(c,'A2',kept.A2);
  assert.ok(a2.layers>0,'the two changed families are computed again');
  const rows=narrow(a2.answer).patches.flatMap(b=>b.r.map(r=>r[0]));
  assert.ok(rows.includes('s:'+repriced[0])||(a2.answer.cards||[]).some(x=>x.id===repriced[0]),'the new price is sent');
  assert.ok((a2.answer.removed||[]).includes('s:'+repriced[1]),'the hidden product is removed');
  await check('after a change inside the window');
  await c.raw('update products set app_published=true where id=$1',[repriced[1]]);
  await check('after the product is back');
 });
});
