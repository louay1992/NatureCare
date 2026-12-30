// The console as an app on phones and a list-detail workspace on desktop (owner's mobile-first brief, 4 December 2026).
// This module holds what does not depend on the console's data: the bottom bar, the history that makes back return to
// the previous section with its list position, the on-screen keyboard and the safe areas, and keyboard movement
// through record lists. console-app.js wires it to the sheet and the routes.
import {escapeHTML as E,number as N,counted} from './console-model.js';
import {icon} from './console-views.js';
import {markTabbar,shortLabel} from './console-daily-nav.js';

// The phone's main destinations; everything else is under «المزيد» (the sidebar, raised as a bottom sheet).
export const TAB_ROUTES=[['home','الرئيسية','squares-four'],['orders','الطلبات','package'],['followups','المؤجلة','calendar-blank'],['finance','التحصيل','wallet']];
// Routes whose records open beside the list on desktop.
export const SPLIT_ROUTES=new Set(['orders','followups','transfers','finance','captain-requests','incentives','wait-supply','evening','pickups','rewards','decisions','rounds']);
export const desktop=()=>matchMedia('(min-width:1100px)').matches;
export const phone=()=>matchMedia('(max-width:760px)').matches;
/** Was the last thing pressed the screen or the pointer? What the keyboard asked for is there at once. */
let hand=false;
globalThis.document?.addEventListener?.('pointerdown',()=>{hand=true;},true);
globalThis.document?.addEventListener?.('keydown',()=>{hand=false;},true);
export const byHand=()=>hand;
/** Runs `fn` once what the page shows now has been drawn. A tab in the background draws nothing and does not wait. */
export function afterPaint(fn){
 if(document.hidden)return void setTimeout(fn);
 let over=false;const go=()=>{if(!over){over=true;fn();}};
 requestAnimationFrame(()=>{const after=new MessageChannel();after.port1.onmessage=go;after.port2.postMessage(0);});setTimeout(go,200);
}
/** Details that are opened with the keyboard open at once (console.css, ::details-content). */
export const watchFolds=()=>document.addEventListener('click',e=>{const d=e.target.closest?.('summary')?.parentElement;if(d?.nodeName==='DETAILS')d.toggleAttribute('data-still',!e.detail);},true);
export const calm=()=>document.documentElement.dataset.ncMotion==='reduce'||matchMedia('(prefers-reduced-motion:reduce)').matches;

// An account that may not open all four has the next sections of its own work in their place: a store keeper opens hers from
// the bar as a full account does.
const OWN_TABS=['shipping','stock','invoices','transfers','peer-stock','captain-requests','pickups','rewards','decisions','catalogue','coverage','teams','staff','rounds'];
// Four words in a row are told apart by their icons first: a section whose icon already stands in the bar has another there.
const BAR_ICONS={transfers:'box-arrow-up','peer-stock':'share-network',pickups:'credit-card',staff:'user-plus'};
/** The bar of an account that may open `routes`: up to four [section, short name, icon]…; none for one section alone. */
export function tabRoutes(routes){
 const open=new Map(routes.map(r=>[r[0],r])),tabs=TAB_ROUTES.filter(([id])=>open.has(id));
 for(const id of OWN_TABS)if(tabs.length<TAB_ROUTES.length&&open.has(id)){
  const own=open.get(id)[2];tabs.push([id,shortLabel(id),tabs.some(([,,symbol])=>symbol===own)?BAR_ICONS[id]||own:own]);
 }
 return tabs.length>1?tabs:[];
}

