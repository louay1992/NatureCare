// One rule for the filters of every list: they stay for the account on this device until they are cleared, over a reload and
// over leaving the section, and what narrows a list always stands over it as chips, each with its own way out. What was typed in
// a search may be a customer's name or phone: it stays while the console is open and never reaches the device. The orders
// draw their own chips and keep their own entry (console-orders.js) by the same rule.
import {escapeHTML as E} from './console-model.js';
import {button,icon} from './console-views.js';
import {longDate} from './console-format.js';

/* ---------- on the device ---------- */
const STORE='naturecare-console-filters:',ORDERS='naturecare-console-orders-filters:';
function read(account){
 try{const v=JSON.parse(localStorage.getItem(STORE+account)||'{}');return v&&typeof v==='object'&&!Array.isArray(v)?v:{};}catch{return {};}
}
/** Signing out takes the filters of every account with it. The saved views stay: their owner named and saved them. */
export function forgetFilters(){
 try{for(const key of Object.keys(localStorage))if(key.startsWith(STORE)||key.startsWith(ORDERS))localStorage.removeItem(key);}catch{}
}

/* ---------- the chips ---------- */
export const filterChip=(label,value,action,key)=>`<span class="filter-chip"><span>${E(label)}${value?`: <b>${E(value)}</b>`:''}</span><button type="button" data-action="${action}" data-value="${E(key)}" aria-label="إزالة فلتر ${E(label)}">${icon('x')}</button></span>`;
export const filterChips=(chips,reset)=>chips.length?`<div class="filter-chips" role="group" aria-label="الفلاتر المطبّقة">${chips.join('')}${button('مسح الفلاتر',reset,'','text')}</div>`:'';

/* ---------- the sections ---------- */
// key: its entry on the device · on(s): it is the list on screen · of(s): the object its filters live in (`get` and `put` when they
// live in more than one place) · bar: what the chips stand under, the last match · search: the field that is typed · fields:
// [name on its chip, its control or its words] · none: a value that narrows nothing, when it is not empty · quiet: kept without a
// chip, as the order of a list is.
const at=route=>s=>s.route===route;
const by=attr=>name=>`[${attr}="${name}"]`;
const pressed=(action,value=v=>v)=>(name,v)=>`[data-action="${action}"][data-value="${CSS.escape(value(v))}"]`;
const PANEL='.panel > .toolbar,.panel > .inventory-toolbar,.panel > .pl-tools';
// The page's own search and filters (state.query, state.filters) are one pair for whichever of these sections is open.
const shared=(route,names)=>({key:route,on:at(route),search:'query',get:s=>({query:s.query,...Object.fromEntries(names.map(n=>[n,s.filters[n]]))}),
 put:(s,{query=s.query,...rest})=>{s.query=query;s.filters={...s.filters,...rest};}});
const peer=(key,view,route)=>({key:'peer-'+key,on:s=>(route?s.route===route:/^peer-/.test(s.route))&&(s.peerTransfers.view||'operations')===view,of:s=>s.peerTransfers[key].filters,bar:'.peer-filters,.peer-panel .pl-tools,.peer-panel > .toolbar',search:'search',
 fields:{status:['الحالة',by('data-peer-filter')],captain_id:['الكابتن',by('data-peer-filter')],province_id:['المحافظة',by('data-peer-filter')],currency:['العملة',by('data-peer-filter')],from:['من'],to:['إلى'],
  ...key==='analytics'&&{kind:['نوع العملية',by('data-peer-filter')]}},none:{status:'all',...key==='analytics'&&{kind:'all'}}});
const ops=(route,name,label,first)=>({key:route,on:at(route),of:s=>s.captainOps[route],bar:'.ops-panel > .toolbar,.ops-panel > .pl-tools',fields:{[name]:[label,pressed('ops-tab')]},none:{[name]:first}});
const invest=(key,on,fields,none)=>({key:'invest-'+key,on:s=>s.route==='investments'&&on(s.invest),of:s=>s.invest[key].filters,bar:'.inv-tools,.inv-panel > .pl-tools',search:'q',fields:Object.fromEntries(Object.entries(fields).map(([name,label])=>[name,[label,(n,v)=>
 `[data-inv-filter="${key}:${n}"],[data-action="inv-filter"][data-value="${CSS.escape(`${key}:${n}:${v}`)}"]`]])),none});

