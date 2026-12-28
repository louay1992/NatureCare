import {personalReturnHistory} from './console-personal-returns.js';
import {orderReturnHistory} from './console-order-returns.js';
// Orders: one server-side list with integrated filters, status counts, quick views and visible filter chips; rich
// compact rows (number, customer and phone, captain, team, amount, products summarised, status and notes in colour);
// the full view of one order; and the spreadsheet export and import of orders.
import {escapeHTML as E,number as N,money as M,date,lookup,amount,percent,clock,dateTime,dayKey,sheetStamp,counted} from './console-model.js';
import {dropZone} from './console-ui.js';
import {icon,button,badge,panelHead,noRows,clearButton,decideRow} from './console-views.js';
import {holdFlag,heldOrders} from './console-supply.js';
import {pager,PAGE_SIZES} from './console-pager.js';
import {postponedFlag,postponedCells,appointmentMissed} from './console-postponed.js';
import {contact,person} from './console-contact.js';
import {owed,sharesOpen} from './console-order-page.js';
import {tick,tickAll,tickCell as cellOf,tickLine,tickMode} from './console-list-work.js';
import {heads,sortOptions} from './console-sort.js';

export const ORDER_PAGE=50;
export const STATUS_META={waiting:['بلا كابتن','waiting'],new:['جديد','new'],assigned:['مسند','assigned'],in_delivery:['قيد التوصيل','delivery'],
 no_answer:['لم يرد','noanswer'],closed:['مغلق','closed'],other:['ملاحظة أخرى','other'],postponed:['مؤجل','noanswer'],moving:['جارية','delivery'],ended:['أُغلق دون تسليم','cancelled'],delivered:['تم التسليم','delivered'],
 cancelled:['ملغى','cancelled'],returned:['مرتجع','returned'],rejected:['مرفوض','cancelled']};
export const statusKey=o=>o.status==='new'&&!o.captain_id?'waiting':o.status;
export const statusPill=o=>{let [label,tone]=STATUS_META[statusKey(o)]||[o.status||'غير محدد','closed'];if(o.status==='cancelled'&&o.cancelled_by==='admin')label='ألغته الإدارة';return `<span class="status-pill s-${tone}"><i></i>${E(label)}</span>`;};
export const CANCELLED_BY={admin:'ألغته الإدارة',captain:'ألغاه الكابتن',marketer:'ألغته المسوّقة',system:'إلغاء تلقائي'};

// The last live search (including any phone) must not follow another operator on this device.
const filterKey=account=>'naturecare-console-orders-filters:'+account;
export const blankOrderFilters=()=>({search:'',statuses:[],date:'',from:'',to:'',delivered_from:'',delivered_to:'',source:'',province:'',area:'',captain:'',warehouse:'',
 product:'',team:'',supervisor:'',manager:'',deputy:'',marketer:'',min_total:'',max_total:'',note:'',cancelled_by:'',payment_method:'',payment_status:'',delivery_mode:'',channel:'',stale:false,duplicate:false,trusted:false,sort:'newest'});
export function savedOrderFilters(account){if(!account)return null;try{const v=JSON.parse(localStorage.getItem(filterKey(account))||'null');return v&&typeof v==='object'?{...blankOrderFilters(),...v,statuses:Array.isArray(v.statuses)?v.statuses:[]}:null;}catch{return null;}}
export function rememberOrderFilters(f,account){if(!account)return;try{localStorage.setItem(filterKey(account),JSON.stringify(f));}catch{}}
// The page size she chose stays on this browser; the server allows up to 100 rows a page.
const SIZE_STORE='naturecare-console-orders-page-size';
export function savedOrderPageSize(){try{const n=Number(localStorage.getItem(SIZE_STORE));return PAGE_SIZES.includes(n)?n:ORDER_PAGE;}catch{return ORDER_PAGE;}}
export function rememberOrderPageSize(n){try{localStorage.setItem(SIZE_STORE,String(n));}catch{}}
// offset is the page asked for; result.offset the page on screen. paging is the page number still loading after a
// pager press, and failed the page whose fetch broke (pageError), so the table keeps its rows and offers a retry.
export const blankOrders=account=>({filters:savedOrderFilters(account)||blankOrderFilters(),offset:0,pageSize:savedOrderPageSize(),result:null,loading:false,error:'',paging:null,pageError:'',failed:null,popover:null,leaders:null,details:null});

// Calendar days in Damascus, the business clock.
// 3.7: the captain's planned time for an order in delivery, on the Damascus clock.
const etaText=v=>v?clock(v):'';
const shift=(n)=>{const d=new Date();d.setUTCDate(d.getUTCDate()+n);return dayKey(d);};
export const DATE_PRESETS=[['','كل التواريخ'],['today','اليوم'],['yesterday','أمس'],['week','آخر 7 أيام'],['month','هذا الشهر'],['last_month','الشهر الماضي'],['custom','فترة مخصصة']];
export function dateRange(f){
 const today=dayKey();
 if(f.date==='today')return [today,today];
 if(f.date==='yesterday'){const y=shift(-1);return [y,y];}
 if(f.date==='week')return [shift(-6),today];
 if(f.date==='month')return [today.slice(0,8)+'01',today];
 if(f.date==='last_month'){const [y,m]=today.split('-').map(Number),py=m===1?y-1:y,pm=m===1?12:m-1,last=new Date(Date.UTC(py,pm,0)).getUTCDate();return [`${py}-${String(pm).padStart(2,'0')}-01`,`${py}-${String(pm).padStart(2,'0')}-${last}`];}
 if(f.date==='custom')return [f.from,f.to];
 return ['',''];
}
// What the server receives: only the filters in use.
export function serverFilters(f){
 const out={},[from,to]=dateRange(f);
 for(const k of ['search','delivered_from','delivered_to','source','province','area','captain','warehouse','product','team','supervisor','manager','deputy','marketer','min_total','max_total','note','cancelled_by','payment_method','payment_status','delivery_mode','channel'])
  if(String(f[k]??'').trim())out[k]=String(f[k]).trim();
 if(f.statuses?.length)out.statuses=[...f.statuses];
 if(from)out.from=from;if(to)out.to=to;
 if(f.stale)out.stale=true;
 if(f.duplicate)out.duplicate=true;
 if(f.trusted)out.trusted=true;
 if(f.sort&&f.sort!=='newest')out.sort=f.sort;
 return out;
}
export const QUICK_VIEWS=[['waiting','بلا كابتن',{statuses:['waiting']}],['today','طلبات اليوم',{date:'today'}],['stale','متأخرة',{stale:true}],
 ['pricing','تعديل سعر',{statuses:['pricing']}],['duplicate','طلبات مكررة',{duplicate:true}],['trusted','زبائن دائمون',{trusted:true}],['admin_cancel','ألغتها الإدارة',{statuses:['cancelled'],cancelled_by:'admin'}],['delivered_month','مسلّمة هذا الشهر',{statuses:['delivered'],date:'month'}]];
const FACETS=[['waiting','بلا كابتن'],['new','جديد'],['assigned','مسند'],['in_delivery','قيد التوصيل'],['followup','متابعة'],['delivered','تم التسليم'],['cancelled','ملغى'],['returned','مرتجع'],['pricing','تعديل سعر']];
// The home page also opens the list on parts the facets do not list (moving, postponed, ended); they keep their names.
const facetLabel=k=>(FACETS.find(x=>x[0]===k)||[,STATUS_META[k]?.[0]||k])[1];
const OPTIONS={
 source:[['','كل المصادر'],['marketer_app','تطبيق المسوّقة'],['direct','مباشر من الإدارة'],['personal_wallet','طلب شخصي من الرصيد']],
 // Where the order came from (20261217120000): the customer confirmed it herself in the store, or the team entered it.
 channel:[['','كل القنوات'],['customer','من تطبيق الزبون'],['seller','أدخله الفريق']],
 note:[['','كل الطلبات'],['any','فيها ملاحظة'],['admin','ملاحظة الطلب'],['captain','ملاحظة الكابتن'],['none','بلا ملاحظات']],
 payment_method:[['','كل طرق الدفع'],['cash','نقدًا عند الاستلام'],['shamcash_cod','شام كاش عند الاستلام'],['shamcash_prepaid','شام كاش مسبقًا']],
 payment_status:[['','أي حالة دفع'],['due','للتحصيل عند الباب'],['awaiting','بانتظار الدفع المسبق'],['paid','تم الدفع']],
 delivery_mode:[['','كل طرق التوصيل'],['street','إلى الشارع'],['door','لباب المنزل']],
 cancelled_by:[['','أي جهة إلغاء'],['admin','ألغتها الإدارة'],['captain','ألغاها الكابتن'],['marketer','ألغتها المسوّقة'],['system','إلغاء تلقائي']],
};
const LABELS={search:'بحث',source:'المصدر',province:'المحافظة',area:'المنطقة',captain:'الكابتن',warehouse:'المستودع',product:'المنتج',team:'الفريق',supervisor:'المشرفة',manager:'مديرة المبيعات',
 deputy:'النائبة',marketer:'المسوّقة',min_total:'المبلغ من',max_total:'المبلغ حتى',note:'الملاحظات',cancelled_by:'الإلغاء',payment_method:'الدفع',payment_status:'حالة الدفع',delivery_mode:'التوصيل',channel:'القناة',delivered_from:'سُلّم من',delivered_to:'سُلّم حتى',date:'التاريخ',stale:'متأخرة',duplicate:'مكررة',trusted:'زبائن دائمون'};

