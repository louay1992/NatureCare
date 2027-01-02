// One rule for the filters of every list: they stay for the account on this device until they are cleared, over a reload and
// over leaving the section, and what narrows a list always stands over it as chips, each with its own way out. What was typed in
// a search may be a customer's name or phone: it stays while the console is open and never reaches the device. The orders
// draw their own chips and keep their own entry (console-orders.js) by the same rule.
import {escapeHTML as E} from './console-model.js';
import {button,icon} from './console-views.js';
import {longDate} from './console-format.js';
import {kinds,services,statuses,waits} from './console-state.js';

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
// [name on its chip, its control or its words] · none: the first view of the list, where it is not empty · quiet: kept without a
// chip, as the order of a list is.
const at=route=>s=>s.route===route;
const by=attr=>name=>`[${attr}="${name}"]`;
const pressed=(action,value=v=>v)=>(name,v)=>`[data-action="${action}"][data-value="${CSS.escape(value(v))}"]`;
const PANEL='.panel > .toolbar,.panel > .inventory-toolbar,.panel > .pl-tools';
// The page's own search and filters (state.query, state.filters) are one pair for whichever of these sections is open.
const shared=(route,names)=>({key:route,shared:true,on:at(route),search:'query',get:s=>({query:s.query,...Object.fromEntries(names.map(n=>[n,s.filters[n]]))}),
 put:(s,{query=s.query,...rest})=>{s.query=query;s.filters={...s.filters,...rest};}});
const peer=(key,view,route)=>({key:'peer-'+key,on:s=>(route?s.route===route:/^peer-/.test(s.route))&&(s.peerTransfers.view||'operations')===view,of:s=>s.peerTransfers[key].filters,bar:'.peer-filters,.peer-panel .pl-tools,.peer-panel > .toolbar',search:'search',
 fields:{status:['الحالة',by('data-peer-filter')],captain_id:['الكابتن',by('data-peer-filter')],province_id:['المحافظة',by('data-peer-filter')],currency:['العملة',by('data-peer-filter')],from:['من'],to:['إلى'],
  ...key==='analytics'&&{kind:['نوع العملية',by('data-peer-filter')]}},none:{status:'all',...key==='analytics'&&{kind:'all'}}});
const ops=(route,name,label,first)=>({key:route,on:at(route),of:s=>s.captainOps[route],bar:'.ops-panel > .toolbar,.ops-panel > .pl-tools',fields:{[name]:[label,pressed('ops-tab')]},none:{[name]:first}});
const invest=(key,on,fields,none)=>({key:'invest-'+key,on:s=>s.route==='investments'&&on(s.invest),of:s=>s.invest[key].filters,bar:'.inv-tools,.inv-panel > .pl-tools',search:'q',fields:Object.fromEntries(Object.entries(fields).map(([name,label])=>[name,[label,(n,v)=>
 `[data-inv-filter="${key}:${n}"],[data-action="inv-filter"][data-value="${CSS.escape(`${key}:${n}:${v}`)}"]`]])),none});
// A section that keeps its filters to itself hands over the list it shows as `listFilters`: name() of that list, get(), put(next),
// show() draws or reads it again, first() where its first view moves, ask() where something unsaved may stand beside it.
const own=(box,list,rest)=>({key:box+'-'+list,box,list,...rest});
const named=form=>name=>`${form} [name="${name}"]`;
const chosen=(attr,name,value='data-id')=>(n,v)=>`[${attr}="${name}"][${value}="${CSS.escape(v)}"]`;
const labels=(control,names)=>Object.fromEntries(Object.entries(names).map(([name,label])=>[name,[label,control]]));
const club=(list,search,fields,none,bar='.club-toolbar')=>own('club',list,{bar,search:search&&'query',fields,none});
const DATES={from:['من'],to:['إلى']};

