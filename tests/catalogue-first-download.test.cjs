// A new phone's first download, several pages read one after the other, while the catalogue changes under it.
//
// Every page of a complete set is read at its own moment, and the cursor it ends with is the first page's snapshot
// (catalogue_sync_core: the page token carries it). So a price changed on a card that had already arrived is old on her
// screen when the last page lands, and the cursor still names it: nothing is lost, but before this test nothing asked
// for it before the next event or the 15-minute safety check. The app now asks once, by itself, as soon as the pages
// are in (App.tsx syncCatalog, sync.ts catchUpPlan).
//
// The app is its own sync driver, merge, retry chain, connection handling and wiring on a virtual clock
// (tests/support/marketer-app-sim.cjs); the server is the real migration chain on PGlite. A marketer (`catalogue_sync`)
// and her supervisor (`supervisor_catalogue_sync`) go through every case.
//
// In every case, for both:
// - the cursor never passes a change that was not applied: after each run, the answers asked from her cursor alone make
//   her catalogue equal a fresh full read;
// - once the pages are in (and the network and the app are back), her catalogue and labels equal a fresh full read
//   within CATCH_UP, with no event, no timer of minutes, no second complete set and no old full read;
// - then nothing is asked for ten minutes, and no value on screen ever goes back to one the server had replaced.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {deltaCatalogue,P}=require('./support/catalogue-delta-fixture.cjs');
const {fullOf}=require('./support/catalogue-sync-client.cjs');
const {createClock,createNetwork,launch}=require('./support/marketer-app-sim.cjs');
const {flagOpenPrices}=require('../apps/marketer/src/live/storefront/priceGuidance.ts');
const {bootstrap}=require('./database-fixture.cjs');

/** The longest the right catalogue may take once the last page landed: one call there and back, and a second try. */
const CATCH_UP=5_000;
const EXTRA=700;