function select(key,label,options,value){
 return `<label class="field compact"><span>${E(label)}</span><select data-order-filter="${key}">${options.map(([v,l])=>`<option value="${E(v)}" ${String(v)===String(value??'')?'selected':''}>${E(l)}</option>`).join('')}</select></label>`;
}
const input=(key,label,value,type='text',attrs='')=>`<label class="field compact"><span>${E(label)}</span><input data-order-filter="${key}" type="${type}" value="${E(value??'')}" ${attrs}></label>`;
function valueLabel(key,v,d,leaders){
 const people=k=>(leaders?.[k]||[]).find(x=>x.id===v)?.name;
 if(key==='source'||key==='channel'||key==='note'||key==='cancelled_by'||key==='payment_method'||key==='payment_status'||key==='delivery_mode')return (OPTIONS[key].find(o=>o[0]===v)||[,v])[1];
 if(key==='province')return lookup(d.provinces,v,v);if(key==='area')return lookup(d.areas,v,v);if(key==='warehouse')return lookup(d.warehouses,v,v);
 if(key==='product')return lookup(d.products,v,v);if(key==='captain')return v==='none'?'بلا كابتن':lookup(d.captains,v,v);
 if(key==='supervisor')return people('supervisors')||v;if(key==='manager')return people('managers')||v;if(key==='deputy')return people('deputies')||v;
 if(key==='date')return (DATE_PRESETS.find(p=>p[0]===v)||[,v])[1];
 if(key==='stale')return 'أكثر من 24 ساعة بلا تغيير';
 if(key==='duplicate')return 'الرقم نفسه والمنتجات نفسها';
 if(key==='trusted')return 'استلموا طلبين أو أكثر';
 return v;
}
export function activeFilters(f){
 const keys=Object.keys(LABELS).filter(k=>k==='stale'||k==='duplicate'||k==='trusted'?!!f[k]:k==='date'?!!f.date:String(f[k]??'').trim());
 return keys.filter(k=>!(k==='date'&&f.date==='custom'&&!f.from&&!f.to));
}

function productsCell(o){
 const items=Array.isArray(o.products)?o.products:[];
 if(!items.length)return '<span class="muted">—</span>';
 const [first,...rest]=items,all=items.map(p=>`${p.name} × ${N(p.qty)}`).join('، ')+` · ${counted(o.items_count||0,'قطعة')}`;
 return `<span class="products-cell" title="${E(all)}"><span class="product-first"><span class="product-name">${E(first.name)}</span> <b>× ${N(first.qty)}</b></span>${rest.length?`<span class="more-pill" dir="ltr" aria-label="${E('و'+counted(rest.length,'منتج','آخر',{after:true})+': '+rest.map(p=>p.name+' × '+p.qty).join('، '))}">+${N(rest.length)}</span>`:''}</span>`;
}
function notesCell(o){
 const parts=[];
 if(o.note)parts.push(`<span class="note-pill admin" title="${E('ملاحظة الطلب: '+o.note)}">${icon('note-pencil')}<span>${E(o.note)}</span></span>`);
 if(o.captain_note||o.captain_eta){const plan=[o.captain_note,etaText(o.captain_eta)].filter(Boolean).join(' · ');parts.push(`<span class="note-pill captain" title="${E('خطة الكابتن: '+plan)}">${icon('truck')}<span>${E(plan)}</span></span>`);}
 return parts.join('')||'<span class="muted">—</span>';
}
// Door delivery and Sham Cash (20261202150000): short flags in the list, a block in the order's details.
export const PAYMENT_LABELS={cash:'نقدًا عند الاستلام',shamcash_cod:'شام كاش عند الاستلام',shamcash_prepaid:'شام كاش مسبقًا'};
export function paymentFlags(p){
 if(!p)return [];
 const out=[];
 if(p.delivery_mode==='door')out.push(`<span class="flag pay-door" title="${E('توصيل لباب المنزل · أجرة إضافية '+M(p.door_fee||0))}">لباب المنزل</span>`);
 if(p.tsa_managed)out.push(p.status==='paid'?'<span class="flag pay-paid" title="المطلوب تحصيله صفر">مدفوع للإدارة</span>':p.tsa_review?'<span class="flag pay-awaiting">مراجعة الحوالة</span>':'<span class="flag pay-awaiting">بانتظار حوالة الإدارة</span>');
 else if(p.method==='shamcash_prepaid')out.push(p.status==='paid'?'<span class="flag pay-paid" title="دفع الزبون مسبقًا بشام كاش ويلزم تأكيد الكابتن الاستلام">مدفوع · شام كاش</span>':'<span class="flag pay-awaiting" title="بانتظار تأكيد الكابتن للدفع المسبق">بانتظار الدفع</span>');
 else if(p.method==='shamcash_cod')out.push('<span class="flag pay-cod" title="يُحصّل بشام كاش عند الاستلام">شام كاش</span>');
 return out;
}
export function paymentBlock(p){
 if(!p)return '';
 // A shipping order (20261202210000): the company collects cash with its collection fee, or the customer paid the
 // administration's Sham Cash code in advance (confirmed from «الشحن»).
 const ship=p.fulfillment==='shipping';
 const status=p.tsa_managed?(p.status==='paid'?'مدفوع للإدارة · المطلوب تحصيله صفر':p.tsa_review?'الحوالة قيد المراجعة':'بانتظار التحويل للإدارة'):{due:ship?'تحصّله شركة الشحن عند الاستلام':'للتحصيل عند الباب',awaiting:'بانتظار الدفع المسبق',paid:'تم الدفع'}[p.status]||p.status;
 const door=p.door_address?[p.door_address.street,p.door_address.building&&'بناء '+p.door_address.building,p.door_address.floor&&'الطابق '+p.door_address.floor,p.door_address.apartment&&'شقة '+p.door_address.apartment].filter(Boolean).join('، ')+(p.door_address.landmark?' — '+p.door_address.landmark:''):'';
 return `<section class="detail-block payment-block" data-testid="order-payment"><h3>التوصيل والدفع</h3>
  <div class="line-item"><span>طريقة التوصيل</span><b>${ship?'شحن · من فرع شركة الشحن':p.delivery_mode==='door'?'لباب المنزل':'إلى الشارع'}</b></div>
  ${p.delivery_mode==='door'?`<div class="line-item"><span>أجرة المنطقة</span><b>${M(p.area_fee||0)}</b></div><div class="line-item"><span>أجرة التوصيل لباب المنزل</span><b>${M(p.door_fee||0)}</b></div>${door?`<p class="caption">${E(door)}</p>`:''}`:''}
  <div class="line-item"><span>طريقة الدفع</span><b>${E(p.method_label||PAYMENT_LABELS[p.method]||p.method)}</b></div>
  ${ship&&p.collection_fee!=null?`<div class="line-item"><span>رسوم التحصيل على الزبون</span><b>${p.method==='shamcash_prepaid'?M(0)+' · لا تُحسب مع الدفع المسبق':M(p.collection_fee)}</b></div>`:''}
  <div class="line-item"><span>حالة الدفع</span><b>${E(status)}${p.paid_at&&p.status==='paid'?' · '+date(p.paid_at):''}</b></div>
  ${p.changed_at?`<p class="caption">${icon('warning-circle')} غيّر الكابتن طريقة الدفع ${date(p.changed_at)}. التفاصيل في سجل الطلب.</p>`:''}
  ${p.tsa_managed?'<p class="caption">تستلم الإدارة الحوالة مباشرة. لا تُضاف لعهدة الكابتن، وتبقى أجرة التوصيل مستقلة.</p>':ship?`<p class="caption">${p.method==='shamcash_prepaid'?'يُدفع إلى رمز شام كاش الإدارة، وتؤكده الإدارة من «الشحن» قبل تسليم الشحنة للشركة.':'رسوم التحصيل تُحسب على المنتجات وأجرة الشحن معًا وتدخل في إجمالي الطلب.'}</p>`
   :p.method!=='cash'?'<p class="caption">ثمن المنتجات يبقى على عهدة الكابتن للإدارة أيًا كانت طريقة الدفع؛ أجرته تشمل أجرة باب المنزل.</p>':''}</section>`;
}
// Repeated orders (20261206100000): another order still on the system has the same customer phone and the same
// products. The list carries a short flag («مكرر #12»), the order its full sentence and a way to open the other order.
const repeats=o=>(Array.isArray(o?.duplicates)?o.duplicates:[]).filter(x=>x&&x.order_no!=null);
const repeatNos=(list,sep)=>list.map(x=>`<bdi dir="ltr">#${E(x.order_no)}</bdi>`).join(sep);
export const duplicateText=list=>'طلب مكرر على النظام برقم '+list.map(x=>'#'+x.order_no).join(' و');
export function duplicateFlag(o){
 const list=repeats(o);
 return list.length?`<span class="flag duplicate" title="${E(duplicateText(list))}"><span class="sr-only">${E(duplicateText(list))}</span><span aria-hidden="true">مكرر ${repeatNos(list,'، ')}</span></span>`:'';
}
export function duplicateBlock(o){
 const list=repeats(o);
 if(!list.length)return '';
 const open=list.filter(x=>x.id).map(x=>`<button type="button" class="button secondary" data-action="order" data-value="${E(x.id)}">${icon('arrow-up-right')}<span>فتح الطلب ${repeatNos([x],'')}</span></button>`).join('');
 return `<section class="detail-block duplicate-block" role="note" data-testid="order-duplicates"><span class="duplicate-glyph" aria-hidden="true"><i></i><i></i></span>
  <div><h3>طلب مكرر على النظام برقم ${repeatNos(list,' و')}</h3><p>رقم الزبون نفسه والمنتجات نفسها في طلب آخر لم يُسلَّم بعد. يلزم التأكد من الزبون قبل التوصيل، وإلغاء الطلب الزائد.</p>${open?`<div class="button-row wrap">${open}</div>`:''}</div></section>`;
}
// «زبون دائم وموثوق» (20261206110000): two or more of the customer's other orders were delivered. The check comes from
// the console's icon set; it sits inside the hidden label, so the sprite carries no aria-hidden of its own.
export const TRUSTED='زبون دائم وموثوق';
const trustedCheck='<svg class="icon"><use href="/console-assets/icons.svg#check"></use></svg>';
// The administration also reads how many orders the customer received (20261206120000; the captain and the marketer get
// the mark alone): «طلبين»، «5 طلبات»، «11 طلباً»، «100 طلب», the club's number agreement. An older server sends no
// count, so the words stay general.
const received=o=>{
 const v=o?.delivered_count;if(!Number.isInteger(v)||v<2)return 'طلبين أو أكثر';
 const r=v%100;return v===2?'طلبين':`${N(v)} ${r>=3&&r<=10?'طلبات':r>=11?'طلبًا':'طلب'}`;
};
export function trustedFlag(o){
 return o?.trusted_customer===true?`<span class="flag trusted" title="${TRUSTED}: استلم ${received(o)} من قبل"><span class="sr-only">${TRUSTED}</span><span aria-hidden="true">${trustedCheck}${TRUSTED}</span></span>`:'';
}
// «من تطبيق الزبون» (20261216140000, shown since 20261217120000): the customer confirmed the order herself in the
// NatureCare store; the captain sees the same words on his card.
export const CUSTOMER_CHANNEL='من تطبيق الزبون';
export function channelFlag(o){
 return o?.entry_channel==='customer'?`<span class="flag channel-pill" title="أكّده الزبون بنفسه من متجر NatureCare">${CUSTOMER_CHANNEL}</span>`:'';
}
export function trustedNote(o){
 return o?.trusted_customer===true?`<p class="trusted-note" data-testid="order-trusted"><span class="trusted-seal" aria-hidden="true">${trustedCheck}</span><span><strong>${TRUSTED}</strong> استلم ${received(o)} من قبل.</span></p>`:'';
}
// The state, which opens those it can become where the account may change it (console-order-steps.js). In the table it is a button
// of its row; a phone's card is one button already, so there its state is a place in it.
const statusOpen=(o,picks)=>!picks?.ready||picks.choosing||!Object.hasOwn(STATUS_META,statusKey(o))||['returned','rejected'].includes(o.status)?statusPill(o)
 :compact()?`<span class="status-open" data-status-menu="${E(o.id)}">${statusPill(o)}${icon('caret-down')}</span>`
 :`<button type="button" class="status-open" tabindex="-1" data-status-menu="${E(o.id)}" aria-haspopup="dialog" aria-label="${E((STATUS_META[statusKey(o)][0])+'، تغيير حالة '+orderItem(o).title)}">${statusPill(o)}${icon('caret-down')}</button>`;
