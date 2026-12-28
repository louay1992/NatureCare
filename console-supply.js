// Stock holds and supply requests in the console (server: 20261202140000_order_stock_holds.sql). Orders that a
// captain's warehouse cannot serve yet, the captains' supply requests (urgent when customers' orders wait), the
// expected-availability settings, and the same signals on the home page, in the orders list and in an order.
// Read from admin_stock_attention(); null on a server without it, and then nothing here renders.
import {escapeHTML as E,number as N,shortDate,span,ago,counted} from './console-model.js';
import {icon,button,badge,empty,panelHead} from './console-views.js';
import {tasksLeft,queueMark} from './console-presentation.js';
import {onPhone,foldPanel} from './console-phone-lists.js';

// «اليوم» / «غداً» / «خلال 3 أيام» / the date, in Damascus days.
export function etaWords(v){
 if(!v)return 'غير محدد';const at=new Date(v).getTime();if(!Number.isFinite(at))return 'غير محدد';if(at<=Date.now())return 'متوقع الآن';
 const d=t=>Math.floor((t+3*36e5)/864e5),days=d(at)-d(Date.now());
 return days<=0?'متوقع اليوم':days===1?'متوقع غدًا':'متوقع '+(days<=10?'خلال '+span(days,'يوم'):shortDate(at));
}
export const REQUEST_STATUS={open:['جديد','amber'],seen:['قيد التجهيز','blue'],fulfilled:['جُهّز','green'],cancelled:['أُلغي','red']};
const valid=a=>a&&typeof a==='object'&&!Array.isArray(a)&&Array.isArray(a.requests)&&Array.isArray(a.holds)&&a.counts&&a.settings?a:null;
export const stockAttention=s=>valid(s.data?.stockAttention);
export const heldOrders=s=>new Map((stockAttention(s)?.holds||[]).map(h=>[h.order_id,h]));
const lineText=l=>`${l.name}: ${l.state==='out'?'نفد، يلزم '+N(l.short):'ينقص '+N(l.short)+' من '+N(l.needed)}`;

/** The flag in an orders-list row. */
export function holdFlag(hold){
 if(!hold)return '';
 return `<span class="flag stock-hold" title="${E('بانتظار توفر المخزون: '+hold.lines.map(lineText).join('، ')+' · '+etaWords(hold.eta))}">بانتظار المخزون</span>`;
}

/** The block inside one order. */
export function holdBlock(o,d){
 const hold=(valid(d.stockAttention)?.holds||[]).find(h=>h.order_id===o.id);
 if(!hold||!['new','assigned'].includes(o.status))return '';
 return `<section class="detail-block stock-hold-block" aria-label="بانتظار توفر المخزون"><h3>${icon('package')} بانتظار توفر المخزون ${badge(etaWords(hold.eta),'amber')}</h3>
  <ul class="hold-lines">${hold.lines.map(l=>`<li><b>${E(l.name)}</b><span>${E(l.state==='out'?'نفد من مستودع الكابتن · يلزم '+N(l.short):'ينقص '+N(l.short)+' من '+N(l.needed)+' بعد الطلبات الأسبق')}</span>${l.transfer?`<small>${icon('truck')} مناقلة #${N(l.transfer.transfer_no)} في الطريق · ${counted(l.transfer.remaining??l.incoming,'قطعة')}</small>`:`<small>${E(etaWords(l.eta))} حسب مدة التوريد</small>`}</li>`).join('')}</ul>
  <p class="info-note">${icon('shield-check')} يزول الوسم وحده حين يكفي مخزون مستودع الكابتن (استلام مناقلة، فاتورة منتجات أو تسوية جرد). يُخطَر الكابتن والمسوّقة عند اكتماله.</p></section>`;
}

