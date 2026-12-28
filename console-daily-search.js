import {escapeHTML as E,matches,ROUTES,amount,shortDate,longDate} from './console-model.js';
import {menuEntry,plain,sectionTabs} from './console-presentation.js';
import {fold,searchNumber} from './console-search.js';
import {statusKey,statusPill} from './console-orders.js';
import {postponedFlag} from './console-postponed.js';
import {callLink,numberText} from './console-contact.js';

const labels={
 'filtered-orders':'اختصارات البحث',person:'الحسابات',order:'الطلبات','order-all':'الطلبات',
 team:'الفرق','team-row':'الفرق',statement:'السجلات المالية',product:'المنتجات',route:'الأقسام',command:'إجراءات سريعة',filter:'فلاتر جاهزة',step:'إجراءات متاحة الآن'
};
// Always in this order, from the first drawing on: what the page has at once comes first, and what is still on its way never
// opens a place above it.
const GROUPS=['اختصارات البحث','الأقسام','إجراءات متاحة الآن','إجراءات سريعة','فلاتر جاهزة','الطلبات','المنتجات','الحسابات','الفرق','السجلات المالية'];
const scope={person:'staff',order:'orders','order-all':'orders',team:'teams','team-row':'teams',statement:'financial-statements',product:'catalogue','filtered-orders':'orders'};
// Whoever makes these rows asked already whether the account may use them.
const UNSCOPED=new Set(['command','filter','step']);
export function groupSearch(local,remote,canRead,quick,first){
 const groups=new Map(),seen=new Set();
 const all=[...(quick?[{...quick,type:'filtered-orders',id:'quick',icon:'faders'}]:[]),...remote,...local];
 for(const item of all){
  const {type,id}=item;
  if(!id||!Object.hasOwn(labels,type)||(!UNSCOPED.has(type)&&!canRead(type==='route'?id:scope[type])))continue;
  const label=labels[type],key=label+'~'+(item.teamId||id);
  if(seen.has(key))continue;
  seen.add(key);
  if(!groups.has(label))groups.set(label,[]);
  groups.get(label).push(item);
 }
 const at=label=>label===labels[first]?-1:GROUPS.indexOf(label);
 return [...groups].sort(([a],[b])=>at(a)-at(b));
}
// Other names a section goes by, beside its own.
const ALSO={
 home:'الرئيسية نظرة اليوم مساحة العمل لوحة التحكم',orders:'طلبيات طلبية أوردرات مرتجع مرتجعات إرجاع',catalogue:'الكتالوج بضاعة الأسعار العروض عرض خصم خصومات تخفيض المجموعات',teams:'فريق المشرفات',
 leadership:'القيادة أكواد تعيين',coverage:'المناطق المحافظات أجور التوصيل تغطية',stock:'مخزن مخازن الجرد الكميات بضاعة',
 'wait-supply':'النواقص توريد',invoices:'فاتورة المشتريات إدخال',transfers:'مناقلة نقل بضاعة',shipping:'شركات النقل شحنات','peer-stock':'مناقلة تبادل بضاعة مناقلات البضاعة',
 finance:'المالية الديون الذمم الدفعات المدفوعات أرصدة الكباتن','financial-statements':'كشف حساب كشوف رصيد تقارير','custody-reconciliation':'العهد عهدة الكباتن تقارير',
 'captain-requests':'دفعة مصروف',incentives:'المكافآت حافز بونص','incentive-settings':'المكافآت حافز بونص','peer-cash':'حوالات تحويل تحويلات العهدة',pickups:'سحب الأرباح طلب سحب طلبات السحب',
 followups:'المؤجلة المؤجلات تأجيل مواعيد',decisions:'قرار',rounds:'جولة',versions:'تحديثات إصدار',rewards:'أرباح المحفظة رصيد سحب السحب سحوبات',profitability:'ربح الأرباح الخسارة تقرير تقارير',
 goals:'هدف',points:'نادي النقاط الولاء بلس متجر قسيمة قسائم',investments:'المستثمرون مستثمر','ad-funding':'إعلانات حملات',diagnostics:'مركز الأعطال المشاكل',activity:'النشاط التدقيق',
 settings:'الإعدادات ضبط',staff:'الحسابات الموظفون الصلاحيات الكباتن',training:'حساب تجريبي',downloads:'تنزيل التطبيقات روابط',intros:'مقدمة شاشات البداية',
 backups:'نسخة نسخ احتياطية استعادة backup',tsa:'شام كاش حوالة',telecom:'رصيد وحدات باقات اتصال','nature-ai':'الذكاء الاصطناعي زهرة وردة الوكيل'
};
// What can be started from the search: the section it belongs to (null for none), its action and value, its name as its button
// has it, other words for it, and its icon.
const COMMANDS=[
 ['orders','order-new','','طلب جديد','إضافة إنشاء طلبية','plus'],
 ['catalogue','edit','new-product','منتج جديد','إضافة إنشاء','plus'],
 ['catalogue','edit','category','صنف جديد','إضافة إنشاء تصنيف','plus'],
 ['teams','edit','team','فريق جديد','إضافة إنشاء','plus'],
 ['staff','edit','staff','حساب جديد','إضافة إنشاء مستخدم مسوقة مشرفة','plus'],
 ['invoices','invoice-new','','فاتورة جديدة','إضافة إنشاء إدخال','plus'],
 ['transfers','transfer-new','','مناقلة جديدة','إضافة إنشاء نقل','plus'],
 ['stock','edit','warehouse','مستودع جديد','إضافة إنشاء مخزن','plus'],
 ['coverage','new-area','','منطقة جديدة','إضافة إنشاء','plus'],
 ['coverage','edit','province','محافظة جديدة','إضافة إنشاء','plus'],
 [null,'appearance','','تخصيص المظهر','الألوان الخط الثيم','sliders-horizontal'],
 [null,'notifications','','مركز الإشعارات','إشعار تنبيهات','bell'],
 [null,'refresh','','تحديث البيانات','','arrows-clockwise'],
 [null,'keys-help','','اختصارات لوحة المفاتيح','اختصار مفاتيح الكيبورد مساعدة','command'],
 [null,'logout','','تسجيل الخروج','خروج مغادرة الحساب','sign-out']
].map(([route,action,value,title,also,icon])=>({route,action,value,title,also,icon,id:value?action+'~'+value:action}));
// The filters that are asked for all day, one press away from any section. They only read.
const FILTERS=[
 ['orders','order-view','waiting','طلبات بلا كابتن','بانتظار كابتن غير مسندة إسناد'],
 ['orders','order-view','today','طلبات اليوم','الجديدة'],
 ['orders','order-view','stale','الطلبات المتأخرة','تأخير بلا تغيير'],
 ['orders','order-view','pricing','طلبات تعديل السعر','تسعير قرار'],
 ['orders','order-view','duplicate','طلبات مكررة','تكرار'],
 ['orders','order-view','trusted','طلبات الزبائن الدائمين','موثوق'],
 ['orders','order-view','admin_cancel','طلبات ألغتها الإدارة','ملغاة إلغاء'],
 ['orders','order-view','delivered_month','طلبات مسلّمة هذا الشهر','التسليم'],
 ['followups','ops-tab','due','متابعات مستحقة','المؤجلة موعد'],
 ['followups','ops-tab','overdue','متابعات متأخرة','المؤجلة تأخير'],
 ['followups','ops-tab','calls','مواعيد الاتصال بالزبائن','المؤجلة اتصال'],
 ['captain-requests','creq-tab','pending','دفعات ومصاريف قيد التأكيد','بانتظار التأكيد'],
 ['pickups','pickup-status','unassigned','طلبات قبض بانتظار الإسناد','سحب'],
 ['stock','stock-view','runout','ينفد قريبًا','المخزون المنخفض نافد بضاعة نقص نواقص منتجات منخفضة'],
 ['catalogue','cat-status','low','منتجات قليلة في كل المستودعات','بضاعة نقص نواقص منخفضة المخزون']
].map(([route,action,value,title,also])=>({route,action,value,title,also,icon:'faders',id:action+'~'+value}));
// Words compared without «ال», the marks and the final «ة»: «النسخ الاحتياطية» finds «النسخ الاحتياطي».
const words=v=>fold(plain(v)).split(/[^\p{L}\p{N}]+/u).filter(Boolean)
 .map(w=>w.replace(/^و?ال(?=..)/,'').replace(/(..)[هة]$/,'$1'));
