// The console's three large lists (products, commerce, catalogue), kept so that the next read brings only what changed
// (20261224002000_console_list_sync.sql, docs/console-kept-lists.ar.md).
//
// Nothing kept is ever shown by itself. Every read still asks the server, which computes the whole answer of this moment
// with the same access check and leaves out what this browser says it holds; the page gets the two put together, exactly
// the whole answer. An answer that does not fit what is held is not used at all: the list is then read whole.
// Balances, custody, payments, orders and every summary are not kept here: they are read whole each time, as before.
//
// What is held of one answer, by the name of each value in it:
//   {hash,text}            a short value: the server's hash of it, and its JSON
//   {marks,order,texts}    a long list: the server's hash of each of its 128 parts, the ids in order, and each part's rows
//                          as JSON. Text, not objects, so whatever the page does to the rows it was given stays there.
const PARTS=128,ID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
const partOf=id=>parseInt(id.slice(-2),16)&(PARTS-1);
const isMap=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const isMark=v=>typeof v==='string'&&v.length<=32;

// What to tell the server is held.
export function knownOf(held){
 if(!held)return null;
 return Object.fromEntries(Object.entries(held).map(([name,v])=>[name,v.marks||v.hash]));
}
// Thousands of rows are read and written in 128 small pieces, with a `yield` after each, so the page can be given a turn
// between them (inTurns below) instead of standing still for all of them.
const sameMarks=marks=>Array.isArray(marks)&&marks.length===PARTS&&marks.every(isMark);
function* wholeList(marks,rows){
 const texts=Array.from({length:PARTS},()=>[]),order=[];
 for(const row of rows){
  if(!ID.test(row?.id))return null;
  order.push(row.id);texts[partOf(row.id)].push(row);
 }
 if(new Set(order).size!==order.length)return null;
 for(let n=0;n<PARTS;n++){texts[n]=JSON.stringify(texts[n]);yield;}
 return {marks,order,texts};
}
// The parts that changed, put into the list held: each row that did not change still follows the row it followed, each
// row sent names the one before it, and the walk from the first must meet every row once.
function* changedList(list,part){
 const marks=[...list.marks],texts=[...list.texts],fresh=new Map();
 const changed=Object.entries(part.marks);
 if(!changed.length)return null;
 for(const [n,mark] of changed){
  if(!/^\d{1,3}$/.test(n)||Number(n)>=PARTS||!isMark(mark))return null;
  marks[n]=mark;fresh.set(Number(n),[]);
 }
 const next=new Map();
 for(let i=0;i<list.order.length;i++)if(!fresh.has(partOf(list.order[i])))next.set(list.order[i-1]??null,list.order[i]);
 for(const entry of part.rows){
  if(!Array.isArray(entry)||entry.length!==2)return null;
  const [previous,row]=entry;
  if(!ID.test(row?.id)||(previous!==null&&!ID.test(previous))||!fresh.has(partOf(row.id))||next.has(previous))return null;
  next.set(previous,row.id);fresh.get(partOf(row.id)).push(row);
 }
 const order=[];
 for(let id=next.get(null);id!==undefined&&order.length<=next.size;id=next.get(id))order.push(id);
 if(order.length!==part.count||next.size!==part.count||new Set(order).size!==part.count)return null;
 for(const [n,rows] of fresh){texts[n]=JSON.stringify(rows);yield;}
 return {marks,order,texts};
}
function* read(v){
 if(!v.marks)return JSON.parse(v.text);
 const rows=new Map();
 for(const text of v.texts){for(const row of JSON.parse(text))rows.set(row.id,row);yield;}
 const list=v.order.map(id=>rows.get(id));
 return rows.size===list.length&&list.every(Boolean)?list:null;
}
// The server's answer put together with what is held: {held,value}, or null when it does not fit.
export function take(held,answer){
 const work=taking(held,answer);
 for(;;){const step=work.next();if(step.done)return step.value;}
}
export function* taking(held,answer){
 if(answer?.schema!==1||!isMap(answer.parts)||!Object.keys(answer.parts).length)return null;
 const next={},value={};
 for(const [name,part] of Object.entries(answer.parts)){
  const had=held?.[name];
  if(!isMap(part))return null;
  if('value' in part){
   if(typeof part.hash==='string')next[name]={hash:part.hash,text:JSON.stringify(part.value)};
   else if(sameMarks(part.marks)&&Array.isArray(part.value))next[name]=yield* wholeList(part.marks,part.value);
   if(!next[name])return null;
   value[name]=part.value;
   continue;
  }
  if(part.same===true)next[name]=had;
  else if(had?.marks&&isMap(part.marks)&&Array.isArray(part.rows)&&Number.isSafeInteger(part.count))next[name]=yield* changedList(had,part);
  if(!next[name])return null;
  value[name]=yield* read(next[name]);
  yield;
  if(value[name]===null&&next[name].marks)return null;
 }
 return {held:next,value};
}
const pause=()=>globalThis.scheduler?.yield?scheduler.yield():new Promise(done=>setTimeout(done,0));
async function inTurns(work){
 for(let at=performance.now();;){
  const step=work.next();
  if(step.done)return step.value;
  if(performance.now()-at>12){await pause();at=performance.now();}
 }
}

