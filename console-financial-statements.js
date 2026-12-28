import {arabicError} from './console-errors.js';
import {askPeople} from './console-search.js';
import {escapeHTML as E, number as N, amount, change, longDate, clock, clockSeconds, counted} from './console-model.js';
import {button, empty, icon, panelHead, noRows, clearButton} from './console-views.js';
import {onPhone, phoneTools, phoneCard, phoneCards, phoneFilters, clearFilters, phoneSheet} from './console-phone-lists.js';

export const FINANCIAL_STATEMENTS_ROUTE = 'financial-statements';
const PEOPLE_PAGE = 20;
const STATEMENT_PAGE = 40;
const ROLES = {
 marketer:'مسوّقة', supervisor:'مشرفة', supervisor_sale:'مشرفة (بيعها الشخصي)', manager:'مديرة مبيعات', deputy:'نائبة مديرة مبيعات', team_deputy:'نائبة مشرفة',
 captain:'كابتن توصيل', admin:'إداري', legacy:'مسوّقة في النظام القديم', user:'مستخدم',
};
const BOOKS = {
 wallet:'الرصيد المالي', investment:'محفظة الاستثمار', custody:'عهدة الكابتن', incentives:'مستحقات حوافز الكابتن', legacy:'حساب النظام القديم',
};
const KINDS = {telecom:'خدمات الاتصالات',exchange_cash:'فرق التبديل',exchange_fee:'أجرة التبديل',exchange_profit:'تسوية ربح التبديل',
 order_profit:'ربح طلب مسلَّم', order_return:'عكس ربح مرتجع', admin_reward:'مكافأة إدارية', admin_deduction:'حسم إداري',
 team_reward_in:'مكافأة من الفريق', team_reward_out:'مكافأة إلى مسوّقة', points_cash:'استبدال نقاط برصيد',
 voucher_cash:'قسيمة أضيفت إلى الرصيد', withdrawal:'حجز طلب قبض', withdrawal_release:'إعادة مبلغ محجوز',
 withdrawal_edit:'تعديل مبلغ طلب القبض', withdrawal_paid:'صرف طلب قبض',
 personal_order_hold:'حجز شراء من الرصيد', personal_order_release:'فك حجز طلب شخصي',
 personal_order_paid:'إتمام شراء من الرصيد', personal_order_refund:'استرداد مبلغ شراء',
 challenge_hold:'حجز جائزة تحدّي', challenge_release:'تحرير جائزة تحدّي', challenge_share:'حصة من جائزة تحدّي',
 ad_campaign_hold:'حجز ميزانية إعلان', ad_campaign_release:'تحرير ميزانية إعلان', ad_campaign_capture:'مصروف حملة إعلانية',
 invest_transfer_out:'تحويل إلى محفظة الاستثمار', invest_transfer_in:'تحويل من محفظة الاستثمار',
 transfer_in:'تحويل وارد إلى الاستثمار', transfer_out:'تحويل صادر من الاستثمار', cash_deposit:'إيداع نقدي عبر الكابتن',
 shamcash_deposit:'إيداع شام كاش', deposit_reversal:'عكس إيداع', selected_fund:'تمويل استثمار منتج',
 basket_fund:'تمويل سلة استثمار', collective_fund:'تمويل استثمار جماعي', collective_refund:'استرداد تمويل جماعي',
 principal_return:'استرداد أصل الاستثمار', profit:'ربح استثمار', close_return:'تسوية إقفال استثمار', admin_adjust:'تسوية استثمار إدارية',
 collection:'تحصيل طلب', collection_reversal:'عكس تحصيل طلب', collection_adjust:'تصحيح تحصيل طلب', admin_payment:'دفعة للإدارة',
 pickup_payout:'صرف طلب قبض', payment_reversal:'عكس دفعة', wallet_delivery_fee:'أجرة طلب مدفوع من الرصيد', reward_delivery_fee:'أجرة توصيل جائزة',
 peer_in:'استلام عهدة من كابتن', peer_out:'تسليم عهدة إلى كابتن', peer_reverse_in:'عكس استلام عهدة', peer_reverse_out:'عكس تسليم عهدة',
 invest_deposit:'استلام إيداع استثمار', invest_deposit_reversal:'عكس استلام إيداع استثمار',
 carrier_receipt:'دفعة مستلمة من شركة الشحن', carrier_receipt_void:'إلغاء دفعة شركة الشحن',
 incentive_accrual:'اعتماد حافز توصيل', incentive_payout:'صرف حافز توصيل', incentive_adjustment:'تسوية حافز توصيل',
 legacy_profit:'ربح طلب في النظام القديم', legacy_payment:'دفعة من النظام القديم',
};
const STATUSES = {
 pending:'قيد الانتظار', paid:'مدفوع', rejected:'مرفوض', cancelled:'ملغى', held:'محجوز',
 released:'فُك الحجز', refunded:'مسترد', partially_refunded:'مسترد جزئيًا',
};
const DEFAULT_FILTERS = {book:'', from:'', to:'', flow:'', kind:''};
const money = amount;
const option = (value, label, selected) => `<option value="${E(value)}"${value === selected ? ' selected' : ''}>${E(label)}</option>`;
const title = kind => Object.hasOwn(KINDS, kind) ? KINDS[kind] : kind;
const role = value => Object.hasOwn(ROLES, value) ? ROLES[value] : value;
const personKey = p => `${p.person_type}~${p.id}`;

