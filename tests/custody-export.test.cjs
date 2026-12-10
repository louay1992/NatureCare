const {test}=require('node:test');const assert=require('node:assert/strict');const Excel=require('exceljs');
test('custody exports preserve precise amounts, literal untrusted text, scope and Damascus snapshot identity',async()=>{
 const {buildCustodyWorkbook,custodyPrintHTML,auditMoney}=await import('../console-custody-export.js');
 const data={run:{id:'saved-123',report_no:32,as_of:'2026-12-11T01:00Z',completed_at:'2026-12-11T01:00:01Z',version:1,attempt:1,trigger:'manual'},scope:'كل الكباتن · كل الحالات',
 rows:[{name:'=HYPERLINK("https://example.test")',captain_id:'one',currency:'ل.س',state:'review',source_total:null,ledger_total:'1234567890123456.12',operational_total:null,ledger_gap:null,operational_gap:null,issue_count:1,entry_count:1,sources:[]}],
 issues:[{name:'<script>alert(1)</script>',currency:'ل.س',family:'order',ref:'x',facts:{order_no:34},reason:'missing_posting',expected:'100.10',actual:'0',gap:'-100.10',entry_count:0}],postings:[]};
 const b=new Excel.Workbook();await b.xlsx.load(await buildCustodyWorkbook(Excel,data));
 assert.equal(b.worksheets.length,5);const s=b.getWorksheet('حسابات الكباتن');assert.equal(s.views[0].rightToLeft,true);assert.equal(s.views[0].ySplit,4);
 assert.equal(s.getCell('B5').type,Excel.ValueType.String);assert.equal(s.getCell('B5').value,data.rows[0].name);assert.equal(s.getCell('F5').value,'1234567890123456.12');assert.equal(s.getCell('E5').value,'غير قابل للمقارنة');assert.equal(b.getWorksheet('الفروق').getCell('G5').value,100.1);
 assert.equal(auditMoney('1234567890123456.12'),'1,234,567,890,123,456.12');assert.match(b.getWorksheet('التقرير').getCell('B6').value,/04:00/);
 const html=custodyPrintHTML(data);assert.ok(!html.includes('<script>'));assert.ok(html.includes('&lt;script&gt;'));assert.match(html,/dir="rtl"/);assert.match(html,/كل الكباتن · كل الحالات/);assert.match(html,/NC-REC-000032/);assert.match(html,/04:00/);assert.match(html,/غير قابل للمقارنة/);
});
