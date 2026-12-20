/* NatureCare live core (team chat Realtime design, spec 1.3 to 1.5). One framework-free piece shared by every app that
   listens to a private Realtime topic: the captain controller (captain-live.js) takes the shared helpers below, and
   the kit hook (packages/naturecare-ui/src/live/useLiveChannel.ts) runs one room per screen with createRoom: team chat
   (team:<room>), the seller's Express receipt (seller:<id>), and later customer chat and groups.

   A room never reads data itself: it tells its host when to read (catchUp) and the host answers with what it learnt
   ({seq, topic, live, legacy}). Signals carry only {kind, id, revision}; everything visible comes from the read.
   Time, randomness, the channel and the network are injected, so the tests (tests/live-core*.test.cjs) run it on a
   fake clock exactly as the apps run it. */
(function(root,factory){
 const api=factory();
 // Always the NatureCareLive global too: the repository root is an ES module package for node, where this script
 // exports nothing, and the kit reads the global after importing it for its side effect (Metro and node alike).
 root.NatureCareLive=api;
 if(typeof module==='object'&&module&&module.exports)module.exports=api;
})(typeof globalThis!=='undefined'?globalThis:this,function(){
 'use strict';
 const SECOND=1000,MINUTE=60*SECOND;
 // Signals wait 250 ms for more of the same burst, never more than 1 s after the first one.
 const DEBOUNCE_MS=250,MAX_WAIT_MS=SECOND;
 // A refused join (connection cap with the spend cap on, or the topic policy) is not tried again for 5 minutes.
 const REFUSED_BACKOFF_MS=5*MINUTE;
 const READ_TIMEOUT_MS=15*SECOND;
 const REFUSED=/too.?many|limit|unauthori[sz]ed|permission|denied|policy|forbidden/i;
 // Refusals of the socket itself: the project is full, so no socket at all for a while (rev 4, N14).
 const SOCKET_REFUSED=/too.?many.?connections|connection.?rate.?limit/i;
 // Presence keys are role labels (marketer, supervisor, customer, seller), never an account id (S10).
 const ROLE=/^[a-z]{1,16}$/;
 const textOf=e=>String(e?.message||e||'');
 const isRefused=e=>!!e&&REFUSED.test(textOf(e));
 const isSocketRefused=e=>!!e&&SOCKET_REFUSED.test(textOf(e));
 // PostgREST answers PGRST202 for a function (or a signature) it does not know; a plain 404 means the same.
 const isMissing=(e,name)=>{
  if(!e)return false;
  if(e.code==='PGRST202'||e.status===404)return true;
  const message=String(e.message||'');
  return !!name&&message.includes(name)&&/not find|does not exist/i.test(message);
 };
 // base · 2^attempts, capped, then spread ×0.5 to ×1.5 so clients cut off together do not come back together.
 const backoff=(attempts,{base,max=Infinity},random)=>Math.round(Math.min(max,base*2**attempts)*(0.5+random()));
 const debounceDelay=(firstQueued,now)=>Math.max(0,Math.min(DEBOUNCE_MS,firstQueued+MAX_WAIT_MS-now));
 // The socket's own retry, for every app's createClient (realtime.reconnectAfterMs): min(30 s, 1 s · 2^n), ±50 %.
 const reconnectAfterMs=(tries,random)=>Math.round(Math.min(30*SECOND,SECOND*2**Math.max(0,tries))*(0.5+random()));

 // Which read wins when two are owed at once.
 const RANK={access:4,gap:3,signal:2};
 const merge=(a,b)=>!a?b:(RANK[b]||1)>(RANK[a]||1)?b:a;

 /* deps:
    clock      {now, setTimeout, clearTimeout, random}
    transport  {join(topic, {status(state, error), signal(payload), presence(state)}, {presence?: {key}}) -> handle,
                leave(handle), track?(handle, meta), disconnect?()}
    network    optional {subscribe(fn(online)) -> unsubscribe}
    catchUp    (reason, {after, topic}) -> Promise<{seq?, topic?, live?, legacy?} | void>
               reasons: open, subscribed, resume, reconnect, signal, gap, access, safety, fallback, retry, legacy.
               after is the last room sequence applied (null: read the full page; always null for open and access).
    onSignal   optional (payload) -> false to ignore it (a screen that shows one order filters the others)
    onState, onPresence(peers), onTopic(topic): optional
    options    ordered (room sequence in revision, default true), fallbackMs 30 s, safetyMs 2 min, graceMs 15 s,
               coalesceMs 5 s, legacyMs 6 s, presence {key} (a role label) */
 function createRoom({clock,transport,network,catchUp,onSignal,onState,onPresence,onTopic,ordered=true,
  fallbackMs=30*SECOND,safetyMs=2*MINUTE,graceMs=15*SECOND,coalesceMs=5*SECOND,legacyMs=6*SECOND,
  typingIdleMs=5*SECOND,typingSafetyMs=25*SECOND,presence=null}){
  if(presence&&!(typeof presence.key==='string'&&ROLE.test(presence.key)))throw new Error('live-core: the Presence key must be a role label');
  let topic=null,state='off',handle=null,subscribed=false,front=true,online=true,legacy=false,disabled=false;
  // Room sequence: lastSeq is what the host applied, heardSeq the highest revision heard (queued or own echo).
  let lastSeq=null,heardSeq=null,owed=null;const expected=new Set();
  let timer=null,timerReason=null,dueAt=0,flushTimer=null,firstQueued=0,soonTimer=null,rejoinTimer=null,graceTimer=null,readExpire=null;
  let attempts=0,failures=0,refusedBefore=false,firstSubscribe=true;
  let reading=false,again=null,lastReadAt=-Infinity,generation=0;
  // His own writes in flight (hold), and the signal read that waits for them to land (C1-R9).
  let holds=new Set(),heldReason=null;
  let typingOn=false,typingTimer=null;
  let raw=new Map(),peers=[];const suppressed=new Set(),typingSafety=new Map();

  const set=next=>{if(state!==next){state=next;onState?.(next);}};
  const clear=t=>{if(t!==null)clock.clearTimeout(t);return null;};
  const stopTimer=()=>{timer=clear(timer);timerReason=null;};
  const period=()=>{
   if(!topic||!front||!online)return null;
   if(legacy)return legacyMs;
   if(state==='live')return safetyMs;
   if(state==='fallback'||state==='joining')return fallbackMs;
   return null;
  };
  const reasonOf=()=>legacy?'legacy':state==='live'?'safety':'fallback';
  // earlier: keep a read that is already due sooner (a state change never pushes the next read later).
  function arm(delay=period(),earlier=false,reason=null){
   if(delay===null){stopTimer();return;}
   if(earlier&&timer!==null&&dueAt-clock.now()<=delay)return;
   stopTimer();
   dueAt=clock.now()+delay;timerReason=reason;
   timer=clock.setTimeout(()=>{const r=timerReason;timer=null;timerReason=null;read(r||reasonOf());},delay);
  }

  /* ---------- reads ---------- */
  // A signal read is owed nothing when a read started after it arrived, or when the page applied already covers it.
  const covered=()=>owed===null||(ordered&&owed!==Infinity&&lastSeq!==null&&owed<=lastSeq);
  function read(reason){
   if(!topic||!online||(!front&&graceTimer===null))return;
   if(reading){again=merge(again,reason);return;}
   if((reason==='signal'||reason==='gap')&&covered()){owed=null;return;}
   // The database signals at commit, before the HTTP answer of his own write leaves the server: its echo may come first.
   // The read waits for the write to land, then checks again whether the page it returned covers the signal.
   if((reason==='signal'||reason==='gap')&&holds.size>0){heldReason=merge(heldReason,reason);return;}
   // Whatever arrived before this read is covered by it.
   reading=true;lastReadAt=clock.now();owed=null;
   stopTimer();flushTimer=clear(flushTimer);soonTimer=clear(soonTimer);
   const gen=generation,context={after:reason==='access'||reason==='open'?null:lastSeq,topic};
   let failed=false;
   new Promise((resolve,reject)=>{
    readExpire=clock.setTimeout(()=>{readExpire=null;reject(new Error('live read timeout'));},READ_TIMEOUT_MS);
    Promise.resolve().then(()=>catchUp(reason,context)).then(resolve,reject);
   }).then(result=>{if(gen===generation)answer(result);},error=>{
    if(gen!==generation)return;
    if(isMissing(error))enterLegacy();else failed=true;
   }).then(()=>{
    if(gen!==generation)return;
    readExpire=clear(readExpire);
    reading=false;
    if(failed){const p=period();if(p!==null)arm(Math.min(p,fallbackMs),false,'retry');}
    else arm();
    if(again){const next=again;again=null;read(next);}
   });
  }
  function answer(result){
   if(!result||typeof result!=='object')return;
   if(result.legacy===true){enterLegacy();return;}
   if(typeof result.topic==='string'&&result.topic&&result.topic!==topic)moveTo(result.topic);
   if(result.live===false){
    if(!disabled){disabled=true;leaveChannel();rejoinTimer=clear(rejoinTimer);set('fallback');}
   }else if(result.live===true&&disabled){disabled=false;join();}
   if(typeof result.seq==='number'&&Number.isFinite(result.seq))seen(result.seq);
  }
  // A transfer or a supervisor change moves the room: the page names the new topic (rev 4, N7).
  function moveTo(next){
   leaveChannel();rejoinTimer=clear(rejoinTimer);
   topic=next;lastSeq=null;heardSeq=null;expected.clear();attempts=0;failures=0;firstSubscribe=true;
   onTopic?.(next);
   join();
  }
  function enterLegacy(){
   legacy=true;leaveChannel();rejoinTimer=clear(rejoinTimer);
   set('legacy');
  }
  // Catch-ups (resume, reconnect, a later SUBSCRIBED) at most once per coalesceMs.
  function catchUpSoon(reason){
   if(soonTimer!==null)return;
   const wait=lastReadAt+coalesceMs-clock.now();
   if(wait<=0){read(reason);return;}
   soonTimer=clock.setTimeout(()=>{soonTimer=null;read(reason);},wait);
  }
  function seen(seq){
   const n=Number(seq);
   if(!Number.isFinite(n))return;
   if(lastSeq===null||n>lastSeq)lastSeq=n;
   if(heardSeq===null||heardSeq<lastSeq)heardSeq=lastSeq;
   for(const e of [...expected])if(e<=lastSeq)expected.delete(e);
  }

  /* ---------- signals ---------- */
  function queue(){
   if(flushTimer===null)firstQueued=clock.now();
   else clock.clearTimeout(flushTimer);
   flushTimer=clock.setTimeout(()=>{flushTimer=null;read('signal');},debounceDelay(firstQueued,clock.now()));
  }
  const owe=rev=>{owed=owed===null?rev:Math.max(owed,rev);};
  function signal(mine,payload){
   if(handle!==mine||!payload||typeof payload.kind!=='string')return;
   if(onSignal&&onSignal(payload)===false)return;
   if(payload.kind==='access'){flushTimer=clear(flushTimer);owed=null;read('access');return;}
   const rev=payload.revision;
   if(ordered&&typeof rev==='number'&&Number.isFinite(rev)){
    // His own write: the page it returned (or is about to) already holds it.
    if(expected.has(rev)){expected.delete(rev);if(heardSeq===null||rev>heardSeq)heardSeq=rev;return;}
    if(lastSeq!==null&&rev<=lastSeq)return;
    const base=heardSeq===null?lastSeq:Math.max(heardSeq,lastSeq===null?heardSeq:lastSeq);
    if(heardSeq===null||rev>heardSeq)heardSeq=rev;
    owe(rev);
    // A hole in the sequence: a signal was dropped (the outbox cap, a reconnect); read now.
    if(base!==null&&rev>base+1){flushTimer=clear(flushTimer);read('gap');return;}
    queue();return;
   }
   owe(Infinity);queue();
  }

  /* ---------- the channel ---------- */
  function join(){
   if(!topic||handle||legacy||disabled||!front||!online)return;
   rejoinTimer=clear(rejoinTimer);
   // A join that hangs still reads at the fallback period, so a dead Realtime never holds the data back.
   if(state!=='fallback'){set('joining');arm(fallbackMs,true);}
   let mine=null;
   mine=handle=transport.join(topic,{
    status:(s,err)=>status(mine,s,err),
    signal:payload=>signal(mine,payload),
    presence:value=>presenceState(mine,value),
   },presence?{presence:{key:presence.key}}:undefined);
  }
  function leaveChannel(){
   typingTimer=clear(typingTimer);typingOn=false;
   if(handle){const h=handle;handle=null;subscribed=false;transport.leave(h);}
   clearPeers();
  }
  function rejoinLater(refused){
   const delay=refused?Math.round(REFUSED_BACKOFF_MS*(1+0.2*clock.random())):backoff(attempts,{base:SECOND,max:5*MINUTE},clock.random);
   attempts++;
   rejoinTimer=clear(rejoinTimer);
   rejoinTimer=clock.setTimeout(()=>{rejoinTimer=null;join();},delay);
  }
  function status(mine,s,err){
   if(handle!==mine)return;
   if(s==='SUBSCRIBED'){
    const first=firstSubscribe;
    // After repeated failures or a refusal everyone comes back at once: spread the catch-up (R15).
    const spread=refusedBefore||failures>=2?Math.round(clock.random()*Math.min(30*SECOND,SECOND*2**failures)):0;
    firstSubscribe=false;attempts=0;failures=0;refusedBefore=false;subscribed=true;
    set('live');
    arm();
    if(presence)track(false);
    if(spread>0){soonTimer=clear(soonTimer);soonTimer=clock.setTimeout(()=>{soonTimer=null;read('subscribed');},spread);}
    else if(first)read('subscribed');
    else catchUpSoon('subscribed');
   }else if(s==='CHANNEL_ERROR'||s==='TIMED_OUT'||s==='CLOSED'){
    const refused=s==='CHANNEL_ERROR'&&isRefused(err);
    // removeChannel, so the library's own rejoin timer stops: the core rejoins with its own back-off.
    leaveChannel();
    failures++;
    if(refused)refusedBefore=true;
    if(refused&&isSocketRefused(err))transport.disconnect?.();
    if(state!=='paused'&&state!=='off'){set('fallback');arm(fallbackMs,true);}
    rejoinLater(refused);
   }
  }

  /* ---------- Presence ---------- */
  const track=on=>{if(handle&&subscribed)transport.track?.(handle,{v:1,online:true,typing:on});};
  function emit(){
   peers=[...raw].map(([key,v])=>({key,online:v.online,typing:v.typing&&!suppressed.has(key)}));
   onPresence?.(peers);
  }
  function clearPeers(){
   for(const t of typingSafety.values())clock.clearTimeout(t);
   typingSafety.clear();suppressed.clear();
   const had=raw.size>0;raw=new Map();
   if(had||peers.length)emit();
  }
  function hideTyping(key){
   if(typingSafety.has(key))clock.clearTimeout(typingSafety.get(key));
   typingSafety.delete(key);suppressed.add(key);
  }
  // Receivers read only the two booleans and ignore an entry under their own role key (F13).
  function presenceState(mine,value){
   if(handle!==mine||!presence)return;
   const next=new Map();
   for(const [key,metas] of Object.entries(value||{})){
    if(key===presence.key||!ROLE.test(key))continue;
    const list=Array.isArray(metas)?metas:[];
    next.set(key,{online:list.some(m=>m&&m.online===true),typing:list.some(m=>m&&m.typing===true)});
   }
   for(const [key,v] of next){
    const was=raw.get(key);
    if(!v.typing){if(typingSafety.has(key))clock.clearTimeout(typingSafety.get(key));typingSafety.delete(key);suppressed.delete(key);}
    else if(!was||!was.typing){
     suppressed.delete(key);
     if(typingSafety.has(key))clock.clearTimeout(typingSafety.get(key));
     // A sender that crashed never sends its off: hide the dots after 25 s.
     typingSafety.set(key,clock.setTimeout(()=>{typingSafety.delete(key);suppressed.add(key);emit();},typingSafetyMs));
    }
   }
   for(const key of raw.keys())if(!next.has(key)){if(typingSafety.has(key))clock.clearTimeout(typingSafety.get(key));typingSafety.delete(key);suppressed.delete(key);}
   raw=next;
   emit();
  }
  // Two events per burst: on at the first keystroke, off after 5 s without one, on send, blur or background (N3).
  function typing(on){
   if(!presence)return;
   if(on){
    if(!handle||!subscribed)return;
    if(!typingOn){typingOn=true;track(true);}
    typingTimer=clear(typingTimer);
    typingTimer=clock.setTimeout(()=>{typingTimer=null;typing(false);},typingIdleMs);
    return;
   }
   typingTimer=clear(typingTimer);
   if(typingOn){typingOn=false;track(false);}
  }

  /* ---------- life cycle ---------- */
  // No channel, no timer and no queued read, so the radio can sleep.
  function quiet(){
   heldReason=null;
   stopTimer();
   flushTimer=clear(flushTimer);soonTimer=clear(soonTimer);rejoinTimer=clear(rejoinTimer);graceTimer=clear(graceTimer);
   owed=null;
   leaveChannel();
  }
  function pause(){quiet();if(topic&&!legacy)set('paused');}
  function resume(reason){
   if(!topic||!front||!online)return;
   if(legacy||disabled){if(disabled)set('fallback');catchUpSoon(reason);arm(undefined,true);return;}
   join();
   catchUpSoon(reason);
  }
  function start(next){
   next=next||null;
   if(next===topic)return;
   generation++;reading=false;again=null;readExpire=clear(readExpire);
   quiet();
   topic=next;lastSeq=null;heardSeq=null;owed=null;expected.clear();
   attempts=0;failures=0;refusedBefore=false;firstSubscribe=true;legacy=false;disabled=false;lastReadAt=-Infinity;
   if(!topic){set('off');return;}
   if(!front||!online){set('paused');return;}
   join();
   read('open');
  }
  const room={
   start,
   stop(){start(null);},
   dispose(){start(null);unsubscribe?.();unsubscribe=null;},
   // The app went to the background (AppState, visibilitychange) or came back.
   foreground(on){
    on=!!on;
    if(front===on)return;
    front=on;
    if(!on){
     typing(false);
     stopTimer();soonTimer=clear(soonTimer);rejoinTimer=clear(rejoinTimer);
     if(!topic)return;
     // Opening WhatsApp or the dialer and coming back within 15 s keeps the channel (R17).
     if(handle&&!legacy)graceTimer=clock.setTimeout(()=>{graceTimer=null;pause();},graceMs);
     else pause();
     return;
    }
    if(graceTimer!==null){graceTimer=clear(graceTimer);arm();if(!handle)join();return;}
    resume('resume');
   },
   // The device lost or regained its connection.
   online(on){
    on=!!on;
    if(online===on)return;
    online=on;
    if(!on){typing(false);if(topic)pause();return;}
    resume('reconnect');
   },
   // The host applied a page of this room up to seq.
   seen,
   // His own write (a send, or a read mark) is about to start: signal reads wait until the returned function is called
   // (after expect and seen), or 15 s at most. Calling it again does nothing.
   hold(){
    const token={};let over=false;
    holds.add(token);
    const done=()=>{
     if(over)return;
     over=true;clock.clearTimeout(expire);holds.delete(token);
     if(holds.size===0&&heldReason){const next=heldReason;heldReason=null;read(next);}
    };
    const expire=clock.setTimeout(done,READ_TIMEOUT_MS);
    return done;
   },
   // His own write (a send, or a read mark) returned seq: its echo is not read again (R11).
   expect(seq){
    const n=Number(seq);
    if(Number.isFinite(n)&&(lastSeq===null||n>lastSeq))expected.add(n);
   },
   // A read now (pull to refresh), coalesced like the other catch-ups.
   refresh(){catchUpSoon('resume');},
   typing,
   // That peer's message arrived: hide its dots.
   peerSpoke(key){if(raw.has(key)){hideTyping(key);emit();}},
   status:()=>({state,topic,seq:lastSeq,peers,disabled,legacy}),
  };
  let unsubscribe=network?.subscribe?network.subscribe(on=>room.online(on)):null;
  return room;
 }

 return {SECOND,MINUTE,DEBOUNCE_MS,MAX_WAIT_MS,REFUSED_BACKOFF_MS,READ_TIMEOUT_MS,
  isRefused,isSocketRefused,isMissing,backoff,debounceDelay,reconnectAfterMs,createRoom};
});
