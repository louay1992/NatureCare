/* Captain live controller (docs/captain-realtime-performance.ar.md). One framework-free state machine shared by the
   native captain app (apps/captain/src/services/useCaptain.ts) and the web captain app (captain-app.js). */
(function(root,factory){
 const api=factory();
 if(typeof module==='object'&&module.exports)module.exports=api;
 else root.CaptainLive=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const SECOND=1000,MINUTE=60*SECOND;
 // The owner's foreground safety check while the private channel is live (decision 2026-12-19).
 const SAFETY_MS=15*MINUTE;
 const DEBOUNCE_MS=250,MAX_WAIT_MS=SECOND;
 // Above this many rows of one kind in one batch, the lane is read once instead of row by row (as the server does).
 const LANE_BOUND=10;
 const LOAD_MARGIN_MS=2*MINUTE;
 const MAX_JITTER_MS=30*SECOND;
 // How long his own write waits for its signal before reading the row anyway.
 const EXPECT_MS=5*SECOND;
 const REFUSED_BACKOFF_MS=5*MINUTE;
 const READ_TIMEOUT_MS=15*SECOND;
 const REFUSED=/too.?many|limit|unauthori[sz]ed|permission|denied|policy|forbidden/i;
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
    apply     {signal(kind, id, revision), lanes(list, context), full(), revision?(kind, id), loadedAt?()}
    onState   optional, called with the new state name */
 // PostgREST answers PGRST202 for a function it does not know; a plain 404 means the same.
 const isMissing=e=>!!e&&(e.code==='PGRST202'||e.status===404||/captain_live_digest/.test(String(e.message||''))&&/not find|does not exist/i.test(String(e.message||'')));
 function createController({clock,transport,reads,apply,onState}){
  let captain=null,state='off',handle=null,timer=null,last=null,checking=null,revisionOf=apply.revision||null,loadedAt=0,front=true,online=true,dueAt=0,rejoinTimer=null;
  // Signals waiting for their read, keyed kind:id (latest revision wins), and the debounce timers.
  const queue=new Map(),expected=new Map();let flushTimer=null,firstQueued=0;
  const set=next=>{if(state!==next){state=next;onState?.(next);}};
  const stopTimer=()=>{if(timer!==null){clock.clearTimeout(timer);timer=null;}};
  // The Express acceptance window that applies now (seconds), or null outside an Express shift.
  const expressWindow=()=>{
   const x=last?.express;
   return x?.shift_until&&Date.parse(x.shift_until)>clock.now()?(Number(x.reply_s)>0?Number(x.reply_s):DEFAULT_WINDOW_S):null;
  };
  const period=()=>{
   const w=expressWindow();
   if(state==='live')return w===null?SAFETY_MS:expressSafetyMs(w);
   if(state==='fallback')return fallbackMs(w??DEFAULT_WINDOW_S);
   return null;
  };
  // earlier: keep a check that is already due sooner (a state change never pushes the next check later, so the gap
  // between two checks never exceeds the period that applied when the first one ran).
  const schedule=(delay=period(),earlier=false)=>{
   if(earlier&&timer!==null&&dueAt-clock.now()<=delay)return;
   stopTimer();
   if(delay!==null&&(state==='live'||state==='fallback')){dueAt=clock.now()+delay;timer=clock.setTimeout(()=>{timer=null;void check();},delay);}
  };
  async function check(){
   if(!captain||state==='paused'||state==='legacy'||state==='off')return;
   if(checking)return checking;
   checking=(async()=>{
    try{
     // A digest that never answers must not stop every later check.
     let expire=null;
     const next=await Promise.race([reads.digest(),new Promise((_,reject)=>{expire=clock.setTimeout(()=>reject(Error('digest timeout')),READ_TIMEOUT_MS);})])
      .finally(()=>clock.clearTimeout(expire));
     if(!captain)return;
     if(!next||next.allowed!==true){last=null;await apply.full();return;}
     const prev=last,changed=[];
     for(const lane of LANES){
      if(prev){if(JSON.stringify(prev[lane])!==JSON.stringify(next[lane]))changed.push(lane);}
      // Without a known load time the first digest is only the baseline.
      else if(loadedFloor()&&(!(lane in DATED)||newerThanLoad(next[lane]?.last)))changed.push(lane);
     }
     // The lanes are read from the digest that was applied (prev), then the new one becomes the baseline.
     if(changed.length){try{await apply.lanes(changed,{since:sinceOf(),digest:next});}catch(e){/* next check */}}
     last=next;
    }catch(e){
     // A server without the digest (before 20261219180000, or after its rollback): today's behaviour, owned by the app.
     if(isMissing(e)){quiet();set('legacy');return;}
     /* offline or a slow server: the next check tries again */
    }
    finally{checking=null;schedule();}
   })();
   return checking;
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
  async function readLanes(list){
   if(!list.length)return;
   try{await apply.lanes(list,{since:sinceOf(),digest:last});}catch(e){/* read again by the next check */}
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
   await readLanes([...lanes]);
   for(const item of rows){
    try{await apply.signal(item.kind,item.id,item.revision);}catch(e){/* the next safety check or signal reads it again */}
   }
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
   flushTimer=clock.setTimeout(()=>void drain(),Math.max(0,Math.min(DEBOUNCE_MS,firstQueued+MAX_WAIT_MS-clock.now())));
  }
  // Paused: no channel, no timer and no queued read, so the radio can sleep.
  function quiet(){
   stopTimer();
   if(flushTimer!==null){clock.clearTimeout(flushTimer);flushTimer=null;}
   queue.clear();
   for(const t of expected.values())clock.clearTimeout(t);
   if(rejoinTimer!==null){clock.clearTimeout(rejoinTimer);rejoinTimer=null;}
   expected.clear();
   if(handle){const h=handle;handle=null;transport.leave(h);}
  }
  function resume(){
   if(!captain||state==='legacy')return;
   if(front&&online){if(!handle)join();}
   else{quiet();set('paused');}
  }
  function join(){
   if(!captain||handle)return;
   // A rejoin after a refusal keeps polling the digest until the channel is live again.
   if(state!=='fallback')set('joining');
   const mine=handle=transport.join('captain:'+captain,{
    status(s,err){
     if(handle!==mine)return;
     if(s==='SUBSCRIBED'){
      const reconnect=state==='fallback';
      set('live');
      // After a reconnect every captain's app rejoins at once: spread the catch-up over [0, J]. The fallback poll ran
      // until now, so the data is never older than one fallback period meanwhile.
      if(reconnect)schedule(1+Math.floor(clock.random()*Math.min(MAX_JITTER_MS,fallbackMs(expressWindow()??DEFAULT_WINDOW_S))),true);
      else void check();
     }else if(s==='CHANNEL_ERROR'||s==='TIMED_OUT'||s==='CLOSED'){
      if(state==='live'||state==='joining'){set('fallback');schedule(period(),true);}
      // Realtime refused the join (a connection cap with the spend cap on, or the topic policy): rejoining at once
      // would only repeat the refusal, so the channel is dropped and tried again after the back-off.
      if(s==='CHANNEL_ERROR'&&REFUSED.test(String(err?.message||err||''))){
       handle=null;transport.leave(mine);
       if(rejoinTimer!==null)clock.clearTimeout(rejoinTimer);
       rejoinTimer=clock.setTimeout(()=>{rejoinTimer=null;if(captain&&front&&online&&!handle&&state!=='legacy')join();},REFUSED_BACKOFF_MS);
      }
     }
    },
    signal(payload){if(handle===mine)enqueue(payload);},
   });
  }
  return {
   start(id){if(captain===id)return;this.stop();captain=id;if(front&&online)join();else set('paused');},
   stop(){quiet();captain=null;last=null;set('off');},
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
    expected.set(key,clock.setTimeout(()=>{expected.delete(key);enqueue({kind,id:id??null,revision:null});},EXPECT_MS));
    return true;
   },
   // A full load began at this moment (ms): the next first digest is compared with it.
   loaded(at){loadedAt=Number(at)||0;last=null;},
   revisions(fn){revisionOf=typeof fn==='function'?fn:null;},
   status:()=>({state,period:period(),digest:last}),
  };
 }
 return {SAFETY_MS,expressSafetyMs,fallbackMs,createController};
});