function statusCell(o,hold,picks){
 const flags=[postponedFlag(o.postponed)];
 if(hold&&['new','assigned'].includes(o.status))flags.push(holdFlag(hold));
 if(o.status==='cancelled'&&o.cancelled_by&&o.cancelled_by!=='admin')flags.push(`<span class="flag">${E(CANCELLED_BY[o.cancelled_by])}</span>`);
 if(o.status==='cancelled'&&o.cancelled_by==='admin')flags.push('<span class="flag admin-cancel sr-only">ألغته الإدارة</span>');
 if(o.pricing)flags.push('<span class="flag pricing" title="طلب تعديل سعر بانتظار القرار">سعر</span>');
 if(late(o))flags.push('<span class="flag stale">متأخر</span>');
 flags.push(channelFlag(o),duplicateFlag(o),trustedFlag(o),...paymentFlags(o.payment));
 return `<span class="status-line" title="${E('آخر تغيير: '+date(o.status_at||o.created_at))}">${statusOpen(o,picks)}${flags.join('')}</span>`;
}
// Old, but not late before the appointment that was agreed.
const late=o=>o.stale&&!(o.postponed&&!appointmentMissed(o.postponed));
// Its three pieces: in the table the hour stands beside the number and the day under them (console-records-polish.css).
const orderDate=o=>`<time class="order-date" datetime="${E(o.created_at||'')}">${dateTime(o.created_at).replace(/^(.+)(، )(.+)$/,'<span>$1</span><span>$2</span><span>$3</span>')}</time>`;
const orderParty=o=>`${o.marketer||o.buyer_name?`<b class="clip">${E(o.marketer||o.buyer_name)}</b>`:''}${o.team?`<small class="clip">${o.team_no?`<bdi dir="ltr">#${E(o.team_no)}</bdi> · `:''}${E(o.team)}</small>`:''}`;
const moneyOrDash=value=>value==null?'—':M(value);
// What the company and the marketer get of an order. The company's part, the cost and the net are null for an account that may not
// read them (naturecare_private.console_sees_cost): then nothing is said of them, and the column is the marketer's profit alone.
const orderAmounts=o=>[['الشركة',o.company_amount],['ربح المسوّقة',o.marketer_profit]].filter(([,v])=>v!=null).map(([k,v])=>`<small>${k} <b>${M(v)}</b></small>`).join('');
// What an order is called where it stands alone: beside its box, in the bar of what is ticked, in the message of a step.
// status, captain, source, area and agreed (the appointment her customer agreed to) say what a step on it needs (console-order-steps.js).
export const orderItem=o=>({id:o.id,title:'الطلب #'+o.order_no,who:o.customer_name||'',status:o.status,captain:o.captain_id||'',captainName:o.captain||'',source:o.order_source||'',area:o.area_id||'',
 agreed:o.postponed?.confirmed&&!appointmentMissed(o.postponed)?{deliver_from:o.postponed.deliver_from,deliver_to:o.postponed.deliver_to||o.postponed.deliver_from}:null});
export function orderRow(o,hold,picks=null){
 return `<tr class="order-row s-${(STATUS_META[statusKey(o)]||[,'closed'])[1]}" data-row-order="${E(o.id)}"${picks?.has(o.id)?' data-picked':''}>
  <td${cellOf(picks)}>${tick(picks,o.id,orderItem(o).title)}<button type="button" class="record-link" data-action="order" data-value="${E(o.id)}"${picks?.ready?' aria-keyshortcuts="X"':''} title="${E(date(o.created_at))}"><bdi class="order-number" dir="ltr">#${E(o.order_no)}</bdi>${orderDate(o)}</button></td>
  <td class="order-customer"><div class="customer-cell"><span class="customer-line"><b class="clip">${E(o.customer_name)}</b><small>${contact(o.customer_phone,'الزبون '+o.customer_name,{tab:false})}</small></span>${o.area||o.province?`<small class="clip">${E([o.area,o.province].filter(Boolean).join('، '))}</small>`:''}</div></td>
  <td class="order-products-cell">${productsCell(o)}</td>
  <td>${o.captain?`<b class="clip">${E(o.captain)}</b><small>${contact(o.captain_phone,'الكابتن '+o.captain,{tab:false})}</small>`:'<span class="flag stale">بانتظار كابتن</span>'}</td>
  <td class="order-party-cell">${orderParty(o)||`<small>${o.order_source==='marketer_app'?'—':o.order_source==='personal_wallet'?'طلب شخصي':o.order_source==='captain_sale'?'بيع خاص للكابتن':'طلب مباشر'}</small>`}</td>
  <td><b class="amount" title="${E('منها توصيل '+M(o.delivery_fee||0))}">${M(o.total)}</b></td>
  <td class="order-amounts-cell">${o.company_amount!=null?orderAmounts(o):`<small><b>${moneyOrDash(o.marketer_profit)}</b></small>`}</td>
  <td class="status-cell">${statusCell(o,hold,picks)}</td>
  <td class="notes-cell">${notesCell(o)}</td></tr>`;
}