const SECTIONS=[
 // The window of the exchanges stands over whichever section opened it.
 own('exchanges','list',{within:()=>document.querySelector('#exchange-desk .ex-page'),bar:'.ex-filters',search:'search',
  fields:{mode:['الحالات',chosen('data-ex','mode')],...labels(named('.ex-filters'),{status:'حالة الملف',transport:'طريقة التنفيذ',reason:'سبب التبديل'})}}),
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
 {key:'stock',on:s=>s.route==='stock'&&!!s.stock.warehouse&&s.stock.tab==='inventory',of:s=>s.stock,bar:PANEL,search:'search',none:{availability:'all',sort:'urgent'},quiet:['sort'],
  fields:{category:['الصنف',by('data-stock-field')],availability:['التوفّر',by('data-stock-field')]}},
 {key:'runout',on:s=>s.route==='stock'&&!s.stock.warehouse&&s.stock.view==='runout',of:s=>s.runout,bar:PANEL,search:'search',none:{state:'short',sort:'urgent'},quiet:['sort'],
  fields:{state:['الحالة',pressed('runout-state')],warehouse:['المستودع',by('data-runout-field')],category:['الصنف',by('data-runout-field')]}},
 // The invoices and transfers of one warehouse stand inside it with the same filters, all but the warehouse.
 {key:'invoices',on:s=>s.route==='invoices'||s.route==='stock'&&!!s.stock.warehouse&&s.stock.tab==='invoices',of:s=>s.invoices,bar:PANEL,search:'search',none:{status:'all'},
  fields:{warehouse:['المستودع',by('data-invoice-field'),at('invoices')],status:['الحالة',by('data-invoice-field')]}},
 {key:'transfers',on:s=>s.route==='transfers'||s.route==='stock'&&!!s.stock.warehouse&&s.stock.tab==='transfers',of:s=>s.transfers,bar:PANEL,none:{status:'all'},
  fields:{warehouse:['المستودع',by('data-transfer-field'),at('transfers')],status:['الحالة',by('data-transfer-field')]}},
 {...shared('finance',['due']),bar:'.panel > .toolbar:has([data-page-search]),.panel > .pl-tools',fields:{due:['الأرصدة',()=>'المستحقة فقط']},none:{due:false}},
 {...shared('pickups',['status','captain','province']),bar:'.pickup-filters,.panel > .pl-tools',
  fields:{status:['الحالة',pressed('pickup-status')],captain:['الكابتن',by('data-filter')],province:['المحافظة',by('data-filter')]}},
 {...shared('coverage',['province','coverageType','coverageDay','company','gaps']),bar:'.coverage-toolbar',none:{gaps:false},
  fields:{province:['المحافظة',pressed('province-filter')],coverageDay:['يوم التوصيل',by('data-filter')],coverageType:['نوع التنفيذ',by('data-filter')],company:['شركة الشحن',(n,v,s)=>s.coverageOptions?.companies?.find(c=>c.id===v)?.name||''],gaps:['المناطق',()=>'تحتاج إعدادًا']}},
 {key:'shipping',on:s=>s.route==='shipping'&&s.shipping.tab==='orders',of:s=>s.shipping.orders.filters,bar:'.ship-body .inventory-toolbar,.ship-body .pl-tools',search:'search',
  fields:{company:['شركة الشحن',by('data-ship-filter')],stage:['المرحلة',by('data-ship-filter')],cod:['المال',by('data-ship-filter')],waiting:['بحاجة لإجراء',by('data-ship-filter')]}},
 peer('stock','operations','peer-stock'),peer('cash','operations','peer-cash'),peer('requests','requests'),peer('analytics','analytics'),
 ops('followups','filter','المتابعات','postponed'),ops('decisions','status','الحالة','open'),ops('versions','filter','الإصدار','all'),
 {...ops('rounds'),fields:{captain:['الكابتن',()=>'[data-ops-field="captain"]']},none:{}},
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
 {key:'diagnostics',on:at('diagnostics'),of:s=>s.diagnostics.filters,bar:'.diagnostic-filters',search:'search',none:{days:'30'},
  fields:labels(by('data-diagnostic-filter'),{app:'التطبيق',state:'الحالة',severity:'الخطورة',environment:'البيئة',days:'الفترة'})},
 own('custody','accounts',{bar:'.ca-filters,.pl-tools:has(.ca-search)',search:'search',fields:labels(named('[data-ca-form="accounts"]'),{state:'حالة الحساب'})}),
 own('profitability','report',{bar:'[data-profit-filters]',search:'search',quiet:['sort'],fields:{...DATES,...labels(named('[data-profit-filters]'),{date_basis:'أساس الفترة',product:'المنتج',
  category:'الصنف',province:'المحافظة',area:'المنطقة',warehouse:'المستودع',captain:'الكابتن',team:'الفريق',source:'مصدر الطلب',fulfillment:'طريقة التنفيذ',offer:'العروض',returns:'المرتجعات',
  funding:'التمويل',quality:'اكتمال البيانات',profit:'النتيجة'})}}),
 own('leadership','applications',{bar:'.ld-list-head',fields:{status:['الحالة',chosen('data-ld','app-filter')]},none:{status:'pending'}}),
 own('leadership','escalations',{bar:'.ld-list-head',fields:{status:['الحالة',chosen('data-ld','esc-filter')]},none:{status:'open'}}),
 own('tsa','transfers',{bar:'.tr-search',search:'search',fields:labels(named('.tr-search'),{kind:'المسار',status:'الحالة'})}),
 // On a phone the fields of the telecom lists are in a window that is not there yet: their words come from the lists themselves.
 own('telecom','orders',{bar:'[data-content] .tc-filters,.tc-tools',search:'q',fields:{service:['الخدمة',(n,v)=>services[v]],status:['الحالة',(n,v)=>statuses[v]],waiting:['بحاجة لإجراء',(n,v)=>waits[v]],...DATES}}),
 own('telecom','entries',{bar:'[data-content] .tc-filters,.tc-tools',fields:{kind:['الحركة',(n,v)=>kinds[v]],...DATES}}),
 own('telecom','audit',{bar:'[data-content] .tc-filters,.tc-tools',fields:DATES}),
 ...['campaigns','pages','settlement','support'].map(list=>own('ads',list,{bar:'.ads-queue-head:has([data-ads-filter])',search:'query',fields:{filterValue:['الحالة',()=>'[data-ads-filter] [name="filter"]']}})),
 own('ads','statements',{bar:'[data-ap-pane=statements] .ap-list-head,.ap-filters',search:'q',fields:{...labels(named('.ap-filters'),{partner_id:'الجهة',account_id:'الحساب الإعلاني',campaign_id:'الحملة',kind:'النوع',status:'الحالة'}),...DATES}}),
 club('store',true,{filter:['الحالة',chosen('data-club-filter','store','data-value')]},{filter:'all'}),
 club('claims',true,{stage:['المرحلة',chosen('data-club-filter','claims','data-value')]},{stage:'open'}),
 club('vouchers',true,{status:['الحالة',chosen('data-club-filter','vouchers','data-value')],source:['المصدر',()=>'[data-club-select="vouchers-source"]']}),
 club('members',true,{team:['الفريق',()=>'[data-club-select="members-team"]']}),
 club('monthly-activities',false,{filter:['الحالة',chosen('data-club-act','monthly-filter')]},{filter:'all'},'.monthly-workspace > .club-chips'),
 club('devices',false,{deviceFilter:['الأجهزة',()=>'[data-club-select="devices"]']},{},'.club-panel-head'),
 own('goals','challenges',{bar:'.ga-toolbar',search:'query',fields:{filter:['الحالة',(n,v)=>`[data-ga-filter="${CSS.escape(v)}"]`]},none:{filter:'all'}}),
];

