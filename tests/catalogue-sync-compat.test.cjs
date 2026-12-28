// Old installed apps keep working through the change-only catalogue sync (catalogue-delta spec §14, T10). The answers
// of every catalogue RPC an old app or the console calls are read in bootstrap's beforeMigration hook, on the chain as
// it stood before 20261222100000_catalogue_rank_snapshot.sql, inside the transaction that then runs every later
// migration (one now() for both). Through the last migration before the deliberate replacement of profit rules each answer is the same JSON, errors included. Only the
// availability labels' `checked_at` (the call's time) is left out, and the rank values, which the rank snapshot test
// (catalogue-rank-snapshot.test.cjs) covers. Every old RPC still resolves by its name and arguments: no overload is
// added, so PostgREST never answers PGRST203.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {captureAll,signatures,chainAround}=require('./support/catalogue-delta-fixture.cjs');

const FIRST='20261222100000_catalogue_rank_snapshot.sql';
const RPCS=['commerce_catalog','supervisor_storefront_catalog','captain_catalog','admin_catalogue','customer_store',
 'marketer_availability_catalogue','marketer_save_profit','marketer_save_profits_bulk','showcase_save','showcase_open',
 'supervisor_team_showcase','supervisor_team_showcases','supervisor_price_impact','seller_price_evidence','customer_quote_order',
 'personal_order_context','supervisor_personal_order_context','supervisor_pricing_book'];

// The answer without its rank values: the products' popular_rank, fresh and fresh_rank, and the top-level rankings.
const RANKS=new Set(['popular_rank','fresh','fresh_rank']);
function unranked(text){
 if(!text||text.startsWith('error '))return text;
 const walk=v=>Array.isArray(v)?v.map(walk):v&&typeof v==='object'
  ?Object.fromEntries(Object.entries(v).filter(([k])=>!RANKS.has(k)&&k!=='rankings').map(([k,x])=>[k,walk(x)])):v;
 return JSON.stringify(walk(JSON.parse(text)));
}

test('catalogue sync compat | every old RPC answers as before and still resolves by name',async t=>{
 const {db,c,state}=await chainAround(t,{before:FIRST,until:'20261231035800_list_sorts.sql',inside:async c=>({answers:await captureAll(c),names:await signatures(c.db)})});
 assert.ok(state,`${FIRST} ran on the chain`);
 const after=await captureAll(c);

 await t.test('every RPC, every role: the same JSON and the same errors (rank values aside)',()=>{
  assert.deepEqual(Object.keys(after),Object.keys(state.answers));
  for(const key of Object.keys(state.answers))assert.equal(unranked(after[key]),unranked(state.answers[key]),key);
 });
 await t.test('the same answers include ranks: the snapshot was built in the same instant',()=>{
  for(const key of Object.keys(state.answers))assert.equal(after[key],state.answers[key],key);
 });
 await t.test('each old RPC keeps exactly its name and argument list',async()=>{
  const now=await signatures(db);
  for(const rpc of RPCS){
   const old=state.names.filter(s=>s.startsWith(rpc+'('));
   assert.ok(old.length,`${rpc} existed before`);
   assert.deepEqual(now.filter(s=>s.startsWith(rpc+'(')),old,`${rpc}: no overload added or removed`);
  }
  assert.deepEqual(state.names.filter(s=>!now.includes(s)),[],'no public function disappeared');
 });
 await db.exec('rollback');
});