export function tabbar(route,routes){
 const items=tabRoutes(routes);
 if(!items.length)return '';
 return `<nav class="tabbar" aria-label="التنقل السريع">${items.map(([id,label,i])=>`<a href="/console#${id}" class="tab-item" data-tab="${id}"${id===route?' aria-current="page"':''}><span class="tab-icon">${icon(i)}<b class="tab-badge" aria-hidden="true" hidden></b></span><span class="tab-label">${E(label)}</span><span class="sr-only tab-badge-text"></span></a>`).join('')}<button type="button" class="tab-item tab-more" data-action="menu" aria-controls="sidebar" aria-expanded="false"><span class="tab-icon">${icon('dots-three')}</span><span class="tab-label">المزيد</span></button></nav>`;
}
// What a badge counts, read after the label (the visible number alone says nothing to a screen reader).
const BADGE_TEXT={home:n=>`${counted(n,'بند')} بحاجة لتدخلك`,followups:n=>counted(n,'متابعة','متأخر')};
export function paintTabbar(route,badges={}){
 for(const a of document.querySelectorAll('.tab-item[data-tab]')){
  const n=Number(badges[a.dataset.tab]||0),b=a.querySelector('.tab-badge');
  if(b){const text=n>99?'99+':N(n);if(b.textContent!==text&&n)b.classList.remove('pulse'),void b.offsetWidth,b.classList.add('pulse');b.hidden=!n;b.textContent=n?text:'';}
  const said=a.querySelector('.tab-badge-text');if(said)said.textContent=n?'، '+(BADGE_TEXT[a.dataset.tab]||(x=>N(x)))(n):'';
 }
 markTabbar(route);
}
/** The Back gesture of a phone closes what stands over the page before it leaves the section, where the browser lends it (CloseWatcher). */
const backs=new Map();
export function backCloses(name,open,close){
 backs.get(name)?.destroy();backs.delete(name);if(!open||!phone()||typeof CloseWatcher!=='function')return;
 try{const w=new CloseWatcher();w.onclose=()=>{if(backs.get(name)===w){backs.delete(name);close();}};backs.set(name,w);}catch{/* the browser gives one to a press alone */}
}
export function setMenuExpanded(open){for(const b of document.querySelectorAll('[data-action="menu"][aria-controls="sidebar"]'))b.setAttribute('aria-expanded',String(open));backCloses('menu',open,()=>{if(document.querySelector('.workspace.menu-open'))document.querySelector('.mobile-shade')?.click();});}

// History: each section is a step, and so is each record level. Back returns to the previous step and its list position.
// A programmatic rewind (closing a record with its own button) is asynchronous, so pushes wait for it to land.
// resume(hash) replays a hash navigation that a rewind carried back (see popped).
export function createNavigator({resume}={}){
 // `at`: the position of the section entry on screen in this tab's history, so a step through it is Back or Forward.
 // The places are kept here. The browser would put back its own after a rewind had landed, over the list that came meanwhile.
 // It still does so for a page that is loaded again.
 if('scrollRestoration' in history){history.scrollRestoration='manual';addEventListener('pagehide',()=>{history.scrollRestoration='auto';});addEventListener('pageshow',()=>{history.scrollRestoration='manual';});}
 const scrolls=new Map();let pending=null,ignore=0,waiters=null,overtook=null,at=history.state?.at??0,landing=null;
 const run=fn=>waiters?waiters.push(fn):fn();
 const flush=()=>{const w=waiters,h=overtook;waiters=null;overtook=null;w?.forEach(f=>f());if(h)resume?.(h);};
 return {
  leave(route){if(route)scrolls.set(route,window.scrollY);},
  // `list`: one of the lists of a section that has more than one (console-app.js, showList); each is an entry of its own.
  commit(route,{fromHistory=false,replace=false,list=null}={}){
   if(fromHistory)return;
   const url='#'+route;
   run(()=>{const same=replace||(history.state?.nc==='route'&&history.state.route===route&&(history.state.list??null)===list),base=history.state?.at??at;at=same?base:base+1;const st={nc:'route',route,at,...(list?{list}:{})};same?history.replaceState(st,'',url):history.pushState(st,'',url);});
  },
  stamp(route,list=null){history.replaceState({nc:'route',route,at,...(list?{list}:{})},'','#'+route);},
  /** The position of the section entry on screen. */
  position(){return at;},
  /** Which way a step through the history went: to an earlier section entry is Back, to a later one Forward. */
  step(state){const to=state?.at;if(typeof to!=='number')return 'fade';const way=to<at?'back':to>at?'forward':'fade';at=to;return way;},
  arrive(route,restore){
   placeBars(STANDING,true);
   if(restore&&scrolls.has(route)){pending={route,y:scrolls.get(route),until:Date.now()+5000};this.painted(route);}
   else{pending=null;window.scrollTo({top:0,behavior:'instant'});}
  },
  // Called after every render: the list may arrive after the route, so keep trying until it is tall enough.
  painted(route){
   if(!pending||pending.route!==route)return;
   if(Date.now()>pending.until){pending=null;return;}
   const max=Math.max(0,document.documentElement.scrollHeight-innerHeight);
   window.scrollTo({top:Math.min(pending.y,max),behavior:'instant'});
   if(max>=pending.y)pending=null;
  },
  // A step over the section on screen, under the address of what opened or the one that is there. A state that names its section
  // (`on`) keeps the section's place in the history too: after a reload the step itself is all that is known of it.
  push(state,hash){run(()=>history.pushState(state.on?{...state,at}:state,'',hash||location.hash));},
  /** Another record took the place of the open one: the same step, under its address. */
  mark(hash){run(()=>{if(history.state?.ncSheet&&location.hash!==hash)history.replaceState(history.state,'',hash);});},
  rewind(steps){
   if(steps<=0)return;
   // The rewind lands on the section's entry. A record's step names its section, any other has the section's own address.
   ignore++;waiters=waiters||[];landing=history.state?.on?'#'+history.state.on:location.hash;history.go(-steps);
   setTimeout(()=>{if(waiters){ignore=Math.max(0,ignore-1);flush();}},500);
  },
  // A hash typed or linked while a rewind is landing waits for it, or the rewind would carry the page back.
  rewinding(){return ignore>0;},
  settled(fn){run(fn);},
  // True when the popstate belongs to our rewind. The rewind always lands on a section's entry, which carries route
  // state. A popstate without it while the rewind is in flight is a hash navigation the browser committed first (a
  // typed or linked address); the rewind then carries the address back, so it is held and replayed once it lands.
  popped(state){
   if(ignore<=0)return false;
   // A section entry made by a plain hash change carries no state of ours; on the same address it is still our landing.
   if(state?.nc!=='route'&&!(state==null&&location.hash===landing)){overtook=location.hash;return true;}
   ignore--;flush();return true;
  }
 };
}

