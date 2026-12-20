// The nightly rank snapshot (catalogue-delta spec §5.1, §8, T1; owner decision c of 19 December 2026): «الأكثر طلباً»
// and «وصل حديثاً» on the marketer and supervisor catalogues come from a snapshot per audience (each team, and BASE
// for supervisors) that refresh_catalogue_ranks() writes at night, so a daytime sale or hide never moves a badge.
// Owner correction of the same evening (spec §20.2): a product published during the day is «new» at once, first among
// the new (published_at desc, as the live rule orders them); only the expiry of «new» and the best-seller ranks wait
// for the night. The snapshot is computed by the old live ranking itself, over each audience's visible list, so right
// after the migration every catalogue answers exactly as before. The console and the supervisor's pricing book stay
// live.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {permissions,definitions}=require('./catalogue-offer-fixture.cjs');
const {chainAround,P,D,seedAccount,userId}=require('./support/catalogue-delta-fixture.cjs');

// The migration under test, found by its name so the test follows its number on the chain.
const OURS=require('node:fs').readdirSync(require('node:path').join(__dirname,'../supabase/migrations')).find(f=>/^\d{14}_catalogue_rank_snapshot\.sql$/.test(f));
const BASE='00000000-0000-4000-8000-00000000000b';
const VIEWERS=[['A1','commerce_catalog()'],['A2','commerce_catalog()'],['B1','commerce_catalog()'],
 ['sup','supervisor_storefront_catalog()'],['supB','supervisor_storefront_catalog()']];

async function ask(c,role,expression,params=[]){
 await c.db.exec('savepoint ask');
 try{
  await c.as(role,expression.match(/^[a-z_]+/)[0]);
  return (await c.db.query(`select (${expression})::text r`,params)).rows[0].r;
 }catch(e){return `error ${e.code}: ${e.message}`;}
 finally{await c.db.exec('rollback to savepoint ask;release savepoint ask;reset role');}
}
async function answers(c){
 const out={};
 for(const [role,expression] of VIEWERS)out[role]=await ask(c,role,expression);
 return out;
}
// id -> [popular_rank, fresh, fresh_rank] of a catalogue answer.
const badges=text=>Object.fromEntries(JSON.parse(text).products.map(p=>[p.id,[p.popular_rank,p.fresh,p.fresh_rank]]));

// The live ranks of a viewer's own visible list, by family: what the old with_rankings answered.
async function liveRanks(c,role){
 await c.as(role);await c.db.exec('reset role');
 try{
  return (await c.db.query(`select coalesce(pr.family_id,pr.id) fam,(x->>'popular_rank')::int popular_rank,(x->>'fresh_rank')::int fresh_rank
   from jsonb_array_elements(naturecare_private.with_rankings_live(public.commerce_catalog_before_rankings()->'products')) x
   join public.products pr on pr.id=(x->>'id')::uuid
   where x->>'popular_rank' is not null or x->>'fresh_rank' is not null group by 1,2,3 order by 1`)).rows;
 }finally{await c.db.query("select set_config('request.jwt.claims','',false)");}
}
const snapshot=async(c,aud)=>(await c.raw('select fam,popular_rank,fresh_rank from naturecare_private.catalogue_ranks where aud=$1 order by fam',[aud]));
// The ranks an audience is shown: the night's snapshot plus what was published since.
const effective=async(c,aud)=>(await c.raw('select fam,popular_rank,fresh_rank from naturecare_private.catalogue_audience_ranks($1) order by fam',[aud]));
const changes=async c=>(await c.raw(`select kind::text,key,aud,ord from naturecare_private.catalogue_changes order by kind,aud,key`));