function pager(previous, next, page, hasMore, label) {
 return `<nav class="finance-statement-pager" aria-label="${E(label)}">
  ${page > 0 ? button('السابقة', previous, '', 'secondary') : ''}
  <span>صفحة ${N(page + 1)}</span>
  ${hasMore ? button('التالية', next, '', 'secondary') : ''}
 </nav>`;
}

const about = statement => [statement?.person.role ? role(statement.person.role) : '', statement?.person.team, 'بتوقيت دمشق'].filter(Boolean).join(' · ');

function peoplePanel(model) {
 const {search, role: selectedRole, people, peopleBusy, peopleError, peopleOffset, selected, statement} = model;
 // On a phone the search folds under the name of the chosen account: its movements come first.
 const fold = onPhone() && selected;
 return `${fold ? `<details class="panel finance-picker"${model.picking ? ' open' : ''}><summary><h2>${E(statement?.person.name || model.personName || 'كشف الحساب')}<small>${E(about(statement))}</small></h2><span class="pl-card-more">تغيير<span class="sr-only"> المستخدم</span>${icon('caret-down')}</span></summary>` : `<section class="panel finance-picker">
  ${panelHead('اختيار المستخدم')}`}
  <form class="finance-fields" data-finance-search>
   <label>البحث<input type="search" name="search" maxlength="120" aria-describedby="finance-search-hint" value="${E(search)}" placeholder="الاسم، الموبايل أو الفريق"></label>
   <label>الدور<select name="role">${option('', 'كل الأدوار', selectedRole)}${Object.entries(ROLES).map(([id,label]) => option(id,label,selectedRole)).join('')}</select></label>
   <button class="button secondary" type="submit" data-action="fs-submit">${icon('magnifying-glass')} بحث</button>
  </form>
  <p id="finance-search-hint" class="finance-search-hint">تظهر الحسابات بعد البحث بالاسم أو رقم الموبايل أو الفريق.</p>
  <div data-finance-people aria-busy="${peopleBusy}" aria-live="polite">
   ${!search || (!people && !peopleBusy && !peopleError) ? '' : peopleBusy ? '<p class="padded" role="status">جارٍ جلب الحسابات…</p>' :
    peopleError ? `<p class="padded" role="alert">${E(peopleError)} ${button('إعادة المحاولة','fs-people-retry')}</p>` :
    people?.rows.length ? `<div class="finance-people-list">${people.rows.map(p => `<button class="finance-person" type="button"
     data-action="fs-select" data-value="${E(personKey(p))}" aria-pressed="${selected === personKey(p)}">
      <span class="finance-person-name">${E(p.name)}</span><small>${E([role(p.role), p.team].filter(Boolean).join(' · '))}</small>
      ${p.phone ? `<small><bdi dir="ltr">${E(p.phone)}</bdi></small>` : ''}
     </button>`).join('')}</div>
     ${peopleOffset || people.has_more ? pager('fs-people-prev','fs-people-next',peopleOffset / PEOPLE_PAGE,people.has_more,'صفحات المستخدمين') : ''}` :
    noRows({filtered:true,clear:clearButton('fs-people-clear')})}
  </div>
 </${fold ? 'details' : 'section'}>`;
}

