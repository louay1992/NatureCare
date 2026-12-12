// «حوافز التوصيل» (owner, 8 December 2026; reference 2.62): the monthly delivery incentive of each captain. The board
// shows the month for every captain (tier, ratio, expected amount, what waits for review); the record holds the
// captain's settings (enabled, the platinum amount per order, currency, the month it starts) with the four tiers it
// pays and its history, the orders of the month with their classification, the objections, and for a closed month the
// statement: prepare → review → approve (one separate accrual in the captain's incentive ledger) → documented payouts
// until «مدفوع». Shipping orders never reach any of it. The server owns every rule
// (supabase/migrations/20261208160000_captain_monthly_incentives.sql); these screens read it and record decisions.
// Phones: a filter sheet, cards and the record full screen with its main action under the thumb. Desktop: visible filters,
// a table, and the record beside it (console-shell.js SPLIT_ROUTES).
import {escapeHTML as E,number as N,money as M,date} from './console-model.js';
import {icon,button,badge,empty,panelHead} from './console-views.js';

export const INCENTIVES_ROUTE='incentives';
export const INCENTIVE_PAGE=50;
export const blankIncentives=()=>({month:'',status:'',province:'',q:'',offset:0,result:null,loading:false,error:'',
 detail:null,group:'affecting',orders:null,step:null,reviewing:null,payId:null,notice:''});

export const TIERS=[['bronze','البرونزية',80,0.4],['silver','الفضية',85,0.6],['gold','الذهبية',90,0.8],['platinum','البلاتينية',95,1]];
const TIER_TONE={bronze:'amber',silver:'gray',gold:'amber',platinum:'green'};
export const STATES={open:['الشهر الجاري','blue'],ready:['بانتظار الكشف','gray'],review:['قيد المراجعة','amber'],approved:['معتمد','green'],paid:['مدفوع','green']};
const STATUS_FILTERS=[['','كل الكباتن'],['qualified','بلغوا باقة'],['needs_review','تحتاج مراجعة'],['unconfigured','غير مضبوط'],['ready','بانتظار الكشف'],['review','قيد المراجعة'],['approved','معتمد'],['paid','مدفوع']];
export const CLASSES={delivered:'مسلَّم',cancel_counted:'إلغاء مؤثر',late:'معلّق متأخر',on_time:'في موعده',excluded:'مستبعد',needs_review:'يحتاج تصنيفاً'};
const GROUPS=[['affecting','المؤثرة'],['needs_review','تحتاج تصنيفاً'],['late','متأخرة'],['cancel_counted','إلغاءات'],['delivered','مسلَّمة'],['on_time','في موعدها'],['excluded','مستبعدة']];
const REASONS=['ألغاه الزبون قبل الخروج للتوصيل','موعد متفق عليه مع الزبون','خطأ في الطلب من المسوّقة','تأخر بسبب الكابتن','عنوان غير صحيح'];
const missing=e=>/could not find|PGRST202|schema cache/i.test(e?.message||'');
const compact=()=>typeof matchMedia==='function'&&matchMedia('(max-width:760px)').matches;
const MONTHS=['كانون الثاني','شباط','آذار','نيسان','أيار','حزيران','تموز','آب','أيلول','تشرين الأول','تشرين الثاني','كانون الأول'];
export const monthName=k=>{const [y,m]=String(k||'').split('-').map(Number);return y&&m?MONTHS[m-1]+' '+y:'—';};
export const percent=v=>v==null||!Number.isFinite(Number(v))?'—':(Number.isInteger(Number(v))?String(Number(v)):Number(v).toFixed(1))+'%';
const tierName=t=>t?.name||(t?.key?TIERS.find(x=>x[0]===t.key)?.[1]:'')||'';
const tierBadge=r=>r.tier?badge('الباقة '+tierName(r.tier),TIER_TONE[r.tier.key]||'gray'):badge(r.state_reason==='no_orders'?'لا طلبات محتسبة':r.state_reason==='not_configured'?'غير مضبوط':r.state_reason==='disabled'?'غير مفعّل':'دون 80%','gray');
const stateBadge=s=>{const [l,t]=STATES[s]||['—','gray'];return badge(l,t);};
const ratioText=r=>r.denominator>0?`${percent(r.ratio_display)} <small>(${N(r.delivered)} من ${N(r.denominator)})</small>`:'<small>لا توجد طلبات محتسبة</small>';
const fact=(label,value)=>`<div><dt>${E(label)}</dt><dd>${value==null||value===''?'—':value}</dd></div>`;
/** The last twelve months, newest first, as month keys (YYYY-MM-01) from the server's current month. */
export function monthOptions(current){
 const [y,m]=String(current||'').split('-').map(Number);if(!y)return [];
 return Array.from({length:12},(_,i)=>{const d=new Date(Date.UTC(y,m-1-i,1));return d.toISOString().slice(0,8)+'01';});
}
/** What each tier pays per order for a platinum amount (the server's factors: 40/60/80/100%). */
export const tierAmounts=cap=>TIERS.map(([key,name,min,f])=>({key,name,min,amount:Math.round(Number(cap||0)*f*100)/100}));
const nextMonth=k=>{const [y,m]=String(k||'').split('-').map(Number);if(!y||!m)return '';return new Date(Date.UTC(y,m,1)).toISOString().slice(0,8)+'01';};

