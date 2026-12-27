// Product options in the console (docs/product-options.ar.md): the family in the catalogue list (a header row with its
// options under it, one card per family), the studio's «الخيارات والعلب» tab (read, edit, reorder, save, every refusal),
// the option studio that reads the family's terms, and the product form that will not drop unsaved options. Drives the
// real console from dist/ (npm run build) against a synthetic Supabase fixture whose admin_product_options and
// admin_save_product_options follow migration 20261207030000 (its checks, messages and order, the dropped option that is
// deleted or archived, the family's terms copied to each option).
// Pass a directory to keep screenshots of each state.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const ROOT=path.join(__dirname,'..','dist');
const SHOTS=process.argv[2]?path.resolve(process.argv[2]):null;
const NOW='2026-12-07T09:00:00Z';
const PNG='iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null});
const clone=x=>JSON.parse(JSON.stringify(x));
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const SKIN=uuid(900),HAIR=uuid(901);
const TERMS=['price','price_usd','cost','cost_usd','manual_prices','marketer_profit_cap','max_order_qty','marketer_points','supervisor_points','category_id','category','sales_unit','description','summary','usage','ingredients','warnings','tags','app_published'];
const p=(n,name,extra)=>({id:uuid(n),name,category_id:SKIN,category:'العناية بالبشرة',price:10000,price_usd:1,cost:6000,cost_usd:0.6,manual_prices:false,max_order_qty:5,marketer_profit_cap:20,marketer_points:0,supervisor_points:0,
  sales_unit:'قطعة',active:true,app_published:true,archived_at:null,summary:'ملخص',description:'',usage:'',ingredients:'',warnings:'',tags:['ترطيب'],updated_at:'2026-11-29T08:00:00Z',created_at:'2026-09-01T08:00:00Z',barcode:null,
  family_id:null,family_name:null,option_name:null,option_value:null,option_swatch:null,option_position:0,pack_of:null,pack_size:null,
  media:[{id:'m'+n,kind:'image',url:'https://cdn.example/'+n+'.webp',thumb_url:'https://cdn.example/'+n+'-t.webp',alt:'',role:'card',position:0,frames:[],width:800,height:800,bytes:80000,mime:'image/webp',shared:0}],
  collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:12,reserved:2},sold_30d:7,published_at:'2026-09-01T08:00:00Z',fresh:false,popular_rank:null,offer:null,used:false,...extra});
const fam=(n,root,value,pos,extra)=>p(n,root.family_name+' · '+value,{...Object.fromEntries(TERMS.map(k=>[k,root[k]])),family_id:root.id,family_name:root.family_name,option_name:root.option_name,option_value:value,option_position:pos,...extra});
const argan=p(2,'زيت الأرغان · 50 مل',{price:25000,cost:21000,family_name:'زيت الأرغان',option_name:'الحجم',option_value:'50 مل',option_position:0,barcode:'6291000000502'});
const lips=p(5,'أحمر شفاه نباتي · وردي',{price:9000,cost:4000,family_name:'أحمر شفاه نباتي',option_name:'اللون',option_value:'وردي',option_swatch:'#d8738a',option_position:0,media:[]});
const products=window.products=[
 p(1,'ماء الورد الدمشقي',{price:12000,cost:5000,barcode:'6291041500213'}),
 argan,
 fam(21,argan,'100 مل',1,{barcode:'6291000001004',stock:{on_hand:4,reserved:0},used:true}),
 fam(22,argan,'200 مل',2,{stock:{on_hand:0,reserved:0},media:[]}),
 p(3,'صابون الغار الحلبي',{price:8000,cost:7500,category_id:HAIR,category:'العناية بالشعر',barcode:'6291000003001'}),
 p(4,'كريم اليدين',{price:15000,cost:null}),
 lips,
 fam(51,lips,'عنابي',1,{option_swatch:'#7b2335',stock:{on_hand:3,reserved:0}}),
 p(6,'منتج مؤرشف',{archived_at:'2026-11-01T00:00:00Z',status:'archived',app_published:false})];
