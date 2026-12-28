// The home page leads to action. «يحتاج تدخلك» is one list, the most urgent first: what needs the administration,
// with the count or amount, how long it has waited and who acts; the whole row opens exactly those records with the
// same filter. Today against yesterday at the same hour leads the page; on a wide page the list stands beside the chart
// of the orders, on the first screen, and on a phone between the two. One chart answers one question: the line is the
// movement of the orders, the ring their distribution, the bars the captains' cash.
// Each source paints its own rows (the captain and peer modules into their slots); syncAttention then counts the rows,
// orders the groups by urgency and shows the empty state. A source that cannot be read is named once, at the top.
import {escapeHTML as E,number as N,money as M,date,orderState,attention,areaReady,dateTime,counted,span,ago} from './console-model.js';
import {tasksLeft,queueMark} from './console-presentation.js';
import {icon,button,badge,empty,emptyMark,readError,panelHead,listHead,attentionRow,noRows,clearButton} from './console-views.js';
import {opsHomePanel,opsHomeItems} from './console-captain-ops.js';
import {requestsHomeItem,requestsHomePanel} from './console-captain-requests.js';
import {peerHomePanel,peerHomeItems} from './console-peer-transfers.js';
import {trendsPanel,todayPanels} from './console-charts.js';
import {supplyHomeItems} from './console-supply.js';
import {contact} from './console-contact.js';
import {onPhone,phoneTools,phoneFilters,clearFilters,phoneSearch,phoneCard,phoneCards} from './console-phone-lists.js';
import {PRODUCT_FIELDS} from './console-catalogue.js';
import {resultOf} from './console-results.js';

const until=v=>{if(!v)return '';const h=(new Date(v).getTime()-Date.now())/36e5;return 'خلال '+(h<24?span(Math.max(1,Math.ceil(h)),'ساعة'):span(Math.ceil(h/24),'يوم'));};
// Three names say which ones; the rest are counted, and the row opens the whole list (finding 48). One name more than
// three is written, since a name is shorter than counting it.
const NAMES=3;
const someNames=x=>{const all=String(x.names||'').split('، ').filter(Boolean),shown=all.slice(0,all.length===NAMES+1?all.length:NAMES),more=Math.max(Number(x.count)||0,all.length)-shown.length;
 return shown.join('، ')+(shown.length&&more>0?` و${N(more)} غيرها`:'');};
