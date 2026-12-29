// «صدرت نسخة جديدة»: a console left open learns that a newer release is published, says so quietly, and «تحديث اللوحة» opens
// that release at the same place. The release of a page is in the address of its files (scripts/console-release.cjs), and the
// live one is in a tiny file beside them that nothing keeps. Local serving and the practice console have no release in their
// addresses, so nothing is asked or shown there.
//  · releaseIn(), askRelease(): the two releases to compare. Any answer that is not a release is no answer, and nothing is said;
//  · placeOf(), readPlace(): where she stands, for the page that comes after the update: codes, ids and numbers only. What was
//    typed in a search is never written, and every value is checked again when it is read;
//  · createVersion(): when to ask, the line and the chip, and the update itself. console-app.js makes one.
import {bloom} from './console-presentation.js';
import {working} from './console-feedback.js';
import {SORTS,readSort} from './console-sort.js';

const FILE='/console-release.json',KEY='naturecare-console-version',EVERY=5*60e3,KEPT=10*60e3;
const RELEASE=/^[0-9a-f]{16}$/;
/** The release an address of a file belongs to, or ''. */
export const releaseIn=url=>/\/console-release\/([0-9a-f]{16})\//.exec(url)?.[1]||'';
/** The release that is live now, or '' for no answer and for any that is not one (a page, an error, an older site). */
export async function askRelease(get=(...a)=>fetch(...a),limit=8000){
 try{
  const answer=await get(FILE,{cache:'no-store',signal:AbortSignal.timeout(limit)});
  if(!answer.ok||!/\bjson\b/.test(answer.headers.get('content-type')||''))return '';
  const release=(await answer.json())?.release;return typeof release==='string'&&RELEASE.test(release)?release:'';
 }catch{return '';}
}

// ---- where she stands ---------------------------------------------------------------------------------------------------
const number=v=>Number.isInteger(v)&&v>=0&&v<1e7,code=v=>typeof v==='string'&&/^[a-z0-9_:-]{0,48}$/i.test(v),yes=v=>typeof v==='boolean',
 day=v=>v===''||typeof v==='string'&&/^\d{4}-\d\d-\d\d$/.test(v);