const clean=s=>String(s??'').replace(/[٠-٩]/g,c=>c.charCodeAt(0)-0x660).replace(/\\s/g,'')||null;
const norm=s=>String(s||'').trim().replace(/\\s+/g,' ');
function family(rootId){
 const r=products.find(x=>x.id===rootId);
 return {id:r.id,family_name:r.family_name||r.name,option_name:r.option_name,options:products.filter(x=>(x.id===r.id||x.family_id===r.id)&&x.option_value!=null).sort((a,b)=>a.option_position-b.option_position)
  .map(x=>({id:x.id,name:x.name,value:x.option_value,swatch:x.option_swatch,position:x.option_position,barcode:x.barcode,active:x.active,stock:x.stock.on_hand,media:(x.media||[]).length,used:!!x.used}))};
}
// family_drop_option: deleted when nothing refers to it and its stock is empty, otherwise archived under its full name.
function drop(x){
 if(!x.used&&!x.stock.on_hand){products.splice(products.indexOf(x),1);return;}
 Object.assign(x,{family_id:null,family_name:null,option_name:null,option_value:null,option_swatch:null,option_position:0,archived_at:x.archived_at||new Date().toISOString(),app_published:false,status:'archived'});
}
// admin_save_product_options: its checks in its order, with its words.
function saveOptions(pid,p){
 let root=products.find(x=>x.id===pid);if(!root)throw 'المنتج غير موجود';
 if(root.family_id)root=products.find(x=>x.id===root.family_id);
 if(!p||typeof p!=='object'||!Array.isArray(p.options||[]))throw 'قيمة غير صالحة في الخيارات';
 const opts=p.options||[];
 if(!opts.length){
  for(const x of products.filter(y=>y.family_id===root.id))drop(x);
  if(root.option_value!=null)Object.assign(root,{name:root.family_name,family_name:null,option_name:null,option_value:null,option_swatch:null,option_position:0});
  return family(root.id);
 }
 if(root.archived_at)throw 'المنتج المؤرشف لا تُضاف له خيارات؛ ألغِ الأرشفة أولاً';
 const nm=String(p.option_name||'').trim();if(nm.length<1||nm.length>30)throw 'اسم الخيار مطلوب (مثل اللون أو الحجم) ولا يتجاوز 30 حرفاً';
 const title=String(p.family_name||'').trim()||root.family_name||root.name;
 if(opts.length<2||opts.length>30)throw 'من خيارين إلى 30 خياراً';
 if(!opts.some(o=>o.id===root.id))throw 'المنتج نفسه يبقى أحد خياراته';
 for(const o of opts){
  const v=norm(o.value);if(v.length<1||v.length>40)throw 'قيمة كل خيار مطلوبة ولا تتجاوز 40 حرفاً';
  if(o.swatch&&!/^#[0-9A-Fa-f]{6}$/.test(o.swatch))throw 'لون الخيار «'+v+'» غير صالح';
  const c=clean(o.barcode);if(c&&!/^[0-9A-Za-z._/+-]{4,64}$/.test(c))throw 'الباركود من 4 إلى 64 رمزاً: أرقام أو حروف لاتينية دون مسافات';
  if(o.id&&!products.some(x=>x.id===o.id&&(x.id===root.id||x.family_id===root.id)))throw 'الخيار «'+v+'» ليس من هذا المنتج';
 }
 if(new Set(opts.map(o=>norm(o.value).toLowerCase())).size!==opts.length)throw 'لكل خيار قيمة مختلفة';
 const ids=opts.filter(o=>o.id).map(o=>o.id);if(new Set(ids).size!==ids.length)throw 'خيار مكرر في القائمة';
 const codes=opts.map(o=>clean(o.barcode)).filter(Boolean);if(new Set(codes).size!==codes.length)throw 'لكل خيار باركود مختلف';
 for(const x of products.filter(y=>y.family_id===root.id&&!ids.includes(y.id)))drop(x);
 Object.assign(root,{family_name:title,option_name:nm});
 opts.forEach((o,i)=>{
  const v=norm(o.value),code=clean(o.barcode);
  if(code){const taken=products.find(x=>x.barcode===code&&x.id!==o.id);if(taken)throw 'هذا الباركود مسجّل للمنتج «'+taken.name+'»';}
  if(!o.id){products.push({...clone(root),id:uuid(700+products.length),family_id:root.id,option_value:v,option_swatch:o.swatch||null,option_position:i,barcode:code,active:o.active!==false,stock:{on_hand:0,reserved:0},media:[],used:false,sold_30d:0,name:title+' · '+v});return;}
  const x=products.find(y=>y.id===o.id);
  Object.assign(x,{option_value:v,option_swatch:o.swatch||null,option_position:i});
  if('barcode' in o)x.barcode=code;
  if(x.id!==root.id&&'active' in o)x.active=o.active;
 });
 for(const x of products.filter(y=>y.id===root.id||y.family_id===root.id)){x.name=title+' · '+x.option_value;x.family_name=title;x.option_name=nm;if(x.id!==root.id)for(const k of TERMS)x[k]=root[k];x.status=!x.active?'stopped':x.status==='stopped'?'published':x.status;}
 return family(root.id);
}
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{
  const error=table==='marketer_programme_settings'?{message:'no programme'}:null;
  const q={then:(ok,err)=>Promise.resolve({data:[],error}).then(ok,err)};
  for(const k of ['select','order','limit','range','eq','in','gte','lte','is','not'])q[k]=()=>q;
  return q;
 },
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:path=>({data:{publicUrl:'https://assets.example/'+path}})})},
 rpc:(name,args)=>{
  window.calls.push([name,clone(args??null)]);
  if(name==='my_access')return answer(window.__readOnly?{role:'staff',perms:['console:catalogue:read','console:orders:read']}:{role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[{id:SKIN,name:'العناية بالبشرة',active:true,position:0},{id:HAIR,name:'العناية بالشعر',active:true,position:1}],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='admin_products')return answer(clone(products));
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_catalogue')return answer({rankings:{new_days:30,popular_days:30,popular_count:12},collections:[],tags:['ترطيب'],products:clone(products).sort((a,b)=>a.name.localeCompare(b.name,'ar'))});
  if(name==='admin_offers')return answer({offers:[]});
  if(name==='admin_product_history')return answer([]);
  if(name==='invest_admin_product')return answer({product:null,current:null,pending:null,versions:[],stats:null,warehouses:[]});
  if(name==='admin_product_options')return (window.holdOptions||Promise.resolve()).then(()=>{if(window.failRead){const m=window.failRead;window.failRead=null;return {data:null,error:{message:m}};}const x=products.find(y=>y.id===args.p_product);if(!x)return {data:null,error:{message:'المنتج غير موجود'}};return {data:family(x.family_id||x.id),error:null};});
  if(name==='admin_save_product_options')return (window.holdSave||Promise.resolve()).then(()=>{
   if(window.failOptions){const m=window.failOptions;window.failOptions=null;return {data:null,error:{message:m}};}
   try{return {data:saveOptions(args.p_product,args.p),error:null};}catch(m){return {data:null,error:{message:String(m)}};}
  });
  if(name==='commerce_save_product')return answer(args.p_id);
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;

let browser,server,origin,passed=0,failed=0;
async function check(name,fn){
 try{await fn();passed++;console.log('✓ '+name);}
 catch(e){failed++;console.log('✗ '+name+'\n   '+String(e&&e.stack||e).split('\n').slice(0,5).join('\n   '));}
}
async function open({viewport={width:1280,height:900},readOnly=false,reducedMotion='no-preference',large=false}={}){
 const context=await browser.newContext({serviceWorkers:'block',viewport,deviceScaleFactor:1,timezoneId:'Asia/Damascus',locale:'ar-SY',reducedMotion,hasTouch:viewport.width<=760});
 await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
 await context.route('https://cdn.example/**',r=>r.fulfill({contentType:'image/png',body:Buffer.from(PNG,'base64')}));
 await context.addInitScript(({readOnly})=>{if(readOnly)window.__readOnly=true;},{readOnly});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|net::ERR/.test(m.text()))errors.push(m.text());});
 await page.clock.setFixedTime(new Date(NOW));
 await page.goto(origin+'/console#catalogue');
 if(large)await page.evaluate(()=>{document.documentElement.dataset.type='large';});
 await page.locator('#page .catalogue-table tbody tr, #page .product-card, #page .cat-line').first().waitFor();
 return {page,context,errors,close:()=>context.close()};
}
const shot=(page,name,opts={})=>SHOTS?page.screenshot({path:path.join(SHOTS,name+'.png'),...opts}):Promise.resolve();
const settle=page=>page.waitForTimeout(450);
const calls=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name);
const lastCall=async(page,name)=>(await calls(page,name)).at(-1);
const noOverflow=async(page,label)=>{const w=await page.evaluate(()=>({doc:document.documentElement.scrollWidth,view:innerWidth,sheet:document.querySelector('#sheet[open]')?document.querySelector('#sheet').scrollWidth-document.querySelector('#sheet').clientWidth:0,
 rows:[...document.querySelectorAll('#sheet .fam-row')].map(r=>r.scrollWidth-r.clientWidth).filter(x=>x>1)}));assert.ok(w.doc<=w.view+1,`${label}: page scrolls sideways (${w.doc} > ${w.view})`);assert.ok(w.sheet<=1,`${label}: sheet scrolls sideways by ${w.sheet}px`);assert.deepEqual(w.rows,[],`${label}: an option row overflows`);};
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
async function studio(page,name,tab='الخيارات والعلب'){
 await page.locator('#page .catalogue-table [data-action="edit"]',{hasText:name}).first().click();
 const form=page.locator('#sheet form.product-studio');await form.waitFor();
 if(tab){await form.getByRole('tab',{name:tab}).click();if(tab==='الخيارات والعلب')await page.locator('#family-panel:not([aria-busy]) .fam-head').first().waitFor();}
 return form;
}
const famRows=page=>page.locator('#family-panel .fam-row');
const values=page=>page.locator('#family-panel [data-fam-value]').evaluateAll(l=>l.map(e=>e.value));

