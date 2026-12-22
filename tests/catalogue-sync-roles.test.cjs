// T9 of the change-only catalogue (catalogue-delta spec §5.5, §9.3, §11): who may sync, and what a cursor can and cannot
// do. catalogue_sync answers exactly who commerce_catalog() answers, with the same error text and code, and
// supervisor_catalogue_sync exactly who supervisor_storefront_catalog() answers; anon has no grant. A suspended member
// is refused at her next sync; a marketer moved to another team, or another account using the first one's cursor, gets
// a complete set of her own catalogue only. A forged cursor or a foreign viewer memo cannot widen anything; a malformed
// page token is refused. Everything also runs under `set transaction read only`, where nothing is written.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture,sync,assemble,fresh,empty}=require('./support/catalogue-sync-client.cjs');

const ROLES=['anon','customer','pending','A1','A2','B1','sup','supB','supC','deputy','manager','cap1','admin','scoped','stock'];
const PAIRS=[['catalogue_sync','commerce_catalog'],['supervisor_catalogue_sync','supervisor_storefront_catalog']];

// The outcome of one call: 'ok' or the error code and text, the function name taken out of a permission error.
async function outcome(c,role,sql,rpc){
 await c.db.exec('begin');
 try{await c.as(role,rpc);await c.db.query(sql);return 'ok';}
 catch(e){return `${e.code}: ${e.message.replace(rpc,'<rpc>')}`;}
 finally{await c.db.exec('rollback;reset role');}
}