// Phones: compact cards with the number, status, customer, place, captain and amount; the card opens the order in full.
// Phones get cards in place of the table; console-app redraws when the width crosses the breakpoint.
const compact=()=>typeof matchMedia==='function'&&matchMedia('(max-width:760px)').matches;
export function orderCards(rows,held=new Map(),picks=null){
 return `<div class="order-cards-list" role="list" aria-label="الطلبات">${rows.map(o=>{const flags=[postponedFlag(o.postponed)].filter(Boolean);const hold=held.get(o.id);
  if(hold&&['new','assigned'].includes(o.status))flags.push(holdFlag(hold));if(late(o))flags.push('<span class="flag stale">متأخر</span>');if(o.pricing)flags.push('<span class="flag pricing">سعر</span>');flags.push(duplicateFlag(o),trustedFlag(o),...paymentFlags(o.payment));
  return tickLine(picks,o.id,orderItem(o).title,`<button type="button"${picks?.ready&&picks.choosing?'':' role="listitem"'} class="order-card s-${(STATUS_META[statusKey(o)]||[,'closed'])[1]}" data-action="order" data-value="${E(o.id)}" data-row-order="${E(o.id)}" aria-label="${E('الطلب #'+o.order_no+' · '+(o.customer_name||''))}">
   <span class="record-card-top"><bdi class="order-number" dir="ltr">#${E(o.order_no)}</bdi>${statusOpen(o,picks)}</span>
   <span class="record-card-title">${E(o.customer_name||'—')}</span>
   <span class="record-card-meta">${E([o.area,o.province].filter(Boolean).join('، ')||'—')} · ${o.captain?E(o.captain):'بانتظار كابتن'}</span>
   <span class="order-card-party">${orderParty(o)}</span>
   <span class="record-card-foot"><b class="amount">${M(o.total)}</b>${orderDate(o)}${flags.length?`<span class="record-card-flags">${flags.join('')}</span>`:''}</span>
   ${orderAmounts(o)&&`<span class="order-card-amounts">${orderAmounts(o)}</span>`}
  </button>`);}).join('')}</div>`;
}
const inline=(key,label,options,value,cls='')=>`<label class="filter-control${cls}"><span class="sr-only">${E(label)}</span><select data-order-filter="${key}" aria-label="${E(label)}">${options.map(([v,l])=>`<option value="${E(v)}" ${String(v)===String(value??'')?'selected':''}>${E(l)}</option>`).join('')}</select>${icon('caret-down')}</label>`;
// On phones each popover rises as a bottom sheet with its own title and a «تم» action (console.css).
const SHEET_TITLES={status:'حالة الطلب',filters:'الفلاتر',views:'عروض سريعة',more:'تصدير واستيراد'};
const popover=(name,st,summary,panel,cls='',title='')=>`<details class="popover ${cls}" data-popover="${name}" ${st.popover===name?'open':''}><summary${title?` title="${E(title)}"`:''}>${summary}</summary><div class="popover-panel ${name}-panel"><div class="popover-sheet-head"><b>${E(SHEET_TITLES[name]||title)}</b><button type="button" class="button text" data-action="popover-close">تم</button></div>${panel}</div></details>`;
export function ordersPage(s){
 const d=s.data,st=s.orders||blankOrders(),f=st.filters,res=st.result,facets=res?.facets||{},leaders=st.leaders;
 const chosen=new Set(f.statuses||[]),active=activeFilters(f),held=heldOrders(s),picks=s.picks?.('orders')||null;
 // The menu and the headings are one choice (console-sort.js).
 const sort=s.sorts?.of('orders')??f.sort,arrangements=sortOptions('orders',sort,{server:s.sorts?.known===true}),th=heads(s,'orders');
 const names=[...chosen].map(facetLabel);
 const statusLabel=names.length?names.slice(0,2).join('، ')+(names.length>2?' +'+(names.length-2):''):'كل الحالات';
 const attention=!chosen.size&&Number(facets.waiting)>0?`<b class="attn" title="بلا كابتن">${N(facets.waiting)}</b>`:'';
 const facetsPanel=`<div class="order-facets" role="group" aria-label="حالة الطلب">
   <button type="button" class="facet-row ${chosen.size?'':'selected'}" data-action="order-status" data-value="all" aria-pressed="${!chosen.size}"><span>كل الحالات</span><b>${facets.all!=null?N(facets.all):''}</b></button>
   ${FACETS.map(([k,l])=>`<button type="button" class="facet-row facet-${k} ${chosen.has(k)?'selected':''}" data-action="order-status" data-value="${k}" aria-pressed="${chosen.has(k)}"><span>${E(l)}</span><b>${facets[k]!=null?N(facets[k]):''}</b></button>`).join('')}
   <button type="button" class="facet-row facet-stale ${f.stale?'selected':''}" data-action="order-stale" aria-pressed="${!!f.stale}"><span>متأخرة +24 ساعة</span><b>${facets.stale!=null?N(facets.stale):''}</b></button></div><p class="popover-hint">يمكن اختيار أكثر من حالة معًا.</p>`;
 const areas=d.areas.filter(a=>!f.province||a.province_id===f.province);
 const people=(k,all)=>[['',all],...(leaders?.[k]||[]).map(x=>[x.id,x.name])];
 const filtersPanel=`${select('source','المصدر',OPTIONS.source,f.source)}${select('channel','القناة',OPTIONS.channel,f.channel)}${select('province','المحافظة',[['','كل المحافظات'],...d.provinces.map(p=>[p.id,p.name])],f.province)}
  ${select('area','المنطقة',[['','كل المناطق'],...areas.map(a=>[a.id,a.name])],f.area)}${select('captain','الكابتن',[['','كل الكباتن'],['none','بلا كابتن'],...d.captains.map(c=>[c.id,c.name])],f.captain)}
  ${select('warehouse','المستودع',[['','كل المستودعات'],...d.warehouses.map(w=>[w.id,w.name])],f.warehouse)}${select('product','المنتج',[['','كل المنتجات'],...d.products.map(p=>[p.id,p.name])],f.product)}
  ${input('team','الفريق (رقم أو كود)',f.team,'text','dir="ltr" maxlength="24"')}${input('marketer','المسوّقة (اسم أو موبايل)',f.marketer,'text','maxlength="60"')}
  ${select('supervisor','المشرفة',people('supervisors','كل المشرفات'),f.supervisor)}${select('manager','مديرة المبيعات',people('managers','كل المديرات'),f.manager)}
  ${select('deputy','النائبة',people('deputies','كل النائبات'),f.deputy)}${select('note','الملاحظات',OPTIONS.note,f.note)}
  ${input('min_total','المبلغ من',f.min_total,'number','min="0" step="0.01" inputmode="decimal"')}${input('max_total','المبلغ حتى',f.max_total,'number','min="0" step="0.01" inputmode="decimal"')}
  ${select('cancelled_by','جهة الإلغاء',OPTIONS.cancelled_by,f.cancelled_by)}
  ${select('payment_method','طريقة الدفع',OPTIONS.payment_method,f.payment_method)}${select('payment_status','حالة الدفع',OPTIONS.payment_status,f.payment_status)}${select('delivery_mode','طريقة التوصيل',OPTIONS.delivery_mode,f.delivery_mode)}
  ${input('from','أُنشئ من',f.date==='custom'?f.from:'','date')}${input('to','أُنشئ حتى',f.date==='custom'?f.to:'','date')}
  ${input('delivered_from','سُلّم من',f.delivered_from,'date')}${input('delivered_to','سُلّم حتى',f.delivered_to,'date')}
  <div class="popover-foot">${active.length||chosen.size?button('مسح الفلاتر','order-filters-reset','','text'):'<span class="popover-hint">تُطبَّق الفلاتر فور اختيارها.</span>'}<button type="button" class="button primary popover-done" data-action="popover-close">${res?`عرض ${counted(res.total,'طلب','',{after:true})}`:'عرض الطلبات'}</button></div>`;
 const viewsPanel=QUICK_VIEWS.map(([k,l])=>`<button type="button" class="menu-item" data-action="order-view" data-value="${k}">${E(l)}</button>`).join('');
 // What the toolbar has no room for beside an open order (console-records-polish.css) waits here instead.
 const folded=`<div class="bar-folded"><p class="popover-title">الترتيب</p>${arrangements.map(([k,l])=>`<button type="button" class="menu-item${sort===k?' selected':''}" data-action="order-sort" data-value="${k}" aria-pressed="${sort===k}">${E(l)}</button>`).join('')}<button type="button" class="menu-item" data-action="exchanges-menu">${icon('arrows-clockwise')}<span>طلبات التبديل</span></button></div><div class="bar-folded-views"><p class="popover-title">عروض سريعة</p>${viewsPanel.replaceAll('"order-view"','"order-view-menu"')}</div>`;
 const morePanel=`${folded}${!compact()&&res?.rows?.length?'<button type="button" class="menu-item" data-work-columns aria-haspopup="dialog">'+icon('faders')+'<span>ترتيب الأعمدة وإظهارها</span></button>':''}<button type="button" class="menu-item" data-action="orders-export">${icon('download-simple')}<span>تصدير Excel بالفلاتر الحالية</span></button><button type="button" class="menu-item" data-action="orders-import">${icon('arrow-up-right')}<span>استيراد Excel</span></button>`;
 const bar=`<div class="orders-bar"><h1 class="orders-title" title="${E(res?counted(res.total,'طلب'):'')}">الطلبات</h1>
  ${compact()&&res?.rows?.length?tickMode(picks):''}<label class="page-search">${icon('magnifying-glass')}<input type="search" data-order-filter="search" aria-label="رقم الطلب أو الزبون أو الموبايل أو العنوان" placeholder="بحث: رقم، زبون، موبايل…" value="${E(f.search)}"></label>
  ${popover('status',st,`${icon('stack')}<span>${E(statusLabel)}</span>${f.stale?'<b class="attn stale">متأخرة</b>':''}${attention}${icon('caret-down')}`,facetsPanel)}
  ${held.size?`<button type="button" class="button text stock-hold-chip" data-action="supply-open" data-value="holds" title="الطلبات التي ينقصها مخزون مستودع الكابتن">${icon('package')}<span>بانتظار المخزون</span><b class="attn">${N(held.size)}</b></button>`:''}
  ${inline('date','التاريخ',DATE_PRESETS,f.date)}
  ${popover('filters',st,`${icon('sliders-horizontal')}<span>فلاتر${active.filter(k=>k!=='search'&&k!=='date'&&k!=='stale').length?' ('+N(active.filter(k=>k!=='search'&&k!=='date'&&k!=='stale').length)+')':''}</span>`,filtersPanel,'wide')}
  ${inline('sort','الترتيب',arrangements,sort,' bar-fold')}
  ${popover('views',st,`${icon('star-four')}<span class="sr-only">عروض سريعة</span>`,`<p class="popover-title">عروض سريعة</p>${viewsPanel}`,'','عروض سريعة')}
  <span class="orders-bar-end">${st.loading?'<span class="count-label" role="status">جارٍ التحديث…</span>':''}${popover('more',st,`${icon('dots-three')}<span class="sr-only">تصدير واستيراد</span>`,morePanel,'end','تصدير واستيراد Excel')}${button('طلبات التبديل','exchanges','','secondary bar-fold','arrows-clockwise')}${button('طلب جديد','order-new','','primary','plus')}</span></div>`;
 const chip=(k,label,value)=>`<span class="filter-chip"><span>${E(label)}: <b>${E(value)}</b></span><button type="button" data-action="order-filter-clear" data-value="${k}" aria-label="إزالة فلتر ${E(label)}">${icon('x')}</button></span>`;
 const chips=(names.length?[chip('statuses','الحالة',names.join('، '))]:[]).concat(active.map(k=>chip(k,LABELS[k],valueLabel(k,k==='date'?(f.date==='custom'?[f.from,f.to].filter(Boolean).join(' – '):f.date):f[k],d,leaders))));
 const chipRow=chips.length?`<div class="filter-chips" aria-label="الفلاتر المطبّقة">${chips.join('')}${button('مسح الفلاتر','order-filters-reset','','text')}</div>`:'';
 let body;
 if(st.error&&!res)body=`<p class="form-error padded" role="alert">${E(st.error)} ${button('إعادة المحاولة','orders-reload','','text')}</p>`;
 else if(!res)body='<p class="padded" role="status">جارٍ تحميل الطلبات…</p>';
 else if(!res.rows.length)body=noRows({filtered:!!(active.length||chosen.size),clear:clearButton('order-filters-reset'),title:'لا طلبات بعد',text:'تظهر الطلبات هنا عند إنشائها.',icon:'package'});
 else{
  const size=st.pageSize||ORDER_PAGE,busy=st.loading?' aria-busy="true"':'';
  body=`<div class="paged${st.loading?' is-loading':''}"${busy}>${compact()?orderCards(res.rows,held,picks):`<div class="table-scroll"><table class="orders-table"><thead><tr>${th('number','الطلب',{attrs:cellOf(picks),before:tickAll(picks)})}${th('customer','الزبون')}<th class="order-products-cell">المنتجات</th>${th('captain','الكابتن')}<th class="order-party-cell">الفريق · المسوّقة</th>${th('total','المبلغ')}<th class="order-amounts-cell">${res.rows.some(o=>o.company_amount!=null)?'الشركة والربح':'ربح المسوّقة'}</th>${th('status','الحالة')}<th class="notes-cell">الملاحظات</th></tr></thead><tbody>${res.rows.map(o=>orderRow(o,held.get(o.id),picks)).join('')}</tbody></table></div>`}</div>
   ${pager({total:res.total,offset:res.offset,size,action:'orders-page',noun:'طلب',label:'صفحات الطلبات',extra:` · مجموع المبالغ لكل النتائج <b class="amount">${st.loading||st.pageError||res.amount==null||!Number.isFinite(Number(res.amount))?'—':M(res.amount)}</b>`,
    pending:st.loading?st.paging:null,error:st.pageError,failed:st.failed,sizes:PAGE_SIZES,compact:compact()})}`;
 }
 // The orders of one number (openNumberList, console-app.js) lead back to the order they were opened from.
 const way=st.from?`<div class="orders-back">${button(`العودة إلى الطلب #${st.from}`,'number-orders-back','','text','arrow-right')}</div>`:'';
 return `<section class="panel orders-panel">${way}${bar}${chipRow}${chosen.has('pricing')&&res?.rows.length?decideRow('price'):''}${body}</section>`;
}

