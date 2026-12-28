// «حوافز التوصيل» (owner, 8 and 13 December 2026): following the delivery incentive cycles. A cycle starts when
// incentives are switched on for a captain in «إعدادات حوافز التوصيل» (console-incentive-settings.js) and lasts one
// month with the plan of that moment. The board shows each captain's latest cycle (tier, ratio, expected amount, what
// waits for review); the record holds the cycle's plan, its orders with their classification, the objections, and once
// the cycle has ended its statement: prepare → review → approve (one accrual in the captain's incentive ledger) → paid
// by deducting it from custody. Earlier cycles stay readable from the record. Shipping orders never reach any of it.
// The server owns every rule (supabase/migrations/20261213150000_incentive_cycles.sql); these screens read it and
// record decisions. Phones: a filter sheet, cards and the record full screen with its main action under the thumb.
// Desktop: visible filters, a table, and the record beside it (console-shell.js SPLIT_ROUTES).
import {recordBar} from './console-record-bar.js';
import {escapeHTML as E,number as N,money as M,date,counted,percent} from './console-model.js';
import {icon,button,badge,listHead,noRows,clearButton} from './console-views.js';
import {onPhone,phoneTools,phoneFilters,clearFilters,phoneSearch,phoneCard,phoneCards} from './console-phone-lists.js';
import {dayText} from './console-incentive-settings.js';
import {arabicError,missingFunction} from './console-errors.js';
import {working} from './console-feedback.js';

export const INCENTIVES_ROUTE='incentives';
export const INCENTIVE_PAGE=50;
export const blankIncentives=()=>({status:'',province:'',q:'',offset:0,result:null,loading:false,error:'',
 detail:null,group:'affecting',orders:null,step:null,reviewing:null,payId:null,notice:''});

export const TIERS=[['bronze','البرونزية'],['silver','الفضية'],['gold','الذهبية'],['platinum','البلاتينية']];
const TIER_TONE={bronze:'amber',silver:'gray',gold:'amber',platinum:'green'};
export const STATES={open:['الدورة جارية','blue'],ready:['بانتظار الكشف','gray'],review:['قيد المراجعة','amber'],approved:['معتمد','green'],paid:['مدفوع','green']};
// «اعتراض مفتوح» came with admin_waiting_work: an older server refuses the whole board for it, so it is offered once known.
export const STATUS_FILTERS=[['','كل الكباتن'],['open','الدورة جارية'],['qualified','بلغوا باقة'],['needs_review','تحتاج مراجعة'],['objections','اعتراض مفتوح'],['ready','بانتظار الكشف'],['review','قيد المراجعة'],['approved','معتمد'],['paid','مدفوع']];
export const CLASSES={delivered:'مسلَّم',cancel_counted:'إلغاء مؤثر',late:'معلّق متأخر',on_time:'في موعده',excluded:'مستبعد',needs_review:'يحتاج تصنيفًا'};
const GROUPS=[['affecting','المؤثرة'],['needs_review','تحتاج تصنيفًا'],['late','متأخرة'],['cancel_counted','إلغاءات'],['delivered','مسلَّمة'],['on_time','في موعدها'],['excluded','مستبعدة']];
const REASONS=['ألغاه الزبون قبل الخروج للتوصيل','موعد متفق عليه مع الزبون','خطأ في الطلب من المسوّقة','تأخر بسبب الكابتن','عنوان غير صحيح'];
const UNCLASSIFIED='غير مصنف';
const compact=()=>typeof matchMedia==='function'&&matchMedia('(max-width:760px)').matches;
const tierName=t=>t?.name||(t?.key?TIERS.find(x=>x[0]===t.key)?.[1]:'')||'';
const tierBadge=r=>r.tier?badge('الباقة '+tierName(r.tier),TIER_TONE[r.tier.key]||'gray'):badge(r.state_reason==='no_orders'?'لا طلبات محتسبة':UNCLASSIFIED,'gray');
const stateBadge=s=>{const [l,t]=STATES[s]||['—','gray'];return badge(l,t);};
const ratioText=r=>r.denominator>0?`${percent(r.ratio_display)} <small>(${N(r.delivered)} من ${N(r.denominator)})</small>`:'<small>لا توجد طلبات محتسبة</small>';
const fact=(label,value)=>`<div><dt>${E(label)}</dt><dd>${value==null||value===''?'—':value}</dd></div>`;
const cycleSpan=c=>c?`${dayText(c.starts_at)} – ${dayText(c.ends_at)}`:'';
const amountOf=r=>r.state==='open'||r.state==='ready'||r.state==='review'||!r.entitled?r.expected:r.entitled;
const payLine=r=>r.per_order>0||r.bonus>0?E(M(r.per_order,r.currency))+' للطلب'+(r.bonus>0?' + '+E(M(r.bonus,r.currency)):''):r.tier?'':UNCLASSIFIED;