// The on-screen keyboard and safe areas. Android resizes the page (interactive-widget=resizes-content); iOS keeps the
// layout and shrinks the visual viewport, so expose the covered height as --kb and the visible height as --vvh.
export function watchViewport(){
 const root=document.documentElement,vv=window.visualViewport;
 const typing=()=>{const a=document.activeElement;return !!a&&a.matches('input:not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]),textarea,select,[contenteditable="true"]');};
 let pressed=false,after;
 const paint=()=>{
  const covered=vv?Math.max(0,Math.round(innerHeight-vv.height-vv.offsetTop)):0;
  root.style.setProperty('--kb',covered+'px');
  root.style.setProperty('--vvh',(vv?Math.round(vv.height):innerHeight)+'px');
  const open=phone()&&(typing()||covered>80);
  // A press moves the focus out of the field before it is a click. The bars come back after it, never under the finger.
  if(open||!pressed)root.classList.toggle('kb-open',open);
 };
 const released=()=>{if(!pressed)return;pressed=false;setTimeout(paint);};
 document.addEventListener('pointerdown',()=>{clearTimeout(after);pressed=true;},true);
 document.addEventListener('click',released,true);document.addEventListener('pointercancel',released,true);
 // On a touch screen the focus moves after the finger has left, just before the click.
 document.addEventListener('pointerup',()=>{clearTimeout(after);after=setTimeout(released,400);},true);
 // Bring the field into view after the focus, and again once the space settles when the keyboard opens after it (the usual
 // order). One timer and one behaviour for both: an instant scroll over a smooth one under way was added to it on a busy
 // page and left the field above the screen, while a second smooth one only changes where the first is going.
 let settle;const reveal=after=>{clearTimeout(settle);settle=setTimeout(()=>{const a=document.activeElement;if(phone()&&typing()&&a?.isConnected)a.scrollIntoView({block:'center',behavior:calm()?'instant':'smooth'});},after);};
 const resized=()=>{paint();reveal(120);};
 vv?.addEventListener('resize',resized);vv?.addEventListener('scroll',paint);addEventListener('resize',resized);
 document.addEventListener('focusin',()=>{paint();if(phone()&&typing())reveal(260);});
 document.addEventListener('focusout',()=>setTimeout(paint,60));
 // The floating action shortens to its icon while the list scrolls down, and returns on the way up.
 let last=scrollY;
 addEventListener('scroll',()=>{const y=scrollY;if(Math.abs(y-last)>12){root.classList.toggle('scrolling-down',y>last&&y>80);last=y;}},{passive:true});
 paint();
}

