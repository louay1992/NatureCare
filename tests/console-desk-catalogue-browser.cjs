// The products list on a desk: the tools take two short rows (the list's own, then the quiet ones), so that the products
// start near the top and sixteen of them show whole on a 2048×1050 screen. No tool is lost on the way. Data is invented.
const assert=require('node:assert/strict');
const {withConsole}=require('./console-real-client.cjs');
const names=['زيت الأرغان المغربي للشعر والبشرة','سيروم فيتامين سي','صابون الغار الحلبي','كريم الورد الدمشقي المرطب'];
const product=n=>({id:'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),name:names[n%4]+' '+n,category_id:'c1',category:'العناية بالبشرة',price:1500+n,price_usd:null,cost:400,cost_usd:null,manual_prices:true,max_order_qty:null,marketer_profit_cap:20,
 marketer_points:0,supervisor_points:0,sales_unit:'قطعة',active:true,app_published:true,archived_at:null,summary:'',description:'',usage:'',ingredients:'',warnings:'',tags:n%3?[]:['ترطيب'],updated_at:'2026-12-01T08:00:00Z',created_at:'2026-11-01T08:00:00Z',
 media:[],collections:[],complements:[],alternatives:[],issues:n%2?['image','summary']:[],status:n%2?'published_issues':'published',stock:{on_hand:n%5?100:0,reserved:0},sold_30d:n,published_at:'2026-11-01T08:00:00Z',fresh:n%4===0,popular_rank:n<4?n+1:null});
const catalogue={rankings:{new_count:20,new_days:30,popular_days:30,popular_count:12},products:Array.from({length:63},(_,i)=>product(i)),collections:[],tags:['ترطيب'],price_guidance:{},marketer_tiers:{revision:3,scope:'all',enabled:true,bands:[{until:500,rate:100},{until:null,rate:50}],product_ids:[]}};
const QUIET=['إعداد التصنيفات','خطط ساعدني','تنبيهات التسعير','شرائح الربح','جاهزية الإطلاق','الأعمدة','حفظ العرض'];