// ---- The page ----
// What waits for the administration: a cycle that ended waits for its statement, the statement for its approval and then for its
// payment, beside the orders without a class and the open objections. Only what is there is named.
function decisions(t){
 const s=t.states||{},all=[[s.ready,'دورة','بانتظار الكشف'],[s.review,'كشف','بانتظار الاعتماد'],[s.approved,'كشف','بانتظار الصرف'],[t.needs_review,'طلب','بلا تصنيف'],[t.objections,'اعتراض','']].filter(([n])=>Number(n)>0);
 return {total:all.reduce((sum,[n])=>sum+Number(n),0),text:all.map(([n,noun,why])=>[counted(n,noun),why].filter(Boolean).join(' ')).join(' · ')||'لا شيء بانتظارك الآن'};
}
function hero(res){
 const t=res?.totals,tiers=t?.tiers||{},states=t?.states||{},waits=t?decisions(t):null;
 const expected=t?Object.entries(t.expected||{}).map(([c,a])=>M(a,c)).join(' + ')||M(0):'—';
 return `<section class="inc-hero" aria-live="polite">
  <article class="creq-stat main"><span>${icon('percent')}المتوقع للدورات الحالية</span><strong class="amount">${E(expected)}</strong><small>${t?`${counted(states.open||0,'دورة','جارٍ')} · ${N((states.ready||0)+(states.review||0))} بانتظار الكشف · المدفوع ${E(M(t.paid||0))}`:'جارٍ التحميل…'}</small></article>
  <article class="creq-stat"><span>${icon('star-four')}توزيع الباقات</span><div class="inc-tier-strip" role="list">${TIERS.map(([k,n])=>`<span role="listitem" class="inc-tier ${k}" title="${E(n)}"><i aria-hidden="true"></i><b>${N(tiers[k]||0)}</b><small>${E(n.replace(/^ال/,''))}</small></span>`).join('')}<span role="listitem" class="inc-tier none"><i aria-hidden="true"></i><b>${N(tiers.none||0)}</b><small>${UNCLASSIFIED}</small></span></div></article>
  <article class="creq-stat${waits?.total?' main waiting':''}"><span>${icon('warning-circle')}تحتاج قرارك</span><strong>${waits?N(waits.total):'—'}</strong><small>${waits?waits.text+(t.near_threshold?` · ${counted(t.near_threshold,'كابتن')} قرب الباقة التالية`:''):'جارٍ التحميل…'}</small></article></section>`;
}
function filters(st,res,knows){
 const provinces=[...new Map((res?.rows||[]).filter(r=>r.province_id).map(r=>[r.province_id,r.province])).entries()];
 const sel=(field,label,options,value,blank)=>`<label class="creq-filter"><span>${E(label)}</span><select data-inc-field="${field}">${blank?`<option value="">${E(blank)}</option>`:''}${options.map(([k,l])=>`<option value="${E(k)}"${k===value?' selected':''}>${E(l)}</option>`).join('')}</select></label>`;
 const fields=sel('status','الحالة',STATUS_FILTERS.filter(([k])=>k!=='objections'||knows||st.status===k),st.status)+sel('province','المحافظة',provinces,st.province,'كل المحافظات');
 const active=[st.status,st.province].filter(Boolean).length;
 if(onPhone())return phoneFilters('inc-filters',fields,{active,clear:clearFilters('inc-clear'),count:res?counted(res.total,'دورة'):''});
 return `<div class="creq-filters-inline">${fields}</div>`;
}
function cards(rows){
 return phoneCards(rows.map(r=>phoneCard({cls:'inc-card',action:'inc-open',value:r.cycle?.id,attrs:`data-inc-row="${E(r.cycle?.id)}"`,label:r.name+' · '+(r.tier?'الباقة '+tierName(r.tier):UNCLASSIFIED)+' · '+percent(r.ratio_display),
  title:r.name||'—',tag:stateBadge(r.state),lines:[{html:`${ratioText(r)} · ${E(r.tier?'الباقة '+tierName(r.tier):r.state_reason==='no_orders'?'لا طلبات محتسبة':UNCLASSIFIED)}`},
   // What waits for a decision takes the place of the dates.
   !(r.needs_review||r.objections)?`${r.state==='open'?'حتى ':'انتهت '}${dayText(r.cycle?.ends_at)}${r.province?' · '+r.province:''}`:{html:`<span class="creq-pending-tag">${icon('warning-circle')}${[r.needs_review?counted(r.needs_review,'طلب')+' بلا تصنيف':'',r.objections?counted(r.objections,'اعتراض'):''].filter(Boolean).join(' · ')}</span>`}],
  amount:E(M(amountOf(r),r.currency)),side:r.per_order>0||r.bonus>0?N(r.per_order)+' للطلب'+(r.bonus>0?' + '+N(r.bonus):''):''})),'حوافز الكباتن');
}
function table(rows){
 return `<div class="table-scroll"><table class="ops-table inc-table"><thead><tr><th>الكابتن</th><th>الدورة</th><th>النسبة</th><th>الباقة</th><th>الحافز</th><th>المبلغ</th><th>المراجعة</th><th>الحالة</th></tr></thead>
 <tbody>${rows.map(r=>`<tr data-inc-row="${E(r.cycle?.id)}">
  <td><button type="button" class="button text" data-action="inc-open" data-value="${E(r.cycle?.id)}"><b>${E(r.name||'—')}</b></button><small class="creq-kind-line">${E(r.province||'')}</small></td>
  <td><small>${E(cycleSpan(r.cycle))}</small></td>
  <td class="inc-ratio">${ratioText(r)}</td><td>${tierBadge(r)}</td>
  <td><small>${payLine(r)||'—'}</small></td>
  <td><strong class="amount">${E(M(amountOf(r),r.currency))}</strong>${r.paid?`<small>دُفع ${E(M(r.paid,r.currency))}</small>`:''}</td>
  <td>${r.needs_review||r.objections?`<span class="creq-pending-tag">${icon('warning-circle')}${N(r.needs_review||0)} · ${counted(r.objections||0,'اعتراض')}</span>`:'<small class="muted">—</small>'}</td>
  <td>${stateBadge(r.state)}</td></tr>`).join('')}</tbody></table></div>`;
}
const pager=st=>{const res=st.result,rows=res?.rows?.length||0;if(!res||res.total<=INCENTIVE_PAGE)return '';
 return `<div class="inventory-pager"><span>${N(st.offset+1)}–${N(st.offset+rows)} من ${N(res.total)}</span><div>
  <button class="button secondary" type="button" data-action="inc-page" data-value="prev"${st.offset<=0?' disabled':''}>السابق</button>
  <button class="button secondary" type="button" data-action="inc-page" data-value="next"${st.offset+rows>=res.total?' disabled':''}>التالي</button></div></div>`;};