// «المستخدمين» and «المستخدمون» are one word.
const stem=w=>w.replace(/(...)[وي]ن$/,'$1');
const holds=(asked,names)=>asked.every(w=>names.some(n=>n.startsWith(w)||n.startsWith(stem(w))));
// The rows whose name answers come before those that answer by another name.
function named(q,rows){
 const asked=words(q);if(!asked.length)return q.trim()?[]:rows;
 const own=rows.filter(r=>matches(q,r.title)||holds(asked,words(r.title)));
 return [...own,...rows.filter(r=>!own.includes(r)&&holds(asked,words(r.title+' '+r.also)))];
}
// A section that shares an entry of the menu answers to the entry and to its tab as well, and says where it stands.
export const sectionResults=(q,routes)=>named(q,routes.map(([id,title,icon])=>{
 const tab=sectionTabs(routes,id).find(([key])=>key===id)?.[1]||'',entry=tab&&menuEntry(routes,id).title;
 return {type:'route',id,title,icon,also:[ALSO[id],tab,entry].join(' '),subtitle:!q.trim()?'الانتقال إلى القسم':tab&&entry!==title?`ضمن «${entry}»`:'قسم الإدارة'};
}));
/** `may(route, action)`: whether the account may write in that section; it is asked for null too. */
export const commandResults=(q,may)=>named(q,COMMANDS.filter(c=>may(c.route,c.action)).map(c=>({...c,type:'command',subtitle:ROUTES.find(r=>r[0]===c.route)?.[1]||'اللوحة'})));
/** `may(route)`: whether the account may open that section. */
export const filterResults=(q,may)=>named(q,FILTERS.filter(c=>may(c.route)).map(c=>({...c,type:'filter',subtitle:'فلتر في «'+(ROUTES.find(r=>r[0]===c.route)?.[1]||'')+'»'})));
/** What can be done now with the ticked records or the open one: {id, title, icon, on (their name)}. */
export const stepResults=(q,rows)=>named(q,rows.map(r=>({type:'step',id:r.id,title:r.title,subtitle:r.on,also:'',icon:r.icon||'arrow-left'})));
/** The number in «#5», «طلب 5» or «رقم 5»; null for anything else, a bare number included: that may be a phone or a code. */
export const askedNumber=q=>/^(?=\D)(?:(?:ال)?طلب\s*)?(?:رقم\s*)?(?:#\s*)?(\d+)$/.exec(plain(q))?.[1]??null;
/** The records of that very number first; for «#5» only the numbers that begin so. */
export function rankNumber(items,q){
 const asked=askedNumber(q),number=asked??(/^\d+$/.test(plain(q))?plain(q):null);
 if(!number)return items;
 const begins=item=>String(item.title).startsWith('#'+number),is=item=>begins(item)&&!/\d/.test(item.title.charAt(number.length+1));
 return [...items.filter(is),...items.filter(i=>!is(i)&&begins(i)),...asked?[]:items.filter(i=>!begins(i))];
}
/** An order as a result: what the server says of it over what this page knew (searchResults). A server without
    20261231032000_quick_search_answer.sql says less, and the line then shows what there is. */
export const orderResult=(o,known)=>({type:'order',id:o.id,title:'#'+o.order_no+' · '+o.customer,icon:'package',phone:o.phone,who:'الزبون '+(o.customer||''),order:{...known,...o}});
// Its state alone would answer «قيد التوصيل» for an order that is postponed to next week.
const mayBePostponed=o=>!['new','delivered','returned','cancelled','rejected'].includes(o.status);
/**
 * The orders this page shows before the server's own say when each goes out: `asks` false once nothing more is on its way.
 * `drawn` remembers them for the search `q`: the answer writes over them where they stand (settled).
 */
export function heldOrders(items,q,drawn,asks,failed){
 if(drawn.q!==q||asks)Object.assign(drawn,{q,ids:items.map(i=>i.id),due:new Set(items.filter(i=>mayBePostponed(i.order)).map(i=>i.id))});
 return items.map(i=>mayBePostponed(i.order)?{...i,due:asks?'asking':failed?'failed':'unread'}:i);
}
/** The server's orders in the places of those that stood there; the room an appointment was waited for in stays. */
export function settled(found,q,drawn){
 if(drawn.q!==q)return found;
 const at=i=>i.type==='order'?drawn.ids.indexOf(i.id)<0?drawn.ids.length:drawn.ids.indexOf(i.id):Infinity;
 return found.map(i=>i.type==='order'&&drawn.due.has(i.id)&&!i.order.postponed?{...i,due:'kept'}:i).sort((a,b)=>at(a)===at(b)?0:at(a)-at(b));
}
/** The orders that were found, and after a full answer the way to the rest of them. */
export const orderResults=(found,more)=>[...found,...more?[{type:'order-all',id:'all',title:'كل الطلبات المطابقة',subtitle:'فتح قسم الطلبات بهذا البحث',icon:'faders'}]:[]];
// The search reaches every order there ever was: one of last year says its year.
const placed=v=>(Date.now()-Date.parse(v)>300*864e5?longDate:shortDate)(v);
// «وين طلبي؟»: the state of the order with its appointment, who carries it, its amount and the day it was placed; the number of
// the customer unless it is the very one that was asked for.
const DUE={asking:'جارٍ قراءة الموعد…',failed:'تعذّرت قراءة الموعد',unread:'الموعد في صفحة الطلب',kept:''};
function orderLine(o,title,typed,due){
 const state={...o,captain_id:o.captain===undefined||o.captain},number=searchNumber(typed);
 const facts=[o.captain?E(o.captain):o.captain===null&&statusKey(state)!=='waiting'?'بلا كابتن':'',o.total==null?'':amount(o.total,o.currency||undefined),
  o.created_at?`<time datetime="${E(o.created_at)}">${placed(o.created_at)}</time>`:'',number!==null&&number===searchNumber(o.phone)?'':numberText(o.phone)].filter(Boolean);
 return `<span class="order-found"><span class="order-found-who"><b>${E(title)}</b>${o.status?statusPill(state):''}</span>${postponedFlag(o.postponed)||(due?`<span class="flag order-due" data-due="${due}">${DUE[due]}</span>`:'')}<small>${facts.map(f=>`<span>${f}</span>`).join(' ')}</small></span>`;
}
export function searchMarkup(groups,icon,typed=''){
 return groups.map(([label,rows])=>'<section class="nc-result-group" aria-label="'+label+'"><h3>'+label+' <b>'+(rows.some(r=>r.type==='order-all')?'أول ':'')+rows.filter(r=>r.type!=='order-all').length+'</b>'+
  // Beside the name of the group, where it moves none of its lines.
  (rows.some(r=>r.due==='failed')?'<button type="button" class="link-button" data-action="search-retry">'+icon('arrows-clockwise')+'<span>إعادة المحاولة</span></button>':'')+'</h3>'+
  rows.map(r=>{
   const call=callLink(r.phone,r.who),line='<button type="button" class="search-result" data-action="search-result" data-value="'+E(r.type+':'+r.id)+'">'+
    '<span class="round-icon green">'+icon(r.icon)+'</span>'+(r.order?orderLine(r.order,r.title,typed,r.due):'<span><b>'+E(r.title)+'</b><small>'+E(r.subtitle)+'</small></span>')+(call?'':icon('arrow-left'))+'</button>';
   return call?'<div class="search-row">'+line+call+'</div>':line;
  }).join('')+'</section>').join('');
}
// Query by phone only after a deliberate, sufficiently specific input. One matching
// account can have several memberships. Never associate a balance by name.
// `orders`: the filters to read the orders with, for an account that the general search does not answer.
export async function relatedSearch(backend,q,canRead,orders=null){
 const digits=q.replace(/[\s()-]/g,'').replace(/^(?:\+|00)?963(?=9)/,'0');
 const phone=/^09\d{5,8}$/.test(digits);
 const jobs=[];
 const more={};
 if(canRead('financial-statements')&&(phone||(!/\d/.test(q)&&q.length>=3))){
  jobs.push(backend.rpc('admin_financial_people',{p_search:phone?digits:q,p_offset:0,p_role:null}).then(result=>{
   more.statements=(result?.rows||[]).filter(r=>r.id&&['user','captain','membership','legacy'].includes(r.person_type)).slice(0,6);
  }));
 }
 if(orders&&canRead('orders')){
  jobs.push(backend.orders({...orders,search:q},0,8).then(result=>{
   more.orders=(result?.rows||[]).map(o=>({...o,customer:o.customer_name,phone:o.customer_phone}));
   more.ordersLeft=result?.total>more.orders.length;
  }));
 }
 if(phone&&canRead('staff')){
  jobs.push(backend.users('marketer',digits,0,10).then(result=>{
   const rows=result?.rows||[];
   more.marketers=rows.map(r=>({...r,role:'marketer'}));
   if(canRead('teams'))more.linkedTeams=rows.filter(r=>r.team_id&&r.team_code).map(r=>({id:r.team_id,code:r.team_code,name:r.team}));
  }));
 }
 const done=await Promise.allSettled(jobs);
 if(done.some(r=>r.status==='rejected'))more.incomplete=true;
 return more;
}
export function wireSearchKeys(command){
 command.addEventListener('keydown',e=>{
  if(e.isComposing||e.altKey||e.ctrlKey||e.metaKey)return;
  // A result and the call beside it are one line.
  const rows=[...command.querySelectorAll('.search-result')],line=e.target.closest('.search-row'),i=rows.indexOf(line?.querySelector('.search-result')||e.target);
  if(!rows.length)return;
  if(line&&['ArrowLeft','ArrowRight'].includes(e.key)){e.preventDefault();line.querySelector(e.key==='ArrowLeft'?'a':'.search-result').focus();return;}
  // Enter in an empty search starts nothing by itself.
  if(e.target.id==='global-search'&&e.key==='Enter'){e.preventDefault();if(e.target.value.trim())rows[0].click();return;}
  if(i<0||!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return;
  e.preventDefault();
  const next=e.key==='Home'?0:e.key==='End'?rows.length-1:e.key==='ArrowDown'?Math.min(i+1,rows.length-1):i-1;
  (rows[next]||command.querySelector('input')).focus();
 });
}