function accountSummary(summary, filteredByDate) {
 const currency = summary.mixed_labels ? '' : summary.currency;
 const phone = onPhone();
 return `<${phone ? 'details' : 'article'} class="finance-book">
  ${phone ? `<summary><h3>${E(BOOKS[summary.book])}</h3>${money(summary.closing,currency)}${icon('caret-down')}</summary>` : `<h3>${E(BOOKS[summary.book])}</h3>`}
  <dl>
   <div><dt>الرصيد الافتتاحي</dt><dd>${money(summary.opening, currency)}</dd></div>
   <div><dt>إجمالي الداخل</dt><dd class="finance-in">${money(summary.total_in, currency)}</dd></div>
   <div><dt>إجمالي الخارج</dt><dd class="finance-out">${money(summary.total_out, currency)}</dd></div>
   ${Number(summary.reservation_delta) ? `<div><dt>أثر حجوزات الاتصالات</dt><dd>${money(summary.reservation_delta,currency)}</dd></div>` : ''}
   <div><dt>${filteredByDate ? 'الرصيد في نهاية الفترة' : 'الرصيد الحالي'}</dt><dd>${money(summary.closing, currency)}</dd></div>
  </dl>
  ${summary.mixed_labels ? '<small>تغيّرت تسمية العملة في هذا الدفتر. العملة المسجّلة مبيّنة في كل حركة.</small>' : ''}
 </${phone ? 'details' : 'article'}>`;
}

function filterPanel(model) {
 const {filters, statement} = model;
 const active = Object.values(filters).filter(Boolean).length;
 const fields = `<label>الحساب<select name="book">${option('', 'كل الحسابات', filters.book)}
    ${(statement?.summaries || model.summaries).map(s => option(s.book,BOOKS[s.book],filters.book)).join('')}</select></label>
  <label>من تاريخ<input type="date" name="from" value="${E(filters.from)}"></label>
  <label>إلى تاريخ<input type="date" name="to" value="${E(filters.to)}"></label>
  <label>الاتجاه<select name="flow">${[['','كل الحركات'],['in','داخل'],['out','خارج'],['reservation','حجز اتصالات أو فكّه'],['event','بلا أثر على الرصيد']]
    .map(([id,label]) => option(id,label,filters.flow)).join('')}</select></label>
  <label>نوع الحركة<select name="kind">${option('', 'كل الأنواع', filters.kind)}
    ${model.kinds.map(kind => option(kind,title(kind),filters.kind)).join('')}</select></label>`;
 if (onPhone()) return phoneFilters('statement',fields,{active,clear:clearFilters('fs-clear'),form:'data-finance-filters',submit:'fs-submit'});
 return `<form class="finance-fields finance-filters" data-finance-filters>
  ${fields}
  <button class="button primary" type="submit" data-action="fs-submit">عرض</button>
  ${active ? clearFilters('fs-clear') : ''}
 </form>`;
}

function rowDetails(row, first = '') {
 const d = row.detail || {};
 const facts = [
  ['رقم الطلب',row.order_no ? '#' + row.order_no : null],
  ['رقم طلب القبض',d.request_no], ['المرجع',d.ref], ['مرجع العملية',row.kind === 'telecom' ? null : row.ref_id], ['رقم المستفيد',d.phone],
  ['مصدر قيد الكابتن',d.scope === 'shipping' ? 'الشحن' : d.scope === 'delivery' ? 'التوصيل' : null],
  ['الشركة الناقلة',d.carrier], ['تاريخ الاستلام',d.received_on], ['شهر الحافز',d.month], ['تاريخ دفع الحافز',d.paid_on],
  ['الدور وقت القيد',row.role ? role(row.role) : null], ['المنفّذ',row.actor],
  ['الحالة الحالية',d.state || (d.status ? (STATUSES[d.status] || d.status) : null)],
  ['الوقت المسجّل بالثانية',clockSeconds(row.at)],
 ];
 return `<dl>${first}${facts.filter(([,value]) => value != null && value !== '').map(([label,value]) =>
  `<div><dt>${E(label)}</dt><dd><bdi>${E(value)}</bdi></dd></div>`).join('')}
  ${[['قيمة الباقة',d.face],['سعر الباقة',d.price],['الأثر على المتاح',row.flow === 'reservation' ? row.amount : null],['الإجمالي',d.gross],['الأجرة',d.fee],['الصافي',d.net]].filter(([,v]) => v != null).map(([label,value]) =>
   `<div><dt>${label}</dt><dd>${money(value,row.currency)}</dd></div>`).join('')}
  ${row.reason ? `<div><dt>السبب</dt><dd>${E(row.reason)}</dd></div>` : ''}
 </dl>`;
}