// The bars over what is read. A section keeps its search and filters, its tabs or its dock on the phone's screen, where
// they took up to half of it. They leave while the finger moves down the page and come back as soon as it turns. They only
// move out of sight (console.css, .bars-away): a keyboard or a screen reader finds them where they were and gets them back.
const LEAVE_AFTER=24,BACK_AFTER=4;
/** Where the bars stand after one step of a scroll; `free` says whether they may leave here at all. */
export function barsStep(at,{y,max,free}){
 // A page pulled past its end springs back by itself: that is not a turn of the finger.
 y=Math.min(Math.max(0,y),Math.max(0,max));
 if(!free)return {y,turn:y,down:true,away:false};
 if(y===at.y)return at;
 const down=y>at.y,turn=down===at.down?at.turn:at.y;
 return {y,turn,down,away:Math.abs(y-turn)>=(down?LEAVE_AFTER:BACK_AFTER)?down:at.away};
}

// A dock that holds a choice being made (.on) stays: it is the next step, not a filter.
const BARS='#page :is(.orders-bar,.club-nav,.inv-nav,.incs-dock:not(.on))';
const STANDING={y:0,turn:0,down:true,away:false};let bars=STANDING;
/** Moves the bars; `still` without motion: for a jump of the page, a new section and the keyboard. */
function placeBars(next,still){
 if(next.away!==bars.away){const {classList}=document.documentElement;classList.toggle('bars-still',still);classList.toggle('bars-away',next.away);}
 bars=next;
}
export function watchBars(){
 const root=document.documentElement,sizes={};let room=0;
 // The page is led by a finger or a wheel. Reached by keys or by a screen reader, which scroll it too, the bars stand.
 let finger=false;
 const beside=(bar,way)=>{let at=bar[way];while(at&&!at.getClientRects().length)at=at[way];return at?.getBoundingClientRect();};
 const inUse=bar=>{const a=document.activeElement;return !!bar.querySelector('details[open]')||bar.contains(a)&&a.matches('input:not([type=checkbox],[type=radio]),textarea,:focus-visible');};
 // The place a bar has in the page is out of sight, so its leaving opens no gap there. On a short screen the toolbar
 // is not held at all and only the shelf of its actions has to leave.
 const passed=bar=>{
  if(bar.matches('.incs-dock'))return beside(bar,'previousElementSibling')?.bottom>innerHeight-parseFloat(getComputedStyle(bar).bottom);
  return beside(bar,'nextElementSibling')?.top<=document.querySelector('.topbar').getBoundingClientRect().bottom;
 };
 // A tall toolbar holds only its search and filters: the rows over them scroll away with the page.
 const measure=bar=>{
  const style=bar&&getComputedStyle(bar),held=style?.position==='sticky',from=held&&(bar.querySelector('.page-search')||bar.querySelector('.compact-tabs')),first=bar?.firstElementChild;
  const above=from&&from.offsetTop>=first.offsetTop+first.offsetHeight?from.offsetTop-(parseFloat(style.rowGap)||0):0,under=held?bar.offsetHeight-above:0;
  // A variable of the root is a new style for every element of the page: a section without a bar leaves both as they were.
  if(bar)for(const [name,px] of [['--bar-lead',above],['--bar-h',under]])if(sizes[name]!==px)root.style.setProperty(name,(sizes[name]=px)+'px');
  // What a key reaches under the standing bar stops below it.
  if(under!==room)root.style.scrollPaddingBlockStart=(room=under)+'px';
 };
 const check=()=>{
  const shown=phone()?[...document.querySelectorAll(BARS)]:[];
  measure(shown.find(bar=>!bar.matches('.incs-dock')));
  const free=finger&&shown.length>0&&shown.every(bar=>passed(bar)&&!inUse(bar));
  placeBars(barsStep(bars,{y:scrollY,max:root.scrollHeight-innerHeight,free}),!finger||Math.abs(scrollY-bars.y)>innerHeight/2);
 };
 for(const lead of ['touchmove','wheel'])addEventListener(lead,()=>{finger=true;},{passive:true});
 document.addEventListener('keydown',e=>{if(e.key==='Tab'||!e.target.matches?.('input,textarea,select,[contenteditable="true"]')){finger=false;check();}},true);
 for(const used of ['focusin','toggle'])document.addEventListener(used,e=>{if(bars.away&&e.target.closest?.(BARS))check();},true);
 addEventListener('scroll',check,{passive:true});addEventListener('resize',check);
}