// What `state` holds of a section's place beside its filters, which console-filters.js already keeps. `paged` counts rows of a
// list, so it means nothing in another list: it stays behind when something is searched for.
const paged=(...names)=>Object.fromEntries(names.map(name=>[name,number]));
const INVEST=['deposits','wallets','transfers','positions','campaigns','baskets','sales','coverage','settlements','log'].map(list=>`invest.${list}.offset`);
const PLACES={
 orders:[{},paged('orders.offset')],
 catalogue:[{'catalogue.tab':code,'catalogue.view':code,'catalogue.offerView':code,'catalogue.report.period':code,'catalogue.report.from':day,'catalogue.report.to':day,'catalogue.report.delivered':yes}],
 teams:[{'teams.tab':code},paged('teams.offset','teams.memberships.offset','teams.practice.offset')],
 staff:[{'users.role':code},paged('users.offset')],
 stock:[{'stock.warehouse':code,'stock.tab':code},paged('stock.offset','stock.movementOffset','stock.pageSize')],
 invoices:[{},paged('invoices.offset')],transfers:[{},paged('transfers.offset')],
 shipping:[{'shipping.tab':code},paged('shipping.orders.offset')],
 'peer-stock':[{'peerTransfers.view':code},paged('peerTransfers.stock.offset','peerTransfers.requests.offset','peerTransfers.analytics.offset')],
 'peer-cash':[{'peerTransfers.view':code},paged('peerTransfers.cash.offset','peerTransfers.requests.offset','peerTransfers.analytics.offset')],
 followups:[{},paged('captainOps.followups.offset')],decisions:[{},paged('captainOps.decisions.offset')],rounds:[{},paged('captainOps.rounds.offset')],
 'captain-requests':[{},paged('captainRequests.offset')],incentives:[{'incentives.group':code},paged('incentives.offset')],
 'wait-supply':[{'waitSupply.tab':code}],activity:[{},paged('audit.offset')],diagnostics:[{},paged('diagnostics.offset')],
 investments:[{'invest.tab':code,'invest.walletView':code},paged(...INVEST)],
};
// The order chosen from the headings (console-sort.js) of the lists that keep it in memory.
const SORTED={teams:['teams','joins','practice'],transfers:['transfers'],invoices:['invoices'],stock:['warehouses'],finance:['finance'],catalogue:['products','collections','categories']};
// Read when it is asked: console-views.js takes a line from here, and console-sort.js its icons from there.
const sortedIn=route=>route==='staff'?Object.keys(SORTS).filter(list=>list.startsWith('users:')):Object.hasOwn(SORTED,route)?SORTED[route]:[];
// What is chosen inside a section that keeps its place to itself: its tab, and the record beside its list. Each is a button
// named by codes, and it is pressed again.
const CHOSEN='#page :is([role=tab][aria-selected=true],[data-ads-tab][aria-pressed=true],[data-action="pf-tab"][aria-pressed=true],[data-action="supply-tab"][aria-pressed=true],[data-tc="tab"][aria-pressed=true],[data-ld="open"][aria-current=true],[data-action="ca-run"][aria-pressed=true],[data-dl-tab][aria-pressed=true],.bc-tabs [aria-pressed=true],[data-diagnostic-action="open"][aria-pressed=true])';
const pressed=el=>['aria-selected','aria-pressed','aria-current'].some(name=>el.getAttribute(name)==='true');
const at=(state,path)=>path.split('.').reduce((o,key)=>o?.[key],state);
function put(state,path,value){const keys=path.split('.'),last=keys.pop(),o=at(state,keys.join('.'));if(o&&last in o)o[last]=value;}
const shape=route=>{const [codes,rows={}]=Object.hasOwn(PLACES,route)?PLACES[route]:[{}];return {codes,rows};};
const isMap=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
/** The part of `state` to write down for a section. */
export function placeOf(state,route,searched=false){
 const {codes,rows}=shape(route),place={};
 for(const [path,fits] of Object.entries(searched?codes:{...codes,...rows})){const value=at(state,path);if(value!==undefined&&fits(value))place[path]=value;}
 return place;
}
const NAME=/^data-[a-z-]{1,30}$/,named=v=>Array.isArray(v)&&v.length>0&&v.length<5&&v.every(p=>Array.isArray(p)&&p.length===2&&typeof p[0]==='string'&&NAME.test(p[0])&&code(p[1])&&p[1]!=='');
// What a section that keeps its place to itself hands over: its page, and the one account it is about.
const spotted=v=>isMap(v)&&Object.keys(v).length<9&&Object.entries(v).every(([name,x])=>/^[a-z_]{1,20}$/.test(name)&&(number(x)||typeof x==='string'&&/^[a-z0-9_:~-]{0,64}$/i.test(x)));
const scrolled=v=>isMap(v)&&code(v.of)&&number(v.nth)&&number(v.top)&&Number.isInteger(v.left)&&Math.abs(v.left)<1e5;
/** What was written before the update, for this account and only just now → a place whose every value fits, or null. */
export function readPlace(text,{user,now=Date.now()}){
 let v;try{v=JSON.parse(text);}catch{return null;}
 if(!isMap(v)||v.user!==user||!RELEASE.test(v.from)||!number(v.y)||!code(v.route)||!(now-v.at>=0&&now-v.at<KEPT))return null;
 const {codes,rows}=shape(v.route),fits={...codes,...rows};
 return {from:v.from,route:v.route,y:v.y,state:Object.fromEntries(Object.entries(isMap(v.state)?v.state:{}).filter(([path,value])=>Object.hasOwn(fits,path)&&fits[path](value))),
  sorts:(Array.isArray(v.sorts)?v.sorts:[]).filter(p=>Array.isArray(p)&&sortedIn(v.route).includes(p[0])&&typeof p[1]==='string'&&readSort(p[0],p[1])),page:number(v.page)?v.page:0,chosen:(Array.isArray(v.chosen)?v.chosen:[]).filter(named).slice(0,6),
  scrolls:(Array.isArray(v.scrolls)?v.scrolls:[]).filter(scrolled).slice(0,6),record:named(v.record)?v.record:null,spot:spotted(v.spot)?v.spot:null,ticked:(Array.isArray(v.ticked)?v.ticked:[]).filter(id=>typeof id==='string'&&/^[0-9a-f-]{36}$/i.test(id))};
}