const referenceOf = row => row.order_no ? 'طلب #' + row.order_no : row.detail?.request_no ? 'طلب قبض #' + row.detail.request_no : row.detail?.ref || row.ref_id;

// On a phone a movement is a card: what it was and when, the amount with its sign, and the balance after it. The rest of
// it unfolds in place. A reservation changes what is available and not the balance, so its amount takes neither colour.
function movementCards(rows, offset) {
 return phoneCards(rows.map((row,index) => {
  const telecom = row.kind === 'telecom' ? row.detail : null, held = row.flow === 'reservation', value = Number(row.amount);
  const tone = held || !value ? '' : value > 0 ? ' finance-in' : ' finance-out';
  const fact = (label,html) => `<div><dt>${label}</dt><dd>${html}</dd></div>`;
  const first = fact('الرصيد قبلها',money(row.before,row.currency)) + fact('الحساب',E(BOOKS[row.book] || row.book))
   + (row.detail?.source && ['backfill','reconstructed'].includes(row.detail.source) ? fact('السجل','مُعاد بناؤه') : '');
  const reference = referenceOf(row);
  return phoneCard({attrs:'data-finance-row',title:telecom?.title || title(row.kind),
   tag:value ? `<b class="amount${tone}">${E(change(value,row.currency))}</b>` : '<small>بلا أثر على الرصيد</small>',
   lines:[`${longDate(row.at)} · ${clock(row.at)}${row.order_no || row.detail?.request_no ? ' · ' + reference.replace(/ #/,'\u00a0#') : ''}`,
    telecom ? [telecom.movement,telecom.state,'يغيّر المتاح فقط'].filter(Boolean).join(' · ') : row.reason],
   side:`الرصيد بعدها ${money(row.balance_after,row.currency)}`,more:`<div class="finance-movement-detail">${rowDetails(row,first)}</div>`});
 }),`الحركات ${N(offset + 1)}–${N(offset + rows.length)}`);
}

