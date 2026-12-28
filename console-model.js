/* Read models only. Prices, stock, membership and permissions remain server decisions. */
import {number,money,change,exact,amount,fitted,percent,share,shortDate,longDate,clock,clockSeconds,dateTime,longDateTime,weekDate,weekDay,monthName,dayKey,fieldStamp,localStamp,sheetStamp,dayRange,dayWord,hourWord,hours,counted,span,ago} from './console-format.js';
import {matches} from './console-search.js';
export const ROUTES = [
  ['home','الرئيسية','squares-four','اليوم'], ['orders','الطلبات','package','العمليات'],
  ['catalogue','المنتجات والأصناف','leaf','العمليات'], ['teams','الفرق والمسوّقات','users-three','العمليات'],
  ['leadership','طلبات المشرفات والتعيينات','user-plus','العمليات'],
  ['coverage','خريطة التوصيل','map-pin','العمليات'], ['stock','المستودعات والمخزون','warehouse','العمليات'],
  ['wait-supply','طلبات انتظار المنتجات','basket','العمليات'],
  ['invoices','فواتير المنتجات','list','العمليات'], ['transfers','مناقلات المستودعات','package','العمليات'], ['shipping','الشحن','truck','العمليات'], ['peer-stock','المناقلات بين الكباتن','package','العمليات'],
  ['finance','التحصيل والحسابات','wallet','المتابعة'], ['financial-statements','سجل الحركات المالية','list','المتابعة'], ['custody-reconciliation','مطابقة العهدة','check-circle','المتابعة'], ['captain-requests','تأكيد الدفعات والمصاريف','check-circle','المتابعة'], ['incentives','حوافز التوصيل','percent','المتابعة'], ['incentive-settings','إعدادات حوافز التوصيل','sliders-horizontal','المتابعة'], ['peer-cash','التحويلات المالية بين الكباتن','wallet','المتابعة'], ['pickups','طلبات القبض','wallet','المتابعة'], ['followups','متابعة الكباتن','calendar-blank','المتابعة'], ['decisions','قرارات الكباتن','note-pencil','المتابعة'], ['rounds','إقفال الجولات','check-circle','المتابعة'], ['versions','إصدارات تطبيق الكابتن','download-simple','المتابعة'], ['rewards','الأرصدة والقبض','star-four','المتابعة'], ['profitability','ربحية المنتجات','wallet','المتابعة'], ['goals','الأهداف','target','النمو'],
  ['my-goals','أهدافي وتحدّي الفريق','gift','النمو'], ['points','NatureCare Plus','star-four','النمو'], ['investments','الاستثمار','plant','النمو'], ['ad-funding','التمويل الإعلاني','target','النمو'],
  ['diagnostics','أخطاء التطبيقات','warning-circle','النظام'], ['activity','سجل العمليات','clock-counter-clockwise','النظام'], ['settings','قواعد النظام والمظهر','sliders-horizontal','النظام'],
  ['staff','المستخدمون','users-three','النظام'], ['training','حسابات التدريب','shield-check','النظام'],
];
// Close sections share one entry of the menu and stand as tabs above their pages (owner's decision, December 2026: 41
// entries were hard to tell apart). Only the way to a section is shared: each keeps its address, its grants, its title
// and its live updates. [name of the entry, icon, [section, name of its tab]…]; an account that may open only one of
// them sees that section by itself.
export const SECTION_TABS = [
  ['المناقلات والتحويلات','box-arrow-up',[['transfers','بين المستودعات'],['peer-stock','بضاعة بين الكباتن'],['peer-cash','أموال بين الكباتن']]],
  ['الفرق والمسوّقات','users-three',[['teams','الفرق'],['leadership','المشرفات والتعيينات']]],
  ['المستخدمون','users-three',[['staff','المستخدمون'],['training','حسابات التدريب']]],
  ['متابعة الكباتن','calendar-blank',[['followups','المتابعات'],['decisions','القرارات'],['rounds','إقفال الجولات'],['versions','إصدارات التطبيق']]],
  ['حوافز التوصيل','percent',[['incentives','الدورات'],['incentive-settings','الإعدادات']]],
  ['التحصيل والحسابات','wallet',[['finance','أرصدة الكباتن'],['captain-requests','الدفعات والمصاريف'],['custody-reconciliation','مطابقة العهدة']]],
  ['الأرصدة والقبض','star-four',[['rewards','الأرصدة'],['pickups','طلبات القبض']]],
  ['الأهداف','target',[['goals','الأهداف'],['my-goals','أهدافي وتحدّي الفريق']]],
  ['التطبيقات','device-mobile',[['downloads','صفحة التحميل'],['intros','المقدّمات'],['diagnostics','الأخطاء']]],
];
// A page that reads a server section it does not own: «طلبات انتظار المنتجات» uses the stock section's grants
// (admin_wait_supply_drafts and the wait settings are 'stock' RPCs), so it has no grant of its own. «إعدادات حوافز
// التوصيل» uses the incentives section's grants: reading needs it, saving and switching on need it for writing.
export const ROUTE_SECTION={'wait-supply':'stock','incentive-settings':'incentives'};
export const sectionOf=route=>ROUTE_SECTION[route]||route;
// The sections an account can be granted: every page that is not an alias of another section's grants.
export const SECTION_ROUTES=ROUTES.filter(([id])=>!ROUTE_SECTION[id]);
export const ORDER_STATES = {
  new:['جديد','blue'], assigned:['مسند','blue'], in_delivery:['قيد التوصيل','blue'],
  delivered:['تم التسليم','green'], cancelled:['ملغى','red'], postponed:['مؤجل','amber'],
  no_answer:['لم يرد','amber'], closed:['مغلق','gray'], other:['ملاحظة أخرى','blue'], rejected:['مرفوض','red'], returned:['مرتجع','amber']
};
export const MEMBER_STATES={pending:'بانتظار المشرفة',approved:'عضوية فعّالة',suspended:'موقوفة',rejected:'مرفوضة'};
export const escapeHTML = value => String(value ?? '').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
export const numeric = v => Number.isFinite(Number(v)) ? Number(v) : 0;
// How the console writes numbers, amounts, dates and counts: console-format.js, for every section.
export {number,money,change,exact,amount,fitted,percent,share,shortDate,longDate,clock,clockSeconds,dateTime,dateTime as date,longDateTime,weekDate,weekDay,monthName,dayKey,fieldStamp,localStamp,sheetStamp,dayRange,dayWord,hourWord,hours,counted,span,ago};
// The tone of a money result (a profit, a margin, what is left after costs): 'loss', 'gain' or 'even'; '' when it is not
// known. It goes in data-tone on .money-result, so that a loss is never drawn as a profit (console.css).
export const resultTone = v => v==null||v===''||!Number.isFinite(Number(v)) ? '' : Number(v)<0 ? 'loss' : Number(v)>0 ? 'gain' : 'even';
// What was typed against a row the browser holds: the server's rule (console-search.js), for every section.
export {matches};
// A narrow read after a write (refreshAfterWrite in console-app.js): the dashboard payload's own fields as the page holds
// them now (a section's reads may have written newer balances, payments, leadership or earnings on it since the last
// full read), with the parts the write can change read again on top. What refresh() adds beside the payload (the
// attention parts, the team directories) is left out, as a full read leaves it out.
export function narrowBoot(last,current,parts){
 const base={};
 for(const key of Object.keys(last))base[key]=current&&Object.hasOwn(current,key)?current[key]:last[key];
 return {...base,...parts};
}
// A section change after a narrow read catches up on the stale dashboard in full, once. The owner's backups, telecom and AI lab
// pages are left out: refresh() only reloads their own data there, so the stale mark waits for the next section.
export function catchUpOnArrival(prev,route,{stale,loaded,isOwner}){
 return Boolean(stale&&loaded&&prev!==route&&!(isOwner&&['backups','telecom','nature-ai'].includes(route)));
}
export const blankData = () => ({staff:[],salesResults:{margins:[],rewards:[]},products:[],captains:[],warehouses:[],stock:[],orders:[],priceRequests:[],balances:[],payments:[],memberships:[],teams:[],categories:[],media:[],provinces:[],areas:[],audit:[],notifications:[],operations:{waiting:[],waiting_count:0,reservations:[]},settings:null,earnings:{totals:null,negative:[],withdrawals:[],settings:null}});
export const lookup=(rows,id,fallback='غير محدد')=>rows.find(r=>r.id===id)?.name||fallback;
export function areaReady(area,d){const p=d.provinces.find(p=>p.id===area.province_id),c=d.captains.find(c=>c.id===area.captain_id);return !!(area.active&&p?.active&&c?.active&&d.warehouses.some(w=>w.id===c.warehouse_id));}
// Which administrator actions the server accepts for an order. The server stays the authority;
// this only avoids offering buttons that its transition rules are known to reject.
const LIVE_STATES=['assigned','in_delivery','no_answer','closed','other'];
// A button that changes the state says that it records it, and which: «سجّل: لم يرد». Only «كتابة ملاحظة» writes a note, and
// no two of these buttons share an icon.
const STATUS_ACTIONS=[['in_delivery','truck'],['no_answer','warning-circle'],['closed','stack'],['other','file-text']];
export function orderActions(o){
  const wallet=o.order_source==='personal_wallet',s=o.status,run=[],blocked=[];
  if(LIVE_STATES.includes(s)){
    for(const [to,icon] of STATUS_ACTIONS)if(to!==s)run.push({kind:'status',param:to,label:'سجّل: '+ORDER_STATES[to][0],icon,style:'secondary',note:to==='other'?'required':'optional'});
    run.push({kind:'deliver',param:'',label:'تأكيد التسليم',icon:'check-circle',style:'primary',note:'optional'});
  }
  if(!['delivered','cancelled','returned'].includes(s))run.push({kind:'cancel',param:'',label:'إلغاء الطلب',icon:'x',style:'danger',note:'required'});
  if(s==='cancelled'){
    const reason=o.restore_block||(wallet?'أُعيد المبلغ إلى الرصيد. يمكن لصاحبة الطلب الشخصي إنشاء طلب جديد':o.order_source==='captain_sale'?'أُغلق البيع الخاص. يمكن للكابتن إنشاء بيع جديد':'');
    if(reason)blocked.push({label:'استرجاع الطلب',reason});
    else run.push({kind:'restore',param:'',label:'استرجاع الطلب',icon:'arrows-clockwise',style:'secondary',note:'optional'});
  }
  if(s==='delivered'){
    // A return, partial or full, reverses exactly the shares of the returned pieces (server receipts).
    run.push({kind:'return',param:'',label:wallet?'تسجيل مرتجع':'تسجيل مرتجع (جزئي أو كامل)',icon:'arrow-left',style:'secondary',note:'required'});
  }
  run.push({kind:'note',param:'',label:'كتابة ملاحظة',icon:'note-pencil',style:'secondary',note:'optional'});
  return {run,blocked};
}
/** The action that moves the order on from where it is, or null while it waits for a captain (its assignment is an editor, not
    one of these). It stands in the bar under the order; the others keep their order (console-forms.js). */
