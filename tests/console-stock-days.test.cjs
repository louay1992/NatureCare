// The plan of a proposed transfer by days (console-stock-days.js): what each cover needs, what is said and what is sent.
const {test}=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const TREE=path.resolve(__dirname,'..');
const load=f=>import(pathToFileURL(path.join(TREE,f)).href);
const item=(id,more)=>({product_id:id,name:id,state:'low',available:0,incoming:0,preparing:0,pack_of:null,pack_size:null,openable:0,daily:null,days_left:null,days_reason:null,source_available:100,source_openable:0,suggested:1,...more});
const draft=(items,more)=>({threshold:3,max_cover:30,warehouse_id:'w',warehouse:'حلب',source_id:'m',source:'المستودع الرئيسي',captains:[{id:'c',name:'سامي'}],total:items.length,items,more:[],boxes:[],waiting:[],...more});
const of=(d,cover,opts)=>load('console-stock-days.js').then(m=>m.plan(d,cover,opts));

test('a cover needs the pieces it sells, less what stands there, is on its way or is being prepared',async()=>{
 const d=draft([item('a',{daily:1.2,incoming:5}),item('b',{daily:1.2,available:3,preparing:4})]);
 const one=async c=>(await of(d,c)).lines.map(l=>l.q);
 assert.deepEqual(await one(7),[4,2]);assert.deepEqual(await one(14),[12,10]);assert.deepEqual(await one(30),[31,29]);
});
test('a rounded product of a decimal is not one piece more, and the days after are not one day less',async()=>{
 const m=await load('console-stock-days.js'),d=draft([item('a',{daily:0.7})]);
 assert.equal((await of(d,10)).lines[0].q,7);assert.equal(m.after({have:0,daily:0.7},7),10);assert.equal(m.after({have:0,daily:null},7),null);
});
test('without a daily rate the quantity lifts the product above the limit',async()=>assert.equal((await of(draft([item('a',{available:2})]),30)).lines[0].q,2));
test('the main warehouse gives what it has; what it has nothing of is bought, or waits for a box to be opened',async()=>{
 const d=draft([item('cut',{daily:2,source_available:5}),item('buy',{daily:2,source_available:0}),item('negative',{daily:2,source_available:-3}),item('box',{daily:2,source_available:0,source_openable:40}),item('fine',{daily:1,available:90})]);
 const p=await of(d,7);
 assert.deepEqual(p.lines.map(l=>[l.product_id,l.q,l.short]),[['cut',5,9]]);assert.deepEqual(p.buy.map(l=>l.product_id),['buy','negative']);
 assert.deepEqual(p.open.map(l=>[l.product_id,l.inBoxes]),[['box',40]]);assert.equal(p.total,5);
});
test('boxes that the transfer sends cannot be opened in the main warehouse',async()=>{
 const sachet=item('s',{pack_of:'b',pack_size:10,daily:2,source_available:0,source_openable:20});
 const d=draft([sachet],{boxes:[item('b',{state:'ok',available:0,source_available:2})]});
 const p=await of(d,7);assert.deepEqual(p.lines.map(l=>[l.product_id,l.q]),[['b',2]]);assert.deepEqual([p.open.length,p.buy.length],[0,1]);
});
test('boxes here count whole and once, and the boxes opened are replaced',async()=>{
 const sachet=item('s',{pack_of:'b',pack_size:10,openable:20,daily:2,available:1});
 const p=await of(draft([sachet],{boxes:[item('b',{state:'ok',available:2})]}),7);
 // 14 sachets: 1 loose and two boxes; the box is left with none and needs four.
 assert.deepEqual(p.lines.map(l=>[l.product_id,l.q,l.opens,l.gives]),[['b',4,0,2]]);
});
test('a typed quantity stays over every cover, zero takes the product out, and what is no number is told apart',async()=>{
 const d=draft([item('a',{daily:2}),item('b',{daily:2})]),hand=new Map([['a','20'],['b','0']]);
 for(const c of [7,14,30]){const p=await of(d,c,{hand});assert.deepEqual(p.lines.map(l=>l.q),[20,0]);assert.equal(p.total,20);}
 assert.ok(Number.isNaN((await of(d,7,{hand:new Map([['a','']])})).lines[0].q));assert.ok(Number.isNaN((await of(d,7,{hand:new Map([['a','2.5']])})).lines[0].q));
});
test('150 lines at most: the first of the server and everything typed, with how many are left',async()=>{
 const d=draft(Array.from({length:150},(_,i)=>item('p'+i,{daily:1})),{more:Array.from({length:12},(_,i)=>item('m'+i,{daily:1}))});
 let p=await of(d,7);assert.deepEqual([p.lines.length,p.left,p.lines.at(-1).product_id],[150,12,'p149']);
 p=await of(d,7,{hand:new Map([['m11','9']])});assert.deepEqual([p.lines.length,p.left,p.lines.at(-1).product_id,p.lines.at(-2).product_id],[150,12,'m11','p148']);
});
test('the note says what was not counted from the sales, cut, typed or added, in 500 letters',async()=>{
 const m=await load('console-stock-days.js'),d=draft([item('شامبو',{daily:2,source_available:3}),item('غسول'),item('زيت',{daily:1})]);
 assert.equal(m.draftNote(await of(d,14),14),'كميات محسوبة لأسبوعين حسب البيع، عدا: شامبو (ينقصه 25)، غسول (مبيعات قليلة)');
 assert.equal(m.draftNote(await of(d,7),7,'اتصال قبل الوصول'),'اتصال قبل الوصول · كميات محسوبة لأسبوع حسب البيع، عدا: شامبو (ينقصه 11)، غسول (مبيعات قليلة)');
 const long=draft(Array.from({length:9},(_,i)=>item('اسم طويل جدًا '.repeat(20)+i)));
 for(const own of ['','ا'.repeat(250),'ا'.repeat(480)])assert.ok(m.draftNote(await of(long,7),7,own).length<=500);
 assert.match(m.draftNote(await of(long,7),7),/ و6 منتجات$/);
});
test('the way in: how many a week sends, in the grammar of each number, and what is bought',async()=>{
 const m=await load('console-stock-days.js'),text=h=>h.replace(/<svg.*?<\/svg>/gs,'').replace(/<[^>]+>/g,' ').replace(/\s+/g,' ').trim();
 const n=(k,{items=[],...more}={})=>draft([...Array.from({length:k},(_,i)=>item('p'+i,{daily:1})),...items],more);
 assert.equal(text(m.entry(n(1),'w')),'مناقلة مقترحة لمنتج واحد');assert.equal(text(m.entry(n(2),'w')),'مناقلة مقترحة لمنتجين');assert.equal(text(m.entry(n(5),'w')),'مناقلة مقترحة لـ5 منتجات');
 const buy=k=>Array.from({length:k},(_,i)=>item('q'+i,{daily:1,source_available:0}));
 assert.match(text(m.entry(n(5,{items:buy(1)}),'w')),/ومنتج واحد يحتاج شراء$/);assert.match(text(m.entry(n(5,{items:buy(2)}),'w')),/ومنتجان يحتاجان شراء$/);
 assert.match(text(m.entry(n(5,{items:buy(4)}),'w')),/و4 منتجات تحتاج شراء$/);assert.equal(text(m.entry(n(0,{items:buy(11)}),'w')),'11 منتجًا يحتاج شراء');
 assert.equal(m.entry(n(0),'w'),'');
 assert.match(m.entry(n(0,{waiting:[{id:'t',transfer_no:118,status:'draft'}]}),'w'),/data-action="transfer-view"[^>]*data-value="t"/);
});
