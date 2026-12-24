// A first download, or a store-wide event, met by another store-wide event while its pages arrive.
//
// What follows several pages is then itself several pages, read one after the other from one cursor: a price changed on a
// page of it that had arrived is as late as one changed during the first download, and stayed old for fifteen minutes
// (review of 22 December 2026). Every complete answer of several pages is followed by one more ask, until one page answers.
//
// In every case, for a marketer and her supervisor (tests/support/first-download.cjs): the right catalogue by itself, within
// seconds of the pages; the prices said to wait for a confirmation as long as they are not right; the calls counted, spaced
// and ended, also while the server keeps answering `wait`; then nothing asked for ten minutes.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {firstDownload}=require('./support/first-download.cjs');
const {WAIT}=require('../apps/marketer/src/live/catalogueSync/sync.ts');

test('catalogue sync | a store-wide event meets the pages of a first download or of another event',{timeout:900_000},async t=>{
 // The phones have their own randomness. The machine's, held here at a value that puts an offer's end inside the pages of the
 // next ask, must not reach them: about one run in a hundred used to meet such a value, and counted one ask more.
 t.mock.method(Math,'random',()=>0.003);
 const {pages,take,reprice,write,both:run,hold,free}=await firstDownload(t);
 // A case that failed leaves its offer and its phone: the next one starts clean and says its own result.
 const both=(name,work)=>run(name,async p=>{
  try{await work(p);}finally{p.app?.kill();await free();await gone(p);}
 });
 const offer=p=>'00000000-0000-4000-8000-00000000990'+(p.role==='sup'?'1':'2');
 const start=(p,ends='null')=>write(`insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,ends_at,channels)
  values($1,'Store-wide event','discount','all','percent',4,99,true,now(),${ends},array['customer','personal'])`,[offer(p)]);
 const gone=p=>write('delete from product_offers where id=$1',[offer(p)]);
 /** The end of a case: right by itself, and nothing on screen was said final while it was not. */
 const ends=async(p,options)=>{
  await p.settles(options);
  assert.ok(p.honest,p.role+': the prices were said final before they were right');
  p.app.kill();
 };
 const raised=(p,page=0)=>()=>reprice(take(page),1000);

 await both('a store-wide offer starts during the download, then a price changes on a page of its catch-up already read',async p=>{
  p.falls=500;
  p.at('read',1,()=>start(p));
  p.at('read','ask 1 page 0',raised(p));
  p.at('read','ask 1 page 2',raised(p,1));
  p.open();await p.pagesIn();
  // The offer's pages, then the two prices.
  await ends(p,{asks:2});
  assert.deepEqual(p.asks.map(a=>a.pages),[pages,1]);
 });

 await both('the same, the ask that follows lost on the network twice',async p=>{
  p.falls=500;
  p.at('read',1,()=>start(p));
  p.at('read','ask 1 page 0',raised(p));
  const said=[];
  const lost=()=>{said.push(p.app.state.unconfirmedAt);p.net.drop();};
  p.at('read','ask 2 page 0',lost);p.at('read','ask 3 page 0',lost);p.at('read','ask 4 page 0',()=>{said.push(p.app.state.unconfirmedAt);});
  p.open();await p.pagesIn();
  const landed=p.clock.now();
  await ends(p,{asks:4,within:8_000});
  assert.equal(said.length,3);
  assert.ok(said.every(at=>at!==undefined&&at<=landed+5_000),`the last confirmation, never the time of a lost try: ${said}`);
 });

 const finishes={
  'is cancelled':{start:p=>start(p),finish:p=>write('update product_offers set active=false where id=$1',[offer(p)])},
  'ends at its own time':{start:p=>start(p,"now()+interval '1500 milliseconds'"),finish:()=>new Promise(done=>setTimeout(done,1_700))},
 };
 for(const [name,by] of Object.entries(finishes))await both(`an offer ${name} while its pages arrive, then a price changes on a page of the catch-up already read`,async p=>{
  p.falls=500;
  p.open();await p.pagesIn();await p.settles({deltas:[1,2],rest:5*60_000});
  const quiet=p.asks.length;p.calls.length=0;p.prices=new Map();
  await by.start(p);
  p.at('read',`ask ${quiet+1} page 1`,()=>by.finish(p));
  p.at('read',`ask ${quiet+2} page 0`,raised(p));
  p.app.notify();
  assert.ok(await p.clock.until(()=>p.asks.length>quiet&&p.app.log.at(-1)?.ended&&p.asks[quiet].pages===pages,30_000),'the pages of the offer');
  await ends(p,{full:0,asks:quiet+3,rest:5*60_000});
  assert.deepEqual(p.asks.slice(quiet).map(a=>a.pages),[pages,pages,1]);
 });

 await both('store-wide events that follow one another: one ask each, further and further apart, and one more',async p=>{
  p.falls=500;
  const EVENTS=6;
  p.at('read',1,()=>start(p));
  for(let i=1;i<EVENTS;i++)p.at('read',`ask ${i} page 1`,()=>write('update product_offers set discount_value=$2 where id=$1',[offer(p),4+i]));
  p.at('read',`ask ${EVENTS} page 0`,raised(p));
  p.open();await p.pagesIn();
  await ends(p,{asks:EVENTS+1,within:60_000});
  assert.deepEqual(p.asks.map(a=>a.pages),[...Array(EVENTS).fill(pages),1]);
  // From the third on, the end of one to the start of the next: never at once.
  const runs=p.app.log.filter(r=>r.mode==='delta'),gaps=runs.slice(1).map((r,i)=>r.started-runs[i].ended);
  assert.ok(gaps[0]<100,`the second at once: ${gaps}`);
  assert.ok(gaps.slice(1).every(ms=>ms>=WAIT.min)&&gaps.at(-1)>gaps[1],`spaced: ${gaps}`);
 });

 await both('the server keeps answering wait: the asks keep its pace, stop with the budget, and the next event brings the rest',async p=>{
  p.falls=500;
  p.at('read',pages-1,async()=>{await start(p);await hold();});
  p.open();await p.pagesIn();
  const from=p.clock.now();
  await p.clock.advance(60_000);
  const minute=p.asks.length;
  assert.ok(minute>5&&minute<=60_000/WAIT.min,`${minute} asks in a minute`);
  assert.ok(p.asks.every(a=>a.pages===1&&a.modes[0]==='wait'),'every one is told to wait');
  // A price meanwhile is in the next answer; the event's own are not, and all of them are said to wait.
  const id=take(2);await reprice(id,1000);
  assert.ok(await p.clock.until(()=>p.app.catalogue().products.find(x=>x.id===id).price>900,WAIT.max+1_000));
  assert.ok(p.app.state.unconfirmedAt<=from);
  // The budget is of the waiting between the asks: the time the answers take comes on top of it.
  await p.clock.advance(1.5*WAIT.budget);
  const spent=p.asks.length;
  assert.ok(spent<=WAIT.budget/WAIT.min,`${spent} asks in all`);
  await p.clock.advance(2*60_000);
  assert.equal(p.asks.length,spent,'the budget is spent: no ask without an event');
  assert.ok(p.app.state.unconfirmedAt<=from,'and still said to wait');
  await free();
  p.at('read',`ask ${spent+1} page 0`,raised(p));
  p.app.notify();
  await ends(p,{within:10_000,asks:spent+2,rest:2*60_000});
 });
});