const SECTIONS=[
 {key:'catalogue',on:s=>s.route==='catalogue'&&s.catalogue.tab==='products',of:s=>s.catalogue.filters,bar:'.orders-bar,.cat-tools',search:'search',
  fields:{status:['الحالة',(n,v)=>`[data-cat-filter="status"],[data-action="cat-status"][data-value="${CSS.escape(v)}"]`],category:['الصنف',by('data-cat-filter')],collection:['المجموعة',by('data-cat-filter')],issue:['الجاهزية',by('data-cat-filter')],
   tag:['الوسم',by('data-cat-filter')],rank:['التصنيف',(n,v)=>`[data-cat-filter="rank"][value="${CSS.escape(v)}"]`],availability:['التوفّر',by('data-cat-filter')]}},
 {key:'offers',on:s=>s.route==='catalogue'&&s.catalogue.tab==='offers'&&!['report','customer'].includes(s.catalogue.offerView),of:s=>s.catalogue.filters,bar:'.orders-bar,.rank-bar',search:'offerSearch',
  fields:{offerStatus:['حالة العرض',(n,v)=>`[data-cat-filter="offerStatus"][value="${CSS.escape(v)}"]`]}},
 {key:'teams',on:s=>s.route==='teams'&&(s.teams.tab||'live')==='live',of:s=>s.teams.filters,bar:PANEL,search:'search',none:{status:'all'},
  fields:{supervisor:['المشرفة',by('data-teams-filter')],manager:['مديرة المبيعات',by('data-teams-filter')],deputy:['النائبة',by('data-teams-filter')],status:['الحالة',by('data-teams-filter')]}},
 {key:'staff',on:s=>s.route==='staff'&&!['admin','training'].includes(s.users.role),of:s=>s.users,bar:PANEL,search:'query',
  fields:{withoutTeam:['الفريق',()=>'بلا فريق',s=>s.users.role==='marketer']},none:{withoutTeam:false}},
 {key:'admins',on:s=>['staff','training'].includes(s.route)&&s.users.role==='admin',of:s=>s.users,bar:PANEL,search:'adminQuery',fields:{}},
 {key:'activity',on:at('activity'),of:s=>s.audit.filters,bar:PANEL,search:'search',fields:{kind:['النوع',by('data-audit-filter')],action:['العملية',by('data-audit-filter')],from:['من'],to:['إلى']}},
 {key:'stock',on:s=>s.route==='stock'&&!!s.stock.warehouse&&s.stock.tab==='inventory',of:s=>s.stock,bar:PANEL,search:'search',none:{availability:'all',sort:'name'},quiet:['sort'],
  fields:{category:['الصنف',by('data-stock-field')],availability:['التوفّر',by('data-stock-field')]}},
 // The invoices and transfers of one warehouse stand inside it with the same filters, all but the warehouse.
 {key:'invoices',on:s=>s.route==='invoices'||s.route==='stock'&&!!s.stock.warehouse&&s.stock.tab==='invoices',of:s=>s.invoices,bar:PANEL,search:'search',none:{status:'all'},
  fields:{warehouse:['المستودع',by('data-invoice-field'),at('invoices')],status:['الحالة',by('data-invoice-field')]}},
 {key:'transfers',on:s=>s.route==='transfers'||s.route==='stock'&&!!s.stock.warehouse&&s.stock.tab==='transfers',of:s=>s.transfers,bar:PANEL,none:{status:'all'},
  fields:{warehouse:['المستودع',by('data-transfer-field'),at('transfers')],status:['الحالة',by('data-transfer-field')]}},
 {...shared('finance',['due']),bar:'.panel > .toolbar:has([data-page-search]),.panel > .pl-tools',fields:{due:['الأرصدة',()=>'المستحقة فقط']},none:{due:false}},
 {...shared('pickups',['status','captain','province']),bar:'.pickup-filters,.panel > .pl-tools',
  fields:{status:['الحالة',pressed('pickup-status')],captain:['الكابتن',by('data-filter')],province:['المحافظة',by('data-filter')]}},
 {...shared('coverage',['province','coverageType','company','gaps']),bar:'.coverage-toolbar',none:{gaps:false},
  fields:{province:['المحافظة',pressed('province-filter')],coverageType:['نوع التنفيذ',by('data-filter')],company:['شركة الشحن',(n,v,s)=>s.coverageOptions?.companies?.find(c=>c.id===v)?.name||''],gaps:['المناطق',()=>'تحتاج إعدادًا']}},
 {key:'shipping',on:s=>s.route==='shipping'&&s.shipping.tab==='orders',of:s=>s.shipping.orders.filters,bar:'.ship-body .inventory-toolbar,.ship-body .pl-tools',search:'search',
  fields:{company:['شركة الشحن',by('data-ship-filter')],stage:['المرحلة',by('data-ship-filter')],cod:['التحصيل',by('data-ship-filter')]}},
 peer('stock','operations','peer-stock'),peer('cash','operations','peer-cash'),peer('requests','requests'),peer('analytics','analytics'),
 ops('followups','filter','المتابعات','postponed'),ops('decisions','status','الحالة','open'),ops('versions','filter','الإصدار','all'),
 (r=>({...r,fields:{...r.fields,captain:['الكابتن',()=>'[data-ops-field="captain"]']}}))(ops('rounds','status','الحالة','submitted')),
 {key:'captain-requests',on:at('captain-requests'),of:s=>s.captainRequests,bar:'.creq-toolbar,.creq-panel > .pl-tools',search:'q',none:{status:'pending'},
  fields:{status:['الحالة',pressed('creq-tab')],kind:['النوع',by('data-creq-field')],method:['طريقة الدفع',by('data-creq-field')],captain:['الكابتن',by('data-creq-field')]}},
 {key:'incentives',on:at('incentives'),of:s=>s.incentives,bar:'.creq-toolbar,.inc-panel > .pl-tools',search:'q',fields:{status:['الحالة',by('data-inc-field')],province:['المحافظة',by('data-inc-field')]}},
 {key:'incentive-settings',on:at('incentive-settings'),of:s=>s.incentiveSettings,bar:'.incs-captains > .toolbar,.incs-captains > .pl-tools',search:'q',fields:{filter:['الكباتن',pressed('incs-filter')]}},
 invest('deposits',i=>i.tab==='deposits',{channel:'القناة',status:'الحالة'},{status:'open'}),
 invest('wallets',i=>i.tab==='wallets'&&i.walletView!=='transfers',{}),
 invest('transfers',i=>i.tab==='wallets'&&i.walletView==='transfers',{direction:'الاتجاه'}),
 invest('positions',i=>i.tab==='positions',{model:'نوع المشاركة',status:'الحالة'}),
 invest('campaigns',i=>i.tab==='campaigns',{status:'الحالة'}),
 invest('sales',i=>i.tab==='sales',{attribution:'النسبة',state:'الحالة',link_status:'الربط'}),
 invest('log',i=>i.tab==='log',{entity:'السجل'}),
];

