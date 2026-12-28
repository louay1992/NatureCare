// «تعديل الأسعار»: the prices of several products in one table, from the ticks of the list to the answer of the server:
// node tests/console-price-table-browser.cjs. PRICES_PART=1|2 runs a half of it.
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,weakText,DESK,PHONE,uuid}=require('./console-live-harness.cjs');
const tidy=text=>text.replace(/[\u2066-\u2069\u200e\u200f]/g,'').replace(/\s+/g,' ').trim();
/** The server as admin_product_prices_save answers it (20261231035600_product_prices.sql); `window.shop` is its shelf. */
function server({more=2,published=false}={}){
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),RATE=15000;
 const product=(n,name,x)=>({id:id(n),name,category_id:id(50),category:'العناية بالبشرة',price:2500,price_usd:null,cost:1000,cost_usd:null,manual_prices:true,marketer_profit_cap:20,max_order_qty:null,marketer_points:0,supervisor_points:0,sales_unit:'قطعة',
  active:true,app_published:published,archived_at:null,summary:'',description:'',usage:'',ingredients:'',warnings:'',tags:[],updated_at:'2026-12-01T08:00:00Z',created_at:'2026-11-01T08:00:00Z',media:[],collections:[],complements:[],alternatives:[],issues:[],status:published?'published':'draft',
  stock:{on_hand:100,reserved:0},sold_30d:0,published_at:null,fresh:false,popular_rank:null,...x});
 const shop=window.shop={rate:RATE,saves:{},stopped:{},products:[product(1,'كريم الورد الدمشقي'),
  product(2,'زيت الأرغان المغربي',{price:37500,cost:30000,offer:{id:id(60),title:'عرض الأسبوع',discount_type:'percent',discount_value:10,admin_price:33750}}),
  product(3,'سيروم فيتامين سي',{price:30000,price_usd:2,cost:10000,manual_prices:false}),
  product(4,'صابون الغار · ورد',{family_name:'صابون الغار',option_name:'الرائحة',option_value:'ورد',option_position:0,category_id:id(51),category:'العناية بالجسم'}),
  product(5,'صابون الغار · ليمون',{family_id:id(4),family_name:'صابون الغار',option_name:'الرائحة',option_value:'ليمون',option_position:1,category_id:id(51),category:'العناية بالجسم'}),
  product(6,'علبة كريم الورد الدمشقي',{pack_of:id(1),pack_size:12,price:27500,cost:12000,category_id:id(51),category:'العناية بالجسم'}),
  ...Array.from({length:more},(_,i)=>product(100+i,'منتج '+(i+1),{price:1000+i,cost:500}))]};
 const find=x=>shop.products.find(p=>p.id===x),fail=(code,message)=>Promise.reject(Object.assign(Error(message),{code}));
 const prices=p=>({price:p.price,price_usd:p.price_usd,cost:p.cost,cost_usd:p.cost_usd,fx:!p.manual_prices&&p.price_usd!=null,profit_cap:p.marketer_profit_cap});
 const under=(o,price)=>{const v=o.discount_type==='percent'?price*(1-o.discount_value/100):price-o.discount_value;return v>0&&v<price?Math.round(v*100)/100:null;};
 function one({id:x,was,set},preview){
  const p=find(x),row=(state,reason,o)=>({id:x,name:p?.name??null,state,reason:reason||null,main_id:null,changes:[],current:p&&!p.family_id?prices(p):null,options:p?.option_value&&!p.family_id?shop.products.filter(q=>q.id===x||q.family_id===x).length:0,
   margin_old:p&&!p.family_id?p.price-p.cost:null,margin_new:null,below_cost:false,offer:null,teams_stopped:0,...o});
  if(!p)return row('refused','المنتج غير موجود');
  if(p.family_id)return row('refused','السعر واحد لكل خيارات المنتج؛ يُعدَّل من المنتج الأساسي',{main_id:p.family_id});
  const before=prices(p),holds=o=>Object.entries(o).every(([k,v])=>before[k]===v);
  if(holds(set))return row('already');
  if(!holds(was))return row('refused','تغيّر سعر المنتج بعد فتح الجدول؛ يلزم تحديثه قبل الحفظ');
  const next={...before,...set};
  if(next.fx){if(next.price!==before.price)return row('refused','سعر الليرة يُحسب آليًا من سعر الدولار؛ يلزم تعديل سعر الدولار أو إيقاف الحساب الآلي');
   if(shop.rate==null||next.price_usd==null)return row('refused','يلزم سعر الدولار وسعر الصرف للتسعير الآلي');next.price=Math.round(next.price_usd*shop.rate*100)/100;}
  if(next.price==null||next.cost==null||[next.price,next.cost,next.price_usd,next.cost_usd].some(v=>v!=null&&(v<0||v>9999999999.99)))return row('refused','راجع أسعار المنتج وتكلفته');
  if(next.profit_cap!=null&&(next.profit_cap<0||next.profit_cap>1000))return row('refused','سقف إضافة المسوّقة من 0 إلى 1000٪');
  if(p.app_published&&(!p.active||next.profit_cap==null))return row('refused','للنشر: منتج وصنف فعالان وسقف ربح وحدود مشرفة محددة');
  const changes=['price','price_usd','cost','cost_usd','fx','profit_cap'].filter(k=>before[k]!==next[k]).map(k=>({field:k,old:before[k],new:next[k]}));
  const offer=p.offer?{title:p.offer.title,old:under(p.offer,before.price),new:under(p.offer,next.price)}:null;
  if(!preview){Object.assign(p,{price:next.price,price_usd:next.price_usd,cost:next.cost,cost_usd:next.cost_usd,manual_prices:!next.fx,marketer_profit_cap:next.profit_cap});if(p.offer)p.offer={...p.offer,admin_price:offer.new??next.price};
   for(const q of shop.products)if(q.family_id===x)Object.assign(q,{price:p.price,price_usd:p.price_usd,cost:p.cost,cost_usd:p.cost_usd,manual_prices:p.manual_prices,marketer_profit_cap:p.marketer_profit_cap});}
  return row(preview?'ready':'done',null,{changes,current:before,margin_new:next.price-next.cost,below_cost:next.price<next.cost||offer?.new!=null&&offer.new<next.cost,offer,teams_stopped:shop.stopped[x]||0});
 }
 window.replies={
  admin_catalogue:()=>({products:shop.products,collections:[],tags:[],rankings:null,price_guidance:{},marketer_tiers:{enabled:false,product_ids:[]}}),
  commerce_admin_data:()=>({categories:[{id:id(50),name:'العناية بالبشرة',active:true,position:0},{id:id(51),name:'العناية بالجسم',active:true,position:1}],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}}),
  admin_product_prices_save({p_items:items,p_request:request,p_preview:asked}){
   const preview=asked??true;
   if(window.access&&window.access.role!=='full'&&!window.access.perms.includes('console:catalogue:write'))return fail('PT403','غير مسموح');
   if(!Array.isArray(items)||items.some(i=>!i.id||!i.set||!i.was||!('price' in i.was)||Object.keys(i.set).some(k=>!(k in i.was))))return fail('PT400','قائمة الأسعار غير صالحة');
   if(!items.length)return fail('PT400','لم يُحدَّد أي منتج');
   if(items.length>100)return fail('PT400','الحد 100 منتج في المرة الواحدة');
   if(new Set(items.map(i=>i.id)).size<items.length)return fail('PT400','تكرّر منتج في القائمة');
   const sent=JSON.stringify(items);
   if(!preview){if(!request)return fail('PT400','معرف العملية مطلوب');const kept=shop.saves[request];if(kept)return kept.sent===sent?kept.answer:fail('PT409','معرف العملية استُخدم لبيانات مختلفة');}
   const results=items.map(i=>one(i,preview)),n=s=>results.filter(r=>r.state===s).length,answer={preview,rate:shop.rate,ready:n('ready'),done:n('done'),already:n('already'),refused:n('refused'),results};
   if(!preview)shop.saves[request]={sent,answer};
   // What a test has the server do with this answer: hold it, or lose it.
   return window.answering?window.answering(answer,{preview,items}):answer;
  }};
}
const rows=(page,size)=>page.locator(size.width>760?'#page tr.product-row':'#page .cat-line').first().waitFor();
async function catalogue(t,arg={},{size=DESK,options,hash='catalogue',ready=true}={}){
 const page=await open(t,hash,{size,options,setup:arg.setup||server,arg});
 await rows(page,size);if(ready)await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_product_prices_save'));
 return page;
}
const tick=async(page,...names)=>{for(const name of names)await page.locator('#page tbody tr',{hasText:name}).locator('[data-select-product],[data-select-family]').first().check();};
const start=page=>page.locator('.bulk-bar [data-action=prices-open]'),table=page=>page.locator('#sheet[open] #price-table');
const line=(page,name)=>table(page).locator('.prices-line',{hasText:name}),cell=(page,name,key='price')=>line(page,name).locator(`[data-price=${key}]`);
const note=async(page,name,key='price')=>tidy(await line(page,name).locator(`[data-cell=${key}] .prices-note`).innerText());
const foot=page=>table(page).locator('.prices-foot'),review=page=>foot(page).getByRole('button',{name:'مراجعة'}),save=page=>foot(page).locator('[data-action=prices-save]');
const error=page=>page.locator('#prices-error'),said=(page,text)=>page.locator('.nc-message',{hasText:text});
const asked=page=>page.evaluate(()=>window.calls.filter(c=>c[0]==='admin_product_prices_save').slice(1).map(c=>c[1]));
/** Where the keyboard is: the column and the product. */
const at=page=>page.evaluate(()=>{const a=document.activeElement;return a.dataset.price?a.dataset.price+' '+a.closest('tr').dataset.line:a.textContent.trim()||a.id||a.nodeName;});
const shelf=(page,n)=>page.evaluate(x=>{const p=shop.products.find(p=>p.id===x);return [p.price,p.price_usd,p.cost,p.marketer_profit_cap,p.manual_prices];},uuid(n));
const diffs=async page=>(await table(page).locator('.prices-diffs>li').allInnerTexts()).map(tidy);
async function openTable(page,...names){await tick(page,...names);await start(page).click();await table(page).waitFor();}
async function paste(page,text){await page.evaluate(text=>{const data=new DataTransfer();data.setData('text/plain',text);const e=new ClipboardEvent('paste',{clipboardData:data,bubbles:true,cancelable:true});if(document.activeElement.dispatchEvent(e))document.execCommand('insertText',false,text);},text);}
const part=(n,name,run)=>{if(!process.env.PRICES_PART||process.env.PRICES_PART===String(n))test(name,run);};

