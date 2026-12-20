/* The shared client core (live-core.js, spec 1.3 and 1.4 of the team chat Realtime design): one private room per
   screen (team chat, the seller's Express receipt, later customer chat and groups), with the states
   off → joining → live | fallback | paused | legacy, a 250 ms / 1 s signal queue, room sequence gap detection and the own
   echo, catch-ups coalesced to one per 5 s, a 15 s background grace, jittered rejoins and the refused-join fallback.
   Everything runs on an injected clock, transport and network (tests/live-core-harness.cjs). */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {core,room}=require('./live-core-harness.cjs');

const ROOM='team:'+'a'.repeat(32);
const OTHER='team:'+'b'.repeat(32);
const SECOND=1000,MINUTE=60*SECOND;

async function liveRoom(options,extra){
 const h=room(options,extra);
 h.live.start(ROOM);await h.clock.flush();
 h.status('SUBSCRIBED');await h.clock.flush();
 return h;
}

test('open: one first read, one join of the private topic, one catch-up once subscribed, then a safety read while live',async()=>{
 const h=room();
 h.live.start(ROOM);await h.clock.flush();
 assert.deepEqual(h.reasons(),['open']);
 assert.equal(h.transport.joins.length,1);
 assert.equal(h.joined().topic,ROOM);
 assert.equal(h.live.status().state,'joining');
 h.status('SUBSCRIBED');await h.clock.flush();
 assert.equal(h.live.status().state,'live');
 assert.deepEqual(h.reasons(),['open','subscribed'],'the catch-up after the first SUBSCRIBED runs at once');
 await h.clock.advance(2*MINUTE-1);
 assert.equal(h.reads.length,2,'nothing else while live and quiet');
 await h.clock.advance(1);
 assert.deepEqual(h.reasons(),['open','subscribed','safety'],'team chat safety read every 2 minutes (rev 4, N7)');
 assert.deepEqual(h.states,['joining','live']);
});

test('a join that hangs still reads at the fallback period, so a dead Realtime never holds the data back',async()=>{
 const h=room();
 h.transport.mode='silent';
 h.live.start(ROOM);
 await h.clock.advance(30*SECOND);
 assert.deepEqual(h.reasons(),['open','fallback']);
 await h.clock.advance(30*SECOND);
 assert.equal(h.reads.length,3);
});

test('a burst of five signals makes one delta read: 250 ms debounce, never more than 1 s after the first',async()=>{
 const h=await liveRoom();
 h.server.seq=5;
 for(let r=1;r<=5;r++){if(r>1)await h.clock.advance(200);h.send({kind:'message',id:'m'+r,revision:r});}
 // Signals at 0, 200, 400, 600 and 800 ms: each restarts the 250 ms debounce, but the read waits at most 1 s.
 await h.clock.advance(199);
 assert.equal(h.reads.length,2);
 await h.clock.advance(1);
 assert.deepEqual(h.reasons(),['open','subscribed','signal']);
 assert.equal(h.reads[2].at,1000);
 assert.equal(h.live.status().seq,5);
 await h.clock.advance(5*SECOND);
 assert.equal(h.reads.length,3,'one read for the whole burst');
});

test('the own echo (a send or a read mark) is ignored, whether its page came back first or not',async()=>{
 const h=await liveRoom();
 // A send returned seq 1 and its page was applied.
 h.live.expect(1);h.live.seen(1);
 h.send({kind:'message',id:'m1',revision:1});
 // A read mark (non-empty p_seen) returned seq 2; its echo arrives before the page is applied.
 h.live.expect(2);
 h.send({kind:'read',id:'m0',revision:2});
 await h.clock.advance(3*SECOND);
 assert.equal(h.reads.length,2,'no read for the own echoes');
 h.live.seen(2);
 // The other side writes next: seq 3 follows on, an ordinary signal.
 h.server.seq=3;h.send({kind:'message',id:'m3',revision:3});
 await h.clock.advance(SECOND);
 assert.deepEqual(h.reasons(),['open','subscribed','signal']);
});