test('catalogue sync | a first download while the catalogue changes: the app catches up by itself',{timeout:900_000},async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const {createSnapshotPages}=await import('../apps/marketer/src/live/cataloguePages.ts');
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
 const equal=(a,b)=>{try{assert.deepEqual(a,b);return true;}catch{return false;}};

 /** One phone. `at(when, page, run)`: `run` once, when that page is asked for (`asked`) or the server has read it
  *  (`read`, its answer still to travel). The first page is 0; `delta` is a sync from a cursor. */
 const phone=role=>{
  const clock=createClock(),net=createNetwork(clock),vault=new Map(),files=new Map();
  const own={role,clock,net,vault,app:null,calls:[],hooks:[],problems:[],prices:new Map(),written:0,onWrite:null};
  own.at=(when,page,run)=>own.hooks.push({when,page,run});
  const fire=async(when,page)=>{
   const i=own.hooks.findIndex(h=>h.when===when&&h.page===page);
   if(i>=0)await own.hooks.splice(i,1)[0].run();
  };
  // The copy on the phone is the app's own paged one, a file at a time.
  const pageIo=(key,alive)=>{
   const put=(name,x)=>{own.onWrite?.(++own.written,name);if(!alive())throw Error('the app was closed');files.set(key+'/'+name,JSON.stringify(x));};
   const read=name=>files.has(key+'/'+name)?JSON.parse(files.get(key+'/'+name)):null;
   return {readManifest:async()=>read('m'),readPage:async n=>read(n),writePage:async(n,x)=>put(n,x),writeManifest:async m=>put('m',m),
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
   await fire('asked',page);
   const answer=await alone(()=>c.call(who,`select ${name}($1,$2)`,[args.p_cursor,args.p_page],name));
   own.calls.push({at:clock.now(),page,complete:!!answer.complete,mode:answer.mode});
   await fire('read',page);
   return answer;
  };
  // No price on screen goes back to an earlier one: in each case the prices only rise.
  const shown=(app,catalog)=>{
   if(app!==own.app)return;
   if(new Set(catalog.products.map(p=>p.id)).size!==catalog.products.length)own.problems.push('a card is shown twice');
   for(const p of catalog.products)if(p.name.startsWith('Extra ')){
    if((own.prices.get(p.id)??0)>p.price)own.problems.push(`${p.name}: ${own.prices.get(p.id)} went back to ${p.price}`);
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
  /** Her catalogue is right within `within` of now, then nothing is asked for ten minutes (the safety check comes after
   *  12 to 18). Returns how long it took. */
  own.settles=async({within=CATCH_UP,deltas=1,full=1}={})=>{
   const from=clock.now();
   let after=null,looked=null;
   while(after===null&&clock.now()-from<=within){
    if(looked!==own.app.held()&&await own.exact())after=clock.now()-from;
    else{looked=own.app.held();await clock.advance(50);}
   }
   assert.notEqual(after,null,`${own.role}: right within ${within} ms (calls: ${own.said()})`);
   await clock.advance(3_000);
   const quiet=own.calls.length;
   await clock.advance(10*60_000);
   assert.equal(own.calls.length,quiet,`${own.role}: nothing more is asked (calls: ${own.said()})`);
   assert.ok([deltas].flat().includes(own.count('delta')),`${own.role}: the syncs after the pages, not a loop (calls: ${own.said()})`);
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

 // The proof, page by page: after each page is read, one price changes on a product of every page. When the last page
 // lands, exactly the changes to pages already read are missing from the screen, and the cursor names every one.
 await both('a price changed on every page after every page: none is passed by the cursor',async p=>{
  const changes=[];
  for(let after=0;after<pages;after++)p.at('read',after,async()=>{
   for(let page=0;page<pages;page++){const id=take(page);await reprice(id,1000);changes.push({id,late:page<=after,after,page});}
  });
  p.open();
  p.app.leave();p.app.back();   // Nothing else asks: she just opened the app.
  let first=null;
  const see=new Map();
  await p.clock.until(()=>{if(p.landed()&&!first){first=p.app.catalogue();}return !!first;},120_000);
  for(const x of first.products)see.set(x.id,x.price);
  const real=new Map((await fresh(p.role)).catalog.products.map(x=>[x.id,x.price]));
  assert.equal(changes.length,pages*pages);
  for(const x of changes)assert.equal(see.get(x.id)!==real.get(x.id),x.late,`page ${x.page} changed after page ${x.after} was read`);
  assert.ok(changes.filter(x=>x.late).length>=pages);
  await p.settles();
  p.app.kill();
 });

 await both('hidden, shown, published, sold out, renamed and deleted on pages that had arrived',async p=>{
  const [hide,show,out,rename,gone]=[take(0),take(1),take(0),take(1),take(0)];
  await write('update products set app_published=false where id=$1',[show]);
  await write('insert into stock(warehouse_id,product_id,qty) select id,$1,4 from warehouses limit 1',[out]);
  p.at('read',2,async()=>{
   await write('update products set app_published=false where id=$1',[hide]);
   await write('update products set app_published=true where id=$1',[show]);
   await write('update stock set qty=0 where product_id=$1',[out]);
   await write("update products set name='A first name' where id=$1",[rename]);
   await write('delete from products where id=$1',[gone]);
   await write(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
    values(gen_random_uuid(),'Published meanwhile',44,5,$1,20,true,now(),'n')`,[c.care]);
  });
  p.open();
  await p.pagesIn();await p.settles();
  p.app.kill();
  await write("delete from products where name='Published meanwhile'");
 });

 await both('a price changed while the last page was read, and one while the copy was written on the phone',async p=>{
  p.at('asked',pages-1,()=>reprice(take(1)));
  p.at('read',pages-1,()=>reprice(take(2)));
  let changed=null;
  p.onWrite=n=>{if(n===5)changed=reprice(take(3));};
  p.open();
  await p.pagesIn();
  // The write runs beside the catch-up: whichever came first, no more than one sync is ever asked by itself, so a change
  // after the catch-up was read is the next event's; the catch-up is on its way for 400 ms, the write starts before it.
  await p.settles();
  assert.ok(changed,'the copy was being written');
  p.app.kill();
 });

 await both('a page whose answer was lost, one that came after the app gave it up, one asked twice',async p=>{
  p.at('read',1,async()=>{await reprice(take(1));p.net.drop();});
  p.at('read',2,async()=>{
   await reprice(take(2));
   // Twenty seconds on the way: the app asks again after its fifteen, and the late answer is not used.
   const travel=p.net.travel;p.net.travel=way=>{if(way==='in'){p.net.travel=travel;return 20_000;}return travel(way);};
  });
  p.open();
  await p.pagesIn();
  assert.equal(p.count(1),2);assert.equal(p.count(2),2);
  await p.settles();
  p.app.kill();
 });

 await both('the catch-up lost, twice: it is asked again, and the pages stay on screen',async p=>{
  p.at('read',2,()=>reprice(take(0)));
  p.open();
  await p.pagesIn();
  const shown=p.app.catalogue().products.length;
  // Until it is answered the prices are said to wait for it, with the time of the pages, never a later one.
  const confirmed=p.clock.now(),said=new Set();
  p.at('read','delta',()=>p.net.drop());p.at('read','delta',()=>{said.add(p.app.state.unconfirmedAt);p.net.drop();});
  p.at('read','delta',()=>{said.add(p.app.state.unconfirmedAt);});
  await p.settles({deltas:3});
  assert.ok([...said].every(at=>at<=confirmed),`said: ${[...said]}, the pages came at ${confirmed}`);
  assert.equal(p.app.catalogue().products.length,shown);
  p.app.kill();
 });

 await both('the network lost before the catch-up, back 40 s later',async p=>{
  p.at('read',3,()=>reprice(take(0)));
  p.open();
  await p.pagesIn();
  p.net.lose();
  await p.clock.advance(40_000);
  assert.ok(p.app.offline(),'she is told');
  p.net.back();
  // The connection's return asks (0 to 5 s), and the lost catch-up its own next try.
  await p.settles({within:12_000,deltas:[1,2]});
  p.app.kill();
 });

 // The app closed at each boundary: what she opens again is right by itself, from what the phone kept.
 const boundaries=[
  ['after a page was read',p=>new Promise(done=>p.at('read',2,async()=>{await reprice(take(0));p.close();done();})),{full:2,deltas:1}],
  ['once the pages are in, before the copy is written',p=>new Promise(done=>{p.onWrite=n=>{if(n===1){p.close();done();}};}),{full:2,deltas:[1,2]}],
  ['in the middle of the copy',p=>new Promise(done=>{p.onWrite=n=>{if(n===30){p.close();done();}};}),{full:2,deltas:[1,2]}],
  ['once the copy is written, its manifest not yet',p=>new Promise(done=>{p.onWrite=(n,name)=>{if(name==='m'){p.close();done();}};}),{full:2,deltas:[1,2]}],
  ['while the catch-up is on its way',p=>new Promise(done=>p.at('read','delta',async()=>{p.close();done();})),{full:1,deltas:2}],
 ];
 for(const [name,closed,expected] of boundaries)await both(`closed ${name}, then opened again`,async p=>{
  p.at('read',1,()=>reprice(take(0)));
  const gone=closed(p);
  p.open();
  let over=false;void gone.then(()=>{over=true;});
  assert.ok(await p.clock.until(()=>over,120_000),'closed there');
  await reprice(take(1));
  await p.clock.advance(30_000);
  p.onWrite=null;p.hooks=[];p.prices=new Map();
  const calls=p.calls.length;
  p.open();
  assert.ok(await p.clock.until(()=>p.app.log.at(-1)?.ended&&!p.app.log.at(-1).error,120_000));
  await p.settles(expected);
  assert.ok(p.calls.length>calls);
  p.app.kill();
 });

 await both('left for two minutes in the middle of the download',async p=>{
  p.at('read',1,async()=>{await reprice(take(0));p.app.leave();});
  p.open();
  assert.ok(await p.clock.until(()=>p.count(1)>0,60_000));
  await p.clock.advance(120_000);
  await reprice(take(1));
  p.app.back();
  await p.pagesIn();
  await p.settles({full:[1,2],deltas:[1,2,3]});
  p.app.kill();
 });

 // Another account signs in on the same phone while the first one's pages are on their way: none of them, nor the
 // catch-up they would have asked for, reaches her.
 await t.test('another account signs in during the download, and during the catch-up',async()=>{
  for(const when of ['page','catch-up']){
   const p=phone('A1');
   p.at('read',when==='page'?1:'delta',async()=>{await reprice(take(0));p.role='B1';p.app.signIn('user-B1');});
   p.at('read',0,()=>reprice(take(0)));
   const problems=p.problems;
   p.open();
   assert.ok(await p.clock.until(()=>p.role==='B1',60_000));
   p.prices=new Map();problems.length=0;
   assert.ok(await p.clock.until(()=>p.app.held()&&!p.app.waiting()&&p.app.log.filter(r=>r.mode==='full').length>=(when==='page'?1:2),60_000),'her own pages');
   const mine=await fresh('B1');
   await p.clock.advance(CATCH_UP);
   assert.deepEqual(p.app.catalogue(),mine.catalog,when);
   assert.deepEqual(problems,[]);
   p.app.kill();
  }
 });

 // The time from the server's commit to the right price on screen, on a phone downloading for the first time. The
 // network's own time is a model: a round trip, and the answer's gzip size over the rate.
 const zlib=require('node:zlib');
 for(const [name,rtt,kbps] of [['a normal network',120,20_000],['a weak network (3G)',600,1_000]])await both(`the right price on ${name}`,async p=>{
  p.net.travel=(way,value)=>rtt/2+(way==='in'&&value?zlib.gzipSync(JSON.stringify(value)).length*8/kbps:0);
  let id=null,committed=0,price=0;
  p.at('read',0,async()=>{id=take(0);await reprice(id,1000);committed=p.clock.now();price=Number((await write('select price from products where id=$1',[id]))[0].price);});
  p.open();
  await p.pagesIn();
  const landed=p.clock.now(),was=p.app.catalogue().products.find(x=>x.id===id).price;
  assert.ok(await p.clock.until(()=>p.app.catalogue().products.find(x=>x.id===id).price>was,CATCH_UP));
  const right=p.clock.now();
  t.diagnostic(`${p.role}, ${name}: pages in ${landed-committed} ms after the commit, the right price ${right-landed} ms after them (${right-committed} ms after the commit)`);
  assert.ok(right-landed<=2*rtt+500,`${right-landed} ms`);
  await p.settles();
  p.app.kill();
 });

});
