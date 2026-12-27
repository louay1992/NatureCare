// What the quick search finds beside the records: an order by its number, the sections by the names people use for them, and
// what can be started from it (console-daily-search.js).
const test=require('node:test'),assert=require('node:assert/strict');
const load=()=>import('../console-daily-search.js');
const routes=[['home','مساحة العمل','squares-four'],['orders','الطلبات','package'],['catalogue','المنتجات والأصناف','leaf'],['teams','الفرق والمسوّقات','users-three'],
 ['stock','المستودعات والمخزون','warehouse'],['finance','التحصيل والحسابات','wallet'],['followups','متابعة الكباتن','calendar-blank'],['staff','المستخدمون','users-three'],['backups','النسخ الاحتياطي','archive']];

test('an order is asked for by its number, written as people write it',async()=>{
 const {askedNumber}=await load();
 for(const q of ['#5','# 5','طلب 5','الطلب #5','طلب رقم 5','رقم 5'])assert.equal(askedNumber(q),'5',q);
 assert.equal(askedNumber('#1204'),'1204');
 // A bare number can be a phone or a code as well, so it only puts the order of that number first.
 for(const q of ['5','0933','رنا','#','طلب','#5a'])assert.equal(askedNumber(q),null,q);
});

test('the order of the number asked for comes first, and «#5» brings no phone that holds a 5',async()=>{
 const {rankNumber}=await load();
 const items=[{type:'order',title:'#58 · لينا'},{type:'person',title:'سامي'},{type:'order',title:'#8 · هبة'},{type:'order',title:'#5 · نور'},{type:'team-row',title:'#5 · فريق الشام'}];
 assert.deepEqual(rankNumber(items,'5').map(i=>i.title),['#5 · نور','#5 · فريق الشام','#58 · لينا','سامي','#8 · هبة']);
 assert.deepEqual(rankNumber(items,'#5').map(i=>i.title),['#5 · نور','#5 · فريق الشام','#58 · لينا']);
 assert.deepEqual(rankNumber(items,'لينا'),items);
});

test('a section is found by its name and by the other names it goes by',async()=>{
 const {sectionResults}=await load(),found=q=>sectionResults(q,routes).map(r=>r.id);
 for(const q of ['نسخ احتياطي','النسخ الاحتياطية','النسخ الاحتياطي','نسخة احتياطية','backup'])assert.deepEqual(found(q),['backups'],q);
 for(const [q,id] of [['المسوقات','teams'],['مسوقة','teams'],['فريق','teams'],['المخزن','stock'],['مخازن','stock'],['الكتالوج','catalogue'],['المؤجلة','followups'],['حسابات','finance'],['الرئيسية','home'],['مستخدم','staff'],['الطلبيات','orders']])
  assert.ok(found(q).includes(id),q+' finds '+id+', found '+found(q));
 assert.equal(found('الحسابات')[0],'finance','its own name comes before another name of a section');
 assert.deepEqual(found('كلمة غير موجودة'),[]);
 assert.deepEqual(found(''),routes.map(r=>r[0]),'an empty search lists them all');
 assert.deepEqual(sectionResults('نسخ احتياطي',routes.slice(0,8)),[],'a section the account cannot open is not found');
});

test('a word is found in its other endings, and by what the console does for it',async()=>{
 const {sectionResults,commandResults}=await load(),{ROUTES}=await import('../console-model.js'),found=q=>[...sectionResults(q,ROUTES),...commandResults(q,()=>true)].map(r=>r.id);
 for(const [q,id] of [['المستخدمين','staff'],['الموظفين','staff'],['المستخدمو','staff'],['المستثمرين','investments'],['قسيمة','points'],['خصم','catalogue'],['عرض','catalogue'],['مرتجع','orders'],['تقارير','profitability'],['المدفوعات','finance'],['الإشعارات','notifications'],['تسجيل الخروج','logout']])
  assert.ok(found(q).includes(id),q+' finds '+id+', found '+found(q));
});

test('a record is found however its letters are written',async()=>{
 const {searchResults}=await import('../console-model.js');
 const data={products:[{id:'p',name:'زيت الأرغان',price:1}],orders:[{id:'o',order_no:7,customer_name:'هبة قاسم',customer_phone:'0944000007',status:'new'}],teams:[{id:'t',name:'فريق ليلى',join_code:'LEI-1'}]};
 for(const [q,id] of [['زيت الارغان','p'],['زيت الأرغان','p'],['هبه قاسم','o'],['ليلي','t'],['lei-1','t']])assert.deepEqual(searchResults(data,q).filter(r=>r.type!=='route').map(r=>r.id),[id],q);
});

test('a command is found by its words, only where the account may write',async()=>{
 const {commandResults}=await load(),all=()=>true;
 const first=q=>commandResults(q,all)[0]?.title;
 assert.equal(first('طلب جديد'),'طلب جديد');
 assert.equal(first('إضافة منتج'),'منتج جديد');
 assert.equal(first('فاتورة'),'فاتورة جديدة');
 assert.ok(commandResults('جديد',all).length>5);
 assert.deepEqual(commandResults('طلب جديد',route=>route!=='orders'),[]);
 // What belongs to no section is there for every account.
 assert.ok(commandResults('',route=>route===null).every(c=>c.type==='command')&&commandResults('',route=>route===null).length>0);
});
