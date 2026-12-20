/* Model test of the captain order list kept by the live controller (review 2 of claude/perf-captain-realtime, finding
   13). A simulated server writes random orders for captains A and B for two hours (new, changed, reassigned, closed),
   commits each write up to 3 s after its clock time, loses 30 % of the signals and fails 20 % of the reads. The app is
   the real controller (captain-live.js) with the shared order-lane helpers both captain apps use (ordersPlan,
   ordersMerge). Thirty-one minutes after the last write, A's open orders must equal what working_orders would return,
   revision for revision. Red first: the helpers do not exist yet (each app had its own copy, and they computed stale
   rows from the changed rows only). */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {live,fakeClock,baseDigest}=require('./captain-live-harness.cjs');

const rng=seed=>()=>{seed=(seed*1664525+1013904223)>>>0;return seed/2**32;};
const CLOSED=new Set(['delivered','returned','cancelled']);
const closed=status=>CLOSED.has(status);

function server(clock){
 // Every version of every order, each visible from its commit time.
 const versions=new Map();
 const visible=id=>{const all=versions.get(id)||[];let v=null;for(const x of all)if(x.visibleAt<=clock.now())v=x;return v;};
 const mine=cap=>[...versions.keys()].map(visible).filter(v=>v&&v.cap===cap);
 const iso=ms=>new Date(Date.parse('2026-12-19T08:00:00Z')+ms).toISOString();
 return {
  write(id,change,delay){
   const before=(versions.get(id)||[]).at(-1);
   const v={id,cap:'A',status:'assigned',rev:0,...before,...change,at:clock.now(),visibleAt:clock.now()+delay};
   v.rev=(before?.rev??0)+1;
   if(!versions.has(id))versions.set(id,[]);
   versions.get(id).push(v);
   return {before,after:v};
  },
  digest(cap){
   const rows=mine(cap),open=rows.filter(r=>!closed(r.status));
   const last=rows.reduce((m,r)=>Math.max(m,r.at),-1);
   return {...baseDigest(),orders:{open:open.length,rev:open.reduce((n,r)=>n+r.rev,0),last:last<0?null:iso(last)}};
  },
  since(cap,since){
   const from=since?Date.parse(since)-Date.parse(iso(0)):-Infinity;
   const rows=mine(cap).filter(r=>r.at>from).sort((a,b)=>a.at-b.at||(a.id<b.id?-1:1));
   return {rows:rows.slice(0,100).map(r=>({id:r.id,revision:r.rev,at:iso(r.at)})),more:rows.length>100,
    open:mine(cap).filter(r=>!closed(r.status)).map(r=>({id:r.id,revision:r.rev}))};
  },
  row(cap,id){const v=visible(id);return v&&v.cap===cap?{id:v.id,status:v.status,tracking_revision:v.rev}:null;},
  working(cap){return mine(cap).map(v=>({id:v.id,status:v.status,tracking_revision:v.rev}));},
 };
}

async function run(seed){
 const random=rng(seed);
 const clock=fakeClock();clock.random=random;
 const db=server(clock);
 let channel=null,list=[];
 const fail=()=>{if(random()<0.2)throw Error('offline');};
 const transport={join(topic,handlers){channel={topic,handlers,open:true};return channel;},leave(c){c.open=false;}};
 const reads={async digest(){fail();return db.digest('A');}};
 const apply={
  async signal(kind,id){fail();if(kind==='order')list=live.ordersMerge(list,[id],[db.row('A',id)],null,{closed});},
  async lanes(lanes,ctx){
   if(!lanes.includes('orders'))return;
   fail();
   const delta=db.since('A',ctx.from.orders);
   const plan=live.ordersPlan(list,delta);
   if(plan.full){list=db.working('A');return;}
   fail();
   list=live.ordersMerge(list,plan.stale,plan.stale.map(id=>db.row('A',id)),delta.open,{closed});
  },
  async full(){list=db.working('A');},
 };
 const controller=live.createController({clock,transport,reads,apply});
 const ids=[];
 const write=(id,change)=>{
  const {before,after}=db.write(id,change,Math.floor(random()*3000));
  // The signals of a write leave at its commit, to its captain and to the one it left; 30 % are lost.
  for(const cap of new Set([after.cap,before?.cap].filter(Boolean)))
   if(cap==='A'&&random()>=0.3)clock.setTimeout(()=>{if(channel?.open)channel.handlers.signal({kind:'order',id,revision:after.rev});},after.visibleAt-clock.now()+100);
 };
 for(let i=0;i<6;i++){const id='o'+i;ids.push(id);write(id,{cap:i%2?'B':'A'});}
 await clock.advance(5000);
 list=db.working('A');controller.loaded(clock.now());
 controller.start('A');channel.handlers.status('SUBSCRIBED');
 for(let t=0;t<2*60*60_000;){
  const step=1000+Math.floor(random()*60_000);t+=step;await clock.advance(step);
  const r=random();
  if(r<0.25){const id='o'+ids.length;ids.push(id);write(id,{cap:random()<0.6?'A':'B'});}
  else{
   const id=ids[Math.floor(random()*ids.length)];
   if(r<0.55)write(id,{note:'n'+t});
   else if(r<0.7)write(id,{cap:random()<0.5?'A':'B'});
   else if(r<0.85)write(id,{status:'delivered'});
   else write(id,{status:'in_delivery'});
  }
  // Now and then the channel errors and comes back.
  if(random()<0.01&&channel?.open){channel.handlers.status('CHANNEL_ERROR');await clock.advance(3000);if(channel?.open)channel.handlers.status('SUBSCRIBED');}
 }
 await clock.advance(31*60_000);
 controller.stop();
 const want=new Map(db.working('A').filter(o=>!closed(o.status)).map(o=>[o.id,o.tracking_revision]));
 const have=new Map(list.filter(o=>!closed(o.status)).map(o=>[o.id,o.tracking_revision]));
 return {want,have};
}

test('the order list converges on working_orders after random writes, lost signals, failed reads and late commits',async()=>{
 for(let seed=1;seed<=40;seed++){
  const {want,have}=await run(seed);
  assert.deepEqual([...have].sort(),[...want].sort(),'seed '+seed);
 }
});
