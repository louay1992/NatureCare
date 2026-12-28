// A product shown again during a store-wide event is back with the next answer (20261223230000_catalogue_wait_cards.sql).
// The answers given while the event's pages are being computed (`mode: 'wait'`) carry the place of their cards that may
// have appeared, vanished or moved, and say where they end (`since`): the app gives that back with the names of the
// cards it lacks, so every product shown again comes before the event ends, in answers of at most 100 cards, and what
// was sent once is not sent on the next retry.
//
// Driven by the app's own sync and merge against the real server functions, with every wide slot held (PGlite has one
// connection: catalogue_wide_slot answers false, as its try-lock does when other connections hold them).
const {test}=require('node:test');
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict');
const {syncFixture,fullOf,rpcOf,SUPERVISORS}=require('./support/catalogue-sync-client.cjs');
const {P,D}=require('./support/catalogue-delta-fixture.cjs');

const live='../apps/marketer/src/live/';
const keyOf=card=>card.family?'f:'+card.family.id:'s:'+card.id;
const FILE='20261223230000_catalogue_wait_cards.sql';
const sql=file=>fs.readFileSync(path.join(__dirname,'..',file),'utf8');
const UNDO='docs/verification/catalogue-wait-cards-rollback.sql';
/** An answer as a server (or for an app) of before this change has it. */
const plain=({place,since,server_time,retry_ms,labels,...rest})=>rest;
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
 const answers=[],asked=[];
 /** `old`: an app of before this change (it knows neither `place` nor `since`). */
 const run=async(role,state,{old=false}={})=>createCatalogueSync({call:async(name,a)=>{
   const x=await c.call(role,`select ${name}($1,$2)`,[a.p_cursor,a.p_page],name);answers.push(x);asked.push(a.p_page);
   if(old){const {place,since,...rest}=x;return rest;}
   return x;
  },fallback:async()=>{throw Error('no full read')},sleep:async()=>{},random:()=>0.5}).run(state,{supervisorSale:SUPERVISORS.has(role)});
 const fresh=async role=>flagOpenPrices(await c.call(role,`select ${fullOf(role)}()`));
 const start=n=>c.raw(`insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,channels)
  values($1,'Store-wide','discount','all','percent',4,99,true,now(),array['customer','personal'])`,[D(n)]);
 return {c,db,run,fresh,start,answers,asked,emptyState,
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
  // What an availability label says: the answers send the labels again only when one may have moved.
  id=>set('update stock set qty=$2 where product_id=$1',id,random()<0.5?0:40),
 ];
 const labels=async role=>{const {checked_at,...rest}=await c.call(role,'select marketer_availability_catalogue()',[],'marketer_availability_catalogue');return rest;};
 const shownLabels=state=>{const {checked_at,...rest}=state.labels;return rest;};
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
 // Every card an answer has named since the event started, for each role: it stays right although it is sent once.
 const everNamed=Object.fromEntries(roles.map(role=>[role,new Set()]));
 // The event itself is edited, cancelled and started again: the log names it, not the cards it changes, and those sent
 // before (its price included) are wrong until they are sent again.
 const edits=["discount_value=9","active=false","active=true","discount_value=4"];
 for(let step=0;step<30;step++){
  if(step%6===5)await set(`update product_offers set ${edits[(step-5)/6%edits.length]} where id=$1`,D(700+seed));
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
   for(const key of named)everNamed[role].add(key);
   for(const key of everNamed[role])assert.deepEqual(screen.get(key),truth.get(key),`${label}: ${key}`);
   assert.equal(out.state.wait.missing,undefined,label+': nothing she lacks is left for later');
   assert.deepEqual(shownLabels(out.state),await labels(role),label+': the availability labels');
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

// Review of 22 December 2026: with 150 products shown again by a margin the server sent the same 100 whole cards on every
// retry (159 KB), and the other 50 waited for the end of the event.
for(const count of [150,400])test(`catalogue wait cards | ${count} products shown again during a store-wide event all come before it ends, once, in bounded answers`,async t=>{
 const roles=['A1','sup'];
 const {c,db,run,fresh,start,answers,asked,emptyState,hold,free,settle}=await event(t,roles);
 const ids=(await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
  select ('00000000-0000-4000-9100-'||lpad(n::text,12,'0'))::uuid,'Again '||lpad(n::text,3,'0'),20+n,5,$2,20,true,now()-interval '9 days','e' from generate_series(1,$1::integer) n returning id`,[count,c.care])).map(r=>r.id);
 // Hidden by a price rule from the team (its margin) and shown to her supervisor even without a legacy cap; twenty by hand, the only
 // ones the log names as new content.
 await c.raw('insert into team_product_margins(team_id,product_id,margin,pin_blocked) select $1,x,10,true from unnest($2::uuid[]) x',[c.teams.A,ids]);
 const some=ids.slice(0,count-20),content=ids.slice(count-20);
 await c.raw('update products set marketer_profit_cap=null where id=any($1::uuid[])',[some]);
 await c.raw('update products set app_published=false where id=any($1::uuid[])',[content]);
 const held={};
 for(const role of roles){held[role]=(await run(role,emptyState())).state;held['old '+role]=held[role];}
 const lacks=(state,list)=>list.filter(id=>!state.order.includes('s:'+id)).length;
 for(const role of roles)assert.equal(lacks(held[role],ids),role==='sup'?content.length:count,role+': only team restrictions and unpublished products are hidden');
 await hold();await start(740);
 for(const role of roles)held[role]=(await run(role,held[role])).state;
 await c.raw('update team_product_margins set pin_blocked=false where team_id=$1 and product_id=any($2::uuid[])',[c.teams.A,ids]);
 await c.raw('update products set marketer_profit_cap=20 where id=any($1::uuid[])',[some]);
 await c.raw('update products set app_published=true where id=any($1::uuid[])',[content]);
 for(const role of roles){
  const from=answers.length,out=await run(role,held[role]),mine=answers.slice(from);
  assert.equal(out.mode,'wait',role);
  assert.equal(lacks(out.state,ids),0,`${role}: every one is back during the event`);
  assert.ok(mine.length<=2+Math.ceil(count/100),`${role}: ${mine.length} answers`);
  for(const a of mine){
   assert.ok((a.cards??[]).length<=100+content.length,`${role}: ${a.cards?.length} cards in an answer`);
   assert.ok(JSON.stringify(a).length<300_000,`${role}: ${JSON.stringify(a).length} bytes`);
  }
  // Each once; only a card named whole at first (new content), whose neighbours were still missing, comes again in its place.
  const cards=mine.flatMap(a=>(a.cards??[]).map(keyOf)),twice=cards.filter((k,i)=>cards.indexOf(k)!==i);
  assert.ok(twice.length<=content.length&&new Set(twice).size===twice.length&&twice.every(k=>content.includes(k.slice(2))),`${role}: ${twice.length} cards twice`);
  const real=await fresh(role),truth=new Map(real.products.map(p=>[keyOf(p),p]));
  for(const id of ids)assert.deepEqual(out.state.byKey.get('s:'+id),truth.get('s:'+id));
  const keys=out.state.order.filter(k=>truth.has(k));
  assert.deepEqual(keys,real.products.map(keyOf).filter(k=>keys.includes(k)),role+': in their places');
  held[role]=out.state;
  // The next retries: one small answer each, and nothing drawn again.
  for(let i=0;i<3;i++){
   const again=await run(role,held[role]),a=answers.at(-1);
   assert.equal(again.stats.calls,1);
   assert.equal(a.cards,undefined);assert.equal(a.patches,undefined);
   assert.ok(JSON.stringify(a).length<30_000,`${role}: a retry of ${JSON.stringify(a).length} bytes: ${Object.entries(a).map(([k,x])=>k+' '+JSON.stringify(x).length).join(', ')}`);
   assert.equal(again.state.catalog,held[role].catalog,role+': nothing is drawn again');
   held[role]=again.state;
  }
 }
 t.diagnostic('bytes of each answer: '+answers.map(a=>JSON.stringify(a).length).join(', '));
 // An installed app gets what it got before this change, to the letter, and so does the new app from the old function.
 const call=(role,page)=>c.call(role,`select ${rpcOf(role)}($1,$2)`,[held[role].cursor,page??null],rpcOf(role));
 const now={};
 for(const role of roles){const a=await call(role);assert.ok(a.since);now[role]=plain(a);held['old '+role]=(await run(role,held['old '+role],{old:true})).state;}
 await db.exec('reset role;'+sql(UNDO));
 for(const role of roles){
  const was=await call(role);
  assert.equal(was.place,undefined);assert.equal(was.since,undefined);
  assert.deepEqual(now[role],plain(was),role+': the answer an installed app gets');
  await assert.rejects(()=>call(role,'|'+held[role].wait.since),{code:'22023'});
  // Undone while she waits: refused once (not an answer, so not in `asked`), then asked as before.
  const from=asked.length,out=await run(role,held[role]);
  assert.equal(out.mode,'wait');assert.deepEqual(asked.slice(from),[null]);
  assert.equal(lacks(out.state,ids),0,role+': what came stays');
  held[role]=out.state;
 }
 await free();
 for(const role of roles){
  assert.deepEqual((await settle(role,held[role])).catalog,await fresh(role),role+': from the old function, once the event is over');
  assert.deepEqual((await settle(role,held['old '+role],{old:true})).catalog,await fresh(role),role+': an installed app too');
 }
 // Applied again, for the phones that kept waiting.
 await db.exec('begin;'+sql('supabase/migrations/'+FILE)+';commit;');
 assert.equal((await run('A1',held.A1)).mode,'delta');
});

test('catalogue wait cards | the place is the full order\'s, with the audience\'s memo and without it; cards come by name, 100 at most',async t=>{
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
 const places=async(kind,order)=>(await c.raw(`select naturecare_private.catalogue_wait_places($1::"char",$2,$3,$4,$5::uuid[],null) p`,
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
 // The products a price rule may have shown: their fields, as before, and whole with their place when asked by name.
 const many=(await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
  select ('00000000-0000-4000-9200-'||lpad(n::text,12,'0'))::uuid,'Named '||lpad(n::text,3,'0'),20+n,5,$1,20,true,now()-interval '9 days','e' from generate_series(1,130) n returning id`,[c.care])).map(r=>r.id);
 const ask=page=>c.call('A1','select catalogue_sync($1,$2)',[held.A1.cursor,page??null],'catalogue_sync');
 const sent=a=>new Set((a.cards??[]).map(keyOf)),rows=a=>new Set((a.patches??[]).flatMap(b=>b.r.map(r=>r[0])));
 const start0=(await ask()).since;
 assert.match(start0,/^w1\.\d{16}\.\d+:\d+:[\d,]*$/);
 const ten=c.bulk.slice(30,40),keys=ten.map(id=>'s:'+id);
 await c.raw('insert into team_product_margins(team_id,product_id,margin,pin_blocked) select $1,x,10,true from unnest($2::uuid[]) x on conflict(team_id,product_id) do update set pin_blocked=true',[team,ten]);
 await c.raw('update team_product_margins set pin_blocked=false where team_id=$1 and product_id=any($2::uuid[])',[team,ten]);
 const whole=await ask(),later=await ask('|'+start0),named=await ask('|'+start0+'.'+ten.slice(0,4).join(','));
 for(const a of [whole,later]){assert.equal(keys.filter(k=>sent(a).has(k)).length,0);assert.equal(keys.filter(k=>rows(a).has(k)).length,10);}
 assert.ok(rows(later).size+sent(later).size<rows(whole).size+sent(whole).size,'only what changed after it');
 assert.deepEqual([...sent(named)].filter(k=>keys.includes(k)).sort(),keys.slice(0,4).sort());
 assert.deepEqual(keys.slice(0,4).filter(k=>!Array.isArray(named.place[k])),[],'each with its place');
 assert.equal(keys.filter(k=>rows(named).has(k)).length,6,'the others as before');
 // At most 100 whole cards of those named; only products that changed; none of a price the audience may not see.
 const hundred=await ask('|'+start0+'.'+many.join(','));
 // The first hundred of them in the catalogue's order, each with its place.
 const shownOrder=(await fresh('A1')).products.map(keyOf).filter(k=>many.includes(k.slice(2)));
 assert.equal(shownOrder.length,130);
 assert.deepEqual([...sent(hundred)].filter(k=>many.includes(k.slice(2))).sort(),shownOrder.slice(0,100).sort());
 assert.ok(shownOrder.slice(0,100).every(k=>hundred.place[k]));
 await c.raw('insert into team_product_margins(team_id,product_id,margin,pin_blocked) select $1,x,10,false from unnest($2::uuid[]) x on conflict(team_id,product_id) do update set margin=11',[team,c.bulk.slice(100,230)]);
 const middle=(await ask()).since;
 assert.equal(sent(await ask('|'+middle+'.'+c.bulk.slice(100,230).join(','))).size,100);
 assert.equal(sent(await ask('|'+middle+'.'+c.bulk.slice(250,255).join(','))).size,0,'not changed: nothing to send');
 await c.raw('update products set app_published=false where id=$1',[ten[0]]);
 const hidden=await ask('|'+middle+'.'+ten[0]);
 assert.ok(hidden.removed.includes('s:'+ten[0])&&!sent(hidden).has('s:'+ten[0]),'a hidden product never comes by name');
 // Another text, a time after now or before her cursor, someone's snapshot: answered as if it was not given.
 const full=plain(await ask());
 const [,time,snap]=middle.split('.');
 for(const bad of ['x','w1','w1.x.y','w2.'+time+'.'+snap,`w1.${Number(time)+9e9}.${snap}`,`w1.1.${snap}`,`w1.${time}.1:1:`,`w1.${time}.99999999:99999999:`,`w1.${time}.${snap}.not-an-id`])
  assert.deepEqual(plain(await ask('|'+bad)),full,bad);
 await assert.rejects(()=>ask('p1.9.x|'+middle),{code:'22023'},'the page before it is checked as before');
 // No order can be read: a card asked by name has no place, so it is not sent for nothing.
 await c.raw('delete from naturecare_private.catalogue_order_memo where maud=$1 and kind=\'m\'',[team]);
 const none=await ask('|'+middle+'.'+c.bulk.slice(100,103).join(','));
 assert.equal(none.place,undefined);assert.equal(sent(none).size,0);
 // Private: no API role can call it (it trusts the audience it is given).
 for(const role of ['anon','authenticated'])assert.equal((await c.raw(`select has_function_privilege($1,'naturecare_private.catalogue_wait_places("char",uuid,uuid,uuid,uuid[],integer)','execute') x`,[role]))[0].x,false,role);
});

test('catalogue wait cards | the migration is undone and applied again to the same bodies, and stops on any other body',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const {bootstrap}=require('./database-fixture.cjs');
 const up=sql('supabase/migrations/'+FILE),down=sql(UNDO);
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
 assert.deepEqual(moved.map(f=>f.replace(/\(.*/,'')).sort(),['naturecare_private.catalogue_changed','naturecare_private.catalogue_sync_core','naturecare_private.catalogue_sync_core_before_labels','naturecare_private.catalogue_wait_places'],'what it changes');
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
