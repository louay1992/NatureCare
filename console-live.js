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
const order={
 new:['وصل طلب جديد','وصل طلبان جديدان','طلبات جديدة','طلبًا جديدًا','طلب جديد'],
 entered:['طلب دخل','طلبان دخلا','طلبات دخلت','طلبًا دخل','طلب دخل'],
 left:['طلب خرج','طلبان خرجا','طلبات خرجت','طلبًا خرج','طلب خرج']};
const WORDS={
 orders:order,'captain-requests':order,
 followups:{
  new:['وصلت متابعة جديدة','وصلت متابعتان جديدتان','متابعات جديدة','متابعة جديدة','متابعة جديدة'],
  entered:['متابعة دخلت','متابعتان دخلتا','متابعات دخلت','متابعة دخلت','متابعة دخلت'],
  left:['متابعة خرجت','متابعتان خرجتا','متابعات خرجت','متابعة خرجت','متابعة خرجت']},
 decisions:{
  new:['وصل طلب قرار جديد','وصل طلبا قرار جديدان','طلبات قرار جديدة','طلب قرار جديدًا','طلب قرار جديد'],
  entered:['طلب قرار دخل','طلبا قرار دخلا','طلبات قرار دخلت','طلب قرار دخل','طلب قرار دخل'],
  left:['طلب قرار خرج','طلبا قرار خرجا','طلبات قرار خرجت','طلب قرار خرج','طلب قرار خرج']}};
export function liveLabel(section,kind,n){
 const forms=WORDS[section][kind],rest=n%100;
 const said=n===1?forms[0]:n===2?forms[1]:n+' '+forms[rest>=3&&rest<=10?2:rest>=11?3:4];
 return kind==='new'?said:said+(kind==='left'?' من':'')+' هذا العرض';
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

/* ---------- one list being read ---------- */
// deps: clock; slice() -> {result, loading} of the page's own state, whose result this replaces; read() -> the same page
// from the server; size(), offset(), total(result); key(), what the page asks for (filters and offset); busy(), the
// staff member's own write is on its way; paint(before, after, {gone, whole, fresh}), the page's in-place redraw.
const same=(a,b)=>JSON.stringify(a)===JSON.stringify(b);
// Signals close together are read together: a busy minute costs one read every three seconds, not one for each order.
const GAP_MS=3000;
// How long a quiet read waits for the page's own read or write before it goes on anyway (a room's read has 15 seconds).
const IDLE_MS=8000,STEP_MS=150;
export function listView({clock,slice,size,offset,key,busy,total,read,paint}){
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
  if(reason==='signal'&&lastRead+GAP_MS>clock.now())await pause(lastRead+GAP_MS-clock.now());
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
 // are on the first one, which the page itself opens.
 function show(){
  if(count&&offset()>0)return {first:true};
  const came=arrivals;
  if(!slice().result?.fresh)return {ids:[]};
  begin(slice().result=slice().result.fresh);
  return {ids:came};
 }
 return {sync,hear,refresh,show,status};
}

/* ---------- the rooms ---------- */
// One room per section (live-core.js), joined only while the section is in view and left with it.
// While it is live and quiet a section is still checked now and then, for a signal that was lost on the way.
const SAFETY_MS=5*60000;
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
