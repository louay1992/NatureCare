// The live sections on screen (docs/console-realtime.ar.md): the connection's state beside the section's title, the
// button that says what is waiting, the rows and the open record updated where they stand, and the notice over a record
// that changed while it was being edited. What is read and when is in console-live.js; this file only draws.
import {icon} from './console-views.js';
import {escapeHTML as E} from './console-model.js';
import {calm,phone} from './console-shell.js';
import {liveLabel,listView,liveRooms,counters} from './console-live.js';

const el=id=>document.getElementById(id);
const parse=html=>{const t=document.createElement('template');t.innerHTML=html;return t.content;};

/* ---------- updating a page in place ---------- */
// The page is drawn from a string, so the same string before and after a change says exactly what to touch: only the
// texts, attributes and elements that differ change, and the rest of the page (an open menu, a scrolled table, the
// focus, a field being typed in) is never rebuilt. What other modules add to the drawn page is skipped.
const FOREIGN='[data-live],.wt-bar,.wt-open,.nc-view-list,.nc-save-view,.nc-scope-filter,.filter-bar,.console-read-note,.record-back,.nc-sequence,.nc-profile-shortcuts,.number-orders,[data-call-place=order],[data-pass]';
const RECORD_KEYS=['rowOrder','opsFollowup','opsDecision','creqRow','exOrder','invoiceRow','transferRow','stockRow','movementRow','warehouseRow','homeOrder','subRow','transferOperation','pickRow'];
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
 // The cells of a row may stand in the staff member's own order, and keep the number of their column: each is changed where it
 // is, and a row with other cells is made anew.
 const row=live.nodeName==='TR';
 if(kids.length!==was.length||row&&(was.length!==next.length||next.some((n,i)=>n.nodeName!==was[i].nodeName))){live.replaceChildren(...next.map(n=>document.importNode(n,true)));return;}
 if(row){next.forEach((n,i)=>patch(kids[i],was[i],n));return;}
 const pool=new Map();
 was.forEach((n,i)=>{const k=sign(n);pool.has(k)?pool.get(k).push(i):pool.set(k,[i]);});
 const pairs=next.map(n=>[n,pool.get(sign(n))?.shift()]),kept=new Set(pairs.map(([,i])=>i));
 kids.forEach((node,i)=>{if(!kept.has(i))node.remove();});
 let last=null;
 for(const [n,i] of pairs){
  const node=i===undefined?document.importNode(n,true):kids[i];
  if(i!==undefined)patch(node,was[i],n);
  let at=last?last.nextSibling:live.firstChild;
  while(at&&at!==node&&at.nodeType===1&&at.matches(FOREIGN))at=at.nextSibling;
  if(at!==node)live.insertBefore(node,at);
  last=node;
 }
}
/** Brings `live`, drawn from the element `before`, to the element `after`. */
export function patch(live,before,after){
 if(before.isEqualNode(after))return;
 if(live.nodeType!==1){live.data=after.data;return;}
 attributes(live,before,after);
 children(live,before,after);
}
/** Brings live (drawn from `before`) to `after`; both are HTML. False when live no longer matches what was drawn. */
let read={html:null};// What it was brought to last is what it is drawn from next: read once.
export function patchHTML(live,before,after){
 const was=read.html===before?read.tree:parse(before),now=parse(after);
 read={html:after,tree:now};
 if(own(live).length!==was.childNodes.length)return false;
 const focused=document.activeElement,key=live.contains(focused)&&focused.dataset?.action?`[data-action="${CSS.escape(focused.dataset.action)}"][data-value="${CSS.escape(focused.dataset.value||'')}"]`:null;
 children(live,was,now);
 if(key&&!focused.isConnected)live.querySelector(key)?.focus({preventScroll:true});
 return true;
}


const takeFocus=node=>{
 if(!node)return;
 if(!node.matches('button'))node.tabIndex=-1;
 node.focus({preventScroll:true});
};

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
 fallback:{text:every=>`يُحدَّث كل ${every}`,hint:(every,pace)=>`الاتصال المباشر متوقف الآن. ${pace} حتى يعود.`},
 offline:{text:'لا اتصال',said:'لا يوجد اتصال بالإنترنت',hint:'انقطع الإنترنت. يُحدَّث القسم فور عودته.'}};