// ---- in the page --------------------------------------------------------------------------------------------------------
const E=name=>name.replace(/[^a-z0-9_:-]/gi,'');
const byName=pairs=>[...document.querySelectorAll('#page '+pairs.map(([name,value])=>`[${name}="${E(value)}"]`).join(''))].find(el=>el.getClientRects().length);
const nameOf=el=>[...el.attributes].filter(a=>NAME.test(a.name)&&a.value&&code(a.value)).map(a=>[a.name,a.value]).slice(0,4);
const SAID='صدرت نسخة جديدة',ACT='تحديث اللوحة',LATER='التحديث بعد الحفظ',LATE='لم تصل النسخة الجديدة بعد. يمكن إعادة المحاولة لاحقًا.';
/** In place of a section whose file went with the release that is open. */
export const sectionGone=()=>`<section class="panel nc-version-gone" role="alert">${bloom()}<div><h2>يلزم تحديث اللوحة لفتح هذا القسم</h2><p>صدرت نسخة جديدة منذ فتح اللوحة. بعد التحديث يُفتح القسم نفسه.</p><button type="button" class="button primary" data-version="go"><span>${ACT}</span></button></div></section>`;

/**
 * notify; state; user(): the account; held(): whether anything unsaved, ticked or under way would be lost by a reload;
 * record(): {action, value} of the button that opened the record on screen, when its address does not say it; moved(y): the
 * page was scrolled to its place; spot(route): {at(), go(place) → whether it could} of a section that keeps its place to itself;
 * ticked: of(), put(ids) of what stays ticked in the other sections; sorts: of(list), set(list, value); page: of(route), put(route, value) of a page counted by its filters.
 */
