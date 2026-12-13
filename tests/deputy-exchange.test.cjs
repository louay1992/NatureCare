// The team deputy's share through an exchange, on the real migration chain (PGlite): the supervision difference is split
// like the sale, under its own role and key. A characterization of 20261214020300's exchange_team_deputy_credit.
const assert=require('node:assert/strict');
const test=require('node:test');
const {randomUUID}=require('node:crypto');
const {company,id}=require('./goals-fixture.cjs');

async function exchangeShop(prefix){
 const {installPeerStorageFixture}=require('./captain-peer-storage-fixture.cjs');
 const db=new (await import('@electric-sql/pglite')).PGlite();
 const c=await company(prefix,db,{beforeMigration:async file=>{
  if(file.endsWith('_peer_delivery_proofs.sql'))await installPeerStorageFixture(db);
 }});
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 await c.marketer('Rana',id(21),id(121),'Rana','0900000402',c.teams.A,'sup');
 c.rpc=(actor,action,data={})=>c.call(actor,'select public.exchange_api($1,$2::jsonb)',[action,JSON.stringify({role:actor==='admin'?'admin':actor==='cap1'?'captain':'marketer',...data})]);
 c.step=(actor,action,x,data={})=>c.rpc(actor,action,{id:x.id,revision:x.revision,request_id:randomUUID(),note:'test action',...data});
 return c;
}
const byRole=async(c,where,args)=>Object.fromEntries((await c.raw(`select role,sum(amount)::numeric a from naturecare_private.ledger_entries where ${where} group by role`,args)).map(r=>[r.role,Number(r.a)]));

test('an exchange splits its supervision difference between the deputy and the supervisor, each under its own key', async()=>{
 const c=await exchangeShop('dex');
 try{
  const term=await c.call('sup','select supervisor_deputy_promote($1,$2,$3)',[id(901),c.members.Rana,20]);
  await c.raw('update naturecare_private.team_deputy_terms set effective_at=now() where id=$1',[term.id]);
  const o=await c.sell('Mira',id(32),3,id(1));
  assert.deepEqual(await byRole(c,"order_id=$1 and kind='order_profit' and role in ('supervisor','team_deputy')",[o]),{supervisor:24,team_deputy:6});
  const item=(await c.rpc('Mira','context',{order_id:o})).items[0];
  const input={order_id:o,item_id:item.item_id,reason:'entry',solution:'other',replacement_id:id(4),qty:1,agreed:56,note:'oil instead',request_id:randomUUID(),photos:[]};
  const quote=await c.rpc('Mira','preview',input);
  const x=await c.rpc('Mira','submit',{...input,customer_delta:quote.customer_delta,profit_delta:quote.profit_delta});
  const ready=await c.step('admin','offer',x,{solution:x.solution,replacement_id:x.replacement_id,agreed:x.agreed,customer_delta:x.customer_delta,profit_delta:x.quote.profit_delta,customer_confirmed:true,marketer_confirmed:true,marketer_evidence:'confirmed by phone',fee:0,marketer_fee:0});
  const assigned=await c.step('admin','assign',ready,{captain_id:id(2),funded:true});
  const picked=await c.step('cap1','pickup',assigned);
  await c.rpc('cap1','complete',{id:picked.id,revision:picked.revision,request_id:randomUUID(),note:'refund confirmed',amount:-56,delivered:true});
  assert.deepEqual(await byRole(c,"ref_id=$1 and kind='exchange_profit' and role in ('supervisor','team_deputy')",[x.id]),{supervisor:-4,team_deputy:-1});
  const keys=await c.raw(`select dedupe_key from naturecare_private.ledger_entries where ref_id=$1 and role in ('supervisor','team_deputy')`,[x.id]);
  assert.equal(new Set(keys.map(k=>k.dedupe_key)).size,2,'one key per role');
 }finally{await c.db.close();}
});