/* ---------- what a filter says ---------- */
// The words of a filter are the words of its own control, so the chip and the list of choices never part.
function said(control,value){
 if(!control)return '';
 const inside=e=>[...e.childNodes].filter(n=>n.nodeName!=='B').map(n=>n.textContent).join('');
 const text=control.matches('select')?[...control.options].find(o=>o.value===String(value))?.textContent:control.matches('input[type=radio],input[type=checkbox]')?control.closest('label')?.querySelector('span')?.textContent
  :control.matches('button')?inside(control.querySelector('span:not(.sr-only)')||control):String(value);
 return (text||'').replace(/\s*\([\d,.]+\)\s*$/,'').trim();
}

/**
 * page(): the element the sections are drawn in. load[key](): reads or draws the list of that section again, from its first page.
 * boxes[box]: [its route, what holds its listFilters while it is there], for the sections that keep their filters to themselves.
 */
export function filterKeeper({state,page,load,boxes}){
 let account='',kept={},held={},stood=null,landing=false;
 const box=d=>{const api=d.box&&boxes[d.box][1]()?.listFilters;return api?.name()===d.list?api:null;};
 const on=d=>d.box?[undefined,state.route].includes(boxes[d.box][0])&&!!box(d):d.on(state);
 const get=d=>d.box?box(d).get():d.get?d.get(state):d.of(state);
 const put=(d,patch)=>d.box?box(d).put(patch):d.put?d.put(state,patch):Object.assign(d.of(state),patch);
 const first=(d,name)=>(d.box&&box(d)?.first?.()||d.none)?.[name]??'';
 // The first view, all of a list, a switch that is off: nothing is hidden, so there is nothing to say.
 const tells=v=>v!==''&&v!=='all'&&v!==false;
 const names=d=>[...Object.keys(d.fields),...d.quiet||[]];
 const narrows=(d,name,v)=>v!=null&&v!==first(d,name)&&(v!==''||first(d,name)!=='');
 const here=()=>account&&state.user?SECTIONS.find(on):null;
 const place=d=>d?.within?.()||page();
 const now=()=>{const d=here();if(!d)return null;const values=get(d);return values?{d,values}:null;};
 const active=({d,values})=>[...Object.keys(d.fields).filter(n=>(!d.fields[n][2]||d.fields[n][2](state))&&tells(values[n])&&narrows(d,n,values[n])),...d.search&&String(values[d.search]??'').trim()?[d.search]:[]];
 function words(d,name,value){
  if(name===d.search)return String(value).trim();
  if(/^\d{4}-\d\d-\d\d$/.test(value))return longDate(value);
  const how=d.fields[name][1],text=typeof how==='function'?how(name,value,state):'';
  return text&&/^[.[]/.test(text)?said(place(d)?.querySelector(text),value):text||'';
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
  const found=now(),root=place(found?.d);if(!root)return;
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
 const presses=()=>[...place(here())?.querySelectorAll('.filter-bar [data-action=filter-off]')||[]];
 function settle(index){
  const left=presses(),d=here(),next=left[index]||left.at(-1);
  if(next){next.focus({preventScroll:true});return;}
  // After the last one: the button or the first field of the filters, wherever this screen keeps them.
  const bars=d?[...place(d).querySelectorAll(d.bar)]:[],near=what=>bars.flatMap(bar=>[...bar.querySelectorAll(what)]).find(e=>e.getClientRects().length);
  (near('details.popover>summary')||near('input[type=search]')||near('select,button,input'))?.focus({preventScroll:true});
 }
 function change(d,patch){put(d,patch);const read=d.box?box(d).show():load[d.key]?.();sync();return read;}
 return {
  sync,
  /** The account is known: its filters go to their sections before any of them is read. */
  start(id){
   account=id||'';kept=account?read(account):{};held={};
   for(const d of SECTIONS)if(d.box?box(d):!d.shared&&d.of(state))put(d,known(d));
  },
  /** A section that keeps its filters to itself has come since (console-parts.js): it starts with its own. */
  came(name){if(account)for(const d of SECTIONS)if(d.box===name&&box(d))put(d,known(d));},
  stop(){account='';kept={};held={};stood=null;},
  /** The page's own search and filters on the way into a section: what the way brings wins, else what was left there. */
  arrive(route,given={}){
   const d=SECTIONS.find(x=>x.key===route&&x.shared);
   if(!d||Object.keys(given).some(n=>n in d.fields))return {query:'',filters:given};
   const {query='',...filters}=held[route]||known(d);return {query,filters:{...given,...filters}};
  },
  /** What a section that keeps its filters to itself starts with. */
  of(key){const d=SECTIONS.find(x=>x.key===key);return {...held[key]||(d?known(d):{})};},
  press(action,name){
   const found=now();if(!found)return;const {d}=found;
   const index=presses().findIndex(b=>b.dataset.value===name),gone=action==='filters-off'?active(found):[name];
   const off=()=>{if(here()!==d)return;const read=change(d,Object.fromEntries(gone.map(n=>[n,n===d.search?'':first(d,n)])));hold(()=>settle(Math.max(0,index)));read?.then?.(()=>land());};
   const asked=d.box&&box(d).ask?.();
   if(asked)void asked.then(yes=>{if(yes)off();});else off();
  },
  /** The focus after a chip of the orders, which draw their own. */
  hold,
  /** The reader went elsewhere: a later drawing leaves the focus there. */
  moved(){if(!landing)stood=null;}
 };
}
