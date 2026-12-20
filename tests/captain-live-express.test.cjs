/* The owner's condition for the captain Realtime channels (decision 12, 2026-12-19): an Express offer reaches the
   captain inside its acceptance window even when Realtime is down, refuses the join, dies silently or drops the
   broadcast. express_policy.reply is at least one minute (20261216190000_express_delivery.sql:14), so the shortest
   window is 60 s; the captain must keep at least 20 s to press «قبول». The bound checked here is
   offer created -> controller asks for the Express read -> that read answers (8 s, the authenticated statement
   timeout), for 1,000 random offers per window. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
// As captain.html loads them: the shared core (live-core.js, the NatureCareLive global) first, then the controller.
const context=vm.createContext({});
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','live-core.js'),'utf8'),context);
context.module={exports:{}};
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','captain-live.js'),'utf8'),context);
const live=context.module.exports;

const READ_MS=8000;
// Deterministic pseudo-random numbers, so a failure names its seed.
const rng=seed=>()=>{seed=(seed*1664525+1013904223)>>>0;return seed/2**32;};

async function simulateAsync({windowS,mode,seed}){
 const random=rng(seed);
 let now=0,seq=0;const timers=new Map();
 const clock={now:()=>now,random,setTimeout:(fn,ms)=>{const id=++seq;timers.set(id,{at:now+Math.max(0,ms||0),fn,id});return id;},clearTimeout:id=>timers.delete(id)};
 const offerAt=60_000+Math.floor(random()*30*60_000);
 const shiftUntil=new Date(4*60*60_000).toISOString();
 const digest=()=>({v:1,allowed:true,orders:{open:1,rev:1,last:null},payments:{n:0,last:null},prices:{n:0,last:null},
  notices:{n:0,last:null},stock:{n:0,h:'s'},express:{shift_until:shiftUntil,reply_s:windowS,jobs:now>=offerAt?1:0,
   rev:now>=offerAt?1:0,offered_until:null,h:now>=offerAt?'offer':'none'}});
 let channel=null,seen=null;
 const transport={join(topic,handlers){channel={topic,handlers,open:true};return channel;},leave(c){c.open=false;}};
 // The digest answers after up to 8 s and describes the server at the moment it answers.
 const reads={digest:()=>new Promise(resolve=>clock.setTimeout(()=>resolve(digest()),Math.floor(random()*READ_MS)))};
 const mark=at=>{if(seen===null&&at>=offerAt)seen=at+READ_MS;};
 const apply={
  async signal(kind){if(kind==='express')mark(now);},
  async lanes(list){if(list.includes('express'))mark(now);},
  async full(){},
 };
 const controller=live.createController({clock,transport,reads,apply});
 controller.start('A');
 const failAt=offerAt-Math.floor(random()*10*60_000);
 const at=(t,fn)=>clock.setTimeout(fn,t-now);
 at(Math.floor(random()*2000),()=>{
  if(mode==='refused')channel.handlers.status('CHANNEL_ERROR',Error('too_many_connections'));
  else channel.handlers.status('SUBSCRIBED');
 });
 if(['CLOSED','CHANNEL_ERROR','TIMED_OUT'].includes(mode))at(Math.max(3000,failAt),()=>channel.handlers.status(mode));
 // A socket that died silently: no broadcast and no status until the heartbeat notices, up to two 25 s beats later.
 if(mode==='silent'){at(Math.max(3000,failAt),()=>{channel.dead=true;});at(Math.max(3000,failAt)+50_000,()=>channel.handlers.status('CLOSED'));}
 // A live channel delivers the offer's broadcast in about 300 ms, except when it is dropped.
 if(mode==='live'||mode==='silent')at(offerAt+300,()=>{if(!channel.dead&&channel.open)channel.handlers.signal({kind:'express',id:'o1',revision:1});});
 while(seen===null){
  const next=[...timers.values()].sort((a,b)=>a.at-b.at||a.id-b.id)[0];
  if(!next||next.at>offerAt+windowS*1000)break;
  timers.delete(next.id);now=next.at;next.fn();
  // Let the controller's promises settle before the next timer, as the event loop would.
  for(let i=0;i<30;i++)await Promise.resolve();
 }
 return {offerAt,seen};
}

test('an Express offer reaches the captain with 20 s to spare in every channel state',async()=>{
 for(const windowS of [60,120,600])
  for(const mode of ['live','dropped','CLOSED','CHANNEL_ERROR','TIMED_OUT','refused','silent'])
   for(let seed=1;seed<=1000;seed++){
    const {offerAt,seen}=await simulateAsync({windowS,mode,seed});
    assert.ok(seen!==null,`offer never read: W=${windowS} ${mode} seed ${seed}`);
    assert.ok(seen-offerAt<=(windowS-20)*1000,`W=${windowS} ${mode} seed ${seed}: read after ${(seen-offerAt)/1000} s`);
   }
});