function requestRow(q){
 const [label,tone]=REQUEST_STATUS[q.status]||[q.status,'gray'],open=q.status==='open'||q.status==='seen';
 const items=Array.isArray(q.items)?q.items:[],pieces=items.reduce((a,i)=>a+Number(i.qty||0),0);
 const sorted=[...items].sort((a,b)=>Number(!!b.urgent)-Number(!!a.urgent)||Number(b.held_orders||0)-Number(a.held_orders||0));
 const summary=sorted.slice(0,3).map(i=>`${i.name} × ${N(i.qty)}`).join('، ')+(items.length>3?` و${N(items.length-3)} غيرها`:'');
 const actions=open?`<span class="row-actions">${q.status==='open'?button('اطّلعت','supply-action',q.id+':seen','text','eye'):''}${button('مناقلة من الرئيسي','transfer-low',q.warehouse_id,'secondary','truck')}${button('تم التجهيز','supply-action',q.id+':fulfil','secondary','check')}${button('إلغاء الطلب','edit','supply-cancel:'+q.id,'text','x')}</span>`:'';
 return `<article class="supply-request ${q.urgent&&open?'urgent':''}" data-supply="${E(q.id)}">
  <div class="supply-head"><span class="round-icon ${q.urgent&&open?'red':open?'amber':'green'}">${icon(open?'truck':'check')}</span>
   <div class="grow"><h3>طلب توريد #${N(q.request_no)} · ${E(q.captain_name)}</h3><p>${E(q.warehouse_name)} · ${counted(items.length,'منتج')} · ${counted(pieces,'قطعة')} · ${E(ago(q.created_at))}</p></div>
   <span class="supply-badges">${q.urgent&&open?badge('العاجل '+N(q.urgent),'red'):''}${badge(label,tone)}</span></div>
  <p class="supply-summary">${E(summary)}</p>${q.note?`<p class="supply-note">${icon('note-pencil')} ${E(q.note)}</p>`:''}${q.admin_note?`<p class="supply-note admin">${E('ملاحظة الإدارة: '+q.admin_note)}</p>`:''}
  <details class="supply-details"><summary>تفاصيل المنتجات</summary><div class="table-scroll"><table><thead><tr><th>المنتج</th><th>المطلوب</th><th>المتاح</th><th>طلبات تنتظر</th><th>قطع تنتظر</th><th>الناقص</th><th>في الطريق</th></tr></thead>
   <tbody>${sorted.map(i=>`<tr class="${i.urgent?'urgent':''}"><td><b>${E(i.name)}</b>${i.urgent?badge('عاجل','red'):''}</td><td><b>${N(i.qty)}</b></td><td>${N(i.available)}</td><td>${N(i.pending_orders)}</td><td>${N(i.pending_qty)}</td><td>${i.short?`<b class="short">${N(i.short)}</b>`:'—'}</td><td>${i.incoming?N(i.incoming):'—'}</td></tr>`).join('')}</tbody></table></div></details>
  ${actions}</article>`;
}

function holdRow(h){
 return `<article class="list-row hold-row"><span class="round-icon amber">${icon('package')}</span><div class="grow"><h3>طلب <bdi dir="ltr">#${N(h.order_no)}</bdi> · ${E(h.customer_name||'')}</h3>
  <p>${E(['الكابتن '+(h.captain_name||'—'),h.marketer_name?'المسوّقة '+h.marketer_name:'',ago(h.since)].filter(Boolean).join(' · '))}</p>
  <p class="hold-lines-inline">${h.lines.map(l=>`<span class="flag ${l.state==='out'?'out':''}">${E(lineText(l))}</span>`).join('')}</p></div>
  <span class="hold-eta">${badge(etaWords(h.eta),'amber')}</span>${button('عرض الطلب','order',h.order_id,'text','arrow-left')}</article>`;
}

/** Did a captain ask for supply, or does an order wait for stock? */
export const hasSupply=s=>{const a=stockAttention(s);return !!a&&!!(a.requests.length||a.holds.length);};

