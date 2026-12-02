import {peerHomePanel} from './console-peer-transfers.js';
// The home page leads to action: what needs the administration now, each with the count or amount, how long it has
// waited, who acts, and a button that opens exactly those records with the same filter.
import {escapeHTML as E,number as N,money as M,attention,areaReady} from './console-model.js';
import {icon,button,badge,empty,panelHead} from './console-views.js';
import {opsHomePanel} from './console-captain-ops.js';
import {trendsPanel} from './console-charts.js';
import {supplyHomeRows,supplyHomeCount} from './console-supply.js';

const ago=v=>{if(!v)return '';const h=Math.max(0,(Date.now()-new Date(v).getTime())/36e5);return h<1?'منذ أقل من ساعة':h<24?'منذ '+N(Math.floor(h))+' ساعة':'منذ '+N(Math.floor(h/24))+' يوم';};
const until=v=>{if(!v)return '';const h=(new Date(v).getTime()-Date.now())/36e5;return h<24?'خلال '+N(Math.max(1,Math.ceil(h)))+' ساعة':'خلال '+N(Math.ceil(h/24))+' يوم';};
export const ATTENTION={
 waiting:{icon:'package',owner:'التشغيل',action:'عرض الطلبات',title:x=>`${N(x.count)} طلب بانتظار الإسناد`,text:()=>'لا كابتن فعال لمنطقته أو لم يُسند بعد.'},
 stale:{icon:'clock-counter-clockwise',owner:'التشغيل',action:'عرض الطلبات المتأخرة',title:x=>`${N(x.count)} طلب متأخر`,text:()=>'مفتوح ولم تتغير حالته منذ أكثر من 24 ساعة.'},
 pricing:{icon:'wallet',owner:'التشغيل',action:'مراجعة الطلبات',title:x=>`${N(x.count)} طلب تعديل سعر بانتظار القرار`,text:x=>x.amount?`فرق مطلوب ${M(x.amount)} من الكباتن.`:'طلبها الكابتن على فاتورة مفتوحة.'},
 withdrawals:{icon:'wallet',owner:'المالية',action:'مراجعة طلبات السحب',title:x=>`${N(x.count)} طلب سحب بانتظار القرار`,text:x=>`بقيمة ${M(x.amount||0)}، محجوزة من أرصدة أصحابها.`},
 negative:{icon:'warning-circle',owner:'المالية',action:'عرض الأرصدة السالبة',title:x=>`${N(x.count)} رصيد سالب`,text:x=>`مجموعها ${M(x.amount||0)}؛ تغطيها الأرباح اللاحقة.`},
 low_stock:{icon:'warehouse',owner:'المستودعات',action:'عرض المخزون',title:x=>`${N(x.count)} منتج منشور بمخزون منخفض`,text:x=>x.names||''},
 not_ready:{icon:'leaf',owner:'الكتالوج',action:'إصلاح المنتجات',title:x=>`${N(x.count)} منتج منشور مع نواقص`,text:x=>x.names||''},
 memberships:{icon:'users-three',owner:'مشرفات الفرق',action:'عرض الطلبات',title:x=>`${N(x.count)} طلب انضمام بانتظار المشرفة`,text:()=>'الموافقة من حساب المشرفة؛ للمتابعة الإدارية.'},
 captain_due:{icon:'credit-card',owner:'المالية',action:'كشف الكباتن',title:x=>`${M(x.amount||0)} مستحقة على ${N(x.count)} كابتن`,text:()=>'تحصيل الكباتن مستقل عن التسليم.'},
 order_edits:{icon:'package',owner:'المسوّقة ومشرفتها',action:'عرض الطلبات',title:x=>`${N(x.count)} طلب فيه منتجات بانتظار تسعير المسوّقة`,text:()=>'أضافها الكابتن ولا ربح محفوظاً لها. وصل إشعار للمسوّقة وتراها مشرفتها؛ يمكنك الاعتماد نيابة عنها دون ربح أو الرفض.'},
 campaigns_ending:{icon:'star-four',owner:'الكتالوج',action:'عرض المجموعات',title:x=>`${N(x.count)} حملة تنتهي ${until(x.oldest)}`,text:x=>x.names||''}
};
const LOCAL_ONLY=new Set(['gaps','limits','coverage']);
// Server items when available, plus configuration gaps the console sees itself; the console's own list otherwise.
export function attentionItems(s){
 const server=s.attention&&Array.isArray(s.attention.items)?s.attention.items:null,local=attention(s.data);
 if(!server)return local.map(x=>({...x,local:true}));
 return [...server.filter(x=>ATTENTION[x.id]).map(x=>({...x,server:true})),...local.filter(x=>LOCAL_ONLY.has(x.id)).map(x=>({...x,local:true}))];
}
function editRows(x){
 return `<div class="attention-subrows">${(x.rows||[]).map(r=>`<div class="list-row"><div class="grow"><h3>طلب <bdi dir="ltr">#${E(r.order_no)}</bdi> · ${E(r.items||'')}</h3><p>${E(['الكابتن '+r.captain,'المسوّقة '+r.marketer+(r.marketer_phone?' ('+r.marketer_phone+')':''),r.supervisor?'المشرفة '+r.supervisor:''].filter(Boolean).join(' · '))} · ${E(ago(r.created_at))}</p></div>${button('عرض الطلب','order',r.order_id,'text')}${button('اعتماد دون ربح','order-edit-decide',r.id+':approve','secondary')}${button('رفض','order-edit-decide',r.id+':reject','secondary')}</div>`).join('')}</div>`;
}
function row(x){
 if(x.id==='order_edits'&&x.server){const m=ATTENTION[x.id];return `<article class="attention-row tone-${x.tone}"><span class="round-icon ${x.tone}">${icon(m.icon)}</span><div class="grow"><h3>${E(m.title(x))}</h3><p>${E(m.text(x))}</p><small>${E('المسؤول: '+m.owner+(x.oldest?' · الأقدم '+ago(x.oldest):''))}</small>${editRows(x)}</div></article>`;}
 if(x.local)return `<article class="attention-row tone-${x.tone}"><span class="round-icon ${x.tone}">${icon(x.icon)}</span><div><h3>${E(x.title)}</h3><p>${E(x.description)}</p></div><button class="row-arrow" type="button" data-action="attention" data-value="${x.id}" aria-label="${E(x.label)}">${icon('arrow-left')}</button></article>`;
 const m=ATTENTION[x.id];
 return `<article class="attention-row tone-${x.tone}"><span class="round-icon ${x.tone}">${icon(m.icon)}</span><div><h3>${E(m.title(x))}</h3><p>${E(m.text(x))}</p><small>${E(['المسؤول: '+m.owner,x.oldest&&x.id!=='campaigns_ending'?'الأقدم '+ago(x.oldest):''].filter(Boolean).join(' · '))}</small></div>${x.id==='low_stock'?`<span class="attention-actions">${button('مناقلة للمنخفض','transfer-low','','secondary','truck')}${button(m.action,'attention-open',x.id,'secondary','arrow-left')}</span>`:button(m.action,'attention-open',x.id,'secondary','arrow-left')}</article>`;
}
export const PENDING_INVOICE_PAGE_SIZE=3;
const drawnInvoicePanels=new WeakMap();
function pendingInvoicesPanel(pending){
 if(!pending?.total&&!pending?.error)return '';
 const rows=(pending.rows||[]).map(invoice=>`<article class="attention-row tone-amber"><span class="round-icon amber">${icon('list')}</span>
  <div><h3>فاتورة ذاتية <bdi dir="ltr">#${E(invoice.invoice_no)}</bdi></h3><p>${E(invoice.submitter_name)} · ${E(invoice.warehouse_name)}</p><small>${E(ago(invoice.created_at))}</small></div>
  ${button('مراجعة الفاتورة','invoice-view',invoice.id,'secondary','arrow-left')}</article>`).join('');
 const offset=pending.offset||0;
 const pager=pending.total>PENDING_INVOICE_PAGE_SIZE?`<div class="inventory-pager"><span>${N(offset+1)}–${N(Math.min(offset+PENDING_INVOICE_PAGE_SIZE,pending.total))} من ${N(pending.total)}</span><div>
  <button type="button" class="button secondary" data-action="invoice-review-page" data-value="previous"${offset<=0?' disabled':''}>السابق</button>
  <button type="button" class="button secondary" data-action="invoice-review-page" data-value="next"${offset+PENDING_INVOICE_PAGE_SIZE>=pending.total?' disabled':''}>التالي</button></div></div>`:'';
 return `<section class="panel invoice-approval-panel" aria-label="بحاجة لاعتمادك">${panelHead('بحاجة لاعتمادك',pending.total?N(pending.total)+' فاتورة أرسلها الكباتن':'')}
  ${pending.error?'<p class="padded" role="status">تعذّر تحديث الفواتير المعلّقة.</p>':''}<div class="attention-list">${rows}</div>${pager}</section>`;
}
export function paintPendingInvoices(pending,force=false){
 const slot=document.querySelector('[data-pending-invoices-slot]');
 const active=document.activeElement;
 if(!slot||(!force&&slot.contains(active)))return;
 const content=pendingInvoicesPanel(pending);
 if(drawnInvoicePanels.get(slot)===content)return;
 const pager=slot.contains(active)&&active.dataset.action==='invoice-review-page'?active.dataset.value:null;
 slot.innerHTML=content;
 drawnInvoicePanels.set(slot,content);
 if(pager){
  const buttons=[...slot.querySelectorAll('button[data-action="invoice-review-page"]:not(:disabled)')];
  (buttons.find(b=>b.dataset.value===pager)||buttons[0]||slot.querySelector('button'))?.focus({preventScroll:true});
 }
}
export function homePage(s){
 const d=s.data,items=attentionItems(s),open=d.orders.filter(o=>!['delivered','cancelled','returned'].includes(o.status)),ready=d.areas.filter(a=>areaReady(a,d)).length;
 const metric=(label,value,detail,i,route)=>`<button type="button" class="metric metric-link" data-action="route" data-value="${route}"><div class="metric-top"><span>${E(label)}</span><span class="metric-icon">${icon(i)}</span></div><strong>${E(value)}</strong><small>${E(detail)}</small></button>`;
 return `<div data-pending-invoices-slot>${pendingInvoicesPanel(s.pendingInvoices)}</div><div data-peer-alerts-slot>${peerHomePanel(s.peerTransfers?.summary)}</div><div data-captain-ops-slot>${opsHomePanel(s.captainOps?.summary)}</div><section class="panel attention-panel action-home">${panelHead('يحتاج تدخلك','كل بند بعدده أو مبلغه ومنذ متى ينتظر، وزر يفتح السجلات نفسها بالفلتر.',badge(N(items.length+supplyHomeCount(s))+' بند',items.length+supplyHomeCount(s)?'amber':'green'))}
  <div class="attention-list">${supplyHomeRows(s)}${items.map(row).join('')||(supplyHomeRows(s)?'':empty('لا شيء يحتاج تدخلك الآن','تظهر هنا الطلبات المتعثرة والسحوبات والأرصدة السالبة ونواقص الكتالوج والمخزون عند حدوثها.','','','check-circle'))}</div></section>
 <section class="metrics" aria-label="ملخص العمل">${metric('طلبات مفتوحة',N(open.length),'ضمن جميع الطلبات الجارية','package','orders')}${metric('منتجات التطبيق',N(d.products.filter(p=>p.app_published&&p.active).length),`${N(d.products.length)} منتج في الكتالوج`,'leaf','catalogue')}${metric('فرق المبيعات',N(d.teams.filter(t=>t.active).length),`${N(d.memberships.filter(m=>m.status==='approved').length)} عضوية معتمدة`,'users-three','teams')}${metric('مناطق جاهزة',`${N(ready)} / ${N(d.areas.length)}`,`${N(d.provinces.length)} محافظة مسجلة`,'map-pin','coverage')}</section>
 <div data-trends-slot>${trendsPanel(s.trends)}</div>
 <section class="panel journey-panel">${panelHead('الطلب في طريقه','توزيع الطلبات المفتوحة؛ كل مرحلة تفتح طلباتها.')}${[['جديد / بانتظار الإسناد',open.filter(o=>o.status==='new').length,'new'],['مسند للكابتن',open.filter(o=>o.status==='assigned').length,'assigned'],['قيد التوصيل',open.filter(o=>o.status==='in_delivery').length,'in_delivery'],['متابعة أخرى',open.filter(o=>!['new','assigned','in_delivery'].includes(o.status)).length,'followup']].map(([l,n,k])=>`<button type="button" class="journey-step" data-action="stage" data-value="${k}"><span>${E(l)}</span><b>${N(n)}</b><span class="progress-track"><i style="transform:scaleX(${open.length?n/open.length:0})"></i></span></button>`).join('')}<div class="info-note">${icon('shield-check')} الإسناد والحجز والتسليم والتحصيل مراحل مستقلة؛ أثر كل إجراء في «تتبع الأثر» داخل الطلب.</div></section>`;
}

