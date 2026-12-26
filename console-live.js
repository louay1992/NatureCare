// The console's live sections (docs/console-realtime.ar.md): orders, deferred orders, decision requests, captain
// requests and Express hear of a change the moment it is saved, instead of waiting for the staff member's «تحديث».
// The private channel says only which record changed ({kind, id, revision}: 20261224040000_console_live_signals.sql);
// the section then reads its own list again, with the same access check as any other read of it.
//
// What the staff member is reading never moves: a row that changed is updated where it stands, new rows are counted on a
// button and come in when it is pressed, and a row that left the view stays, dimmed, until then.

/* ---------- words ---------- */
// One, two, three to ten, eleven to ninety-nine, whole hundreds: a noun with its adjective or its verb. One new order
// is said with its verb, since «طلب جديد» alone is the name of the button that creates an order.
const he=(one,two,few,many=one,came='وصل')=>({
 new:[`${came} ${one} جديد`,`${came} ${two} جديدان`,`${few} جديدة`,`${many} جديدًا`,`${one} جديد`],
 entered:[`${one} دخل`,`${two} دخلا`,`${few} دخلت`,`${many} دخل`,`${one} دخل`],
 left:[`${one} خرج`,`${two} خرجا`,`${few} خرجت`,`${many} خرج`,`${one} خرج`]});
const she=(one,two,few,came='وصلت')=>({
 new:[`${came} ${one} جديدة`,`${came} ${two} جديدتان`,`${few} جديدة`,`${one} جديدة`,`${one} جديدة`],
 entered:[`${one} دخلت`,`${two} دخلتا`,`${few} دخلت`,`${one} دخلت`,`${one} دخلت`],
 left:[`${one} خرجت`,`${two} خرجتا`,`${few} خرجت`,`${one} خرجت`,`${one} خرجت`]});
const order=he('طلب','طلبان','طلبات','طلبًا');
const WORDS={
 orders:order,'captain-requests':order,home:order,
 followups:she('متابعة','متابعتان','متابعات'),
 decisions:he('طلب قرار','طلبا قرار','طلبات قرار'),
 invoices:she('فاتورة','فاتورتان','فواتير'),
 transfers:she('مناقلة','مناقلتان','مناقلات'),
 stock:he('منتج','منتجان','منتجات','منتجًا','أُضيف'),
 movements:she('حركة','حركتان','حركات','سُجّلت'),
 warehouses:he('مستودع','مستودعان','مستودعات','مستودعًا','أُضيف')};
export function liveLabel(section,kind,n){
 const forms=WORDS[section][kind],rest=n%100;
 const said=n===1?forms[0]:n===2?forms[1]:n+' '+forms[rest>=3&&rest<=10?2:rest>=11?3:4];
 return kind==='new'?said:said+(kind==='left'?' من':'')+' القائمة';
}

// What waits for the administration on the home page; one is named.
const NEED=he('بند','بندان','بنود','بندًا');
export function needLabel(n,name){
 const rest=n%100;
 if(n===1)return 'بند جديد يحتاج تدخلك: '+name;
 if(n===2)return 'بندان جديدان يحتاجان تدخلك';
 return n+' '+(rest>=3&&rest<=10?NEED.new[2]+' تحتاج':(rest>=11?NEED.new[3]:NEED.new[4])+' يحتاج')+' تدخلك';
}

/* ---------- one quiet read against the rows on screen ---------- */
// shown and fresh are the same page of the same list, before and now; heard, the ids named by signals since the page was
// read. The rows keep their places with the values of this moment; arrivals are the ids to bring in on the press, count
// is what the button says, gone the rows on screen that are no longer in this page of the view.
//
// A full page also shifts by itself: a new row pushes the last one to the next page, and a row that left pulls the next
// page's first one in. Neither is news, unless a signal named it. On a later page every row may only have shifted, so new
// ones are counted by how much the whole view grew.
const run=(rows,there,heard)=>{let n=0;while(n<rows.length&&!there.has(rows[rows.length-1-n].id)&&!heard.has(rows[rows.length-1-n].id))n++;return n;};
export function mergeLive({shown,fresh,size,offset,heard,growth}){
 const now=new Map(fresh.map(r=>[r.id,r])),had=new Set(shown.map(r=>r.id));
 const entered=fresh.filter(r=>!had.has(r.id)).map(r=>r.id),missing=shown.filter(r=>!now.has(r.id)).map(r=>r.id);
 const rows=shown.map(r=>now.get(r.id)||r);
 if(offset>0)return {rows,arrivals:[],count:Math.max(0,growth),gone:missing.filter(id=>heard.has(id))};
 let out=fresh.length>=size?run(shown,now,heard):0,up=shown.length>=size?run(fresh,had,heard):0;
 if(out&&up)growth>0?up=0:out=0;
 const pushed=Math.min(out,Math.max(0,entered.length-(missing.length-out)));
 const pulled=Math.min(up,Math.max(0,missing.length-(entered.length-up)));
 const arrivals=entered.slice(0,entered.length-pulled);
 return {rows,arrivals,count:arrivals.length&&Math.max(arrivals.length,growth),gone:missing.slice(0,missing.length-pushed)};
}