/** The stock page's panel: requests first (urgent ones on top), then held orders, then the estimate settings. */
export function supplyPanel(s){
 const a=stockAttention(s);
 if(!a)return '';
 const open=a.requests.filter(q=>q.status==='open'||q.status==='seen'),closed=a.requests.filter(q=>!(q.status==='open'||q.status==='seen'));
 const tab=s.stock?.supplyTab||'requests';tasksLeft('holds',a.holds.length);
 const tabs=`<nav class="segmented compact-tabs supply-tabs" aria-label="التوريد">${[['requests','طلبات التوريد',a.counts.open_requests],['holds','طلبات بانتظار المخزون',a.counts.held_orders],['settings','تقدير التوفر','']].map(([k,l,n])=>
  `<button type="button" class="button ${tab===k?'selected':'plain'}" aria-pressed="${tab===k}" data-action="supply-tab" data-value="${k}">${E(l)}${n!==''?` <b class="tab-count">${N(n)}</b>`:''}</button>`).join('')}</nav>`;
 let body;
 if(tab==='holds')body=a.holds.length?`<div class="hold-list">${a.holds.map(holdRow).join('')}</div>`:empty('لا طلبات تنتظر مخزونًا','كل الطلبات المفتوحة يغطيها مخزون مستودعات كباتنها.','','',queueMark('holds','check-circle'));
 else if(tab==='settings')body=`<div class="supply-settings"><div class="settings-values"><span>${counted(a.settings.lead_days,'يوم','',{mark:v=>`<b>${v}</b>`})}<small>ما تراه المسوّقة عند اختيار الانتظار</small></span><span>${counted(a.settings.transit_hours,'ساعة','',{mark:v=>`<b>${v}</b>`})}<small>استلام الكابتن بعد تأكيد مسؤول الشحن</small></span></div>
  <p class="info-note">${icon('clock-counter-clockwise')} الوقت المتوقع للمسوّقة والكابتن: إن كانت مناقلة مُرسلة إلى المستودع تكفي ما ينقص، فهو وقت إرسالها + مدة الشحن؛ وإلا فبداية الانتظار + مدة التوريد. يُعاد حساب الطلبات المنتظرة فور الحفظ.</p>
  <div class="button-row wrap">${button('تعديل التقدير','edit','stock-hold-settings','primary','sliders-horizontal')}${button('كل إعدادات الانتظار','wsup-home','settings','text','arrow-left')}</div></div>`;
 else body=open.length||closed.length?`<div class="supply-list">${open.map(requestRow).join('')}${closed.length?`<details class="supply-closed"><summary>طلبات مغلقة (${N(closed.length)})</summary>${closed.map(requestRow).join('')}</details>`:''}</div>`
  :empty('لا طلبات توريد بعد','يرسلها الكابتن من تطبيقه حين ينقص مخزونه، مع الطلبات التي تنتظر كل منتج.','','','truck');
 const caption=a.counts.urgent_requests?`${counted(a.counts.urgent_requests,'طلب','عاجل',{of:'توريد'})}: طلبات زبائن تنتظر.`:'ما يطلبه الكباتن، والطلبات التي ينقصها مخزون، وكيف يُقدَّر وقت التوفر.';
 if(onPhone()){
  const state=a.counts.urgent_requests?badge('العاجل '+N(a.counts.urgent_requests),'red'):a.counts.open_requests||a.counts.held_orders?badge(N(Number(a.counts.open_requests)+Number(a.counts.held_orders)),'amber'):'<small>لا طلبات مفتوحة</small>';
  // It opens by itself when something waits, and for whoever came for it.
  return `<section class="panel supply-panel ${a.counts.urgent_requests?'has-urgent':''}" id="supply-panel">${foldPanel('supply','التوريد ونواقص الطلبات',state,`<p class="pl-fold-text">${caption}</p>${tabs}<div class="supply-body">${body}</div>`,!!(open.length||a.holds.length||s.stock?.supplyTab))}</section>`;
 }
 return `<section class="panel supply-panel ${a.counts.urgent_requests?'has-urgent':''}" id="supply-panel">${panelHead('التوريد ونواقص الطلبات',caption,a.counts.held_orders?badge(counted(a.counts.held_orders,'طلب')+' قيد الانتظار','amber'):'')}${tabs}<div class="supply-body">${body}</div></section>`;
}