/* ---------- what a filter says ---------- */
// The words of a filter are the words of its own control, so the chip and the list of choices never part.
function said(control,value){
 if(!control)return '';
 const text=control.matches('select')?[...control.options].find(o=>o.value===String(value))?.textContent:control.matches('input[type=radio],input[type=checkbox]')?control.closest('label')?.querySelector('span')?.textContent
  :control.matches('button')?(control.querySelector('span:not(.sr-only)')||control).textContent:String(value);
 return (text||'').replace(/\s*\([\d,.]+\)\s*$/,'').trim();
}

/**
 * page(): the element the sections are drawn in. load[key](): reads or draws the list of that section again, from its first page.
 * extra: sections that keep their filters to themselves, described as the ones above, with their own get and put.
 */
export function filterKeeper({state,page,load,extra=[]}){
 const sections=[...SECTIONS,...extra];
 let account='',kept={},held={},stood=null,landing=false;
 const get=d=>d.get?d.get(state):d.of(state);
 const put=(d,patch)=>d.put?d.put(state,patch):Object.assign(d.of(state),patch);
 const first=(d,name)=>d.none?.[name]??'';
 const names=d=>[...Object.keys(d.fields),...d.quiet||[]];
 const narrows=(d,name,v)=>v!=null&&v!==first(d,name)&&(v!==''||first(d,name)!=='');
 const here=()=>account&&state.user?sections.find(d=>d.on(state)):null;
 const now=()=>{const d=here();if(!d)return null;const values=get(d);return values?{d,values}:null;};
 const active=({d,values})=>[...Object.keys(d.fields).filter(n=>(!d.fields[n][2]||d.fields[n][2](state))&&narrows(d,n,values[n])),...d.search&&String(values[d.search]??'').trim()?[d.search]:[]];
 function words(d,name,value){
  if(name===d.search)return String(value).trim();
  if(/^\d{4}-\d\d-\d\d$/.test(value))return longDate(value);
  const how=d.fields[name][1],text=typeof how==='function'?how(name,value,state):'';
  return text&&/^\[/.test(text)?said(page()?.querySelector(text),value):text||'';
 }
 // Only what differs from the first view is written: a list nobody narrowed has no entry.
 function remember({d,values}){
  const own=Object.fromEntries(names(d).filter(n=>narrows(d,n,values[n])).map(n=>[n,values[n]]));
  held[d.key]={...Object.fromEntries(names(d).map(n=>[n,values[n]??first(d,n)])),...d.search&&{[d.search]:values[d.search]??''}};
  if(JSON.stringify(own)===JSON.stringify(kept[d.key]||{}))return;
  if(Object.keys(own).length)kept[d.key]=own;else delete kept[d.key];
  // Another tab of the same account may have kept the filters of another list since.
  const all={...read(account),[d.key]:kept[d.key]};
  try{if(Object.values(all).some(Boolean))localStorage.setItem(STORE+account,JSON.stringify(all));else localStorage.removeItem(STORE+account);}catch{}
 }
 // An entry written by another version of the console, or by hand: only the known names, each of its own kind.
 const known=d=>Object.fromEntries(names(d).filter(n=>typeof kept[d.key]?.[n]===typeof first(d,n)&&String(kept[d.key][n]).length<=80).map(n=>[n,kept[d.key][n]]));

 /** The chips over the list on screen, and its filters on the device. Called after every drawing of the page: it changes nothing twice. */
 function sync(){
  const found=now(),root=page();if(!root)return;
  if(found)remember(found);
  const list=found?active(found):[],row=root.querySelector('.filter-bar');
  const bar=list.length?[...root.querySelectorAll(found.d.bar)].at(-1):null;
  if(!bar){row?.remove();return land();}
  const html=filterChips(list.map(n=>filterChip(n===found.d.search?'بحث':found.d.fields[n][0],words(found.d,n,found.values[n]),'filter-off',n)),'filters-off');
  if(row?.previousElementSibling===bar&&row.dataset.said===html)return land();
  const next=document.createElement('template');next.innerHTML=html;
  const made=next.content.firstElementChild;made.classList.add('filter-bar');made.dataset.said=html;
  row?.remove();bar.after(made);land();
 }
 // A list drawn again takes the pressed chip with it: the focus comes back to the one that stands in its place, until it is
 // moved by the reader (moved).
 function land(first){if(stood&&(first||document.activeElement===document.body)){landing=true;stood();landing=false;}}
 function hold(settle){stood=settle;land(true);}
 const presses=()=>[...page()?.querySelectorAll('.filter-bar [data-action=filter-off]')||[]];
 function settle(index){
  const left=presses(),d=here(),next=left[index]||left.at(-1);
  if(next){next.focus({preventScroll:true});return;}
  // After the last one: the button or the first field of the filters, wherever this screen keeps them.
  const bars=d?[...page().querySelectorAll(d.bar)]:[],near=what=>bars.flatMap(bar=>[...bar.querySelectorAll(what)]).find(e=>e.getClientRects().length);
  (near('details.popover>summary')||near('input[type=search]')||near('select,button,input'))?.focus({preventScroll:true});
 }
 function change(patch){const d=here();if(!d)return;put(d,patch);load[d.key]?.();sync();}
 return {
  sync,
  /** The account is known: its filters go to their sections before any of them is read. */
  start(id){
   account=id||'';kept=account?read(account):{};held={};
   for(const d of sections)if(!d.get&&d.of(state))Object.assign(d.of(state),known(d));
  },
  stop(){account='';kept={};held={};stood=null;},
  /** The page's own search and filters on the way into a section: what the way brings wins, else what was left there. */
  arrive(route,given={}){
   const d=sections.find(x=>x.key===route&&x.get);
   if(!d||Object.keys(given).some(n=>n in d.fields))return {query:'',filters:given};
   const {query='',...filters}=held[route]||known(d);return {query,filters:{...given,...filters}};
  },
  /** What a section that keeps its filters to itself starts with. */
  of(key){const d=sections.find(x=>x.key===key);return {...held[key]||(d?known(d):{})};},
  press(action,name){
   const found=now();if(!found)return;const {d}=found;
   const index=presses().findIndex(b=>b.dataset.value===name);
   change(action==='filters-off'?Object.fromEntries([...Object.keys(d.fields).filter(n=>!d.fields[n][2]||d.fields[n][2](state)).map(n=>[n,first(d,n)]),...d.search?[[d.search,'']]:[]]):{[name]:name===d.search?'':first(d,name)});
   hold(()=>settle(Math.max(0,index)));
  },
  /** The focus after a chip of the orders, which draw their own. */
  hold,
  /** The reader went elsewhere: a later drawing leaves the focus there. */
  moved(){if(!landing)stood=null;}
 };
}