test('an own echo that beats its HTTP answer is not read again: signal reads wait for the own write in flight (C1-R9)',async()=>{
 const h=await liveRoom();
 h.server.seq=10;h.live.seen(10);
 // A send is in flight: the database signals at commit, before the HTTP answer leaves the server.
 const release=h.live.hold();
 h.send({kind:'message',id:'mine',revision:11});
 await h.clock.advance(2*SECOND);
 assert.equal(h.reads.length,2,'nothing read while the own write is in flight');
 // The answer lands: seq 11 is hers and applied; the echo it covers costs no read.
 h.live.expect(11);h.live.seen(11);release();
 await h.clock.advance(2*SECOND);
 assert.deepEqual(h.reasons(),['open','subscribed']);
 // A peer's signal during her own write that failed (no page applied) is read once the write is over.
 const again=h.live.hold();
 h.send({kind:'message',id:'peer',revision:12});
 await h.clock.advance(SECOND);
 assert.deepEqual(h.reasons(),['open','subscribed']);
 h.server.seq=12;again();
 await h.clock.flush();
 assert.deepEqual(h.reasons(),['open','subscribed','signal']);
 assert.equal(h.live.status().seq,12);
 // A write that never answers holds the reads for at most 15 s; releasing twice is harmless.
 const stuck=h.live.hold();
 h.server.seq=13;
 h.send({kind:'message',id:'late',revision:13});
 await h.clock.advance(14*SECOND);
 assert.equal(h.reads.length,3);
 await h.clock.advance(2*SECOND);
 assert.equal(h.reads.length,4,'the hold expires and the signal is read');
 stuck();stuck();
});

test('a revision already seen is ignored; a gap in the room sequence reads at once',async()=>{
 const h=await liveRoom();
 h.server.seq=4;h.live.seen(4);
 h.send({kind:'message',id:'old',revision:3});
 h.send({kind:'message',id:'same',revision:4});
 await h.clock.advance(2*SECOND);
 assert.equal(h.reads.length,2);
 h.server.seq=7;
 h.send({kind:'message',id:'m7',revision:7});
 await h.clock.flush();
 assert.deepEqual(h.reasons(),['open','subscribed','gap'],'seq 5 and 6 were missed: no debounce');
 assert.equal(h.live.status().seq,7);
});

test('signals queued while a read is in flight are read once after it lands',async()=>{
 const h=await liveRoom();
 let release;
 h.server.answer=()=>new Promise(r=>{release=()=>r({seq:h.server.seq});});
 h.server.seq=1;h.send({kind:'message',id:'a',revision:1});
 await h.clock.advance(300);
 assert.equal(h.reads.length,3);
 h.server.seq=3;
 h.send({kind:'message',id:'b',revision:2});h.send({kind:'message',id:'c',revision:3});
 await h.clock.advance(2*SECOND);
 assert.equal(h.reads.length,3,'one read in flight at a time');
 // The read in flight answers seq 2: seq 3 is still owed, so one more read runs after it.
 h.server.seq=2;release();await h.clock.flush();
 await h.clock.advance(SECOND);
 assert.equal(h.reads.length,4,'the signals that came meanwhile are read once, after it');
 h.server.seq=3;release();await h.clock.flush();
 assert.equal(h.live.status().seq,3);
 // A signal already covered by the page that answered is not read again.
 h.send({kind:'message',id:'c',revision:3});
 await h.clock.advance(2*SECOND);
 assert.equal(h.reads.length,4);
});

test('access: the queued signals are dropped and one full read runs at once',async()=>{
 const h=await liveRoom();
 h.send({kind:'message',id:'a',revision:1});
 h.send({kind:'access',id:null,revision:0});
 await h.clock.flush();
 assert.deepEqual(h.reasons(),['open','subscribed','access']);
 await h.clock.advance(2*SECOND);
 assert.equal(h.reads.length,3,'the message signal is covered by the full read');
});

test('a page naming another topic moves the room to it (a transfer or a supervisor change, rev 4 N7)',async()=>{
 const h=await liveRoom();
 h.server.answer=reason=>reason==='access'?{seq:9,topic:OTHER}:{seq:9};
 h.send({kind:'access',id:null,revision:0});
 await h.clock.flush();
 assert.equal(h.transport.joins[0].left,true,'the old room is left');
 assert.equal(h.joined().topic,OTHER);
 assert.deepEqual(h.topics,[OTHER]);
 assert.equal(h.live.status().topic,OTHER);
 assert.equal(h.live.status().seq,9,"the new room's sequence");
});