export function nextAction(o){
  const {run}=orderActions(o),find=(kind,param='')=>run.find(a=>a.kind===kind&&a.param===param);
  if(LIVE_STATES.includes(o.status))return o.status==='assigned'?find('status','in_delivery'):find('deliver');
  return ['delivered','cancelled','returned'].includes(o.status)?find('restore')||find('return')||find('note'):null;
}
// A captain's price-change request. For a marketer-app order approval takes the difference from the marketer's own
// profit (never the product price or the supervisor margin), so only a lower total can be approved; the database also
// refuses a discount larger than her profit. A higher total can only be rejected. Rejection is always allowed.
export function priceDecision(o,request){
  if(!request||request.status!=='pending')return null;
  if(o.order_source!=='marketer_app')return {approve:true,reject:true,reason:''};
  const lower=Number(request.new_total)<Number(request.old_total);
  return {approve:lower,reject:true,reason:lower
    ?'يُخصم الفرق من ربح المسوّقة في هذا الطلب، ولا يتغير سعر المنتج ولا هامش المشرفة. إن تجاوز الفرقُ ربحَها يرفض الخادم الموافقة.'
    :'زيادة السعر على طلب مسوّقة غير معتمدة؛ يمكن رفض الطلب فقط.'};
}
export function orderState(o){return o.order_source==='marketer_app'&&o.status==='new'&&!o.captain_id?['بلا كابتن','amber']:(ORDER_STATES[o.status]||[o.status||'غير محدد','gray']);}
export function attention(d){
  const items=[],waiting=numeric(d.operations.waiting_count),gaps=d.areas.filter(a=>a.active&&!areaReady(a,d)),pending=d.memberships.filter(m=>m.status==='pending');
  if(waiting)items.push({id:'waiting',icon:'package',tone:'amber',title:`${counted(waiting,'طلب')} بلا كابتن`,description:'طلبات مقبولة تحتاج كابتن المنطقة ومستودعه.',route:'orders',filter:'waiting',label:'معالجة الطلبات'});
  const pricing=(d.priceRequests||[]).length;
  if(pricing)items.push({id:'pricing',icon:'wallet',tone:'amber',title:`${counted(pricing,'طلب','',{of:'تعديل سعر'})} بانتظار القرار`,description:'طلبها الكابتن على فاتورة مفتوحة؛ يُراجع المبلغ والسبب قبل القرار.',route:'orders',filter:'pricing',label:'مراجعة الطلبات'});
  if(gaps.length)items.push({id:'gaps',icon:'map-pin',tone:'red',title:`${counted(gaps.length,'منطقة')} بلا ربط`,description:'يلزم مراجعة الكابتن الفعّال والمستودع وتبعية المحافظة.',route:'coverage',filter:'gaps',label:'مراجعة التغطية'});
  if(pending.length)items.push({id:'pending',icon:'users-three',tone:'blue',title:counted(pending.length,'طلب','',{of:'انضمام'}),description:'بانتظار مشرفات الفرق؛ للمتابعة الإدارية.',route:'teams',filter:'pending',label:'متابعة العضويات'});
  // The supervisor app's side for the administration (admin_leadership_summary, 20261214022000).
  const l=d.leadership||{},apps=numeric(l.applications),changed=numeric(l.applications_changed),esc=numeric(l.escalations),extra=numeric(l.team_requests),full=numeric(l.full_teams),near=numeric(l.near_teams);
  if(esc)items.push({id:'supervisor-escalations',icon:'chat-circle',tone:'amber',title:`${counted(esc,'تصعيد')} من المشرفات بانتظار ردّك`,description:'ملاحظة مشرفة على بند ليس قرارها؛ يصلها ردّك على البند نفسه.',route:'leadership',filter:'escalations',label:'الرد على التصعيدات'});
  if(apps)items.push({id:'supervisor-applications',icon:'user-plus',tone:changed?'red':'amber',title:`${counted(apps,'طلب','',{of:'تسجيل مشرفة'})} بانتظار القرار`,description:changed?`تغيّر التعيين بعد التسجيل في ${counted(changed,'طلب','',{after:true})}؛ لا موافقة صامتة.`:'سجّلن بكود قيادة؛ القرار للإدارة.',route:'leadership',filter:'applications',label:'مراجعة الطلبات'});
  if(extra)items.push({id:'team-requests',icon:'users-three',tone:'amber',title:`${counted(extra,'فريق','إضافي')} قيد المراجعة`,description:'طلبته مشرفة بقيادة فريقها الأساسي؛ لا يعمل كوده قبل القبول.',route:'teams',filter:'requests',label:'مراجعة الفرق'});
  if(full||near)items.push({id:'full-teams',icon:'users-three',tone:full?'red':'amber',title:full?counted(full,'فريق','مكتمل'):`${counted(near,'فريق')} قرب الاكتمال`,
    description:[full?`بلغ ${counted(l.capacity||100,'مسوّقة','مفعّل',{after:true})}؛ لا انضمام جديد.`:'',near?`${counted(near,'فريق')} قرب الاكتمال (${number(l.warn||95)} فأكثر).`:''].filter(Boolean).join(' '),route:'teams',filter:full?'full':'near',label:'عرض الفرق'});
  const e=d.earnings||{},negative=e.negative||[],requests=e.withdrawals||[];
  if(negative.length)items.push({id:'negative',icon:'warning-circle',tone:'red',title:counted(negative.length,'رصيد','سالب'),description:negative.slice(0,2).map(n=>`${n.name}: ${money(n.balance)}${n.cause?.reason?' — '+n.cause.reason:''}`).join('، '),route:'rewards',filter:'negative',label:'مراجعة الأرصدة'});
  if(requests.length)items.push({id:'withdrawals',icon:'wallet',tone:'amber',title:`${counted(requests.length,'طلب','',{of:'قبض'})} بانتظار القرار`,description:'المبلغ محجوز من رصيد صاحب الطلب حتى الصرف أو الرفض.',route:'pickups',filter:'pending',label:'مراجعة الطلبات'});
  if(!d.settings)items.push({id:'limits',icon:'sliders-horizontal',tone:'amber',title:'حدود ربح المشرفة غير محددة',description:'تحديد الحدين مطلوب قبل نشر كتالوج التطبيق.',route:'settings',label:'تحديد الحدود'});
  if(!d.provinces.length)items.push({id:'coverage',icon:'map-pin',tone:'blue',title:'البداية من خريطة التوصيل',description:'يلزم إضافة المحافظات والمناطق وأجرة التوصيل والكابتن.',route:'coverage',label:'إعداد التغطية'});
  return items;
}
/** What this page knows of an order, in the fields that admin_search gives (20261231032000_quick_search_answer.sql). */
const knownOrder=(o,captains)=>({id:o.id,order_no:o.order_no,customer:o.customer_name,phone:o.customer_phone,status:o.status,cancelled_by:o.cancelled_by,total:o.total,created_at:o.created_at,
 captain:o.captain_id?captains?.find(c=>c.id===o.captain_id)?.name:null});