// Records in a list: the row or card that opens each one, in order.
const RECORD_OPENERS='#page [data-row-order] [data-action="order"],#page .order-card[data-action="order"],#page [data-ops-followup] [data-action="ops-followup"],#page .record-card[data-action="ops-followup"],#page [data-ops-decision] [data-action="ops-decision"],#page .record-card[data-action="ops-decision"],#page [data-ops-round] [data-action="ops-round"],#page .record-card[data-action="ops-round"],#page [data-team-row] .record-link[data-action="team-details"],#page [data-transfer-row] [data-action="transfer-view"],#page .record-card[data-action="transfer-view"],#page [data-finance-row] [data-action="finance-captain"],#page .record-card[data-action="finance-captain"],#page [data-creq-row] [data-action="creq-open"],#page .record-card[data-action="creq-open"],#page [data-inc-row] [data-action="inc-open"],#page .record-card[data-action="inc-open"],#page [data-wsup-row] [data-action="wsup-open"],#page .record-card[data-action="wsup-open"],#page .evening-open,#page [data-pickup-row] [data-action="pickup-details"],#page .record-card[data-pickup-row]';
export function recordOpeners(){return [...document.querySelectorAll(RECORD_OPENERS)].filter(el=>el.getClientRects().length);}
// Marks the open record in its list (aria-current for assistive technology, data-current for the style).
export function markCurrent(record){
 for(const el of document.querySelectorAll('#page [data-current]')){el.removeAttribute('data-current');el.removeAttribute('aria-current');}
 if(!record)return;
 for(const el of recordRows(record)){el.setAttribute('data-current','');el.setAttribute('aria-current','true');}
}
const RECORD_ROW={order:'data-row-order',followup:'data-ops-followup',team:'data-team-row',transfer:'data-transfer-row',captain:'data-finance-row',creq:'data-creq-row',incentive:'data-inc-row',wsup:'data-wsup-row',availability:'data-row-product',pickup:'data-pickup-row','pickup-assign':'data-pickup-row',round:'data-ops-round',decision:'data-ops-decision'};
const recordRows=record=>RECORD_ROW[record?.kind]?[...document.querySelectorAll(`#page [${RECORD_ROW[record.kind]}="${CSS.escape(record.id)}"]`)]:[];
/** Runs `change`, which opens a record beside its list or closes it, and keeps the record's row where it is on screen: the
    narrower list drops columns, so its rows would get shorter or taller and slide from under the pointer. They keep their
    height while the record is open, and what still grew above the row is scrolled away. */
export function holdList(record,change,narrow=false){
 const scroller=document.querySelector('#page .wt-scroll'),rows=scroller?[...scroller.querySelectorAll('tbody tr')]:[],view=scroller?.getBoundingClientRect();
 const place=row=>row.getBoundingClientRect(),seen=row=>{const r=place(row);return r.bottom>Math.max(0,view.top)&&r.top<Math.min(innerHeight,view.bottom);};
 const row=rows.length?[...recordRows(record).filter(r=>rows.includes(r)),...rows].find(seen):null;
 if(!row)return change();
 const top=place(row).top,heights=narrow?rows.map(r=>place(r).height):null;
 rows.forEach((r,i)=>{r.style.height=heights?heights[i]+'px':'';});
 change();
 scroller.scrollTop+=place(row).top-top;
 const left=place(row).top-top;if(Math.abs(left)>=1)window.scrollBy({top:left,behavior:'instant'});
}
/** A letter shortcut on any keyboard: by its letter, or by its place where the key writes another alphabet (Arabic has «ن»
    on K). A layout that keeps the Latin letter elsewhere is followed by the letter. */