function movementTable(rows, offset) {
 return `<p class="finance-table-hint">الحركات من الأحدث إلى الأقدم. «داخل» يزيد رصيد الحساب و«خارج» ينقصه. حجز الاتصالات وفكّه يغيّران المتاح فقط ولا يدخلان في الإجماليات. الترقيم لترتيب العرض. مرجع العملية يميّز الحركة. مرّر الجدول أفقيًا لعرض بقية الأعمدة عند ضيق الشاشة.</p>
 <div class="table-scroll finance-movement-scroll" role="region" aria-label="جدول الحركات المالية" tabindex="0">
  <table class="finance-movement-table" role="table">
   <caption>كشف الحركات المالية · الحركات ${N(offset + 1)}–${N(offset + rows.length)} · بتوقيت دمشق</caption>
   <thead role="rowgroup"><tr role="row">
    ${['م','التاريخ والوقت','الحركة والسبب','الحساب','المرجع','داخل','خارج','الرصيد قبل','الرصيد بعد','تفاصيل'].map(label => `<th scope="col" role="columnheader">${label}</th>`).join('')}
   </tr></thead>
   <tbody role="rowgroup">${rows.map((row,index) => {
    const date = new Date(row.at);
    const telecom = row.kind === 'telecom' ? row.detail : null;
    const posted = row.flow === 'reservation' ? 0 : Number(row.amount);
    const reference = referenceOf(row);
    const source = ['backfill','reconstructed'].includes(row.detail?.source) ? 'سجل مُعاد بناؤه' : '';
    return `<tr data-finance-row role="row">
     <td class="finance-row-number" role="cell">${N(offset + index + 1)}</td>
     <td role="cell"><time datetime="${E(row.at)}">${longDate(date)}<small>${clockSeconds(date)}</small></time></td>
     <th class="finance-description" scope="row" role="rowheader"><span>${E(telecom?.title || title(row.kind))}</span>
      ${telecom ? `<small>${E(telecom.movement)} · ${E(telecom.state)} · <bdi dir="ltr">${E(telecom.phone)}</bdi></small>` : ''}
      ${row.flow === 'reservation' ? `<small>أثر الحجز ${money(row.amount,row.currency)}</small>` : ''}
      ${row.reason ? `<small class="finance-reason">السبب: ${E(row.reason)}</small>` : ''}
      ${row.actor ? `<small>المنفّذ: ${E(row.actor)}</small>` : ''}
      ${source ? `<small>${source}</small>` : ''}
      ${Number(row.amount) === 0 ? '<small>بلا أثر إضافي على الرصيد</small>' : ''}</th>
     <td class="finance-account" role="cell">${E(BOOKS[row.book] || row.book)}</td>
     <td class="finance-reference" role="cell">${reference ? `<bdi>${E(reference)}</bdi>` : 'غير مسجّل'}</td>
     <td class="finance-in" role="cell">${posted > 0 ? money(posted,row.currency) : '—'}</td>
     <td class="finance-out" role="cell">${posted < 0 ? money(-posted,row.currency) : '—'}</td>
     <td class="finance-amount" role="cell">${money(row.before,row.currency)}</td>
     <td class="finance-amount" role="cell"><strong>${money(row.balance_after,row.currency)}</strong></td>
     <td role="cell"><details class="finance-movement-detail"><summary>التفاصيل<span class="sr-only"> للحركة ${N(offset + index + 1)}</span></summary>${rowDetails(row)}</details></td>
    </tr>`;
   }).join('')}</tbody>
  </table>
 </div>`;
}

function statementPanel(model) {
 const {selected, statement, statementBusy, statementError, filters, cursors} = model;
 if (!selected) return `<section class="panel">${empty('كشف الحساب','يظهر هنا بعد اختيار المستخدم.','','','wallet')}</section>`;
 const phone = onPhone();
 const refresh = button('تحديث الكشف','fs-refresh','',phone ? 'icon-button' : 'secondary','arrows-clockwise');
 const exports = `<div class="finance-export" aria-busy="${model.exportBusy}">
   <div class="finance-export-actions">${[['excel','تصدير Excel','download-simple'],['pdf','تصدير PDF / طباعة','file-text']].map(([format,text,image]) =>
    button(text,'fs-export-'+format,'','secondary',image).replace('<button ',model.exportBusy || statementBusy || statementError || !statement ? '<button disabled ' : '<button ')).join('')}</div>
   <p class="finance-export-hint">كل الحركات المطابقة للفلاتر المعروضة، حتى 5000 حركة. لتصدير أكثر يلزم تحديد فترة أقصر. PDF يُحفظ من نافذة الطباعة.</p>
   <p role="${model.exportError ? 'alert' : 'status'}" aria-live="polite">${E(model.exportError || (model.exportBusy ? 'جارٍ تجهيز الكشف الكامل…' : model.exportMessage))}</p>
  </div>`;
 return `<section class="panel finance-statement" aria-busy="${statementBusy}">
  ${phone ? '' : panelHead(statement?.person.name || model.personName || 'كشف الحساب',about(statement),refresh)}
  ${phone ? phoneTools(filterPanel(model),phoneSheet('statement-export','تصدير الكشف',`${icon('download-simple')}<span>تصدير</span>`,exports),refresh) : filterPanel(model) + exports}
  ${statementBusy ? '<p class="padded" role="status">جارٍ تحميل الحركات…</p>' :
   statementError ? `<p class="padded" role="alert">${E(statementError)}</p>` :
   statement ? `
    <div class="finance-books">${statement.summaries.filter(s => !filters.book || s.book === filters.book)
      .map(s => accountSummary(s, !!(filters.from || filters.to))).join('')}</div>
    ${statement.summaries.some(s => s.book === 'legacy') && (!filters.book || filters.book === 'legacy') ?
       '<p class="info-note">أرباح النظام القديم مُعاد بناؤها من الطلبات المحفوظة. الدفعات تظهر من سجلها الأصلي.</p>' : ''}
    ${statement.rows.length ? (phone ? movementCards : movementTable)(statement.rows, model.rowOffsets.at(-1)) :
      noRows({filtered:Object.values(filters).some(Boolean),clear:clearButton('fs-clear'),title:'لا حركات بعد',text:'تظهر هنا كل حركة مالية لهذا الحساب.',icon:'wallet'})}
    ${cursors.length > 1 || statement.has_more ? pager('fs-prev','fs-next',cursors.length - 1,statement.has_more,'صفحات الحركات') : ''}
   ` : ''}
 </section>`;
}