// ---- The page ----
function hero(res){
 const t=res?.totals,tiers=t?.tiers||{};
 const expected=t?Object.entries(t.expected||{}).map(([c,a])=>M(a,c)).join(' + ')||M(0):'—';
 const open=res&&res.month===res.current_month;
 return `<section class="inc-hero" aria-live="polite">
  <article class="creq-stat main"><span>${icon('percent')}${open?'المتوقع للشهر الجاري':'حوافز الشهر'}</span><strong class="amount">${E(expected)}</strong><small>${open?'تقدير حتى الإقفال والمراجعة':'المستحق '+E(M(t?.entitled||0))+' · المدفوع '+E(M(t?.paid||0))}</small></article>
  <article class="creq-stat"><span>${icon('star-four')}توزيع الباقات</span><div class="inc-tier-strip" role="list">${TIERS.map(([k,n])=>`<span role="listitem" class="inc-tier ${k}" title="${E(n)}"><i aria-hidden="true"></i><b>${N(tiers[k]||0)}</b><small>${E(n.replace(/^ال/,''))}</small></span>`).join('')}<span role="listitem" class="inc-tier none"><i aria-hidden="true"></i><b>${N(tiers.none||0)}</b><small>دون باقة</small></span></div></article>
  <article class="creq-stat${t&&(t.needs_review||t.objections)?' main waiting':''}"><span>${icon('warning-circle')}تحتاج قرارك</span><strong>${t?N((t.needs_review||0)+(t.objections||0)):'—'}</strong><small>${t?`${N(t.needs_review||0)} تصنيف · ${N(t.objections||0)} اعتراض · ${N(t.near_threshold||0)} قريب من الباقة التالية`:'جارٍ التحميل…'}</small></article></section>`;
}
function filters(st,res){
 const months=monthOptions(res?.current_month),provinces=[...new Map((res?.rows||[]).filter(r=>r.province_id).map(r=>[r.province_id,r.province])).entries()];
 const sel=(field,label,options,value,blank)=>`<label class="creq-filter"><span>${E(label)}</span><select data-inc-field="${field}">${blank?`<option value="">${E(blank)}</option>`:''}${options.map(([k,l])=>`<option value="${E(k)}"${k===value?' selected':''}>${E(l)}</option>`).join('')}</select></label>`;
 const fields=sel('month','الشهر',months.map(k=>[k,monthName(k)]),st.month||res?.month||'')+sel('status','الحالة',STATUS_FILTERS,st.status)+sel('province','المحافظة',provinces,st.province,'كل المحافظات');
 const active=[st.status,st.province].filter(Boolean).length;
 return `<div class="creq-filters-inline">${fields}</div>
  <details class="popover end creq-filter-sheet" data-popover="inc-filters"><summary>${icon('faders')}<span>${E(monthName(st.month||res?.month))}</span>${active?`<b class="ops-count">${N(active)}</b>`:''}</summary>
   <div class="popover-panel"><div class="popover-sheet-head"><b>الشهر والتصفية</b><button type="button" class="button text" data-action="popover-close">تم</button></div>
   <div class="creq-filter-grid">${fields}</div>${active?`<div class="popover-foot">${button('مسح التصفية','inc-clear','','text','x')}</div>`:''}</div></details>`;
}
function cards(rows){
 return `<div class="record-cards inc-cards" role="list" aria-label="حوافز الكباتن">${rows.map((r,i)=>`<button type="button" role="listitem" class="record-card inc-card" style="--i:${Math.min(i,8)}" data-action="inc-open" data-value="${E(r.captain_id)}" data-inc-row="${E(r.captain_id)}" aria-label="${E(r.name+' · '+(r.tier?'الباقة '+tierName(r.tier):'دون باقة')+' · '+percent(r.ratio_display))}">
  <span class="record-card-top"><span class="record-card-title">${E(r.name||'—')}</span>${stateBadge(r.state)}</span>
  <span class="inc-card-main"><span class="inc-medal ${E(r.tier?.key||'none')}" aria-hidden="true">${E(r.tier?tierName(r.tier).slice(2,3):'—')}</span><span><b class="inc-ratio">${ratioText(r)}</b><span class="record-card-meta">${tierBadge(r)}${r.province?' · '+E(r.province):''}</span></span></span>
  ${r.needs_review||r.objections?`<span class="creq-card-reason">${icon('warning-circle')}<span>${N(r.needs_review||0)} تحتاج تصنيفاً · ${N(r.objections||0)} اعتراض</span></span>`:''}
  <span class="record-card-foot"><b class="amount">${r.enabled?E(M(r.state==='open'?r.expected:(r.entitled||r.expected),r.currency)):'—'}</b><small>${r.enabled&&r.per_order?E(M(r.per_order,r.currency))+' للطلب':r.configured?'غير مفعّل':'غير مضبوط'}</small></span>
 </button>`).join('')}</div>`;
}
function table(rows){
 return `<div class="table-scroll"><table class="ops-table inc-table"><thead><tr><th>الكابتن</th><th>النسبة</th><th>الباقة</th><th>حافز الطلب</th><th>المبلغ</th><th>المراجعة</th><th>الحالة</th></tr></thead>
 <tbody>${rows.map(r=>`<tr data-inc-row="${E(r.captain_id)}">
  <td><button type="button" class="button text" data-action="inc-open" data-value="${E(r.captain_id)}"><b>${E(r.name||'—')}</b></button><small class="creq-kind-line">${E(r.province||'')}</small></td>
  <td class="inc-ratio">${ratioText(r)}</td><td>${tierBadge(r)}</td>
  <td>${r.enabled&&r.per_order?E(M(r.per_order,r.currency)):'—'}</td>
  <td><strong class="amount">${r.enabled?E(M(r.state==='open'?r.expected:(r.entitled||r.expected),r.currency)):'—'}</strong>${r.paid?`<small>دُفع ${E(M(r.paid,r.currency))}</small>`:''}</td>
  <td>${r.needs_review||r.objections?`<span class="creq-pending-tag">${icon('warning-circle')}${N(r.needs_review||0)} · ${N(r.objections||0)} اعتراض</span>`:'<small class="muted">—</small>'}</td>
  <td>${stateBadge(r.state)}</td></tr>`).join('')}</tbody></table></div>`;
}
const pager=st=>{const res=st.result,rows=res?.rows?.length||0;if(!res||res.total<=INCENTIVE_PAGE)return '';
 return `<div class="inventory-pager"><span>${N(st.offset+1)}–${N(st.offset+rows)} من ${N(res.total)}</span><div>
  <button class="button secondary" type="button" data-action="inc-page" data-value="prev"${st.offset<=0?' disabled':''}>السابق</button>
  <button class="button secondary" type="button" data-action="inc-page" data-value="next"${st.offset+rows>=res.total?' disabled':''}>التالي</button></div></div>`;};