// While it is live and quiet a section is still checked now and then, for a signal that was lost on the way. The checks of a
// page's rooms come within moments of each other.
const SAFETY_MS=5*60000,SLACK_MS=20000;

/* ---------- one list being read ---------- */
// deps: clock; slice() -> {result, loading} of the page's own state, whose result this replaces; read() -> the same page
// from the server; size(), offset(), total(result); key(), what the page asks for (filters and offset); busy(), the
// staff member's own write is on its way; paint(before, after, {gone, whole, fresh}), the page's in-place redraw.
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// Signals close together are read together: a busy minute costs one read every three seconds (or the section's own gapMs),
// not one for each order.
const GAP_MS=3000;
// How long a quiet read waits for the page's own read or write before it goes on anyway (a room's read has 15 seconds).
const IDLE_MS=8000,STEP_MS=150;
export function listView({clock,slice,size,offset,key,busy,total,read,paint,gapMs=GAP_MS}){
 let seen=null,base=0,heard=new Set(),arrivals=[],count=0,gone=[],lastRead=-Infinity;
 // How many lists the page has read itself, and what that was when the last signal came.
 let loads=0,mark=null,asked=null;
 const pause=ms=>new Promise(done=>clock.setTimeout(done,ms));
 const status=()=>({count,arrivals,gone});
 // Starts the view again from a list that is on screen as it is.
 function begin(result){seen=result;base=result?total(result):0;heard=new Set();arrivals=[];count=0;gone=[];}
 // The page read its list itself (opened, filtered, paged, «تحديث»).
 function sync(){
  const result=slice().result;
  if(result===seen)return false;
  loads++;asked=key();begin(result);
  return true;
 }
 function hear(id){sync();heard.add(id);mark={loads,loading:slice().loading};}
 async function refresh(reason){
  if(reason==='signal'&&lastRead+gapMs>clock.now())await pause(lastRead+gapMs-clock.now());
  for(let waited=0;(busy()||slice().loading)&&waited<IDLE_MS;waited+=STEP_MS)await pause(STEP_MS);
  sync();
  if(reason==='signal'&&mark&&!mark.loading&&loads>mark.loads)return;
  // A filter or a page the staff member just chose is about to be read by the page itself.
  if(!slice().result||key()!==asked)return;
  const turn=loads,named=[...heard];
  lastRead=clock.now();
  const fresh=await read();
  sync();
  // The page's own read, begun meanwhile, is the newer one.
  if(slice().loading||loads!==turn||key()!==asked)return;
  const before=slice().result;named.forEach(id=>heard.add(id));
  // Nothing on screen to keep in place: the rows of this moment come in as they are.
  if(!before.rows.length&&fresh.rows.length){
   begin(slice().result=fresh);
   paint(before,fresh,{gone,whole:true,fresh:fresh.rows.map(r=>r.id)});
   return;
  }
  const m=mergeLive({shown:before.rows,fresh:fresh.rows,size:size(),offset:offset(),heard,growth:total(fresh)-base});
  const after={...fresh,offset:before.offset,rows:m.rows};
  if(same({...before,fresh:undefined},after)&&same(m.arrivals,arrivals)&&same(m.gone,gone))return;
  ({arrivals,count,gone}=m);
  seen=slice().result={...after,fresh};
  paint(before,seen,{gone});
 }
 // The press on the button: the page of this moment takes the place of the rows on screen. On a later page the new rows
 // are on the first one, which the page itself opens; so it does when nothing is left on that page.
 function show(){
  const came=arrivals,fresh=slice().result?.fresh;
  if(offset()>0&&(count||fresh&&!fresh.rows.length))return {first:true};
  if(!fresh)return {ids:[]};
  begin(slice().result=fresh);
  return {ids:came};
 }
 return {sync,hear,refresh,show,status};
}