export const ATTENTION={
 waiting:{icon:'package',owner:'التشغيل',action:'عرض الطلبات',title:x=>`${counted(x.count,'طلب')} بلا كابتن`,text:()=>'لا كابتن فعّال لمنطقته أو لم يُسند بعد.'},
 stale:{icon:'clock-counter-clockwise',owner:'التشغيل',action:'عرض الطلبات المتأخرة',title:x=>counted(x.count,'طلب','متأخر'),text:()=>'مفتوح ولم تتغير حالته منذ أكثر من 24 ساعة.'},
 pricing:{icon:'wallet',owner:'التشغيل',action:'مراجعة الطلبات',title:x=>`${counted(x.count,'طلب','',{of:'تعديل سعر'})} بانتظار القرار`,text:x=>x.amount?`فرق مطلوب ${M(x.amount)} من الكباتن.`:'طلبها الكابتن على فاتورة مفتوحة.'},
 withdrawals:{icon:'wallet',owner:'المالية',action:'مراجعة طلبات القبض',title:x=>`${counted(x.count,'طلب','',{of:'قبض'})} بانتظار القرار`,text:x=>`بقيمة ${M(x.amount||0)}، محجوزة من أرصدة أصحابها.`},
 negative:{icon:'warning-circle',owner:'المالية',action:'عرض الأرصدة السالبة',title:x=>counted(x.count,'رصيد','سالب'),text:x=>`مجموعها ${M(x.amount||0)}؛ تغطيها الأرباح اللاحقة.`},
 low_stock:{icon:'warehouse',owner:'المستودعات',action:'عرض المنتجات',title:x=>`${counted(x.count,'منتج','منشور')} بمخزون منخفض`,text:someNames},
 not_ready:{icon:'leaf',owner:'المنتجات والأصناف',action:'إصلاح المنتجات',title:x=>`${counted(x.count,'منتج','منشور')} مع نواقص`,text:someNames},
 memberships:{icon:'users-three',owner:'مشرفات الفرق',action:'عرض الطلبات',title:x=>`${counted(x.count,'طلب','',{of:'انضمام'})} بانتظار المشرفة`,text:()=>'الموافقة من حساب المشرفة؛ للمتابعة الإدارية.'},
 captain_due:{icon:'credit-card',owner:'المالية',action:'كشف الكباتن',title:x=>`${M(x.amount||0)} مستحقة على ${counted(x.count,'كابتن','',{after:true})}`,text:()=>'تحصيل الكباتن مستقل عن التسليم.'},
 order_edits:{icon:'package',owner:'المسوّقة ومشرفتها',action:'عرض الطلبات',title:x=>`${counted(x.count,'طلب')} بانتظار تسعير المسوّقة لمنتجات مضافة`,text:()=>'أضافها الكابتن ولا ربح محفوظًا لها. وصل إشعار للمسوّقة وتراها مشرفتها؛ يمكنك الاعتماد نيابة عنها دون ربح أو الرفض.'},
 campaigns_ending:{icon:'star-four',owner:'المنتجات والأصناف',action:'عرض المجموعات',title:x=>`${counted(x.count,'حملة')} ${x.count===2?'تنتهيان':'تنتهي'} ${until(x.oldest)}`,text:someNames}
};
// The supervisor app's items (admin_leadership_summary) are read by the console itself, beside the server's list.
const LOCAL_ONLY=new Set(['gaps','limits','coverage','supervisor-escalations','supervisor-applications','team-requests','full-teams']);
// Earlier work comes first within a priority. Keep source order when the age is unknown.
const RANK={red:0,amber:1,blue:2};
const rank=tone=>RANK[tone]??3;
const waitingSince = x => x.id==='campaigns_ending' ? NaN : Date.parse(x.oldest || '');
const byUrgency=list=>list.map((x,i)=>[x,i]).sort(([a,i],[b,j])=>
 rank(a.tone)-rank(b.tone)||(Number.isFinite(waitingSince(a))?waitingSince(a):Infinity)-
 (Number.isFinite(waitingSince(b))?waitingSince(b):Infinity)||i-j).map(([x])=>x);