export function incentivesPage(s){
 const st=s.incentives||blankIncentives(),res=st.result,rows=res?.rows||[];
 const status=st.error?`<div class="inventory-status" role="alert"><p>${E(st.error)}</p>${button('إعادة المحاولة','inc-refresh')}</div>`
  :st.loading&&!res?`<div class="creq-wait" role="status" aria-live="polite"><span class="creq-wait-mark">${icon('leaf')}</span><span>جارٍ حساب حوافز الكباتن…</span></div>`:'';
 const list=rows.length?(compact()?cards(rows):table(rows))+pager(st)
  :res&&!st.error?empty(st.q||st.status||st.province?'لا كباتن مطابقون':'لا كباتن بعد','حافز التوصيل يُضبط لكل كابتن من سجله: المبلغ الأعلى لحافز الطلب وتاريخ السريان.','','','percent'):'';
 return `${hero(res)}<section class="panel ops-panel inc-panel" aria-busy="${!!st.loading}">${panelHead('حوافز '+monthName(st.month||res?.month),'نسبة التسليم = المسلَّمة ÷ (المسلَّمة + الإلغاءات المؤثرة + المعلّقة المتأخرة). طلبات الشحن خارج الحساب.',button('تحديث','inc-refresh','','secondary','arrows-clockwise'))}
  <div class="toolbar creq-toolbar"><div class="creq-tools"><label class="page-search">${icon('magnifying-glass')}<input type="search" data-inc-search aria-label="ابحث باسم الكابتن أو رقمه" placeholder="اسم الكابتن أو رقمه…" value="${E(st.q)}"></label>${filters(st,res)}</div></div>
  ${status}${list}</section>`;
}

