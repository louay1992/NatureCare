// The live sections on screen (docs/console-realtime.ar.md): the connection's state beside the section's title, the
// button that says what is waiting, the rows and the open record updated where they stand, and the notice over a record
// that changed while it was being edited. What is read and when is in console-live.js; this file only draws.
import {icon} from './console-views.js';
import {escapeHTML as E} from './console-model.js';
import {calm,phone} from './console-shell.js';
import {liveLabel,listView,liveRooms} from './console-live.js';

const el=id=>document.getElementById(id);
const parse=html=>{const t=document.createElement('template');t.innerHTML=html;return t.content;};

/* ---------- updating a page in place ---------- */
// The page is drawn from a string, so the same string before and after a change says exactly what to touch: only the
// texts, attributes and elements that differ change, and the rest of the page (an open menu, a scrolled table, the
// focus, a field being typed in) is never rebuilt. What other modules add to the drawn page is skipped.
const FOREIGN='[data-live],.wt-bar,.nc-view-list,.nc-save-view,.console-read-note,.record-back,.nc-sequence,.nc-profile-shortcuts';
const RECORD_KEYS=['rowOrder','opsFollowup','opsDecision','creqRow','exOrder'];
const sign=n=>n.nodeType!==1?String(n.nodeType):[n.nodeName,n.id,n.classList[0]||'',Object.keys(n.dataset).join(),...RECORD_KEYS.map(k=>n.dataset[k]||'')].join('|');
// A table's cells may stand in the staff member's own order (console-daily-tables.js): they are matched by column.
const cells=row=>[...row.children].sort((a,b)=>(a.dataset.wtCol??0)-(b.dataset.wtCol??0));
const own=node=>node.nodeName==='TR'?cells(node):[...node.childNodes].filter(n=>n.nodeType!==1||!n.matches(FOREIGN));
const drawn=node=>node.nodeName==='TR'?[...node.children]:[...node.childNodes];
const words=v=>(v||'').split(/\s+/).filter(Boolean);
function attributes(live,before,after){
 for(const name of new Set([...before.attributes,...after.attributes].map(a=>a.name))){
  const was=before.getAttribute(name),now=after.getAttribute(name);
  if(was===now)continue;
  if(name==='class'){const next=words(now);for(const c of words(was))if(!next.includes(c))live.classList.remove(c);live.classList.add(...next);}
  else if(now===null)live.removeAttribute(name);
  else live.setAttribute(name,now);
 }
}
function children(live,before,after){
 const kids=own(live),was=drawn(before),next=drawn(after);
 if(kids.length!==was.length){live.replaceChildren(...next.map(n=>document.importNode(n,true)));return;}
 const pool=new Map();
 was.forEach((n,i)=>{const k=sign(n);pool.has(k)?pool.get(k).push(i):pool.set(k,[i]);});
 const pairs=next.map(n=>[n,pool.get(sign(n))?.shift()]),kept=new Set(pairs.map(([,i])=>i));
 kids.forEach((node,i)=>{if(!kept.has(i))node.remove();});
 let last=null;
 for(const [n,i] of pairs){
  const node=i===undefined?document.importNode(n,true):kids[i];
  if(i!==undefined)patch(node,was[i],n);
  if(live.nodeName!=='TR'){
   let at=last?last.nextSibling:live.firstChild;
   while(at&&at!==node&&at.nodeType===1&&at.matches(FOREIGN))at=at.nextSibling;
   if(at!==node)live.insertBefore(node,at);
  }else if(i===undefined)live.append(node);
  last=node;
 }
}
function patch(live,before,after){
 if(before.isEqualNode(after))return;
 if(live.nodeType!==1){live.data=after.data;return;}
 attributes(live,before,after);
 children(live,before,after);
}
/** Brings live (drawn from `before`) to `after`; both are HTML. False when live no longer matches what was drawn. */
export function patchHTML(live,before,after){
 const was=parse(before),now=parse(after);
 if(own(live).length!==was.childNodes.length)return false;
 const focused=document.activeElement,key=live.contains(focused)&&focused.dataset?.action?`[data-action="${CSS.escape(focused.dataset.action)}"][data-value="${CSS.escape(focused.dataset.value||'')}"]`:null;
 children(live,was,now);
 if(key&&!focused.isConnected)live.querySelector(key)?.focus({preventScroll:true});
 return true;
}