// Server items when available, plus configuration gaps the console sees itself; the console's own list otherwise.
export function attentionItems(s){
 const server=s.attention&&Array.isArray(s.attention.items)?s.attention.items:null,local=attention(s.data);
 if(!server)return local.map(x=>({...x,local:true}));
 return [...server.filter(x=>ATTENTION[x.id]).map(x=>({...x,server:true})),...local.filter(x=>LOCAL_ONLY.has(x.id)).map(x=>({...x,local:true}))];
}
// Every row the list shows, from every source, so the menu badge always equals the rows on the page.
export function attentionCount(s){
 if(!s.loaded)return 0;
 return attentionItems(s).length+Number(Boolean(s.pendingInvoices?.total))+supplyHomeItems(s).length+opsHomeItems(s.captainOps?.summary).length+Number(Boolean(requestsHomeItem(s.captainRequests?.summary)))+peerHomeItems(s.peerTransfers?.summary).length;
}
function editRows(x){
 return `<div class="attention-subrows">${(x.rows||[]).map(r=>`<div class="list-row" data-sub-row="${E(r.id)}"><div class="grow"><h3>طلب <bdi dir="ltr">#${E(r.order_no)}</bdi> · ${E(r.items||'')}</h3><p>${[E('الكابتن '+r.captain),E('المسوّقة '+r.marketer)+' '+contact(r.marketer_phone,'المسوّقة '+r.marketer),r.supervisor?E('المشرفة '+r.supervisor):''].filter(Boolean).join(' · ')} · ${E(ago(r.created_at))}</p></div>${button('عرض الطلب','order',r.order_id,'text')}${button('اعتماد دون ربح','order-edit-decide',r.id+':approve','secondary')}${button('رفض','order-edit-decide',r.id+':reject','secondary')}</div>`).join('')}</div>`;
}
function row(x){
 if(x.local)return attentionRow({tone:x.tone,icon:x.icon,title:x.title,text:x.description,action:'attention',value:x.id,label:x.label});
 const m=ATTENTION[x.id],key='attention-open:'+x.id,meta=['المسؤول: '+m.owner,x.oldest&&x.id!=='campaigns_ending'?'الأقدم '+ago(x.oldest):''].filter(Boolean).join(' · ');
 const base={key,tone:x.tone,icon:m.icon,title:m.title(x),text:m.text(x),meta};
 // Rows with their own decisions keep them; the row itself is then not a link.
 if(x.id==='order_edits')return attentionRow({...base,extra:editRows(x)});
 if(x.id==='low_stock')return attentionRow({...base,actions:`<span class="attention-actions">${button('مناقلة للمنخفض','transfer-low','','secondary','truck')}${button(m.action,'attention-open',x.id,'secondary','arrow-left')}</span>`});
 return attentionRow({...base,action:'attention-open',value:x.id,label:m.action});
}
export const PENDING_INVOICE_PAGE_SIZE=3;
// Captains' own invoices: one row with the invoices under it, each opened for review; paged three at a time.
function pendingInvoicesPanel(pending){
 if(!pending?.total)return '';
 const rows=(pending.rows||[]).map(invoice=>`<div class="list-row" data-sub-row="${E(invoice.id)}"><div class="grow"><h3>فاتورة ذاتية <bdi dir="ltr">#${E(invoice.invoice_no)}</bdi></h3><p>${E(invoice.submitter_name)} · ${E(invoice.warehouse_name)} · ${E(ago(invoice.created_at))}</p></div>${button('مراجعة الفاتورة','invoice-view',invoice.id,'secondary')}</div>`).join('');
 const offset=pending.offset||0;
 const pager=pending.total>PENDING_INVOICE_PAGE_SIZE?`<div class="inventory-pager"><span>${N(offset+1)}–${N(Math.min(offset+PENDING_INVOICE_PAGE_SIZE,pending.total))} من ${N(pending.total)}</span><div>
  <button type="button" class="button secondary" data-action="invoice-review-page" data-value="previous"${offset<=0?' disabled':''}>السابق</button>
  <button type="button" class="button secondary" data-action="invoice-review-page" data-value="next"${offset+PENDING_INVOICE_PAGE_SIZE>=pending.total?' disabled':''}>التالي</button></div></div>`:'';
 return attentionRow({tone:'amber',icon:'list',title:counted(pending.total,'فاتورة','ذاتي')+' بانتظار اعتمادك',text:'أرسلها الكباتن لمستودعاتهم؛ لا يتغير المخزون قبل الاعتماد.',meta:'المسؤول: المستودعات',region:'بحاجة لاعتمادك',key:'pending-invoices',
  extra:`<div class="attention-subrows">${rows}</div>${pager}`});
}
export function paintPendingInvoices(pending){
 const slot=document.querySelector('[data-pending-invoices-slot]'),active=document.activeElement;
 if(!slot)return;
 const pager=slot.contains(active)&&active.dataset.action==='invoice-review-page'?active.dataset.value:null;
 slot.innerHTML=pendingInvoicesPanel(pending);
 if(pager){
  const buttons=[...slot.querySelectorAll('button[data-action="invoice-review-page"]:not(:disabled)')];
  (buttons.find(b=>b.dataset.value===pager)||buttons[0]||slot.querySelector('button'))?.focus({preventScroll:true});
 }
 syncAttention();
}
// Count the rows on the page, show the empty state, and put the most urgent group first. Groups are not moved while
// focus is inside the list, so a keyboard user never loses their place, nor by a change that came by itself (still). A
// row that no longer waits is not counted while it stays (console-home-live.js).
export const WAITING_ROWS='.attention-group>.attention-row:not(.live-gone)';
export function syncAttention(s,{still=false}={}){
 const list=document.querySelector('[data-attention-list]');if(!list)return;
 const rows=list.querySelectorAll(WAITING_ROWS),loaded=list.dataset.loaded==='true'||Boolean(s?.loaded);
 const count=document.querySelector('[data-attention-count]');
 if(count){count.textContent=loaded?counted(rows.length,'بند'):'…';count.className='badge '+(!loaded?'gray':rows.length?'amber':'green');}
 const shortcut=document.querySelector('[data-overview-count]');
 if(shortcut)shortcut.textContent=loaded?N(rows.length):'…';
 const over=list.querySelector('.attention-empty'),any=!!list.querySelector('.attention-group>.attention-row'),mark=over?.querySelector('.empty-icon');
 over?.toggleAttribute('hidden',!loaded||any);
 // The last of them is done: the flower opens once (queueMark). What is recounted meanwhile does not start it again.
 if(loaded){tasksLeft('home',any?1:0);if(any)list.dataset.result=counted(rows.length,'بند');else delete list.dataset.result;}
 if(loaded&&!any&&mark&&!mark.querySelector('.nc-ended'))mark.innerHTML=emptyMark(queueMark('home','check-circle'));
 const urgent=document.querySelector('[data-work-urgent]');
 if(urgent){
  const high=list.querySelectorAll(WAITING_ROWS+'.tone-red').length;
  urgent.hidden=!loaded||!high;
  urgent.querySelector('bdi').textContent=N(high);
 }
 if(still||list.contains(document.activeElement))return;
 const groups=[...list.querySelectorAll(':scope>.attention-group')];
 const score=g=>Math.min(3,...[...g.querySelectorAll(':scope>.attention-row')].map(r=>rank((r.className.match(/tone-(\w+)/)||[])[1])));
 const sorted=groups.map((g,i)=>[g,score(g),Number(g.dataset.order??i)]).sort((a,b)=>a[1]-b[1]||a[2]-b[2]).map(([g])=>g);
 if(sorted.some((g,i)=>g!==groups[i])){const end=list.querySelector('.attention-empty');for(const g of sorted)list.insertBefore(g,end);}
}
// The sources the page could not read, named once with one retry for all of them. Old numbers stay on screen. The
// note slides in only when it first appears, not on every redraw of the page.
const faultList=s=>[s.pendingInvoices?.error&&'الفواتير المعلّقة',s.peerTransfers?.summary?.status==='error'&&'تنبيهات الكباتن',s.captainOps?.summary?.error&&'متابعة الكباتن',
 s.trends?.error&&'أرقام اليوم والرسوم',s.attentionFailed&&'بنود المتابعة'].filter(Boolean);
