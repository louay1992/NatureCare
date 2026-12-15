import {escapeHTML as E, number as N} from './console-model.js';

const DATE = new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Damascus',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
const numeric = value => {
 if (value == null || value === '' || !Number.isFinite(Number(value))) throw Error('توجد قيمة مالية غير صالحة في الكشف. حدّث الكشف ثم أعد المحاولة.');
 return Number(value);
};
const label = (map,key) => Object.hasOwn(map,key) ? map[key] : key || '—';
const period = f => `${f.from || 'بداية السجل'} — ${f.to || 'حتى وقت الإصدار'}`;
const flow = f => ({in:'داخل',out:'خارج',reservation:'حجز اتصالات أو فكّه',event:'بلا أثر على الرصيد'}[f.flow] || 'كل الحركات');
const scope = (f,l) => `${label(l.books,f.book || '') === '—' ? 'كل الحسابات' : label(l.books,f.book)} · ${flow(f)} · ${f.kind ? label(l.kinds,f.kind) : 'كل الأنواع'}`;
export const FINANCIAL_SUMMARY_NOTE = 'ملخص الأرصدة لكل حساب في الفترة المحددة، قبل فلتر الاتجاه ونوع الحركة. الأرصدة قبل وبعد هي الأرصدة التاريخية الفعلية؛ لا تُجمع الحسابات أو العملات المختلفة. حجوزات الاتصالات وفكّها تؤثر على المتاح فقط.';
export const FINANCIAL_SOURCE_NOTE = 'لقطة خادمية واحدة · الأحدث أولاً · الترقيم لترتيب العرض وليس رقم قيد. السجلات المعاد بناؤها مبيّنة في التفاصيل.';

function details(row,l) {
 const d=row.detail || {};
 return [
  ['مرجع العملية',row.kind === 'telecom' ? null : row.ref_id],['رقم الطلب',row.order_no],['طلب القبض',d.request_no],['المرجع',d.ref],
  ['المستفيد',d.phone],['قيمة الباقة',d.face],['سعر الباقة',d.price],
  ['أثر الحجز على المتاح',row.flow === 'reservation' ? row.amount : null],
  ['الحالة',d.state || (d.status && label(l.statuses,d.status))],['الدور وقت القيد',row.role && label(l.roles,row.role)],
  ['المصدر',d.scope === 'shipping' ? 'الشحن' : d.scope === 'delivery' ? 'التوصيل' : null],
  ['الناقل',d.carrier],['الاستلام',d.received_on],['شهر الحافز',d.month],['تاريخ دفع الحافز',d.paid_on],
  ['الإجمالي',d.gross],['الأجرة',d.fee],['الصافي',d.net],
  ['السجل',['backfill','reconstructed'].includes(d.source) ? 'مُعاد بناؤه' : null],
 ].filter(([,v])=>v != null && v !== '').map(([k,v])=>`${k}: ${v}`).join(' · ');
}

export function financialExportRows(report,l) {
 return report.rows.map((r,i)=>{
  const delta=numeric(r.amount);
  const amount=r.flow === 'reservation' ? 0 : delta;
  const title=r.kind === 'telecom' && r.detail?.title ? r.detail.movement+' · '+r.detail.title : label(l.kinds,r.kind);
  const date=new Date(r.at);
  if (!Number.isFinite(date.getTime())) throw Error('توجد حركة بتاريخ غير صالح. حدّث الكشف ثم أعد المحاولة.');
  return [i+1,DATE.format(date),title,r.reason || '',label(l.books,r.book),
   r.order_no ? `طلب #${r.order_no}` : r.detail?.request_no ? `طلب قبض #${r.detail.request_no}` : r.detail?.ref || r.ref_id || '',
   Math.max(amount,0),Math.max(-amount,0),numeric(r.before),numeric(r.balance_after),r.currency || '',r.actor || '',details(r,l)];
 });
}

