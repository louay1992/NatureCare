import {escapeHTML as E} from './console-model.js';
import {excelLibrary} from './console-inventory.js';

export const AUDIT_STATES={matched:'مطابق',difference:'يوجد فرق',review:'بحاجة مراجعة'};
export const AUDIT_FAMILIES={exchange_cash:'فرق التبديل',exchange_fee:'أجرة التبديل',order:'تحصيل الطلبات',payment:'الدفعات والقبض وأجرة الرصيد',peer:'تحويلات الكباتن',investment:'إيداعات الاستثمار',reward:'أجور توصيل الجوائز',unknown:'مصدر غير مصنف',currency:'مراجعة العملة'};
export const AUDIT_REASONS={missing_posting:'قيد تحصيل أو صرف مفقود',amount_mismatch:'مبلغ القيد لا يطابق المصدر',unexpected_posting:'قيد لا يقابله مستحق حالي',missing_reference:'القيد بلا مرجع مصدر',unclassified:'نوع حركة غير مصنف',currency_review:'العملة لا تسمح بمقارنة كاملة'};
export const AUDIT_KINDS={exchange_cash:'فرق التبديل',exchange_fee:'أجرة التبديل',collection:'تحصيل طلب',collection_adjust:'تصحيح تحصيل',collection_reversal:'عكس تحصيل',admin_payment:'تسديد أو مصروف',pickup_payout:'صرف طلب قبض',wallet_delivery_fee:'أجرة توصيل طلب رصيد',payment_reversal:'عكس دفعة',peer_in:'تحويل وارد من كابتن',peer_out:'تحويل صادر إلى كابتن',peer_reverse_in:'عكس تحويل وارد',peer_reverse_out:'عكس تحويل صادر',invest_deposit:'إيداع استثمار',invest_deposit_reversal:'عكس إيداع استثمار',reward_delivery_fee:'أجرة توصيل جائزة'};
export function auditFact(key,value){if(typeof value==='boolean')return value?'نعم':'لا';return ({status:{delivered:'مسلّم',accepted:'مقبول',pending:'بانتظار التأكيد',reversed:'معكوس',confirmed:'مؤكد',cancelled:'ملغى'},scope:{delivery:'توصيل',shipping:'شحن'},kind:{payment:'دفعة أو مصروف',withdrawal:'صرف طلب قبض',wallet_fee:'أجرة توصيل طلب رصيد'}})[key]?.[value]??value??'—';}
const D=new Intl.DateTimeFormat('ar-SY-u-nu-latn',{timeZone:'Asia/Damascus',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
export const auditDate=value=>value&&Number.isFinite(Date.parse(value))?D.format(new Date(value)):'—';
export const auditNumber=value=>'NC-REC-'+String(value??'').padStart(6,'0');
export function auditMoney(value){
 if(value==null)return 'غير قابل للمقارنة';
 const text=String(value);if(!/^-?\d+(\.\d+)?$/.test(text))return 'غير متاح';
 const [integer,fraction='']=text.replace(/^-/,'').split('.');
 return(text.startsWith('-')?'−':'')+integer.replace(/\B(?=(\d{3})+(?!\d))/g,',')+(fraction&&/[^0]/.test(fraction)?'.'+fraction:'');
}
export function auditReference(i){
 const f=i.facts||{};
 if(f.order_no!=null)return 'طلب #'+f.order_no;
 if(f.reward_no!=null)return 'جائزة #'+f.reward_no;
 if(f.transfer_no!=null)return 'تحويل #'+f.transfer_no;
 if(f.deposit_no!=null)return 'إيداع #'+f.deposit_no;
 return i.family==='currency'?'العملة المسجلة':i.ref;
}
const text=value=>value==null?'':String(value);
const amount=value=>value==null?'غير قابل للمقارنة':String(value).replace(/[-.]/g,'').replace(/^0+/,'').length<=15?Number(value):String(value);
function addSheet(book,name,headers,widths,rows,title,subtitle,numeric=[]){
 const s=book.addWorksheet(name,{views:[{rightToLeft:true,state:'frozen',ySplit:4}],pageSetup:{paperSize:9,orientation:'landscape',fitToPage:true,fitToWidth:1,fitToHeight:0,printTitlesRow:'1:4'}});
 s.columns=widths.map(width=>({width}));s.mergeCells(1,1,1,headers.length);s.getCell(1,1).value=title;
 s.getRow(1).font={name:'Arial',bold:true,size:16,color:{argb:'FF173F36'}};s.getRow(1).height=30;
 s.mergeCells(2,1,2,headers.length);s.getCell(2,1).value=subtitle;s.getRow(2).height=35;s.getRow(2).alignment={wrapText:true,vertical:'middle'};
 const head=s.getRow(4);head.values=headers;head.height=30;head.font={name:'Arial',bold:true,color:{argb:'FFFFFFFF'}};
 head.eachCell(c=>{c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FF173F36'}};c.alignment={wrapText:true,vertical:'middle',horizontal:'right'};});
 for(const values of rows){const row=s.addRow(values);row.height=27;row.font={name:'Arial',size:11};row.alignment={vertical:'middle',wrapText:true,horizontal:'right'};
  row.eachCell({includeEmpty:true},(c,col)=>{c.border={bottom:{style:'hair',color:{argb:'FFE6E9E0'}}};
   if(row.number%2)c.fill={type:'pattern',pattern:'solid',fgColor:{argb:'FFF5F6F1'}};
   if(numeric.includes(col)&&typeof c.value==='number')c.numFmt='#,##0.00;[Red](#,##0.00);0';
   if(typeof c.value==='string')c.protection={locked:true};
  });
 }
 s.autoFilter={from:{row:4,column:1},to:{row:Math.max(4,s.rowCount),column:headers.length}};
 s.headerFooter.oddFooter='&RNatureCare&C'+title+'&LPage &P / &N';return s;
}
export async function buildCustodyWorkbook(Excel,data){
 const {run,rows,issues,postings,scope}=data;const b=new Excel.Workbook();b.creator='NatureCare';b.subject='مطابقة عهدة الكباتن';b.title=auditNumber(run.report_no);
 const subtitle=auditNumber(run.report_no)+' · اللقطة '+auditDate(run.as_of)+' بتوقيت دمشق · خوارزمية '+run.version+' · '+scope;
 addSheet(b,'التقرير',['البند','القيمة'],[36,100],[
  ['رقم التقرير',auditNumber(run.report_no)],['وقت اللقطة — دمشق',auditDate(run.as_of)],['مرجع اللقطة',text(run.id)],
  ['نوع التشغيل',run.trigger==='scheduled'?'دوري يومي04:00 دمشق':'طلب يدوي'],['الموعد الأصلي',auditDate(run.scheduled_for)],
  ['وقت اكتمال التشغيل',auditDate(run.completed_at)],['المحاولة',run.attempt],['إصدار خوارزمية المطابقة',run.version],
  ['نطاق التصدير',scope],['الحسابات/العملات المصدرة',rows.length],['الفروق المصدرة',issues.length],['القيود الدليلية المصدرة',postings.length],
  ['تعريف فرق الدفتر','دفتر العهدة − المستحق من العمليات الأصلية؛ الموجب زيادة مسجلة والسالب نقص مسجل.'],
  ['تعريف فرق العرض','الرصيد التشغيلي المعروض − دفتر العهدة.'],['العملات','لا تجمع العملات المختلفة. غير قابل للمقارنة تعني حاجة إلى المراجعة، وليست صفراً.'],
  ['المصدر','لقطة محفوظة عند الالتقاط. التقرير لا يسوّي أو يعدّل أي مبلغ.'],
 ],'مطابقة عهدة الكباتن',subtitle);
 addSheet(b,'حسابات الكباتن',['م','الكابتن','العملة','الحالة','المستحق من المصدر','دفتر العهدة','الرصيد المعروض','فرق الدفتر','فرق العرض','الفروق','قيود العهدة','معرّف الكابتن'],
  [7,28,12,20,23,23,23,23,23,10,14,40],rows.map((r,i)=>[i+1,text(r.name),text(r.currency),AUDIT_STATES[r.state],amount(r.source_total),amount(r.ledger_total),amount(r.operational_total),amount(r.ledger_gap),amount(r.operational_gap),r.issue_count,r.entry_count,r.captain_id]),'حسابات الكباتن',subtitle,[5,6,7,8,9]);
 addSheet(b,'مصادر العهدة',['الكابتن','العملة','المصدر','المستحق','المثبت في الدفتر','المراجع','القيود'],[28,12,35,23,23,14,14],
  rows.flatMap(r=>(r.sources||[]).map(s=>[text(r.name),text(r.currency),AUDIT_FAMILIES[s.family]||s.family,amount(s.expected),amount(s.actual),s.sources,s.entries])), 'مصادر العهدة',subtitle,[4,5]);
 addSheet(b,'الفروق',['م','الكابتن','العملة','المصدر','المرجع','سبب المراجعة','المستحق','المثبت','الفرق','عدد القيود','مرجع المصدر الكامل'],
  [7,28,12,30,30,42,23,23,23,12,45],issues.map((i,n)=>[n+1,text(i.name),text(i.currency),AUDIT_FAMILIES[i.family]||i.family,text(auditReference(i)),AUDIT_REASONS[i.reason]||i.reason,amount(i.expected),amount(i.actual),amount(i.gap),i.entry_count,text(i.ref)]),'الفروق ومراجعها',subtitle,[7,8,9]);
 addSheet(b,'أدلة القيود',['م','الكابتن','العملة','مرجع المصدر','تسلسل القيد','التاريخ والوقت — دمشق','نوع القيد','المبلغ','الملاحظة','منشأ القيد'],
  [7,28,12,38,25,30,28,23,55,20],postings.map((p,n)=>[n+1,text(p.name),text(p.currency),text(p.reference),text(p.seq),auditDate(p.at),text(AUDIT_KINDS[p.kind]||p.kind),amount(p.amount),text(p.note),text(p.source)]),'القيود المحفوظة كدليل',subtitle,[8]);
 return b.xlsx.writeBuffer();
}
export async function downloadCustodyExcel(data){
 const Excel=await excelLibrary();const buffer=await buildCustodyWorkbook(Excel,data);
 return new Blob([buffer],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
const cell=v=>'<td>'+E(v)+'</td>';
const money=v=>'<td class="num">'+E(auditMoney(v))+'</td>';
export function custodyPrintHTML(data){
 const {run,rows,issues,scope}=data;
 return `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8"><title>${E(auditNumber(run.report_no))}</title>
 <link rel="stylesheet" href="/console.css"><style>@page{size:A4 landscape;margin:15mm 11mm 18mm}body{background:white;color:#20372f;font-family:NCArabic,Arial,sans-serif;font-size:10pt}header{display:flex;justify-content:space-between;align-items:start;border-bottom:1px solid #285b47;padding-bottom:12px;margin-bottom:16px}h1{font-size:21pt;margin:0}h2{font-size:14pt;margin:25px 0 10px}p{margin:4px 0}header img{width:44px;height:44px}table{width:100%;border-collapse:collapse;white-space:normal;font-size:9pt}thead{display:table-header-group;color:white;background:#173f36}th,td{padding:7px;border:1px solid #dfe4da;text-align:right;vertical-align:top}tr{break-inside:avoid}tbody tr:nth-child(even){background:#f5f6f1}.num{font-variant-numeric:tabular-nums;direction:ltr;text-align:left;white-space:nowrap}footer{position:fixed;bottom:-12mm;font-size:8pt;display:flex;justify-content:space-between;width:100%}.note{font-size:9pt;max-width:110ch}.id{overflow-wrap:anywhere;direction:ltr;display:inline-block}small{font-size:8pt}</style></head>
 <body><header><div><h1>مطابقة عهدة الكباتن</h1><p>${E(auditNumber(run.report_no))} · اللقطة ${E(auditDate(run.as_of))} بتوقيت دمشق</p><p>${E(scope)}</p></div><img src="/icons/admin-192.png" alt="NatureCare"></header>
 <p class="note">الفرق = دفتر العهدة − المستحق من المصدر. الموجب زيادة مسجلة والسالب نقص مسجل. العملات مستقلة؛ «غير قابل للمقارنة» ليست صفراً. هذه لقطة محفوظة، ولا يعدّل التقرير أي مبلغ.</p>
 <h2>حسابات الكباتن · ${rows.length}</h2><table><thead><tr>${['م','الكابتن','العملة','الحالة','من المصدر','دفتر العهدة','الرصيد المعروض','فرق الدفتر','فرق العرض','الفروق'].map(v=>'<th scope="col">'+v+'</th>').join('')}</tr></thead><tbody>${rows.map((r,i)=>'<tr>'+cell(i+1)+cell(r.name)+cell(r.currency)+cell(AUDIT_STATES[r.state])+money(r.source_total)+money(r.ledger_total)+money(r.operational_total)+money(r.ledger_gap)+money(r.operational_gap)+cell(r.issue_count)+'</tr>').join('')}</tbody></table>
 <h2>الفروق المحفوظة · ${issues.length}</h2>${issues.length?'<table><thead><tr>'+['م','الكابتن / العملة','المصدر والمرجع','السبب','المستحق','المثبت','الفرق','القيود'].map(v=>'<th scope="col">'+v+'</th>').join('')+'</tr></thead><tbody>'+issues.map((i,n)=>'<tr>'+cell(n+1)+cell(i.name+' / '+i.currency)+cell((AUDIT_FAMILIES[i.family]||i.family)+' · '+auditReference(i))+cell(AUDIT_REASONS[i.reason]||i.reason)+money(i.expected)+money(i.actual)+money(i.gap)+cell(i.entry_count)+'</tr>').join('')+'</tbody></table>':'<p>لا فروق مصدرية في نطاق التصدير. تُقرأ حالة كل حساب من جدول المطابقة أعلاه.</p>'}
 <p class="note">إصدار الخوارزمية ${E(run.version)} · معرّف اللقطة <span class="id">${E(run.id)}</span>. القيود الدليلية الكاملة ومراجعها متاحة في ملف Excel وتفاصيل التقرير.</p>
 <footer><span>NatureCare · مطابقة العهدة</span><span>${E(auditNumber(run.report_no))} · ${E(auditDate(run.as_of))} دمشق</span></footer></body></html>`;
}