export function searchResults(d,q){
  if(!q.trim())return ROUTES.map(([id,title,icon])=>({type:'route',id,title,subtitle:'الانتقال إلى القسم',icon}));
  return [
    ...ROUTES.filter(r=>matches(q,r[1])).map(([id,title,icon])=>({type:'route',id,title,subtitle:'قسم الإدارة',icon})),
    ...d.products.filter(p=>matches(q,p.name)).map(p=>({type:'product',id:p.id,title:p.name,subtitle:'منتج · '+money(p.price),icon:'leaf'})),
    ...d.orders.filter(o=>matches(q,o.order_no,o.customer_name,o.customer_phone)).map(o=>({type:'order',id:o.id,title:'#'+o.order_no+' · '+o.customer_name,subtitle:orderState(o)[0],icon:'package',order:knownOrder(o,d.captains)})),
    ...d.teams.filter(t=>matches(q,t.name,t.join_code)).map(t=>({type:'team',id:t.id,title:t.name,subtitle:'فريق · '+t.join_code,icon:'users-three'}))
  ].slice(0,30);
}

// An order's state as a coloured label: in the orders list, in the search and in an order.
export const STATUS_META={waiting:['بلا كابتن','waiting'],new:['جديد','new'],assigned:['مسند','assigned'],in_delivery:['قيد التوصيل','delivery'],
 no_answer:['لم يرد','noanswer'],closed:['مغلق','closed'],other:['ملاحظة أخرى','other'],postponed:['مؤجل','noanswer'],moving:['جارية','delivery'],ended:['أُغلق دون تسليم','cancelled'],delivered:['تم التسليم','delivered'],
 cancelled:['ملغى','cancelled'],returned:['مرتجع','returned'],rejected:['مرفوض','cancelled']};
