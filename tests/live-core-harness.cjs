/* Shared test harness for live-core.js (spec 1.4 and 1.6 of the team chat Realtime design): the browser script loaded
   as the web apps load it, a fake clock whose timers run in time order with promises settled after each one, a fake
   private channel (up, down, silent, refused, dropped, too many connections) with Presence, a fake network source, and
   a room wired to recorded catch-up reads. Not a test file itself. */
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

function loadCore(){
 const context=vm.createContext({module:{exports:{}}});
 vm.runInContext(fs.readFileSync(path.join(__dirname,'..','live-core.js'),'utf8'),context);
 return context.module.exports;
}
const core=loadCore();

function fakeClock(randoms=[0.5]){
 let now=0,seq=0,draws=0;const timers=new Map();
 const flush=async()=>{for(let i=0;i<20;i++)await new Promise(r=>setImmediate(r));};
 return {
  now:()=>now,
  random:()=>randoms[draws++%randoms.length],
  setTimeout:(fn,ms)=>{const id=++seq;timers.set(id,{at:now+Math.max(0,ms||0),fn,id});return id;},
  clearTimeout:id=>{timers.delete(id);},
  pending:()=>[...timers.values()].map(t=>t.at-now).sort((a,b)=>a-b),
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

/* A private channel per join. A test drives it: status('SUBSCRIBED'), send({kind,id,revision}), sync({...state}).
   mode answers every new join on the next tick: null (the test answers), 'up' (SUBSCRIBED), 'silent' (never answers),
   'down' (CHANNEL_ERROR), 'drop' (TIMED_OUT), 'refuse' (a policy refusal), 'too_many' (the connection cap). */
const ANSWERS={
 up:['SUBSCRIBED'],down:['CHANNEL_ERROR','socket closed'],drop:['TIMED_OUT'],
 refuse:['CHANNEL_ERROR','Unauthorized: You do not have permissions to read from this Channel topic'],
 too_many:['CHANNEL_ERROR','too_many_connections'],
};
function fakeTransport(clock){
 const joins=[],tracks=[];let disconnects=0;
 const transport={
  joins,tracks,mode:null,
  get disconnects(){return disconnects;},
  open:()=>joins.filter(j=>!j.left),
  join(topic,handlers,options){
   const j={topic,handlers,options:options||{},left:false,at:clock.now()};joins.push(j);
   const answer=ANSWERS[transport.mode];
   if(answer)clock.setTimeout(()=>{if(!j.left)handlers.status(answer[0],answer[1]?Error(answer[1]):undefined);},0);
   return j;
  },
  leave(j){j.left=true;},
  track(j,meta){tracks.push({topic:j.topic,meta:{...meta},at:clock.now()});},
  disconnect(){disconnects++;},
 };
 return transport;
}

function fakeNetwork(){
 const listeners=new Set();
 return {
  subscribe(fn){listeners.add(fn);return ()=>listeners.delete(fn);},
  set(on){for(const fn of [...listeners])fn(on);},
  get listeners(){return listeners.size;},
 };
}

/* room(options): reads are recorded as {reason, at}; server.next(reason) answers each read (default: {seq: server.seq}).
   Set server.fail = an error to make reads fail, server.hang = true to make them never answer. */
function room(options={},{randoms}={}){
 const clock=fakeClock(randoms),transport=fakeTransport(clock),network=fakeNetwork();
 const reads=[],states=[],peers=[],signals=[],topics=[];
 const server={seq:0,fail:null,hang:false,answer:null};
 const catchUp=async reason=>{
  reads.push({reason,at:clock.now()});
  if(server.hang)return new Promise(()=>{});
  if(server.fail)throw server.fail;
  return server.answer?server.answer(reason):{seq:server.seq};
 };
 const {onSignal,...rest}=options;
 const live=core.createRoom({
  clock,transport,network,catchUp,
  onSignal:onSignal||(p=>{signals.push(p);}),
  onState:s=>states.push(s),
  // Copied into this realm: the core runs in its own vm context, as the browser script does.
  onPresence:list=>peers.push(JSON.parse(JSON.stringify(list))),
  onTopic:t=>topics.push(t),
  ...rest,
 });
 const joined=()=>transport.joins[transport.joins.length-1];
 return {clock,transport,network,reads,states,peers,signals,topics,server,live,joined,
  reasons:()=>reads.map(r=>r.reason),
  status:(s,err)=>joined().handlers.status(s,err),
  send:p=>joined().handlers.signal(p),
  sync:state=>joined().handlers.presence(state),
 };
}

module.exports={core,loadCore,fakeClock,fakeTransport,fakeNetwork,room};
