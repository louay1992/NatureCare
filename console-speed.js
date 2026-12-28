// The slowest answers this device gave its user, for the diagnostics page: a press is timed from the finger to the next
// picture (vendor/web-vitals.js). They stay on the device: the error reports take fixed kinds of faults, each opens an issue
// of its own, and none has a place for a time. Only the section and the control are written, never a name, a text, a number
// or an address.

/** The control of a press: its kind, and what it does or is called in the code. '' where the press was on nothing. */
export function describe(target){
 const e=target?.closest?.('button,a,summary,input,select,textarea,label,[role],[data-action]');if(!e?.tagName)return '';
 const word=text=>String(text||'').replace(/[^a-z-].*$/is,'').slice(0,40);
 const action=word(e.getAttribute('data-action'))||word(e.getAttribute('name')),kind=word([...e.classList][0]);
 return e.tagName.toLowerCase()+(action?' '+action:kind?' .'+kind:'');
}

const SHELF='naturecare-console-slowest',SLOW=200,ROOM=10,DAYS=30;
const usable=(r,oldest)=>r&&typeof r.route==='string'&&typeof r.control==='string'&&Number.isFinite(r.ms)&&Number.isFinite(r.times)&&typeof r.day==='string'&&r.day>=oldest;
const dayOf=time=>new Date(time).toISOString().slice(0,10);
/** The slowest places of the last thirty days, the slowest first: {route, control, ms, times, day}. */
export function slowest({storage=globalThis.localStorage,now=Date.now()}={}){
 // Storage may be closed, or hold what another version wrote.
 try{const list=JSON.parse(storage.getItem(SHELF)||'[]');return Array.isArray(list)?list.filter(r=>usable(r,dayOf(now-DAYS*864e5))):[];}catch{return [];}
}
/** One more slow answer: a place is kept once, with its slowest time and how many there were. */
export function keepSlow({route,control,ms},{storage=globalThis.localStorage,now=Date.now()}={}){
 if(!(ms>=SLOW))return;
 const list=slowest({storage,now}),same=list.find(r=>r.route===route&&r.control===control);
 if(same)Object.assign(same,{ms:Math.max(same.ms,Math.round(ms)),times:same.times+1,day:dayOf(now)});
 else list.push({route,control,ms:Math.round(ms),times:1,day:dayOf(now)});
 try{storage.setItem(SHELF,JSON.stringify(list.sort((a,b)=>b.ms-a.ms).slice(0,ROOM)));}catch{/* no room: nothing is kept */}
}

/** Starts once the page is usable. The time of a press comes after its answer is drawn, when the control and the section may
    be gone, so both are noted at the press itself. Without the file (no connection) nothing is measured. */
export async function watchSpeed({route,storage=globalThis.localStorage,target=document,load=()=>import('./vendor/web-vitals.js')}){
 let onINP;try{({onINP}=await load());}catch{return;}
 const presses=[],note=e=>{presses.push({at:e.timeStamp,route:route(),control:describe(e.target)});if(presses.length>40)presses.shift();};
 for(const name of ['pointerdown','keydown'])target.addEventListener(name,note,{capture:true,passive:true});
 onINP(({entries=[]})=>{
  const slow=entries.reduce((a,b)=>b.duration>(a?.duration||0)?b:a,null),press=slow&&presses.findLast(p=>p.at<=slow.startTime+1);
  if(press)keepSlow({route:press.route,control:press.control,ms:slow.duration},{storage});
 },{reportAllChanges:true});
}