// What is held as one text and back: a line that says what follows, then each value's JSON as it is.
export function pack(held){
 const head=[],pieces=[];
 for(const [name,v] of Object.entries(held)){
  head.push(v.marks?[name,v.marks,v.order,v.texts.map(t=>t.length)]:[name,v.hash,v.text.length]);
  pieces.push(...(v.marks?v.texts:[v.text]));
 }
 return [JSON.stringify(head),'\n',...pieces];
}
export function unpack(text){
 let at=text.indexOf('\n')+1;
 const next=length=>text.slice(at,at+=length),held={};
 for(const [name,mark,second,lengths] of JSON.parse(text.slice(0,at)))
  held[name]=lengths?{marks:mark,order:second,texts:lengths.map(next)}:{hash:mark,text:next(second)};
 if(at!==text.length)throw Error('Incomplete');
 return held;
}

// ---- On this browser between visits, for one full administrator at a time ----
// Encrypted with a key that never leaves the browser's own storage (as the captain's copy is, offline-data.js), under
// the account's id. Signing out, another account, or an account that is no longer a full administrator erases it.
const STORE='kept',TOP_CHARS=48e6;
const settled=request=>new Promise((resolve,reject)=>{request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);});
export class KeptShelf{
 constructor(name='naturecare-console'){this.name=name;}
 async open(){
  return this.db??=new Promise((resolve,reject)=>{
   const request=indexedDB.open(this.name,1);
   request.onupgradeneeded=()=>request.result.createObjectStore(STORE,{keyPath:'key'});
   request.onsuccess=()=>{request.result.onversionchange=()=>request.result.close();resolve(request.result);};
   request.onerror=()=>reject(request.error);
   request.onblocked=()=>reject(Error('blocked'));
  });
 }
 async store(mode){return (await this.open()).transaction(STORE,mode).objectStore(STORE);}
 bound(key,owner){return new TextEncoder().encode(JSON.stringify([key,owner]));}
 // What is kept for this account, by list; another account's is erased first.
 async start(owner){
  const kept=new Map(),mine=await settled((await this.store('readonly')).get('owner'));
  if(mine?.owner===owner){
   this.owner=owner;this.key=mine.cryptoKey;
   // One at a time: together they are megabytes, and the page is still drawing its frame.
   for(const key of await settled((await this.store('readonly')).getAllKeys()))if(key!=='owner')try{
    const {iv,body}=await settled((await this.store('readonly')).get(key));
    const clear=await crypto.subtle.decrypt({name:'AES-GCM',iv,additionalData:this.bound(key,owner)},this.key,body);
    kept.set(key,unpack(new TextDecoder().decode(clear)));
   }catch{/* Unreadable: read whole again. */}
   return kept;
  }
  const cryptoKey=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  const store=await this.store('readwrite');
  store.clear();await settled(store.put({key:'owner',owner,cryptoKey}));
  this.owner=owner;this.key=cryptoKey;
  return kept;
 }
 // An account signs in: what another one kept here goes, whatever the server then answers this one. In one transaction,
 // so what start() puts for this account meanwhile is never taken with it.
 async only(owner){
  const store=await this.store('readwrite'),mine=await settled(store.get('owner'));
  if(mine?.owner!==owner)await settled(store.clear());
 }
 async put(key,held){
  const {owner,key:cryptoKey}=this;if(!owner)return;
  const pieces=pack(held);
  if(pieces.reduce((sum,piece)=>sum+piece.length,0)>TOP_CHARS){await settled((await this.store('readwrite')).delete(key));return;}
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const body=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:this.bound(key,owner)},cryptoKey,await new Blob(pieces).arrayBuffer());
  // Erased, or taken by another account, while this was being written: nothing goes back in.
  const store=await this.store('readwrite'),mine=await settled(store.get('owner'));
  if(this.owner!==owner||mine?.owner!==owner)return;
  await settled(store.put({key,iv,body}));
 }
 async erase(){this.owner=null;this.key=null;await settled((await this.store('readwrite')).clear());}
}