export function homeFaults(s,enter=false){
 const failed=faultList(s);if(!failed.length)return '';
 return `<div class="home-faults${enter?' enter':''}" role="status"><span class="round-icon amber">${icon('warning-circle')}</span><p>تعذّر تحميل: ${E(failed.join('، '))}.</p><button type="button" class="button secondary" data-action="home-retry">${icon('arrows-clockwise')}<span>إعادة المحاولة</span></button></div>`;
}
export function paintHomeFaults(s){
 const slot=document.querySelector('[data-home-faults]');if(!slot)return;
 const key=faultList(s).join('|');if(slot.dataset.key===key)return;
 const focused=slot.contains(document.activeElement),was=slot.dataset.key;
 slot.dataset.key=key;slot.innerHTML=homeFaults(s,!was);
 if(focused)(slot.querySelector('button')||document.getElementById('main'))?.focus({preventScroll:true});
}
// Today and the current open queue have independent sources. Do not lose one if the other fails.
export const OPEN=['new','assigned','in_delivery','no_answer','other'],HOME_ORDERS=5;
// The open orders as the home page shows them: how many at each stage, and the latest five. They come with the dashboard;
// while the page is live the server answers the same question by itself (admin_order_directory) and its answer stands
// until the dashboard is read again. The object stays the same as long as nothing changed.
// working_orders includes the full open queue but only a capped history. Do not derive a period total from it.
const openOrders=new WeakMap();
export function homeOrders(s){
 const orders=s.data.orders;
 if(!openOrders.has(orders)){
  const open=orders.filter(o=>OPEN.includes(o.status)),count=status=>open.filter(o=>o.status===status).length;
  openOrders.set(orders,{total:open.length,offset:0,facets:{new:count('new'),waiting:open.filter(o=>o.status==='new'&&!o.captain_id).length,assigned:count('assigned'),in_delivery:count('in_delivery')},
   rows:open.filter(o=>o.id&&o.order_no!=null&&Number.isFinite(Date.parse(o.created_at))).sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at)).slice(0,HOME_ORDERS)});
 }
 return openOrders.get(orders);
}
export const setHomeOrders=(s,result)=>{openOrders.set(s.data.orders,result);};
export function todaySlot(s){
 const open=s.loaded?homeOrders(s):null;
 return todayPanels(s.trends,{icon,synced:s.trends?.at||s.synced,open:open?open.total:null,waiting:open?open.facets.waiting:null});
}