// ---- Audit log: filtered and paged on the server ----
export const AUDIT_KINDS={delivery_provinces:'المحافظات',delivery_areas:'المناطق',product_categories:'الأصناف',product_media:'وسائط منتج',products:'المنتجات',commerce_settings:'إعدادات التجارة',
 sales_teams:'الفرق',team_product_margins:'نسب المشرفة',marketer_memberships:'العضويات',product_collections:'المجموعات التسويقية',product_collection_items:'منتجات المجموعات',product_relations:'المنتجات المرتبطة',
 order_marketer:'تغيير مسوّقة طلب',order_captain:'إعادة إسناد طلب',user_captain:'كابتن توصيل',user_marketer:'مسوّقة',user_supervisor:'مشرفة',user_manager:'مديرة مبيعات',user_deputy:'نائبة'};
const VERBS={INSERT:'إضافة',UPDATE:'تعديل',DELETE:'إزالة'};
export const blankAudit=()=>({filters:{search:'',kind:'',action:'',from:'',to:''},offset:0,result:null,loading:false,error:''});
export function auditPage(s){
 const a=s.audit||blankAudit(),f=a.filters,res=a.result,kinds=res?.kinds||Object.keys(AUDIT_KINDS);
 const sel=(key,label,options)=>`<label class="filter-control"><span class="sr-only">${E(label)}</span><select data-audit-filter="${key}" aria-label="${E(label)}">${options.map(([v,l])=>`<option value="${E(v)}" ${v===f[key]?'selected':''}>${E(l)}</option>`).join('')}</select>${icon('caret-down')}</label>`;
 const bar=`<div class="toolbar"><label class="page-search">${icon('magnifying-glass')}<input type="search" data-audit-filter="search" placeholder="اسم السجل أو المنفذ…" aria-label="ابحث في السجل" value="${E(f.search)}"></label><div class="toolbar-end filters">
  ${sel('kind','النوع',[['','كل الأنواع'],...kinds.map(k=>[k,AUDIT_KINDS[k]||k])])}${sel('action','العملية',[['','كل العمليات'],['INSERT','إضافة'],['UPDATE','تعديل'],['DELETE','إزالة']])}
  <label class="field compact"><span>من</span><input type="date" data-audit-filter="from" value="${E(f.from)}"></label><label class="field compact"><span>إلى</span><input type="date" data-audit-filter="to" value="${E(f.to)}"></label>
  ${a.loading?'<span class="count-label" role="status">جارٍ التحديث…</span>':''}</div></div>`;
 let body;
 if(a.error&&!res)body=`<p class="form-error padded" role="alert">${E(a.error)}</p>`;
 else if(!res)body='<p class="padded" role="status">جارٍ تحميل السجل…</p>';
 else if(!res.rows.length)body=empty('لا توجد حركات مطابقة','غيّر الفلاتر.','','','clock-counter-clockwise');
 else{
  const from=res.offset+1,to=res.offset+res.rows.length,total=Number(res.total);
  body=`<div class="table-scroll"><table class="catalogue-table audit-table"><thead><tr><th>الوقت</th><th>العملية</th><th>السجل</th><th>بواسطة</th><th>الحقول المتغيرة</th></tr></thead><tbody>${res.rows.map(r=>`<tr><td><small>${E(new Date(r.at).toLocaleString('ar',{timeZone:'Asia/Damascus'}))}</small></td><td>${E(VERBS[r.action]||r.action)} · ${E(AUDIT_KINDS[r.kind]||r.kind)}</td><td><b class="clip">${E(r.name||'—')}</b></td><td>${E(r.actor||'—')}</td><td><small class="clip">${E((r.fields||[]).join('، ')||'—')}</small></td></tr>`).join('')}</tbody></table></div>
   <div class="table-caption pager"><span>${N(from)}–${N(to)} من ${N(total)}</span><span class="button-row">${res.offset>0?button('السابق','audit-page','prev','secondary'):''}${to<total?button('التالي','audit-page','next','secondary'):''}</span></div>`;
 }
 return `<section class="panel orders-panel">${panelHead('سجل العمليات','كل تغيير في بيانات التجارة والمستخدمين والطلبات الإدارية: من نفّذه، ومتى، وما الحقول التي تغيرت. أحداث كل طلب في «تتبع الأثر» داخله.')}${bar}${body}</section>`;
}