// A section's own words: every, how often it is read while the live line is down, and pace, the same in a sentence where
// its parts differ; hints {state: what it means in it}.
const HALF_MINUTE='30 ثانية';
const paceOf=({every=HALF_MINUTE,pace}={})=>pace||`يُحدَّث القسم كل ${every}`;
const stateMark=(state,online,section={})=>{
 const {every=HALF_MINUTE,hints={}}=section,now=online?state:'offline',s=STATES[now],word=x=>typeof x==='function'?x(every,paceOf(section)):x;
 return s?`<span class="live-state" data-state="${now}" title="${E(hints[now]||word(s.hint))}"><i aria-hidden="true"></i><span aria-hidden="true">${E(word(s.text))}</span><span class="sr-only">${E(s.said||word(s.text))}</span></span>`:'';
};

/* ---------- the live sections ---------- */
// The shared room and channel files, loaded once a live section can be opened. One that was lost on a weak network is asked
// for again; until then the section works as it did, by its own reads. Each is named in full from this file's own address, so
// whoever publishes the console finds them.
const RETRY_MS=[3000,10000,30000];
const FILES=[['NatureCareLive',new URL('./live-core.js',import.meta.url)],['CaptainLive',new URL('./captain-live.js',import.meta.url)]];
const script=address=>new Promise((done,failed)=>{
 const node=document.createElement('script');node.src=address;
 node.onload=()=>{node.remove();done();};node.onerror=()=>{node.remove();failed();};
 document.head.append(node);
});
async function load([name,address],wanted){
 for(let turn=0;wanted()&&!globalThis[name];turn++){
  await script(address).catch(()=>{});
  if(!globalThis[name])await new Promise(done=>setTimeout(done,RETRY_MS[Math.min(turn,RETRY_MS.length-1)]));
 }
}
// [what happened, what showing it means, the button that goes on; then the same for a record that left its list]
const NOTICE={
 order:['تغيّر هذا الطلب أثناء التعديل','يلزم مراجعة آخر نسخة قبل الحفظ. عرضها يغلق التعديل الحالي.','متابعة التعديل'],
 followup:['تغيّرت هذه المتابعة','عرض آخر نسخة يغلق التعديل الحالي.','متابعة التعديل','لم تعد هذه المتابعة في القائمة','سُلّم الطلب أو أُغلقت متابعته أو تغيّر قسمها.'],
 decision:['تغيّر طلب القرار أثناء كتابة الرد','يلزم مراجعة آخر نسخة قبل الإرسال. عرضها يغلق الرد الحالي.','متابعة الرد','خرج طلب القرار من هذه القائمة','رُدّ عليه أو أُغلق من شخص آخر. يلزم مراجعته قبل الإرسال.'],
 creq:['تغيّر هذا الطلب قبل قرارك','يلزم مراجعة آخر نسخة قبل الاعتماد أو الرفض.','متابعة القرار'],
 invoice:['تغيّرت هذه الفاتورة وأنت تراجعها','يلزم مراجعة آخر نسخة قبل الاعتماد أو الرفض.','متابعة المراجعة'],
 transfer:['تغيّرت هذه المناقلة أثناء عملك عليها','يلزم مراجعة آخر نسخة قبل الحفظ. عرضها يغلق النموذج الحالي.','متابعة العمل']};
/* host: state, html() (the page as drawn now), render(), busy(), held() (the open record is being edited), current() (the
   open record {kind, id}), heard(topic, id) (a change was signalled in a room it is in, id null when it names none) and
   listed(name, rows) (rows of a list that a live read brought), drawing() (grows each time the sheet is drawn anew), reopen(kind, id), canRead(route), and
   sections {name: {route, attr, slice, size, offset, key, total, plain(), read(), first()}}. A section may also have:
   active(), when its route shows more than one list; topics, the channels it hears when they are not its own name;
   hears(signal), false for one that cannot touch what is on screen; gapMs (listView); extra(value), what the page draws
   beside the rows, read with them; every and hints, its words for the connection; and a page that is not one list:
   counters {sources, feeds} (console-live.js), whose read() answers with a function that puts what was read into the
   page's state (the source with `list` reads the section's own rows instead), and paint(put), which calls it, brings the
   page on screen to it in place and answers with what to say. */