// ---- One order in full ----
const dl=(rows)=>`<dl>${rows.filter(Boolean).map(([k,v,wide])=>`<div${wide?' class="wide"':''}><dt>${E(k)}</dt><dd>${v}</dd></div>`).join('')}</dl>`;
const ROLE={marketer:'مسوّقة',supervisor:'مشرفة',manager:'مديرة مبيعات',deputy:'نائبة'};
const PROFIT_ROLE={marketer:'المسوّقة',supervisor_sale:'مشرفة الفريق (بيعها الشخصي)',supervisor:'مشرفة الفريق',team_deputy:'نائبة مشرفة الفريق',manager:'مديرة المبيعات الأساسية',deputy:'نائبة مديرة المبيعات'};
function orderProfits(full){
 if(!full||!Array.isArray(full.profits))return '';
 const atSettlement=Boolean(full.delivered_at||['delivered','returned'].includes(full.status));
 const showBalances=atSettlement&&full.can_view_profit_balances;
 const note=full.profit_pending_settlement
  ?'تُضاف أرباح الشحن إلى الأرصدة عند التسوية.'
  :atSettlement&&showBalances&&full.profits.some(p=>p.balance_before==null)
   ?'تظهر الأرصدة للحركات الموثّقة في دفتر الأرباح.'
   :atSettlement?'':'تُضاف الأرباح إلى الأرصدة عند التسليم.';
 const balancesLabel=full.fulfillment_type==='shipping'?'التسوية':'التسليم';
 const rows=full.profits.map(p=>`<tr><th scope="row"><b>${E(p.name||'—')}</b><small>${E(PROFIT_ROLE[p.role]||p.role||'')}</small></th><td>${moneyOrDash(p.profit)}</td>${showBalances?`<td>${moneyOrDash(p.balance_before)}</td><td>${moneyOrDash(p.balance_after)}</td>`:''}</tr>`).join('');
 return `<section class="detail-block order-profits"><h3 id="order-profits-heading">الأرباح</h3>${rows?`<div class="table-scroll" tabindex="0" role="region" aria-labelledby="order-profits-heading"><table class="order-lines"><thead><tr><th scope="col">العضو</th><th scope="col">ربح الطلب</th>${showBalances?`<th scope="col">الرصيد قبل ${balancesLabel}</th><th scope="col">الرصيد بعد ${balancesLabel}</th>`:''}</tr></thead><tbody>${rows}</tbody></table></div>${note?`<p class="muted">${E(note)}</p>`:''}`:'<p class="muted">لا توجد حصص أرباح لهذا الطلب.</p>'}</section>`;
}
const KIND={exchange_cash:'فرق التبديل',exchange_fee:'أجرة التبديل',exchange_profit:'تسوية ربح التبديل',personal_order_hold:'حجز شراء من الرصيد',personal_order_refund:'استرداد ثمن منتجات',personal_order_release:'فك حجز شراء',order_profit:'ربح طلب مسلَّم',order_return:'عكس ربح مرتجع'};
// A line sold with an offer (order_items.offer, 20261207020000): the offer's title in a gold tag on the product, and the
// regular prices struck under the prices it was sold at. The line keeps what it was sold with; later edits of the offer
// never change it.
const lineDeal=o=>o?.kind==='multibuy'?(o.role==='half'?`<bdi>${percent(-o.discount_value)}</bdi>`:`<bdi dir="ltr">${N(o.buy_qty)}+${N(o.get_qty)}</bdi>`):o?.kind==='combo'?'باقة':o?.role==='free'?(o.kind==='basket'?'هدية السلة':o.kind==='bundle'?`<bdi dir="ltr">${N(o.buy_qty)}+${N(o.get_qty)}</bdi>`:''):o?.kind==='bundle'?`<bdi dir="ltr">${N(o.buy_qty)}+${N(o.get_qty)}</bdi>`:o?.kind==='gift'?'هدية':o?.discount_type==='percent'?`<bdi>${percent(-o.discount_value)}</bdi>`:`خصم ${amount(o?.discount_value??0)}`;
// A line counted toward a basket gift keeps its price: a light mark says so; the gift itself carries the tier's tag.
// A line whose gift was removed (the captain's «إزالة الهدية» or an edit, 20261207110000) keeps its price; an amber mark
// says the gift left the order.
const lineOffer=i=>!i.offer?'':i.offer.gift_removed?`<span class="offer-tag line removed" title="${E((i.offer.kind==='basket'?'أُزيلت هدية السلة «':'أُزيلت القطع المجانية من عرض «')+i.offer.title+'»')}">${icon('gift')}<span class="clip">${i.offer.kind==='basket'?'أُزيلت هدية السلة':'أُزيلت الهدية · '+E(i.offer.title)}</span></span>`
 // A half-price piece and a bundle's line (20261208120000): their own tag, the struck price under it as for a discount.
 :i.offer.role==='half'?`<span class="offer-tag line" title="${E('قطعة بنصف السعر بعرض «'+i.offer.title+'»')}">${icon('tag')}<b>نصف السعر</b> <span class="clip">${E(i.offer.title)}</span></span>`
 :i.offer.role==='combo'?`<span class="offer-tag line" title="${E('من الباقة «'+i.offer.title+'»')}">${icon('package')}<b>باقة</b> <span class="clip">${E(i.offer.title)}</span></span>`
 :i.offer.role==='basket'?`<span class="offer-tag line soft" title="${E('حُسب في حد هدية السلة «'+i.offer.title+'»')}">${icon('basket')}<span class="clip">محسوب في هدية السلة</span></span>`
 // Every free piece opens with the same «هدية» word as the apps' tag (owner, 7 December 2026), then its offer.
 :i.offer.role==='free'?`<span class="offer-tag line free" title="${E((i.offer.kind==='basket'?'هدية السلة «':'هدية مجانية بعرض «')+i.offer.title+'»')}">${icon('gift')}<b data-free-tag>هدية</b> <span class="clip">${E(i.offer.title)}</span> ${i.offer.kind==='bundle'&&String(i.offer.title).includes(i.offer.buy_qty+'+'+i.offer.get_qty)?'':lineDeal(i.offer)}</span>`
 :`<span class="offer-tag line" title="${E((i.offer.kind==='basket'?'هدية السلة «':'بيع بعرض «')+i.offer.title+'»')}">${icon(i.offer.kind==='basket'?'gift':'ticket')}<span class="clip">${E(i.offer.title)}</span> ${lineDeal(i.offer)}</span>`;
const struck=(regular,now)=>regular!=null&&Number(regular)!==Number(now)?`<small class="offer-was"><s>${M(regular)}</s><span class="sr-only"> قبل العرض</span></small>`:'';
// opening: a value the list does not hold keeps its one line until the details bring it.
const LATE='<i class="late-value"></i>';
// The products as they are read to a caller, a line each: the name, how many, and what the line costs. More than four leave
// the captain in sight and open where they are. The table of the prices and the shares is folded below (orderShares).
function goods(items,d,none){
 const line=i=>{
  const total=i.line_total??(i.unit_price==null?null:Number(i.qty)*Number(i.unit_price));
  return `<li><span class="order-good"><b>${E(i.name||i.products?.name||lookup(d.products,i.product_id,'منتج'))}</b> <span class="order-good-qty">× ${N(i.qty)}</span></span><span class="order-good-sum">${i.offer?.role==='free'?'هدية':total==null?none:amount(total)}</span></li>`;
 };
 const seen=items.length>4?3:items.length,rest=items.slice(seen);
 return `<ul class="order-goods">${items.slice(0,seen).map(line).join('')}</ul>${rest.length?`<details class="order-goods-more"><summary>${E('و'+counted(rest.length,'منتج','آخر',{after:true}))}</summary><ul class="order-goods">${rest.map(line).join('')}</ul></details>`:''}`;
}
/** What a caller asks about, in one card that the list alone can fill: the customer, the products, the captain and the amount.
    The details complete it without moving a line of it. */