function recentOpenOrders(recent){
 if(!recent.length)return '';
 const rows=recent.map(o=>{
  const [label,tone]=orderState(o);
  const area=[o.province,o.area].filter(Boolean).join(' · ');
  const amount=o.total!=null&&o.total!==''&&Number.isFinite(Number(o.total))?M(o.total,o.currency||'ل.س'):'—';
  return `<tr data-home-order="${E(o.id)}"><th scope="row"><button class="nc-open-link" type="button" data-action="order" data-value="${E(o.id)}" aria-label="فتح الطلب رقم ${E(o.order_no)}"><bdi dir="ltr">#${E(o.order_no)}</bdi></button></th>
   <td>${E(o.customer_name||'—')}</td><td>${E(area||'—')}</td><td><bdi>${E(amount)}</bdi></td><td>${badge(label,tone)}</td><td>${E(date(o.created_at))}</td></tr>`;
 }).join('');
 return `<section class="panel nc-open-orders" aria-labelledby="nc-open-title">
  <div class="panel-head"><h2 id="nc-open-title">أحدث الطلبات المفتوحة</h2>${button('عرض الكل','home-today','open','text','arrow-left')}</div>
  <table><thead><tr><th scope="col">رقم الطلب</th><th scope="col">الزبون</th><th scope="col">المنطقة</th><th scope="col">المبلغ</th><th scope="col">الحالة</th><th scope="col">وقت الإنشاء</th></tr></thead><tbody>${rows}</tbody></table>
 </section>`;
}
function workControls() {
 return `<div class="work-controls" data-work-controls>
  <div role="group" aria-label="وضع الرئيسية">
   <button type="button" data-work-mode="management">الإدارة</button>
   <button type="button" data-work-mode="operations">التشغيل</button>
  </div>
  <button type="button" data-work-urgent hidden aria-controls="attention-title">${icon('warning-circle')} عاجل <bdi></bdi></button>
  <button type="button" data-work-toggle aria-controls="work-graphs work-split work-trends">${icon('caret-down')}<span>طيّ الرسوم</span></button>
 </div>
 <div data-work-sales role="status" hidden></div>`;
}
// The lists opened every day whatever waits in them, at the foot of what needs the administration.
function dailyTasks(s) {
 const can = route => !s.routes || s.routes.some(([id])=>route===id);
 const low = s.attention?.items?.find(x=>x.id==='low_stock');
 return `<section class="work-daily" aria-labelledby="daily-title">
  <h3 id="daily-title">مهام اليوم</h3>
  ${can('followups')?button('الطلبات المؤجلة','ops-open','followups:postponed','text','calendar-blank'):''}
  ${can('decisions')?button('طلبات القرار','ops-open','decisions:open','text','note-pencil'):''}
  ${can('stock')?(low?button('المخزون المنخفض · '+N(low.count),'attention-open','low_stock','text','warehouse'):button('فحص المخزون','route','stock','text','warehouse')):''}
 </section>`;
}