export const pressed=(e,letter)=>e.key?.toLowerCase()===letter||(e.code==='Key'+letter.toUpperCase()&&!/^[a-z]$/i.test(e.key||''));
/** What opens this record in the list on screen. */
export function openerOf(record){const rows=recordRows(record);return recordOpeners().find(el=>rows.some(r=>r.contains(el)))||null;}
// Arrow keys (and j/k) move between records; the caller opens the record when the detail is beside the list.
export function stepRecord(from,delta){
 const list=recordOpeners(),i=list.findIndex(el=>el===from||el.contains(from)||from.contains?.(el));
 if(i<0)return null;
 const next=list[Math.min(list.length-1,Math.max(0,i+delta))];
 if(!next||next===list[i])return null;
 next.focus({preventScroll:true});next.scrollIntoView({block:'nearest'});
 return next;
}
// A key that identifies the element a record was opened from, so focus can return to it after the list redraws.
export const focusKey=el=>el?.dataset?.action&&el.dataset.value!=null?{action:el.dataset.action,value:el.dataset.value}:null;
export function findByKey(key){
 if(!key)return null;
 return [...document.querySelectorAll(`#page [data-action="${CSS.escape(key.action)}"][data-value="${CSS.escape(key.value)}"]`)].find(el=>el.getClientRects().length)||null;
}
/** Keeps the keyboard's place when a section draws itself again. A filter, a tab or a refresh replaces the control that was
    just used, and the browser would drop the focus to the top of the page: the same control in the new drawing takes it, as
    soon as it is there. Never once the user has gone elsewhere, nor in another section (`place()` names the current one). */
export function keepFocus(root,place){
 // The button of a menu has no name of its own, only its menu has.
 const popoverOf=el=>el.matches('summary')&&el.parentElement?.dataset.popover||'';
 let held=null,keys=false;const off=el=>el.matches(':disabled,[inert] *');
 const own=el=>[el.nodeName,el.id,el.getAttribute('name')||'',/^(radio|checkbox)$/.test(el.type)?el.value:'',...Object.entries(el.dataset).sort().map(e=>e.join('=')),popoverOf(el)].join('|');
 const find=({el,name})=>{
  const like=[...document.querySelectorAll('#page '+el.nodeName)].filter(n=>!off(n)&&n.getClientRects().length),same=like.find(n=>own(n)===name);
  if(same||!el.dataset.action)return same;
  // A switch carries its next state as its value.
  const others=like.filter(n=>n.dataset.action===el.dataset.action);return others.length===1?others[0]:null;
 };
 // On a phone only for a keyboard: a field that kept the focus after a tap would hold the bottom bar away (kb-open).
 document.addEventListener('focusin',({target:el})=>{held=el.closest('#page')&&(!phone()||keys&&!el.matches('input,textarea'))&&(el.id||el.getAttribute('name')||Object.keys(el.dataset).length||popoverOf(el))?{el,name:own(el),place:place(),cleared:!!el.closest('.empty')||/-(clear|reset)$/.test(el.dataset.action)}:null;});
 // Left on purpose, the control is still on the page; removed or switched off while it loads, it is waited for.
 document.addEventListener('focusout',({target:el})=>queueMicrotask(()=>{if(held?.el===el&&el.isConnected&&!off(el)&&document.activeElement!==el)held=null;}));
 document.addEventListener('keydown',()=>{keys=true;},true);
 document.addEventListener('pointerdown',e=>{keys=false;if(held&&!held.el.contains(e.target))held=null;},true);
 new MutationObserver(()=>{
  const at=document.activeElement;
  if(!held||at===held.el)return;
  if(held.place!==place()||(at&&at!==document.body)){held=null;return;}
  // A button that clears leaves with what it cleared, from an empty list, a toolbar or a phone's sheet of filters: the way on
  // of that sheet takes the focus, else the search that was emptied.
  const {el}=held,next=el.isConnected?!off(el)&&el:find(held)||held.cleared&&document.querySelector('#page details.pl-sheet[open] .popover-done')||held.cleared&&document.querySelector('#page :is(.page-search input,input[type="search"],[data-diagnostic-search])');if(!next)return;
  next.focus({preventScroll:true});
  if(next!==el&&el.selectionStart!=null&&next.value===el.value)next.setSelectionRange(el.selectionStart,el.selectionEnd);
 }).observe(root,{childList:true,subtree:true,attributes:true,attributeFilter:['disabled','inert']});
}
