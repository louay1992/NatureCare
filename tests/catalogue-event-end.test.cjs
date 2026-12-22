// A store-wide offer with 400 products repriced in the same minute (acceptance, 22 December 2026, section 2), from the
// moment it is being prepared to each way it can end: prepared and running, ended at its own time, cancelled, or edited
// to another discount before anyone finished reading it. The app is closed while the offer is prepared and opened again
// before it is ready, or loses the network then; a product hidden before that is shown again, at another price, while she
// is away. The narrow part is above the card memo's cap here, so it goes through the audience's window memo.
//
// For a marketer and her supervisor, the app's own code on a virtual clock (tests/support/marketer-app-sim.cjs) over the
// real migration chain:
// - opened again before the offer is ready, the first answers bring the 400 prices and the product shown again, at its
//   place, without waiting for the offer; the prices are said to wait for their confirmation meanwhile, with the time of
//   the last one;
// - once the offer is prepared, ended, cancelled or edited, and its pages computed, her catalogue equals a fresh full
//   read, by itself, with no complete set, and nothing is asked after that.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {deltaCatalogue,D}=require('./support/catalogue-delta-fixture.cjs');
const {fullOf}=require('./support/catalogue-sync-client.cjs');
const {createClock,createNetwork,launch}=require('./support/marketer-app-sim.cjs');
const {flagOpenPrices}=require('../apps/marketer/src/live/storefront/priceGuidance.ts');
const {bootstrap}=require('./database-fixture.cjs');

const RETURN_WITHIN=12_000;
const keyOf=card=>card.family?'f:'+card.family.id:'s:'+card.id;