function recentActivity(s) {
 if (s.scoped || !s.loaded || (s.routes && !s.routes.some(([id])=>id==='activity'))) return '';
 // The compact, newest-first audit feed is already delivered with commerce_admin_data.
 const rows = Array.isArray(s.data.audit) ? s.data.audit.slice(0,5) : [];
 return `<section class="panel work-activity">${panelHead('آخر العمليات','',button('سجل العمليات','route','activity','text','arrow-left'))}
 ${rows.length?`<ol>${rows.map(r=>`<li><strong>${E(VERBS[r.action]||r.action)} · ${E(AUDIT_KINDS[r.entity_kind]||r.entity_kind)}</strong>
 <span>${E(r.entity_name||'—')}</span><small>${E(date(r.created_at))}</small></li>`).join('')}</ol>`:
 '<p class="padded">لا توجد عمليات حديثة لعرضها.</p>'}</section>`;
}
const skeletonRows=()=>`<div class="attention-skeleton" aria-hidden="true">${'<span></span>'.repeat(3)}</div>`;
export function homePage(s){
 const d=s.data,items=byUrgency(attentionItems(s)),supply=byUrgency(supplyHomeItems(s)),ready=d.areas.filter(a=>areaReady(a,d)).length;
 const open=homeOrders(s),stage=open.facets;
 let order=0;const group=(html,attrs='')=>`<div class="attention-group" data-order="${order++}"${attrs}>${html}</div>`;
 const list=`<div class="attention-list" data-attention-list data-loaded="${s.loaded}" aria-busy="${!s.loaded}">
  ${group(pendingInvoicesPanel(s.pendingInvoices),' data-pending-invoices-slot')}${group(opsHomePanel(s.captainOps?.summary),' data-captain-ops-slot')}${group(requestsHomePanel(s.captainRequests?.summary),' data-captain-requests-slot')}${group(peerHomePanel(s.peerTransfers?.summary),' data-peer-alerts-slot')}
  ${s.loaded?[...supply.map(attentionRow),...items.map(row)].map(r=>group(r)).join(''):skeletonRows()}
  <div class="attention-empty"${s.loaded?'':' hidden'}>${empty('لا شيء يحتاج تدخلك الآن','تظهر هنا الطلبات المتعثرة والسحوبات والأرصدة السالبة ونواقص المنتجات والمخزون عند حدوثها.','','','check-circle')}</div></div>`;
 const stages=[['جديد',stage.new,'new'],['مسند للكابتن',stage.assigned,'assigned'],['قيد التوصيل',stage.in_delivery,'in_delivery'],['متابعة أخرى',Math.max(0,open.total-stage.new-stage.assigned-stage.in_delivery),'followup']];
 const readiness=[['منتجات في التطبيق',N(d.products.filter(p=>p.app_published&&p.active&&!p.archived_at).length),'catalogue','leaf'],['فرق فعّالة',N(d.teams.filter(t=>t.active).length),'teams','users-three'],['مناطق جاهزة',`${N(ready)} / ${N(d.areas.length)}`,'coverage','map-pin']];
 return `<div class="home-workspace"><div data-home-faults data-key="${E(faultList(s).join('|'))}">${homeFaults(s)}</div>
 <div class="home-grid">
  <div class="home-today" data-today-slot>${todaySlot(s)}</div>
  ${workControls()}
  <section class="panel attention-panel action-home" aria-labelledby="attention-title"><div class="panel-head"><h2 id="attention-title" tabindex="-1">يحتاج تدخلك</h2><span class="badge ${s.loaded?'amber':'gray'}" data-attention-count>…</span></div>${list}${dailyTasks(s)}</section>
  <div class="home-main"><div id="work-graphs" data-work-graphs></div>${s.loaded?recentOpenOrders(open.rows):''}
   <section class="panel journey-panel"><div class="panel-head"><h2>الطلب في طريقه</h2><details class="info-tip"><summary aria-label="عن مراحل الطلب">${icon('info')}</summary><p>الطلبات المفتوحة حسب المرحلة؛ كل مرحلة تفتح طلباتها. الإسناد والحجز والتسليم والتحصيل مراحل مستقلة، وأثر كل إجراء في «تتبع الأثر» داخل الطلب.</p></details></div>
   ${stages.map(([l,n,k])=>`<button type="button" class="journey-step" data-action="stage" data-value="${k}"><span>${E(l)}</span><b>${N(n)}</b><span class="progress-track"><i style="transform:scaleX(${open.total?n/open.total:0})"></i></span></button>`).join('')}</section></div>
 </div>
 <div class="home-lower">
  <div id="work-split" data-work-split></div>
  <div id="work-trends" data-trends-slot>${trendsPanel(s.trends)}</div>
  ${recentActivity(s)}
  <section class="readiness" aria-label="الجاهزية"><h2>الجاهزية</h2>${readiness.map(([l,v,r,i])=>`<button type="button" class="readiness-item" data-action="home-ready" data-value="${r}">${icon(i)}<span>${E(l)}</span><b>${E(v)}</b></button>`).join('')}</section>
 </div></div>`;
}

