// A product shown again during a store-wide event is back with the next answer (20261222120000_catalogue_wait_cards.sql).
// The answers given while the event's pages are being computed (`mode: 'wait'`) carry the place of their cards that may
// have appeared, vanished or moved, and full cards for the products a price or a margin may have hidden or shown.
//
// Driven by the app's own sync and merge against the real server functions, with every wide slot held (PGlite has one
// connection: catalogue_wide_slot answers false, as its try-lock does when other connections hold them).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture,fullOf,rpcOf,SUPERVISORS}=require('./support/catalogue-sync-client.cjs');
const {P,D}=require('./support/catalogue-delta-fixture.cjs');

const live='../apps/marketer/src/live/';
const keyOf=card=>card.family?'f:'+card.family.id:'s:'+card.id;
const seeded=n=>()=>{n=(n+0x6D2B79F5)|0;let t=Math.imul(n^(n>>>15),1|n);t=(t+Math.imul(t^(t>>>7),61|t))^t;return ((t^(t>>>14))>>>0)/4294967296;};

async function event(t,viewers){
 const {createCatalogueSync}=await import(live+'catalogueSync/sync.ts');
 const {emptyState}=await import(live+'catalogueSync/merge.ts');
 const {flagOpenPrices}=await import(live+'storefront/priceGuidance.ts');
 const {c,db}=await syncFixture(t,{viewers});
 await db.exec(`reset role;create table naturecare_private.test_hold(held boolean);
  alter function naturecare_private.catalogue_wide_slot(uuid,"char") rename to catalogue_wide_slot_free;
  create function naturecare_private.catalogue_wide_slot(p_aud uuid,p_kind "char") returns boolean language plpgsql volatile security definer set search_path='' as $$
  begin if exists(select 1 from naturecare_private.test_hold) then return false; end if; return naturecare_private.catalogue_wide_slot_free(p_aud,p_kind); end $$`);
 const answers=[];
 /** `old`: an app of before this change (it knows no `place`). */
 const run=async(role,state,{old=false}={})=>createCatalogueSync({call:async(name,a)=>{
   const x=await c.call(role,`select ${name}($1,$2)`,[a.p_cursor,a.p_page],name);answers.push(x);
   if(old){const {place,...rest}=x;return rest;}
   return x;
  },fallback:async()=>{throw Error('no full read')},sleep:async()=>{},random:()=>0.5}).run(state,{supervisorSale:SUPERVISORS.has(role)});
 const fresh=async role=>flagOpenPrices(await c.call(role,`select ${fullOf(role)}()`));
 const start=n=>c.raw(`insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,channels)
  values($1,'Store-wide','discount','all','percent',4,99,true,now(),array['customer','personal'])`,[D(n)]);
 return {c,db,run,fresh,start,answers,emptyState,
  hold:()=>c.raw('insert into naturecare_private.test_hold values(true)'),free:()=>c.raw('delete from naturecare_private.test_hold'),
  async settle(role,state,options){for(let i=0;i<40;i++){const out=await run(role,state,options);state=out.state;if(out.mode!=='wait')return state;}throw Error(role+': never settled');}};
}

