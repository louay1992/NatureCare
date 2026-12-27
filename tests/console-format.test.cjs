// One way of writing amounts, dates and counts in the whole console (console-format.js).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const format=()=>import('../console-format.js');

test('a number has grouped Latin digits, and zero has no sign',async()=>{
 const {number}=await format();
 assert.deepEqual([159960,0,-0,-0.001].map(v=>number(v)),['159,960','0','0','0']);
});

test('the minus of a loss stays before its number in Arabic text',async()=>{
 const {number}=await format();
 assert.equal(number(-14704),'\u2066-14,704\u2069');
});

test('an amount is the number, then the currency; a loss keeps its minus and zero has none',async()=>{
 const {number,money,amount}=await format(),L='\u2066',P='\u2069';
 assert.deepEqual([159960,0,-0,-0.001,-14704,'12.5',null,'x'].map(v=>number(v)),['159,960','0','0','0',L+'-14,704'+P,'12.5','0','0']);
 assert.deepEqual([money(159960),money(0),money(-0.004),money(-14704),money(30,'دولار')],['159,960 ل.س','0 ل.س','0 ل.س',L+'-14,704'+P+' ل.س','30 دولار']);
 assert.equal(amount(-14704),`<bdi class="nc-amount" dir="rtl">${L}-14,704${P} ل.س</bdi>`);
 assert.equal(amount(5,'<b>'),'<bdi class="nc-amount" dir="rtl">5 &lt;b&gt;</bdi>');
 assert.deepEqual([amount(null),amount(undefined),amount('')],['—','—','—']);
 assert.equal(number(1234.5678,{max:3}),'1,234.568');
 assert.equal(number(2,{min:2}),'2.00');
});

test('a percentage keeps its minus before it',async()=>{
 const {percent}=await format();
 assert.deepEqual([12.34,0,-0.01,-2.5,null,''].map(v=>percent(v)),['12.3%','0%','0%','\u2066-2.5%\u2069','—','—']);
});

test('a percentage of too small a base is a dash that says why',async()=>{
 const {share}=await format();
 assert.equal(share(-2940.8,{base:40,least:1000,why:'المبيعات أقل من أن تُحسب منها نسبة'}),'<span class="nc-no-share" title="المبيعات أقل من أن تُحسب منها نسبة" aria-label="بلا نسبة: المبيعات أقل من أن تُحسب منها نسبة">—</span>');
 assert.equal(share(31.25,{base:4000,least:1000,why:'x'}),'31.3%');
 assert.equal(share(null,{base:4000,least:1000,why:'x'}),'—');
});

test('one short date, one long date, one clock: day, then month, in Latin digits and Damascus time',async()=>{
 const f=await format(),at='2026-12-26T22:39:07Z';
 assert.equal(f.shortDate(at),'27 كانون الأول');
 assert.equal(f.longDate(at),'27 كانون الأول 2026');
 assert.equal(f.clock(at),'01:39');
 assert.equal(f.dateTime(at),'27 كانون الأول، 01:39');
 assert.equal(f.longDateTime(at),'27 كانون الأول 2026، 01:39');
 assert.equal(f.weekDate(at),'الأحد، 27 كانون الأول');
 assert.equal(f.monthName('2026-12-01'),'كانون الأول 2026');
 assert.equal(f.dayKey(at),'2026-12-27');
 assert.equal(f.sheetStamp(at),'2026-12-27 01:39:07');
 // A day without a time is that day, wherever the browser is.
 assert.deepEqual([f.shortDate('2026-01-05'),f.longDate('2026-01-05'),f.dayKey('2026-01-05')],['5 كانون الثاني','5 كانون الثاني 2026','2026-01-05']);
 assert.equal(f.dayRange('2026-12-01','2026-12-27'),'1 – 27 كانون الأول 2026');
 assert.equal(f.dayRange('2026-11-28','2026-12-27'),'28 تشرين الثاني – 27 كانون الأول 2026');
 assert.equal(f.dayRange('2025-12-28','2026-01-03'),'28 كانون الأول 2025 – 3 كانون الثاني 2026');
 assert.equal(f.dayRange('2026-12-27','2026-12-27'),'27 كانون الأول 2026');
 for(const name of ['shortDate','longDate','clock','dateTime','longDateTime','weekDate','monthName'])assert.deepEqual([null,'','x'].map(v=>f[name](v)),['—','—','—'],name);
});

test('elapsed time agrees with its number',async()=>{
 const {ago,span}=await format(),now=Date.parse('2026-12-27T12:00:00Z'),back=m=>ago(now-m*6e4,now),H=60,D=1440;
 assert.deepEqual([0.4,1,2,3,10,11,59,H,2*H,3*H,11*H,23*H,D,2*D,5*D,11*D,30*D].map(back),
  ['الآن','منذ دقيقة','منذ دقيقتين','منذ 3 دقائق','منذ 10 دقائق','منذ 11 دقيقة','منذ 59 دقيقة','منذ ساعة','منذ ساعتين','منذ 3 ساعات','منذ 11 ساعة','منذ 23 ساعة','منذ يوم','منذ يومين','منذ 5 أيام','منذ 11 يومًا','منذ 30 يومًا']);
 assert.equal(back(40*D),'في 17 تشرين الثاني 2026');
 assert.equal(ago(now+3*H*6e4,now),'بعد 3 ساعات');
 assert.equal(ago(null),'');
 assert.deepEqual([[1,'يوم'],[2,'أسبوع'],[24,'ساعة'],[90,'ثانية'],[3,'ثانية']].map(([n,u])=>span(n,u)),['يوم','أسبوعين','24 ساعة','90 ثانية','3 ثوانٍ']);
});