export async function buildFinancialWorkbook(Excel,report,l) {
 const rows=financialExportRows(report,l), f=report.filters;
 const book=new Excel.Workbook();
 book.creator='NatureCare';book.created=new Date(report.issued_at);
 const addSheet=(name,widths)=>{
  const s=book.addWorksheet(name,{views:[{rightToLeft:true,state:'frozen',ySplit:7}],
   pageSetup:{paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'1:7'},
   headerFooter:{oddFooter:'&LNatureCare&Cصفحة &P من &N'}});
  s.columns=widths.map(width=>({width}));
  const count=widths.length;
  [
   'NatureCare | كشف الحساب والحركات المالية',
   `${report.person.name} · ${label(l.roles,report.person.role)}${report.person.team ? ' · '+report.person.team : ''}`,
   `الفترة: ${period(f)} · ${scope(f,l)}`,
   `الإصدار: ${DATE.format(new Date(report.issued_at))} · بتوقيت دمشق · ${rows.length} حركة مطابقة`,
   FINANCIAL_SUMMARY_NOTE,
   FINANCIAL_SOURCE_NOTE,
  ].forEach((value,i)=>{
   s.mergeCells(i+1,1,i+1,count);s.getCell(i+1,1).value=value;
   s.getRow(i+1).height=i===4?44:30;
   s.getCell(i+1,1).alignment={horizontal:'right',vertical:'middle',wrapText:true,readingOrder:'rtl'};
  });
  s.getRow(1).font={name:'Arial',size:18,bold:true,color:{argb:'FF216349'}};
  s.getCell(7,1).value='م'; // Reserve the header before appending the first movement.
  return s;
 };
 const style=(s,header)=>{
  s.getRow(7).values=header;s.getRow(7).height=32;
  s.eachRow((row,idx)=>{
   if(idx<7)return;
   row.eachCell({includeEmpty:true},cell=>{
    cell.font={name:'Arial',size:11,bold:idx===7,color:{argb:idx===7?'FFFFFFFF':'FF20372F'}};
    cell.alignment={horizontal:'right',vertical:'top',wrapText:true,readingOrder:'rtl'};
    cell.fill={type:'pattern',pattern:'solid',fgColor:{argb:idx===7?'FF216349':idx%2===0?'FFF0F5F1':'FFFFFFFF'}};
    cell.border={bottom:{style:'thin',color:{argb:'FFD8E1D9'}}};
   });
  });
  s.pageSetup.printArea=`A1:${s.getColumn(s.columnCount).letter}${s.rowCount}`;
 };
 const s=addSheet('الحركات',[7,24,26,38,24,29,18,18,20,20,14,25,65]);
 for(const values of rows){
  const row=s.addRow(values);
  // Explicit strings remain text (including =,+,-,@ prefixes); amounts remain numeric.
  row.height=Math.min(220,Math.max(52,Math.ceil(values[3].length/32)*16,Math.ceil(values[12].length/60)*16));
  for(const col of [7,8,9,10]) row.getCell(col).numFmt='#,##0.00;[Red](#,##0.00);"—"';
 }
 style(s,['م','التاريخ والوقت · دمشق','نوع الحركة','السبب','الحساب','المرجع','داخل','خارج','الرصيد قبل','الرصيد بعد','العملة','المنفّذ','تفاصيل الحركة']);
 s.autoFilter={from:'A7',to:`M${Math.max(7,s.rowCount)}`};
 const summary=addSheet('ملخص الأرصدة',[28,18,24,24,24,24,26]);
 for(const a of report.summaries.filter(a=>!f.book || a.book===f.book)){
  const row=summary.addRow([label(l.books,a.book),a.mixed_labels?'تسمية متغيرة':a.currency,numeric(a.opening),numeric(a.total_in),numeric(a.total_out),numeric(a.closing),numeric(a.reservation_delta ?? 0)]);
  row.height=32;
  for(const col of [3,4,5,6,7])row.getCell(col).numFmt='#,##0.00;[Red](#,##0.00);"—"';
 }
 style(summary,['الحساب','العملة','الافتتاحي','إجمالي الداخل','إجمالي الخارج','نهاية الفترة','أثر حجوزات الاتصالات']);
 return book.xlsx.writeBuffer();
}