for(const seed of [1,3])test(`catalogue wait cards | random hides, shows, renames, prices, pins and family moves during a store-wide event (seed ${seed})`,async t=>{
 const roles=['A1','B1','sup'];
 const {c,run,fresh,start,answers,emptyState,hold,free,settle}=await event(t,roles);
 const random=seeded(seed),pick=list=>list[Math.floor(random()*list.length)];
 const held={},old={};
 for(const role of roles)old[role]=held[role]=(await run(role,emptyState())).state;
 await hold();await start(700+seed);
 // What the event itself hides or shows is not said before its pages: those cards differ until it is over.
 const flips={};
 for(const role of roles){
  held[role]=(await run(role,held[role])).state;
  const mine=new Set(held[role].order),real=new Set((await fresh(role)).products.map(keyOf));
  flips[role]=new Set([...[...mine].filter(k=>!real.has(k)),...[...real].filter(k=>!mine.has(k))]);
 }
 const few=[P(6),P(9),P(14),P(20),P(30),c.drop,c.dropLarge,...c.loose,...c.hiddenOptions,...c.bulk.slice(0,14),...c.bulk.slice(48,51)];
 const [single,options]=[c.bulk.slice(20,24),c.loose];
 const touched=new Set();
 const familyOf=async id=>(await c.raw('select coalesce(family_id,id) f from products where id=$1',[id]))[0].f;
 const set=(sql,...a)=>c.raw(sql,a);
 const changes=[
  id=>set('update products set app_published=false where id=$1',id),
  id=>set('update products set app_published=true where id=$1',id),
  id=>set('update products set app_published=true where id=$1',id),
  id=>set('update products set name=$2 where id=$1',id,pick(['A ','M ','Z ','ب '])+Math.floor(random()*1000)),
  id=>set('update products set price=$2 where id=$1',id,20+Math.floor(random()*900)),
  id=>set(`insert into team_product_margins(team_id,product_id,margin,pin_blocked) values($1,$2,10,true)
    on conflict(team_id,product_id) do update set pin_blocked=not team_product_margins.pin_blocked`,pick([c.teams.A,c.teams.B]),id),
 ];
 // A single product joins the loose family as an option, or leaves it.
 const move=async()=>{
  const id=pick(single),inside=(await set('select family_id from products where id=$1',id))[0].family_id;
  touched.add(id);touched.add(options[0]);
  if(inside)await set('update products set family_id=null,family_name=null,option_name=null,option_value=null where id=$1',id);
  else await set(`update products p set family_id=h.id,family_name=h.family_name,option_name=h.option_name,option_value=$3,option_position=9
    from products h where p.id=$1 and h.id=$2`,id,options[0],'v'+id.slice(-4));
  return id;
 };
 let shownAgain=0;
 for(let step=0;step<30;step++){
  for(let i=1+Math.floor(random()*3);i>0;i--){
   if(random()<0.15){await move();continue;}
   const id=pick(few);
   touched.add(await familyOf(id));
   // An option takes its publication and price from its family's head: the database refuses some of these.
   await pick(changes)(id).catch(()=>{});
  }
  for(const role of roles){
   const before=new Set(held[role].order),from=answers.length;
   const out=await run(role,held[role]);
   // The cards this answer names: each is on her screen as a full read has it, the event's price included.
   const named=new Set(answers.slice(from).flatMap(a=>[...(a.cards??[]).map(keyOf),...(a.patches??[]).flatMap(b=>b.r.map(x=>x[0]))]));
   assert.equal(out.mode,'wait');
   held[role]=out.state;
   shownAgain+=out.state.order.filter(k=>!before.has(k)).length;
   const real=await fresh(role),label=`step ${step}, ${role}`;
   const mine=out.state.catalog.products,keys=mine.map(keyOf);
   assert.deepEqual(keys,out.state.order,label);
   const ids=mine.flatMap(p=>p.options?.map(o=>o.id)??[p.id]);
   assert.equal(new Set(ids).size,ids.length,label+': a product is shown twice');
   const truth=new Map(real.products.map(p=>[keyOf(p),p])),screen=new Map(mine.map(p=>[keyOf(p),p]));
   for(const key of new Set([...named,...[...touched].flatMap(f=>['f:'+f,'s:'+f])]))
    if(named.has(key)||!flips[role].has(key))assert.equal(screen.has(key),truth.has(key),`${label}: ${key} is ${truth.has(key)?'missing':'still shown'}`);
   for(const key of named)assert.deepEqual(screen.get(key),truth.get(key),`${label}: ${key}`);
   assert.deepEqual(keys.filter(k=>truth.has(k)),real.products.map(keyOf).filter(k=>screen.has(k)),label+': the order');
   old[role]=(await run(role,old[role],{old:true})).state;
  }
 }
 assert.ok(shownAgain>10,`${shownAgain} cards appeared during the event`);
 assert.ok(answers.every(a=>a.mode!=='full'||a.reason==='first'));
 await free();
 for(const role of roles){
  assert.deepEqual((await settle(role,held[role])).catalog,await fresh(role),role+': once the event is over');
  assert.deepEqual((await settle(role,old[role],{old:true})).catalog,await fresh(role),role+': an earlier app too');
 }
});