// ---- The record ----
function settingsBlock(d,st){
 if(!d.settings)return `<section class="detail-block inc-settings"><h3>ضبط الحافز</h3><p class="muted" role="status">جارٍ قراءة الضبط…</p></section>`;
 const set=d.settings,cur=set.current,next=set.next,can=!!set.can_edit,editing=st.step==='settings';
 // The incentive starts with the month it is switched on; once on, a change waits for the next month.
 const first=!cur||cur.enabled===false;
 const from=first?set.current_month:nextMonth(set.current_month);
 const base=next||cur||{enabled:true,cap_amount:0,currency:set.currency_default};
 const preview=tierAmounts(base.cap_amount);
 const hours=s=>N(s?.sla_hours||48)+' ساعة';
 const view=`<dl class="transfer-facts">${fact('الآن',cur?(cur.enabled?E(M(cur.cap_amount,cur.currency))+' لطلب البلاتينية':'غير مفعّل'):'غير مضبوط')}${cur?fact('مهلة التوصيل',hours(cur)):''}${fact('يسري من',cur?E(monthName(cur.effective_month)):'—')}${next?fact('التعديل القادم',(next.enabled?E(M(next.cap_amount,next.currency))+' · مهلة '+hours(next):'إيقاف')+' من '+E(monthName(next.effective_month))):''}</dl>
  <div class="inc-preview" aria-label="قيمة الطلب في كل باقة">${tierAmounts(cur?.cap_amount||0).map(t=>`<span class="inc-tier ${t.key}"><i aria-hidden="true"></i><small>${E(t.name)} · ${t.min}%</small><b>${E(M(t.amount,cur?.currency||set.currency_default))}</b></span>`).join('')}</div>`;
 const form=`<form id="inc-settings-form" class="inc-form" data-captain="${E(d.captain_id)}" novalidate>
  <label class="toggle-field"><input type="checkbox" name="enabled"${base.enabled!==false?' checked':''}><span>الحافز مفعّل لهذا الكابتن</span></label>
  <div class="form-grid"><label class="field"><span>المبلغ الأعلى لحافز الطلب (البلاتينية)</span><input name="cap" inputmode="decimal" value="${E(base.cap_amount||'')}" data-inc-cap required aria-describedby="inc-error"></label>
  <label class="field"><span>العملة</span><input name="currency" value="${E(base.currency||set.currency_default||'')}" maxlength="12"></label>
  <label class="field"><span>مهلة التوصيل (ساعات)</span><input name="sla" type="number" inputmode="numeric" min="1" max="720" step="1" value="${E(base.sla_hours||48)}" required aria-describedby="inc-sla-hint"><small id="inc-sla-hint" class="muted">الطلب الذي يتجاوزها دون تسليم يُعدّ متأخراً لهذا الكابتن.</small></label>
  <label class="field"><span>يسري من</span><select name="month">${[from,nextMonth(from),nextMonth(nextMonth(from))].map(k=>`<option value="${k}">${E(monthName(k))}</option>`).join('')}</select></label>
  <label class="field wide"><span>ملاحظة (اختيارية)</span><input name="note" maxlength="300"></label></div>
  <div class="inc-preview" data-inc-preview aria-live="polite">${preview.map(t=>`<span class="inc-tier ${t.key}"><i aria-hidden="true"></i><small>${E(t.name)} · ${t.min}%</small><b>${E(M(t.amount,base.currency||set.currency_default))}</b></span>`).join('')}</div>
  <p class="muted inc-hint">${first?'الحافز يبدأ من الشهر الذي تفعّله فيه، دون أثر رجعي.':'أي تعديل يسري من الشهر التالي؛ الشهر الجاري يبقى على ضبطه.'}</p></form>`;
 const history=(set.history||[]).length?`<details class="inc-history"><summary>سجل التعديلات (${N(set.history.length)})</summary><ol>${set.history.map(h=>`<li><b>${E(monthName(h.effective_month))}</b>: ${h.before?E(h.before.enabled?M(h.before.cap_amount,h.before.currency):'غير مفعّل'):'—'} ← ${E(h.after?.enabled?M(h.after.cap_amount,h.after.currency):'غير مفعّل')}<small>${E(h.actor||'')} · ${E(date(h.at))}</small></li>`).join('')}</ol></details>`:'';
 return `<section class="detail-block inc-settings"><h3>ضبط الحافز ${can&&!editing?button(first?'ضبط الحافز':'تعديل','inc-settings','','text','pencil-simple'):''}</h3>${editing?form:view}${history}</section>`;
}
function statementBlock(d,st){
 if(!d.settings)return '';
 const s=d.statement,open=d.month===d.settings?.current_month||d.state==='open',can=!!d.can_edit,canPay=!!d.can_pay;
 if(open)return `<section class="detail-block"><h3>كشف الشهر</h3><p class="muted">يُعدّ الكشف بعد نهاية ${E(monthName(d.month))} بتوقيت دمشق. الأرقام الآن تقدير.</p></section>`;
 if(!s)return `<section class="detail-block"><h3>كشف ${E(monthName(d.month))} ${stateBadge('ready')}</h3><p class="muted">انتهى الشهر. أعدّ الكشف لتجميد الأرقام ومراجعتها قبل الاعتماد.</p>${can?button('إعداد الكشف للمراجعة','inc-prepare',d.captain_id,'primary','file-text'):''}</section>`;
 const paid=s.status==='paid',approved=s.status==='approved'||paid;
 const offset=e=>e.kind==='payout'&&(e.method==='custody'||e.reference==='خصم من العهدة');
 const entries=(s.entries||[]).map(e=>`<li class="inc-entry ${E(e.kind)}"><span>${icon(offset(e)?'wallet':e.kind==='payout'?'credit-card':'check-circle')}</span><span class="grow"><b>${e.kind==='accrual'?'قيد استحقاق':offset(e)?'خصم من العهدة':e.kind==='payout'?'دفعة':'تسوية'} #${E(e.entry_no)}</b><small>${E([e.paid_on,e.reference&&!offset(e)?'مرجع '+e.reference:'',e.actor,date(e.created_at)].filter(Boolean).join(' · '))}</small></span><b class="amount">${e.kind==='payout'?'−':''}${E(M(e.amount,e.currency))}</b></li>`).join('');
 // Paying is one console order: the whole remaining amount is deducted from what the captain owes in custody.
 const pay=st.step==='pay'?`<form id="inc-pay-form" class="inc-form inc-settle" data-statement="${E(s.id)}" novalidate>
  <p class="inc-settle-sum">${icon('wallet')}<span>يُخصم <b class="amount">${E(M(s.remaining,s.currency))}</b> من عهدة الكابتن، ويصبح الكشف «مدفوع».</span></p>
  <label class="field wide"><span>ملاحظة (اختيارية)</span><input name="note" maxlength="300"></label>
  <p class="muted inc-hint">ينقص ما على الكابتن في عهدته بالمبلغ نفسه ويصله إشعار. القيد لا يُعدّل بعد تسجيله.</p></form>`:'';
 return `<section class="detail-block inc-statement"><h3>كشف ${E(monthName(d.month))} <bdi dir="ltr">#${E(s.statement_no)}</bdi> ${stateBadge(s.status)}</h3>
  <dl class="transfer-facts">${fact('الباقة',s.tier?E(TIERS.find(t=>t[0]===s.tier)?.[1]||s.tier):'دون باقة')}${fact('حافز الطلب',E(M(s.per_order,s.currency)))}${fact('مبلغ الكشف',`<b class="amount">${E(M(s.amount,s.currency))}</b>`)}${fact('أُعدّ',E(date(s.prepared_at)))}${approved?fact('اعتمده',E((s.approved_by||'')+' · '+date(s.approved_at))):''}</dl>
  ${approved?`<div class="creq-balance inc-ledger" aria-label="رصيد الحافز"><div><small>المستحق</small><b class="amount">${E(M(s.entitled,s.currency))}</b></div><div><small>المدفوع</small><b class="amount">${E(M(s.paid,s.currency))}</b></div><div class="${paid?'':'over'}"><small>المتبقي</small><b class="amount">${E(M(s.remaining,s.currency))}</b></div></div>
   <p class="muted inc-hint">${paid?'صُرف الحافز بخصمه من عهدة الكابتن. أجور التوصيل وتقارير الشحن لم تتغير.':'يُصرف الحافز بخصمه من عهدة الكابتن بأمر من هنا بعد نهاية الشهر. أجور التوصيل وتقارير الشحن لا تتغير.'}</p>`:''}
  ${s.blocking?`<p class="form-error" role="alert">${icon('warning-circle')} حالات قيد المراجعة أو اعتراضات مفتوحة تغيّر الباقة أو المبلغ؛ احسمها قبل الاعتماد.</p>`:''}
  ${entries?`<ol class="inc-entries">${entries}</ol>`:''}${pay}
  <div class="button-row">${s.status==='review'&&can?button('إعادة المعاينة','inc-prepare',d.captain_id,'secondary','arrows-clockwise')+(st.step==='approve'?`<button type="button" class="button primary inc-confirm" data-action="inc-approve" data-value="${E(s.id)}" data-fingerprint="${E(s.fingerprint)}">${icon('check')}<span>تأكيد اعتماد ${E(M(s.amount,s.currency))}</span></button>`:button('اعتماد الكشف','inc-approve-step',s.id,'primary','check')):''}
  ${s.status==='approved'&&canPay&&st.step!=='pay'&&Number(s.remaining)>0?button('صرف الحافز من العهدة','inc-pay-step',s.id,'primary','wallet'):''}
  ${s.status==='approved'&&!canPay?'<small class="muted">الصرف يحتاج صلاحية الحوافز والتحصيل معاً.</small>':''}</div></section>`;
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
    <div class="button-row">${button('تراجع','inc-review-cancel','','secondary')}<button type="submit" class="button primary">${icon('check')}<span>حفظ التصنيف</span></button></div></form>`:''}</div>`;}).join('');
 const more=page&&page.total>items.length?button('عرض المزيد','inc-orders-more','','secondary','plus'):'';
 return `<section class="detail-block inc-orders"><h3>طلبات الشهر</h3>${tabs}<div class="inc-order-list">${rows}</div>${more}</section>`;
}
function objectionsBlock(d){
 if(!(d.objections||[]).length)return '';
 return `<section class="detail-block"><h3>اعتراضات الكابتن (${N(d.objections.length)})</h3>${d.objections.map(o=>`<p class="note-pill ${o.status==='open'?'captain':'admin'} wide-note">${icon(o.status==='open'?'warning-circle':'check-circle')}<span><b>#${E(o.order_no)}${o.status==='open'?' · مفتوح':' · حُسم'}:</b> ${E(o.note)}${o.decision?` <small>القرار: ${E(o.decision)}</small>`:''}</span></p>`).join('')}<small class="muted">يُحسم الاعتراض بتصنيف الطلب من القائمة أعلاه.</small></section>`;
}
export function incentiveSheet(d,st={}){
 const head=`<header class="sheet-head"><div><span class="eyebrow">NATURECARE · حوافز التوصيل</span><h2 id="sheet-title" tabindex="-1">${E(d.name||'')}</h2><p>${E(monthName(d.month))}${d.province?' · '+E(d.province):''}</p></div>${button('إغلاق','close','','icon-button','x')}</header>`;
 const summary=`<div class="inc-summary"><span class="inc-medal big ${E(d.tier?.key||'none')}" aria-hidden="true">${E(d.tier?tierName(d.tier).slice(2,3):'—')}</span><div><small>${E(STATES[d.state]?.[0]||'')}</small><strong>${d.tier?'الباقة '+E(tierName(d.tier)):d.state_reason==='no_orders'?'لا توجد طلبات محتسبة':d.state_reason==='below_first'?'الهدف الأول 80%':d.state_reason==='disabled'?'غير مفعّل':'غير مضبوط'}</strong><span class="inc-ratio">${ratioText(d)}</span></div>
  <dl class="inc-counts">${fact('مسلَّمة',N(d.delivered))}${fact('إلغاءات مؤثرة',N(d.cancelled))}${fact('معلّقة متأخرة',N(d.late))}${fact('في موعدها',N(d.on_time))}${fact('مستبعدة',N(d.excluded))}${fact('تحتاج تصنيفاً',N(d.needs_review))}</dl>
  ${d.enabled?`<dl class="inc-counts">${fact('حافز الطلب',E(M(d.per_order,d.currency)))}${fact(d.state==='open'?'المتوقع':'مبلغ الشهر',`<b class="amount">${E(M(d.expected,d.currency))}</b>`)}${d.next_tier&&d.needed_next?fact('للباقة التالية',N(d.needed_next)+' تسليم'+(d.next_reachable?'':' (غير متاح هذا الشهر)')):''}</dl>`:''}</div>`;
 const notice=st.notice?`<div class="creq-done approved" role="status"><span class="creq-done-mark">${icon('check-circle')}</span><div><b>${E(st.notice)}</b></div></div>`:'';
 const body=`<div class="sheet-body inc-sheet">${notice}${summary}${statementBlock(d,st)}${objectionsBlock(d)}${ordersBlock(d,st)}${settingsBlock(d,st)}<div id="inc-error" class="form-error" role="alert" tabindex="-1"></div></div>`;
 let foot=button('إغلاق','close','','secondary');
 if(st.step==='settings')foot=`${button('تراجع','inc-step-cancel','','secondary')}<button type="submit" form="inc-settings-form" class="button primary">${icon('check')}<span>حفظ الضبط</span></button>`;
 else if(st.step==='pay')foot=`${button('تراجع','inc-step-cancel','','secondary')}<button type="submit" form="inc-pay-form" class="button primary">${icon('check')}<span>تأكيد الخصم من العهدة</span></button>`;
 return head+body+`<footer class="sheet-footer inc-footer">${foot}</footer>`;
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
   const r=await backend.rpc('admin_incentive_board',{p_month:s.month||null,p_province:s.province||null,p_status:s.status||null,p_query:s.q||null,p_limit:INCENTIVE_PAGE,p_offset:s.offset});
   if(!r||!Array.isArray(r.rows))throw Error('تعذر قراءة الحوافز. حدّث الصفحة بعد قليل.');
   if(mine===read&&session===ctx.session()){s.result=r;if(!s.month)s.month=r.month;}
  }catch(e){if(mine===read&&session===ctx.session())s.error=missing(e)?'هذا القسم يحتاج تحديث الخادم.':e.message||'تعذر التحميل.';}
  finally{if(mine===read&&session===ctx.session()){s.loading=false;paint();}}
 }
 const error=m=>{const el=document.querySelector('#inc-error');if(el){el.textContent=m||'';if(m)el.focus?.();}else if(m)ctx.notify(m);};
 function show(){if(!current)return;(ctx.openRecord||ctx.openSheet)(incentiveSheet(current,st()),{kind:'incentive',id:current.captain_id});}
 async function loadOrders(more=false){
  const s=st(),d=current;if(!d)return;
  try{const p=await backend.rpc('admin_incentive_orders',{p_captain:d.captain_id,p_month:d.month,p_group:s.group,p_limit:50,p_offset:more&&s.orders?s.orders.items.length:0});
   if(current!==d)return;s.orders=more&&s.orders?{...p,items:[...s.orders.items,...p.items]}:p;show();
  }catch(e){error(e.message);}
 }
 async function open(id,keep=false){
  const s=st(),session=ctx.session();if(!keep){s.step=null;s.reviewing=null;s.notice='';s.orders=null;s.group='affecting';}
  const row=s.result?.rows?.find(r=>r.captain_id===id);
  if(row&&!keep){current={...row,month:s.month||s.result?.month,settings:null,statement:null,objections:[]};show();}
  try{const d=await backend.rpc('admin_incentive_detail',{p_captain:id,p_month:s.month||s.result?.month||null});
   if(session!==ctx.session())return;current=d;show();if(!keep||!s.orders)void loadOrders();
  }catch(e){if(session===ctx.session())error(e.message||'تعذر قراءة الكابتن.');}
 }
 async function act(name,args,done){
  if(ctx.isBusy())return;
  const session=ctx.session(),buttons=[...document.querySelectorAll('#sheet .sheet-footer button,#sheet .inc-statement button,#sheet form button')];
  ctx.setBusy(true);buttons.forEach(b=>b.disabled=true);error('');
  try{
   if(!await ctx.verifyAccess()||session!==ctx.session())return;
   await backend.rpc(name,args);
   if(session!==ctx.session())return;
   const s=st();s.step=null;s.reviewing=null;s.notice=done;ctx.setDirty(false);ctx.setBusy(false);
   await open(current.captain_id,true);void loadOrders();ctx.notify(done);void load();
  }catch(e){if(session===ctx.session()){error(e.message||'تعذر الحفظ. أعد المحاولة.');buttons.forEach(b=>{if(b.isConnected)b.disabled=false;});}}
  finally{ctx.setBusy(false);}
 }
 async function click(a,v,el){
  const s=st();
  if(a==='inc-refresh'){void load();return;}
  if(a==='inc-page'){s.offset=Math.max(0,s.offset+(v==='next'?INCENTIVE_PAGE:-INCENTIVE_PAGE));void load();return;}
  if(a==='inc-clear'){s.status=s.province='';s.offset=0;void load();return;}
  if(a==='inc-open'){void open(v);return;}
  if(!current)return;
  if(a==='inc-group'){s.group=v;s.orders=null;s.reviewing=null;show();void loadOrders();return;}
  if(a==='inc-orders-more'){void loadOrders(true);return;}
  if(a==='inc-settings'){s.step='settings';s.notice='';show();document.querySelector('#inc-settings-form [name=cap]')?.focus();return;}
  if(a==='inc-step-cancel'){s.step=null;ctx.setDirty(false);show();return;}
  if(a==='inc-review'){s.reviewing=v;s.notice='';show();document.querySelector('#inc-review-form [name=reason]')?.focus();return;}
  if(a==='inc-review-cancel'){s.reviewing=null;ctx.setDirty(false);show();return;}
  if(a==='inc-reason'){const t=document.querySelector('#inc-review-form [name=reason]');if(t){t.value=v;t.focus();ctx.setDirty(true);}return;}
  if(a==='inc-prepare'){void act('admin_incentive_prepare',{p_captain:current.captain_id,p_month:current.month},'أُعدّ الكشف للمراجعة بأرقام مجمّدة.');return;}
  if(a==='inc-approve-step'){s.step='approve';s.notice='';show();document.querySelector('#sheet .inc-confirm')?.focus();return;}
  if(a==='inc-approve'){const fp=(el||document.querySelector('#sheet .inc-confirm'))?.dataset.fingerprint;void act('admin_incentive_approve',{p_statement:v,p_fingerprint:fp},'اعتُمد الكشف وسُجّل قيد الحافز في رصيد الكابتن.');return;}
  if(a==='inc-pay-step'){s.step='pay';s.payId=crypto.randomUUID();s.notice='';show();document.querySelector('#inc-pay-form [name=note]')?.focus();return;}
 }
 async function submit(form){
  const s=st();
  if(form.id==='inc-settings-form'){
   const f=form.elements,cap=Number(String(f.cap.value).replace(/[,\s]/g,''));
   if(!Number.isFinite(cap)||cap<0){error('اكتب مبلغاً صحيحاً.');f.cap.focus();return true;}
   const sla=Number(String(f.sla.value).replace(/[,\s]/g,''));
   if(!Number.isInteger(sla)||sla<1||sla>720){error('مهلة التوصيل تكون بين ساعة واحدة و720 ساعة.');f.sla.focus();return true;}
   await act('admin_incentive_set',{p_captain:form.dataset.captain,p_enabled:f.enabled.checked,p_cap:cap,p_currency:f.currency.value.trim()||null,p_effective_month:f.month.value,p_note:f.note.value.trim()||null,p_sla_hours:sla},'حُفظ ضبط الحافز.');
   return true;
  }
  if(form.id==='inc-pay-form'){
   const f=form.elements;
   await act('admin_incentive_settle',{p_id:s.payId||crypto.randomUUID(),p_statement:form.dataset.statement,p_note:f.note.value.trim()||null},'صُرف الحافز وخُصم من عهدة الكابتن.');
   return true;
  }
  if(form.id==='inc-review-form'){
   const f=form.elements;if(f.reason.value.trim().length<3){error('اكتب سبب التصنيف.');f.reason.focus();return true;}
   await act('admin_incentive_review',{p_captain:current.captain_id,p_month:current.month,p_order:form.dataset.order,p_class:f.class.value,p_reason:f.reason.value.trim()},'حُفظ تصنيف الطلب وأُعيد حساب النسبة.');
   return true;
  }
  return false;
 }
 document.addEventListener('change',e=>{const f=e.target.closest?.('[data-inc-field]');if(!f||state.route!==INCENTIVES_ROUTE)return;const s=st();s[f.dataset.incField]=f.value;s.offset=0;void load();});
 document.addEventListener('input',e=>{
  if(e.target.closest?.('#inc-settings-form,#inc-pay-form,#inc-review-form'))ctx.setDirty(true);
  // The four tiers follow the amount as it is typed.
  if(e.target.matches?.('[data-inc-cap]')){const p=document.querySelector('[data-inc-preview]'),cur=document.querySelector('#inc-settings-form [name=currency]')?.value||'';
   if(p)p.innerHTML=tierAmounts(Number(String(e.target.value).replace(/[,\s]/g,''))||0).map(t=>`<span class="inc-tier ${t.key}"><i aria-hidden="true"></i><small>${E(t.name)} · ${t.min}%</small><b>${E(M(t.amount,cur))}</b></span>`).join('');}
  const q=e.target.closest?.('[data-inc-search]');if(!q||state.route!==INCENTIVES_ROUTE)return;
  clearTimeout(searchTimer);searchTimer=setTimeout(()=>{const s=st();if(s.q===q.value.trim())return;s.q=q.value.trim();s.offset=0;void load();},300);
 });
 document.addEventListener('click',e=>{const tr=e.target.closest?.('tr[data-inc-row]');if(!tr||e.target.closest('button,a,input,select'))return;if(getSelection()?.toString())return;void open(tr.dataset.incRow);});
 return {load,click,submit,reset:()=>{current=null;}};
}