function firstCard(o,d,full,items,opening,unread){
 const at=full||o,part=(name,body,extra='')=>`<div class="order-part"><h3>${name}</h3>${extra}${body}</div>`;
 const address=at.customer_address||o.address||'',place=[full?.area||o.area||lookup(d.areas,o.area_id,''),full?.province||o.province||o.governorate].filter(x=>x&&!address.includes(x)).join('، ');
 // The customer's own account when she confirmed the order in the store; the recipient above may be someone else.
 const account=at.customer_account?`<p class="order-account"><span>حساب الزبون</span> ${person('الزبون',at.customer_account.name,at.customer_account.phone)}</p>`:'';
 // The other orders of the number stand right under it (console-number-orders.js writes them here).
 const customer=part('الزبون',`${person('الزبون',at.customer_name,at.customer_phone)||'—'}<div data-number-orders="${E(o.id)}" data-phone="${E(at.customer_phone||'')}" data-status="${E(at.status||o.status||'')}"></div>
  <p class="order-address">${icon('map-pin')}<span>${opening&&o.customer_address===undefined&&o.address===undefined?LATE:`<span>${E(address||'لم يُسجل عنوان تفصيلي')}</span>${place?` <small>· ${E(place)}</small>`:''}`}</span></p>${account}`,
  full?.map_url?`<a class="order-map" href="${E(full.map_url)}" target="_blank" rel="noopener noreferrer">فتح الخريطة</a>`:'');
 const pieces=items.reduce((n,i)=>n+(Number(i.qty)||0),0);
 const products=part(`المنتجات${pieces?` <small>${E(counted(pieces,'قطعة'))}</small>`:''}`,items.length?goods(items,d,opening?LATE:''):`<p>${unread?'لم تُقرأ المنتجات.':opening?'جارٍ قراءة المنتجات…':'لا منتجات مسجلة.'}</p>`);
 const captain=part('الكابتن',at.captain?person('الكابتن',at.captain,at.captain_phone):`<p class="contact-person"><span>${E(lookup(d.captains,o.captain_id,'بلا كابتن'))}</span></p>`);
 // What made the amount: the list knows that something was taken off, and the details say what.
 const personal=o.order_source==='personal_wallet',row=(label,value,more='')=>`<div class="line-item"${more}><span>${label}</span><b>${value}</b></div>`,off=full?.offer&&(Number(full.offer.discount)||Number(full.offer.delivery_discount)),voucher=Number(full?.supervisor_voucher?.discount);
 const less=full||o.items_total==null||o.total==null?0:Number(o.items_total)+Number(o.delivery_fee||0)-Number(o.total);
 const due=`<div class="order-part order-due"><div class="line-item total"><b>${personal?'التحصيل النقدي من المستلمة':owed({...o,...full})?'المبلغ المطلوب من الزبون':'إجمالي الطلب'}</b><strong>${M(personal?0:at.total)}</strong></div>
  ${row('قيمة المنتجات',at.items_total==null?(unread?'لم يُقرأ':opening?LATE:'—'):M(at.items_total))}${row('أجرة التوصيل',M(at.delivery_fee))}
  ${off?row(`عرض الإدارة${full.offer.label?' · '+E(full.offer.label):''}${Number(full.offer.delivery_discount)?' (توصيل مجاني)':''}`,'-'+M(Number(full.offer.discount)+Number(full.offer.delivery_discount))):''}${voucher?row(`قسيمة المشرفة${full.supervisor_voucher.supervisor?' · '+E(full.supervisor_voucher.supervisor):''} <small>من رصيدها، لا تتحملها الشركة</small>`,'-'+M(voucher),' data-supervisor-voucher'):''}${less>0?row('خصم','-'+M(less)):''}
  ${personal?`<p class="note-pill admin">طلب شخصي · الدفع من الرصيد المالي · الإجمالي ${M(at.total)}. أجرة الكابتن تخصم من المستحق عليه للشركة عند التسليم.</p>`:''}</div>`;
 return `<section class="detail-block order-first" aria-label="الزبون والمنتجات والكابتن والمبلغ">${customer}${products}${captain}${due}</section>`;
}
/** Who earns what from the order, folded: it opens again for the person who opened it. Only what the server gave this account. */
function orderShares(full,ledger){
 const b=full.breakdown,costed=b.cost!=null;
 const lines=`<div class="table-scroll"><table class="order-lines"><thead><tr><th>المنتج</th><th>الكمية</th><th>سعر القطعة</th><th>الإجمالي</th><th>سعر المنتج</th><th>حصة المشرفة الإجمالية</th><th>ربح المسوّقة</th><th>حصة المديرة</th><th>حصة نائبة المديرة</th>${costed?'<th>التكلفة</th>':''}</tr></thead><tbody>${full.items.map(i=>`<tr${i.offer&&i.offer.role!=='basket'?' class="offer-line"':''}><td><b>${E(i.name)}</b>${lineOffer(i)}</td><td>${N(i.qty)}${Number(i.returned_qty)?`<small>مرتجع ${N(i.returned_qty)} · باقٍ ${N(i.remaining_qty)}</small>`:''}</td><td>${M(i.unit_price)}${struck(i.offer?.regular_unit_price,i.unit_price)}</td><td><b>${M(i.line_total)}</b></td><td>${i.admin_price!=null?M(i.admin_price):'—'}${i.admin_price!=null?struck(i.offer?.regular_admin_price,i.admin_price):''}</td><td>${i.supervisor_share!=null?M(i.supervisor_share):'—'}${teamDeputyNote(i)}</td><td>${i.marketer_profit!=null?M(i.marketer_profit):'—'}</td><td>${i.manager_share!=null?M(i.manager_share):'—'}</td><td>${i.deputy_share!=null?M(i.deputy_share):'—'}</td>${costed?`<td>${i.cost!=null?M(i.cost):'—'}</td>`:''}</tr>`).join('')}</tbody></table></div>`;
 return `<details class="detail-block order-shares"${sharesOpen()?' open':''}><summary><h3>الأرباح والحصص</h3>${icon('caret-down')}</summary><div class="order-shares-body">${orderProfits(full)}<section class="detail-block"><h3>المنتجات والأسعار والنسب</h3>${lines}
  ${full.company_amount!=null?`<div class="line-item order-company-amount"><span>المبلغ الإجمالي للشركة <small>بدون توصيل وربح المسوّقة</small></span><b>${M(full.company_amount)}</b></div>`:''}
  <div class="breakdown">${[['قيمة المنتجات بسعر الإدارة',b.product_value],['التكلفة',b.cost],['حصة المشرفة الإجمالية',b.supervisor]].concat(Number(b.team_deputy)?[['حصة نائبة المشرفة',b.team_deputy],['صافي المشرفة',b.supervisor_net]]:[]).concat([['ربح المسوّقة',b.marketer],['حصة مديرة المبيعات',b.manager],['حصة نائبة المديرة',b.deputy],['صافي الشركة من المنتجات',b.company_net]]).concat(b.offer_discount?[['خصم عرض الإدارة (تتحمله الشركة)',b.offer_discount]]:[]).filter(([,v])=>v!=null).map(([k,v])=>`<div><span>${E(k)}</span><b>${M(v)}</b></div>`).join('')}</div></section>${ledger}</div></details>`;
}
// unread: the details were asked for and did not come. Nothing then says that it is still being read, or that there is nothing.
export function orderSections(o,d,x,opening=false,unread=false){
 const none=unread?'لم يُقرأ':'—';
 const full=x&&!Array.isArray(x)&&x.breakdown?x:null;
 const items=full?full.items:x?.items||(o.products?.length?o.products:o.order_items)||[];
 const first=firstCard(o,d,full,items,opening,unread);
 const exec=`<section class="detail-block"><h3>تفاصيل التوصيل</h3>${dl([
  ['المستودع',E(full?.warehouse||none)],['المخزون',full?(full.reserved?'محجوز من المستودع':'غير محجوز بعد'):none],['كابتن المنطقة',E(full?.area_captain||none)],['أجرة المنطقة',full?.area_fee!=null?M(full.area_fee):none],
  full?.assignment_reason?['سبب الإسناد',E(full.assignment_reason),true]:null])}</section>`;
 const team=(full?.member_id||o.membership_id)?`<section class="detail-block"><h3>المسوّقة والفريق</h3>${dl([['المسوّقة',person('المسوّقة',(full||o).marketer,(full||o).marketer_phone)||(full?'—':none)],
  ['الفريق',full?.team_no?`#${E(full.team_no)} · ${E(full.team)} · <bdi>${E(full.team_code)}</bdi>`:none],...[['المشرفة','supervisor'],['مديرة المبيعات','manager'],['النائبة','deputy']].map(([role,key])=>[role,unread?none:person(role,full?.[key]?.name,full?.[key]?.phone)||'—'])])}</section>`:'';
 const personal=o.order_source==='personal_wallet'?`<section class="detail-block"><h3>صاحبة الطلب الشخصي</h3>${dl([['الاسم',E((full||o).buyer_name||'—')],['الدور',E(ROLE[(full||o).buyer_role]||'')],['الفريق',E((full||o).team||'')],['طريقة الدفع','من الرصيد المالي']])}</section>`:'';
 const returns=personalReturnHistory(full?.returns)+orderReturnHistory(full?.order_returns);
 const pay=(full||o).payment||(o.payment_method?{tsa_managed:o.tsa_managed,tsa_review:o.tsa_review,delivery_mode:o.delivery_mode,door_fee:o.door_fee,area_fee:Number(o.delivery_fee||0)-Number(o.door_fee||0),door_address:o.door_address,method:o.payment_method,status:o.payment_status,paid_at:o.paid_at,changed_at:o.payment_changed_at}:null);
 const payment=pay&&(pay.method!=='cash'||pay.delivery_mode==='door')?paymentBlock(pay):'';
 const eta=etaText((full||o).captain_eta);
 const notes=(full||o).note||(full||o).captain_note||eta?`<section class="detail-block"><h3>الملاحظات</h3>${(full||o).note?`<p class="note-pill admin wide-note">${icon('note-pencil')}<span><b>ملاحظة الطلب:</b> ${E((full||o).note)}</span></p>`:''}${(full||o).captain_note?`<p class="note-pill captain wide-note">${icon('truck')}<span><b>ملاحظة الكابتن:</b> ${E((full||o).captain_note)}</span></p>`:''}${eta?`<p class="note-pill captain wide-note">${icon('calendar-blank')}<span><b>وقت الكابتن المخطط:</b> ${E(eta)}</span></p>`:''}</section>`:'';
 const requests=full?.price_requests?.length?`<section class="detail-block"><h3>طلبات تعديل السعر</h3>${full.price_requests.map(r=>`<div class="line-item"><div><b>${M(r.old_total)} ← ${M(r.new_total)}</b><small>${E(r.reason||'')} · ${date(r.at)}</small></div>${badge(r.status==='pending'?'بانتظار القرار':r.status==='approved'?'معتمد':'مرفوض',r.status==='pending'?'amber':r.status==='approved'?'green':'red')}</div>`).join('')}</section>`:'';
 const ledger=full?.ledger?.length?`<section class="detail-block"><h3>حركات الأرصدة من هذا الطلب</h3>${full.ledger.map(l=>`<div class="line-item"><div><b>${E(l.name)}</b><small>${E(ROLE[l.role]||l.role||'')} · ${E(KIND[l.kind]||l.kind)} · ${date(l.at)}</small></div><b class="amount">${M(l.amount)}</b></div>`).join('')}</section>`:'';
 const trace=full?.trace;
 if(trace&&Array.isArray(trace.entries)){
  const STOCK={sale:'بيع',return:'مرتجع',restock:'إعادة للمخزون',adjust:'تعديل',unpack:'تفكيك',pack:'تجميع'},icons={status:'check',stock:'warehouse',ledger:'wallet',price:'note-pencil'};
  const line=e=>{
   if(e.type==='stock')return [`${Number(e.qty)<0?'خروج':'دخول'} ${N(Math.abs(e.qty))} × ${e.product||'منتج'} ${Number(e.qty)<0?'من':'إلى'} ${e.warehouse||'المستودع'}`,STOCK[e.kind]||e.kind||''];
   if(e.type==='ledger')return [`${Number(e.amount)<0?'عكس':'ربح'} ${e.person||''} (${ROLE[e.role]||e.role||''})`,`${KIND[e.kind]||e.kind}`];
   if(e.type==='price')return [e.status==='requested'?`طلب تعديل السعر ${M(e.old_total)} ← ${M(e.new_total)}`:e.status==='approved'?'اعتُمد تعديل السعر':'رُفض تعديل السعر',''];
   return [(STATUS_META[e.status]||[e.status])[0]||'تحديث',''];
  };
  const c=trace.collection||{};
  const facts=`<div class="trace-facts"><span>${icon('warehouse')} ${trace.reserved?.length?'محجوز الآن: '+E(trace.reserved.map(r=>r.product+' × '+r.qty+' في '+r.warehouse).join('، ')):'لا مخزون محجوز الآن'}</span>
   <span>${icon('credit-card')} ${c.counted?'محتسب على الكابتن '+E(c.captain||'')+' بمبلغ '+M(c.owed||0)+' · مستحقه الكلي '+M(c.captain_due||0):'لم يُحتسب على الكابتن بعد (غير مسلّم)'}</span></div>`;
  const log=`<section class="detail-block trace-block"><h3>تتبع الأثر</h3><p class="muted">كل إجراء على الطلب وأثره على المخزون والأرصدة، بالترتيب الزمني. التحصيل من الكابتن مستقل عن التسليم.</p>${facts}<ol class="trace-list">${trace.entries.map(e=>{const [title,sub]=line(e);return `<li class="trace-${e.type}"><span class="activity-dot">${icon(icons[e.type]||'check')}</span><div><b>${E(title)}</b>${e.type==='ledger'?` <b class="amount">${M(e.amount)}</b>`:''}${sub?`<small>${E(sub)}</small>`:''}${e.note?`<p>${E(e.note)}</p>`:''}<small>${date(e.at)}${e.by?' · '+E(e.by):''}</small></div></li>`;}).join('')}</ol></section>`;
  return {first,notes,returns,log,delivery:payment+exec,team:team+personal,requests,shares:full?orderShares(full,''):''};
 }
 const events=(full?full.events:x?.events);
 const log=`<section class="detail-block"><h3>سجل الطلب</h3>${events?events.map(e=>`<div class="event-row"><span class="activity-dot">${icon('check')}</span><div><b>${E((STATUS_META[e.status]||[e.status])[0]||'تحديث')}</b>${e.note?`<p>${E(e.note)}</p>`:''}<small>${date(e.at||e.created_at)}${e.by?' · '+E(e.by):''}</small></div></div>`).join('')||'<p>لا توجد أحداث مسجلة.</p>':`<p>${unread?'لم يُقرأ السجل.':'جارٍ قراءة السجل…'}</p>`}</section>`;
 return {first,notes,returns,log,delivery:payment+exec,team:team+personal,requests,shares:full?orderShares(full,ledger):''};
}