export function incentivesPage(s){
 const st=s.incentives||blankIncentives(),res=st.result,rows=res?.rows||[],knows=s.waitingWork?.known===true;
 const status=st.error?`<div class="inventory-status" role="alert"><p>${E(st.error)}</p>${button('إعادة المحاولة','inc-refresh')}</div>`
  :st.loading&&!res?`<div class="creq-wait" role="status" aria-live="polite"><span class="creq-wait-mark">${icon('leaf')}</span><span>جارٍ حساب حوافز الكباتن…</span></div>`:'';
 const list=rows.length?(compact()?cards(rows):table(rows))+pager(st)
  :res&&!st.error?noRows({filtered:!!(st.q||st.status||st.province),clear:clearButton('inc-clear'),off:'تبدأ دورة الكابتن عند تفعيل حوافزه، وتمتد شهرًا من لحظة التفعيل.',on:button('إعدادات حوافز التوصيل','route','incentive-settings','primary','sliders-horizontal')}):'';
 return `${hero(res)}<section class="panel ops-panel inc-panel" aria-busy="${!!st.loading}">${onPhone()?`<h2 class="sr-only">دورات الحوافز</h2>${phoneTools(phoneSearch('data-inc-search',st.q,'البحث باسم الكابتن أو رقمه'),filters(st,res,knows))}`
  :`${listHead('دورات الحوافز','نسبة التسليم = المسلَّمة ÷ (المسلَّمة + الإلغاءات المؤثرة + المعلّقة المتأخرة).',button('تحديث','inc-refresh','','secondary','arrows-clockwise'))}
  <div class="toolbar creq-toolbar"><div class="creq-tools"><label class="page-search">${icon('magnifying-glass')}<input type="search" data-inc-search aria-label="البحث باسم الكابتن أو رقمه" placeholder="اسم الكابتن أو رقمه…" value="${E(st.q)}"></label>${filters(st,res,knows)}</div></div>`}
  ${status}${list}</section>`;
}