export const statusKey=o=>o.status==='new'&&!o.captain_id?'waiting':o.status;
export const statusPill=o=>{let [label,tone]=STATUS_META[statusKey(o)]||[o.status||'غير محدد','closed'];if(o.status==='cancelled'&&o.cancelled_by==='admin')label='ألغته الإدارة';return `<span class="status-pill s-${tone}"><i></i>${escapeHTML(label)}</span>`;};

// Latin digits whatever the keyboard typed (Arabic-Indic, Persian, the Arabic decimal and thousands marks).
export const latinDigits=s=>String(s??'').replace(/[٠-٩]/g,c=>c.charCodeAt(0)-0x660).replace(/[۰-۹]/g,c=>c.charCodeAt(0)-0x6f0).replace(/٫/g,'.').replace(/[٬،]/g,',');
// What a change of a product touched, in words: its history and the activity log.
export const PRODUCT_FIELDS={name:'الاسم',price:'السعر',price_usd:'السعر بالدولار',cost:'التكلفة',cost_usd:'التكلفة بالدولار',category_id:'الصنف',description:'الوصف',summary:'الملخص',usage:'طريقة الاستخدام',ingredients:'المكونات',
 warnings:'التنبيهات',tags:'الوسوم',app_published:'النشر',archived_at:'الأرشفة',active:'البيع',max_order_qty:'حد الطلب',marketer_profit_cap:'سقف الإضافة',sales_unit:'الوحدة',barcode:'الباركود',manual_prices:'التسعير الآلي',marketer_points:'نقاط المسوّقة',supervisor_points:'نقاط المشرفة'};
/** Whether this order can be given a later appointment: a captain has it, and it has not come to its end. */
export const canPostpone=o=>statusKey(o)!=='waiting'&&!!o.captain_id&&!!ORDER_STATES[o.status]&&!['new','delivered','cancelled','returned','rejected'].includes(o.status);

// ---- What stands in the place of a list until its first answer ----
/** Grey rows as tall as the list's own: `row` and `head` in a table, `card` on a phone, in pixels at the usual size of text. They are seen only when the answer
    takes longer than 150 ms (.wait-rows in console.css), and drawn again while they wait they go on from where they were. */
export function waitRows({row=46,head=37,card=96,rows=7}={}){
 const standing=globalThis.document?.querySelector?.('#page .wait-rows')?.getAnimations?.()[0]?.currentTime;
 return `<div class="wait-rows" aria-hidden="true" style="--row:${row/16}rem;--head:${head/16}rem;--card:${card/16}rem${standing>0?`;--since:-${Math.round(standing)}ms`:''}">${'<i></i>'.repeat(rows)}</div>`;
}
/** The same with its words, which only a screen reader is told. */
export const waiting=(words,sizes)=>`<p class="sr-only" role="status">${words}…</p>${waitRows(sizes)}`;
