const {test}=require('node:test');
const assert=require('node:assert/strict');
const Excel=require('exceljs');
const l={books:{wallet:'الرصيد المالي',investment:'محفظة الاستثمار'},kinds:{admin_reward:'مكافأة إدارية'},roles:{marketer:'مسوّقة'},statuses:{paid:'مدفوع'}};
const report={person:{id:'one',person_type:'user',name:'=اسم <script>اختبار</script>',role:'marketer',team:'الياسمين'},issued_at:'2026-12-10T22:42:19Z',filters:{book:null,from:'2026-12-01',to:null,flow:null,kind:null},total:2,
 summaries:[{book:'wallet',currency:'ل.س',opening:0,total_in:1234.5,total_out:20,closing:1214.5},{book:'investment',currency:'USD',opening:0,total_in:2,total_out:0,closing:2}],
 rows:[{entry_key:'a',at:'2026-12-10T22:42:19Z',book:'wallet',kind:'admin_reward',amount:1234.5,before:0,balance_after:1234.5,currency:'ل.س',actor:'@name',reason:'=HYPERLINK("bad") <img src=x onerror=alert(1)>',detail:{status:'paid',gross:0,source:'reconstructed'},ref_id:'0000123'},
 {entry_key:'b',at:'2026-12-10T22:41:19Z',book:'investment',kind:'unknown_kind',amount:-20,before:100,balance_after:80,currency:'USD',reason:'سطر أول\nسطر ثان',detail:null,ref_id:'+963000'}]};

test('real XLSX retains RTL, numeric cells, text safety, frozen headers and separate account summaries',async()=>{
 const {buildFinancialWorkbook}=await import('../console-financial-export.js');
 const buffer=await buildFinancialWorkbook(Excel,report,l);
 const book=new Excel.Workbook();await book.xlsx.load(buffer);
 assert.deepEqual(book.worksheets.map(s=>s.name),['الحركات','ملخص الأرصدة']);
 const s=book.worksheets[0];
 assert.equal(s.views[0].rightToLeft,true);assert.equal(s.views[0].ySplit,7);
 assert.equal(s.getCell('G8').value,1234.5);assert.equal(s.getCell('G8').type,Excel.ValueType.Number);
 assert.equal(s.getCell('D8').value,report.rows[0].reason);assert.equal(s.getCell('D8').type,Excel.ValueType.String);
 assert.equal(s.getCell('F8').value,'0000123');assert.equal(s.getCell('F9').value,'+963000');
 assert.match(s.getCell('B8').value,/11\/12\/2026, 01:42:19/);
 assert.match(s.getCell('M8').value,/الإجمالي: 0.*مُعاد بناؤه/);
 assert.equal(s.getCell('C9').value,'unknown_kind');
 assert.equal(s.autoFilter,'A7:M9');assert.equal(s.pageSetup.orientation,'landscape');
 assert.equal(book.worksheets[1].getCell('F8').value,1214.5);
 assert.equal(book.worksheets[1].getCell('B9').value,'USD');
 assert.equal(book.worksheets[1].rowCount,9);
});
test('PDF markup escapes untrusted text and preserves full Arabic details and print layout',async()=>{
 const {financialPdfHtml,financialExportRows}=await import('../console-financial-export.js');
 const html=financialPdfHtml(report,l);
 assert.ok(html.includes('dir="rtl"'));assert.ok(html.includes('size:A4 landscape'));
 assert.ok(html.includes('table-header-group'));assert.ok(html.includes('page-break-inside:avoid'));
 assert.ok(html.includes('&lt;script&gt;'));assert.ok(!html.includes('<script>'));
 assert.ok(html.includes('&lt;img'));assert.ok(!html.includes('<img src=x'));
 assert.ok(html.includes('سطر أول\nسطر ثان'));assert.ok(html.includes('مرجع العملية: 0000123'));
 assert.ok(html.includes('قبل فلتر الاتجاه'));assert.ok(html.includes('unknown_kind'));
 assert.throws(()=>financialExportRows({...report,rows:[{...report.rows[0],amount:null}]},l),/قيمة مالية غير صالحة/);
 assert.throws(()=>financialExportRows({...report,rows:[{...report.rows[0],at:'bad'}]},l),/بتاريخ غير صالح/);
});
module.exports={report,l};