export function consoleLive(host){
 const {sections}=host,clock={now:()=>Date.now(),random:Math.random,setTimeout:(f,ms)=>setTimeout(f,ms),clearTimeout:t=>clearTimeout(t)};
 const views={},records=new Map(),marks=[];let rooms=null,starting=0,online=true,express=null,due=false,wasLive=false,joiningSince=0,joiningTimer=null,painted=null,synced=null;
 const here=()=>Object.keys(sections).find(name=>sections[name].active?sections[name].active():sections[name].route===host.state.route)||null;
 const topicsOf=name=>sections[name].topics||[name],listens=(name,topic)=>!!name&&topicsOf(name).includes(topic);
 const pages={};
 for(const [name,s] of Object.entries(sections)){
  views[name]=listView({clock,...s,busy:host.busy,paint:(before,after,info)=>paintList(name,before,after,info)});
  if(s.counters)pages[name]=counters({clock,feeds:s.counters.feeds,busy:()=>document.hidden||host.busy()||s.slice().loading,
   painted:(key,put)=>{if(put&&name===here()){draw(name,put);chrome();}},
   sources:Object.fromEntries(Object.entries(s.counters.sources).map(([key,source])=>[key,source.list?{...source,read:()=>views[name].refresh('check')}:source]))});
 }
 // Several rooms make one page: it is live when all of them are.
 const ORDER=['fallback','paused','joining','off','live'];
 const stateOf=name=>{const all=topicsOf(name).map(topic=>rooms.state(topic));return ORDER.find(state=>all.includes(state));};

 /* ---------- the list ---------- */
 const row=(root,name,id)=>[...root.querySelectorAll(`[${sections[name].attr}="${CSS.escape(id)}"]`)];
 function paintList(name,before,after,info){
  const page=el('page'),slice=sections[name].slice();
  if(name!==here()||!page)return;
  if(sections[name].paint){slice.result=before;draw(name,()=>{slice.result=after;});chrome();return;}
  if(info.whole){sections[name].extra?.(after.extra);host.render();}
  else{
   slice.result=before;const was=host.html();slice.result=after;sections[name].extra?.(after.extra);const now=host.html();
   if(!patchHTML(page,was,now))host.render();
   host.drawn?.();
   const a=parse(was),b=parse(now);
   tint(after.rows.filter(r=>{const x=row(a,name,r.id)[0],y=row(b,name,r.id)[0];return x&&y&&!x.isEqualNode(y);}).flatMap(r=>row(page,name,r.id)));
  }
  if(info.fresh)tint(info.fresh.flatMap(id=>row(page,name,id)));
  chrome();host.listed?.(name,after.rows);
 }
 // The page after `put` changed its state: in place where the section draws itself, whole otherwise.
 function draw(name,put){
  if(!sections[name].paint){put();host.render();return;}
  const said=sections[name].paint(put);
  if(said)sayCount(said,undefined,told.need);
 }
 // The rows that left the view stay where they are and say so in place of their state, so no row changes its height, until
 // the staff member refreshes the list.
 const markOf=node=>{const at=node.querySelector('[data-live-state]')||node;return at.querySelector('.status-pill,.badge')||(at===node?node.querySelector('td:last-child'):at);};
 const mark=(at,left)=>{if(!at)return;at.style.minHeight=at.offsetHeight+'px';at.dataset.left=left;at.classList.add('live-gone-mark');};
 const unmark=at=>{if(!at)return;at.style.minHeight='';delete at.dataset.left;at.classList.remove('live-gone-mark');};
 function markGone(name){
  const page=el('page');if(!page)return;
  const gone=new Set(name?views[name].status().gone:[]);
  // Rows of its own list only: the home page marks its other rows itself (console-home-live.js).
  for(const node of page.querySelectorAll('.live-gone'))if((!name||node.hasAttribute(sections[name].attr))&&!gone.has(node.getAttribute(sections[name]?.attr))){node.classList.remove('live-gone');node.removeAttribute('title');unmark(node.querySelector('.live-gone-mark'));}
  // «خرج» or «خرجت»: the button's own words without their noun.
  const left=gone.size?liveLabel(name,'left',1).replace(/^.*(?=خرج)/,''):'';
  for(const id of gone)for(const node of row(page,name,id)){node.classList.add('live-gone');node.title=left+' بعد آخر تغيير';if(!node.querySelector('.live-gone-mark'))mark(markOf(node),left);}
 }
 function showNew(){
  const name=here();if(!name||host.busy())return;
  const place=rowsOf(name).findIndex(node=>node.classList.contains('live-gone'));
  told.count.at=0;
  const scroll=()=>document.querySelector('#page .wt-scroll,#page .stock-data'),top=scroll()?.scrollTop||0,y=scrollY;
  const slice=sections[name].slice(),before=slice.result,answer=views[name].show(),after=slice.result;
  if(answer.first){landing=name;sections[name].first();window.scrollTo({top:0,behavior:'instant'});return;}
  slice.result=before;draw(name,()=>{slice.result=after;});chrome();
  const rows=answer.ids.flatMap(id=>row(el('page'),name,id)),first=rows[0],scroller=scroll();
  if(!first){if(scroller)scroller.scrollTop=top;window.scrollTo({top:y,behavior:'instant'});const left=rowsOf(name);stand(left[Math.min(Math.max(place,0),left.length-1)]);return;}
  tint(rows);stand(first);
  // Once the page's other modules have given the row its shape: the top of the page, where the first row is seen from
  // there; a row under a header and filters is brought to the middle of what the bars leave.
  requestAnimationFrame(()=>{
   if(!first.isConnected)return;
   const behavior=calm()?'instant':'smooth',top=document.querySelector('.topbar')?.getBoundingClientRect().bottom||0,low=(phone()&&document.querySelector('.tabbar')?.getBoundingClientRect().top)||innerHeight,box=first.getBoundingClientRect();
   if(first.matches(':first-child')&&!sections[name].paint&&box.bottom+scrollY<=low){scroller?.scrollTo({top:0,behavior:'instant'});window.scrollTo({top:0,behavior});}
   else first.scrollIntoView({block:box.height>low-top-24?'start':'center',behavior});
  });
 }
 // The button is gone once pressed: the focus goes on from the row it led to, or from the one nearest to a row that left.
 let landing=null;
 const rowsOf=name=>[...document.querySelectorAll(`#page [${sections[name].attr}]`)];
 // A row without a button takes it itself, and the page's title where no row is left: never a button that does something else.
 const stand=node=>takeFocus(node?.matches('button')?node:node?.querySelector('button')||node||document.querySelector('#page :is(h1,h2)'));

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
 // Behind a modal window nothing is read out, so what changed is said in the topmost one.
 function say(text){
  const modal=[...document.querySelectorAll('dialog:modal')].pop(),home=modal||document.querySelector('.topbar')?.closest('.workspace')||document.body;
  let p=[...home.querySelectorAll('.live-said')].find(n=>modal||!n.closest('dialog'));
  if(p){p.textContent=text;return;}
  if(!modal||!text)return;
  p=document.createElement('p');p.className='sr-only live-said';p.dataset.live='';p.setAttribute('role','status');modal.append(p);
  // Read out only when the text comes after the place for it.
  setTimeout(()=>{p.textContent=text;},100);
 }
 // A count that keeps growing is read out once, then as it stands a while later, not at every step.
 const SAID_EVERY_MS=15000,told={count:{at:0},need:{at:0}};
 function sayCount(text,still=()=>true,line=told.count){
  clearTimeout(line.timer);
  const wait=line.at+SAID_EVERY_MS-Date.now(),now=()=>{line.at=Date.now();inTurn(text);};
  if(wait<=0)now();
  else line.timer=setTimeout(()=>{if(still())now();},wait);
 }
 // What waits for the administration has its own turn, so a count that comes with it does not take its place.
 const TURN_MS=2500;let nextTurn=0,turnTimer=null;
 function inTurn(text){
  const wait=nextTurn-Date.now();
  nextTurn=Math.max(nextTurn,Date.now())+TURN_MS;
  clearTimeout(turnTimer);
  if(wait<=0)say(text);else turnTimer=setTimeout(()=>say(text),wait);
 }
 // Another section is on screen: nothing of the one that was left is read out over it.
 const hush=()=>{for(const line of Object.values(told)){clearTimeout(line.timer);line.at=0;}clearTimeout(turnTimer);nextTurn=0;};
 // The strip stands on the shelf of the section's actions, whose height and place change with the keyboard and the turn
 // of the phone. Read only once the browser has laid the page out (the observer), never while a section is being drawn: there
 // it cost a slow phone the layout of the whole list, several times over. Told to the two that use it, not to every element.
 let shelfSeen=null,shelfRoom='';
 const measure=()=>{
  const room=(shelfSeen&&phone()&&getComputedStyle(shelfSeen).position==='fixed'?shelfSeen.offsetHeight:0)+'px',main=el('main');
  if(room===shelfRoom)return;
  shelfRoom=room;for(const node of [main,document.querySelector('.live-strip')])node?.style.setProperty('--live-shelf',room);
 };
 const shelfSize=typeof ResizeObserver==='function'?new ResizeObserver(measure):null;
 let shownText='';
 function chrome(){
  const p=parts();if(!p)return;
  const name=here(),state=name&&rooms?stateOf(name):'off';
  // A quick join shows nothing: «يتصل…» appears only when it takes a moment.
  if(state==='joining'&&online){
   if(!joiningSince){joiningSince=Date.now();clearTimeout(joiningTimer);joiningTimer=setTimeout(chrome,1500);}
  }else{joiningSince=0;clearTimeout(joiningTimer);}
  // Its line under the title is kept from the start, so the title does not move when the state comes.
  p.slot.toggleAttribute('data-on',!!name&&state!=='off');
  const waiting=state==='joining'&&online&&Date.now()-joiningSince<1400;
  const html=name&&rooms&&!waiting&&state!=='off'?stateMark(state==='paused'?'fallback':state,online,sections[name]):'';
  const sign=p.slot.querySelector('.live-state');
  if((sign?.textContent||'')!==(html&&parse(html).textContent)||(sign?.title||'')!==(html&&parse(html).firstChild.title)){sign?.remove();if(html)p.slot.insertAdjacentHTML('afterbegin',html);}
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
  if(shelf!==shelfSeen){shelfSize?.disconnect();shelfSeen=shelf;if(shelf)shelfSize?.observe(shelf);else measure();}
  if(text){
   const down=s.count&&s.arrivals.length&&sections[name].slice().result?.fresh?.rows[0]?.id!==s.arrivals[0];
   button.querySelector('.live-new-icon').innerHTML=icon(s.count?down?'caret-down':'caret-up':'arrows-clockwise');
   button.querySelector('.live-new-text').textContent=s.count?text:text+' · تحديث';
   button.hidden=false;
   if(text!==shownText)sayCount(text,()=>shownText===text);
  }else button.hidden=true;
  p.strip.classList.toggle('is-on',!!text&&phone());
  document.documentElement.classList.toggle('live-waiting',!!text&&phone());
  shownText=text;
  markGone(name);
  express?.paint(rooms?.state('express')||'off',online);
 }
 function heard(topic){
  const name=here();
  if(listens(name,topic)){
   const state=stateOf(name);
   // Said only when a working connection is lost or comes back, never on the way in.
   if(state==='live'){if(wasLive==='lost')say('عاد التحديث المباشر.');wasLive='live';}
   else if((state==='fallback'||state==='paused')&&wasLive==='live'&&!document.hidden){wasLive='lost';say(online?`توقف التحديث المباشر. ${paceOf(sections[name])} حتى يعود.`:'لا يوجد اتصال بالإنترنت.');}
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
  const r=opened();if(!r?.read)return;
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
  const sheet=el('sheet'),before=parse(r.html),stood=sheet.contains(document.activeElement);
  if(!patchHTML(sheet,r.html,next.html)){void host.reopen(r.kind,r.id);return;}
  // The action it stood on is gone: the keyboard goes to the record's new state.
  if(stood&&!sheet.contains(document.activeElement))takeFocus(sheet.querySelector('.detail-status')||sheet.querySelector('.sheet-body'));
  const was=new Set([...before.querySelectorAll(PARTS)].map(n=>n.outerHTML));
  const parts=sheet.querySelectorAll(PARTS);
  tint([...parse(next.html).querySelectorAll(PARTS)].map((n,i)=>was.has(n.outerHTML)?null:parts[i]).filter(Boolean));
  next.painted?.();
  say('حُدّث السجل المفتوح بآخر تغيير.');
 }
 // Over a record being edited: nothing typed is touched. It stands on the footer, and the field being typed in is kept clear
 // of it; while the keyboard leaves little room it is one line (console-live.css).
 const FIELD='input,textarea,select';
 function notice(r,next){
  const sheet=el('sheet'),[changed,then,keep,gone,why]=NOTICE[r.kind];
  let typed=sheet.contains(document.activeElement)&&document.activeElement.matches(FIELD)?document.activeElement:sheet.querySelector('.live-notice')?.typed||null;
  sheet.querySelector('.live-notice')?.remove();
  const box=document.createElement('div');box.className='live-notice';box.dataset.live='';box.setAttribute('role','alert');box.typed=typed;
  // settled {title, why, keep, closes}: the record waits for no decision any more, so its decisions are closed and the last copy
  // is the way on. What was typed stays to be read.
  const done=next.settled;
  if(done)for(const control of sheet.querySelectorAll(done.closes))control.disabled=true;
  box.innerHTML=`${icon('warning-circle')}<div class="live-notice-text"><b>${E(next.gone?gone:done?.title||changed)}</b><small>${E(next.gone?why:done?.why||(next.said?next.said+'. ':'')+then)}</small></div><div class="live-notice-actions">${next.gone?'':`<button type="button" class="button ${done?'primary':'secondary'}" data-live-latest>عرض آخر نسخة</button>`}<button type="button" class="button text" data-live-keep>${next.gone?'حسنًا':done?.keep||keep}</button></div>`;
  box.querySelector('[data-live-latest]')?.addEventListener('click',()=>void host.reopen(r.kind,r.id));
  box.querySelector('[data-live-keep]').onclick=()=>{box.remove();(typed?.isConnected?typed:sheet.querySelector('.sheet-footer .button.primary:not(:disabled)')||sheet.querySelector('.sheet-footer .button'))?.focus({preventScroll:true});};
  const footer=[...sheet.querySelectorAll('.sheet-footer')].pop();
  if(footer)footer.before(box);else sheet.append(box);
  // Its own size, the footer's and the room left change with the keyboard: where it stands and what it covers are measured
  // again. Its buttons count as typing, so it does not grow under the finger that presses one.
  const fit=()=>{
   if(!box.isConnected){watch.forEach(([target,type])=>target?.removeEventListener(type,fit));size?.disconnect();return;}
   const field=document.activeElement,typing=sheet.contains(field)&&field.matches(FIELD);
   if(typing)box.typed=typed=field;
   box.classList.toggle('is-short',phone()&&(window.visualViewport?.height||innerHeight)<480&&(typing||box.contains(field)));
   box.style.setProperty('--live-foot',(footer?.offsetHeight||0)+'px');
   sheet.style.setProperty('--live-notice-h',(box.offsetHeight+(footer?.offsetHeight||0)+12)+'px');
   const under=typing?field.getBoundingClientRect().bottom+8-box.getBoundingClientRect().top:0;
   // Smooth, as the scroll to a field that was just touched (watchViewport): over that one it only changes where it is going,
   // while an instant one was added to it on a busy page.
   if(under>0)sheet.scrollTo({top:sheet.scrollTop+under,behavior:calm()?'instant':'smooth'});
  };
  const watch=[[sheet,'focusin'],[window.visualViewport||window,'resize']],size=typeof ResizeObserver==='function'?new ResizeObserver(fit):null;
  watch.forEach(([target,type])=>target.addEventListener(type,fit));
  fit();size?.observe(box);if(footer)size?.observe(footer);
 }

 /* ---------- rooms ---------- */
 function wanted(){
  const list=new Set(),name=here(),r=opened();
  if(name&&host.canRead(sections[name].route))topicsOf(name).forEach(topic=>list.add(topic));
  if(r)list.add(r.section);
  if(express?.open())list.add('express');
  return [...list];
 }
 function hear(topic,signal){
  if(topic==='express')return true;
  host.heard?.(topic,signal.id??null);
  const name=here(),r=opened(),mine=r?.section===topic&&(signal.id==null||signal.id===r.id);
  const listed=listens(name,topic)&&sections[name].hears?.(signal)!==false;
  if(!mine&&!listed)return false;
  if(mine)due=true;
  if(listed){pages[name]?.hear(topic,signal.kind);views[name].hear(signal.id);}
  return true;
 }
 async function read(topic,reason){
  if(topic==='express'){await express?.refresh();return;}
  const name=here(),list=!listens(name,topic)?null:pages[name]?pages[name].read(topic,reason):views[name].refresh(reason);
  const failed=(await Promise.allSettled([list,record(topic,reason,list)])).find(x=>x.status==='rejected');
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
  // Still being read for the first time: what was read may be from before this change, so it is read again once it is there.
  if(r.opening){r.entry.missed=true;return;}
  await refreshRecord();
 }
 function follow(){
  if(!rooms)return;
  rooms.follow(wanted());chrome();
 }
 const shown=()=>rooms?.visible(!document.hidden),connection=on=>()=>{online=on;rooms?.connected(on);chrome();};
 const events=[[document,'visibilitychange',shown],[window,'online',connection(true)],[window,'offline',connection(false)],[window,'resize',()=>measure()]];
 let listening=false;
 return {
  /** After the console is drawn for a signed-in account: opens nothing until a live section is in view. */
  async start(client){
   const turn=++starting;
   if(typeof client.channel!=='function')return;
   const wanted=()=>turn===starting;
   for(const file of FILES)await load(file,wanted);
   if(!wanted())return;
   online=navigator.onLine!==false;
   rooms=liveRooms({core:globalThis.NatureCareLive,clock,transport:globalThis.CaptainLive.createTransport(client),read,hear,state:heard});
   rooms.connected(online);shown();
   if(!listening){listening=true;for(const [target,type,fn] of events)target.addEventListener(type,fn);}
   follow();
  },
  stop(){
   ++starting;rooms?.follow([]);rooms=null;records.clear();express=null;wasLive=false;shownText='';landing=null;clearTimeout(joiningTimer);hush();joiningSince=0;shelfSize?.disconnect();shelfSeen=null;shelfRoom='';
   if(listening){listening=false;for(const [target,type,fn] of events)target.removeEventListener(type,fn);}
   pages[painted]?.leave();painted=null;
   for(const node of marks.splice(0))node.remove();
   document.documentElement.classList.remove('live-waiting');
  },
  /** After every draw of the page. */
  painted(){
   const name=here();
   if(name)views[name].sync();
   if(name!==painted){pages[painted]?.leave();pages[name]?.enter();synced=host.state.synced;painted=name;wasLive=false;shownText='';hush();landing=landing===name?name:null;say('');}
   if(pages[name]&&synced!==host.state.synced){synced=host.state.synced;pages[name].loaded();}
   follow();
   if(landing&&landing===name&&!sections[name].slice().loading&&!sections[name].offset()){landing=null;stand(rowsOf(name)[0]);}
  },
  /** What the open record was drawn from: {section, html, data, read(data) -> {html, data, said?, gone?, painted?} | null,
      listed: its data comes with the list}. {section, opening: true}: it is on screen and its first full reading is on the way,
      so a change that comes before it is not lost. null: it is being opened again. */
  record(kind,id,entry){
   const missed=entry?.read&&records.get(kind+':'+id)?.missed;
   if(entry)records.set(kind+':'+id,{...entry,drawing:host.drawing()});else records.delete(kind+':'+id);
   follow();
   if(missed)void refreshRecord().catch(()=>{});
  },
  /** The record's editor took its place, or back returned to it: it is followed on from what was last drawn. */
  resume(kind,id,entry){
   const was=records.get(kind+':'+id),known=was?.opening?null:was;
   if(known){known.drawing=host.drawing();known.waiting=null;}
   if(known||entry)this.record(kind,id,known||entry);
   if(known&&rooms)void refreshRecord().catch(()=>{});
  },
  closed(){records.clear();follow();},
  /** The Express dialog: {open(), refresh(), paint(state, online)}; null when it closes. */
  express(panel){express=panel;follow();},
  /** A row that this page changed itself: `next` is drawn at once where it stands (null: only the server knows), then the list
      is read as any other change of it, so that the counts follow and a row that left says so. */
  async changed(name,id,next){
   const result=sections[name].slice().result,at=result?.rows?.findIndex(x=>x.id===id)??-1;
   if(next&&at>=0){const before={...result,rows:[...result.rows]};result.rows[at]=next;paintList(name,before,result,{});}
   await views[name].refresh('check').catch(()=>{});chrome();
  },
  /** The open record's row as last read, or null when it left the list. */
  row(name,id){const r=sections[name].slice().result;return [...(r?.fresh?.rows||[]),...(r?.rows||[])].find(x=>x.id===id&&!views[name].status().gone.includes(id))||null;},
  // For a list that draws itself (Express): the same words, marks and in-place drawing.
  stateMark,label:liveLabel,patch:patchHTML,tint,say,above:`<button type="button" class="live-new" hidden>${icon('caret-up')}<span class="live-new-text"></span></button>`};
}
