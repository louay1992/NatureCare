/* Captain live controller (docs/captain-realtime-performance.ar.md). One framework-free state machine shared by the
   native captain app (apps/captain/src/services/useCaptain.ts) and the web captain app (captain-app.js). The pieces it
   shares with the other apps' rooms (refusal test, back-off, signal debounce, missing-function test) come from
   live-core.js: required next to it in the apps, loaded first as the NatureCareLive global in the browser. */
(function(root,factory){
 const core=(typeof require==='function'?require('./live-core.js'):null)||root.NatureCareLive;
 const api=factory(core);
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.CaptainLive=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(core){
 'use strict';
 const SECOND=1000,MINUTE=60*SECOND;
 // The owner's foreground safety check while the private channel is live (decision 2026-12-19).
 const SAFETY_MS=15*MINUTE;
 // Above this many rows of one kind in one batch, the lane is read once instead of row by row (as the server does).
 const LANE_BOUND=10;
 const LOAD_MARGIN_MS=2*MINUTE;
 const MAX_JITTER_MS=30*SECOND;
 // How long his own write waits for its signal before reading the row anyway.
 const EXPECT_MS=5*SECOND;
 const REFUSED_BACKOFF_MS=core.REFUSED_BACKOFF_MS;
 const REJOIN_MS=5*SECOND,REJOIN_MAX_MS=5*MINUTE;
 const JOIN_GRACE_MS=3*SECOND,JOIN_SPREAD_MS=2*SECOND;
 const MAX_ERRORS=3;
 const AUDIT={};
 const READ_TIMEOUT_MS=15*SECOND;
 // Shortest Express acceptance window (express_policy.reply >= 1 minute) when the server names none.
 const DEFAULT_WINDOW_S=60;
 // The captain keeps at least this long to press «قبول» after the offer reaches him.
 const RESERVE_S=20;
 // During an Express shift the safety check also covers a socket that died silently (heartbeat 25 s, noticed after up
 // to two beats) or a dropped broadcast: min(15 min, max(20 s, (W - 20 s) / 2)).
 const expressSafetyMs=windowS=>{
  const w=Number(windowS)>0?Number(windowS):DEFAULT_WINDOW_S;
  return Math.min(SAFETY_MS,Math.max(20*SECOND,Math.floor((w-RESERVE_S)/2)*SECOND));
 };
 // While the channel is not live: clamp(floor((W - 20 s) / 2), 10 s, 20 s). 20 s keeps today's latency for ordinary
 // orders; with the digest and the Express read each answered within the 8 s statement timeout, a 60 s offer reaches
 // the captain after at most 20 + 8 + 8 = 36 s, leaving 24 s (tests/captain-live-express.test.cjs).
 const fallbackMs=windowS=>{
  const w=Number(windowS)>0?Number(windowS):DEFAULT_WINDOW_S;
  return Math.min(20,Math.max(10,Math.floor((w-RESERVE_S)/2)))*SECOND;
 };
 /* deps:
    clock     {now, setTimeout, clearTimeout, random}
    transport {join(topic, {status(state, error), signal(payload)}) -> handle, leave(handle)}: a private channel
    reads     {digest() -> Promise<digest>}: public.captain_live_digest()
    apply     {signal(kind, id, revision), signals?(kind, ids), lanes(list, context), full(), revision?(kind, id), loadedAt?()}
    onState   optional, called with the new state name */
 // PostgREST answers PGRST202 for a function it does not know; a plain 404 means the same.
 const isMissing=e=>core.isMissing(e,'captain_live_digest');
 /* The order lane, shared by both captain apps so they cannot drift apart (tests/captain-live-model.test.cjs).
    ordersPlan: from public.captain_orders_since(), the ids to read by id (newer than the app holds, from the changed
    rows and from the open orders alike), or full:true when the delta overflows (more rows, or above ten to read).
    ordersMerge: the list with each read row in place (null: gone from him), then, when the open set is given, every
    open order that left it and was not just read dropped (reassigned), and closed orders kept to the newest 200. */
 function ordersPlan(list,delta){
  const have=new Map((list||[]).map(o=>[o.id,o.tracking_revision??-1]));
  const want=new Map();
  for(const r of [...(delta?.rows||[]),...(delta?.open||[])])
   if((have.get(r.id)??-1)<Number(r.revision))want.set(r.id,Math.max(want.get(r.id)??-1,Number(r.revision)));
  const stale=[...want.keys()];
  return {full:!!delta?.more||stale.length>LANE_BOUND,stale};
 }
 const HISTORY=200;
 function ordersMerge(list,stale,rows,open,{closed,history=HISTORY}){
  let orders=list||[];
  stale.forEach((id,i)=>{
   const at=orders.findIndex(o=>o.id===id),row=rows[i];
   if(!row)orders=at<0?orders:orders.filter(o=>o.id!==id);
   else orders=at<0?[row,...orders]:orders.map((o,j)=>j===at?row:o);
  });
  if(open){
   const still=new Set(open.map(o=>o.id)),read=new Set(stale);
   orders=orders.filter(o=>closed(o.status)||still.has(o.id)||read.has(o.id));
  }
  let kept=0;
  return orders.filter(o=>!closed(o.status)||kept++<history);
 }
 /* The captain's private channel over a supabase-js client, shared by both captain apps (the transport createController
    takes): every channel is private Broadcast, joined with the signed-in token (realtime.messages policies,
    20261220090000), and the socket closes once no channel is left, so a hidden app sends no 25 s heartbeat.
    realtime-js 2.119.2 skips connect() while its socket is closing and rejoins a timed-out channel only on an open
    socket, so a join made inside that close sat in the send buffer until its 10 s timeout and then stayed off (PR #515):
    a join waits for the close this transport started, and for the removal of the topic's previous channel, since
    client.channel(topic) returns the channel still on that topic even while it is being removed. */
 function createTransport(client,{event='changed'}={}){
  // The handles the controller holds: the socket closes only once none is held and no channel is left.
  const held=new Set();
  // The removal of each topic's last channel, until it finishes.
  const gone=new Map();
  // The socket close this transport started, until it finishes. A second disconnect() is answered at once while the
  // first close runs, so the wait covers both.
  let closing=null;
  const closeSocket=()=>{
   const closed=Promise.all([closing,Promise.resolve().then(()=>client.realtime?.disconnect?.()).catch(()=>{})])
    .then(()=>{if(closing===closed)closing=null;});
   closing=closed;
  };
  return {
   join(topic,handlers){
    const handle={topic,channel:null,left:false};
    held.add(handle);
    // A handle left before setAuth() answered (a quick trip to the background) is never subscribed, since subscribe()
    // would reopen the socket for a channel nobody follows; nor does it hear its channel's last statuses.
    Promise.resolve(gone.get(topic)).then(()=>closing).then(()=>{
     if(handle.left)return;
     const channel=handle.channel=client.channel(topic,{config:{private:true}});
     channel.on('broadcast',{event},message=>{if(!handle.left)handlers.signal(message?.payload);});
     return Promise.resolve().then(()=>client.realtime?.setAuth?.()).catch(()=>{}).then(()=>{
      if(!handle.left)channel.subscribe((status,error)=>{if(!handle.left)handlers.status(status,error);});
     });
    }).catch(()=>{});
    return handle;
   },
   leave(handle){
    if(!handle||handle.left)return;
    handle.left=true;held.delete(handle);
    const channel=handle.channel,topic=handle.topic;
    if(!channel)return;
    // removeChannel also stops the library's own rejoin timer.
    const removed=Promise.resolve().then(()=>client.removeChannel?.(channel)).catch(()=>{}).then(()=>{
     if(gone.get(topic)===removed)gone.delete(topic);
     if(!held.size&&!(client.getChannels?.()||[]).length)closeSocket();
    });
    gone.set(topic,removed);
   },
  };
 }
 function createController({clock,transport,reads,apply,onState}){
  let captain=null,state='off',handle=null,timer=null,last=null,checking=null,retry=false,again=false,checkToken=null,subscribed=false,epoch=0,lastEpoch=-1,heard=new Set(),revisionOf=apply.revision||null,loadedAt=0,front=true,online=true,dueAt=0,rejoinTimer=null,attempts=0,errors=0;
  // Signals waiting for their read, keyed kind:id (latest revision wins), and the debounce timers.
  const queue=new Map(),expected=new Map(),dirty=new Set();let flushTimer=null,firstQueued=0;
  const set=next=>{if(state!==next){state=next;onState?.(next);}};
  const stopTimer=()=>{if(timer!==null){clock.clearTimeout(timer);timer=null;}};
  // The Express acceptance window that applies now (seconds), or null outside an Express shift.
  const expressWindow=()=>{
   const x=last?.express;
   return x?.shift_until&&Date.parse(x.shift_until)>clock.now()?(Number(x.reply_s)>0?Number(x.reply_s):DEFAULT_WINDOW_S):null;
  };
  // A failed read is tried again within one fallback period instead of waiting for the next safety check.
  const retryMs=()=>Math.min(period()??Infinity,fallbackMs(expressWindow()??DEFAULT_WINDOW_S));
  const period=()=>{
   const w=expressWindow();
   if(state==='live')return w===null?SAFETY_MS:expressSafetyMs(w);
   // Joining (the app just started or came back) polls like the fallback until the channel answers, so a join that
   // hangs while Realtime is down never holds the data back.
   if(state==='fallback'||state==='joining')return fallbackMs(w??DEFAULT_WINDOW_S);
   return null;
  };
  // earlier: keep a check that is already due sooner (a state change never pushes the next check later, so the gap
  // between two checks never exceeds the period that applied when the first one ran).
  // While polling (fallback, joining) each period is shortened by up to 20 %, so captains cut off together drift apart;
  // never lengthened, so the Express bound below still holds.
  const nextDelay=()=>{const p=period();return p!==null&&state!=='live'?Math.round(p*(0.8+0.2*clock.random())):p;};
  const schedule=(delay=nextDelay(),earlier=false)=>{
   if(earlier&&timer!==null&&dueAt-clock.now()<=delay)return;
   stopTimer();
   if(delay!==null&&(state==='live'||state==='fallback'||state==='joining')){dueAt=clock.now()+delay;timer=clock.setTimeout(()=>{timer=null;void check(AUDIT);},delay);}
  };
  async function check(mode){
   if(!captain||state==='paused'||state==='legacy'||state==='off')return;
   // A check asked for while one runs is run again after it: its digest may predate the change that asked.
   if(checking){again=true;return checking;}
   // The captain this check is for: an answer that comes back after the account changed is dropped.
   const who=captain,token={};checkToken=token;
   // Only a scheduled check audits the channel (an own action's check races its own signal), and only against a digest
   // read in this same subscription.
   const startEpoch=epoch,audit=mode===AUDIT&&state==='live'&&subscribed&&lastEpoch===epoch;
   checking=(async()=>{
    try{
     // A digest that never answers must not stop every later check.
     let expire=null;
     const next=await Promise.race([reads.digest(),new Promise((_,reject)=>{expire=clock.setTimeout(()=>reject(Error('digest timeout')),READ_TIMEOUT_MS);})])
      .finally(()=>clock.clearTimeout(expire));
     if(captain!==who||checkToken!==token)return;
     if(!next||next.allowed!==true){last=null;await apply.full();return;}
     // The lanes signalled since the previous digest answered (a signal that comes after this answer counts next time).
     const heardNow=heard;heard=new Set();
     const prev=last,changed=[];
     // Lanes whose read failed since the last check are read again whatever the digest says.
     const owed=new Set(dirty);dirty.clear();
     for(const lane of LANES){
      if(owed.has(lane)){changed.push(lane);continue;}
      if(prev){if(JSON.stringify(prev[lane])!==JSON.stringify(next[lane]))changed.push(lane);}
      // Without a known load time the first digest is only the baseline.
      else if(loadedFloor()&&(!(lane in DATED)||newerThanLoad(next[lane]?.last)))changed.push(lane);
     }
     // The lanes are read from the digest that was applied (prev), then the new one becomes the baseline, except for a
     // lane whose read failed: it keeps its old fingerprint and cursor, so the retry reads the same change again.
     // A lane that moved forward with no signal of its kind: the channel says SUBSCRIBED but the server's broadcasts are
     // not arriving (realtime.send() only warns when its insert is refused). Poll at the fallback period, channel kept,
     // until a signal proves it again.
     if(audit&&prev&&epoch===startEpoch&&changed.some(lane=>!owed.has(lane)&&movedForward(lane,prev,next)&&!EXPLAINS[lane].some(k=>heardNow.has(k))))distrust();
     const failed=changed.length?await readLanes(changed,next):[];
     if(captain!==who||checkToken!==token)return;
     const base={...next};
     for(const lane of failed){if(prev&&lane in prev)base[lane]=prev[lane];else delete base[lane];}
     last=base;lastEpoch=startEpoch;
     if(failed.length)retry=true;
    }catch(e){
     // A server without the digest (before 20261220090000, or after its rollback): today's behaviour, owned by the app.
     if(isMissing(e)){quiet();set('legacy');return;}
     // Offline or a slow server: tried again within one fallback period (a lost digest must not cost 15 minutes).
     retry=true;
    }
    finally{
     // stop() already let go of this check: it must not touch the next captain's state.
     if(checkToken!==token)return;
     checking=null;
     // A failed read is tried again within one fallback period instead of waiting for the next safety check.
     if(retry||dirty.size){retry=false;schedule(retryMs());}
     else schedule();
     if(again){again=false;void check();}
    }
   })();
   return checking;
  }
  // Which signals account for a lane's change (an Express step moves the order too, and the reverse).
  const EXPLAINS={orders:['orders','express'],express:['express','orders'],payments:['payments'],prices:['prices'],notices:['notices'],stock:['stock']};
  // A dated lane moved forward when its newest write is newer: a count that drops (a notice purged) sends no signal.
  const movedForward=(lane,prev,next)=>!(lane in DATED)||Date.parse(next[lane]?.last||0)>Date.parse(prev[lane]?.last||0);
  function distrust(){
   if(state!=='live'||!subscribed)return;
   set('fallback');schedule(retryMs(),true);
  }
  // A signal arrived: the channel works. Out of a distrusted fallback (channel kept), back to the safety check.
  function heardSignal(payload){
   const lane=LANE[payload?.kind];
   if(lane)heard.add(lane);
   if(state==='fallback'&&subscribed&&handle){set('live');schedule();}
  }
  // Where each signal kind lands when it is read as a lane (a delta read of that list) instead of one row.
  const LANE={order:'orders',payment:'payments',price:'prices',notice:'notices',stock:'stock',express:'express'};
  // The lanes of the digest; those with a "last" timestamp can be dated against the last full load.
  const LANES=['orders','payments','prices','notices','stock','express'];
  const DATED={orders:1,payments:1,prices:1,notices:1};
  // The first digest after a full load: a lane moved after the load began (less a margin for clock skew) is read.
  const loadedFloor=()=>{const at=apply.loadedAt?.()||loadedAt;return at?at-LOAD_MARGIN_MS:0;};
  const newerThanLoad=value=>!!value&&Date.parse(value)>loadedFloor();
  const sinceOf=()=>{
   const at=loadedFloor(),fallback=at?new Date(at).toISOString():null,since={};
   for(const lane of ['orders','payments','prices','notices'])since[lane]=last?.[lane]?.last??fallback;
   return since;
  };
  // Where the lane reads start: two minutes before each cursor. tracking_updated_at is the write's clock time and
  // created_at its transaction start, so a transaction that wrote before a digest and committed after it sits just
  // below that digest's "last"; the apps merge by id, so the overlap costs nothing but a few known ids.
  const fromOf=since=>{
   const from={};
   for(const lane of Object.keys(since))from[lane]=since[lane]?new Date(Date.parse(since[lane])-LOAD_MARGIN_MS).toISOString():null;
   return from;
  };
  // Reads lanes and returns those that failed: all of them when apply.lanes throws, or the ones it names ({failed}).
  async function readLanes(list,digest=last){
   if(!list.length)return [];
   try{
    const since=sinceOf();
    const result=await apply.lanes(list,{since,from:fromOf(since),digest});
    return Array.isArray(result?.failed)?result.failed.filter(lane=>list.includes(lane)):[];
   }catch(e){return [...list];}
  }
  async function drain(){
   flushTimer=null;
   const batch=[...queue.values()];queue.clear();
   if(batch.some(item=>item.kind==='access')){try{await apply.full();}catch(e){}return;}
   const perKind=new Map();
   for(const item of batch)perKind.set(item.kind,(perKind.get(item.kind)||0)+1);
   const lanes=new Set(),rows=[];
   for(const item of batch){
    const lane=LANE[item.kind];
    if(!lane)continue;
    if(item.id===null||item.kind==='stock'||perKind.get(item.kind)>LANE_BOUND)lanes.add(lane);
    else rows.push(item);
   }
   for(const lane of await readLanes([...lanes]))dirty.add(lane);
   // Keep the exact ids for short bursts: even a changed old row outside a lane cursor must be read.
   // Older consumers keep their original one-row callback.
   const sent=new Set();
   for(const item of rows){
    if(apply.signals&&perKind.get(item.kind)>1){
     if(sent.has(item.kind))continue;
     sent.add(item.kind);
     const ids=rows.filter(r=>r.kind===item.kind).map(r=>r.id);
     if(ids.length>1){
      try{await apply.signals(item.kind,ids);}catch(e){dirty.add(LANE[item.kind]);}
      continue;
     }
    }
    // A row that could not be read marks its lane: the next check, due within one fallback period, reads it.
    try{await apply.signal(item.kind,item.id,item.revision);}catch(e){dirty.add(LANE[item.kind]);}
   }
   if(dirty.size)schedule(retryMs(),true);
  }
  function enqueue(payload){
   if(!payload||typeof payload.kind!=='string')return;
   const kind=payload.kind,id=payload.id??null,revision=payload.revision??null;
   const key=kind+':'+id,old=queue.get(key);
   if(expected.has(key)){clock.clearTimeout(expected.get(key));expected.delete(key);}
   const local=id!==null&&revision!==null&&revisionOf?revisionOf(kind,id):undefined;
   if(local!=null&&Number(revision)<=Number(local))return;
   if(old&&old.revision!==null&&revision!==null&&Number(old.revision)>=Number(revision))return;
   if(!queue.size)firstQueued=clock.now();
   queue.set(key,{kind,id,revision});
   if(flushTimer!==null)clock.clearTimeout(flushTimer);
   // 250 ms debounce, never more than 1 s after the first waiting signal.
   flushTimer=clock.setTimeout(()=>void drain(),core.debounceDelay(firstQueued,clock.now()));
  }
  // Paused: no channel, no timer and no queued read, so the radio can sleep.
  function quiet(){
   stopTimer();
   if(flushTimer!==null){clock.clearTimeout(flushTimer);flushTimer=null;}
   queue.clear();
   for(const t of expected.values())clock.clearTimeout(t);
   if(rejoinTimer!==null){clock.clearTimeout(rejoinTimer);rejoinTimer=null;}
   expected.clear();
   dirty.clear();
   subscribed=false;epoch++;
   if(handle){const h=handle;handle=null;transport.leave(h);}
  }
  function resume(){
   if(!captain||state==='legacy')return;
   if(front&&online){if(!handle)join();}
   else{quiet();set('paused');}
  }
  // Back-off before the next join: 5 s doubling up to 5 minutes after a close, 15 s doubling after errors (longer than
  // the realtime-js retry it replaces), 5 minutes doubling up to 40 after a refusal; each spread over x0.5 to x1.5 so
  // captains cut off together do not all come back in the same second.
  function rejoinLater(refused,failing=false){
   const delay=refused?core.backoff(Math.min(attempts,3),{base:REFUSED_BACKOFF_MS},clock.random)
    :core.backoff(attempts,{base:(failing?3:1)*REJOIN_MS,max:REJOIN_MAX_MS},clock.random);
   attempts++;
   if(rejoinTimer!==null)clock.clearTimeout(rejoinTimer);
   rejoinTimer=clock.setTimeout(()=>{rejoinTimer=null;if(captain&&front&&online&&!handle&&state!=='legacy')join();},delay);
  }
  function join(){
   if(!captain||handle)return;
   // A rejoin after a refusal keeps polling the digest until the channel is live again. Otherwise the catch-up runs
   // after a short grace (3 to 5 s): SUBSCRIBED usually comes first and runs it at once instead, and a hanging join
   // still catches up within seconds.
   if(state!=='fallback'){set('joining');schedule(JOIN_GRACE_MS+Math.floor(clock.random()*JOIN_SPREAD_MS),true);}
   const mine=handle=transport.join('captain:'+captain,{
    status(s,err){
     if(handle!==mine)return;
     if(s==='SUBSCRIBED'){
      attempts=0;errors=0;subscribed=true;epoch++;heard=new Set();
      const reconnect=state==='fallback';
      set('live');
      // After a reconnect every captain's app rejoins at once: spread the catch-up over [0, J]. The fallback poll ran
      // until now, so the data is never older than one fallback period meanwhile.
      if(reconnect)schedule(1+Math.floor(clock.random()*Math.min(MAX_JITTER_MS,fallbackMs(expressWindow()??DEFAULT_WINDOW_S))),true);
      else void check();
     }else if(s==='CHANNEL_ERROR'||s==='TIMED_OUT'||s==='CLOSED'){
      subscribed=false;epoch++;
      // The first fallback digest falls anywhere in the first period: a shared failure does not make every captain
      // poll in the same second.
      if(state==='live'||state==='joining'){set('fallback');schedule(Math.floor(clock.random()*period()),true);}
      // Realtime refused the join (a connection cap with the spend cap on, or the topic policy): rejoining at once
      // would only repeat the refusal. A channel the server closed (phx_close) is dropped by realtime-js and never
      // rejoined. Either way the channel is released and joined again after a back-off.
      // After three errors in a row realtime-js's own retry (about every 10 s, without end) is replaced by this one.
      // A join that timed out is released at once, like a closed channel: realtime-js rejoins it only while its socket
      // is open and never reopens a closed one, so it could leave the captain on the fallback poll until his next trip
      // to the background.
      const refused=s==='CHANNEL_ERROR'&&core.isRefused(err);
      errors++;
      if(refused||s==='CLOSED'||s==='TIMED_OUT'||errors>=MAX_ERRORS){const failing=s==='CHANNEL_ERROR'&&!refused;handle=null;errors=0;transport.leave(mine);rejoinLater(refused,failing);}
     }
    },
    signal(payload){if(handle===mine){heardSignal(payload);enqueue(payload);}},
   });
  }
  return {
   start(id){if(captain===id)return;this.stop();captain=id;if(front&&online)join();else set('paused');},
   stop(){quiet();captain=null;last=null;checking=null;checkToken=null;again=false;retry=false;attempts=0;errors=0;set('off');},
   // The app went to the background (AppState / visibilitychange) or came back.
   foreground(on){front=!!on;resume();},
   // The device lost or regained its connection (NetInfo / online events).
   online(on){online=!!on;resume();},
   check,
   // His own write touched (kind, id): while live, the app skips its full refresh and this reads the row once, from
   // the signal the write sent or after 5 s if that signal is lost. Returns false when the app must refresh as today.
   expect(kind,id){
    if(state!=='live'||!captain||!kind)return false;
    const key=kind+':'+(id??null);
    if(expected.has(key))clock.clearTimeout(expected.get(key));
    // No signal within 5 s for his own write: read the row anyway, and stop trusting the channel until one arrives.
    expected.set(key,clock.setTimeout(()=>{expected.delete(key);distrust();enqueue({kind,id:id??null,revision:null});},EXPECT_MS));
    return true;
   },
   // A full load began at this moment (ms): the next first digest is compared with it.
   loaded(at){loadedAt=Number(at)||0;last=null;},
   revisions(fn){revisionOf=typeof fn==='function'?fn:null;},
   status:()=>({state,period:period(),digest:last}),
  };
 }
 return {SAFETY_MS,expressSafetyMs,fallbackMs,createController,createTransport,ordersPlan,ordersMerge};
});