// How long the oldest of the orders behind a product has waited, and how urgent that makes it.
export const ageText=v=>{if(!v)return '';const h=Math.max(0,(Date.now()-new Date(v).getTime())/36e5);return h<1?'أقل من ساعة':h<24?span(Math.floor(h),'ساعة'):span(Math.floor(h/24),'يوم');};
export const ageTone=v=>{const h=(Date.now()-new Date(v).getTime())/36e5;return h>=72?'red':h>=24?'amber':'blue';};
// «طلبات انتظار المنتجات»: a row for the shipping drafts and one for the direct pickups.
export function waitHomeItems(s){
 const groups=s.data?.waitSupply;if(!Array.isArray(groups)||!groups.length)return [];
 const out=[];
 for(const [route,label,tab] of [['shipping','مسودة مناقلة لطلبات الانتظار','shipping'],['direct','قائمة استلام في دمشق وريفها','direct']]){
  const list=groups.filter(g=>g.route===route);if(!list.length)continue;
  const oldest=list.map(g=>g.oldest).sort()[0];
  out.push({tone:ageTone(oldest)==='red'?'red':'amber',icon:route==='shipping'?'truck':'basket',title:`${N(list.length)} ${label}`,
   text:list.slice(0,3).map(g=>g.captain_name+' ('+(g.province_name||g.warehouse_name)+')').join('، '),meta:'من طلبات المسوّقات · الأقدم منذ '+ageText(oldest),label:'مراجعة',action:'wsup-home',value:tab});
 }
 return out;
}

/** Home: one row per signal, only when there is something to do. */
// The warehouses' part of «يحتاج تدخلك» on the home page.
export function supplyHomeItems(s){
 // «طلبات انتظار المنتجات» and the marketers' open availability inquiries sit with the warehouses' rows.
 const inquiries=Number(s.data?.inquiriesOpen)||0;
 const extra=[...waitHomeItems(s),inquiries>0&&{tone:'amber',icon:'chat-circle',title:`${counted(inquiries,'استعلام','',{of:'توفّر'})} بانتظار الرد`,
  text:'مسوّقات ضغطن «نبّهيني عند التوفّر» على منتج غير متاح في محافظتهن.',meta:'المسؤول: المنتجات والأصناف',label:'الرد على الاستعلامات',action:'inq-home',value:''}].filter(Boolean);
 const a=stockAttention(s);
 if(!a)return extra;
 const urgent=a.counts.urgent_requests>0;
 return [
  a.counts.open_requests>0&&{tone:urgent?'red':'amber',icon:'truck',title:`${counted(a.counts.open_requests,'طلب','',{of:'توريد'})} من الكباتن${urgent?' · العاجل '+N(a.counts.urgent_requests):''}`,
   text:a.requests.filter(q=>q.status==='open'||q.status==='seen').slice(0,3).map(q=>q.captain_name+' ('+q.warehouse_name+')').join('، '),meta:'المسؤول: المستودعات',label:'مراجعة الطلبات',action:'supply-open',value:'requests'},
  a.counts.held_orders>0&&{tone:'amber',icon:'package',title:`${counted(a.counts.held_orders,'طلب')} بانتظار توفر المخزون`,
   text:a.holds.slice(0,3).map(h=>'#'+h.order_no+' · '+h.lines.map(l=>l.name).join('، ')).join(' — '),meta:'المسؤول: المستودعات · الأقدم '+ago(a.holds[0]?.since),label:'عرض الطلبات',action:'supply-open',value:'holds'},
  ...extra
 ].filter(Boolean);
}
export const supplyHomeCount=s=>supplyHomeItems(s).length;