test('a family switched off on the server (live:false) leaves the channel and reads at the fallback period until it is on',async()=>{
 const h=await liveRoom();
 h.server.answer=()=>({seq:0,live:false});
 await h.clock.advance(2*MINUTE);
 assert.equal(h.transport.joins[0].left,true);
 assert.equal(h.live.status().state,'fallback');
 assert.equal(h.live.status().disabled,true);
 const before=h.reads.length;
 await h.clock.advance(90*SECOND);
 assert.equal(h.reads.length-before,3,'every 30 s');
 assert.equal(h.transport.joins.length,1,'no join while the switch is off');
 h.server.answer=()=>({seq:0,live:true});
 await h.clock.advance(30*SECOND);
 assert.equal(h.transport.joins.length,2,'joins again once the switch is back on');
 assert.equal(h.live.status().disabled,false);
});

test('a channel error removes the channel, reads every 30 s and rejoins with a growing, jittered back-off',async()=>{
 const h=await liveRoom();
 h.transport.mode='down';
 h.status('CHANNEL_ERROR',Error('socket closed'));await h.clock.flush();
 assert.equal(h.transport.joins[0].left,true,'removeChannel, so the library does not rejoin on its own timer');
 assert.equal(h.live.status().state,'fallback');
 await h.clock.advance(95*SECOND);
 const fallback=h.reads.filter(r=>r.reason==='fallback').map(r=>r.at);
 assert.deepEqual(fallback,[30*SECOND,60*SECOND,90*SECOND]);
 const at=h.transport.joins.slice(1).map(j=>j.at);
 assert.deepEqual(at.slice(0,6),[1000,3000,7000,15000,31000,63000],'1 s × 2^n (random 0.5 → ×1)');
 assert.equal(h.transport.open().length,0,'every failed channel was removed');
});

test('the rejoin back-off is spread ×0.5 to ×1.5 and capped at 5 minutes',()=>{
 assert.equal(core.backoff(0,{base:SECOND,max:5*MINUTE},()=>0),500);
 assert.equal(core.backoff(0,{base:SECOND,max:5*MINUTE},()=>0.999999),1500);
 assert.equal(core.backoff(3,{base:SECOND,max:5*MINUTE},()=>0.5),8*SECOND);
 assert.equal(core.backoff(30,{base:SECOND,max:5*MINUTE},()=>0.5),5*MINUTE);
 assert.equal(core.backoff(30,{base:SECOND,max:5*MINUTE},()=>0),2.5*MINUTE);
});

test('back after one error: the catch-up runs at once; after repeated errors it waits rand · min(30 s, 2^n s)',async()=>{
 const once=await liveRoom();
 await once.clock.advance(MINUTE);
 once.status('CHANNEL_ERROR',Error('socket closed'));await once.clock.advance(SECOND);
 assert.equal(once.transport.joins.length,2);
 const before=once.reads.length;
 once.status('SUBSCRIBED');await once.clock.flush();
 assert.equal(once.reads.length,before+1,'one failure: immediate catch-up');
 assert.equal(once.reads.at(-1).reason,'subscribed');

 const many=await liveRoom();
 many.transport.mode='down';
 many.status('CHANNEL_ERROR',Error('socket closed'));
 await many.clock.advance(7*SECOND);
 assert.equal(many.transport.joins.length,4,'four failures in a row (the first channel and three rejoins)');
 many.transport.mode=null;
 await many.clock.advance(8*SECOND);
 assert.equal(many.transport.joins.length,5);
 const n=many.reads.length;
 many.status('SUBSCRIBED');await many.clock.flush();
 assert.equal(many.reads.length,n,'not at once');
 await many.clock.advance(8*SECOND-1);
 assert.equal(many.reads.length,n,'rand 0.5 · min(30 s, 2^4 s) = 8 s');
 await many.clock.advance(1);
 assert.equal(many.reads.length,n+1);
 assert.equal(many.live.status().state,'live');
});

test('a refused join (policy) falls back and does not try again for 5 minutes',async()=>{
 const h=room();
 h.transport.mode='refuse';
 h.live.start(ROOM);await h.clock.flush();await h.clock.advance(1);
 assert.equal(h.live.status().state,'fallback');
 assert.equal(h.transport.joins[0].left,true);
 assert.equal(h.transport.disconnects,0,'a topic refusal keeps the socket for the other rooms');
 await h.clock.advance(5*MINUTE-2);
 assert.equal(h.transport.joins.length,1,'no join attempt for 5 minutes');
 assert.ok(h.reads.filter(r=>r.reason==='fallback').length>=9,'the data is read every 30 s meanwhile');
 await h.clock.advance(MINUTE);
 assert.equal(h.transport.joins.length,2,'one join after 5 minutes and a jitter');
});

