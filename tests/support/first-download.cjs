/* A phone that downloads the catalogue for the first time, several pages one after the other, while it changes under it:
   the app itself (marketer-app-sim.cjs) with its paged copy, over the real migration chain on PGlite, four pages.

   tests/catalogue-first-download.test.cjs and tests/catalogue-first-download-event.test.cjs. `both(name, run)` runs a case
   for a marketer and for her supervisor; `run(p)` drives one phone: `p.at(when, page, …)` acts when a page is asked for or
   read, `p.pace` makes the copy on the phone take that many milliseconds a file, `p.settles()` checks the end. */
const assert=require('node:assert/strict');
const {deltaCatalogue,P}=require('./catalogue-delta-fixture.cjs');
const {fullOf}=require('./catalogue-sync-client.cjs');
const {createClock,createNetwork,launch}=require('./marketer-app-sim.cjs');
const {flagOpenPrices}=require('../../apps/marketer/src/live/storefront/priceGuidance.ts');
const {bootstrap}=require('../database-fixture.cjs');

/** The longest the right catalogue may take once the last page landed: one call there and back, and a second try. */
const CATCH_UP=5_000;
const EXTRA=700;

async function firstDownload(t){
 const {PGlite}=await import('@electric-sql/pglite');
 const {createSnapshotPages}=await import('../../apps/marketer/src/live/cataloguePages.ts');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db,{availability:true});
 const c=await deltaCatalogue(db);
 // Four pages of families.
 await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
  select ('00000000-0000-4000-9000-'||lpad(n::text,12,'0'))::uuid,'Extra '||lpad(n::text,3,'0'),20+n%400,5,$1,20,true,now()-interval '9 days','e' from generate_series(1,${EXTRA}) n`,[c.care]);
 await c.raw('select naturecare_private.refresh_catalogue_ranks()');
 const pages=Number((await c.raw('select naturecare_private.catalogue_pages((select count(*) from naturecare_private.catalogue_base_fams())) n'))[0].n);
 assert.equal(pages,4);
 let line=Promise.resolve();
 const alone=work=>{const p=line.then(work);line=p.catch(()=>{});return p;};
 const write=(q,a)=>alone(()=>c.raw(q,a));
 /** Products of each page, single cards on sale to everyone (`Extra`); `take(page)` gives one no case used yet. */
 const extras=await Promise.all(Array.from({length:pages},async(_,b)=>(await write(
  `select id from products where name like 'Extra %' and naturecare_private.catalogue_bucket(id,$1)=$2 order by id`,[pages,b])).map(r=>r.id)));
 const take=page=>extras[page].shift();
 const reprice=(id,by=1)=>write('update products set price=price+$2 where id=$1',[id,by]);
 const fresh=async role=>{
  const catalog=flagOpenPrices(await alone(()=>c.call(role,`select ${fullOf(role)}()`)));
  const {checked_at,...labels}=await alone(()=>c.call(role,'select marketer_availability_catalogue()'));
  return {catalog,labels};
 };
 const strip=labels=>{const {checked_at,...rest}=labels??{};return rest;};
 // Pages in flight are expected to differ. Check the same strict equality without
 // asking Node to build a multi-gigabyte diagnostic diff just to discard it.
 const equal=require('node:util').isDeepStrictEqual;
 // «Every wide slot is held by another connection» while `hold` (PGlite has one): a store-wide event's pages then wait.
 await db.exec(`reset role;create table naturecare_private.test_hold(held boolean);
  alter function naturecare_private.catalogue_wide_slot(uuid,"char") rename to catalogue_wide_slot_free;
  create function naturecare_private.catalogue_wide_slot(p_aud uuid,p_kind "char") returns boolean language plpgsql volatile security definer set search_path='' as $$
  begin if exists(select 1 from naturecare_private.test_hold) then return false; end if; return naturecare_private.catalogue_wide_slot_free(p_aud,p_kind); end $$`);
 const hold=()=>write('insert into naturecare_private.test_hold values(true)'),free=()=>write('delete from naturecare_private.test_hold');

 /** One phone. `at(when, page, run)`: `run` once, when that page is asked for (`asked`) or the server has read it
  *  (`read`, its answer still to travel). The first page is 0; `delta` is a call from a cursor, `ask 2 page 0` the first
  *  page of the second sync from one. */
 const phone=role=>{
  const clock=createClock(),net=createNetwork(clock),vault=new Map(),files=new Map();
  const own={role,clock,net,vault,app:null,calls:[],hooks:[],problems:[],prices:new Map(),written:0,onWrite:null,pace:0,asks:[],saves:[],falls:0,honest:true};
  own.at=(when,page,run)=>own.hooks.push({when,page,run});
  const fire=async(when,page)=>{
   const i=own.hooks.findIndex(h=>h.when===when&&h.page===page);
   if(i>=0)await own.hooks.splice(i,1)[0].run();
  };
  // The copy on the phone is the app's own paged one, a file at a time.
  const pageIo=(key,alive)=>{
   const put=async(name,x)=>{if(own.pace)await new Promise(done=>clock.set(done,own.pace));if(name==='m')own.saves.push(clock.now());own.onWrite?.(++own.written,name);if(!alive())throw Error('the app was closed');files.set(key+'/'+name,JSON.stringify(x));};
   const read=name=>files.has(key+'/'+name)?JSON.parse(files.get(key+'/'+name)):null;
   return {readManifest:async()=>read('m'),readPage:async n=>read(n),writePage:(n,x)=>put(n,x),writeManifest:m=>put('m',m),
    sweep:async keep=>{for(const k of [...files.keys()])if(k.startsWith(key+'/')&&k!==key+'/m'&&!keep.has(k.slice(key.length+1)))files.delete(k);}};
  };
  own.open=(user='user-'+role)=>{
   const copies=createSnapshotPages();
   const storage={
    get:async k=>k.startsWith('workspace.')?copies.read(k,pageIo(k,()=>true)):(vault.has(k)?JSON.parse(vault.get(k)):null),
    set:async(k,v,alive)=>{if(k.startsWith('workspace.'))await copies.write(k,v,pageIo(k,alive),alive);else vault.set(k,JSON.stringify(v));},
    remove:async k=>{vault.delete(k);for(const f of [...files.keys()])if(f.startsWith(k+'/'))files.delete(f);},
   };
   return own.app=launch({user,supervisor:role==='sup',clock,net,vault,storage,server,random:()=>0.5,watch:{shown}});
  };
  const server=async(name,args)=>{
   const who=own.role;
   if(name==='marketer_session_check')return {otp_required:false};
   if(name==='orders')return [];
   if(!name.endsWith('catalogue_sync'))return alone(()=>c.call(who,`select ${name}()`,[],name));
   const page=/^(order|cards:)/.test(args.p_page??'')?'repair':args.p_cursor===null?(args.p_page?Number(args.p_page.split('.')[1]):0):'delta';
   const part=Number(/^p1\.(\d+)\./.exec(args.p_page??'')?.[1]??0);
   if(page==='delta'&&!part)own.asks.push({at:clock.now(),pages:0,modes:[]});
   const ask=`ask ${own.asks.length} page ${part}`;
   await fire('asked',page);if(page==='delta')await fire('asked',ask);
   const answer=await alone(()=>c.call(who,`select ${name}($1,$2)`,[args.p_cursor,args.p_page],name));
   own.calls.push({at:clock.now(),page,complete:!!answer.complete,mode:answer.mode});
   if(page==='delta'){own.asks.at(-1).pages++;own.asks.at(-1).modes.push(answer.mode);}
   await fire('read',page);if(page==='delta')await fire('read',ask);
   return answer;
  };
  // No price on screen goes back to an earlier one: in each case the prices only rise. A store-wide offer lowers them by
  // less than `falls`, and then only the prices a case raised by far more are held to it.
  const shown=(app,catalog)=>{
   if(app!==own.app)return;
   if(new Set(catalog.products.map(p=>p.id)).size!==catalog.products.length)own.problems.push('a card is shown twice');
   for(const p of catalog.products)if(p.name.startsWith('Extra ')){
    if((own.prices.get(p.id)??0)>p.price+own.falls)own.problems.push(`${p.name}: ${own.prices.get(p.id)} went back to ${p.price}`);
    own.prices.set(p.id,p.price);
   }
  };
  own.exact=async()=>{
   const now=await fresh(own.role);
   return equal(own.app.catalogue(),now.catalog)&&equal(strip(own.app.held()?.labels),now.labels);
  };
  own.landed=()=>!!own.app.log.at(-1)?.ended&&own.app.log.some(r=>r.ended&&!r.error&&r.mode==='full');
  own.said=()=>own.calls.map(x=>x.page).join(',');
  own.count=page=>own.calls.filter(x=>x.page===page).length;
  /** Her catalogue is right within `within` of now, then nothing is asked for ten minutes (`rest`; the safety check comes
   *  15 minutes after the app was opened). Returns how long it took. */
  own.settles=async({within=CATCH_UP,deltas=1,full=1,asks=null,rest=10*60_000}={})=>{
   const from=clock.now();
   let after=null,looked=null;
   while(after===null&&clock.now()-from<=within){
    if(looked!==own.app.held()&&await own.exact())after=clock.now()-from;
    else{
     // Not right yet: what is on screen must say that it still waits for a confirmation.
     if(own.app.state.unconfirmedAt===undefined)own.honest=false;
     looked=own.app.held();await clock.advance(50);
    }
   }
   assert.notEqual(after,null,`${own.role}: right within ${within} ms (calls: ${own.said()})`);
   await clock.advance(3_000);
   const quiet=own.calls.length;
   await clock.advance(rest);
   assert.equal(own.calls.length,quiet,`${own.role}: nothing more is asked (calls: ${own.said()})`);
   if(asks!==null)assert.equal(own.asks.length,asks,`${own.role}: syncs from a cursor: ${own.asks.map(a=>a.pages+' '+a.modes.at(-1)).join(', ')}`);
   else assert.ok([deltas].flat().includes(own.count('delta')),`${own.role}: the syncs after the pages, not a loop (calls: ${own.said()})`);
   assert.ok([full].flat().includes(own.count(0)),`${own.role}: complete sets (calls: ${own.said()})`);
   assert.equal(own.app.state.unconfirmedAt,undefined,'the prices are confirmed');
   assert.equal(own.app.fallbacks??0,0);
   assert.deepEqual(own.app.unknown,[]);
   assert.deepEqual(own.problems,[]);
   assert.ok(await own.exact(),'and still right');
   return after;
  };
  /** The app is closed at this very moment. */
  own.close=()=>own.app.kill();
  own.pagesIn=async(ms=120_000)=>assert.ok(await clock.until(own.landed,ms),`${own.role}: the pages are in (calls: ${own.said()})`);
  return own;
 };
 const both=(name,run)=>Promise.all([]).then(async()=>{for(const role of ['A1','sup'])await t.test(`${role}: ${name}`,()=>run(phone(role),role));});
 return {t,c,db,pages,take,reprice,write,fresh,phone,both,hold,free};
}

module.exports={firstDownload,CATCH_UP};