/* ---------- small marks ---------- */
// A row or a field that just changed is tinted, then the tint goes; with reduced motion it is there and then it is not.
const TINT_MS=2600;
export function tint(nodes){
 for(const node of nodes){
  node.classList.remove('live-changed');void node.offsetWidth;node.classList.add('live-changed');
  clearTimeout(node.liveTint);node.liveTint=setTimeout(()=>node.classList.remove('live-changed'),TINT_MS);
 }
}
const STATES={
 live:{text:'مباشر',hint:'يصل كل تغيير في هذا القسم لحظة حفظه.'},
 joining:{text:'يتصل…',hint:'جارٍ فتح الاتصال المباشر.'},
 fallback:{text:'كل 30 ثانية',said:'يُحدَّث كل 30 ثانية',hint:'الاتصال المباشر متوقف الآن، فيُحدَّث القسم كل 30 ثانية حتى يعود.'},
 offline:{text:'لا اتصال',said:'لا يوجد اتصال بالإنترنت',hint:'انقطع الإنترنت. يُحدَّث القسم فور عودته.'}};
const stateMark=(state,online)=>{
 const s=STATES[!online?'offline':state];
 return s?`<span class="live-state" data-state="${online?state:'offline'}" title="${E(s.hint)}"><i aria-hidden="true"></i><span aria-hidden="true">${E(s.text)}</span><span class="sr-only">${E(s.said||s.text)}</span></span>`:'';
};

/* ---------- the live sections ---------- */
// The shared room and channel files. One that was lost on a weak network is asked for again, under another address since
// a browser may keep the failure of the first; until then the section works as it did, by its own reads.
const RETRY_MS=[3000,10000,30000];
async function load(name,wanted){
 for(let turn=0;wanted();turn++){
  try{await import('./'+name+(turn?'?again='+turn:''));return;}
  catch{await new Promise(done=>setTimeout(done,RETRY_MS[Math.min(turn,RETRY_MS.length-1)]));}
 }
}
const NOTICE={
 order:['تغيّر هذا الطلب أثناء التعديل','احفظ بعد مراجعة آخر نسخة حتى لا يضيع التغيير الجديد.'],
 followup:['تغيّرت هذه المتابعة','افتح آخر نسخة لترى الموعد الجديد.','لم تعد هذه المتابعة في القائمة','سُلّم الطلب أو أُغلقت متابعته أو تغيّر قسمها.'],
 decision:['تغيّر طلب القرار أثناء كتابة الرد','راجع آخر نسخة قبل الإرسال.','خرج طلب القرار من هذه القائمة','رُدّ عليه أو أُغلق من شخص آخر. راجعه قبل الإرسال.'],
 creq:['تغيّر هذا الطلب قبل قرارك','راجع آخر نسخة قبل الاعتماد أو الرفض.']};
/* host: state, sections {name: {route, attr, slice, size, offset, key, total, plain(), read(), first()}}, html() (the
   page as drawn now), render(), busy(), held() (the open record is being edited), current() (the open record {kind, id}),
   drawing() (grows each time the sheet is drawn anew), reopen(kind, id), canRead(route) */