test('catalogue sync | the role matrix, revocation, account switch, forged cursors and read-only transactions',async t=>{
 const {c,check,states}=await syncFixture(t);
 await check('first download');

 await t.test('every role gets what the mirrored RPC gives it, error text and code included',async()=>{
  for(const [sync,full] of PAIRS)for(const role of ROLES){
   const mine=await outcome(c,role,`select ${sync}(null,null)`,sync);
   const theirs=await outcome(c,role,`select ${full}()`,full);
   assert.equal(mine,theirs,`${role} · ${sync}`);
  }
  const grants=await c.raw(`select p.proname,array(select r from unnest(array['public','anon','authenticated']) r where has_function_privilege(r,p.oid,'execute')) callers
   from pg_proc p where p.proname in ('catalogue_sync','supervisor_catalogue_sync','commerce_catalog','supervisor_storefront_catalog') order by 1`);
  assert.deepEqual(grants.map(g=>g.callers),grants.map(()=>['authenticated']));
  const open=await c.raw(`select p.oid::regprocedure::text f from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname='naturecare_private' and (p.proname like 'catalogue\\_%' or p.proname='catalogue_sync_core')
     and (has_function_privilege('anon',p.oid,'execute') or has_function_privilege('authenticated',p.oid,'execute'))`);
  assert.deepEqual(open,[],'every helper is private');
  const memo=await c.raw(`select relrowsecurity,has_table_privilege('authenticated',c.oid,'select') a,has_table_privilege('anon',c.oid,'select') b
   from pg_class c where relname='catalogue_team_patches'`);
  assert.deepEqual(memo,[{relrowsecurity:true,a:false,b:false}]);
 });

 await t.test('a suspended member is refused at her next sync, as by commerce_catalog',async()=>{
  const s=await sync(c,'A2',empty());
  assert.equal(s.stats.complete,true);
  const status=await c.one('select status from marketer_memberships where id=$1',[c.members.A2]);
  await c.raw("update marketer_memberships set status='suspended' where id=$1",[c.members.A2]);
  const mine=await outcome(c,'A2',`select catalogue_sync('${s.state.cursor}',null)`,'catalogue_sync');
  const theirs=await outcome(c,'A2','select commerce_catalog()','commerce_catalog');
  assert.equal(mine,theirs);assert.notEqual(mine,'ok');
  await c.raw('update marketer_memberships set status=$2 where id=$1',[c.members.A2,status]);
 });

 await t.test('a marketer moved to another team gets a complete set of her new catalogue',async()=>{
  await c.raw('update marketer_memberships set team_id=$1 where id=$2',[c.teams.A,c.members.B1]);
  let s=await sync(c,'B1',states.B1);
  assert.equal(s.stats.complete,true);assert.equal(s.stats.reason,'viewer');
  assert.deepEqual(assemble(s.state),await fresh(c,'B1'));
  await c.raw('update marketer_memberships set team_id=$1 where id=$2',[c.teams.B,c.members.B1]);
  s=await sync(c,'B1',s.state);
  assert.equal(s.stats.reason,'viewer','moved back: a complete set again');
  states.B1=s.state;
 });

 await t.test("another account with the first one's cursor gets a complete set of its own data only",async()=>{
  for(const [from,to] of [['A1','B1'],['sup','supB'],['A1','A2']]){
   const s=await sync(c,to,{...states[from]});
   assert.equal(s.stats.complete,true,`${from} → ${to}`);assert.equal(s.stats.reason,'viewer');
   assert.deepEqual(assemble(s.state),await fresh(c,to),`${from} → ${to}`);
  }
 });

 await t.test('forged cursors, a cursor from the future and malformed page tokens',async()=>{
  const cursor=states.A1.cursor;
  const parts=cursor.split('.');
  const future=[...parts.slice(0,4),'999999999:999999999:'].join('.');
  let s=await sync(c,'A1',{...states.A1,cursor:future});
  assert.equal(s.stats.reason,'future');assert.deepEqual(assemble(s.state),await fresh(c,'A1'));
  for(const bad of ['nonsense','c1.x.y.z.w','c1....',parts.slice(0,4).join('.')+'.not-a-snapshot']){
   s=await sync(c,'A1',{...states.A1,cursor:bad});
   assert.equal(s.stats.reason,'first',bad);
  }
  for(const page of ['p1.5.2.1.1:1:.-','p1.0.1.x.1:1:.-','p9','p1.0.1.1.999999999:999999999:.-']){
   const r=await outcome(c,'A1',`select catalogue_sync('${cursor}','${page}')`,'catalogue_sync');
   assert.match(r,/^22023: /,page);
  }
  const cards=await c.call('A1','select catalogue_sync($1,$2)',[cursor,'cards:not-a-uuid'],'catalogue_sync');
  assert.deepEqual(cards.cards,[]);
 });

 // Review finding: the page token's time and page count come from the client. A time later than the server's clock
 // (or earlier than the cursor's) is refused, and a page count the server would not use never writes the team memo,
 // so a forged token can neither store a stale wide patch under a real key nor grow the memo without bound.
 await t.test('a forged page token can neither poison nor grow the team memo',async()=>{
  const end=Date.now()+9000;
  const cursor=states.A1.cursor,parts=cursor.split('.');
  await c.raw(`insert into product_offers(title,kind,scope,free_delivery,active,channels,starts_at,ends_at,position)
   values('All free delivery soon over','delivery','all',true,true,array['customer'],now()-interval '1 hour',$1,5)`,[new Date(end).toISOString()]);
  const now=BigInt(Date.now())*1000n;
  const later=(BigInt(end)+60000n)*1000n,earlier=BigInt(parts[3])-60000000n;
  for(const tf of [later,earlier]){
   const r=await outcome(c,'A1',`select catalogue_sync('${cursor}','p1.0.2.${tf}.${parts[4]}.-')`,'catalogue_sync');
   assert.match(r,/^22023: /,`t_first ${tf}`);
  }
  const before=Number(await c.one('select count(*) from naturecare_private.catalogue_team_patches'));
  const snap=await c.one('select pg_current_snapshot()::text');
  const a=await c.call('A1','select catalogue_sync($1,$2)',[cursor,`p1.0.64.${now}.${snap}.-`],'catalogue_sync');
  assert.equal(a.complete,undefined);assert.ok(a.patches?.length>=1,'the forged page still answers the wide patch');
  assert.equal(Number(await c.one('select count(*) from naturecare_private.catalogue_team_patches where nb=64')),0,'no memo under a forged page count');
  assert.equal(Number(await c.one('select count(*) from naturecare_private.catalogue_team_patches')),before);
  await check('store-wide delivery live');
  await new Promise(r=>setTimeout(r,Math.max(0,end-Date.now())+500));
  await check('store-wide delivery ended by the clock');
 });

 // Review finding: `removed` lists group keys the viewer may hold. A product that was never published cannot be on any
 // device, so its id must never travel, neither on a `cards:` repair page nor in a delta.
 await t.test('a never-published product id never leaves the server',async()=>{
  const {D}=require('./support/catalogue-delta-fixture.cjs');
  const cursor=states.A1.cursor;
  await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,active,description,family_id,option_value,option_position)
   values($1,'Secret draft',70,30,$2,20,false,false,'draft',$3,'سري',5)`,[D(950),c.care,c.loose[0]]);
  await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,active,description)
   values($1,'Secret standalone',70,30,$2,20,false,false,'draft')`,[D(951),c.care]);
  const repair=await c.call('A1','select catalogue_sync($1,$2)',[cursor,`cards:${c.loose[0]},${D(951)}`],'catalogue_sync');
  const delta=await c.call('A1','select catalogue_sync($1,null)',[cursor],'catalogue_sync');
  for(const [label,a] of [['repair',repair],['delta',delta]]){
   const text=JSON.stringify(a);
   assert.equal(text.includes(D(950)),false,`${label}: the draft member's id`);
   assert.equal(text.includes(D(951)),false,`${label}: the draft product's id`);
  }
  await c.raw('delete from products where id = any($1)',[[D(950),D(951)]]);
  await check('drafts gone');
 });

 await t.test('a foreign viewer memo set by hand is ignored and the memo never outlives the call',async()=>{
  const plain=await c.call('B1','select catalogue_sync($1,null)',[states.B1.cursor],'catalogue_sync');
  await c.db.exec('begin');
  try{
   await c.db.query("select set_config('naturecare.catalogue_viewer',$1,true)",[`forged|${c.members.A1}|${c.teams.A}|m`]);
   await c.as('B1','catalogue_sync');
   const r=(await c.db.query('select catalogue_sync($1,null) r',[states.B1.cursor])).rows[0].r;
   assert.equal(r.complete,plain.complete,'no complete set forced by the forged memo');
   assert.equal(r.cursor.split('.')[1],plain.cursor.split('.')[1],'the cursor is B1\'s');
   assert.deepEqual((r.cards||[]).map(x=>x.id),(plain.cards||[]).map(x=>x.id));
   const left=(await c.db.query("select current_setting('naturecare.catalogue_viewer',true) v")).rows[0].v;
   assert.equal(left,'','the memo is reset when the call returns');
  }finally{await c.db.exec('rollback;reset role');}
 });

 await t.test('a read-only transaction syncs and writes nothing, a wide patch included',async()=>{
  await c.raw('update sales_teams set default_margin=14 where id=$1',[c.teams.A]);
  const before=Number(await c.one('select count(*) from naturecare_private.catalogue_team_patches'));
  await c.db.exec('begin;set transaction read only');
  let r;
  try{
   await c.as('A1','catalogue_sync');
   r=(await c.db.query('select catalogue_sync($1,null) r',[states.A1.cursor])).rows[0].r;
  }finally{await c.db.exec('rollback;reset role');}
  assert.ok(r.patches.length>=1);
  assert.equal(Number(await c.one('select count(*) from naturecare_private.catalogue_team_patches')),before,'no memo written');
  await check('after the read-only sync');
 });
});