// ---- The record ----
function planBlock(d){
 const tiers=d.tiers||[],cur=d.currency,c=d.cycle||{},hit=d.tier?.key;
 const cycles=(d.cycles||[]).length>1?`<label class="field incs-cycle-pick"><span>الدورة</span><select data-inc-cycle>${d.cycles.map(x=>`<option value="${E(x.id)}"${x.id===c.id?' selected':''}>#${E(x.cycle_no)} · ${E(cycleSpan(x))} · ${E(STATES[x.state]?.[0]||'')}</option>`).join('')}</select></label>`:'';
 return `<section class="detail-block inc-plan"><h3>خطة الدورة ${c.cycle_no?`<bdi dir="ltr">#${E(c.cycle_no)}</bdi>`:''}</h3>${cycles}
  <dl class="transfer-facts">${fact('من',E(dayText(c.starts_at)))}${fact(d.state==='open'?'حتى':'انتهت',E(dayText(c.ends_at)))}${fact('مهلة التوصيل',counted(c.sla_hours,'ساعة'))}${fact('الخطة',c.plan_source==='captain'?'خطة خاصة':'الخطة العامة')}</dl>
  <div class="table-scroll"><table class="ops-table inc-plan-table"><thead><tr><th>الباقة</th><th>من نسبة</th><th>لكل طلب مسلَّم</th><th>إضافي مرة واحدة</th></tr></thead><tbody>
   <tr class="${hit?'':'hit'}"><td><span class="inc-medal none" aria-hidden="true">—</span> ${UNCLASSIFIED}</td><td>أقل من ${E(percent(tiers[0]?.min_percent))}</td><td>—</td><td>—</td></tr>
   ${tiers.map(t=>`<tr class="${t.key===hit?'hit':''}"><td><span class="inc-medal ${E(t.key)}" aria-hidden="true">${E(tierName(t).slice(2,3))}</span> ${E(tierName(t))}</td><td>${E(percent(t.min_percent))}</td><td>${E(M(t.per_order,cur))}</td><td>${t.bonus>0?E(M(t.bonus,cur)):'—'}</td></tr>`).join('')}</tbody></table></div>
  <p class="muted inc-hint">خطة الدورة ثابتة حتى نهايتها. تعديل الخطة وتفعيل دورة جديدة من ${button('إعدادات حوافز التوصيل','route','incentive-settings','text','sliders-horizontal')}</p></section>`;
}
function statementBlock(d,st){
 const s=d.statement,canPay=!!d.can_pay,c=d.cycle||{};
 if(d.state==='open')return `<section class="detail-block"><h3>كشف الدورة</h3><p class="muted">يُعدّ الكشف بعد نهاية الدورة في ${E(dayText(c.ends_at))}. الأرقام الآن تقدير.</p></section>`;
 if(!s)return `<section class="detail-block"><h3>كشف الدورة ${stateBadge('ready')}</h3><p class="muted">انتهت الدورة. أعدّ الكشف لتجميد الأرقام ومراجعتها قبل الاعتماد.</p></section>`;
 const paid=s.status==='paid',approved=s.status==='approved'||paid;
 const offset=e=>e.kind==='payout'&&(e.method==='custody'||e.reference==='خصم من العهدة');
 const entries=(s.entries||[]).map(e=>`<li class="inc-entry ${E(e.kind)}"><span>${icon(offset(e)?'wallet':e.kind==='payout'?'credit-card':'check-circle')}</span><span class="grow"><b>${e.kind==='accrual'?'قيد استحقاق':offset(e)?'خصم من العهدة':e.kind==='payout'?'دفعة':'تسوية'} #${E(e.entry_no)}</b><small>${E([e.paid_on,e.reference&&!offset(e)?'مرجع '+e.reference:'',e.actor,date(e.created_at)].filter(Boolean).join(' · '))}</small></span><b class="amount">${E(M(e.kind==='payout'?-e.amount:e.amount,e.currency))}</b></li>`).join('');
 // Paying is one console order: the whole remaining amount is deducted from what the captain owes in custody.
 const pay=st.step==='pay'?`<form id="inc-pay-form" class="inc-form inc-settle" data-statement="${E(s.id)}" novalidate>
  <p class="inc-settle-sum">${icon('wallet')}<span>يُخصم <b class="amount">${E(M(s.remaining,s.currency))}</b> من عهدة الكابتن، ويصبح الكشف «مدفوع».</span></p>
  <label class="field wide"><span>ملاحظة (اختيارية)</span><input name="note" maxlength="300"></label>
  <p class="muted inc-hint">ينقص ما على الكابتن في عهدته بالمبلغ نفسه ويصله إشعار. القيد لا يُعدّل بعد تسجيله.</p></form>`:'';
 const orders=Math.round((Number(s.amount||0)-Number(s.bonus||0))*100)/100;
 return `<section class="detail-block inc-statement"><h3>كشف الدورة <bdi dir="ltr">#${E(s.statement_no)}</bdi> ${stateBadge(s.status)}</h3>
  <dl class="transfer-facts">${fact('الباقة',s.tier?E(TIERS.find(t=>t[0]===s.tier)?.[1]||s.tier):UNCLASSIFIED)}${fact('حافز الطلبات',E(M(s.per_order,s.currency))+' للطلب = '+E(M(orders,s.currency)))}${fact('الحافز الإضافي',Number(s.bonus)>0?E(M(s.bonus,s.currency)):'—')}${fact('مبلغ الكشف',`<b class="amount">${E(M(s.amount,s.currency))}</b>`)}${fact('أُعدّ',E(date(s.prepared_at)))}${approved?fact('اعتمده',E((s.approved_by||'')+' · '+date(s.approved_at))):''}</dl>
  ${approved?`<div class="creq-balance inc-ledger" aria-label="رصيد الحافز"><div><small>المستحق</small><b class="amount">${E(M(s.entitled,s.currency))}</b></div><div><small>المدفوع</small><b class="amount">${E(M(s.paid,s.currency))}</b></div><div class="${paid?'':'over'}"><small>المتبقي</small><b class="amount">${E(M(s.remaining,s.currency))}</b></div></div>
   <p class="muted inc-hint">${paid?'صُرف الحافز بخصمه من عهدة الكابتن. أجور التوصيل وتقارير الشحن لم تتغير.':'يُصرف الحافز بخصمه من عهدة الكابتن بأمر من هنا. أجور التوصيل وتقارير الشحن لا تتغير.'}</p>`:''}
  ${s.blocking?`<p class="form-error" role="alert">${icon('warning-circle')} حالات قيد المراجعة أو اعتراضات مفتوحة تغيّر الباقة أو المبلغ؛ احسمها قبل الاعتماد.</p>`:''}
  ${entries?`<ol class="inc-entries">${entries}</ol>`:''}${pay}
  ${s.status==='approved'&&!canPay?'<small class="muted">الصرف يحتاج صلاحية الحوافز والتحصيل معًا.</small>':''}</section>`;
}
// What the statement waits for: it is prepared, then approved, then paid. An open case stops the approval (the server says so too).
function statementBar(d,st){
 const s=d.statement,id=d.cycle?.id;
 if(st.step==='pay')return recordBar({next:`<button type="submit" form="inc-pay-form" class="button primary">${icon('check')}<span>تأكيد الخصم من العهدة</span></button>`,close:button('رجوع','inc-step-cancel')}).footer;
 if(!d.tiers||d.state==='open')return recordBar().footer;
 if(!s)return recordBar({next:d.can_edit?button('إعداد الكشف للمراجعة','inc-prepare',id,'primary','file-text'):''}).footer;
 if(s.status==='review'&&d.can_edit&&st.step==='approve')return recordBar({next:`<button type="button" class="button primary inc-confirm" data-action="inc-approve" data-value="${E(s.id)}" data-fingerprint="${E(s.fingerprint)}">${icon('check')}<span>تأكيد اعتماد ${E(M(s.amount,s.currency))}</span></button>`,close:button('رجوع','inc-step-cancel')}).footer;
 if(s.status==='review'&&d.can_edit){const approve=style=>button('اعتماد الكشف','inc-approve-step',s.id,style,'check'),again=button('إعادة المعاينة','inc-prepare',id,'secondary','arrows-clockwise');
  return recordBar(s.blocking?{others:[again,approve('secondary')]}:{next:approve('primary'),others:[again]}).footer;}
 return recordBar({next:s.status==='approved'&&d.can_pay&&Number(s.remaining)>0?button('صرف الحافز من العهدة','inc-pay-step',s.id,'primary','wallet'):'',
  others:[s.status==='paid'&&d.can_edit?button('إعادة التفعيل من الإعدادات','route','incentive-settings','secondary','check-circle'):'']}).footer;
}
function ordersBlock(d,st){
 const page=st.orders,items=page?.items||[],can=!!d.can_edit&&d.state!=='approved'&&d.state!=='paid';
 const tabs=`<div class="segmented ops-tabs inc-groups" role="tablist" aria-label="مجموعات الطلبات">${GROUPS.map(([k,l])=>`<button type="button" role="tab" aria-selected="${k===st.group}" class="button secondary ${k===st.group?'selected':''}" data-action="inc-group" data-value="${k}"><span>${E(l)}</span>${k===st.group&&page?`<b class="ops-count">${N(page.total)}</b>`:''}</button>`).join('')}</div>`;
 const rows=!page?'<p class="muted">جارٍ جلب الطلبات…</p>':!items.length?'<p class="muted">لا طلبات في هذه المجموعة.</p>':items.map(i=>{
  const reviewing=st.reviewing===i.order_id;
  return `<div class="inc-order ${E(i.class)}" data-inc-order="${E(i.order_id)}"><div class="inc-order-top"><button type="button" class="button text" data-action="order" data-value="${E(i.order_id)}"><bdi dir="ltr">#${E(i.order_no)}</bdi></button>${badge(CLASSES[i.class]||i.class,i.class==='late'?'amber':i.class==='cancel_counted'?'red':i.class==='delivered'?'green':i.class==='needs_review'?'amber':'gray')}${i.reviewed?badge('صنّفته الإدارة','blue'):''}${i.objection==='open'?badge('اعتراض مفتوح','red'):''}</div>
   <small>${E([i.reason,i.area,i.due_at?'الموعد '+date(i.due_at):''].filter(Boolean).join(' · '))}</small>
   ${can&&!reviewing?button('تصنيف','inc-review',i.order_id,'text','note-pencil'):''}
   ${reviewing?`<form id="inc-review-form" class="inc-form" data-order="${E(i.order_id)}" novalidate><div class="form-grid"><label class="field"><span>التصنيف</span><select name="class">${Object.entries(CLASSES).filter(([k])=>k!=='needs_review').map(([k,l])=>`<option value="${k}"${k===i.class?' selected':''}>${E(l)}</option>`).join('')}</select></label>
    <label class="field wide"><span>السبب (يُحفظ في السجل ويصل للكابتن عند الاعتراض)</span><input name="reason" minlength="3" maxlength="300" required></label></div>
    <div class="creq-reasons" role="group" aria-label="أسباب شائعة">${REASONS.map(t=>`<button type="button" class="chip" data-action="inc-reason" data-value="${E(t)}">${E(t)}</button>`).join('')}</div>
    <div class="button-row">${button('رجوع','inc-review-cancel','','secondary')}<button type="submit" class="button primary">${icon('check')}<span>حفظ التصنيف</span></button></div></form>`:''}</div>`;}).join('');
 const more=page&&page.total>items.length?button('عرض المزيد','inc-orders-more','','secondary','plus'):'';
 return `<section class="detail-block inc-orders"><h3>طلبات الدورة</h3>${tabs}<div class="inc-order-list">${rows}</div>${more}</section>`;
}
function objectionsBlock(d){
 if(!(d.objections||[]).length)return '';
 return `<section class="detail-block"><h3>اعتراضات الكابتن (${N(d.objections.length)})</h3>${d.objections.map(o=>`<p class="note-pill ${o.status==='open'?'captain':'admin'} wide-note">${icon(o.status==='open'?'warning-circle':'check-circle')}<span><b>#${E(o.order_no)}${o.status==='open'?' · مفتوح':' · حُسم'}:</b> ${E(o.note)}${o.decision?` <small>القرار: ${E(o.decision)}</small>`:''}</span></p>`).join('')}<small class="muted">يُحسم الاعتراض بتصنيف الطلب من القائمة أعلاه.</small></section>`;
}
export function incentiveSheet(d,st={}){
 const head=`<header class="sheet-head"><div><span class="eyebrow">NATURECARE · حوافز التوصيل</span><h2 id="sheet-title" tabindex="-1">${E(d.name||'')}</h2><p>${E(cycleSpan(d.cycle))}${d.province?' · '+E(d.province):''}</p></div>${button('إغلاق','close','','icon-button','x')}</header>`;
 const summary=`<div class="inc-summary"><span class="inc-medal big ${E(d.tier?.key||'none')}" aria-hidden="true">${E(d.tier?tierName(d.tier).slice(2,3):'—')}</span><div><small>${E(STATES[d.state]?.[0]||'')}</small><strong>${d.tier?'الباقة '+E(tierName(d.tier)):d.state_reason==='no_orders'?'لا توجد طلبات محتسبة':UNCLASSIFIED+(d.target_first?' · الهدف الأول '+E(percent(d.target_first*100)):'')}</strong><span class="inc-ratio">${ratioText(d)}</span></div>
  <dl class="inc-counts">${fact('مسلَّمة',N(d.delivered))}${fact('إلغاءات مؤثرة',N(d.cancelled))}${fact('معلّقة متأخرة',N(d.late))}${fact('في موعدها',N(d.on_time))}${fact('مستبعدة',N(d.excluded))}${fact('تحتاج تصنيفًا',N(d.needs_review))}</dl>
  <dl class="inc-counts">${fact('حافز الطلب',E(M(d.per_order,d.currency)))}${fact('الحافز الإضافي',Number(d.bonus)>0?E(M(d.bonus,d.currency)):'—')}${fact(d.state==='open'?'المتوقع':'مبلغ الدورة',`<b class="amount">${E(M(d.expected,d.currency))}</b>`)}${d.next_tier&&d.needed_next?fact('للباقة التالية',counted(d.needed_next,'تسليم')+(d.next_reachable?'':' (غير متاح في هذه الدورة)')):''}</dl></div>`;
 const notice=st.notice?`<div class="creq-done approved" role="status"><span class="creq-done-mark">${icon('check-circle')}</span><div><b>${E(st.notice)}</b></div></div>`:'';
 const body=`<div class="sheet-body inc-sheet">${notice}${summary}${d.tiers?statementBlock(d,st):''}${objectionsBlock(d)}${ordersBlock(d,st)}${d.tiers?planBlock(d):'<p class="muted" role="status">جارٍ قراءة الدورة…</p>'}<div id="inc-error" class="form-error" role="alert" tabindex="-1"></div></div>`;
 return head+body+statementBar(d,st);
}