function blankModel() {
 return {
  search:'', role:'', people:null, peopleOffset:0, peopleBusy:false, peopleError:'',
  selected:null, personName:'', statement:null, summaries:[], kinds:[], statementBusy:false, statementError:'',
  filters:{...DEFAULT_FILTERS}, cursors:[null], rowOffsets:[0],
  exportBusy:false, exportError:'', exportMessage:'',
 };
}

export function financialStatementsController({backend}) {
 let model = blankModel();
 let host, peopleRequest = 0, statementRequest = 0;
 let exportRequest = 0, pendingPrintWindow;

 function cancelExport() {
  ++exportRequest;
  pendingPrintWindow?.close();
  pendingPrintWindow = null;
  model.exportBusy = false;
  model.exportError = '';
  model.exportMessage = '';
 }

 async function exportStatement(format) {
  if (!model.statement || model.statementBusy || model.statementError || model.exportBusy) return;
  const request = ++exportRequest;
  const [personType,id] = model.selected.split('~');
  const {book,from,to,flow,kind} = model.filters;
  let printWindow, printReady;
  model.exportBusy = true;
  model.exportError = '';
  model.exportMessage = '';
  try {
   if (format === 'pdf') {
    printWindow = window.open('/console-financial-print.html','_blank');
    if (!printWindow) throw Error('يلزم السماح بفتح نافذة الكشف المنبثقة ثم إعادة تصدير PDF.');
    printWindow.opener = null;
    printReady = new Promise((resolve,reject) => {
     const timer = setTimeout(()=>reject(Error('تعذّر تحميل نافذة الطباعة. يمكن إعادة المحاولة.')),30000);
     printWindow.addEventListener('load',()=>{clearTimeout(timer);resolve();},{once:true});
    });
    printReady.catch(()=>{});
    pendingPrintWindow = printWindow;
   }
   paint();
   const report = await backend.rpc('admin_financial_statement_export',{
    p_id:id,p_person_type:personType,p_book:book || null,p_from:from || null,p_to:to || null,
    p_flow:flow || null,p_kind:kind || null,
   });
   if (request !== exportRequest) return;
   if (report?.person?.id !== id || report?.person?.person_type !== personType ||
       !Array.isArray(report.rows) || report.total !== report.rows.length || !Array.isArray(report.summaries) ||
       !report.filters || !Number.isFinite(Date.parse(report.issued_at))) throw Error('تعذّر قراءة الكشف الكامل. يمكن إعادة المحاولة.');
   const exports = await import('./console-financial-export.js');
   const labels = {books:BOOKS,kinds:KINDS,roles:ROLES,statuses:STATUSES};
   if (format === 'excel') {
    const {excelReport} = await import('./console-excel.js');
    if (request !== exportRequest) return;
    const buffer = await excelReport('statement',report,labels);
    if (request !== exportRequest) return;
    exports.downloadFinancialWorkbook(buffer,report);
    model.exportMessage = `تم تجهيز Excel · ${counted(report.total,'حركة','مطابق',{after:true})}.`;
   } else {
    if (printWindow.closed) throw Error('أُغلقت نافذة الكشف. يمكن إعادة تصدير PDF.');
    await printReady;
    if (request !== exportRequest || printWindow.closed) return;
    if (typeof printWindow.renderFinancialStatement !== 'function') throw Error('تعذّر تحميل أداة الطباعة. يلزم تحديث الصفحة ثم إعادة المحاولة.');
    await printWindow.renderFinancialStatement(report,labels);
    printWindow.focus();
    if (request !== exportRequest || printWindow.closed) return;
    const print = () => {printWindow.focus();printWindow.print();};
    pendingPrintWindow = null;
    model.exportMessage = `تم تجهيز ${counted(report.total,'حركة','',{after:true})}. يلزم اختيار «حفظ بتنسيق PDF» في نافذة الطباعة.`;
    model.exportBusy = false;
    paint();
    print();
   }
  } catch (error) {
   printWindow?.close();
   if (request === exportRequest) model.exportError = arabicError(error,'تعذّر التصدير. يمكن إعادة المحاولة.');
  } finally {
   if (request === exportRequest) {
    pendingPrintWindow = null;
    model.exportBusy = false;
    paint();
   }
  }
 }

 function paint() {
  if (!host?.isConnected) return;
  // The picker a person opened stays open while it searches, and folds on the choice.
  model.picking = model.drawn === model.selected && !!host.querySelector('details.finance-picker[open]');
  model.drawn = model.selected;
  const active = host.contains(document.activeElement) ? document.activeElement : null;
  const focused = active?.dataset.action;
  const value = active?.dataset.value;
  const fieldSelector = active?.name && active.form ? `[data-finance-${active.form.matches('[data-finance-search]') ? 'search' : 'filters'}] [name="${active.name}"]` : null;
  const fieldValue = active?.value;
  const selection = active?.type === 'search' ? [active.selectionStart,active.selectionEnd] : null;
  host.innerHTML = peoplePanel(model) + statementPanel(model);
  if (fieldSelector) {
   const replacement = host.querySelector(fieldSelector);
   if (replacement) {
    replacement.value = fieldValue;
    replacement.focus({preventScroll:true});
    if (selection) replacement.setSelectionRange(...selection);
   }
   return;
  }
  if (!focused) return;
  const controls = [...host.querySelectorAll('[data-action]')];
  (controls.find(c => c.dataset.action === focused && (value == null || c.dataset.value === value)) ||
    controls.find(c => c.dataset.action === focused) || host.querySelector('[data-action="fs-refresh"]'))?.focus({preventScroll:true});
 }

 async function loadPeople() {
  const request = ++peopleRequest;
  if (!model.search.trim()) {
   model.people = null;
   model.peopleBusy = false;
   model.peopleError = '';
   model.peopleOffset = 0;
   paint();
   return;
  }
  model.peopleBusy = true;
  model.peopleError = '';
  paint();
  try {
   const people = await askPeople(model.search,text => backend.rpc('admin_financial_people',{
    p_search:text, p_role:model.role || null, p_offset:model.peopleOffset,
   }));
   if (!Array.isArray(people?.rows)) throw Error('تعذّر قراءة قائمة المستخدمين.');
   if (request === peopleRequest) model.people = people;
  } catch (error) {
   if (request === peopleRequest) model.peopleError = arabicError(error,'تعذّر تحميل قائمة المستخدمين.');
  } finally {
   if (request === peopleRequest) {
    model.peopleBusy = false;
    paint();
   }
  }
 }

 async function loadStatement() {
  if (!model.selected) return;
  cancelExport();
  const request = ++statementRequest;
  const [personType, id] = model.selected.split('~');
  const {book,from,to,flow,kind} = model.filters;
  const cursor = model.cursors.at(-1);
  model.statementBusy = true;
  model.statementError = '';
  paint();
  try {
   const statement = await backend.rpc('admin_financial_statement',{
    p_id:id, p_person_type:personType, p_book:book || null, p_from:from || null, p_to:to || null,
    p_flow:flow || null, p_kind:kind || null, p_limit:STATEMENT_PAGE,
    p_cursor_at:cursor?.at ?? null, p_cursor_key:cursor?.key ?? null,
   });
   if (request !== statementRequest) return;
   if (statement?.person?.id !== id || statement?.person?.person_type !== personType ||
       !Array.isArray(statement.rows) || !Array.isArray(statement.summaries) || !Array.isArray(statement.kinds)) {
    throw Error('تعذّر قراءة كشف الحساب المطلوب.');
   }
   model.statement = statement;
   model.summaries = statement.summaries;
   model.kinds = statement.kinds;
  } catch (error) {
   if (request === statementRequest) model.statementError = arabicError(error,'تعذّر تحميل كشف الحساب.');
  } finally {
   if (request === statementRequest) {
    model.statementBusy = false;
    paint();
   }
  }
 }

 function select(key, name, filters = {}) {
  model.selected = key;
  model.personName = name;
  model.statement = null;
  model.summaries = [];
  model.kinds = [];
  model.filters = {...DEFAULT_FILTERS, ...filters};
  model.cursors = [null];
  model.rowOffsets = [0];
  return loadStatement();
 }

 function submit(event) {
  const form = event.target;
  const values = Object.fromEntries(new FormData(form));
  event.preventDefault();
  if (form.matches('[data-finance-search]')) {
   model.search = values.search.trim();
   model.role = values.role;
   model.peopleOffset = 0;
   return loadPeople();
  }
  if (values.book !== model.filters.book) values.kind = '';
  model.filters = values;
  model.cursors = [null];
  model.rowOffsets = [0];
  if (values.from && values.to && values.from > values.to) {
   cancelExport();
   ++statementRequest;
   model.statementBusy = false;
   model.statementError = 'تاريخ النهاية يجب أن يكون في يوم البداية أو بعده.';
   paint();
   return;
  }
  return loadStatement();
 }

 function onInput(event) {
  if (!event.target.matches('[data-finance-search] [name="search"], [data-finance-search] [name="role"]')) return;
  ++peopleRequest;
  const form = event.target.form;
  model.search = form.elements.search.value.trim();
  model.role = form.elements.role.value;
  model.people = null;
  model.peopleOffset = 0;
  model.peopleBusy = false;
  model.peopleError = '';
  // Keep typing uninterrupted; only replace the stale result region.
  const results = host.querySelector('[data-finance-people]');
  results.setAttribute('aria-busy','false');
  results.innerHTML = '<p class="padded" role="status">يلزم الضغط على بحث لعرض الحسابات المطابقة.</p>';
 }

 function onClick(event) {
  const control = event.target.closest('[data-action]');
  if (!control) return;
  const action = control.dataset.action;
  if (action === 'fs-export-excel' || action === 'fs-export-pdf') return exportStatement(action.slice('fs-export-'.length));
  if (action === 'fs-select') {
   const p = model.people?.rows.find(p => personKey(p) === control.dataset.value);
   if (p) return select(personKey(p),p.name);
  }
  if (action === 'fs-people-retry') return loadPeople();
  if (action === 'fs-people-clear') {
   model.search = model.role = '';
   return loadPeople();
  }
  if (action === 'fs-people-prev' || action === 'fs-people-next') {
   model.peopleOffset += action === 'fs-people-prev' ? -PEOPLE_PAGE : PEOPLE_PAGE;
   return loadPeople();
  }
  if (action === 'fs-next' && model.statement?.has_more && !model.statementBusy) {
   model.rowOffsets.push(model.rowOffsets.at(-1) + model.statement.rows.length);
   model.cursors.push(model.statement.next);
  } else if (action === 'fs-prev' && model.cursors.length > 1 && !model.statementBusy) {
   model.cursors.pop();
   model.rowOffsets.pop();
  } else if (action === 'fs-refresh' || action === 'fs-clear') {
   model.cursors = [null];
   model.rowOffsets = [0];
   if (action === 'fs-clear') model.filters = {...DEFAULT_FILTERS};
  } else return;
  return loadStatement();
 }

 // The account and what its statement is narrowed to, for the update of the console (console-version.js). The statement says
 // the name itself, so none is written down; a later page of it has no number to come back to, so it opens at its first.
 const spot = {
  at: () => model.selected ? {who:model.selected, ...model.filters} : null,
  go({who, ...filters}) {
   if (/^[a-z_]+~[0-9a-f-]{36}$/.test(who) && model.selected !== who)
    void select(who,'',Object.fromEntries(Object.entries(filters).filter(([name]) => Object.hasOwn(DEFAULT_FILTERS,name))));
   return true;
  },
 };

 return {
  spot,
  mount(slot) {
   if (host === slot) return;
   host = slot;
   host.addEventListener('click',onClick);
   host.addEventListener('submit',submit);
   host.addEventListener('input',onInput);
   paint();
  },
  select,
  reset() {
   cancelExport();
   ++peopleRequest;
   ++statementRequest;
   host = null;
   model = blankModel();
  },
 };
}