// A storage that does not answer never holds a read back.
const OPEN_MS=800;
const idle=work=>globalThis.requestIdleCallback?requestIdleCallback(work,{timeout:4000}):setTimeout(work,300);
export class KeptLists{
 constructor(shelf=new KeptShelf()){this.shelf=shelf;this.held=new Map();this.on=false;this.session=0;this.waiting=new Set();}
 // From here on this browser keeps lists, for a full administrator the server has just confirmed.
 start(owner){
  if(this.on&&this.owner===owner)return;
  this.on=true;this.owner=owner;this.held=new Map();
  const session=++this.session;
  const opened=this.shelf.start(owner).then(kept=>{
   if(session===this.session)for(const [name,held] of kept)if(!this.held.has(name))this.held.set(name,held);
  }).catch(()=>{});
  this.ready=Promise.race([opened,new Promise(done=>setTimeout(done,OPEN_MS))]);
 }
 // Out of this page's memory. What this browser stores stays, unreadable to any other account, until erase().
 stop(){this.on=false;this.owner=null;this.session++;this.held=new Map();this.waiting.clear();}
 only(owner){return this.shelf.only(owner).catch(()=>{});}
 erase(){this.stop();return this.shelf.erase().catch(()=>{});}
 // One list: `ask` sends what is held and answers with the server's; `whole` reads it as before, for a server without
 // the companion (it answers null then) and for an answer that does not fit.
 async read(name,ask,whole){
  if(!this.on)return whole();
  await this.ready;
  const session=this.session,held=this.held.get(name);
  let got;
  for(const base of held?[held,null]:[null]){
   const answer=await ask(knownOf(base));
   if(answer===null)return whole();
   try{got=await inTurns(taking(base,answer));}catch{got=null;}
   if(got)break;
  }
  if(!got)return whole();
  if(session===this.session&&this.on){
   const changed=!held||Object.keys(got.held).some(k=>got.held[k]!==held[k])||Object.keys(held).some(k=>!(k in got.held));
   this.held.set(name,got.held);
   if(changed)this.keep(name,session);
  }
  return got.value;
 }
 // Written when the page has nothing better to do; several changes in a row are written once.
 keep(name,session){
  if(this.waiting.has(name))return;
  this.waiting.add(name);
  idle(()=>{
   if(!this.waiting.delete(name)||session!==this.session||!this.on)return;
   this.shelf.put(name,this.held.get(name)).catch(()=>{});
  });
 }
}