test('a count agrees with its noun and the adjective after it',async()=>{
 const {counted}=await format(),N=[0,1,2,3,10,11,42,99,100,102,103,111,1000,1005];
 const table=[
  [['طلب'],'لا طلبات|طلب واحد|طلبان|3 طلبات|10 طلبات|11 طلبًا|42 طلبًا|99 طلبًا|100 طلب|102 طلب|103 طلبات|111 طلبًا|1,000 طلب|1,005 طلبات'],
  [['فريق','فعّال'],'لا فرق فعّالة|فريق فعّال واحد|فريقان فعّالان|3 فرق فعّالة|10 فرق فعّالة|11 فريقًا فعّالًا|42 فريقًا فعّالًا|99 فريقًا فعّالًا|100 فريق فعّال|102 فريق فعّال|103 فرق فعّالة|111 فريقًا فعّالًا|1,000 فريق فعّال|1,005 فرق فعّالة'],
  [['قطعة','محجوز'],'لا قطع محجوزة|قطعة محجوزة واحدة|قطعتان محجوزتان|3 قطع محجوزة|10 قطع محجوزة|11 قطعة محجوزة|42 قطعة محجوزة|99 قطعة محجوزة|100 قطعة محجوزة|102 قطعة محجوزة|103 قطع محجوزة|111 قطعة محجوزة|1,000 قطعة محجوزة|1,005 قطع محجوزة'],
  [['مسوّقة','مفعّل'],'لا مسوّقات مفعّلات|مسوّقة مفعّلة واحدة|مسوّقتان مفعّلتان|3 مسوّقات مفعّلات|10 مسوّقات مفعّلات|11 مسوّقة مفعّلة|42 مسوّقة مفعّلة|99 مسوّقة مفعّلة|100 مسوّقة مفعّلة|102 مسوّقة مفعّلة|103 مسوّقات مفعّلات|111 مسوّقة مفعّلة|1,000 مسوّقة مفعّلة|1,005 مسوّقات مفعّلات'],
 ];
 for(const [words,line] of table)assert.equal(N.map(n=>counted(n,...words)).join('|'),line);
 // The noun of a pair («طلب سحب») loses the nun of its dual, and the number of eleven to ninety-nine loses its tanween.
 assert.deepEqual([0,1,2,3,11,100].map(n=>counted(n,'طلب','معلّق',{of:'سحب'})),['لا طلبات سحب معلّقة','طلب سحب معلّق واحد','طلبا سحب معلّقان','3 طلبات سحب معلّقة','11 طلب سحب معلّقًا','100 طلب سحب معلّق']);
 // After a verb or a preposition: «إلى مسوّقتين», «حُذف طلبان» but «حذف طلبين».
 assert.deepEqual([0,1,2,3].map(n=>counted(n,'مسوّقة','',{after:true})),['0 مسوّقة','مسوّقة واحدة','مسوّقتين','3 مسوّقات']);
 assert.deepEqual([1,2].map(n=>counted(n,'طلب','',{of:'سحب',after:true})),['طلب سحب واحد','طلبي سحب']);
 assert.deepEqual([2,3].map(n=>counted(n,'كابتن','فعّال',{after:true})),['كابتنين فعّالين','3 كباتن فعّالين']);
 assert.deepEqual([2,3,3].map((n,i)=>counted(n,'كابتن',i===2?'جديد':'فعّال')),['كابتنان فعّالان','3 كباتن فعّالين','3 كباتن جدد']);
 assert.deepEqual([1,2,3,15].map(n=>counted(n,'منتج','آخر')),['منتج آخر واحد','منتجان آخران','3 منتجات أخرى','15 منتجًا آخر']);
 assert.deepEqual([2,3,12].map(n=>counted(n,'دفعة','باقٍ')),['دفعتان باقيتان','3 دفعات باقية','12 دفعة باقية']);
 assert.deepEqual([11,12].map(n=>counted(n,'إجراء')),['11 إجراءً','12 إجراءً']);
 // The number can be marked, and a count that is not a whole number takes the singular.
 assert.equal(counted(3,'طلب','',{mark:x=>`<b>${x}</b>`}),'<b>3</b> طلبات');
 assert.equal(counted(2,'طلب','',{mark:x=>`<b>${x}</b>`}),'<b>طلبان</b>');
 assert.equal(counted(1.5,'طلب'),'1.5 طلب');
 assert.equal(counted(null,'طلب'),'—');
 assert.throws(()=>counted(3,'كلمة غير موجودة'),/console-format/);
});

test('a movement carries its sign, a big number keeps its digits, and a field gets a Damascus stamp',async()=>{
 const {change,exact,fieldStamp,localStamp,counted}=await format(),L='\u2066',P='\u2069';
 assert.deepEqual([change(75000,'ل.س'),change(-10000,'ل.س'),change(0,'ل.س'),change(3)],[L+'+75,000'+P+' ل.س',L+'-10,000'+P+' ل.س','0 ل.س',L+'+3'+P]);
 assert.deepEqual([exact('9007199254740993'),exact('-1234567.5'),exact('0')],['9,007,199,254,740,993',L+'-1,234,567.5'+P,'0']);
 assert.equal(fieldStamp('2026-12-22T09:05:00Z'),'2026-12-22T12:05');
 assert.equal(fieldStamp(''),'');assert.equal(localStamp(''),'');
 assert.deepEqual([1,2,3,11].map(n=>counted(n,'طلب','جارٍ')),['طلب جارٍ واحد','طلبان جاريان','3 طلبات جارية','11 طلبًا جاريًا']);
});