test('catalogue wait cards | the place is the full order\'s, with the audience\'s memo and without it; full cards are capped',async t=>{
 const {c,run,fresh,start,emptyState,hold,free,answers}=await event(t,['A1','sup']);
 const team=c.teams.A;
 const viewers=[['m','A1',team],['s','sup',null]];
 const held={};
 for(const [,role] of viewers)held[role]=(await run(role,emptyState())).state;
 await hold();await start(720);
 const moved=[P(6),c.bulk[3],c.bulk[4],c.bulk[5],P(20)];
 await c.raw("update products set name='AAA first' where id=$1",[moved[0]]);
 await c.raw("update products set name='ZZZ last' where id=$1",[moved[1]]);
 await c.raw('update products set app_published=false where id=any($1::uuid[])',[[c.bulk[4],c.bulk[8]]]);
 await c.raw('update products set app_published=true where id=$1',[c.bulk[4]]);
 const places=async(kind,order)=>(await c.raw(`select naturecare_private.catalogue_wait_places($1::"char",$2,$3,$4,$5::uuid[]) p`,
  [kind,team,kind==='m'?team:'00000000-0000-4000-8000-00000000000b',order,moved]))[0].p;
 const right=async order=>{
  const keys=(await c.raw('select keys from naturecare_private.catalogue_order($1)',[order]))[0].keys;
  return Object.fromEntries(moved.map(id=>'s:'+id).filter(k=>keys.includes(k)).map(k=>{const n=keys.indexOf(k);return [k,[...keys.slice(Math.max(0,n-5),n).reverse(),...(n<5?[null]:[])]];}));
 };
 for(const [kind,role,order] of viewers){
  const memo=()=>c.raw('select 1 from naturecare_private.catalogue_order_memo where maud=$1 and kind=$2::"char"',[team,kind]);
  assert.equal((await memo()).length,1,role+': the audience has its order memo');
  // The memo is of before the event: only what the event itself hides or shows may differ from the order now.
  const [got,want]=[await places(kind,order),await right(order)];
  assert.deepEqual(Object.keys(got).sort(),Object.keys(want).sort());
  const now=new Set((await fresh(role)).products.map(keyOf));
  for(const k of Object.keys(want))assert.deepEqual(got[k].filter(x=>x===null||now.has(x)).slice(0,3),want[k].slice(0,3),`${role} ${k}`);
  await c.raw('delete from naturecare_private.catalogue_order_memo where maud=$1 and kind=$2::"char"',[team,kind]);
  assert.equal(await places(kind,order),null,role+': no memo and no slot: no place, never a wait');
  const out=await run(role,held[role]);
  assert.equal(out.mode,'wait');assert.equal(answers.at(-1).place,undefined);
  assert.ok(out.state.order.includes('s:'+c.bulk[4]),'the card she held all along stays');
  await free();
  assert.deepEqual(await places(kind,order),await right(order),role+': without the memo, the order now');
  await hold();
 }
 // The families whose price rule changed come as full cards up to the cap, as patches after it.
 await c.raw('insert into team_product_margins(team_id,product_id,margin,pin_blocked) select $1,x,10,true from unnest($2::uuid[]) x on conflict(team_id,product_id) do update set pin_blocked=true',[team,c.bulk.slice(30,40)]);
 await c.raw('update team_product_margins set pin_blocked=false where team_id=$1 and product_id=any($2::uuid[])',[team,c.bulk.slice(30,40)]);
 const keys=c.bulk.slice(30,40).map(id=>'s:'+id);
 for(const [cap,cards] of [['100',10],['4',4]]){
  await c.db.query("select set_config('naturecare.catalogue_wait_cards_cap',$1,false)",[cap]);
  await run('A1',held.A1);
  const a=answers.at(-1),sent=new Set((a.cards??[]).map(keyOf)),rows=new Set((a.patches??[]).flatMap(b=>b.r.map(r=>r[0])));
  assert.equal(keys.filter(k=>sent.has(k)).length,cards,`cap ${cap}`);
  assert.equal(keys.filter(k=>rows.has(k)).length,10-cards,`cap ${cap}: the rest as patches`);
 }
 // Private: no API role can call it (it trusts the audience it is given).
 for(const role of ['anon','authenticated'])assert.equal((await c.raw(`select has_function_privilege($1,'naturecare_private.catalogue_wait_places("char",uuid,uuid,uuid,uuid[])','execute') x`,[role]))[0].x,false,role);
});

test('catalogue wait cards | the migration is undone and applied again to the same bodies, and stops on any other body',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const {bootstrap}=require('./database-fixture.cjs');
 const fs=require('node:fs'),path=require('node:path');
 const FILE='20261222120000_catalogue_wait_cards.sql';
 const up=fs.readFileSync(path.join(__dirname,'../supabase/migrations',FILE),'utf8');
 const down=fs.readFileSync(path.join(__dirname,'../docs/verification/catalogue-wait-cards-rollback.sql'),'utf8');
 const db=new PGlite();t.after(()=>db.close());
 // Every function of the two schemas: its definition, owner and grants.
 const all=async()=>Object.fromEntries((await db.query(`select p.oid::regprocedure::text f,md5(pg_get_functiondef(p.oid)||p.proowner::regrole::text||coalesce(p.proacl::text,'')) m
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','naturecare_private') and p.prokind in ('f','p')`)).rows.map(r=>[r.f,r.m]));
 let before,after;
 await bootstrap(db,{availability:true,beforeMigration:async file=>{
  if(before&&!after)after=await all();
  if(file===FILE)before=await all();
 }});
 after??=await all();
 assert.ok(before,FILE+' is in the chain');
 const moved=Object.keys(after).filter(f=>after[f]!==before[f]);
 assert.deepEqual(moved.map(f=>f.replace(/\(.*/,'')).sort(),['naturecare_private.catalogue_changed','naturecare_private.catalogue_sync_core_before_labels','naturecare_private.catalogue_wait_places'],'what it changes');
 const mine=async()=>{const now=await all();return Object.fromEntries(moved.map(f=>[f,now[f]]));};
 const pick=set=>Object.fromEntries(moved.map(f=>[f,set[f]]));
 for(let i=0;i<2;i++){
  await db.exec(down);assert.deepEqual(await mine(),pick(before),'undone');
  await assert.rejects(()=>db.exec(down));await db.exec('rollback');
  await db.exec('begin;'+up+';commit;');assert.deepEqual(await mine(),pick(after),'applied again');
 }
 // A body that already has the change (a second run) or another text stops it, and nothing of it stays.
 await assert.rejects(()=>db.exec('begin;'+up+';commit;'));await db.exec('rollback');
 assert.deepEqual(await mine(),pick(after));
});