test('catalogue rank snapshot | ranks come from a nightly snapshot per audience, exactly as live at build time',async t=>{
 const {db,c,state}=await chainAround(t,{before:OURS,until:OURS,inside:async c=>({
  answers:await answers(c),rights:await permissions(c.db),old:await definitions(c.db)})});
 assert.ok(state,`${OURS} ran on the chain`);
 const after=await answers(c);

 await t.test('right after the migration every seller catalogue answers exactly as before',()=>{
  for(const [role] of VIEWERS){
   assert.ok(!after[role].startsWith('error'),`${role}: ${after[role].slice(0,120)}`);
   assert.equal(after[role],state.answers[role],role);
  }
 });

 await t.test('per audience, the snapshot equals the live ranking over that audience\'s visible list',async()=>{
  const A=await snapshot(c,c.teams.A),B=await snapshot(c,c.teams.B),base=await snapshot(c,BASE);
  assert.deepEqual(A,await liveRanks(c,'A1'),'team A');
  assert.deepEqual(B,await liveRanks(c,'B1'),'team B');
  assert.deepEqual(base,await liveRanks(c,'sup'),'BASE (supervisors)');
  assert.ok(A.length>5&&B.length>5,'both teams have ranked families');
  assert.notDeepEqual(A,B,'team B loses the products its pins hide or drop, so its ranks differ');
  // Bulk 050 sells the most, but team B blocks its pin: it is A's best seller and has no rank for B.
  assert.ok(A.some(r=>r.fam===c.bulk[49]&&r.popular_rank===1),'Bulk 050 is team A\'s best seller');
  assert.ok(!B.some(r=>r.fam===c.bulk[49]),'Bulk 050 has no rank for team B');
  assert.ok(base.some(r=>r.fam===c.bulk[49]&&r.popular_rank===1),'and is the supervisors\' best seller');
  const states=await c.raw('select aud,settings from naturecare_private.catalogue_rank_state order by aud');
  assert.deepEqual(states.map(s=>s.aud).sort(),[BASE,...(await c.raw('select id from sales_teams')).map(r=>r.id)].sort(),
   'every team (team C included, which has no members yet) and BASE have a snapshot');
  const settings=await c.one('select naturecare_private.ranking_settings()');
  for(const s of states)assert.deepEqual(s.settings,settings);
  assert.deepEqual(await changes(c),[],'the first build logs nothing');
 });

 await t.test('a daytime publication is «new» at once; a daytime sale or hide leaves the other badges until the night',async()=>{
  const before={A1:badges(after.A1),sup:badges(after.sup)};
  const ranked=c.bulk[3];
  assert.equal(before.A1[ranked][0],3,'Bulk 004 (no options) is team A\'s third best seller');
  // A big delivered sale of Towel (never ranked), and the third best seller hidden.
  await c.raw(`insert into orders(id,customer_name,customer_phone,status,created_at,delivered_at,items_total,total,list_total)
   values($1,'Client','0933000000','delivered',now(),now(),0,0,0)`,[D(790)]);
  await c.raw('insert into order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty) values($1,$2,500,1,1,0)',[D(790),P(20)]);
  await c.raw('update products set active=false where id=$1',[ranked]);
  // The test runs in one transaction (one now(), which is also the night's built_at): two products are published after
  // the night, one after the other, and a third is saved unpublished.
  await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description) values
   ($1,'Fresh oil',70,20,$4,20,true,now()+interval '1 minute','fresh'),($2,'Fresh soap',30,10,$4,20,true,now()+interval '2 minutes','fresh 2'),
   ($3,'Draft balm',40,10,$4,20,false,null,'draft')`,[D(791),D(792),D(793),c.care]);
  const day=await answers(c);
  for(const role of ['A1','sup']){
   const now=badges(day[role]);
   assert.ok(!(ranked in now),`${role}: the hidden product left the catalogue`);
   assert.ok(!(D(793) in now),`${role}: the unpublished product is not in the catalogue`);
   assert.deepEqual(now[D(792)],[null,true,1],`${role}: the newest publication is «new» at once, first`);
   assert.deepEqual(now[D(791)],[null,true,2],`${role}: the earlier one is «new» at once, second`);
   for(const [pid,b] of Object.entries(now)){
    if(pid===D(791)||pid===D(792))continue;
    const was=before[role][pid];
    assert.equal(b[0],was[0],`${role}: ${pid} keeps its best-seller rank until the night`);
    assert.equal(b[1],was[1],`${role}: ${pid} keeps its «new» badge (expiry is nightly)`);
    assert.equal(b[2],was[2]==null?null:was[2]+2,`${role}: ${pid} keeps its place among the new, after the two publications`);
   }
  }
  // The badges do not depend on the list they are computed for: a single product gets the full list's badges.
  for(const role of ['A1','sup']){
   for(const pid of [D(791),D(792),P(20),c.bulk[49]]){
    await c.as(role);await c.db.exec('reset role');
    try{
     const one=(await c.db.query('select naturecare_private.with_rankings(jsonb_build_array(jsonb_build_object(\'id\',$1::uuid))) r',[pid])).rows[0].r[0];
     const full=badges(day[role])[pid];
     assert.deepEqual([one.popular_rank,one.fresh,one.fresh_rank],full,`${role}: ${pid} alone`);
    }finally{await c.db.query("select set_config('request.jwt.claims','',false)");}
   }
  }
  // Team C's audience sees the publication too (its visible list is its own), and an audience whose «new» list is
  // switched off (new_count 0) gets no daytime «new» either.
  const C=await c.raw(`select fam from naturecare_private.catalogue_fresh_since_night($1)`,[c.teams.C]);
  assert.deepEqual(C.map(r=>r.fam),[D(792),D(791)],'team C: the two publications, newest first');
  await c.raw(`update naturecare_private.catalogue_rank_state set settings=settings||'{"new_count":0}' where aud=$1`,[c.teams.C]);
  assert.deepEqual(await c.raw(`select fam from naturecare_private.catalogue_fresh_since_night($1)`,[c.teams.C]),[],'new_count 0: nothing is new');
  await c.raw(`update naturecare_private.catalogue_rank_state set settings=settings||jsonb_build_object('new_count',(naturecare_private.ranking_settings()->'new_count')) where aud=$1`,[c.teams.C]);
  // The console and the pricing book rank live: Towel is the best seller there at once, and the new product is new.
  const admin=JSON.parse(await ask(c,'admin','admin_catalogue()')).products;
  assert.equal(admin.find(p=>p.id===P(20)).popular_rank,1,'the console ranks live');
  const book=JSON.parse(await ask(c,'sup','supervisor_pricing_book($1)',[c.teams.A])).catalog.products;
  assert.equal(book.find(p=>p.id===P(20)).popular_rank,1,'the pricing book ranks live');
  assert.equal(book.find(p=>p.id===D(791)).fresh,true,'the pricing book shows the new product as new');

  // What each audience shows now (the night's snapshot plus the day's publications) is what the catalogue answers.
  const shown=Object.fromEntries((await effective(c,c.teams.A)).map(r=>[r.fam,[r.popular_rank,r.fresh_rank]]));
  for(const [pid,b] of Object.entries(badges(day.A1)))
   if(b[0]!=null||b[2]!=null)assert.deepEqual(shown[(await c.raw('select coalesce(family_id,id) f from products where id=$1',[pid]))[0].f],[b[0],b[2]],`A: ${pid} as shown`);
  const old=Object.fromEntries(await Promise.all([c.teams.A,c.teams.B,c.teams.C,BASE].map(async a=>[a,await effective(c,a)])));
  const changed=await c.one('select naturecare_private.refresh_catalogue_ranks()');
  const expected=[];
  for(const [aud,rows] of Object.entries(old)){
   const was=Object.fromEntries(rows.map(r=>[r.fam,[r.popular_rank,r.fresh_rank]]));
   assert.deepEqual(await effective(c,aud),await snapshot(c,aud),'right after the night the snapshot is what is shown');
   const is=Object.fromEntries((await snapshot(c,aud)).map(r=>[r.fam,[r.popular_rank,r.fresh_rank]]));
   for(const fam of new Set([...Object.keys(was),...Object.keys(is)]))
    if(JSON.stringify(was[fam]??null)!==JSON.stringify(is[fam]??null))expected.push({kind:'k',key:fam,aud,ord:false});
  }
  const sort=rows=>rows.sort((x,y)=>(x.aud+x.key).localeCompare(y.aud+y.key));
  assert.ok(expected.length>0,'the refresh moved some ranks');
  assert.equal(changed,expected.length,'it returns the number of changed (audience, family) ranks');
  assert.deepEqual(sort(await changes(c)),sort(expected),'it logs k exactly for the families whose shown badges change');
  assert.ok(!expected.some(r=>r.aud===c.teams.A&&(r.key===D(791)||r.key===D(792))),'the day\'s publications were already shown: no k for them');
  assert.deepEqual(await snapshot(c,c.teams.A),await liveRanks(c,'A1'),'team A after the night');
  assert.deepEqual(await snapshot(c,BASE),await liveRanks(c,'sup'),'BASE after the night');
  const night=badges(await ask(c,'A1','commerce_catalog()'));
  assert.equal(night[P(20)][0],1,'Towel is the best seller after the night');
  assert.deepEqual(night[D(791)].slice(0,2),[null,true],'the new product is new after the night');

  assert.equal(await c.one('select naturecare_private.refresh_catalogue_ranks()'),0,'a second refresh changes nothing');
  assert.equal((await changes(c)).length,expected.length,'and logs nothing');
 });

 await t.test('a change of the ranking settings reaches the apps with the night, with an o row per audience',async()=>{
  await c.raw('delete from naturecare_private.catalogue_changes');
  const was=JSON.parse(await ask(c,'A1','commerce_catalog()')).rankings;
  await c.call('admin','select admin_save_catalogue_rankings($1::jsonb)',[JSON.stringify({new_count:5,new_days:30,popular_days:30,popular_count:4})]);
  assert.deepEqual(JSON.parse(await ask(c,'A1','commerce_catalog()')).rankings,was,'the app keeps the snapshot\'s settings');
  assert.deepEqual(JSON.parse(await ask(c,'admin','admin_catalogue()')).rankings,{new_count:5,new_days:30,popular_days:30,popular_count:4},'the console is live');
  await c.one('select naturecare_private.refresh_catalogue_ranks()');
  assert.deepEqual(JSON.parse(await ask(c,'A1','commerce_catalog()')).rankings,{new_count:5,new_days:30,popular_days:30,popular_count:4});
  assert.deepEqual(JSON.parse(await ask(c,'sup','supervisor_storefront_catalog()')).rankings,{new_count:5,new_days:30,popular_days:30,popular_count:4});
  const o=(await changes(c)).filter(r=>r.kind==='o');
  assert.deepEqual(o.map(r=>r.aud).sort(),(await c.raw('select aud from naturecare_private.catalogue_rank_state')).map(r=>r.aud).sort(),'one o row per audience');
  assert.ok(o.every(r=>r.key===null&&r.ord===false));
  assert.ok((await snapshot(c,c.teams.A)).filter(r=>r.popular_rank).length<=4,'the new size applies');
 });

 await t.test('a new team gets its snapshot at once, logging nothing',async()=>{
  await c.raw('delete from naturecare_private.catalogue_changes');
  const email='dlt-supd@test';
  await seedAccount(db,email);
  await c.raw(`insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone)
   values($1,$2,$3,'supervisor','دانة المشرفة','0911000086')`,[userId(email),D(81),c.who('admin').uid]);
  const team=await c.save('team',null,{name:'Team D',join_code:'DLTD2026',supervisor_email:email,default_margin:9});
  const state=await c.raw('select settings from naturecare_private.catalogue_rank_state where aud=$1',[team]);
  assert.equal(state.length,1,'the new team has a snapshot');
  assert.ok((await snapshot(c,team)).length>0,'with ranks');
  assert.deepEqual(await changes(c),[],'its first build logs nothing');
 });

 await t.test('who may do what: unchanged; the new objects are reachable by no client role',async()=>{
  const now=await permissions(db), added={};
  for(const f of Object.keys(now.functions).filter(f=>!(f in state.rights.functions))){added[f]=now.functions[f].callers;delete now.functions[f];}
  // with_rankings keeps its oid under its new name, and a new with_rankings takes the old name.
  assert.deepEqual(added,{'naturecare_private.with_rankings_live(jsonb)':[],'naturecare_private.catalogue_audience()':[],
   'naturecare_private.catalogue_rank_settings()':[],'naturecare_private.refresh_catalogue_ranks(uuid)':[],
   'naturecare_private.catalogue_fresh_since_night(uuid)':[],'naturecare_private.catalogue_audience_ranks(uuid)':[],
   'naturecare_private.catalogue_cap_sales_teams_rank()':[]});
  const tables={};
  for(const t of Object.keys(now.tables).filter(t=>!(t in state.rights.tables))){tables[t]=now.tables[t];delete now.tables[t];}
  assert.deepEqual(Object.keys(tables).sort(),['naturecare_private.catalogue_changes','naturecare_private.catalogue_rank_state','naturecare_private.catalogue_ranks']);
  for(const [name,row] of Object.entries(tables)){
   assert.equal(row.rls,true,`${name} has RLS on`);
   for(const role of ['anon','authenticated','public'])
    assert.equal(await c.one(`select has_table_privilege('${role}',$1,'select,insert,update,delete')`,[name]),false,`${role} on ${name}`);
  }
  assert.deepEqual(now.policies,state.rights.policies,'no policy changed');
  assert.deepEqual(now.tables,state.rights.tables,'no other table changed');
  assert.deepEqual(now.functions,state.rights.functions,'no other function\'s rights changed');
 });

 await t.test('only the seller layer reads the snapshot; the console and the pricing book call the live ranking',async()=>{
  const now=await definitions(db);
  const changed=Object.keys(now).filter(f=>f in state.old&&now[f]!==state.old[f]).sort();
  assert.deepEqual(changed,['admin_catalogue_before_offers()','commerce_catalog_before_offers()','naturecare_private.with_rankings(jsonb)','supervisor_pricing_book(uuid)']);
  const callers=await c.raw(`select p.oid::regprocedure::text f from pg_proc p where p.prosrc like '%with_rankings(%' order by 1`);
  assert.deepEqual(callers.map(r=>r.f),['commerce_catalog_before_offers()']);
  const live=await c.raw(`select p.oid::regprocedure::text f from pg_proc p where p.prosrc like '%with_rankings_live(%' order by 1`);
  assert.deepEqual(live.map(r=>r.f),['admin_catalogue_before_offers()','naturecare_private.refresh_catalogue_ranks(uuid)','supervisor_pricing_book(uuid)']);
  assert.equal(now['naturecare_private.with_rankings_live(jsonb)'],state.old['naturecare_private.with_rankings(jsonb)']
   .replace('naturecare_private.with_rankings(','naturecare_private.with_rankings_live('),'the live ranking keeps its body');
 });
 await db.exec('rollback');
});