// ---- Audit log: filtered and paged on the server ----
export const AUDIT_KINDS={delivery_provinces:'المحافظات',delivery_areas:'المناطق',product_categories:'الأصناف',product_media:'وسائط منتج',products:'المنتجات',commerce_settings:'إعدادات التجارة',
 sales_teams:'الفرق',team_product_margins:'نسب المشرفة',marketer_memberships:'العضويات',product_collections:'المجموعات التسويقية',product_collection_items:'منتجات المجموعات',product_relations:'المنتجات المرتبطة',
 order_marketer:'تغيير مسوّقة طلب',order_captain:'إعادة إسناد طلب',user_captain:'كابتن توصيل',user_marketer:'مسوّقة',user_supervisor:'مشرفة',user_manager:'مديرة مبيعات',user_deputy:'نائبة'};
// The log names a change by the column it touched; the reader sees what the field is called in the console. A column that
// has no name here yet shows as it is.
const AUDIT_FIELDS={name:'الاسم',title:'العنوان',description:'الوصف',active:'التفعيل',published:'النشر',status:'الحالة',position:'الترتيب',kind:'النوع',phone:'الموبايل',reason:'السبب',
 starts_at:'البداية',ends_at:'النهاية',image_url:'الصورة',cover_url:'الغلاف',url:'الملف',thumb_url:'الصورة المصغّرة',alt:'وصف الصورة',gallery_cover:'غلاف المعرض',role:'الدور',frames:'صور الدوران',
 captain_id:'الكابتن',membership_id:'المسوّقة',team_id:'الفريق',origin_team_id:'فريق الطلب',product_id:'المنتج',collection_id:'المجموعة',category_id:'الصنف',province_id:'المحافظة',cancelled_by:'من ألغى الطلب',
 delivery_fee:'أجرة التوصيل',officer_fee:'أجر مسؤول الشحن',fulfillment_mode:'طريقة التوصيل',shipping_company_id:'شركة الشحن',collection_tiers:'شرائح التحصيل',
 supervisor_min:'الحد الأدنى لنسبة المشرفة',supervisor_max:'الحد الأعلى لنسبة المشرفة',supervisor_price_presets:'نسب المشرفة الجاهزة',manager_rate:'نسبة مديرة المبيعات',deputy_rate:'نسبة النائبة',
 team_capacity:'سعة الفريق',team_capacity_warn:'التنبيه قبل اكتمال الفريق',withdrawal_min:'أقل مبلغ للقبض',withdrawal_fee:'رسم القبض',withdrawal_note:'ملاحظة القبض',withdrawals_enabled:'القبض',
 delivery_payment_methods:'طرق الدفع عند التوصيل',shipping_payment_methods:'طرق الدفع للشحن',shamcash_enabled:'شام كاش',door_delivery_enabled:'التوصيل لباب المنزل',door_delivery_fee:'أجرة باب المنزل',
 personal_orders_enabled:'الطلبات الشخصية',personal_offers:'عروض الطلب الشخصي',stock_lead_days:'مدة التوريد',stock_transit_hours:'مدة النقل',customer_rise_warn:'التنبيه لارتفاع السعر',
 default_margin:'نسبة المشرفة',margin:'نسبة المشرفة',pin_blocked:'منع التثبيت',join_code:'كود الانضمام',manager_id:'مديرة المبيعات',supervisor_auth_id:'المشرفة',deputy_id:'النائبة',dual_leadership:'القيادة المزدوجة',
 avatar_path:'الصورة الشخصية',decided_at:'وقت القرار',decided_by:'صاحب القرار',requested_at:'وقت الطلب'};