export function financialPdfHtml(report,l,assetOrigin='') {
 const rows=financialExportRows(report,l),f=report.filters;
 const cells=values=>values.map(v=>`<td><bdi>${E(v)}</bdi></td>`).join('');
 return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>NatureCare-كشف-${E(report.person.name)}</title><style>
 @font-face{font-family:NCArabic;src:url('${E(assetOrigin)}/console-assets/arabic-regular.ttf')}@font-face{font-family:NCArabic;src:url('${E(assetOrigin)}/console-assets/arabic-bold.ttf');font-weight:700}
 @page{size:A4 landscape;margin:12mm}*{box-sizing:border-box}body{font:11px/1.65 NCArabic,Arial,sans-serif;color:#20372f;margin:0}header{display:flex;justify-content:space-between;gap:16px;border-bottom:2px solid #216349;padding-bottom:12px;margin-bottom:12px}h1{font-size:22px;margin:0}h2{font-size:16px;margin:8px 0}.brand{font:bold 24px Arial;color:#216349}p{margin:5px 0}.note{font-size:10px;color:#405849}table{width:100%;border-collapse:collapse;table-layout:fixed;margin:10px 0 16px}thead{display:table-header-group}th{background:#e8eee7}th,td{border:1px solid #cfdad1;text-align:right;padding:6px;vertical-align:top;overflow-wrap:anywhere}tbody tr:nth-child(even){background:#f4f7f3}tr{break-inside:avoid;page-break-inside:avoid}small{display:block;font-size:9px;white-space:pre-wrap}bdi{unicode-bidi:isolate}td.amount{font-family:Arial,sans-serif;font-variant-numeric:tabular-nums}.toolbar{background:#e8eee7;padding:12px;margin-bottom:16px;display:flex;gap:12px;align-items:center;flex-wrap:wrap}.toolbar button{font:inherit;min-height:44px;background:#216349;color:white;border:0;border-radius:8px;padding:8px 18px;cursor:pointer}footer{border-top:1px solid #cfdad1;padding-top:8px;font-size:10px}@media screen{body{padding:20px;max-width:1600px;margin:auto}.report-scroll{overflow:auto}table.movements{min-width:1000px}}@media print{body{print-color-adjust:exact;-webkit-print-color-adjust:exact}.toolbar{display:none}}
 </style></head><body><div class="toolbar"><button type="button" data-print>حفظ PDF / طباعة</button><span>اختر «حفظ بتنسيق PDF» من نافذة الطباعة. يُفضّل الورق A4 بالاتجاه الأفقي.</span></div>
 <header><div><h1>كشف الحساب والحركات المالية</h1><h2>${E(report.person.name)}</h2><p>${E(label(l.roles,report.person.role))}${report.person.team?' · '+E(report.person.team):''}</p><p>الفترة: ${E(period(f))}</p><p>${E(scope(f,l))}</p></div><div><div class="brand" dir="ltr">NatureCare</div><p>${N(rows.length)} حركة مطابقة</p><p><bdi>${E(DATE.format(new Date(report.issued_at)))}</bdi> · توقيت دمشق</p></div></header>
 <h2>ملخص الأرصدة</h2><p class="note">${E(FINANCIAL_SUMMARY_NOTE)}</p><table><thead><tr>${['الحساب','العملة','الافتتاحي','إجمالي الداخل','إجمالي الخارج','نهاية الفترة','أثر حجوزات الاتصالات'].map(v=>`<th scope="col">${v}</th>`).join('')}</tr></thead><tbody>${report.summaries.filter(a=>!f.book||a.book===f.book).map(a=>`<tr>${cells([label(l.books,a.book),a.mixed_labels?'تسمية متغيرة':a.currency,N(a.opening),N(a.total_in),N(a.total_out),N(a.closing),N(a.reservation_delta ?? 0)])}</tr>`).join('')}</tbody></table>
 <h2>الحركات المطابقة للفلاتر</h2><p class="note">${E(FINANCIAL_SOURCE_NOTE)}</p><div class="report-scroll"><table class="movements"><colgroup>${[3,12,24,10,11,9,9,11,11].map(v=>`<col style="width:${v}%">`).join('')}</colgroup><thead><tr>${['م','التاريخ والوقت','الحركة والسبب والتفاصيل','الحساب / العملة','المرجع','داخل','خارج','الرصيد قبل','الرصيد بعد'].map(v=>`<th scope="col">${v}</th>`).join('')}</tr></thead><tbody>${rows.map(r=>`<tr><td>${r[0]}</td><td><bdi dir="ltr">${E(r[1])}</bdi></td><td><strong>${E(r[2])}</strong>${r[3]?`<small>السبب: ${E(r[3])}</small>`:''}${r[11]?`<small>المنفّذ: ${E(r[11])}</small>`:''}${r[12]?`<small>${E(r[12])}</small>`:''}</td><td>${E(r[4])}<small>${E(r[10])}</small></td><td><bdi>${E(r[5]||'—')}</bdi></td>${r.slice(6,10).map(v=>`<td class="amount"><bdi dir="ltr">${N(v)}</bdi></td>`).join('')}</tr>`).join('') || '<tr><td colspan="9">لا توجد حركات مطابقة.</td></tr>'}</tbody></table></div><footer>NatureCare · يحفظ هذا الكشف القيم والمراجع المسجلة وقت الإصدار. لا يحوّل العملات ولا يغيّر أي رصيد.</footer></body></html>`;
}

export function downloadFinancialWorkbook(buffer,report) {
 const safeName=report.person.name.replace(/[^\p{L}\p{N} _-]/gu,'').slice(0,70) || 'مستخدم';
 const url=URL.createObjectURL(new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
 const link=document.createElement('a');link.href=url;link.download=`NatureCare-كشف-${safeName}-${report.issued_at.slice(0,10)}.xlsx`;
 document.body.append(link);link.click();link.remove();setTimeout(()=>URL.revokeObjectURL(url),60000);
}