// ---- Spreadsheet export ----
const ORDER_COLUMNS=[['رقم الطلب',10],['تاريخ الإنشاء',20],['الحالة',14],['جهة الإلغاء',14],['الزبون',22],['هاتف الزبون',16],['العنوان',36],['المحافظة',14],['المنطقة',16],
 ['الكابتن',18],['هاتف الكابتن',16],['المستودع',18],['رقم الفريق',10],['الفريق',18],['كود الفريق',14],['المسوّقة',20],['هاتف المسوّقة',16],['المنتجات',44],['عدد القطع',10],
 ['قيمة المنتجات',14],['أجرة التوصيل',12],['المبلغ المطلوب',14],['ملاحظة الطلب',30],['ملاحظة الكابتن',30],['المصدر',14],['تاريخ التسليم',20],['مكرر مع الطلبات',18],['زبون دائم وموثوق',16]];
// The team deputy's share of a line is part of the supervision fixed when the order was created: shown beside it, never added.
function teamDeputyNote(i){return Number(i.team_deputy_share)?`<small class="line-split">نائبة المشرفة ${E(i.team_deputy||'')} ${N(i.team_deputy_rate)}%: ${M(i.team_deputy_share)} · صافي المشرفة ${M(i.supervisor_net_share)}</small>`:'';}
const ITEM_COLUMNS=[['رقم الطلب',10],['المنتج',28],['الكمية',10],['سعر القطعة',14],['الإجمالي',14],['سعر المنتج',14],['حصة المشرفة الإجمالية للقطعة',18],['نائبة المشرفة',20],['نسبة النائبة %',12],['حصة نائبة المشرفة للقطعة',18],['صافي المشرفة للقطعة',16],['ربح المسوّقة',14],['حصة المديرة',14],['حصة نائبة المديرة',16]];
// The cost of a piece, the last column: only once the server gives one (an account that may not read it gets none).
const COST_COLUMN=['التكلفة',12];
function styled(book,name,columns){
 const sheet=book.addWorksheet(name,{views:[{rightToLeft:true,state:'frozen',ySplit:1}]});
 sheet.columns=columns.map(([header,width])=>({header,width}));
 sheet.getRow(1).font={bold:true,color:{argb:'FFFFFFFF'}};
 sheet.getRow(1).fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF216349'}};
 return sheet;
}
// The appointment of a postponed order: two columns more, once the server sends it.
const POSTPONED_COLUMNS=[['موعد التأجيل',26],['تأكيد الموعد',14]];
export async function buildOrdersFile(Excel,data,filters,d,leaders){
 const book=new Excel.Workbook(),dated=data.orders.some(o=>o.postponed!==undefined);
 const orders=styled(book,'الطلبات',dated?[...ORDER_COLUMNS,...POSTPONED_COLUMNS]:ORDER_COLUMNS);
 for(const o of data.orders)orders.addRow([Number(o.order_no),sheetStamp(o.created_at),(STATUS_META[statusKey(o)]||[o.status])[0],CANCELLED_BY[o.cancelled_by]||'',o.customer_name,o.customer_phone||'',o.customer_address||'',o.province||'',o.area||'',
  o.captain||'',o.captain_phone||'',o.warehouse||'',o.team_no?Number(o.team_no):'',o.team||'',o.team_code||'',o.marketer||'',o.marketer_phone||'',(o.products||[]).map(p=>`${p.name} × ${p.qty}`).join('، '),Number(o.items_count||0),
  Number(o.items_total||0),Number(o.delivery_fee||0),Number(o.total||0),o.note||'',o.captain_note||'',o.order_source==='marketer_app'?'تطبيق المسوّقة':o.order_source==='personal_wallet'?'طلب شخصي من الرصيد':o.order_source==='captain_sale'?'بيع خاص للكابتن':'مباشر',sheetStamp(o.delivered_at),repeats(o).map(x=>'#'+x.order_no).join('، '),o.trusted_customer===true?'نعم':'',...dated?postponedCells(o.postponed):[]]);
 const costed=data.items.some(i=>i.cost!=null),items=styled(book,'البنود',costed?[...ITEM_COLUMNS,COST_COLUMN]:ITEM_COLUMNS);
 const n=v=>v==null?'':Number(v);
 for(const i of data.items)items.addRow([Number(i.order_no),i.product,Number(i.qty),n(i.unit_price),n(i.line_total),n(i.admin_price),n(i.supervisor_share),i.team_deputy||'',Number(i.team_deputy_share)?n(i.team_deputy_rate):'',n(i.team_deputy_share),n(i.supervisor_net_share),n(i.marketer_profit),n(i.manager_share),n(i.deputy_share),...costed?[n(i.cost)]:[]]);
 const about=styled(book,'الفلاتر',[['البند',24],['القيمة',60]]);
 about.addRow(['وقت التصدير',sheetStamp(new Date())]);about.addRow(['عدد الطلبات المطابقة',Number(data.total)]);about.addRow(['عدد الطلبات في الملف',data.orders.length]);
 if(data.truncated)about.addRow(['ملاحظة','الملف يحوي أحدث '+counted(data.orders.length,'طلب','',{after:true})+' فقط؛ يلزم تضييق الفلاتر لتصدير الباقي.']);
 if(filters.statuses?.length)about.addRow(['الحالات',filters.statuses.map(facetLabel).join('، ')]);
 for(const k of activeFilters(filters))about.addRow([LABELS[k],valueLabel(k,k==='date'?(filters.date==='custom'?[filters.from,filters.to].filter(Boolean).join(' – '):filters.date):filters[k],d,leaders)]);
 return book.xlsx.writeBuffer();
}