export const auditFields=(kind,fields)=>(fields||[]).map(f=>kind==='products'&&PRODUCT_FIELDS[f]||AUDIT_FIELDS[f]||PRODUCT_FIELDS[f]||f).join('، ');
const VERBS={INSERT:'إضافة',UPDATE:'تعديل',DELETE:'حذف'};
export const blankAudit=()=>({filters:{search:'',kind:'',action:'',from:'',to:''},offset:0,result:null,loading:false,error:''});
export function auditPage(s){
 const a=s.audit||blankAudit(),f=a.filters,res=a.result,kinds=res?.kinds||Object.keys(AUDIT_KINDS);
 const sel=(key,label,options)=>`<label class="filter-control"><span class="sr-only">${E(label)}</span><select data-audit-filter="${key}" aria-label="${E(label)}">${options.map(([v,l])=>`<option value="${E(v)}" ${v===f[key]?'selected':''}>${E(l)}</option>`).join('')}</select>${icon('caret-down')}</label>`;
 const choices=`${sel('kind','النوع',[['','كل الأنواع'],...kinds.map(k=>[k,AUDIT_KINDS[k]||k])])}${sel('action','العملية',[['','كل العمليات'],['INSERT','إضافة'],['UPDATE','تعديل'],['DELETE','إزالة']])}
  <label class="field compact"><span>من</span><input type="date" data-audit-filter="from" value="${E(f.from)}"></label><label class="field compact"><span>إلى</span><input type="date" data-audit-filter="to" value="${E(f.to)}"></label>`;
 const bar=onPhone()?phoneTools(phoneSearch('data-audit-filter="search"',f.search,'البحث في السجل باسم السجل أو المنفذ'),phoneFilters('audit-filters',choices,{active:['kind','action','from','to'].filter(k=>f[k]).length,clear:clearFilters('list-clear','audit'),count:res?counted(res.total,'سجل'):''}))
  :`<div class="toolbar"><label class="page-search">${icon('magnifying-glass')}<input type="search" data-audit-filter="search" placeholder="اسم السجل أو المنفذ…" aria-label="البحث في السجل" value="${E(f.search)}"></label><div class="toolbar-end filters">
  ${choices}
  ${a.loading?'<span class="count-label" role="status">جارٍ التحديث…</span>':''}</div></div>`;
 let body;
 if(a.error&&!res)body=readError(a.error,'audit-retry');
 else if(!res)body='<p class="padded" role="status">جارٍ تحميل السجل…</p>';
 else if(!res.rows.length)body=noRows({filtered:Object.values(f).some(Boolean),clear:clearButton('list-clear','audit'),title:'لا سجلات بعد',text:'تظهر التغييرات بعد أول عملية محفوظة.',icon:'clock-counter-clockwise'});
 else{
  const from=res.offset+1,to=res.offset+res.rows.length,total=Number(res.total);
  body=`${a.error?readError(a.error,'audit-retry'):''}${onPhone()?phoneCards(res.rows.map(r=>phoneCard({attrs:`data-audit-row="${E(r.id)}"`,title:r.name||'—',tag:`<small>${dateTime(r.at)}</small>`,
    lines:[{html:`${E(VERBS[r.action]||r.action)} · ${E(AUDIT_KINDS[r.kind]||r.kind)} · ${E(r.actor||'—')}`},r.fields?.length&&{short:'الحقول المتغيرة: '+auditFields(r.kind,r.fields)}]})),'سجل العمليات'):`<div class="table-scroll"><table class="catalogue-table audit-table"><thead><tr><th>الوقت</th><th>العملية</th><th>السجل</th><th>بواسطة</th><th>الحقول المتغيرة</th></tr></thead><tbody>${res.rows.map(r=>`<tr><td><small>${dateTime(r.at)}</small></td><td>${E(VERBS[r.action]||r.action)} · ${E(AUDIT_KINDS[r.kind]||r.kind)}</td><td><b class="clip">${E(r.name||'—')}</b></td><td>${E(r.actor||'—')}</td><td><small class="clip">${E(auditFields(r.kind,r.fields)||'—')}</small></td></tr>`).join('')}</tbody></table></div>`}
   <div class="table-caption pager"${resultOf(total,'عملية')}><span>${N(from)}–${N(to)} من ${N(total)}</span><span class="button-row">${res.offset>0?button('السابق','audit-page','prev','secondary'):''}${to<total?button('التالي','audit-page','next','secondary'):''}</span></div>`;
 }
 return `<section class="panel orders-panel">${listHead('سجل العمليات','كل تغيير في بيانات التجارة والمستخدمين والطلبات الإدارية: من نفّذه، ومتى، وما الحقول التي تغيرت. أحداث كل طلب في «تتبع الأثر» داخله.')}${bar}${body}</section>`;
}