(async()=>{
 if(SHOTS)await fs.mkdir(SHOTS,{recursive:true});
 server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(ROOT,pathname==='/console'?'/console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':file.endsWith('.ttf')?'font/ttf':'text/html; charset=utf-8');res.end(bytes);}
  catch{res.statusCode=404;res.end('not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 origin='http://127.0.0.1:'+server.address().port;
 browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
 try{
  await check('list: the family is a header row with its options under it; folding, the family box, a search that matches one option, cards with a chip per option',async()=>{
   const {page,errors,close}=await open();
   try{
    const head=page.locator('#page tr.family-row',{hasText:'زيت الأرغان'});
    const text=await head.innerText();
    assert.match(text,/3 خيارات · الحجم/);assert.match(text,/50 مل/);assert.match(text,/سعر واحد للخيارات/);assert.match(text,/النافد 1 من 3/);
    assert.equal(await head.locator('.fam-value-chip.out').innerText(),'200 مل','the option out of stock reads struck in the header');
    const options=page.locator(`#page tr.option-row`);
    assert.deepEqual(await options.locator('.fam-option b').allInnerTexts(),['وردي','عنابي','50 مل','100 مل','200 مل'],'options under their families in order');
    assert.equal(await page.locator(`#page tr.option-row[data-row-product="${uuid(2)}"] .fam-root-tag`).innerText(),'الرئيسي');
    assert.match(await page.locator(`#page tr.option-row[data-row-product="${uuid(22)}"]`).innerText(),/نافد/);
    assert.equal(await page.locator(`#page tr.option-row[data-row-product="${uuid(51)}"] .fam-dot`).evaluate(e=>getComputedStyle(e).backgroundColor),'rgb(123, 35, 53)','the colour of the option');
    assert.ok((await page.locator('#page tr.product-row:not(.option-row)').count())===4,'products without options draw as before');
    await settle(page);await shot(page,'o01-desktop-1280-list-families');
    // Folding keeps the header and its toggle.
    const toggle=head.locator('[data-action="cat-family"]');
    await toggle.click();
    assert.equal(await page.locator(`#page tr[data-row-product="${uuid(21)}"]`).count(),0);
    assert.equal(await page.locator('#page tr.family-row',{hasText:'زيت الأرغان'}).locator('[data-action="cat-family"]').getAttribute('aria-expanded'),'false');
    assert.equal(await page.evaluate(()=>document.activeElement?.dataset.action),'cat-family','the toggle keeps the focus');
    await page.keyboard.press('Enter');
    await page.locator(`#page tr[data-row-product="${uuid(21)}"]`).waitFor();
    // The family's box ticks every option; one option ticked reads partial.
    await page.locator(`#page [data-select-family="${uuid(2)}"]`).check();
    await page.locator('#page .bulk-bar').getByText('3 منتجات محددة').waitFor();
    await page.locator(`#page [data-select-product="${uuid(22)}"]`).uncheck();
    assert.equal(await page.locator(`#page [data-select-family="${uuid(2)}"]`).evaluate(e=>e.indeterminate),true,'two of three: partial');
    // Publishing an option sends its family's first product.
    await page.locator('#page .bulk-bar').getByRole('button',{name:'إخفاء من التطبيق'}).click();
    assert.match(await page.locator('#confirm').innerText(),/الخيارات تتبع منتجها الرئيسي/);
    await page.locator('#confirm [data-action="confirm-yes"]').click();
    await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_products_bulk'));
    assert.deepEqual((await lastCall(page,'admin_products_bulk')).p_ids,[uuid(2)]);
    // A search that matches one option keeps its family's header.
    await page.locator('[data-cat-filter="search"]').fill('100 مل');
    await page.waitForFunction(()=>document.querySelectorAll('#page tr.option-row').length===1);
    assert.match(await page.locator('#page tr.family-row').innerText(),/المطابق 1/);
    await page.locator('[data-cat-filter="search"]').fill('');
    // Cards: one per family, a chip per option.
    await page.getByRole('button',{name:'بطاقات'}).click();
    await page.locator('#page .product-card').first().waitFor();
    assert.equal(await page.locator('#page .product-card').count(),6,'4 products and 2 families');
    const card=page.locator('#page .family-card',{hasText:'زيت الأرغان'});
    assert.deepEqual(await card.locator('.fam-chip').allInnerTexts(),['50 مل','100 مل','200 مل']);
    assert.match(await card.locator('.fam-chip.out').getAttribute('aria-label'),/نافد/);
    assert.match(await card.locator('.fam-count').innerText(),/3 خيارات/);
    await settle(page);await shot(page,'o02-desktop-1280-cards-families');
    await card.locator('.fam-chip',{hasText:'100 مل'}).click();
    await page.locator('#sheet [data-fam-note]').waitFor();
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('studio, first product: family title, one price for all, the options read in order; edit, add, reorder, stop one, save body and answer',async()=>{
   const {page,errors,close}=await open();
   try{
    const form=await studio(page,'زيت الأرغان','الأساسيات');
    assert.equal(await form.locator('[name=name]').inputValue(),'زيت الأرغان','the family title, without the value');
    assert.match(await form.locator('[name=name]').locator('xpath=..').innerText(),/يسري التعديل على 3 خيارات/);
    await form.getByRole('tab',{name:'التسعير والحدود'}).click();
    assert.match(await form.locator('.fam-terms-note').innerText(),/تسري على 3 خيارات/);
    await form.getByRole('tab',{name:'الخيارات والعلب'}).click();
    await famRows(page).first().waitFor();
    assert.deepEqual(await lastCall(page,'admin_product_options'),{p_product:uuid(2)});
    assert.deepEqual(await values(page),['50 مل','100 مل','200 مل']);
    assert.equal(await page.locator('#family-panel [data-fam-name]').inputValue(),'الحجم');
    assert.equal(await page.locator('#family-panel [data-action="fam-name"][data-value="الحجم"]').getAttribute('aria-pressed'),'true');
    const root=famRows(page).nth(0);
    assert.equal(await root.locator('[data-action="fam-remove"]').isDisabled(),true,'the first product stays one of the options');
    assert.equal(await root.locator('[data-fam-active]').isDisabled(),true,'its sale state is not changed here');
    assert.match(await root.locator('.fam-code-fixed').innerText(),/6291000000502/,'its barcode belongs to the basics tab');
    assert.match(await famRows(page).nth(2).innerText(),/نافد/);
    assert.match(await page.locator('#family-panel .fam-head p').innerText(),/سعر واحد للخيارات كلها: 25,000|25٬000/);
    assert.equal(await page.locator('#family-panel .fam-pchip.off').innerText(),'200 مل\nنافد','out of stock reads disabled in the preview');
    assert.equal(await page.locator('#family-panel [data-fam-save]').isDisabled(),true,'nothing to save yet');
    await settle(page);await shot(page,'o03-desktop-1280-studio-options');
    // Add an option with Arabic digits in its barcode, move «100 مل» down, stop «200 مل».
    await page.locator('#family-panel [data-action="fam-add"]').click();
    assert.equal(await page.evaluate(()=>document.activeElement?.matches('[data-fam-value]')),true,'the new option takes the focus');
    await page.keyboard.type('500 مل');
    await famRows(page).nth(3).locator('[data-fam-barcode]').fill('٦٢٩١٠٠٠٠٠٥٠٠٧');
    assert.equal(await famRows(page).nth(3).locator('[data-fam-barcode]').inputValue(),'6291000005007','Latin digits as typed');
    await famRows(page).nth(1).locator('[data-action="fam-down"]').click();
    assert.deepEqual(await values(page),['50 مل','200 مل','100 مل','500 مل']);
    assert.equal(await page.evaluate(()=>document.activeElement?.dataset.action),'fam-down','the arrow keeps the focus');
    assert.match(await page.locator('#family-panel [data-fam-live]').textContent(),/«100 مل» في الموضع 3 من 4/);
    await famRows(page).nth(1).locator('.fam-sale').click();
    assert.match(await famRows(page).nth(1).locator('.fam-sale').innerText(),/موقوف/);
    await famRows(page).nth(1).locator('[data-fam-swatch]').evaluate(e=>{e.value='#3d657c';e.dispatchEvent(new Event('input',{bubbles:true}));});
    assert.equal(await famRows(page).nth(1).locator('.fam-swatch').getAttribute('data-on'),'1');
    assert.equal(await page.locator('#family-panel [data-fam-save]').isDisabled(),false);
    await page.locator('#family-panel [data-fam-save]').click();
    await page.locator('#family-panel .fam-notice').waitFor();
    assert.deepEqual(await lastCall(page,'admin_save_product_options'),{p_product:uuid(2),p:{option_name:'الحجم',options:[
     {id:uuid(2),value:'50 مل',swatch:null},
     {id:uuid(22),value:'200 مل',swatch:'#3d657c',barcode:null,active:false},
     {id:uuid(21),value:'100 مل',swatch:null,barcode:'6291000001004',active:true},
     {value:'500 مل',swatch:null,barcode:'6291000005007',active:true}]}});
    assert.match(await page.locator('#family-panel .fam-notice').innerText(),/حُفظت الخيارات: 4 خيارات بسعر واحد/);
    assert.deepEqual(await values(page),['50 مل','200 مل','100 مل','500 مل'],'the answer is drawn');
    assert.match(await famRows(page).nth(3).innerText(),/نافد/,'the new option starts with no stock');
    await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_catalogue').length>=2);
    assert.equal(await page.locator('#family-panel [data-fam-save]').isDisabled(),true);
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('studio: every refusal points at its option (empty value, same value, barcode of another product, the server naming a value); removing an option that has orders asks and says it is archived',async()=>{
   const {page,errors,close}=await open();
   try{
    await studio(page,'زيت الأرغان');
    await famRows(page).first().waitFor();
    const save=page.locator('#family-panel [data-fam-save]'),error=page.locator('#family-panel [data-fam-error]');
    const before=(await calls(page,'admin_save_product_options')).length;
    await famRows(page).nth(1).locator('[data-fam-value]').fill('');
    await save.click();
    assert.equal(await error.innerText(),'قيمة كل خيار مطلوبة ولا تتجاوز 40 حرفًا');
    assert.equal(await famRows(page).nth(1).locator('[data-fam-value]').getAttribute('aria-invalid'),'true');
    assert.equal(await page.evaluate(()=>document.activeElement?.matches('[data-fam-value]')),true);
    await page.keyboard.type('50 مل ');
    assert.equal(await error.innerText(),'','typing clears the message');
    await save.click();
    assert.equal(await error.innerText(),'لكل خيار قيمة مختلفة');
    await famRows(page).nth(1).locator('[data-fam-value]').fill('100 مل');
    await famRows(page).nth(2).locator('[data-fam-barcode]').fill('6291041500213');
    await save.click();
    assert.equal(await error.innerText(),'هذا الباركود مسجّل للمنتج «ماء الورد الدمشقي»');
    assert.equal(await famRows(page).nth(2).locator('[data-fam-barcode]').getAttribute('aria-invalid'),'true');
    await famRows(page).nth(2).locator('[data-fam-barcode]').fill('12');
    await save.click();
    assert.equal(await error.innerText(),'الباركود من 4 إلى 64 رمزًا: أرقام أو حروف لاتينية دون مسافات');
    await famRows(page).nth(2).locator('[data-fam-barcode]').fill('');
    await page.locator('#family-panel [data-fam-name]').fill('');
    await save.click();
    assert.equal(await error.innerText(),'اسم الخيار مطلوب (مثل اللون أو الحجم) ولا يتجاوز 30 حرفًا');
    await page.locator('#family-panel [data-action="fam-name"][data-value="الحجم"]').click();
    assert.equal((await calls(page,'admin_save_product_options')).length,before,'nothing was sent for what the form already knew');
    // The server's own words, on the option it names.
    await page.evaluate(()=>{window.failOptions='لون الخيار «100 مل» غير صالح';});
    await save.click();
    await page.waitForFunction(()=>document.querySelector('#family-panel [data-fam-error]')?.textContent==='لون الخيار «100 مل» غير صالح');
    assert.equal(await famRows(page).nth(1).locator('[data-fam-swatch]').getAttribute('aria-invalid'),'true');
    await settle(page);await shot(page,'o04-desktop-1280-options-refusal');
    // «100 مل» has orders: removing it archives it.
    await famRows(page).nth(1).locator('[data-action="fam-remove"]').click();
    await page.waitForFunction(()=>document.querySelectorAll('#family-panel .fam-row').length===2);
    assert.equal(await page.evaluate(()=>document.activeElement?.matches('[data-fam-value]')),true,'the focus moves to the next option');
    await save.click();
    assert.match(await page.locator('#confirm').innerText(),/يُؤرشف «100 مل» باسمه الكامل لأن له طلبات أو مخزونًا/);
    await page.locator('#confirm [data-action="confirm-no"]').click();
    await page.locator('#family-panel [data-action="fam-reset"]').click();
    assert.deepEqual(await values(page),['50 مل','100 مل','200 مل'],'«تراجع» brings back what the server has');
    assert.equal(await save.isDisabled(),true);
    // «200 مل» has neither orders nor stock: it is deleted.
    await famRows(page).nth(2).locator('[data-action="fam-remove"]').click();
    await page.waitForFunction(()=>document.querySelectorAll('#family-panel .fam-row').length===2);
    await save.click();
    assert.match(await page.locator('#confirm').innerText(),/يُحذف «200 مل»/);
    await page.locator('#confirm [data-action="confirm-yes"]').click();
    await page.locator('#family-panel .fam-notice').waitFor();
    assert.deepEqual((await lastCall(page,'admin_save_product_options')).p.options.map(o=>o.value),['50 مل','100 مل']);
    assert.match(await page.locator('#family-panel .fam-notice').innerText(),/حُفظت الخيارات: خياران بسعر واحد/);
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('studio: a product without options becomes a family; the draft can be dropped; the options can be removed again',async()=>{
   const {page,errors,close}=await open();
   try{
    await studio(page,'ماء الورد الدمشقي');
    const panel=page.locator('#family-panel');
    await panel.locator('.fam-empty').waitFor();
    assert.match(await panel.innerText(),/منتج بلا خيارات/);
    await settle(page);await shot(page,'o05-desktop-1280-options-empty');
    await panel.getByRole('button',{name:'إضافة خيارات'}).click();
    assert.equal(await page.evaluate(()=>document.activeElement?.matches('[data-fam-name]')),true,'the option name first');
    assert.equal(await famRows(page).count(),2);
    await panel.getByRole('button',{name:'إلغاء الخيارات'}).click();
    await panel.locator('.fam-empty').waitFor();
    assert.equal((await calls(page,'admin_save_product_options')).length,0,'a draft is dropped without a call');
    await panel.getByRole('button',{name:'إضافة خيارات'}).click();
    await panel.locator('[data-action="fam-name"][data-value="الحجم"]').click();
    assert.equal(await famRows(page).nth(0).locator('[data-fam-value]').getAttribute('placeholder'),'مثل: 50 مل','the hint follows the option name');
    await famRows(page).nth(0).locator('[data-fam-value]').fill('250 مل');
    await famRows(page).nth(0).locator('[data-fam-value]').press('Enter');
    await page.keyboard.type('500 مل');
    await famRows(page).nth(1).locator('[data-fam-value]').press('Enter');
    assert.equal(await famRows(page).count(),3,'Enter on the last option adds one');
    await page.locator('#family-panel [data-action="fam-remove"]').nth(2).click();
    await page.waitForFunction(()=>document.querySelectorAll('#family-panel .fam-row').length===2);
    assert.match(await page.locator('#family-panel [data-fam-save]').innerText(),/إنشاء الخيارات/);
    await page.locator('#family-panel [data-fam-save]').click();
    await page.locator('#family-panel .fam-notice').waitFor();
    assert.deepEqual(await lastCall(page,'admin_save_product_options'),{p_product:uuid(1),p:{option_name:'الحجم',options:[{id:uuid(1),value:'250 مل',swatch:null},{value:'500 مل',swatch:null,barcode:null,active:true}]}});
    assert.match(await page.locator('#family-panel .fam-notice').innerText(),/صار «ماء الورد الدمشقي» منتجًا بخيارين/);
    await settle(page);await shot(page,'o06-desktop-1280-options-created');
    await page.locator('#family-panel').getByRole('button',{name:'إزالة كل الخيارات'}).click();
    assert.match(await page.locator('#confirm').innerText(),/يعود منتجًا مستقلًا باسم «ماء الورد الدمشقي»/);
    assert.match(await page.locator('#confirm').innerText(),/تُحذف الخيارات الأخرى/);
    await page.locator('#confirm [data-action="confirm-yes"]').click();
    await page.locator('#family-panel .fam-empty').waitFor();
    assert.deepEqual((await lastCall(page,'admin_save_product_options')).p,{options:[]});
    assert.match(await page.locator('#family-panel').innerText(),/عاد «ماء الورد الدمشقي» منتجًا مستقلًا/);
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('option studio: the family terms read only, the note opens the first product, its own row cannot be removed here; its own save still works',async()=>{
   const {page,errors,close}=await open();
   try{
    const form=await studio(page,'100 مل','الأساسيات');
    assert.match(await form.locator('[data-fam-note]').innerText(),/خيار «100 مل» من «زيت الأرغان»/);
    assert.equal(await form.locator('[name=name]').getAttribute('readonly'),'');
    assert.equal(await form.locator('[name=sales_unit]').getAttribute('readonly'),'');
    assert.equal(await form.locator('[name=category_id] option').count(),1,'the category reads as the family has it');
    await form.getByRole('tab',{name:'التسعير والحدود'}).click();
    assert.equal(await form.locator('[name=price]').getAttribute('readonly'),'');
    assert.match(await form.locator('.fam-lock-note').first().innerText(),/من المنتج الرئيسي «زيت الأرغان»/);
    await form.getByRole('tab',{name:'العرض والنشر'}).click();
    assert.equal(await form.locator('[name=published]').evaluate(e=>!!e.closest('[inert]')),true,'publication follows the first product');
    await form.getByRole('tab',{name:'الخيارات والعلب'}).click();
    await famRows(page).first().waitFor();
    assert.deepEqual(await lastCall(page,'admin_product_options'),{p_product:uuid(21)});
    const mine=famRows(page).filter({has:page.locator('.fam-root-tag.here')});
    assert.match(await mine.innerText(),/هذا الخيار/);
    assert.equal(await mine.locator('[data-action="fam-remove"]').isDisabled(),true);
    assert.equal(await page.locator('#family-panel [data-action="fam-clear"]').count(),0,'the options are removed from the first product');
    // Its own barcode and save: the product form saves as usual.
    await form.getByRole('tab',{name:'الأساسيات'}).click();
    await form.locator('[name=barcode]').fill('6291000001011');
    await page.locator('#sheet [type=submit]').click();
    await page.waitForFunction(()=>window.calls.some(c=>c[0]==='commerce_save_product'));
    assert.equal((await lastCall(page,'commerce_save_product')).p_id,uuid(21));
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('unsaved options: the product will not save over them, closing asks, opening another option asks; «صور الخيار» opens that option on its media',async()=>{
   const {page,errors,close}=await open();
   try{
    const form=await studio(page,'زيت الأرغان');
    await famRows(page).first().waitFor();
    await famRows(page).nth(2).locator('[data-fam-value]').fill('250 مل');
    await form.getByRole('tab',{name:'الأساسيات'}).click();
    await page.locator('#sheet [type=submit]').click();
    await page.locator('#family-panel:visible').waitFor();
    assert.equal(await page.locator('#family-panel [data-fam-error]').innerText(),'يلزم حفظ الخيارات أو التراجع عنها قبل حفظ المنتج.');
    assert.equal((await calls(page,'commerce_save_product')).length,0);
    await page.locator('#sheet .sheet-head [data-action="close"]').click();
    assert.match(await page.locator('#confirm').innerText(),/مغادرة التعديل؟/);
    await page.locator('#confirm [data-action="confirm-no"]').click();
    await famRows(page).nth(1).locator('[data-action="fam-open"]').click();
    assert.match(await page.locator('#confirm').innerText(),/فتح منتج آخر؟/);
    await page.locator('#confirm [data-action="confirm-yes"]').click();
    await page.locator('#sheet [data-fam-note]').waitFor({state:'attached'});
    assert.match(await page.locator('#sheet [data-fam-note]').textContent(),/خيار «100 مل»/);
    assert.equal(await page.locator('#sheet [data-panel="media"]').isVisible(),true,'opened on its media');
    // Back to the first product from the note.
    await page.locator('#sheet form.product-studio').getByRole('tab',{name:'الأساسيات'}).click();
    await page.locator('#sheet [data-fam-note] [data-action="fam-open"]').click();
    await page.locator('#sheet [name=name]').waitFor();
    assert.equal(await page.locator('#sheet [name=name]').inputValue(),'زيت الأرغان');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('keyboard and pointer: the arrows and Enter reorder and add; dragging the grip reorders; a slow read waits on a skeleton; a failed read retries',async()=>{
   const {page,errors,close}=await open();
   try{
    await page.evaluate(()=>{window.holdOptions=new Promise(r=>{window.releaseOptions=r;});window.failRead='تعذر الاتصال بالخادم';});
    const form=await studio(page,'زيت الأرغان','الأساسيات');
    await form.getByRole('tab',{name:'الخيارات والعلب'}).click();
    await page.locator('#family-panel .fam-skeleton').waitFor();
    await page.evaluate(()=>window.releaseOptions());
    await page.locator('#family-panel .fam-load-error').waitFor();
    assert.match(await page.locator('#family-panel .fam-load-error').innerText(),/تعذر الاتصال بالخادم/);
    await page.evaluate(()=>{window.holdOptions=null;});
    await page.locator('#family-panel [data-action="fam-retry"]').click();
    await famRows(page).first().waitFor();
    // Keyboard: focus the down arrow of the first option and press it.
    await famRows(page).nth(1).locator('[data-action="fam-up"]').focus();
    await page.keyboard.press('Enter');
    assert.deepEqual(await values(page),['100 مل','50 مل','200 مل']);
    assert.equal(await page.evaluate(()=>document.activeElement?.closest('.fam-row')?.querySelector('[data-fam-value]').value),'100 مل','the focus stays with the moved option');
    assert.equal(await page.evaluate(()=>document.activeElement?.dataset.action),'fam-down','at the top, its down arrow takes the focus');
    // Pointer: drag «200 مل» by its grip to the top.
    await page.waitForTimeout(300);// the moved rows finish sliding before the grip is measured
    const grip=famRows(page).nth(2).locator('[data-fam-grip]'),top=famRows(page).nth(0);
    const g=await grip.boundingBox(),t=await top.boundingBox();
    await page.mouse.move(g.x+g.width/2,g.y+g.height/2);await page.mouse.down();
    for(let i=1;i<=8;i++)await page.mouse.move(g.x+g.width/2,g.y+g.height/2-(g.y-t.y+10)*i/8);
    assert.equal(await famRows(page).nth(0).evaluate(e=>e.classList.contains('dragging')),true,'the dragged row is lifted');
    await page.mouse.up();
    assert.deepEqual(await values(page),['200 مل','100 مل','50 مل']);
    assert.equal(await page.locator('#family-panel [data-fam-save]').isDisabled(),false);
    assert.equal(await famRows(page).nth(0).locator('[data-action="fam-up"]').isDisabled(),true,'the arrows follow the new order');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  for(const [label,viewport,large] of [['phone-375',{width:375,height:812},false],['phone-320',{width:320,height:640},false],['large-type-390',{width:390,height:844},true]]){
   await check(`${label}: list and options fit the width; the actions stay within reach`,async()=>{
    const {page,errors,close}=await open({viewport,large});
    try{
     await page.locator('#page .cat-line-more').first().click();
     await page.locator('#page .cat-line-options .cat-line').first().waitFor();
     await noOverflow(page,label+' rows');
     await page.locator('[data-popover="cat-apps"] > summary').click();
     await page.getByRole('button',{name:'بطاقات'}).click();
     await page.locator('#page .family-card').first().waitFor();
     await noOverflow(page,label+' cards');
     await settle(page);await shot(page,`o07-${label}-cards`);
     await page.locator('#page .family-card',{hasText:'زيت الأرغان'}).locator('.product-image').click();
     const form=page.locator('#sheet form.product-studio');await form.waitFor();
     await form.getByRole('tab',{name:'الخيارات والعلب'}).click();
     await famRows(page).first().waitFor();
     await noOverflow(page,label+' options');
     for(const b of await page.locator('#family-panel .fam-row:first-child :is([data-action],[data-fam-value])').all()){const box=await b.boundingBox();if(box)assert.ok(box.height>=32,`${label}: a control is ${box.height}px tall`);}
     await famRows(page).nth(1).scrollIntoViewIfNeeded();
     await settle(page);await shot(page,`o08-${label}-options`);
     await page.locator('#family-panel .fam-foot').scrollIntoViewIfNeeded();
     await settle(page);await shot(page,`o09-${label}-options-foot`);
     assert.deepEqual(errors,[]);
    }finally{await close();}
   });
  }

  await check('reading staff: the families and their fold, no family box; the product sheet names the family',async()=>{
   const {page,errors,close}=await open({readOnly:true});
   try{
    await page.locator('#page tr.family-row').first().waitFor();
    assert.equal(await page.locator('#page [data-select-family]:visible').count(),0);
    assert.equal(await page.locator('#page [data-action="cat-family"]:visible').count(),2,'folding is reading');
    await page.locator(`#page tr.option-row[data-row-product="${uuid(21)}"] [data-action="edit"]`).first().click();
    await page.locator('#sheet .fam-sheet-note').waitFor();
    assert.match(await page.locator('#sheet .fam-sheet-note').innerText(),/خيار «100 مل» من «زيت الأرغان»/);
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('reduced motion: reordering and adding move nothing',async()=>{
   const {page,errors,close}=await open({reducedMotion:'reduce'});
   try{
    await studio(page,'زيت الأرغان');
    await famRows(page).first().waitFor();
    await famRows(page).nth(1).locator('[data-action="fam-down"]').click();
    await page.locator('#family-panel [data-action="fam-add"]').click();
    assert.equal(await page.evaluate(()=>document.getAnimations().filter(a=>a.playState==='running'&&a.effect?.target?.closest?.('#family-panel')).length),0);
    assert.equal(await page.locator('#family-panel .fam-sale input').first().evaluate(e=>getComputedStyle(e).transitionDuration),'0s');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });
 }finally{
  await browser.close();server.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  if(failed)process.exitCode=1;
 }
})();
