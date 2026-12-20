/* Shared test harness for captain-live.js: the browser script loaded as the web app loads it, a fake clock whose timers
   run in time order with promises settled after each one, and a controller wired to a fake private channel, a fake
   server digest and recorded reads. Not a test file itself. */
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
// As captain.html loads them: the shared core (live-core.js) first, as the NatureCareLive global, then the controller.
const context=vm.createContext({module:{exports:{}}});
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','live-core.js'),'utf8'),context);
context.NatureCareLive=context.module.exports;
context.module={exports:{}};
vm.runInContext(fs.readFileSync(path.join(__dirname,'..','captain-live.js'),'utf8'),context);
const live=context.module.exports;

function fakeClock(){
 let now=0,seq=0;const timers=new Map();
 const flush=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));};
 return {
  now:()=>now,random:()=>0.5,
  setTimeout:(fn,ms)=>{const id=++seq;timers.set(id,{at:now+Math.max(0,ms||0),fn,id});return id;},
  clearTimeout:id=>{timers.delete(id);},
  pending:()=>timers.size,
  async advance(ms){
   const end=now+ms;await flush();
   for(;;){
    const next=[...timers.values()].sort((a,b)=>a.at-b.at||a.id-b.id)[0];
    if(!next||next.at>end)break;
    timers.delete(next.id);now=next.at;next.fn();await flush();
   }
   now=end;await flush();
  },
  flush,
 };
}
const baseDigest=()=>({v:1,allowed:true,at:'2026-12-19T10:00:00Z',orders:{open:2,rev:2,last:'2026-12-19T09:00:00Z'},
 payments:{n:1,last:'2026-12-19T08:00:00Z'},prices:{n:0,last:null},notices:{n:3,last:'2026-12-19T09:00:00Z'},
 stock:{n:4,h:'aaa'},express:{shift_until:null,reply_s:null,jobs:0,rev:0,offered_until:null,h:'e0'}});
function harness({legacy=false}={}){
 const clock=fakeClock(),joins=[],digests=[],signals=[],lanes=[],full=[],states=[];
 const server={digest:baseDigest()};
 const transport={join(topic,handlers){const j={topic,handlers,left:false};joins.push(j);return j;},leave(j){j.left=true;}};
 const reads={async digest(){digests.push(clock.now());if(legacy)throw Object.assign(Error('missing'),{code:'PGRST202'});return structuredClone(server.digest);}};
 const apply={
  async signal(kind,id,revision){signals.push({kind,id,revision,at:clock.now()});},
  async lanes(list,ctx){lanes.push({list:[...list].sort(),ctx,at:clock.now()});},
  async full(){full.push(clock.now());},
  loadedAt:()=>0,
 };
 const controller=live.createController({clock,transport,reads,apply,onState:s=>states.push(s)});
 const joined=()=>joins[joins.length-1];
 // apply and reads are returned so a test can make one read fail or hang (they are the objects the controller calls).
 return {clock,joins,digests,signals,lanes,full,states,server,controller,joined,apply,reads,
  status:(s,err)=>joined().handlers.status(s,err),send:p=>joined().handlers.signal(p)};
}
module.exports={live,fakeClock,baseDigest,harness};