(async()=>{
 await withConsole(async open=>{
  const at=async(viewport,data=catalogue,overview={})=>{const c=await open({viewport});c.mode.answers.admin_catalogue=data;c.mode.answers.admin_save_marketer_tiers={...data.marketer_tiers,revision:4};c.mode.answers.admin_availability_overview=overview;
   c.mode.answers.commerce_admin_data={categories:[{id:'c1',name:'العناية بالبشرة',active:true,position:0}],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}};
   await c.page.goto(c.page.url().replace(/#.*/,'#catalogue'));await c.page.reload();await c.page.locator('[data-row-product]').first().waitFor();await c.settle();return c;};
  const rows=page=>page.evaluate(()=>{const b=[...document.querySelectorAll('#page tbody tr')].map(r=>r.getBoundingClientRect());return {first:Math.round(b[0].top),low:Math.min(...b.map(x=>x.height)),high:Math.max(...b.map(x=>x.height)),whole:b.filter(x=>x.bottom<=innerHeight).length};});
  // The buttons of a row, by the line on which their middles stand.
  const line=(page,texts)=>page.evaluate(texts=>texts.map(t=>{const b=[...document.querySelectorAll('#page button')].find(x=>x.textContent.trim()===t&&x.getClientRects().length);if(!b)return t+' is missing';const r=b.getBoundingClientRect();return Math.round((r.top+r.bottom)/2);}),texts);

  let c=await at({width:2048,height:1050}),{page}=c,m=await rows(page);
  assert.ok(m.first<=260,'the first product starts near the top: '+m.first);
  assert.ok(m.whole>=16,'sixteen products show whole: '+m.whole);
  assert.ok(m.low>=40&&m.high<=50,'every row is short, and easy to press: '+m.low+'–'+m.high);
  // A few pixels between a name and its second line are none on a machine that draws the letters slightly wider.
  const spare=await page.evaluate(()=>Math.min(...[...document.querySelectorAll('.product-row .wt-identity .cell-pair')].map(e=>{const kids=[...e.children].map(k=>k.getBoundingClientRect());return e.clientWidth-(Math.max(...kids.map(b=>b.right))-Math.min(...kids.map(b=>b.left)));})));
  assert.ok(spare>=16,'the longest name is not on the edge of a second line: '+spare);
  assert.equal(new Set(await line(page,QUIET)).size,1,'the quiet tools share one row: '+await line(page,QUIET));
  await page.getByRole('button',{name:QUIET[3]}).click();
  const form=page.locator('#tiers-form');
  assert.equal(await form.locator('[name=sku],[name=mode],[name=capTest]').count(),0);
  await form.locator('[name=priceTest]').fill('٨٠٠');
  assert.match(await form.locator('output b').innerText(),/400/);
  await form.locator('[name=pct1]').fill('٠');
  assert.match(await form.locator('output b').innerText(),/ربح مفتوح/);
  await form.locator('[name=priceTest]').fill('500');
  assert.match(await form.locator('output b').innerText(),/500/);
  await form.locator('[name=pct1]').fill('50');
  await form.locator('[type=submit]').click();
  await page.locator('#sheet[open]').waitFor({state:'detached'});
  // The names are whole, and every product of the page is on one line.
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('.product-row .wt-identity .clip')].filter(e=>e.scrollWidth>e.clientWidth+1).map(e=>e.textContent)),[]);
  // What «تحديد الكل» takes in is said when a product is ticked, not before.
  assert.equal(await page.getByText('تحديد الكل يشمل').count(),0);
  await page.locator('[data-select-product]').first().check();
  assert.match(await page.locator('.bulk-bar').innerText(),/تحديد الكل يشمل النتائج المطابقة في كل الصفحات \(63 مع الخيارات\)/);
  await page.getByRole('button',{name:'إلغاء التحديد'}).click();
  // Each quiet tool still opens what it opened.
  await page.getByRole('button',{name:'جاهزية الإطلاق'}).click();await page.locator('#sheet[open]').waitFor();await page.keyboard.press('Escape');await page.locator('#sheet[open]').waitFor({state:'detached'});
  await page.getByRole('button',{name:'الأعمدة'}).click();await page.locator('.wt-dialog').waitFor();await page.keyboard.press('Escape');
  await page.getByRole('button',{name:'حفظ العرض'}).click();await page.locator('.nc-view-dialog').waitFor();await page.keyboard.press('Escape');
  // Cards have no columns to arrange.
  await page.getByRole('button',{name:'بطاقات'}).click();await page.locator('.product-card').first().waitFor();
  assert.equal(await page.getByRole('button',{name:'الأعمدة'}).count(),0);
  assert.deepEqual(c.faults,[]);await c.context.close();

  // A laptop: the same tools, still above the list, and nothing pushes the page sideways.
  for(const [width,height,top] of [[1440,900,310],[1280,800,310],[1024,768,380]]){
   c=await at({width,height});({page}=c);m=await rows(page);
   assert.ok(m.first<=top,`the first product starts at ${m.first} on ${width}`);
   assert.ok(m.low>=40&&m.high<=76,`rows on ${width}: ${m.low}–${m.high}`);
   assert.deepEqual((await line(page,QUIET)).filter(x=>typeof x==='string'),[],'every tool is there on '+width);
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth-innerWidth),0,'no sideways scroll on '+width);
   if(width===1440)assert.equal(await page.locator('#page .table-scroll').first().evaluate(e=>e.scrollWidth-e.clientWidth),0,'every column up to the state is seen at 1440');
   await c.context.close();
  }
  // So it is with large prices and the longest badges: a long name takes a second line, and no column leaves.
  const large=catalogue.products.map(p=>({...p,price:1251500,issues:['image'],status:'published_issues'}));
  c=await at({width:1440,height:900},{...catalogue,products:large},Object.fromEntries(large.map(p=>[p.id,{state:'provinces',mode:'auto',visibility:'show',provinces:[],demand:{watchers:0}}])));({page}=c);m=await rows(page);
  await page.locator('#page tbody').getByText('محافظات محددة').first().waitFor();
  assert.equal(await page.locator('#page .table-scroll').first().evaluate(e=>e.scrollWidth-e.clientWidth),0,'every column is seen at 1440 with large prices');
  // Three lines at most; a best seller with a long name has a fourth, for its place among them.
  assert.deepEqual(await page.evaluate(()=>[...document.querySelectorAll('#page tbody tr')].filter(r=>r.offsetHeight>(r.textContent.includes('الأكثر طلبًا')?99:78)).map(r=>r.offsetHeight+' '+r.querySelector('.wt-identity').textContent)),[]);
  await c.context.close();

  // At 1280 what a product lacks is read whole beside the pinned column, with badges and amounts of a usual length.
  const usual=catalogue.products.map(p=>({...p,price:31500,issues:['image','summary'],status:'published_issues'}));
  c=await at({width:1280,height:800},{...catalogue,products:usual},Object.fromEntries(usual.map(p=>[p.id,{state:'out',mode:'auto',visibility:'show',provinces:[],demand:{watchers:0}}])));({page}=c);
  await page.locator('#page tbody .avail-cell .badge,#page tbody .avail-cell button').first().waitFor();
  const lacks=await page.locator('#page tbody tr').first().evaluate(r=>{const badge=r.querySelector('.readiness').getBoundingClientRect(),pin=r.querySelector('.wt-actions').getBoundingClientRect();return {text:r.querySelector('.readiness').innerText.replace(/\s+/g,' '),hidden:Math.max(0,Math.round(pin.right-badge.left))};});
  assert.deepEqual(lacks,{text:'بيانان ناقصان',hidden:0});
  await c.context.close();

  // A phone keeps the same tools in one sheet beside its filters, and no quiet row over the list.
  c=await at({width:390,height:844});({page}=c);
  assert.equal(await page.locator('.rank-bar').isVisible(),false);
  await page.locator('[data-popover="cat-filters"] > summary').click();
  for(const name of QUIET.slice(0,4))assert.ok(await page.locator('.cat-filters-panel').getByRole('button',{name}).isVisible(),name);
  await page.locator('.cat-filters-panel .popover-done').click();await page.locator('[data-popover="cat-apps"] > summary').click();
  for(const name of ['جاهزية الإطلاق','حفظ العرض'])assert.ok(await page.locator('[data-popover="cat-apps"]').getByRole('button',{name}).isVisible(),name);
  await page.locator('[data-popover="cat-apps"]').getByRole('button',{name:'إغلاق'}).click();
  // The same line about «تحديد الكل» stands with the actions of the chosen products.
  await page.locator('[data-select-product]').first().check();await page.locator('[data-popover="cat-bulk"] > summary').click();
  assert.ok(await page.locator('.cat-bulk-actions').getByText('تحديد الكل يشمل النتائج المطابقة في كل الصفحات').isVisible());
  assert.deepEqual(c.faults,[]);await c.context.close();
 });
 console.log('✓ products on a desk: two short rows of tools, sixteen whole products at 2048×1050, every tool in reach at 1440, 1280 and 1024');
})().catch(e=>{console.error(e);process.exit(1);});
