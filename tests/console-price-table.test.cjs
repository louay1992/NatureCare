// «تعديل الأسعار»: what the price table reads, computes and sends (console-product-prices.js), without a page. The table
// itself is driven by tests/console-price-table-browser.cjs.
const {test}=require('node:test'),assert=require('node:assert/strict');
const load=()=>import('../console-product-prices.js');

test('a price is read as people write it, and what is not one says why',async()=>{
 const {readPrice}=await load(),value=(text,key='price')=>readPrice(text,key).value;
 for(const [text,n] of [['1500',1500],['1,500',1500],['١٬٥٠٠',1500],['۱۵۰۰',1500],['١٢٫٥',12.5],['12.50',12.5],[' 1 500 ل.س ',1500],['ل.س 1,500.',1500],['\u20661,500\u2069',1500],['0',0]])assert.equal(value(text),n,text);
 assert.equal(value('$12.5','price_usd'),12.5);assert.equal(value('20%','profit_cap'),20);assert.equal(value('٢٠٪','profit_cap'),20);
 assert.equal(value('','price_usd'),null);assert.equal(value('','profit_cap'),null);
 const problem=(text,key='price')=>{const r=readPrice(text,key);assert.equal('value' in r,false,text);return r.problem;};
 assert.equal(problem(''),'هذا الحقل مطلوب.');assert.equal(problem('','cost'),'هذا الحقل مطلوب.');
 // A comma that does not separate thousands could be a decimal one: it is asked about, never guessed.
 for(const text of ['ألف','12,5','1,50,000','12-5'])assert.match(problem(text),/المطلوب رقم/);
 assert.match(problem('12.505'),/خانتان/);assert.match(problem('-5'),/أقل رقم مسموح 0/);assert.match(problem('10000000000'),/9,999,999,999\.99/);
 assert.match(problem('1001','profit_cap'),/1,000/);
});
