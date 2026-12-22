/* The captain's live transport (captain-live.js createTransport, used by both captain apps) over a fake supabase-js
   client with the semantics of realtime-js 2.119.2, driven by the real controller (PR #515, the 11 s live delay):
   - connect() does nothing while the socket is closing, and disconnect() resolves only once it has closed;
   - a channel subscribed meanwhile sits in the send buffer and answers TIMED_OUT after the 10 s join timeout;
   - after a TIMED_OUT the library rejoins only on an open socket: it never reopens a closed one by itself;
   - client.channel(topic) returns the channel still on that topic, even one that is being removed.
   The flaky network (rapid offline/online inside the close) and the quick return from the background must reach
   SUBSCRIBED with no TIMED_OUT and carry live signals again, and a TIMED_OUT that does happen must not leave the captain
   without live signals until his next trip to the background. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {live,fakeClock,baseDigest}=require('./captain-live-harness.cjs');

const CONNECT_MS=40,JOIN_MS=30,LEAVE_MS=5,CLOSE_MS=3300,TIMEOUT_MS=10_000,REJOIN_MS=1000;

function fakeSupabase(clock){
 const sock={state:'closed',buffer:[],opened:0};
 const server={joins:0,answer:true};
 const statuses=[];
 let channels=[];
 function open(){
  if(sock.state!=='connecting')return;
  sock.state='open';
  for(const send of sock.buffer.splice(0))send();
  // Phoenix rejoins every errored channel when its socket opens.
  for(const ch of channels)if(ch.state==='errored')join(ch);
 }
 const realtime={
  connect(){
   if(sock.state==='connecting'||sock.state==='closing'||sock.state==='open')return;
   sock.state='connecting';sock.opened++;
   clock.setTimeout(open,CONNECT_MS);
  },
  isConnected:()=>sock.state==='open',
  async setAuth(){},
  disconnect(){
   if(sock.state==='closing'||sock.state==='closed')return Promise.resolve('ok');
   sock.state='closing';
   return new Promise(resolve=>clock.setTimeout(()=>{sock.state='closed';resolve('ok');},CLOSE_MS));
  },
 };
 function report(ch,status){statuses.push({topic:ch.topic,status,at:clock.now()});ch.callback?.(status);}
 function join(ch){
  ch.state='joining';
  const ref=++ch.ref;
  const send=()=>{
   if(ch.ref!==ref||ch.state!=='joining')return;
   server.joins++;
   if(!server.answer)return;
   clock.setTimeout(()=>{
    if(ch.ref!==ref||ch.state!=='joining'||sock.state!=='open')return;
    ch.state='joined';clock.clearTimeout(ch.timer);report(ch,'SUBSCRIBED');
   },JOIN_MS);
  };
  if(sock.state==='open')send();else sock.buffer.push(send);
  clock.clearTimeout(ch.timer);
  ch.timer=clock.setTimeout(()=>{
   if(ch.ref!==ref||ch.state!=='joining')return;
   ch.state='errored';report(ch,'TIMED_OUT');
   if(sock.state==='open')clock.setTimeout(()=>{if(ch.state==='errored'&&sock.state==='open')join(ch);},REJOIN_MS);
  },TIMEOUT_MS);
 }
 const client={
  channel(topic,params){
   const t='realtime:'+topic,exists=channels.find(c=>c.topic===t);
   if(exists)return exists;
   const ch={topic:t,params,state:'closed',ref:0,timer:null,callback:null,bindings:[],
    on(type,filter,cb){ch.bindings.push({type,filter,cb});return ch;},
    subscribe(cb){
     if(sock.state!=='open')realtime.connect();
     if(ch.state==='closed'){ch.callback=cb;join(ch);}
     return ch;
    }};
   channels.push(ch);
   return ch;
  },
  removeChannel(ch){
   ch.state='leaving';ch.ref++;clock.clearTimeout(ch.timer);
   const close=()=>{ch.state='closed';channels=channels.filter(c=>c!==ch);ch.callback?.('CLOSED');};
   if(sock.state!=='open'){close();return Promise.resolve('ok');}
   return new Promise(resolve=>clock.setTimeout(()=>{close();resolve('ok');},LEAVE_MS));
  },
  getChannels:()=>channels,
  realtime,
 };
 // The server's Broadcast of one change to every channel joined on the topic.
 const broadcast=(topic,payload)=>{
  let n=0;
  if(sock.state!=='open')return n;
  for(const ch of channels){
   if(ch.topic!=='realtime:'+topic||ch.state!=='joined')continue;
   for(const b of ch.bindings)if(b.type==='broadcast'&&b.filter.event==='changed'){b.cb({payload});n++;}
  }
  return n;
 };
 return {client,sock,server,statuses,broadcast,channels:()=>channels};
}

function rig(){
 const clock=fakeClock(),fake=fakeSupabase(clock),states=[],digests=[],signals=[];
 const controller=live.createController({
  clock,
  transport:live.createTransport(fake.client),
  reads:{async digest(){digests.push(clock.now());return baseDigest();}},
  apply:{async signal(kind,id,revision){signals.push({kind,id,revision,at:clock.now()});},async lanes(){},async full(){},loadedAt:()=>0},
  onState:s=>states.push({s,at:clock.now()}),
 });
 const state=()=>controller.status().state;
 // Steps the clock until the controller is live (null after maxMs).
 const liveWithin=async maxMs=>{
  const start=clock.now();
  while(state()!=='live'){if(clock.now()-start>=maxMs)return null;await clock.advance(10);}
  return clock.now()-start;
 };
 // A change after the rejoin reaches the app through the channel (debounced 250 ms), not through the digest.
 const signalArrives=async id=>{
  const sent=fake.broadcast('captain:A',{kind:'order',id,revision:1});
  await clock.advance(1100);
  return sent>0&&signals.some(x=>x.id===id);
 };
 return {clock,fake,controller,states,digests,signals,state,liveWithin,signalArrives};
}

function seeded(seed){
 let a=seed>>>0;
 return ()=>{a=(a+0x6d2b79f5)>>>0;let t=a;t=Math.imul(t^(t>>>15),t|1);t^=t+Math.imul(t^(t>>>7),t|61);return ((t^(t>>>14))>>>0)/4294967296;};
}

async function started(){
 const r=rig();
 r.controller.start('A');
 assert.notEqual(await r.liveWithin(2000),null,'the first join is live');
 return r;
}

test('flaky network: 20 rapid offline/online cycles inside the socket close all rejoin live with no TIMED_OUT',async()=>{
 const r=await started();
 const offsets=seeded(20261221);
 const took=[];
 for(let cycle=0;cycle<20;cycle++){
  // Seeded points across the close window, from before the leave is answered to just before the socket has closed.
  const offset=Math.floor(offsets()*(LEAVE_MS+CLOSE_MS-10));
  r.controller.online(false);
  await r.clock.advance(offset);
  r.controller.online(true);
  const ms=await r.liveWithin(CLOSE_MS+2000);
  assert.notEqual(ms,null,`cycle ${cycle} (offline ${offset} ms) is live again within the close plus 2 s (state ${r.state()})`);
  took.push(ms);
  assert.ok(await r.signalArrives('c'+cycle),`cycle ${cycle}: a live signal arrives after the rejoin`);
  assert.equal(r.fake.channels().length,1,`cycle ${cycle}: exactly one channel is open`);
  assert.equal(r.fake.sock.state,'open',`cycle ${cycle}: the socket is open`);
 }
 assert.deepEqual(r.fake.statuses.filter(x=>x.status!=='SUBSCRIBED').map(x=>x.status),[],'no TIMED_OUT, CHANNEL_ERROR or CLOSED reached the captain');
 assert.ok(Math.max(...took)<=CLOSE_MS+500,`every rejoin is live within the close plus 0.5 s (max ${Math.max(...took)} ms)`);
});

for(const delay of [0,100,1000,3000]){
 test(`a quick return from the background ${delay} ms into the close is live again with no TIMED_OUT`,async()=>{
  const r=await started();
  r.controller.foreground(false);
  await r.clock.advance(LEAVE_MS+delay);
  r.controller.foreground(true);
  const ms=await r.liveWithin(CLOSE_MS+2000);
  assert.notEqual(ms,null,`live again (state ${r.state()}, statuses ${r.fake.statuses.map(x=>x.status)})`);
  assert.ok(ms<=CLOSE_MS-delay+500,`live within the rest of the close plus 0.5 s (took ${ms} ms)`);
  assert.deepEqual(r.fake.statuses.filter(x=>x.status!=='SUBSCRIBED').map(x=>x.status),[]);
  assert.ok(await r.signalArrives('b'+delay),'a live signal arrives after the return');
 });
}

test('a return before the leave is answered rejoins on a fresh channel, never the one being removed',async()=>{
 const r=await started();
 r.controller.foreground(false);
 r.controller.foreground(true);
 assert.notEqual(await r.liveWithin(2000),null,`live again (state ${r.state()})`);
 assert.ok(await r.signalArrives('same-tick'),'a live signal arrives');
});

test('a TIMED_OUT on a dead socket is recovered at once by the controller, and the fallback poll keeps running',async()=>{
 const r=await started();
 // A close the transport did not start (the library's own deferred disconnect, another client call): the join made
 // inside it times out after 10 s and realtime-js leaves the socket closed.
 r.controller.online(false);
 await r.clock.advance(LEAVE_MS+CLOSE_MS+100);
 r.fake.client.realtime.connect();
 await r.clock.advance(CONNECT_MS+10);
 void r.fake.client.realtime.disconnect();
 await r.clock.advance(100);
 const from=r.clock.now();
 r.controller.online(true);
 await r.clock.advance(TIMEOUT_MS+10);
 assert.deepEqual(r.fake.statuses.slice(-1).map(x=>x.status),['TIMED_OUT'],'the join inside the foreign close timed out');
 assert.equal(r.state(),'fallback');
 assert.equal(r.fake.channels().length,0,'the timed-out channel is released at once, not after three errors');
 const ms=await r.liveWithin(10_000);
 assert.notEqual(ms,null,`rejoined live after a short back-off (state ${r.state()})`);
 assert.ok(await r.signalArrives('after-timeout'),'live signals resume');
 const polls=r.digests.filter(at=>at>=from);
 assert.ok(polls.length>=1,'the digest was polled while the channel was down');
});

test('while joins keep timing out the controller keeps polling the digest at the fallback period',async()=>{
 const r=await started();
 r.fake.server.answer=false;
 r.controller.online(false);
 await r.clock.advance(LEAVE_MS+CLOSE_MS+100);
 const from=r.clock.now();
 r.controller.online(true);
 await r.clock.advance(120_000);
 const polls=[from,...r.digests.filter(at=>at>from)];
 const gaps=polls.slice(1).map((at,i)=>at-polls[i]);
 assert.ok(polls.length>=6,`polled ${polls.length - 1} times in two minutes`);
 assert.ok(Math.max(...gaps)<=20_000,`never more than 20 s between digests (gaps ${gaps})`);
 assert.ok(r.fake.statuses.filter(x=>x.status==='TIMED_OUT').length>=2,'the joins did time out');
 r.fake.server.answer=true;
 assert.notEqual(await r.liveWithin(5*60_000),null,'live again once the server answers');
 assert.ok(await r.signalArrives('server-back'),'live signals resume');
});

// The contract both captain apps relied on when each had its own copy (tests/captain-live-web-wiring.test.cjs and
// apps/captain/tests/live-wiring.test.ts checked their sources): private Broadcast only, no subscribe for a channel left
// before setAuth() answered, and no socket (no 25 s heartbeat) once the app is in the background.
test('the captain joins only his private Broadcast topic',async()=>{
 const r=await started();
 const [ch]=r.fake.channels();
 assert.equal(ch.topic,'realtime:captain:A');
 // JSON: the objects come from captain-live.js's own realm (the vm context the harness loads it in).
 assert.equal(JSON.stringify(ch.params),'{"config":{"private":true}}');
 assert.equal(JSON.stringify(ch.bindings.map(b=>[b.type,b.filter])),'[["broadcast",{"event":"changed"}]]');
});

test('a channel left before setAuth() answers is never subscribed and opens no socket',async()=>{
 const clock=fakeClock(),fake=fakeSupabase(clock);
 let auth;fake.client.realtime.setAuth=()=>new Promise(resolve=>{auth=resolve;});
 const transport=live.createTransport(fake.client);
 const handle=transport.join('captain:A',{status(){assert.fail('no status');},signal(){}});
 await clock.flush();
 transport.leave(handle);
 auth();
 await clock.advance(20_000);
 assert.equal(fake.sock.opened,0,'the socket was never opened');
 assert.equal(fake.server.joins,0);
 assert.equal(fake.channels().length,0);
});

test('the background closes the socket once no channel is left',async()=>{
 const r=await started();
 r.controller.foreground(false);
 await r.clock.advance(LEAVE_MS+CLOSE_MS+10);
 assert.equal(r.fake.channels().length,0);
 assert.equal(r.fake.sock.state,'closed','no heartbeat in the background');
 assert.equal(r.state(),'paused');
});