describe('the prices of several products',{concurrency:2},()=>{
part(1,'a rate that changed after the review is another price, and the answer says which',async t=>{
 const page=await catalogue(t);await openTable(page,'سيروم');await cell(page,'سيروم','price_usd').click();await page.keyboard.type('3');await review(page).click();await save(page).waitFor();
 await page.evaluate(()=>{shop.rate+=1000;});await save(page).click();
 await said(page,/حُفظت أسعار منتج واحد: سيروم فيتامين سي\. تغيّر سعر الصرف بعد المراجعة، فصار سعر سيروم فيتامين سي 48,000 ل\.س\./).waitFor();
});

part(1,'from the ticks to the answer: only what changed is reviewed, saved once, and seen in the list',async t=>{
 const page=await catalogue(t);
 assert.equal(await page.locator('[data-action=prices-open]').count(),0,'no tick, no table');
 await openTable(page,'كريم الورد','زيت الأرغان','سيروم','منتج 1');
 assert.equal(tidy(await page.locator('#sheet .sheet-head').innerText()).includes('تعديل الأسعار 4 منتجات'),true);
 // In the order of the list, each present price in its own box.
 assert.deepEqual((await table(page).locator('.prices-name b').allInnerTexts()).map(tidy),['كريم الورد الدمشقي','زيت الأرغان المغربي','سيروم فيتامين سي','منتج 1']);
 assert.equal(await cell(page,'كريم الورد').inputValue(),'2,500');assert.equal(await at(page),'price 0');
 await page.keyboard.type('٣٠٠٠');assert.equal(await cell(page,'كريم الورد').inputValue(),'3000');
 await page.keyboard.press('Enter');assert.equal(await cell(page,'كريم الورد').inputValue(),'3,000');
 assert.equal(await note(page,'كريم الورد'),'الحالي 2,500 ل.س +20%');
 await page.keyboard.type('36,000');
 assert.equal(tidy(await line(page,'زيت الأرغان').locator('[data-gain]').innerText()),'6,000 ل.س 16.7% من السعر');
 // The price in pounds that follows the dollar is not typed: its dollar price is.
 assert.equal(await cell(page,'سيروم').evaluate(e=>e.readOnly),true);assert.equal(await note(page,'سيروم'),'آلي من سعر الدولار');
 await cell(page,'سيروم','price_usd').click();await page.keyboard.type('2.5');
 assert.equal(await cell(page,'سيروم').inputValue(),'37,500');
 assert.equal(tidy(await foot(page).locator('.prices-count').innerText()),'تعديل في 3 منتجات');
 await review(page).click();await save(page).waitFor();
 assert.deepEqual(await asked(page),[{p_items:[{id:uuid(1),was:{price:2500},set:{price:3000}},{id:uuid(2),was:{price:37500},set:{price:36000}},{id:uuid(3),was:{price:30000,price_usd:2},set:{price_usd:2.5}}],p_request:null,p_preview:true}]);
 assert.deepEqual(await shelf(page,1),[2500,null,1000,20,true],'nothing is saved yet');
 const seen=await diffs(page);assert.equal(seen.length,3,'only what changes');
 assert.match(seen[0],/كريم الورد الدمشقي .*سعر البيع الحالي 2,500 ل\.س الجديد 3,000 ل\.س \+20%/);
 assert.match(seen[2],/سعر البيع الحالي 30,000 ل\.س الجديد 37,500 ل\.س \+25% سعر البيع بالدولار الحالي 2 \$ الجديد 2\.5 \$/);
 assert.match(tidy(await foot(page).locator('.prices-count').innerText()),/^تتغيّر أسعار 3 منتجات/);
 assert.equal(await at(page),'حفظ 3 منتجات');await page.keyboard.press('Enter');
 await said(page,'حُفظت أسعار 3 منتجات: كريم الورد الدمشقي، زيت الأرغان المغربي، سيروم فيتامين سي.').waitFor();
 assert.equal(await page.locator('#sheet[open]').count(),0);
 const sent=await asked(page);assert.equal(sent.length,2);assert.deepEqual(sent[1].p_items,sent[0].p_items,'the save is what was reviewed');assert.match(sent[1].p_request,/^[0-9a-f-]{36}$/);assert.equal(sent[1].p_preview,false);
 await page.locator('#page tr.product-row',{hasText:'كريم الورد الدمشقي'}).first().filter({hasText:'3,000'}).waitFor();
 assert.equal(await page.locator('.bulk-bar').count(),0,'the ticks of the table are done with');
});

part(1,'the keyboard moves in the table as in a spreadsheet, and Escape gives a price back before it leaves',async t=>{
 const page=await catalogue(t);await openTable(page,'كريم الورد','زيت الأرغان','منتج 1');
 await page.keyboard.press('Tab');assert.equal(await at(page),'price_usd 0');
 await page.keyboard.press('ArrowRight');assert.equal(await at(page),'price 0');await page.keyboard.press('ArrowLeft');assert.equal(await at(page),'price_usd 0');
 await page.keyboard.press('ArrowDown');assert.equal(await at(page),'price_usd 1');await page.keyboard.press('ArrowUp');await page.keyboard.press('ArrowRight');
 await page.keyboard.press('Enter');assert.equal(await at(page),'price 1');await page.keyboard.press('Shift+Enter');assert.equal(await at(page),'price 0');
 // Inside a price the arrows move its cursor.
 await page.keyboard.press('End');await page.keyboard.press('ArrowLeft');assert.equal(await at(page),'price 0');await page.keyboard.type('9');assert.equal(await cell(page,'كريم الورد').inputValue(),'2,5090');
 await page.keyboard.press('Escape');assert.equal(await cell(page,'كريم الورد').inputValue(),'2,500');assert.equal(await table(page).count(),1);
 await cell(page,'منتج 1').click();await page.keyboard.type('1200');await page.keyboard.press('Enter');assert.equal(await at(page),'مراجعة');
 // The present price typed again is no change.
 await cell(page,'كريم الورد').click();await page.keyboard.type('2500');await page.keyboard.press('Tab');
 assert.equal(tidy(await foot(page).locator('.prices-count').innerText()),'تعديل في منتج واحد');
 await line(page,'منتج 1').getByRole('button',{name:'إعادة الأسعار الحالية'}).click();
 assert.equal(await cell(page,'منتج 1').inputValue(),'1,000');assert.equal(tidy(await foot(page).locator('.prices-count').innerText()),'لا تعديل بعد');
 await review(page).click();assert.equal(tidy(await error(page).innerText()),'لم يتغيّر أي سعر بعد.');assert.equal((await asked(page)).length,0);
 await cell(page,'كريم الورد').press('Escape');await page.waitForFunction(()=>!document.querySelector('#sheet').open);
});

part(1,'a column of a spreadsheet fills the prices, a change by percent shows what it would do, and both are taken back',async t=>{
 const page=await catalogue(t);await openTable(page,'كريم الورد','زيت الأرغان','سيروم','منتج 1');
 await paste(page,'٣٬٠٠٠\r\n38,000 ل.س\r\n99\r\nمجاني\r\n5\r\n');
 assert.deepEqual(await table(page).locator('[data-price=price]').evaluateAll(list=>list.map(e=>e.value)),['3,000','38,000','30,000','مجاني']);
 assert.equal(tidy(await table(page).locator('.prices-said').innerText()),'مُلئت 3 خانات. لم يُلصق: سعر آلي من الدولار: 1 · بلا خانة تقابلها: 1. تراجع');
 assert.match(await note(page,'منتج 1'),/المطلوب رقم/);
 await table(page).getByRole('button',{name:'تراجع'}).click();
 assert.deepEqual(await table(page).locator('[data-price=price]').evaluateAll(list=>list.map(e=>e.value)),['2,500','37,500','30,000','1,000']);
 const tool=table(page).getByRole('button',{name:'تغيير بنسبة أو مبلغ'});await tool.click();
 assert.equal(await table(page).getByRole('button',{name:'تطبيق على الجدول'}).isDisabled(),true);
 await page.keyboard.type('١٠');await table(page).locator('[data-tool=step]').selectOption('500');
 const would=async()=>tidy(await table(page).locator('#prices-would').innerText());
 assert.match(await would(),/^يتغيّر سعر البيع في منتجين كريم الورد الدمشقي الحالي 2,500 الجديد 3,000 زيت الأرغان المغربي الحالي 37,500 الجديد 41,500 يبقى كما هو · سعر آلي من الدولار: 1 · السعر نفسه: 1$/);
 assert.equal(await cell(page,'كريم الورد').inputValue(),'2,500','it only shows');
 await table(page).getByRole('radio',{name:'خفض'}).check();await table(page).getByRole('radio',{name:'مبلغ'}).check();
 await table(page).locator('[data-tool=by]').fill('2000');assert.match(await would(),/كريم الورد الدمشقي الحالي 2,500 الجديد 500 .*خارج المسموح: 1 أقل من التكلفة: 1/);
 await table(page).getByRole('radio',{name:'رفع'}).check();await table(page).locator('[data-tool=by]').press('Enter');
 assert.deepEqual(await table(page).locator('[data-price=price]').evaluateAll(list=>list.map(e=>e.value)),['4,500','39,500','30,000','3,000']);
 assert.equal(tidy(await table(page).locator('.prices-said').innerText()),'تغيّر سعر البيع في 3 منتجات. تراجع');
 await table(page).getByRole('button',{name:'تراجع'}).click();assert.equal(tidy(await foot(page).locator('.prices-count').innerText()),'لا تعديل بعد');
});

part(1,'a bad price is marked where it stands with its reason, and one that loses money is told before the save',async t=>{
 const page=await catalogue(t,{published:true});await openTable(page,'كريم الورد','زيت الأرغان','سيروم');
 await page.keyboard.type('12,5');await page.keyboard.press('Enter');
 assert.equal(await cell(page,'كريم الورد').getAttribute('aria-invalid'),'true');assert.match(await note(page,'كريم الورد'),/^الحالي 2,500 ل\.س المطلوب رقم، مثل 12,500 أو 12\.5\.$/);
 assert.equal(await cell(page,'كريم الورد').evaluate(e=>document.getElementById(e.getAttribute('aria-describedby')).textContent.includes('المطلوب رقم')),true);
 await page.keyboard.type('32000');await page.keyboard.press('Enter');
 assert.match(await note(page,'زيت الأرغان'),/بعرض «عرض الأسبوع» يصبح السعر 28,800 ل\.س، أقل من التكلفة\./);assert.equal(await cell(page,'زيت الأرغان').getAttribute('aria-invalid'),null,'a caution is not a refusal');
 assert.equal(await page.locator('[data-price=profit_cap]').count(),0);
 await cell(page,'سيروم','cost').fill('-1');await cell(page,'سيروم','cost').press('Tab');assert.match(await note(page,'سيروم','cost'),/أقل رقم مسموح/);
 await review(page).click();
 assert.equal(await at(page),'price 0','the first of them has the keyboard');assert.equal(tidy(await error(page).innerText()),'يلزم تصحيح الأسعار المعلّمة قبل المراجعة.');assert.match(tidy(await foot(page).locator('.prices-count').innerText()),/يلزم تصحيح 2/);
 assert.equal((await asked(page)).length,0);
 await page.keyboard.type('900');await cell(page,'سيروم','cost').fill('100');await page.keyboard.press('Tab');
 assert.match(await note(page,'كريم الورد'),/أقل من التكلفة بـ 100 ل\.س\./);
 await page.evaluate(x=>{shop.stopped[x]=2;},uuid(1));await review(page).click();await save(page).waitFor();
 const [first,second]=await diffs(page);
 assert.match(first,/أقل من التكلفة بـ 100 ل\.س\. الفرق كبير عن السعر الحالي \(-64%\)\. يلزم التحقق من عدد الأصفار\. يتوقف البيع في فريقين: الربح الثابت خارج الحدود\./);
 assert.match(second,/بعرض «عرض الأسبوع» يصبح السعر 28,800 ل\.س، أقل من التكلفة\./);
 assert.match(tidy(await foot(page).locator('.prices-count').innerText()),/أقل من التكلفة: 2/);
 assert.deepEqual(await weakText(page,'#price-table'),[]);
});

part(2,'a price that somebody else changed is shown and never overwritten, and what is refused stays for correction',async t=>{
 const page=await catalogue(t);await openTable(page,'كريم الورد','زيت الأرغان','منتج 1','منتج 2');
 for(const price of ['3000','40000','1500','1600']){await page.keyboard.type(price);await page.keyboard.press('Enter');}
 await page.evaluate(x=>{shop.products.find(p=>p.id===x).price=2700;},uuid(1));
 await review(page).click();await save(page).waitFor();
 const refused=table(page).locator('.prices-group',{hasText:'لا يُحفظ قبل تصحيحه'});
 assert.match(tidy(await refused.innerText()),/كريم الورد الدمشقي .*تغيّر أثناء العمل هنا: سعر البيع كان 2,500 ل\.س وصار 2,700 ل\.س\. يلزم التحقق ثم المراجعة من جديد\./);
 assert.equal(tidy(await save(page).innerText()),'حفظ 3 منتجات');
 // It changes between the review and the save too.
 await page.evaluate(x=>{shop.products.find(p=>p.id===x).price=1001.5;},uuid(100));
 await save(page).click();await review(page).waitFor();
 assert.equal(await table(page).locator('.prices-line').count(),2,'what is saved leaves the table');
 assert.equal(tidy(await table(page).locator('.prices-said').innerText()),'حُفظت أسعار منتجين: زيت الأرغان المغربي، منتج 2. لم يُحفظ منتجان، والسبب عند السعر.');
 assert.deepEqual([(await shelf(page,1))[0],(await shelf(page,2))[0],(await shelf(page,100))[0]],[2700,40000,1001.5],'nobody is overwritten');
 // What she typed is still there, beside the price it is compared with now.
 assert.equal(await cell(page,'كريم الورد').inputValue(),'3,000');assert.match(await note(page,'كريم الورد'),/^الحالي 2,700 ل\.س \+11\.1% تغيّر أثناء العمل هنا/);assert.match(await note(page,'منتج 1'),/كان 1,000 ل\.س وصار 1,001\.5 ل\.س/);
 await review(page).click();await save(page).waitFor();assert.equal(tidy(await save(page).innerText()),'حفظ منتجين');await save(page).click();
 await said(page,'حُفظت أسعار منتجين').waitFor();assert.deepEqual([(await shelf(page,1))[0],(await shelf(page,100))[0]],[3000,1500]);
 const saves=(await asked(page)).filter(a=>!a.p_preview);assert.equal(new Set(saves.map(a=>a.p_request)).size,2,'another save is another request');
});

part(2,'«تصحيح» opens the refused price, Back returns to the table, and a reason of the server stands at its cell',async t=>{
 const page=await catalogue(t);await openTable(page,'كريم الورد','سيروم','منتج 1');
 await page.evaluate(()=>{shop.rate=null;});
 await cell(page,'سيروم','price_usd').click();await page.keyboard.type('3');await cell(page,'منتج 1').click();await page.keyboard.type('1500');
 await review(page).click();await table(page).getByRole('button',{name:'تصحيح'}).click();
 assert.equal(await at(page),'price_usd 1');assert.match(await note(page,'سيروم','price_usd'),/يلزم سعر الدولار وسعر الصرف للتسعير الآلي\./);
 // The switch lets the price be typed instead.
 await line(page,'سيروم').locator('[data-price-auto]').uncheck();await cell(page,'سيروم').click();await page.keyboard.type('45000');
 await review(page).click();await save(page).waitFor();await page.goBack();await review(page).waitFor();assert.equal(await cell(page,'سيروم').inputValue(),'45,000');
 await review(page).click();await save(page).waitFor();assert.match((await diffs(page)).join(),/حساب سعر الليرة الحالي آلي الجديد يدوي/);
 await page.keyboard.press('Escape');await review(page).waitFor();assert.equal(await table(page).count(),1);
 // Nothing at all to save: the reason is told in the table itself.
 await line(page,'منتج 1').getByRole('button',{name:'إعادة الأسعار الحالية'}).click();await line(page,'سيروم').getByRole('button',{name:'إعادة الأسعار الحالية'}).click();
 await cell(page,'كريم الورد').click();await page.keyboard.type('4000');await page.evaluate(x=>{shop.products.splice(shop.products.findIndex(p=>p.id===x),1);},uuid(1));
 await review(page).click();await error(page).filter({hasText:'لا يمكن حفظ منتج واحد قبل التصحيح. السبب عند السعر.'}).waitFor();
 assert.match(tidy(await line(page,'كريم الورد').locator('.prices-reason').innerText()),/المنتج غير موجود\./);
});

part(2,'a lost answer is asked again with the same request, and a failure keeps what was typed',async t=>{
 const page=await catalogue(t);await openTable(page,'كريم الورد','منتج 1');
 await page.keyboard.type('3000');await page.evaluate(()=>{window.answering=()=>Promise.reject(Error('Failed to fetch'));});
 await review(page).click();await error(page).filter({hasText:/\S/}).waitFor();assert.equal(await cell(page,'كريم الورد').inputValue(),'3,000');assert.equal(await review(page).isEnabled(),true);
 await page.evaluate(()=>{window.answering=null;});await review(page).click();await save(page).waitFor();
 // The server saves, and its answer is lost on the way.
 await page.evaluate(()=>{window.answering=()=>Promise.reject(Error('Failed to fetch'));});await save(page).click();
 await error(page).filter({hasText:'لم يصل جواب الخادم، وقد تكون الأسعار حُفظت. إعادة المحاولة آمنة: الحفظ لا يتكرر.'}).waitFor();
 assert.equal(tidy(await save(page).innerText()),'إعادة المحاولة');
 await page.evaluate(()=>{window.answering=null;});await save(page).click();await said(page,'حُفظت أسعار منتج واحد: كريم الورد الدمشقي.').waitFor();
 const saves=(await asked(page)).filter(a=>!a.p_preview);assert.equal(saves.length,2);assert.deepEqual(saves[1],saves[0]);assert.equal(await page.evaluate(()=>Object.keys(shop.saves).length),1);
});

part(2,'a slow answer locks what it is about, says so, and one press is one save',async t=>{
 const page=await catalogue(t);await openTable(page,'كريم الورد');await page.keyboard.type('3000');
 const hold=()=>page.evaluate(()=>{window.held=new Promise(r=>{window.release=r;});window.answering=a=>window.held.then(()=>a);});
 await hold();await review(page).click();await foot(page).getByText('جارٍ الفحص…').waitFor();assert.equal(await table(page).locator('[data-part=table]').evaluate(e=>e.inert),true);
 await page.evaluate(()=>release());await save(page).waitFor();
 // The second press of a double one lands where «حفظ» has just come: it is not a save (console-feedback.js).
 const {x,y,width,height}=await save(page).boundingBox();await page.mouse.move(x+width/2,y+height/2);await page.mouse.down({clickCount:2});await page.mouse.up({clickCount:2});assert.equal(await save(page).getAttribute('aria-busy'),null);
 await hold();await save(page).evaluate(b=>{b.click();b.click();});await foot(page).getByText('جارٍ الحفظ…').waitFor();
 assert.equal(await foot(page).getByRole('button',{name:'رجوع'}).isDisabled(),true);await page.keyboard.press('Escape');assert.equal(await page.locator('#sheet[open]').count(),1);
 await page.evaluate(()=>release());await said(page,'حُفظت أسعار منتج واحد').waitFor();assert.equal((await asked(page)).filter(a=>!a.p_preview).length,1);
});

part(1,'typed prices are not lost by leaving, and what was taken back is not asked about',async t=>{
 const page=await catalogue(t);await openTable(page,'كريم الورد','منتج 1');await page.keyboard.type('3000');await page.keyboard.press('Enter');
 await page.keyboard.press('Escape');const question=page.locator('#confirm[open]');await question.filter({hasText:'مغادرة التعديل؟'}).waitFor();
 await question.getByRole('button',{name:'متابعة التعديل'}).click();assert.equal(await cell(page,'كريم الورد').inputValue(),'3,000');
 // From the review too.
 await review(page).click();await save(page).waitFor();await page.locator('#sheet .sheet-head [data-action=close]').click();await question.getByRole('button',{name:'مغادرة دون حفظ'}).click();
 await page.waitForFunction(()=>!document.querySelector('#sheet').open);assert.deepEqual((await shelf(page,1))[0],2500);
 assert.equal(await page.locator('.bulk-bar b').first().innerText(),'منتجان محددان','the ticks stay');
 await start(page).click();assert.equal(await cell(page,'كريم الورد').inputValue(),'2,500');
 await page.keyboard.type('9');await page.keyboard.press('Escape');await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#sheet').open);
});

part(2,'options and boxes stand as the server prices them, a category opens whole, and more than a hundred wait',async t=>{
 const page=await catalogue(t,{more:103});
 await openTable(page,'صابون الغار','علبة كريم');assert.equal(await table(page).locator('.prices-line').count(),2,'one line for the options of a product');
 assert.match(tidy(await line(page,'صابون الغار').locator('.prices-name').innerText()),/خياران بالسعر نفسه/);assert.match(tidy(await line(page,'علبة كريم').locator('.prices-name').innerText()),/علبة من 12 ظرفًا، بسعر مستقل/);
 assert.match(tidy(await table(page).locator('.prices-about').innerText()),/السعر واحد لكل خيارات المنتج، فلكل منتج سطر\. حد الطلب والنقاط في ملف المنتج، والعروض في تبويبها\./);
 await cell(page,'صابون الغار').click();await page.keyboard.type('2600');await review(page).click();await save(page).click();await said(page,'حُفظت أسعار منتج واحد: صابون الغار.').waitFor();
 assert.equal((await shelf(page,5))[0],2600);
 await page.locator('#page [data-select-all]').check();await start(page).click();await table(page).waitFor();
 assert.equal(await table(page).locator('.prices-line').count(),100);assert.match(tidy(await table(page).locator('.prices-about').innerText()),/في الجدول أول 100 منتج، وبقي 8 منتجات للجدول التالي\./);
 await cell(page,'منتج 1').first().click();await page.keyboard.type('1100');await review(page).click();await save(page).click();
 await said(page,'بقي 8 منتجات محددة.').getByRole('button',{name:'الجدول التالي'}).click();await table(page).waitFor();assert.equal(await table(page).locator('.prices-line').count(),8);
 await page.locator('#sheet .sheet-head [data-action=close]').click();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 await page.getByRole('tab',{name:'الأصناف'}).click();
 await page.getByRole('button',{name:'تعديل أسعار صنف العناية بالجسم'}).click();await table(page).waitFor();assert.deepEqual((await table(page).locator('.prices-name b').allInnerTexts()).map(tidy),['صابون الغار','علبة كريم الورد الدمشقي']);
});

part(1,'on a phone each product is a card with its own fields, and nothing leaves the screen',async t=>{
 const page=await catalogue(t,{},{size:PHONE});
 await page.locator('[data-select-product],[data-select-family]').first().check();await page.locator('[data-select-product]').nth(1).check();
 const bar=page.locator('.bulk-bar');await start(page).waitFor();
 assert.equal(await bar.evaluate(b=>[...b.querySelectorAll('.button,summary')].filter(e=>e.checkVisibility()).every(e=>{const r=e.getBoundingClientRect();return r.height>=44&&r.left>=0&&r.right<=innerWidth;})),true);
 await start(page).click();await table(page).waitFor();
 assert.equal(await page.evaluate(()=>document.activeElement.matches('input')),false,'the keyboard waits for a press');
 const small=await table(page).evaluate(f=>[...f.querySelectorAll('input:not([type=checkbox]):not([type=radio]),button,label')].filter(e=>e.getClientRects().length).map(e=>[e.className||e.dataset.price,e.getBoundingClientRect(),getComputedStyle(e)]).filter(([,r,s])=>r.height<44||r.left<0||r.right>innerWidth||parseFloat(s.fontSize)<13).map(([n,r])=>n+' '+r.height));
 assert.deepEqual(small,[]);assert.equal(await cell(page,'كريم الورد').evaluate(e=>[e.inputMode,parseFloat(getComputedStyle(e).fontSize)>=16].join()),'decimal,true');
 // A label of its own above each price, and the dialog as wide as the phone.
 assert.equal(await line(page,'كريم الورد').locator('.prices-label',{hasText:'سعر البيع (ل.س)'}).isVisible(),true);
 assert.deepEqual(await page.evaluate(()=>{const s=document.querySelector('#sheet').getBoundingClientRect(),b=document.querySelector('.prices-body');return [s.left,s.width===innerWidth,Math.abs(s.height-innerHeight)<2,b.scrollWidth<=b.clientWidth];}),[0,true,true,true]);
 await cell(page,'كريم الورد').tap();await page.keyboard.type('3000');await page.keyboard.press('Enter');assert.equal(await at(page),'price 1');
 await review(page).tap();await save(page).waitFor();await page.goBack();await review(page).waitFor();assert.equal(await page.evaluate(()=>document.activeElement.matches('input')),false);
 // The longest price on the narrowest phone meets nothing beside it, in the card and in the review.
 await page.setViewportSize({width:320,height:640});await cell(page,'زيت الأرغان').tap();await page.keyboard.type('9999999999.75');
 const span=e=>{const r=document.createRange();r.selectNodeContents(e);return r.getBoundingClientRect();};await page.evaluate('window.span='+span);
 assert.equal(await line(page,'زيت الأرغان').evaluate(l=>span(l.querySelector('[data-gain]')).left>=l.getBoundingClientRect().left),true);
 await review(page).click();await save(page).waitFor();
 assert.equal(await page.locator('.prices-diffs dd',{hasText:'9,999,999,999.75'}).evaluate(d=>{const [a,b]=[...d.children].map(span);return a.bottom<=b.top+1||b.right<=a.left;}),true);
 await save(page).click();await said(page,'حُفظت أسعار منتجين: كريم الورد الدمشقي، زيت الأرغان المغربي.').waitFor();
});

part(1,'the next product of the list opens in the same tab, asks about what was typed, and is the one returned to',async t=>{
 const page=await catalogue(t,{more:60}),file=page.locator('#sheet[open] .product-studio'),bar=page.locator('#sheet .nc-sequence'),title=page.locator('#sheet-title');
 const opened=name=>title.filter({hasText:name}).waitFor(),where=async()=>tidy(await bar.locator('b').innerText()).replace(/^.*، /,'');
 await page.locator('#page tr.product-row',{hasText:'زيت الأرغان'}).locator('.record-link').click();await file.waitFor();
 assert.equal(await where(),'2 من 65');
 await file.locator('[data-action=studio-tab][data-value=pricing]').click();
 await bar.getByRole('button',{name:'التالي'}).click();await opened('سيروم فيتامين سي');
 assert.equal(await file.locator('[data-panel=pricing]').isVisible(),true,'the open tab stays');assert.equal(await file.locator('[name=price_usd]').inputValue(),'2');assert.equal(await where(),'3 من 65');
 assert.equal(await at(page),'التالي','the keyboard goes on from the same button');
 // The options of a product are one step.
 await page.keyboard.press('Enter');await opened('صابون الغار');assert.equal(await where(),'4 من 65');await page.keyboard.press('Enter');await opened('علبة كريم الورد');assert.equal(await where(),'5 من 65');
 await bar.getByRole('button',{name:'السابق'}).click();await opened('صابون الغار');assert.equal(await at(page),'السابق');
 // What was typed is asked about.
 await file.locator('[name=price]').fill('2700');await bar.getByRole('button',{name:'السابق'}).click();
 const question=page.locator('#confirm[open]');await question.filter({hasText:'لديك تعديلات لم تُحفظ'}).waitFor();await question.getByRole('button',{name:'رجوع'}).click();
 assert.equal(await file.locator('[name=price]').inputValue(),'2700');assert.equal(await where(),'4 من 65');
 await bar.getByRole('button',{name:'السابق'}).click();await question.getByRole('button',{name:'فتح دون حفظ'}).click();await opened('سيروم فيتامين سي');
 // The ends of the list, and the page of the list goes along.
 await bar.getByRole('button',{name:'السابق'}).click();await opened('زيت الأرغان');await bar.getByRole('button',{name:'السابق'}).click();await opened('كريم الورد');
 assert.equal(await bar.getByRole('button',{name:'السابق'}).isDisabled(),true);assert.equal(await at(page),'التالي');
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 await page.locator('#page tr.product-row',{hasText:'منتج 45'}).locator('.record-link').click();await file.waitFor();assert.equal(await where(),'50 من 65');
 await bar.getByRole('button',{name:'التالي'}).click();await opened('منتج 46');await page.keyboard.press('Escape');
 // The row of the last product has the focus: the list went on to its page.
 await page.waitForFunction(()=>!document.querySelector('#sheet').open&&document.activeElement.closest('tr')?.querySelector('.record-link').textContent.trim()==='منتج 46');
 // One product in the list has no next.
 await page.locator('[data-cat-filter=search]').first().fill('سيروم');await page.waitForFunction(()=>document.querySelectorAll('#page tr.product-row').length===1);
 await page.locator('#page tr.product-row .record-link').click();await file.waitFor();assert.equal(await bar.count(),0);
});

part(2,'in the order of a heading, the next product and the lines of the table follow what is on screen',async t=>{
 const page=await catalogue(t),file=page.locator('#sheet .nc-sequence'),names=()=>page.locator('#page tr.product-row .record-link').allInnerTexts().then(all=>all.map(x=>x.trim()));
 const plain=await names();await page.locator('#page thead [data-sort-by="products:price"]').click();await page.waitForFunction(first=>document.querySelector('#page tr.product-row .record-link').textContent.trim()!==first,plain[0]);
 const sorted=await names();assert.notDeepEqual(sorted,plain);
 await page.locator('#page tr.product-row .record-link').first().click();await file.waitFor();
 await page.locator('#sheet .nc-sequence').getByRole('button',{name:'التالي'}).click();await page.locator('#sheet-title',{hasText:sorted[1]}).waitFor();
 assert.match(await page.locator('#sheet .nc-sequence b').innerText(),/^2 من 7$/m);
 await page.keyboard.press('Escape');await page.waitForFunction(()=>!document.querySelector('#sheet').open);
 await tick(page,plain[0],sorted[0],sorted[1]);await start(page).click();await table(page).waitFor();
 const lines=(await table(page).locator('.prices-line').allInnerTexts()).map(tidy),at=[sorted[0],sorted[1],plain[0]].map(name=>lines.findIndex(x=>x.includes(name)));
 assert.deepEqual(at,[0,1,2],String(lines));
});

/** commerce_save_product as far as these journeys need it: it keeps what the form sent, or fails when the test says so. */
const saving=page=>page.evaluate(()=>{window.replies.commerce_save_product=({p_id,p_data})=>{
 if(window.refuse)return Promise.reject(Object.assign(Error(window.refuse),{code:'P0001'}));
 Object.assign(shop.products.find(p=>p.id===p_id),{name:p_data.name,price:Number(p_data.price)});return null;};});
const NEXT_SAVE='حفظ والتالي';
part(2,'«حفظ والتالي» saves what was typed and opens the next product in the same tab',async t=>{
 const page=await catalogue(t),file=page.locator('#sheet[open] .product-studio'),title=name=>page.locator('#sheet-title',{hasText:name}),next=file.getByRole('button',{name:NEXT_SAVE});
 const saves=()=>page.evaluate(()=>window.calls.filter(c=>c[0]==='commerce_save_product').map(c=>[c[1].p_id,c[1].p_create,Number(c[1].p_data.price)]));
 await saving(page);await page.locator('#page tr.product-row',{hasText:'كريم الورد الدمشقي'}).first().locator('.record-link').click();await next.waitFor();
 // Nothing typed: it goes on, and nothing is sent.
 await file.locator('[data-action=studio-tab][data-value=pricing]').click();await next.click();await title('زيت الأرغان').waitFor();assert.deepEqual(await saves(),[]);
 // The sheet stays open from one product to the next, so the list behind it never flashes by.
 await page.evaluate(()=>{window.shut=0;document.querySelector('#sheet').addEventListener('close',()=>window.shut++);});
 await file.locator('[name=price]').fill('39000');await next.click();await said(page,'حُفظ «زيت الأرغان المغربي».').waitFor();await title('سيروم فيتامين سي').waitFor();
 assert.deepEqual(await saves(),[[uuid(2),false,39000]]);assert.equal((await shelf(page,2))[0],39000);
 assert.equal(await file.locator('[data-panel=pricing]').isVisible(),true,'the open tab stays');assert.equal(await at(page),NEXT_SAVE,'the keyboard goes on from the same button');assert.equal(await page.evaluate(()=>window.shut),0);
 assert.match(tidy(await page.locator('#page tr.product-row',{hasText:'زيت الأرغان'}).innerText()),/39,000/,'the list shows it');
 // Enter in a field is the plain save, as before.
 await file.locator('[data-action=studio-tab][data-value=basics]').click();await file.locator('[name=name]').fill('سيروم جديد');
 // A refused save keeps the file, what was typed and the reason.
 await page.evaluate(()=>{window.refuse='اسم المنتج مستخدم';});await next.click();await file.locator('#form-error',{hasText:'اسم المنتج مستخدم'}).waitFor();
 assert.equal(await file.locator('[name=name]').inputValue(),'سيروم جديد');assert.equal(await next.isEnabled(),true);assert.equal(tidy(await next.innerText()),NEXT_SAVE);
 await page.evaluate(()=>{window.refuse='';});await file.locator('[name=name]').press('Enter');await page.waitForFunction(()=>!document.querySelector('#sheet').open);assert.equal((await saves()).at(-1)[0],uuid(3));
 // The last of the list has no next, and saves as it did.
 await page.locator('#page tr.product-row',{hasText:'منتج 2'}).locator('.record-link').click();await file.waitFor();await page.locator('#sheet .nc-sequence').waitFor();assert.equal(await next.count(),0);
});

part(2,'a product that leaves the filter once saved still leads to the next one of the list',async t=>{
 const page=await catalogue(t),file=page.locator('#sheet[open] .product-studio');await saving(page);
 await page.locator('[data-cat-filter=search]').first().fill('منتج');await page.waitForFunction(()=>document.querySelectorAll('#page tr.product-row').length===2);
 await page.locator('#page tr.product-row .record-link').first().click();await file.locator('[name=name]').fill('اسم آخر');await file.getByRole('button',{name:NEXT_SAVE}).click();
 await page.locator('#sheet-title',{hasText:'منتج 2'}).waitFor();assert.equal(await page.locator('#page tr.product-row').count(),1);
});

for(const size of [PHONE,{width:320,height:640}])part(2,`the three ways out of a product fit one line at ${size.width} px`,async t=>{
 const page=await catalogue(t,{},{size});await page.locator('#page .cat-line-open').first().click();const foot=page.locator('#sheet .product-studio .sheet-footer');await foot.getByRole('button',{name:NEXT_SAVE}).waitFor();
 const seen=await foot.evaluate(f=>{const all=[...f.querySelectorAll('.button')].map(b=>b.getBoundingClientRect());return {rows:new Set(all.map(r=>Math.round(r.top))).size,small:all.some(r=>r.height<44),out:all.some(r=>r.left<0||r.right>innerWidth),cut:[...f.querySelectorAll('.button')].some(b=>b.scrollWidth>b.clientWidth+1)};});
 assert.deepEqual(seen,{rows:1,small:false,out:false,cut:false});
});

part(2,'on a phone, and for an account that only reads, the next product is a press away',async t=>{
 const page=await catalogue(t,{},{size:PHONE});await page.locator('#page .cat-line-open').first().click();
 const bar=page.locator('#sheet .nc-sequence'),next=bar.getByRole('button',{name:'التالي'});await next.waitFor();
 assert.equal(await next.evaluate(b=>b.getBoundingClientRect().height>=44&&b.closest('.studio-main')!==null),true);await next.click();await page.locator('#sheet-title',{hasText:'زيت الأرغان'}).waitFor();
 assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
 const reads=await open(t,'catalogue',{setup:server,arg:{}});await reads.context().addInitScript(()=>{window.access={role:'staff',perms:['console:catalogue:read']};});await reads.reload();await rows(reads,DESK);
 await reads.locator('#page tr.product-row',{hasText:'زيت الأرغان'}).locator('.record-link').click();await reads.locator('#sheet .nc-sequence').getByRole('button',{name:'التالي'}).click();
 await reads.locator('#sheet-title',{hasText:'سيروم فيتامين سي'}).waitFor();assert.equal(await reads.locator('#sheet [name=price]').count(),0);
});

part(2,'a long review goes to the server in short parts, because new orders wait while it reads, and is saved in one',async t=>{
 const page=await catalogue(t,{more:60});await page.locator('#page [data-select-all]').check();await start(page).click();await table(page).waitFor();
 await table(page).getByRole('button',{name:'تغيير بنسبة أو مبلغ'}).click();await table(page).locator('[data-tool=by]').fill('10');await table(page).locator('[data-tool=by]').press('Enter');
 await review(page).click();await save(page).waitFor();const parts=await asked(page),all=parts.flatMap(c=>c.p_items);
 assert.deepEqual([parts.every(c=>c.p_items.length<=25&&c.p_preview!==false),parts.length],[true,Math.ceil(all.length/25)]);assert.ok(all.length>60);
 assert.equal(tidy(await save(page).innerText()),`حفظ ${all.length} منتجًا`);
 await save(page).click();await said(page,'حُفظت أسعار').waitFor();
 const sent=(await asked(page)).slice(parts.length);assert.deepEqual(sent.map(c=>[c.p_items.length,c.p_preview]),[[all.length,false]]);
});
part(2,'the browser’s Back while the prices are being saved waits with the review, and what was refused keeps what was typed',async t=>{
 const page=await catalogue(t);await openTable(page,'كريم الورد','زيت الأرغان','منتج 1');
 await cell(page,'كريم الورد').click();await page.keyboard.type('3000');await cell(page,'زيت الأرغان').click();await page.keyboard.type('36000');await page.keyboard.press('Tab');
 await review(page).click();await save(page).waitFor();
 await page.evaluate(()=>{shop.products[1].price=38000;window.answering=a=>new Promise(done=>{window.release=()=>done(a);});});
 await save(page).click();await page.waitForFunction(()=>window.release);await page.goBack();await page.waitForTimeout(300);
 assert.equal(await table(page).getAttribute('data-step'),'review');
 await page.evaluate(()=>{window.answering=null;window.release();});await page.waitForFunction(()=>document.querySelector('#price-table')?.dataset.step==='table');
 assert.equal(await table(page).locator('.prices-line').count(),1);assert.equal((await cell(page,'زيت الأرغان').inputValue()).replace(/\D/g,''),'36000');
 assert.match(tidy(await table(page).innerText()),/حُفظت أسعار منتج واحد: كريم الورد.*لم يُحفظ/);
});

part(2,'a server without the function, and an account that only reads, see the screen as it was',async t=>{
 const behind=await open(t,'catalogue',{setup:server,arg:{}});await behind.context().addInitScript(()=>{window.missing=['admin_product_prices_save'];});await behind.reload();await rows(behind,DESK);
 await behind.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_product_prices_save'));await tick(behind,'كريم الورد');
 assert.equal(await behind.locator('.bulk-bar').count(),1);assert.equal(await behind.locator('[data-action=prices-open]').count(),0);
 assert.equal(await behind.evaluate(()=>window.calls.filter(c=>c[0]==='admin_product_prices_save').length),1,'it is asked once');
 const staff=perms=>async()=>{const page=await open(t,'catalogue',{setup:server,arg:{}});await page.context().addInitScript(perms=>{window.access={role:'staff',perms};},perms);await page.reload();await rows(page,DESK);return page;};
 const reads=await staff(['console:catalogue:read'])();await reads.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_catalogue'));
 assert.equal(await reads.evaluate(()=>window.calls.some(c=>c[0]==='admin_product_prices_save')),false,'nobody asks for what it may not do');assert.equal(await reads.locator('[data-action=prices-open]').count(),0);
 const writes=await staff(['console:catalogue:read','console:catalogue:write'])();await writes.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_product_prices_save'));
 await openTable(writes,'كريم الورد');await writes.keyboard.type('3000');await review(writes).click();await save(writes).click();await said(writes,'حُفظت أسعار منتج واحد').waitFor();
});
});