export function consoleLive(host){
 const {sections}=host,clock={now:()=>Date.now(),random:Math.random,setTimeout:(f,ms)=>setTimeout(f,ms),clearTimeout:t=>clearTimeout(t)};
 const views={},records=new Map(),marks=[];let rooms=null,starting=0,online=true,express=null,due=false,wasLive=false,joiningSince=0,joiningTimer=null,painted=null;
 const here=()=>Object.keys(sections).find(name=>sections[name].route===host.state.route)||null;
 for(const [name,s] of Object.entries(sections))views[name]=listView({clock,...s,busy:host.busy,paint:(before,after,info)=>paintList(name,before,after,info)});

 /* ---------- the list ---------- */
 const row=(root,name,id)=>[...root.querySelectorAll(`[${sections[name].attr}="${CSS.escape(id)}"]`)];
 function paintList(name,before,after,info){
  const page=el('page'),slice=sections[name].slice();
  if(name!==here()||!page)return;
  if(info.whole)host.render();
  else{
   slice.result=before;const was=host.html();slice.result=after;const now=host.html();
   if(!patchHTML(page,was,now))host.render();
   const a=parse(was),b=parse(now);
   tint(after.rows.filter(r=>{const x=row(a,name,r.id)[0],y=row(b,name,r.id)[0];return x&&y&&!x.isEqualNode(y);}).flatMap(r=>row(page,name,r.id)));
  }
  if(info.fresh)tint(info.fresh.flatMap(id=>row(page,name,id)));
  chrome();
 }
 // The rows that left the view stay readable but step back until the staff member refreshes the list.
 function markGone(name){
  const page=el('page');if(!page)return;
  const gone=new Set(name?views[name].status().gone:[]);
  for(const node of page.querySelectorAll('.live-gone'))if(!gone.has(node.getAttribute(sections[name]?.attr)))node.classList.remove('live-gone'),node.removeAttribute('title');
  for(const id of gone)for(const node of row(page,name,id)){node.classList.add('live-gone');node.title='خرج من هذا العرض بعد آخر تغيير';}
 }
 function showNew(){
  const name=here();if(!name||host.busy())return;
  const table=document.querySelector('#page .wt-scroll'),top=table?.scrollTop||0,y=scrollY;
  const answer=views[name].show();
  if(answer.first){sections[name].first();window.scrollTo({top:0,behavior:'instant'});return;}
  host.render();
  const rows=answer.ids.flatMap(id=>row(el('page'),name,id)),first=rows[0],scroller=document.querySelector('#page .wt-scroll');
  if(!first){if(scroller)scroller.scrollTop=top;window.scrollTo({top:y,behavior:'instant'});return;}
  const behavior=calm()?'instant':'smooth';
  if(first.matches(':first-child')){scroller?.scrollTo({top:0,behavior:'instant'});window.scrollTo({top:0,behavior});}
  else first.scrollIntoView({block:'center',behavior});
  tint(rows);
  (first.matches('button')?first:first.querySelector('button'))?.focus({preventScroll:true});
 }

 /* ---------- the state beside the title, and the button ---------- */
 const add=node=>{marks.push(node);return node;};
 function parts(){
  const bar=document.querySelector('.topbar');if(!bar)return null;
  let slot=bar.querySelector('.live-slot');
  if(!slot){
   slot=add(document.createElement('div'));slot.className='live-slot';slot.dataset.live='';
   bar.querySelector('.breadcrumbs').after(slot);
   const strip=add(document.createElement('div'));strip.className='live-strip';strip.dataset.live='';
   (bar.closest('.workspace')||document.body).append(strip);
   const said=add(document.createElement('p'));said.className='sr-only live-said';said.dataset.live='';said.setAttribute('role','status');
   (bar.closest('.workspace')||document.body).append(said);
  }
  return {slot,strip:document.querySelector('.live-strip'),said:document.querySelector('.live-said')};
 }
 const say=text=>{const p=document.querySelector('.live-said');if(p)p.textContent=text;};
 let shownText='';
 function chrome(){
  const p=parts();if(!p)return;
  const name=here(),state=name&&rooms?rooms.state(name):'off';
  // A quick join shows nothing: «يتصل…» appears only when it takes a moment.
  if(state==='joining'&&online){
   if(!joiningSince){joiningSince=Date.now();clearTimeout(joiningTimer);joiningTimer=setTimeout(chrome,1500);}
  }else{joiningSince=0;clearTimeout(joiningTimer);}
  const waiting=state==='joining'&&online&&Date.now()-joiningSince<1400;
  const html=name&&rooms&&!waiting&&state!=='off'?stateMark(state==='paused'?'fallback':state,online):'';
  const sign=p.slot.querySelector('.live-state');
  if((sign?.dataset.state||'')!==(html&&parse(html).firstChild.dataset.state||'')){sign?.remove();if(html)p.slot.insertAdjacentHTML('afterbegin',html);}
  const s=name?views[name].status():{count:0,arrivals:[],gone:[]},plain=name&&sections[name].plain();
  const text=s.count?liveLabel(name,plain?'new':'entered',s.count):s.gone.length?liveLabel(name,'left',s.gone.length):'';
  const home=phone()?p.strip:p.slot;
  let button=document.querySelector('.live-new');
  if(button&&button.parentElement!==home){button.remove();button=null;}
  if(!button){
   button=document.createElement('button');button.type='button';button.className='live-new';button.dataset.live='';button.onclick=showNew;
   button.innerHTML='<span class="live-new-icon"></span><span class="live-new-text"></span>';button.hidden=true;home.append(button);
  }
  const shelf=document.querySelector('#page .orders-bar-end');
  document.documentElement.style.setProperty('--live-shelf',(phone()&&shelf&&getComputedStyle(shelf).position==='fixed'?shelf.offsetHeight:0)+'px');
  if(text){
   const down=s.count&&s.arrivals.length&&sections[name].slice().result?.fresh?.rows[0]?.id!==s.arrivals[0];
   button.querySelector('.live-new-icon').innerHTML=icon(s.count?down?'caret-down':'caret-up':'arrows-clockwise');
   button.querySelector('.live-new-text').textContent=s.count?text:text+' · تحديث';
   button.hidden=false;
   if(text!==shownText)say(text);
  }else button.hidden=true;
  p.strip.classList.toggle('is-on',!!text&&phone());
  document.documentElement.classList.toggle('live-waiting',!!text&&phone());
  shownText=text;
  markGone(name);
  express?.paint(rooms?.state('express')||'off',online);
 }
 function heard(name,state){
  if(name===here()){
   // Said only when a working connection is lost or comes back, never on the way in.
   if(state==='live'){if(wasLive==='lost')say('عاد التحديث المباشر.');wasLive='live';}
   else if((state==='fallback'||state==='paused')&&wasLive==='live'&&!document.hidden){wasLive='lost';say(online?'توقف التحديث المباشر. يُحدَّث القسم كل 30 ثانية حتى يعود.':'لا يوجد اتصال بالإنترنت.');}
  }
  chrome();
 }

 /* ---------- the open record ---------- */
 const PARTS='.detail-block,.detail-status,.transfer-facts,.creq-amount-card';
 const keyOf=r=>r&&r.kind+':'+r.id;
 // A sheet drawn anew with something else over the same record (a form, another tool) is no longer followed.
 const opened=()=>{const r=host.current(),entry=r&&records.get(keyOf(r));return entry&&entry.drawing===host.drawing()?{...r,...entry,entry}:null;};
 async function refreshRecord(){
  for(let i=0;i<40&&host.busy();i++)await new Promise(done=>setTimeout(done,150));
  const r=opened();if(!r)return;
  const next=await r.read(r.data);
  const now=opened();
  if(!next||!now||now.entry!==r.entry||host.busy())return;
  // Opened straight into its editor: this first answer is what the editor was drawn from.
  if(r.html==null&&!next.gone){Object.assign(r.entry,next);return;}
  // `entry` stays what is drawn; what the notice speaks of waits beside it, so going back a level draws it then.
  const told=r.entry.waiting;
  if(!next.gone&&next.html===(told||r).html){if(!told)Object.assign(r.entry,next);return;}
  if(next.gone&&told?.gone)return;
  if(next.gone||host.held()){r.entry.waiting=next;notice(r,next);return;}
  Object.assign(r.entry,next,{waiting:null});
  const sheet=el('sheet'),before=parse(r.html);
  if(!patchHTML(sheet,r.html,next.html)){void host.reopen(r.kind,r.id);return;}
  const was=new Set([...before.querySelectorAll(PARTS)].map(n=>n.outerHTML));
  const parts=sheet.querySelectorAll(PARTS);
  tint([...parse(next.html).querySelectorAll(PARTS)].map((n,i)=>was.has(n.outerHTML)?null:parts[i]).filter(Boolean));
  next.painted?.();
  say('حُدّث السجل المفتوح بآخر تغيير.');
 }
 // Over a record being edited: nothing typed is touched. It stands on the footer, so no field moves under the hand.
 function notice(r,next){
  const sheet=el('sheet'),[changed,then,gone,why]=NOTICE[r.kind];
  sheet.querySelector('.live-notice')?.remove();
  const box=document.createElement('div');box.className='live-notice';box.dataset.live='';box.setAttribute('role','status');
  box.innerHTML=`${icon('warning-circle')}<div class="live-notice-text"><b>${E(next.gone?gone:changed)}</b><small>${E(next.gone?why:next.said||then)}</small></div><div class="live-notice-actions">${next.gone?'':`<button type="button" class="button secondary" data-live-latest>عرض آخر نسخة</button>`}<button type="button" class="button text" data-live-keep>${next.gone?'حسنًا':'متابعة التعديل'}</button></div>`;
  box.querySelector('[data-live-latest]')?.addEventListener('click',()=>void host.reopen(r.kind,r.id));
  box.querySelector('[data-live-keep]').onclick=()=>{box.remove();sheet.querySelector('.sheet-footer .button')?.focus({preventScroll:true});};
  const footer=[...sheet.querySelectorAll('.sheet-footer')].pop();
  if(footer){box.style.setProperty('--live-foot',footer.offsetHeight+'px');footer.before(box);}else sheet.append(box);
 }

 /* ---------- rooms ---------- */
 function wanted(){
  const list=new Set(),name=here(),r=opened();
  if(name&&host.canRead(sections[name].route))list.add(name);
  if(r)list.add(r.section);
  if(express?.open())list.add('express');
  return [...list];
 }
 function hear(name,signal){
  if(name==='express')return true;
  const r=opened(),mine=r?.section===name&&(signal.id==null||signal.id===r.id),listed=name===here();
  if(!mine&&!listed)return false;
  if(mine)due=true;
  if(listed)views[name].hear(signal.id);
  return true;
 }
 async function read(name,reason){
  if(name==='express'){await express?.refresh();return;}
  const list=name===here()?views[name].refresh(reason):null;
  const failed=(await Promise.allSettled([list,record(name,reason,list)])).find(x=>x.status==='rejected');
  chrome();
  if(failed)throw failed.reason;
 }
 // The open record's part of the same read. One drawn from its row waits for the list, and may have been come back to
 // meanwhile; any other is read by itself, when the signal named it.
 async function record(name,reason,list){
  if(opened()?.section!==name||opened().listed)await list;
  const r=opened();
  if(r?.section!==name||!(r.listed||due||reason!=='signal'))return;
  due=false;
  await refreshRecord();
 }
 function follow(){
  if(!rooms)return;
  rooms.follow(wanted());chrome();
 }
 const shown=()=>rooms?.visible(!document.hidden),connection=on=>()=>{online=on;rooms?.connected(on);chrome();};
 const events=[[document,'visibilitychange',shown],[window,'online',connection(true)],[window,'offline',connection(false)]];
 let listening=false;
 return {
  /** After the console is drawn for a signed-in account: opens nothing until a live section is in view. */
  async start(client){
   const turn=++starting;
   if(typeof client.channel!=='function')return;
   const wanted=()=>turn===starting;
   await load('live-core.js',wanted);await load('captain-live.js',wanted);
   if(!wanted())return;
   online=navigator.onLine!==false;
   rooms=liveRooms({core:globalThis.NatureCareLive,clock,transport:globalThis.CaptainLive.createTransport(client),read,hear,state:heard});
   rooms.connected(online);shown();
   if(!listening){listening=true;for(const [target,type,fn] of events)target.addEventListener(type,fn);}
   follow();
  },
  stop(){
   ++starting;rooms?.follow([]);rooms=null;records.clear();express=null;wasLive=false;shownText='';clearTimeout(joiningTimer);joiningSince=0;
   if(listening){listening=false;for(const [target,type,fn] of events)target.removeEventListener(type,fn);}
   for(const node of marks.splice(0))node.remove();
   document.documentElement.classList.remove('live-waiting');
  },
  /** After every draw of the page. */
  painted(){
   const name=here();
   if(name)views[name].sync();
   if(name!==painted){painted=name;wasLive=false;shownText='';say('');}
   follow();
  },
  /** What the open record was drawn from: {section, html, data, read(data) -> {html, data, said?, gone?, painted?} | null,
      listed: its data comes with the list}. null: it is being opened again. */
  record(kind,id,entry){
   if(entry)records.set(kind+':'+id,{...entry,drawing:host.drawing()});else records.delete(kind+':'+id);
   follow();
  },
  /** The record's editor took its place, or back returned to it: it is followed on from what was last drawn. */
  resume(kind,id,entry){
   const known=records.get(kind+':'+id);
   if(known){known.drawing=host.drawing();known.waiting=null;}
   if(known||entry)this.record(kind,id,known||entry);
   if(known&&rooms)void refreshRecord().catch(()=>{});
  },
  closed(){records.clear();follow();},
  /** The Express dialog: {open(), refresh(), paint(state, online)}; null when it closes. */
  express(panel){express=panel;follow();},
  /** The open record's row as last read, or null when it left the list. */
  row(name,id){const r=sections[name].slice().result;return [...(r?.fresh?.rows||[]),...(r?.rows||[])].find(x=>x.id===id&&!views[name].status().gone.includes(id))||null;},
  // For a list that draws itself (Express): the same words, marks and in-place drawing.
  stateMark,label:liveLabel,patch:patchHTML,tint,above:`<button type="button" class="live-new" hidden>${icon('caret-up')}<span class="live-new-text"></span></button>`};
}