/* ---------- a page of counters ---------- */
// The home page is not one list: each of its numbers has its own read. A signal reads only the numbers its section feeds:
// at once after a quiet while, then each number at its own pace.
// sources {name: {read(), gapMs (between two reads), restMs (how old it may get while the live line is down)}};
// feeds {topic: {kind: [names]}}; busy(), a write or the page's own read is on its way; painted(name, what read()
// answered), unless the page was left or read everything itself meanwhile.
const TOGETHER_MS=250,JOINED_MS=400,ENTER_MS=1500,BUSY_MS=500;
export function counters({clock,sources,feeds,busy,painted}){
 const last={},due=new Map(),reading=new Set();let timer=null,on=false,turn=0;
 const names=Object.keys(sources),fed=topic=>[...new Set(Object.values(feeds[topic]||{}).flat())];
 const age=name=>clock.now()-(last[name]??-Infinity);
 // missed: something may have changed that no read holds yet, so the page's own read does not answer it.
 function ask(list,wait,missed=true){
  if(!on)return;
  for(const name of list){
   const at=Math.max(clock.now()+wait,(last[name]??-Infinity)+sources[name].gapMs),was=due.get(name);
   due.set(name,{at:was?Math.min(was.at,at):at,missed:missed||!!was?.missed});
  }
  arm();
 }
 function arm(){
  clock.clearTimeout(timer);timer=null;
  const next=Math.min(...[...due].filter(([name])=>!reading.has(name)).map(([,d])=>d.at));
  if(on&&next<Infinity)timer=clock.setTimeout(run,Math.max(0,next-clock.now()));
 }
 function run(){
  timer=null;
  if(busy()){timer=clock.setTimeout(run,BUSY_MS);return;}
  for(const [name,d] of [...due])if(d.at<=clock.now()&&!reading.has(name)){due.delete(name);void read(name);}
  arm();
 }
 async function read(name){
  const mine=turn;reading.add(name);last[name]=clock.now();
  // One that did not answer keeps what is on screen: it is asked for again with the next change or the next check.
  try{const put=await sources[name].read();if(mine===turn)painted(name,put);else ask([name],0);}catch{}finally{reading.delete(name);arm();}
 }
 return {
  hear(topic,kind){ask(feeds[topic]?.[kind]||[],TOGETHER_MS);},
  // What a room asks for by itself; the signals were heard already.
  read(topic,reason){
   if(reason==='signal')return;
   const old=reason==='fallback'?name=>sources[name].restMs:reason==='safety'?()=>SAFETY_MS:null;
   ask(old?fed(topic).filter(name=>age(name)>=old(name)-SLACK_MS):fed(topic),JOINED_MS);
  },
  enter(){on=true;ask(names,ENTER_MS,false);},
  leave(){on=false;turn++;due.clear();arm();},
  // The page read everything itself: only what may have changed since it asked is read once more, at its pace.
  loaded(){
   turn++;
   for(const name of names){last[name]=clock.now();const d=due.get(name);if(d?.missed)d.at=last[name]+sources[name].gapMs;else due.delete(name);}
   arm();
  }
 };
}

/* ---------- the rooms ---------- */
// One room per section (live-core.js), joined only while the section is in view and left with it.
export function liveRooms({core,clock,transport,read,hear,state}){
 const rooms=new Map();let shown=true,online=true;
 function join(section){
  const room=core.createRoom({clock,transport,ordered:false,safetyMs:SAFETY_MS,
   // The page reads its own first list; the one after the subscription holds what changed in between.
   catchUp:async reason=>{if(reason!=='open')await read(section,reason);},
   onSignal:signal=>hear(section,signal),
   onState:value=>state(section,value)});
  // A section opened while the tab is hidden or offline waits like the others.
  room.foreground(shown);room.online(online);
  rooms.set(section,room);room.start('console:'+section);
 }
 return {
  follow(sections){
   for(const [section,room] of rooms)if(!sections.includes(section)){room.dispose();rooms.delete(section);}
   for(const section of sections)if(!rooms.has(section))join(section);
  },
  visible(on){shown=on;for(const room of rooms.values())room.foreground(on);},
  connected(on){online=on;for(const room of rooms.values())room.online(on);},
  state:section=>rooms.get(section)?.status().state||'off'};
}