test('catalogue sync | a store-wide offer with 400 prices, closed or cut off while it is prepared, through each of its ends',{timeout:900_000},async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 const c=await deltaCatalogue(db);
 await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
  select ('00000000-0000-4000-9000-'||lpad(n::text,12,'0'))::uuid,'Extra '||lpad(n::text,3,'0'),100+n%400,5,$1,20,true,now()-interval '9 days','e' from generate_series(1,400) n`,[c.care]);
 const extras=(await c.raw("select id from products where name like 'Extra %' order by id")).map(r=>r.id);
 await c.raw('select naturecare_private.refresh_catalogue_ranks()');
 await db.exec(`reset role;create table naturecare_private.test_hold(held boolean);
  alter function naturecare_private.catalogue_wide_slot(uuid,"char") rename to catalogue_wide_slot_free;
  create function naturecare_private.catalogue_wide_slot(p_aud uuid,p_kind "char") returns boolean language plpgsql volatile security definer set search_path='' as $$
  begin if exists(select 1 from naturecare_private.test_hold) then return false; end if; return naturecare_private.catalogue_wide_slot_free(p_aud,p_kind); end $$`);
 let line=Promise.resolve();
 const alone=work=>{const p=line.then(work);line=p.catch(()=>{});return p;};
 const write=(q,a)=>alone(()=>c.raw(q,a));
 const fresh=async role=>flagOpenPrices(await alone(()=>c.call(role,`select ${fullOf(role)}()`)));
 const clock=createClock(),net=createNetwork(clock);
 const people=['A1','sup'].map(role=>({role,vault:new Map(),complete:0}));
 const open=p=>{p.app=launch({user:'user-'+p.role,supervisor:p.role==='sup',clock,net,vault:p.vault,random:()=>0.5,watch:{
   shown:app=>{p.first??={at:clock.now(),unconfirmedAt:app.state.unconfirmedAt,kept:true};}},
  server:async(name,args)=>{
   if(name==='marketer_session_check')return {otp_required:false};
   if(name==='orders')return [];
   const answer=await alone(()=>name.endsWith('catalogue_sync')?c.call(p.role,`select ${name}($1,$2)`,[args.p_cursor,args.p_page],name):c.call(p.role,`select ${name}()`,[],name));
   if(answer?.complete)p.complete++;
   return answer;
  }});};
 const settled=p=>!p.app.waiting()&&!!p.app.log.at(-1)?.ended&&!p.app.log.at(-1).error&&p.app.log.at(-1).mode!=='wait';
 const tail=p=>p.app.log.slice(-5).map(r=>`${r.mode??r.error?.message??'running'}`).join(', ');
 people.forEach(open);
 assert.ok(await clock.until(()=>people.every(settled),60_000),'the first download');

 const offer=D(995),back=extras[7],sample=[extras[0],extras[100],extras[250],extras[399]];
 const ends={
  'prepared and running':async()=>{},
  'ended at its own time':async()=>{await write("update product_offers set ends_at=now()+interval '1 second' where id=$1",[offer]);await new Promise(r=>setTimeout(r,1_200));},
  'cancelled':()=>write('update product_offers set active=false where id=$1',[offer]),
  'edited to another discount':()=>write('update product_offers set discount_value=11 where id=$1',[offer]),
 };
 const cuts={
  'closed and opened again':{cut:()=>people.forEach(p=>p.app.kill()),mend:()=>people.forEach(open)},
  'the network lost':{cut:()=>net.lose(),mend:()=>net.back()},
 };
 for(const [end,finish] of Object.entries(ends))for(const [name,{cut,mend}] of Object.entries(cuts))await t.test(`${end}, ${name}`,async()=>{
  await clock.advance(60_000);
  for(const p of people){p.complete=0;p.app.log.length=0;p.first=undefined;}
  const started=clock.now();
  await write('insert into naturecare_private.test_hold values(true)');
  await write(`with o as (insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,channels)
    values($1,'Store-wide event','discount','all','percent',4,99,true,now(),array['customer','personal']) returning 1)
   update products set price=price+7 where id=any($2::uuid[]) and exists(select 1 from o)`,[offer,extras]);
  await write('update products set app_published=false where id=$1',[back]);
  people.forEach(p=>p.app.notify());
  assert.ok(await clock.until(()=>people.every(p=>p.app.waiting()&&p.app.catalogue().products.every(x=>x.id!==back)),30_000),'the offer is being prepared, the product is hidden');
  cut();
  await write('update products set app_published=true,price=price+50 where id=$1',[back]);
  await finish();
  await clock.advance(45_000);
  const away=clock.now();
  for(const p of people)p.first=undefined;
  mend();
  const truth=new Map();
  for(const p of people)truth.set(p,await fresh(p.role));
  const late=p=>{
   const shown=p.app.catalogue()?.products??[],real=truth.get(p).products,out=[];
   for(const id of [back,...sample]){
    const a=shown.find(x=>x.id===id),b=real.find(x=>x.id===id);
    if(!b)out.push('the server hides '+id);
    else if(!a)out.push(id+' is missing');
    else if(a.price!==b.price||JSON.stringify(a.offer)!==JSON.stringify(b.offer))out.push(`${id} at ${a.price}, the server says ${b.price}`);
   }
   if(!out.length){
    const keys=shown.map(keyOf),held=new Set(keys),order=real.map(keyOf).filter(k=>held.has(k));
    if(keys[keys.indexOf('s:'+back)-1]!==order[order.indexOf('s:'+back)-1])out.push('it is not at its place');
   }
   return out;
  };
  await clock.until(()=>people.every(p=>!late(p).length),RETURN_WITHIN);
  for(const p of people){
   assert.deepEqual(late(p),[],`${p.role}: right ${RETURN_WITHIN} ms after her return, while the offer is prepared (${tail(p)})`);
   assert.ok(p.app.waiting(),p.role+': the offer still waits');
   assert.ok(p.app.state.unconfirmedAt<=started,`${p.role}: the prices are said to wait, since ${p.app.state.unconfirmedAt-started} ms`);
   if(name.startsWith('closed'))assert.ok(p.first.unconfirmedAt<=started,`${p.role}: the copy she sees first says its age`);
  }
  t.diagnostic(`${end}, ${name}: right ${clock.now()-away} ms after the return`);
  await clock.advance(8_000);
  await write('delete from naturecare_private.test_hold');
  assert.ok(await clock.until(()=>people.every(settled),60_000),people.map(p=>p.role+': '+tail(p)).join('; '));
  const calls=people.map(p=>p.app.log.length);
  await clock.advance(5*60_000);
  for(const [i,p] of people.entries()){
   assert.ok(p.app.log.length-calls[i]<=1,`${p.role}: nothing is asked after it (${tail(p)})`);
   assert.deepEqual(p.app.catalogue(),await fresh(p.role),p.role+': equal to a fresh full read');
   assert.equal(p.app.state.unconfirmedAt,undefined);assert.equal(p.complete,0);assert.deepEqual(p.app.unknown,[]);
  }
  await write('delete from product_offers where id=$1',[offer]);
  people.forEach(p=>p.app.notify());
  assert.ok(await clock.until(()=>people.every(settled),60_000));
 });
});