test('too_many_connections disconnects the socket and keeps it closed for 5 minutes (rev 4, N14)',async()=>{
 const h=room();
 h.transport.mode='too_many';
 h.live.start(ROOM);await h.clock.advance(1);
 assert.equal(h.transport.disconnects,1,'no socket keeps knocking on a full project');
 assert.equal(h.live.status().state,'fallback');
 await h.clock.advance(5*MINUTE-2);
 assert.equal(h.transport.joins.length,1);
 await h.clock.advance(MINUTE);
 assert.equal(h.transport.joins.length,2);
});

test('the refusal test covers the limit and permission errors Realtime returns',()=>{
 for(const text of ['too_many_connections','Too many joins per second','ConnectionRateLimitReached','Unauthorized','permission denied for table','RLS policy','forbidden'])
  assert.equal(core.isRefused(Error(text)),true,text);
 assert.equal(core.isRefused(Error('socket closed')),false);
 assert.equal(core.isRefused(undefined),false);
 assert.equal(core.isSocketRefused(Error('too_many_connections')),true);
 assert.equal(core.isSocketRefused(Error('permission denied')),false);
});

test('a lost network pauses at once; the network back catches up at once and rejoins',async()=>{
 const h=await liveRoom();
 await h.clock.advance(MINUTE);
 h.network.set(false);await h.clock.flush();
 assert.equal(h.live.status().state,'paused');
 assert.equal(h.joined().left,true);
 assert.deepEqual(h.clock.pending(),[],'no timer while offline');
 const n=h.reads.length;
 h.network.set(true);await h.clock.flush();
 assert.equal(h.reads.length,n+1,'immediately after a local reconnect');
 assert.equal(h.reads.at(-1).reason,'reconnect');
 assert.equal(h.transport.joins.length,2);
 assert.equal(h.live.status().state,'joining');
});

test('catch-ups are coalesced to at most one per 5 s per room',async()=>{
 const h=await liveRoom();
 await h.clock.advance(MINUTE);
 const n=h.reads.length;
 for(let i=0;i<3;i++){h.network.set(false);h.network.set(true);}
 await h.clock.flush();
 h.status('SUBSCRIBED');await h.clock.flush();
 assert.equal(h.reads.length,n+1,'three reconnects and a SUBSCRIBED in one second: one read now');
 await h.clock.advance(5*SECOND);
 assert.equal(h.reads.length,n+2,'and one 5 s later, for what committed meanwhile');
 const times=h.reads.slice(n).map(r=>r.at);
 assert.ok(times[1]-times[0]>=5*SECOND);
 await h.clock.advance(30*SECOND);
 assert.equal(h.reads.length,n+2);
});

test('background: a 15 s grace, then the channel is removed and nothing runs; a quick round trip changes nothing',async()=>{
 const h=await liveRoom();
 h.live.foreground(false);
 await h.clock.advance(10*SECOND);
 h.live.foreground(true);await h.clock.flush();
 assert.equal(h.transport.joins.length,1,'a WhatsApp or dialer round trip under 15 s keeps the channel');
 assert.equal(h.joined().left,false);
 assert.equal(h.reads.length,2,'and costs no catch-up');
 assert.equal(h.live.status().state,'live');

 h.live.foreground(false);
 await h.clock.advance(15*SECOND-1);
 assert.equal(h.joined().left,false,'still inside the grace');
 await h.clock.advance(1);
 assert.equal(h.joined().left,true);
 assert.equal(h.live.status().state,'paused');
 assert.deepEqual(h.clock.pending(),[],'no timer in the background');
 await h.clock.advance(60*MINUTE);
 assert.equal(h.reads.length,2,'nothing read in the background');

 h.live.foreground(true);await h.clock.flush();
 assert.deepEqual(h.reasons().slice(2),['resume']);
 assert.equal(h.transport.joins.length,2);
});

test('the background stops the periodic reads during the grace too',async()=>{
 const h=await liveRoom();
 h.transport.mode='down';
 h.status('CHANNEL_ERROR',Error('socket closed'));await h.clock.flush();
 h.live.foreground(false);
 await h.clock.advance(14*SECOND);
 assert.equal(h.reads.length,2);
});