// ---- Controller ----
export function incentivesController(ctx){
 const {state,backend}=ctx;let read=0,searchTimer=null,current=null;
 const st=()=>state.incentives;
 const paint=()=>{if(state.route!==INCENTIVES_ROUTE)return;const active=document.activeElement,typing=active?.matches?.('[data-inc-search]')?active.selectionStart:null;ctx.render();
  if(typing!=null){const input=document.querySelector('[data-inc-search]');if(input){input.focus({preventScroll:true});input.setSelectionRange(typing,typing);}}};
 async function load(){
  if(!state.user)return;
  const s=st(),mine=++read,session=ctx.session();s.loading=true;s.error='';paint();
  try{
   const r=await backend.rpc('admin_incentive_board',{p_province:s.province||null,p_status:s.status||null,p_query:s.q||null,p_limit:INCENTIVE_PAGE,p_offset:s.offset});
   if(!r||!Array.isArray(r.rows))throw Error('تعذّر قراءة الحوافز. يلزم تحديث الصفحة بعد قليل.');
   if(mine===read&&session===ctx.session())s.result=r;
  }catch(e){if(mine===read&&session===ctx.session())s.error=missingFunction(e)?'هذا القسم يحتاج تحديث الخادم.':arabicError(e,'تعذّر التحميل.');}
  finally{if(mine===read&&session===ctx.session()){s.loading=false;paint();}}
 }
 const error=m=>{const el=document.querySelector('#inc-error');if(el){el.textContent=m||'';if(m)el.focus?.();}else if(m)ctx.notify(m,{kind:'error'});};
 function show(){if(!current)return;(ctx.openRecord||ctx.openSheet)(incentiveSheet(current,st()),{kind:'incentive',id:current.cycle?.id});}
 async function loadOrders(more=false){
  const s=st(),d=current;if(!d?.cycle?.id)return;
  try{const p=await backend.rpc('admin_incentive_orders',{p_cycle:d.cycle.id,p_group:s.group,p_limit:50,p_offset:more&&s.orders?s.orders.items.length:0});
   if(current!==d)return;s.orders=more&&s.orders?{...p,items:[...s.orders.items,...p.items]}:p;show();
  }catch(e){error(e.message);}
 }
 // The board lists cycles (a captain switched on again before his payout has two): a record opens by its cycle.
 async function open(cycle,keep=false,captain=null){
  const s=st(),session=ctx.session();if(!keep){s.step=null;s.reviewing=null;s.notice='';s.orders=null;s.group='affecting';}
  const row=s.result?.rows?.find(r=>r.cycle?.id===cycle),id=captain||row?.captain_id;if(!id)return;
  if(row&&!keep){current={...row,statement:null,objections:[]};show();}
  try{const d=await backend.rpc('admin_incentive_detail',{p_captain:id,p_cycle:cycle});
   if(session!==ctx.session())return;current=d;show();if(!keep||!s.orders)void loadOrders();
  }catch(e){if(session===ctx.session())error(arabicError(e,'تعذّر قراءة الكابتن.'));}
 }
 async function act(name,args,done,control,words){
  if(ctx.isBusy())return;
  const session=ctx.session(),buttons=[...document.querySelectorAll('#sheet .sheet-footer button,#sheet .inc-statement button,#sheet form button')];
  const free=working(control,words);
  ctx.setBusy(true);buttons.forEach(b=>b.disabled=true);error('');
  try{
   if(!await ctx.verifyAccess()||session!==ctx.session())return;
   await backend.rpc(name,args);
   if(session!==ctx.session())return;
   const s=st();s.step=null;s.reviewing=null;s.notice=done;ctx.setDirty(false);ctx.setBusy(false);
   await open(current.cycle.id,true,current.captain_id);void loadOrders();ctx.notify(done);void load();
  }catch(e){if(session===ctx.session()){error(arabicError(e,'تعذّر الحفظ. يمكن إعادة المحاولة.'));buttons.forEach(b=>{if(b.isConnected)b.disabled=false;});}}
  finally{ctx.setBusy(false);free();}
 }
 async function click(a,v,el){
  const s=st();
  if(a==='inc-refresh'){void load();return;}
  if(a==='inc-page'){s.offset=Math.max(0,s.offset+(v==='next'?INCENTIVE_PAGE:-INCENTIVE_PAGE));void load();return;}
  if(a==='inc-clear'){s.status=s.province=s.q='';s.offset=0;void load();return;}
  if(a==='inc-open'){void open(v);return;}
  if(!current)return;
  if(a==='inc-group'){s.group=v;s.orders=null;s.reviewing=null;show();void loadOrders();return;}
  if(a==='inc-orders-more'){void loadOrders(true);return;}
  if(a==='inc-step-cancel'){s.step=null;ctx.setDirty(false);show();return;}
  if(a==='inc-review'){s.reviewing=v;s.notice='';show();document.querySelector('#inc-review-form [name=reason]')?.focus();return;}
  if(a==='inc-review-cancel'){s.reviewing=null;ctx.setDirty(false);show();return;}
  if(a==='inc-reason'){const t=document.querySelector('#inc-review-form [name=reason]');if(t){t.value=v;t.focus();ctx.setDirty(true);}return;}
  if(a==='inc-prepare'){void act('admin_incentive_prepare',{p_cycle:current.cycle.id},'أُعدّ الكشف للمراجعة بأرقام مجمّدة.',el,'جارٍ الإعداد…');return;}
  if(a==='inc-approve-step'){s.step='approve';s.notice='';show();document.querySelector('#sheet .inc-confirm')?.focus();return;}
  if(a==='inc-approve'){const fp=(el||document.querySelector('#sheet .inc-confirm'))?.dataset.fingerprint;void act('admin_incentive_approve',{p_statement:v,p_fingerprint:fp},'اعتُمد الكشف وسُجّل قيد الحافز في رصيد الكابتن.',el,'جارٍ الاعتماد…');return;}
  if(a==='inc-pay-step'){s.step='pay';s.payId=crypto.randomUUID();s.notice='';show();document.querySelector('#inc-pay-form [name=note]')?.focus();return;}
 }
 async function submit(form){
  const s=st(),pressed=form.querySelector('[type=submit]')||document.querySelector(`#sheet [type=submit][form="${form.id}"]`);
  if(form.id==='inc-pay-form'){
   const f=form.elements;
   await act('admin_incentive_settle',{p_id:s.payId||crypto.randomUUID(),p_statement:form.dataset.statement,p_note:f.note.value.trim()||null},'صُرف الحافز وخُصم من عهدة الكابتن.',pressed,'جارٍ الصرف…');
   return true;
  }
  if(form.id==='inc-review-form'){
   const f=form.elements;if(f.reason.value.trim().length<3){error('يلزم كتابة سبب التصنيف.');f.reason.focus();return true;}
   await act('admin_incentive_review',{p_cycle:current.cycle.id,p_order:form.dataset.order,p_class:f.class.value,p_reason:f.reason.value.trim()},'حُفظ تصنيف الطلب وأُعيد حساب النسبة.',pressed);
   return true;
  }
  return false;
 }
 document.addEventListener('change',e=>{
  const c=e.target.closest?.('[data-inc-cycle]');if(c&&current){const s=st();s.step=null;s.reviewing=null;s.notice='';s.orders=null;s.group='affecting';void open(c.value,false,current.captain_id);return;}
  const f=e.target.closest?.('[data-inc-field]');if(!f||state.route!==INCENTIVES_ROUTE)return;const s=st();s[f.dataset.incField]=f.value;s.offset=0;void load();});
 document.addEventListener('input',e=>{
  if(e.target.closest?.('#inc-pay-form,#inc-review-form'))ctx.setDirty(true);
  const q=e.target.closest?.('[data-inc-search]');if(!q||state.route!==INCENTIVES_ROUTE)return;
  clearTimeout(searchTimer);searchTimer=setTimeout(()=>{const s=st();if(s.q===q.value.trim())return;s.q=q.value.trim();s.offset=0;void load();},300);
 });
 document.addEventListener('click',e=>{const tr=e.target.closest?.('tr[data-inc-row]');if(!tr||e.target.closest('button,a,input,select'))return;if(getSelection()?.toString())return;void open(tr.dataset.incRow);});
 return {load,click,submit,reset:()=>{current=null;}};
}