// ---- Spreadsheet import: one row per order line; lines sharing a reference form one order ----
export const IMPORT_COLUMNS=['مرجع الطلب','اسم الزبون','هاتف الزبون','العنوان','المحافظة','المنطقة','المنتج','الكمية','ربح المسوّقة للقطعة','موبايل المسوّقة','ملاحظة'];
export const IMPORT_LIMIT=300;
// The template needs one province, one of its areas and one product: only those cross to the Excel worker.
export function importTemplateData(d){
 const p=d.provinces?.[0],a=p&&d.areas?.find(x=>x.province_id===p.id),pr=d.products?.[0];
 return {provinces:p?[{id:p.id,name:p.name}]:[],areas:a?[{province_id:a.province_id,name:a.name}]:[],products:pr?[{name:pr.name}]:[]};
}
export async function buildImportTemplate(Excel,d){
 const book=new Excel.Workbook();
 const sheet=styled(book,'استيراد الطلبات',IMPORT_COLUMNS.map(h=>[h,h==='العنوان'?36:18]));
 const p=d.provinces[0],a=d.areas.find(x=>x.province_id===p?.id),pr=d.products[0];
 sheet.addRow(['A1','زبون مثال','0933000000','الحي، الشارع، البناء',p?.name||'دمشق',a?.name||'المنطقة',pr?.name||'اسم المنتج',2,'','','الاتصال قبل الوصول']);
 const help=styled(book,'التعليمات',[['التعليمات',100]]);
 for(const line of ['كل سطر بند واحد. الأسطر التي تحمل نفس «مرجع الطلب» تُجمع في طلب واحد.','المحافظة والمنطقة والمنتج تُكتب بالاسم كما في لوحة التحكم.',
  'يمكن ترك «موبايل المسوّقة» فارغًا لطلب مباشر من الإدارة، أو كتابة موبايلها لطلب باسمها مع «ربح المسوّقة للقطعة».','يُسعَّر كل طلب على الخادم وقت الاستيراد، ويُسند حسب المنطقة.',
  'إعادة استيراد الملف نفسه لا تكرر الطلبات المستوردة.','الحد الأقصى '+counted(IMPORT_LIMIT,'طلب')+' في الملف.'])help.addRow([line]);
 return book.xlsx.writeBuffer();
}
// A formula cell reads as its result, which may be a number.
const cellText=v=>v==null?'':typeof v==='object'?String(v.text??v.result??(v.richText?v.richText.map(r=>r.text).join(''):'')):String(v);
const norm=v=>cellText(v).replace(/\s+/g,' ').trim();
const digitsOnly=v=>norm(v).replace(/[٠-٩]/g,c=>'٠١٢٣٤٥٦٧٨٩'.indexOf(c)).replace(/[^\d+]/g,'').replace(/^\+?963/,'0');
// Read the import file into plain cells: the header row and, per non-empty sheet row, its number and the eleven
// columns as trimmed text. The Excel worker runs this off the page; only strings cross back.
export async function readImportCells(Excel,buffer){
 const book=new Excel.Workbook();await book.xlsx.load(buffer);
 const sheet=book.getWorksheet('استيراد الطلبات')||book.worksheets[0];
 if(!sheet)return {headers:null,rows:[]};
 const headers=IMPORT_COLUMNS.map((_,i)=>norm(sheet.getCell(1,i+1).value)),rows=[];
 sheet.eachRow((row,index)=>{if(index>1)rows.push([index,...IMPORT_COLUMNS.map((_,i)=>norm(row.getCell(i+1).value))]);});
 return {headers,rows};
}
// The first entry whose trimmed, lower-cased name matches, as Array.find gave, in one pass over the list.
function nameIndex(rows){const map=new Map();for(const r of rows){const k=String(r.name??'').trim().toLowerCase();if(!map.has(k))map.set(k,r);}return name=>map.get(name.toLowerCase());}
// Check the cells against the console's own data; the server prices and validates again on submit.
export function parseImportCells({headers,rows},d){
 if(!headers||IMPORT_COLUMNS.some((h,i)=>headers[i]!==h))throw Error('يلزم استخدام قالب الاستيراد من هذه اللوحة دون تغيير عناوين الأعمدة.');
 const productByName=nameIndex(d.products);
 const groups=new Map();
 for(const [index,...v] of rows){
  if(v.every(x=>!x))continue;
  const ref=v[0]||'سطر '+index;
  if(!groups.has(ref))groups.set(ref,{ref,rows:[],errors:[],lines:[]});
  const g=groups.get(ref);g.rows.push(index);
  const head=!g.customer;
  if(head){g.customer={name:v[1],phone:digitsOnly(v[2]),address:v[3],note:v[10]};g.provinceName=v[4];g.areaName=v[5];g.memberPhone=digitsOnly(v[9]);}
  const product=productByName(v[6]),qty=Number(v[7]),profit=v[8]===''?0:Number(v[8]);
  if(!product)g.errors.push('السطر '+index+': المنتج «'+v[6]+'» غير معروف');
  if(!Number.isInteger(qty)||qty<1||qty>1000)g.errors.push('السطر '+index+': الكمية عدد صحيح من 1 إلى 1000');
  if(!Number.isFinite(profit)||profit<0)g.errors.push('السطر '+index+': ربح المسوّقة رقم موجب أو صفر');
  if(product){const same=g.lines.find(l=>l.product_id===product.id);if(same)same.qty+=qty;else g.lines.push({product_id:product.id,name:product.name,qty,profit});}
 }
 const orders=[...groups.values()];
 if(!orders.length)throw Error('الملف لا يحوي طلبات.');
 if(orders.length>IMPORT_LIMIT)throw Error('الحد الأقصى '+counted(IMPORT_LIMIT,'طلب')+' في الملف الواحد؛ يلزم تقسيم الملف.');
 const provinceByName=nameIndex(d.provinces.filter(p=>p.active!==false)),areaIndex=new Map();
 const areaByName=(province,name)=>{if(!areaIndex.has(province.id))areaIndex.set(province.id,nameIndex(d.areas.filter(a=>a.province_id===province.id&&a.active!==false)));return areaIndex.get(province.id)(name);};
 for(const g of orders){
  const c=g.customer;
  if(!c.name)g.errors.push('اسم الزبون مطلوب');
  if(!/^0\d{8,12}$/.test(c.phone))g.errors.push('موبايل الزبون غير صالح');
  if(c.address.length<3)g.errors.push('العنوان مطلوب (3 أحرف على الأقل)');
  const province=provinceByName(g.provinceName);
  const area=province&&areaByName(province,g.areaName);
  if(!province)g.errors.push('المحافظة «'+g.provinceName+'» غير معروفة');else if(!area)g.errors.push('المنطقة «'+g.areaName+'» غير موجودة في '+province.name);
  g.province=province?.id;g.area=area?.id;g.areaLabel=area?area.name+' · '+province.name:'';
  if(g.memberPhone&&!/^09\d{8}$/.test(g.memberPhone))g.errors.push('موبايل المسوّقة غير صالح');
  if(!g.memberPhone)for(const l of g.lines)if(l.profit)g.errors.push('ربح المسوّقة يُكتب فقط مع موبايل المسوّقة');
 }
 return orders;
}
export async function parseImport(Excel,buffer,d){return parseImportCells(await readImportCells(Excel,buffer),d);}
// The key of an imported file is its bytes: a copy downloaded or saved again (another name, another modification time,
// or a browser that cannot read the modification time) is still the same file.
export async function importSignature(bytes){
 return [...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))].map(b=>b.toString(16).padStart(2,'0')).join('');
}
// A stable request id per order of this file, so importing the same file again never creates the order twice.
export async function importRequestId(signature,ref){
 const hash=new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(signature+'|'+ref)));
 hash[6]=(hash[6]&0x0f)|0x40;hash[8]=(hash[8]&0x3f)|0x80;
 const h=[...hash.slice(0,16)].map(b=>b.toString(16).padStart(2,'0')).join('');
 return `${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
}
// The preview shows 50 orders a page, like the console's other tables: a 300-order file laid out at once held the page
// for about 150 ms. An import in progress updates one row and the progress line, never the whole sheet.
export const IMPORT_PAGE=50;
function importStatus(o,r){
 // The submit RPCs return the new order's id, not its number.
 const status=r?.ok?badge(r.order_no?'تم #'+r.order_no:'تم','green'):r?.error?badge('تعذّر','red'):o.errors.length?badge('يحتاج تصحيح','red'):badge('جاهز','blue');
 return `${status}${o.errors.length||r?.error?`<small class="form-error">${E([...o.errors,r?.error].filter(Boolean).join(' · '))}</small>`:''}`;
}
export const importStatusCell=(state,o)=>importStatus(o,state?.results?.[o.ref]);
export function importRows(state,from=0,to=Infinity){
 const {orders=[],results={}}=state||{};
 return orders.slice(from,to).map((o,k)=>`<tr data-import-row="${from+k}"><td dir="ltr">${E(o.ref)}</td><td><b>${E(o.customer.name)}</b><small><bdi>${E(o.customer.phone)}</bdi></small></td><td>${E(o.areaLabel||o.areaName||'')}</td><td><small>${E(o.lines.map(l=>l.name+' × '+l.qty).join('، '))}</small></td><td>${o.memberPhone?`<bdi>${E(o.memberPhone)}</bdi>`:'مباشر'}</td><td data-import-state>${importStatus(o,results[o.ref])}</td></tr>`).join('');
}
export function importProgress(state){
 const {orders=[],stage='choose',progress=0,results={}}=state||{};
 if(stage==='running')return 'جارٍ الاستيراد… '+N(progress)+' من '+N(orders.filter(o=>!o.errors.length).length);
 if(stage==='done')return 'انتهى الاستيراد: '+'نجح '+N(Object.values(results).filter(r=>r.ok).length)+'، وتعذّر '+N(Object.values(results).filter(r=>r.error).length)+'.';
 return '';
}
export function importActions(state){
 const {orders=[],stage='choose'}=state||{},ready=orders.filter(o=>!o.errors.length).length;
 return stage==='done'?button('إغلاق','close'):stage!=='running'&&ready?button('استيراد '+counted(ready,'طلب','',{after:true}),'orders-import-run','','primary','arrow-up-right'):'';
}
export function importList(state){
 const {orders=[],offset=0}=state||{};
 return `<div class="table-scroll"><table class="import-table"><thead><tr><th>المرجع</th><th>الزبون</th><th>المنطقة</th><th>البنود</th><th>المسوّقة</th><th>الحالة</th></tr></thead><tbody>${importRows(state,offset,offset+IMPORT_PAGE)}</tbody></table></div>
  ${orders.length>IMPORT_PAGE?pager({total:orders.length,offset,size:IMPORT_PAGE,action:'orders-import-page',noun:'طلب',label:'صفحات المعاينة'}):''}`;
}
export function importSheet(state){
 const {orders=[],error=''}=state||{};
 const ready=orders.filter(o=>!o.errors.length),bad=orders.length-ready.length;
 return `<div class="sheet-body import-sheet">
  <p>${icon('warning-circle')} عبّئ قالب الاستيراد: كل سطر بند، والأسطر ذات المرجع نفسه طلب واحد. يُسعَّر كل طلب ويُسند على الخادم، وإعادة استيراد الملف نفسه لا تكرر الطلبات.</p>
  <div class="button-row">${button('تنزيل القالب','orders-template','','secondary','download-simple')}</div>${dropZone({id:'orders-import-file',label:'ملف Excel للاستيراد',accept:'.xlsx,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',title:'سحب ملف Excel المعبّأ إلى هنا',hint:'ملف ‎.xlsx من قالب الاستيراد',icon:'file-text'})}
  ${error?`<p class="form-error" role="alert">${E(error)}</p>`:''}
  ${orders.length?`<p>${counted(orders.length,'طلب')} في الملف · الجاهز ${N(ready.length)}${bad?` · <b class="form-error">بحاجة لتصحيح ${N(bad)}</b>`:''}</p>
  <div data-import-list>${importList(state)}</div>
  <p role="status" data-import-progress>${E(importProgress(state))}</p><div data-import-actions>${importActions(state)}</div>`:''}</div>`;
}