test('legacy: a server without the delta read polls every 6 s and keeps no channel',async()=>{
 for(const answer of [()=>({legacy:true}),()=>{throw Object.assign(Error('Could not find the function public.team_chat(p_after)'),{code:'PGRST202'});}]){
  const h=room();
  h.server.answer=answer;
  h.live.start(ROOM);await h.clock.flush();
  assert.equal(h.live.status().state,'legacy');
  assert.equal(h.transport.joins.every(j=>j.left),true);
  await h.clock.advance(60*SECOND);
  assert.equal(h.reads.filter(r=>r.reason==='legacy').length,10);
  assert.equal(h.transport.joins.length<=1,true,'never joins again');
  h.live.foreground(false);await h.clock.advance(MINUTE);
  const n=h.reads.length;
  await h.clock.advance(10*MINUTE);
  assert.equal(h.reads.length,n,'no polling while hidden');
 }
});

test('a failed read is tried again within the fallback period; a read that never answers is given up after 15 s',async()=>{
 const h=await liveRoom();
 h.server.fail=Error('Failed to fetch');
 h.send({kind:'message',id:'a',revision:1});
 await h.clock.advance(SECOND);
 assert.equal(h.reads.length,3);
 h.server.fail=null;
 await h.clock.advance(30*SECOND);
 assert.equal(h.reads.at(-1).reason,'retry');
 assert.equal(h.live.status().seq,0);

 const slow=await liveRoom();
 slow.server.hang=true;
 slow.send({kind:'message',id:'a',revision:1});
 await slow.clock.advance(SECOND);
 slow.server.hang=false;
 await slow.clock.advance(15*SECOND);
 slow.send({kind:'message',id:'b',revision:2});
 await slow.clock.advance(SECOND);
 assert.ok(slow.reads.length>=4,'a hung read does not block every later one');
});

test('an unordered family (the seller topic) reads on every accepted signal, filtered by the screen',async()=>{
 const h=await liveRoom({ordered:false,onSignal:p=>p.id==='o1'});
 h.send({kind:'express',id:'o2',revision:1734600000000});
 await h.clock.advance(2*SECOND);
 assert.equal(h.reads.length,2,'another order is ignored');
 h.send({kind:'express',id:'o1',revision:1734600000000});
 h.send({kind:'express',id:'o1',revision:1734600000500});
 await h.clock.advance(2*SECOND);
 assert.deepEqual(h.reasons(),['open','subscribed','signal']);
});

test('stop leaves the channel and drops a read that answers late; start on another topic starts afresh',async()=>{
 const h=await liveRoom();
 h.live.seen(4);
 const releases=[];
 h.server.answer=()=>new Promise(r=>{releases.push(()=>r({seq:99}));});
 h.send({kind:'access',id:null,revision:0});await h.clock.flush();
 h.live.start(OTHER);await h.clock.flush();
 assert.equal(h.transport.joins[0].left,true);
 assert.equal(h.joined().topic,OTHER);
 assert.equal(h.live.status().seq,null,'a new room starts without a sequence');
 releases[0]();await h.clock.flush();
 assert.equal(h.live.status().seq===99,false,'the old room answer is not applied to the new room');
 h.live.stop();await h.clock.flush();
 assert.equal(h.live.status().state,'off');
 assert.equal(h.transport.open().length,0);
 assert.deepEqual(h.clock.pending(),[]);
 h.live.dispose();
 assert.equal(h.network.listeners,0,'the network source is released');
});

test('a signal from a channel already left is ignored',async()=>{
 const h=await liveRoom();
 const old=h.joined();
 h.status('CHANNEL_ERROR',Error('socket closed'));await h.clock.flush();
 old.handlers.signal({kind:'message',id:'x',revision:5});
 await h.clock.advance(SECOND);
 assert.equal(h.reads.filter(r=>r.reason==='gap'||r.reason==='signal').length,0);
});

test('the socket retry of every app: min(30 s, 1 s · 2^n) spread ×0.5 to ×1.5',()=>{
 assert.deepEqual([0,1,2,3,4,5,6].map(n=>core.reconnectAfterMs(n,()=>0.5)),[1000,2000,4000,8000,16000,30000,30000]);
 assert.equal(core.reconnectAfterMs(10,()=>0),15000);
 assert.equal(core.reconnectAfterMs(10,()=>0.999999),45000);
});