export function createVersion({notify,state,user,held,record=()=>null,moved=()=>{},spot=()=>null,ticked={of:()=>[],put(){}},sorts,page}){
 const mine=releaseIn(import.meta.url);
 let newer='',asked=Date.now(),asking=null,el=null,waits=false,going=false,route='',ticking=0,told=null,heard='',returning=null,unsay=null;

 // ---- when to ask: back in the tab, or in another section, and once in five minutes at the most.
 async function ask(){
  asked=Date.now();const said=await (asking??=askRelease().finally(()=>{asking=null;}));
  if(!said||said===mine)return false;
  newer=said;return true;
 }
 async function look(){
  if(newer||asking||!user()||document.hidden||!navigator.onLine||Date.now()-asked<EVERY)return;
  if(await ask())show();
 }
 if(mine){
  document.addEventListener('visibilitychange',()=>{if(document.hidden){if(newer)show(true);}else void look();});
  addEventListener('focus',()=>void look());addEventListener('online',()=>void look());
  document.addEventListener('click',e=>{const b=e.target.closest?.('[data-version]');if(b)void (b.dataset.version==='go'?go(b):meaning());});
  for(const type of ['input','change','click'])document.addEventListener(type,()=>{if(el)setTimeout(settle);},true);
 }

 // ---- the line of a phone and the chip of a computer.
 const bar=()=>document.querySelector('.topbar'),size=new ResizeObserver(()=>room());
 // By the width of the bar, and by what stands in it: larger text or a longer title leave less, so the next smaller form is taken.
 const crowded=()=>{
  const top=bar(),mine=el.getBoundingClientRect();
  return top.scrollWidth>top.clientWidth+1||[...top.querySelectorAll('.breadcrumbs,.live-state,.live-new,.topbar-actions')].some(n=>{const r=n.getBoundingClientRect();return r.width>0&&r.left<mine.right-1&&mine.left<r.right-1;});
 };
 const room=()=>{
  if(!el?.isConnected)return;if(el.dataset.at==='line'){el.dataset.room='full';return;}
  const wide=bar().clientWidth,forms=['full','word','mark'].slice(wide>=860?0:wide>=600?1:2);
  for(const form of forms){el.dataset.room=form;if(!crowded())break;}
 };
 /** `unseen`: nobody is looking at the page now (a new section, or the tab is left), so the line may take its room. */
 function show(unseen=false){
  const top=bar(),main=document.getElementById('page');
  if(!newer||!main||!top||el?.isConnected)return;
  const inBar=top.clientWidth>=860||!!document.querySelector('.workspace.has-record');
  // Above what is on screen it joins without a move; at the top of the list it waits for the next section.
  if(!inBar&&!unseen&&main.getBoundingClientRect().top>top.getBoundingClientRect().bottom-72)return;
  el=document.createElement('div');el.className='nc-version';el.dataset.at=inBar?'bar':'line';
  el.innerHTML=`<span class="nc-version-said">${bloom()}<span>${inBar?'نسخة جديدة':SAID}</span></span><button type="button" class="button" data-version="go">${ACT}</button><span class="nc-version-later">${bloom()}<span>${LATER}</span></span><button type="button" class="nc-version-mark" data-version="why">${bloom()}<span class="sr-only"></span></button>`;
  if(inBar){top.insertBefore(el,top.querySelector('.topbar-actions'));size.disconnect();for(const n of [top,...top.children])if(n!==el)size.observe(n);room();}
  else{
   const was=main.getBoundingClientRect().top,y=scrollY;room();main.before(el);
   // The browser may already have kept the rows in place by itself.
   const push=main.getBoundingClientRect().top-was;if(y>0&&push)scrollBy({top:push,behavior:'instant'});
  }
  waits=null;settle();
  if(!told){told=document.createElement('p');told.className='sr-only';told.setAttribute('role','status');document.body.append(told);}
  // Once for a release: the line is drawn again in each section.
  if(heard!==newer){heard=newer;setTimeout(()=>{told.textContent=`${SAID} من اللوحة. زر «${ACT}» في أعلى الصفحة.`;},60);}
  clearInterval(ticking);ticking=setInterval(settle,1000);
 }
 // Nothing to tell any more: the words go from the page too.
 const quiet=()=>{heard='';hide();if(told)told.textContent='';};
 function hide(){clearInterval(ticking);size.disconnect();el?.remove();el=null;}
 // Work under way that no section reports by a flag of its own: a button that is saving, and «تراجع» while it is offered.
 const busy=()=>[...document.querySelectorAll('.is-working,form[aria-busy=true]')].some(n=>!n.closest('.nc-version')&&!n.matches('[data-version]'))
  ||[...document.querySelectorAll('#toast .nc-message-action')].some(b=>b.textContent.trim().startsWith('تراجع'));
 // Whatever is written in an open window goes with a reload, and no window has to say so itself. A docked record is no such window.
 const waiting=()=>held()||busy()||!!document.querySelector('dialog:modal');
 function settle(){
  if(!el?.isConnected){if(el)hide();return;}
  if(going)return;
  const now=waiting();if(now===waits)return;
  waits=now;el.toggleAttribute('data-later',now);room();el.querySelector('.nc-version-mark .sr-only').textContent=now?`${SAID}. ${LATER}`:SAID;
 }
 // The flower alone says at a press what the words say where there is room.
 function meaning(){
  if(waiting())notify(`${SAID}. ${LATER}.`,{kind:'info',key:'version'});
  else offer(SAID+' من اللوحة.','info',ACT);
 }
 /** A message whose button updates. It leaves when a window opens, because messages stand over the window. */
 function offer(text,kind,label){
  if(waiting()){notify(`${LATER}.`,{kind:'info',key:'version'});return;}
  unsay?.disconnect();const away=notify(text,{kind,key:'version',action:{label,run:()=>go()}}),mine=unsay=new MutationObserver(()=>{if(!document.querySelector('dialog:modal'))return;mine.disconnect();away();});
  mine.observe(document.body,{subtree:true,attributes:true,attributeFilter:['open']});
 }

 // ---- the update.
 /** The new release, brought while this one is still on screen: over a slow line the wait is here, not on an empty page.
  *  → 'away' when the page itself does not come, 'old' when it is still this release, or ''. */
 async function bring(release){
  const own=`/console-release/${release}/`,seen=new Set(),signal=AbortSignal.timeout(20000);
  // Any other page is no console: an error of the host, or the sign-in of a network.
  const page=async signal=>{const answer=await fetch(location.pathname,{signal,cache:'no-cache'}),html=await answer.text();if(!answer.ok||!html.includes('/console-release/'))throw Error('page');return html;};
  let html;try{html=await page(signal);}catch{return 'away';}
  if(html.includes(`/console-release/${mine}/`))return 'old';
  const take=async url=>{
   if(seen.has(url)||!url.includes(own))return;seen.add(url);
   const text=await (await fetch(url,{signal})).text();
   if(url.endsWith('.js')&&!url.includes('/vendor/'))await Promise.all([...text.matchAll(/^\s*(?:(?:import|export)\b[^'"`;]*?\bfrom|import)\s*(['"])(\.[^'"]+)\1/gm)].map(m=>take(new URL(m[2],url).href)));
  };
  try{await Promise.all([...html.matchAll(/\b(?:src|href)="(\/console-release\/[^"]+)"/g)].map(m=>take(new URL(m[1],location.href).href)));}
  // The reload asks for what is missing, if there is still a site to ask.
  catch{try{await page(AbortSignal.timeout(8000));}catch{return 'away';}}
  return '';
 }
 async function go(button){
  if(going||!mine)return;
  if(waiting()){waits=null;settle();if(!el||button?.closest('.nc-version-gone'))notify(`${LATER}.`,{kind:'info',key:'version'});return;}
  going=true;const shown=button||el?.querySelector('[data-version]:not([data-version="why"])'),free=working(shown,'جارٍ التحديث…');let left=false;
  if(!shown?.getClientRects().length)notify('جارٍ تحديث اللوحة…',{kind:'info',key:'version',stay:Infinity});
  try{
   // The site is asked again: without an answer the page stays, because a reload would leave nothing on screen.
   const live=await askRelease();
   const away=()=>offer('تعذّر الوصول إلى النسخة الجديدة. يلزم التحقق من الإنترنت ثم إعادة المحاولة.','error','إعادة المحاولة');
   if(!live)return away();
   if(live===mine){newer='';quiet();notify('اللوحة محدّثة',{key:'version'});return;}
   const came=await bring(live);if(came==='away')return away();
   if(came==='old'){notify(LATE,{kind:'info',key:'version'});return;}
   // What began meanwhile is not lost for an update.
   if(waiting()){notify(`${LATER}.`,{kind:'info',key:'version'});return;}
   // Ticks that cannot be written down would be lost without a word.
   if(!write()&&ticked.of().length){notify(`${LATER}.`,{kind:'info',key:'version'});return;}
   left=true;location.reload();
  }finally{if(!left){going=false;free();waits=null;settle();}}
 }
 const searched=()=>[...document.querySelectorAll('#page input[type=search],#page [role=searchbox]')].some(i=>i.value.trim());
 function write(){
  const off=searched(),key=record(),boxes=off?[]:[...document.querySelectorAll('#page *')].filter(n=>n.scrollTop>0||n.scrollLeft).map(n=>{
   const of=n.classList[0]||'';return {of,nth:of?[...document.querySelectorAll('#page .'+CSS.escape(of))].indexOf(n):-1,top:Math.round(n.scrollTop),left:Math.round(n.scrollLeft)};
  }).filter(scrolled).slice(0,6);
  // The line goes with the update, so the list stands higher by it.
  const taken=el?.dataset.at==='line'&&scrollY>0?el.getBoundingClientRect().height+parseFloat(getComputedStyle(el).marginBlockEnd):0;
  const place={user:user(),from:mine,at:Date.now(),route:state.route,state:placeOf(state,state.route,off),sorts:sortedIn(state.route).map(list=>[list,sorts?.of(list)]).filter(([list,value])=>value&&readSort(list,value)),page:!off&&page?.of(state.route)||0,
   y:off?0:Math.max(0,Math.round(scrollY-taken)),scrolls:boxes,chosen:[...document.querySelectorAll(CHOSEN)].filter(n=>n.getClientRects().length).map(nameOf).filter(named).slice(0,6),
   record:key?[['data-action',key.action],['data-value',key.value]]:null,ticked:ticked.of(),spot:off&&state.route!=='financial-statements'?null:spot(state.route)?.at()||null};
  if(!spotted(place.spot))place.spot=null;
  try{sessionStorage.setItem(KEY,JSON.stringify(place));return true;}catch{return false;/* a browser that keeps nothing opens the section from its top */}
 }
 // The lists arrive after the page, each at its own time: what was chosen is pressed as soon as it is there, and the page is
 // put back at its place until it holds, or until she moves it herself.
 function arrive(place){
  const page=document.getElementById('main'),until=Date.now()+12e3,left=[...place.chosen];let opener=place.record,own=place.spot,quiet=0,frame=0;
  const STOP=['pointerdown','wheel','touchstart','keydown'];
  const end=()=>{returning=null;watch.disconnect();grown.disconnect();cancelAnimationFrame(frame);clearTimeout(quiet);for(const type of STOP)removeEventListener(type,end,true);};
  const step=()=>{
   frame=0;if(Date.now()>until||state.route!==place.route)return end();
   for(const name of [...left]){const b=byName(name);if(b){left.splice(left.indexOf(name),1);if(!pressed(b)&&!b.disabled)b.click();}}
   // Its page is a page of the tab and the record that were pressed.
   if(own&&!left.length&&spot(place.route)?.go(own))own=null;
   if(opener&&!document.querySelector('dialog[open]')){const b=byName(opener);if(b){opener=null;b.click();}}
   for(const {of,nth,top,left:x} of place.scrolls){const n=document.querySelectorAll('#page .'+CSS.escape(of))[nth];if(n&&(n.scrollTop!==top||n.scrollLeft!==x))n.scrollTo({top,left:x,behavior:'instant'});}
   if(Math.abs(scrollY-place.y)>1)scrollTo({top:place.y,behavior:'instant'});
   const there=Math.abs(scrollY-place.y)<=1;if(there)moved(place.y);
   clearTimeout(quiet);quiet=setTimeout(there&&!left.length&&!opener&&!own?end:step,1500);
  };
  const soon=()=>{frame||=requestAnimationFrame(step);},watch=new MutationObserver(soon),grown=new ResizeObserver(soon);
  watch.observe(page,{childList:true,subtree:true});grown.observe(document.body);for(const type of STOP)addEventListener(type,end,true);
  returning=end;soon();
 }

 return {
  /** After every drawing of the page. A new section asks, and carries the line from its first moment. */
  drawn(now){
   if(!mine)return;
   if(now!==route){route=now;if(el?.dataset.at==='line'||!el?.isConnected){hide();show(true);}void look();}
   // The same section drawn again: a line that was there comes back, and one that waits goes on waiting.
   else if(newer&&!el?.isConnected)show(!!el);
  },
  /** At the start, before the section reads: takes what the update left → whether it was one. */
  back(){
   if(!mine)return false;
   let text=null;try{text=sessionStorage.getItem(KEY);sessionStorage.removeItem(KEY);}catch{return false;}
   const place=text&&readPlace(text,{user:user()});if(!place)return false;
   if(place.from!==mine)notify('اللوحة محدّثة',{key:'version'});else notify(LATE,{kind:'info',key:'version'});
   if(place.ticked.length)ticked.put(place.ticked);
   if(place.route!==state.route)return true;
   for(const [path,value] of Object.entries(place.state))put(state,path,value);
   for(const [list,value] of place.sorts)sorts?.set(list,value);if(place.page)page?.put(place.route,place.page);
   arrive(place);return true;
  },
  /** The account signed out: nothing of its place stays. */
  forget(){returning?.();quiet();route='';try{sessionStorage.removeItem(KEY);}catch{/* nothing was kept */}},
  /** A file of a section did not come → whether that is because a newer release is live. */
  async gone(){return !!mine&&(!!newer||await ask());}
 };
}
