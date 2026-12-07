// Boxes that open into sachets in the console (docs/packs.ar.md): the stock page's box and sachet rows with «فتح علبة» and
// «تجميع ظروف» (the sheet, its stepper, the pair after, every refusal in the server's words, the list that follows), the
// movements named «تفكيك» and «تجميع» in the stock log and the order's trace, and the studio's box link (link, resize,
// unlink, the candidates the server would accept). Drives the real console from dist/ (npm run build) against a synthetic
// Supabase fixture whose admin_inventory_page, admin_pack_action and admin_save_product_pack follow migration
// 20261207040000 (pack_state, its checks and messages).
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
const SKIN=uuid(900);
const p=(n,name,extra)=>({id:uuid(n),name,category_id:SKIN,category:'العناية بالبشرة',price:10000,price_usd:1,cost:6000,cost_usd:0.6,manual_prices:false,max_order_qty:5,marketer_profit_cap:20,marketer_points:0,supervisor_points:0,
  sales_unit:'قطعة',active:true,app_published:true,archived_at:null,summary:'ملخص',description:'',usage:'',ingredients:'',warnings:'',tags:[],updated_at:'2026-11-29T08:00:00Z',created_at:'2026-09-01T08:00:00Z',barcode:null,
  family_id:null,family_name:null,option_name:null,option_value:null,option_swatch:null,option_position:0,pack_of:null,pack_size:null,
  media:[],collections:[],complements:[],alternatives:[],issues:[],status:'published',stock:{on_hand:0,reserved:0},sold_30d:0,published_at:'2026-09-01T08:00:00Z',fresh:false,popular_rank:null,offer:null,...extra});
const BOX=uuid(10),SACHET=uuid(11),TEA=uuid(12),TEA_S=uuid(13),SOAP=uuid(14),OLD=uuid(15);
const products=window.products=[
 p(10,'شاي الأعشاب · علبة',{price:30000}),
 p(11,'شاي الأعشاب · ظرف',{price:3500,pack_of:BOX,pack_size:10}),
 p(12,'قهوة الشعير · علبة',{price:24000}),
 p(13,'قهوة الشعير · ظرف',{price:2600}),
 p(14,'صابون الغار',{price:8000}),
 p(15,'علبة قديمة مؤرشفة',{archived_at:'2026-11-01T00:00:00Z',status:'archived',app_published:false})];
// The warehouse: on hand and reserved per product.
if(window.__long){products[0].name='شاي الأعشاب الجبلية المجففة بالطريقة التقليدية من جبال الساحل السوري · علبة عائلية كبيرة';products[1].name='شاي الأعشاب الجبلية المجففة بالطريقة التقليدية · ظرف فردي';}
const stock=window.stock={[BOX]:{qty:3,reserved:1},[SACHET]:{qty:8,reserved:0},[TEA]:{qty:2,reserved:0},[TEA_S]:{qty:0,reserved:0},[SOAP]:{qty:40,reserved:5}};
const movements=window.movements=[{id:'m0',name:'صابون الغار',product_id:SOAP,kind:'invoice',qty:40,qty_before:0,qty_after:40,reference:'INV-9',created_at:'2026-12-01T08:00:00Z'}];
const nameOf=id=>products.find(x=>x.id===id).name;
// pack_state(warehouse, product): the pair, each on hand and free, what can open and assemble.
function packState(id){
 const x=products.find(y=>y.id===id);if(!x)return null;
 const sachet=x.pack_of?x:products.find(y=>y.pack_of===x.id);if(!sachet)return null;
 const box=products.find(y=>y.id===sachet.pack_of),side=q=>({id:q.id,name:q.name,on_hand:stock[q.id]?.qty||0,free:(stock[q.id]?.qty||0)-(stock[q.id]?.reserved||0)});
 const b=side(box),s=side(sachet);
 return {warehouse_id:'w1',size:sachet.pack_size,box:b,sachet:s,can_open:Math.max(0,b.free),can_assemble:Math.max(0,Math.floor(s.free/sachet.pack_size))};
}
function row(x){
 const q=stock[x.id]||{qty:0,reserved:0},available=q.qty-q.reserved,pack=packState(x.id);
 return {product_id:x.id,name:x.name,code:'SKU-'+x.id.slice(-2),category:'العناية بالبشرة',qty:q.qty,reserved:q.reserved,available,stock_state:available<=0?'out':available<5?'low':'ok',last_movement:null,
  ...(pack?{pack:{...pack,role:x.pack_of?'sachet':'box'}}:{})};
}
// admin_pack_action: its checks and words.
function packAction(w,id,action,k){
 const st=packState(id);
 if(!st)throw 'هذا المنتج ليس علبة ظروف ولا ظرفاً من علبة';
 if(!['open','assemble'].includes(action))throw 'إجراء غير معروف على العلب';
 if(k==null||k<1||k>1000)throw 'عدد العلب من 1 إلى 1000';
 if(window.nextRefusal){const m=window.nextRefusal;window.nextRefusal=null;throw m;}
 if(action==='open'&&st.box.free<k)throw 'العلب المغلقة المتاحة '+Math.max(st.box.free,0)+' فقط';
 if(action==='assemble'&&st.sachet.free<k*st.size)throw 'الظروف المفتوحة المتاحة '+Math.max(st.sachet.free,0)+' فقط، والعلبة تحتاج '+st.size+' ظروف';
 const sign=action==='open'?1:-1,kind=action==='open'?'unpack':'pack',at=new Date().toISOString();
 const move=(pid,qty)=>{const q=stock[pid]||(stock[pid]={qty:0,reserved:0});movements.unshift({id:'m'+movements.length,name:nameOf(pid),product_id:pid,kind,qty,qty_before:q.qty,qty_after:q.qty+qty,created_at:at});q.qty+=qty;};
 move(st.box.id,-sign*k);move(st.sachet.id,sign*k*st.size);
 return packState(id);
}
// admin_save_product_pack: its checks and words.
function savePack(sid,p){
 const s=products.find(x=>x.id===sid);if(!s)throw 'المنتج غير موجود';
 if(!p||typeof p!=='object')throw 'قيمة غير صالحة في ربط العلبة';
 if(!p.box_id){s.pack_of=null;s.pack_size=null;return {sachet_id:s.id,box_id:null,size:null};}
 const b=products.find(x=>x.id===p.box_id);
 if(!b||b.archived_at)throw 'اختر علبة من المنتجات المتاحة';
 if(s.archived_at)throw 'المنتج المؤرشف لا يُربط بعلبة';
 if(b.id===s.id)throw 'الظرف والعلبة منتجان مختلفان';
 if(b.pack_of)throw 'العلبة «'+b.name+'» ظرف من علبة أخرى';
 if(products.some(x=>x.pack_of===s.id))throw '«'+s.name+'» علبة لظروف أخرى، فلا يكون ظرفاً';
 if(products.some(x=>x.pack_of===b.id&&x.id!==s.id))throw 'العلبة «'+b.name+'» مربوطة بظرف آخر';
 const n=Number(p.size);if(!Number.isInteger(n)||n<2||n>1000)throw 'عدد الظروف في العلبة من 2 إلى 1000';
 s.pack_of=b.id;s.pack_size=n;
 return {sachet_id:s.id,sachet_name:s.name,box_id:b.id,box_name:b.name,size:n};
}
const warehouse={id:'w1',name:'مستودع المزة',province:'دمشق',captains:'كابتن المزة',main:false,products:5,low:2};
const order={id:'o1',order_no:91,status:'in_delivery',order_source:'marketer_app',customer_name:'زبونة الظروف',customer_phone:'0933333333',customer_address:'دمشق',captain_id:null,area_id:null,total:12000,delivery_fee:5000,items_total:7000,created_at:'2026-12-06T10:00:00Z'};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{
  const q={then:(ok,err)=>Promise.resolve({data:table==='warehouses'?[warehouse]:table==='captains'?[{id:'captain',name:'كابتن المزة',active:true,warehouse_id:'w1'}]:[],error:table==='marketer_programme_settings'?{message:'no'}:null}).then(ok,err)};
  for(const k of ['select','order','limit','range','eq','in','gte','lte','is','not'])q[k]=()=>q;
  return q;
 },
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:path=>({data:{publicUrl:'https://assets.example/'+path}})})},
 rpc:(name,args)=>{
  window.calls.push([name,clone(args??null)]);
  if(name==='my_access')return answer(window.__readOnly?{role:'staff',perms:['console:stock:read','console:catalogue:read','console:orders:read']}:{role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[{id:SKIN,name:'العناية بالبشرة',active:true,position:0}],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='admin_products')return answer(clone(products));
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_pending_inventory_invoices')return answer({total:0,rows:[]});
  if(name==='admin_inventory_warehouses')return answer([warehouse]);
  if(name==='admin_inventory_page')return answer({rows:products.filter(x=>!x.archived_at&&(!args.p_search||x.name.includes(args.p_search))).map(row),total:5});
  if(name==='admin_inventory_movements')return answer({total:movements.length,rows:clone(movements)});
  if(name==='admin_pack_action')return (window.holdPack||Promise.resolve()).then(()=>{try{return {data:packAction(args.p_warehouse,args.p_product,args.p_action,args.p_boxes),error:null};}catch(m){return {data:null,error:{message:String(m)}};}});
  if(name==='admin_catalogue')return answer({rankings:{new_days:30,popular_days:30,popular_count:12},collections:[],tags:[],products:clone(products).map(x=>({...x,stock:{on_hand:stock[x.id]?.qty||0,reserved:stock[x.id]?.reserved||0}})).sort((a,b)=>a.name.localeCompare(b.name,'ar'))});
  if(name==='admin_offers')return answer({offers:[]});
  if(name==='admin_product_options')return answer({id:args.p_product,family_name:nameOf(args.p_product),option_name:null,options:[]});
  if(name==='invest_admin_product')return answer({product:null,current:null,pending:null,versions:[],stats:null,warehouses:[]});
  if(name==='admin_save_product_pack')return (window.holdLink||Promise.resolve()).then(()=>{try{return {data:savePack(args.p_sachet,args.p),error:null};}catch(m){return {data:null,error:{message:String(m)}};}});
  if(name==='working_orders')return answer([order]);
  if(name==='admin_order_directory')return answer({total:1,amount:order.total,offset:0,limit:50,rows:[order],facets:{all:1}});
  if(name==='admin_order_details')return answer({...order,breakdown:{product_value:7000,cost:2000,supervisor:0,marketer:0,manager:0,deputy:0,company_net:5000},items:[{id:'i1',product_id:SACHET,name:'شاي الأعشاب · ظرف',qty:2,unit_price:3500,line_total:7000,admin_price:3500,supervisor_share:0,marketer_profit:0,manager_share:0,deputy_share:0,cost:1000}],events:[]});
  if(name==='admin_order_trace')return answer({reserved:[],collection:{},entries:[
   {type:'status',status:'in_delivery',at:'2026-12-06T11:00:00Z'},
   {type:'stock',kind:'unpack',qty:-1,product:'شاي الأعشاب · علبة',warehouse:'مستودع المزة',at:'2026-12-06T11:00:01Z'},
   {type:'stock',kind:'unpack',qty:10,product:'شاي الأعشاب · ظرف',warehouse:'مستودع المزة',at:'2026-12-06T11:00:01Z'},
   {type:'stock',kind:'pack',qty:-10,product:'قهوة الشعير · ظرف',warehouse:'مستودع المزة',at:'2026-12-06T11:00:01Z'},
   {type:'stock',kind:'sale',qty:-2,product:'شاي الأعشاب · ظرف',warehouse:'مستودع المزة',at:'2026-12-06T11:00:02Z'}]});
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;

let browser,server,origin,passed=0,failed=0;
async function check(name,fn){
 try{await fn();passed++;console.log('✓ '+name);}
 catch(e){failed++;console.log('✗ '+name+'\n   '+String(e&&e.stack||e).split('\n').slice(0,5).join('\n   '));}
}
async function open({viewport={width:1280,height:900},readOnly=false,reducedMotion='no-preference',large=false,hash='stock',long=false}={}){
 const context=await browser.newContext({serviceWorkers:'block',viewport,deviceScaleFactor:1,timezoneId:'Asia/Damascus',locale:'ar-SY',reducedMotion,hasTouch:viewport.width<=760});
 await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
 await context.route('https://cdn.example/**',r=>r.fulfill({contentType:'image/png',body:Buffer.from(PNG,'base64')}));
 await context.addInitScript(({readOnly,long})=>{if(readOnly)window.__readOnly=true;if(long)window.__long=true;},{readOnly,long});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));page.on('console',m=>{if(m.type()==='error'&&!/Failed to load resource|net::ERR/.test(m.text()))errors.push(m.text());});
 await page.clock.setFixedTime(new Date(NOW));
 await page.goto(origin+'/console#'+hash);
 if(large)await page.evaluate(()=>{document.documentElement.dataset.type='large';});
 return {page,context,errors,close:()=>context.close()};
}
const shot=(page,name,opts={})=>SHOTS?page.screenshot({path:path.join(SHOTS,name+'.png'),...opts}):Promise.resolve();
const settle=page=>page.waitForTimeout(450);
const calls=(page,name)=>page.evaluate(n=>window.calls.filter(c=>c[0]===n).map(c=>c[1]),name);
const lastCall=async(page,name)=>(await calls(page,name)).at(-1);
const noOverflow=async(page,label)=>{const w=await page.evaluate(()=>({doc:document.documentElement.scrollWidth,view:innerWidth,sheet:document.querySelector('#sheet[open]')?document.querySelector('#sheet').scrollWidth-document.querySelector('#sheet').clientWidth:0}));assert.ok(w.doc<=w.view+1,`${label}: page scrolls sideways (${w.doc} > ${w.view})`);assert.ok(w.sheet<=1,`${label}: sheet scrolls sideways by ${w.sheet}px`);};
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const BOX=uuid(10),SACHET=uuid(11),TEA=uuid(12),TEA_S=uuid(13),SOAP=uuid(14);
async function warehouse(page){
 await page.locator('[data-action="inventory-warehouse"][data-value="w1"]').first().click();
 await page.locator(`[data-stock-row="${BOX}"]`).waitFor();
}
const row=(page,id)=>page.locator(`[data-stock-row="${id}"]`);
const strip=t=>t.replace(/[⁦-⁩]/g,'');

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
  await check('stock rows: the box and its sachet say what they are and what is beside them; others have no actions',async()=>{
   const {page,errors,close}=await open();
   try{
    await warehouse(page);
    const box=strip(await row(page,BOX).locator('.pack-strip').innerText());
    assert.match(box,/علبة من 10 ظروف · ظرفها «شاي الأعشاب · ظرف»/);assert.match(box,/المفتوح 8 ظروف/);
    const sachet=strip(await row(page,SACHET).locator('.pack-strip').innerText());
    assert.match(sachet,/ظرف من «شاي الأعشاب · علبة» · 10 ظروف في العلبة/);assert.match(sachet,/المغلق 3 علب/);
    assert.equal(await row(page,BOX).getByRole('button',{name:'فتح علبة'}).count(),1);
    assert.equal(await row(page,BOX).getByRole('button',{name:'تجميع ظروف'}).count(),1);
    assert.equal(await row(page,SOAP).locator('.pack-strip,.pack-actions').count(),0);
    await settle(page);await shot(page,'p01-desktop-1280-stock-pack-rows');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('open boxes: the sheet, the stepper and its keys, the pair after, the server refusal verbatim, then success: rows follow, the row glows, the toast, the call',async()=>{
   const {page,errors,close}=await open();
   try{
    await warehouse(page);
    await row(page,BOX).getByRole('button',{name:'فتح علبة'}).click();
    const form=page.locator('#pack-form');await form.waitFor();
    assert.equal(await form.locator('[name=mode]:checked').inputValue(),'open');
    assert.equal(await form.locator('[data-pack-box]').innerText(),'3');assert.equal(await form.locator('[data-pack-box-free]').innerText(),'2');
    assert.match(await form.locator('[data-pack-note]').innerText(),/علبة واحدة محجوزة لطلبات لا تُفتح/);
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'pack-boxes','the count takes the focus on desktop');
    assert.match(strip(await form.locator('[data-pack-after]').innerText()),/العلب المغلقة 3 ← 2 · الظروف المفتوحة 8 ← 18/);
    assert.match(await form.locator('[data-pack-submit]').innerText(),/فتح علبة واحدة/);
    await page.keyboard.press('ArrowUp');
    assert.equal(await form.locator('#pack-boxes').inputValue(),'2');
    assert.equal(await form.locator('.pack-step[data-value="1"]').isDisabled(),true,'no more than the free boxes');
    await page.keyboard.press('ArrowUp');
    assert.equal(await form.locator('#pack-boxes').inputValue(),'2');
    assert.match(await form.locator('[data-pack-submit]').innerText(),/فتح علبتين/);
    await form.locator('#pack-boxes').fill('٥');
    assert.equal(await form.locator('#pack-boxes').inputValue(),'5','Latin digits');
    assert.equal(await form.locator('#pack-boxes').getAttribute('aria-invalid'),'true');
    assert.match(await form.locator('[data-pack-after]').innerText(),/المتاح علبتان فقط/);
    assert.equal(await form.locator('[data-pack-submit]').isDisabled(),true);
    await form.locator('.pack-all').click();
    assert.equal(await form.locator('#pack-boxes').inputValue(),'2');
    await settle(page);await shot(page,'p02-desktop-1280-pack-open-sheet');
    // Another order reserved a box meanwhile: the server says so, the sheet keeps the count and follows the list.
    await page.evaluate(()=>{window.stock[Object.keys(window.stock)[0]].reserved=2;});
    await form.locator('[data-pack-submit]').click();
    await page.waitForFunction(()=>document.querySelector('[data-pack-error]')?.textContent==='العلب المغلقة المتاحة 1 فقط');
    await page.waitForFunction(()=>document.querySelector('[data-pack-box-free]')?.textContent==='1');
    assert.equal(await form.locator('#pack-boxes').inputValue(),'2','the count stays as typed');
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'pack-boxes');
    await settle(page);await shot(page,'p03-desktop-1280-pack-refused');
    await form.locator('.pack-step[data-value="-1"]').click();
    await form.locator('[data-pack-submit]').click();
    await form.waitFor({state:'hidden'});
    assert.deepEqual(await lastCall(page,'admin_pack_action'),{p_warehouse:'w1',p_product:BOX,p_action:'open',p_boxes:1});
    assert.match(await page.locator('#toast').innerText(),/فُتحت علبة واحدة من «شاي الأعشاب · علبة» في «مستودع المزة»؛ الظروف المفتوحة الآن 18/);
    assert.match(strip(await row(page,SACHET).locator('.pack-strip').innerText()),/المغلق علبتان/);
    assert.equal(await row(page,BOX).getAttribute('data-packed'),'','the row lights up');
    await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_inventory_page').length>=3);
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('assemble sachets: switching the action resets the count; too few free sachets say why; success sends the boxes',async()=>{
   const {page,errors,close}=await open();
   try{
    await warehouse(page);
    await row(page,SACHET).getByRole('button',{name:'تجميع ظروف'}).click();
    const form=page.locator('#pack-form');await form.waitFor();
    assert.equal(await form.locator('[name=mode]:checked').inputValue(),'assemble');
    assert.match(strip(await form.locator('[data-pack-after]').innerText()),/الظروف المفتوحة المتاحة 8 فقط، والعلبة تحتاج 10 ظروف/,'8 free sachets cannot make a box');
    assert.equal(await form.locator('[data-pack-submit]').isDisabled(),true);
    assert.match(await form.locator('[data-pack-submit]').innerText(),/لا ظروف تكفي علبة/);
    await form.locator('.offer-seg-opt',{hasText:'فتح علبة'}).click();
    assert.equal(await form.locator('#pack-boxes').inputValue(),'1');
    assert.equal(await form.locator('.pack-pair').getAttribute('data-flow'),'open');
    await form.locator('[data-pack-submit]').click();
    await form.waitFor({state:'hidden'});
    await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_inventory_page').length>=3);
    await row(page,SACHET).getByRole('button',{name:'تجميع ظروف'}).click();
    await form.waitFor();
    assert.match(strip(await form.locator('[data-pack-after]').innerText()),/العلب المغلقة 2 ← 3 · الظروف المفتوحة 18 ← 8/);
    assert.match(await form.locator('[data-pack-submit]').innerText(),/تجميع علبة واحدة من 10 ظروف/);
    await settle(page);await shot(page,'p04-desktop-1280-pack-assemble');
    await form.locator('[data-pack-submit]').click();
    await form.waitFor({state:'hidden'});
    assert.deepEqual(await lastCall(page,'admin_pack_action'),{p_warehouse:'w1',p_product:SACHET,p_action:'assemble',p_boxes:1});
    assert.match(await page.locator('#toast').innerText(),/جُمعت علبة واحدة من ظروف «شاي الأعشاب · ظرف»/);
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('movements: «تفكيك» and «تجميع» in the stock log and in the order trace',async()=>{
   const {page,errors,close}=await open();
   try{
    await warehouse(page);
    await row(page,BOX).getByRole('button',{name:'فتح علبة'}).click();
    await page.locator('#pack-form [data-pack-submit]').click();
    await page.locator('#pack-form').waitFor({state:'hidden'});
    await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_inventory_page').length>=3);
    await row(page,SACHET).getByRole('button',{name:'تجميع ظروف'}).click();
    await page.locator('#pack-form [data-pack-submit]:not([disabled])').click();
    await page.locator('#pack-form').waitFor({state:'hidden'});
    await page.locator('[data-action="inventory-tab"][data-value="movements"]').click();
    await page.locator('.stock-data tbody tr').first().waitFor();
    const log=await page.locator('.stock-data tbody').innerText();
    assert.match(log,/شاي الأعشاب · علبة\s+تفكيك\s+-1/);assert.match(log,/شاي الأعشاب · ظرف\s+تفكيك\s+\+10/);
    assert.match(log,/شاي الأعشاب · علبة\s+تجميع\s+\+1/);assert.match(log,/شاي الأعشاب · ظرف\s+تجميع\s+-10/);
    await settle(page);await shot(page,'p05-desktop-1280-movements-unpack');
    await page.goto(origin+'/console#orders');
    await page.locator('#page [data-row-order]').first().click();
    await page.locator('#sheet .trace-block').waitFor();
    const trace=await page.locator('#sheet .trace-block').innerText();
    assert.match(trace,/خروج 1 × شاي الأعشاب · علبة من مستودع المزة/);assert.match(trace,/تفكيك/);assert.match(trace,/خروج 10 × قهوة الشعير · ظرف من مستودع المزة\s+تجميع/);
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('studio box link: the sachet reads its box; resize and unlink with their words; link again from the box side with the candidates the server accepts; refusals verbatim',async()=>{
   const {page,errors,close}=await open({hash:'catalogue'});
   try{
    await page.locator('#page .catalogue-table [data-action="edit"]',{hasText:'شاي الأعشاب · ظرف'}).first().click();
    const form=page.locator('#sheet form.product-studio');await form.waitFor();
    await form.getByRole('tab',{name:'الخيارات والعلب'}).click();
    const link=page.locator('#pack-link');
    await link.locator('[data-plink-linked]').waitFor();
    assert.match(await link.innerText(),/شاي الأعشاب · علبة/);assert.match(await link.locator('.pack-flow').innerText(),/10 ظروف/);
    assert.match(await link.locator('.pack-tile.here').innerText(),/الظرف · هذا المنتج/);
    await settle(page);await link.scrollIntoViewIfNeeded();await shot(page,'p06-desktop-1280-studio-link-sachet');
    // Resize: Arabic digits, the range, the call.
    await link.locator('[data-plink-size]').fill('1');
    await link.getByRole('button',{name:'حفظ العدد'}).click();
    assert.equal(await link.locator('[data-plink-error]').innerText(),'عدد الظروف في العلبة من 2 إلى 1000');
    assert.equal(await link.locator('[data-plink-size]').getAttribute('aria-invalid'),'true');
    await link.locator('[data-plink-size]').fill('١٢');
    assert.equal(await link.locator('[data-plink-size]').inputValue(),'12');
    // The product form will not save over an unsaved count.
    await page.locator('#sheet [type=submit]').click();
    assert.equal(await link.locator('[data-plink-error]').innerText(),'احفظ عدد الظروف أو أعده كما كان قبل حفظ المنتج.');
    assert.equal((await calls(page,'commerce_save_product')).length,0);
    await link.locator('[data-plink-size]').press('Enter');
    await link.locator('.fam-notice').waitFor();
    assert.deepEqual(await lastCall(page,'admin_save_product_pack'),{p_sachet:SACHET,p:{box_id:BOX,size:12}});
    assert.match(await link.locator('.fam-notice').innerText(),/صارت العلبة «شاي الأعشاب · علبة» تُفتح إلى 12 ظرفاً/);
    assert.match(await link.locator('.pack-flow').innerText(),/12 ظرفاً/);
    // Unlink asks, then the choice of kind comes back.
    await link.getByRole('button',{name:'فك الربط'}).click();
    assert.match(await page.locator('#confirm').innerText(),/فك ربط «شاي الأعشاب · ظرف» بالعلبة «شاي الأعشاب · علبة»؟/);
    await page.locator('#confirm [data-action="confirm-yes"]').click();
    await link.locator('.plink-choose').waitFor();
    assert.deepEqual(await lastCall(page,'admin_save_product_pack'),{p_sachet:SACHET,p:{box_id:null}});
    assert.equal(await page.evaluate(()=>document.activeElement?.name),'plink_mode','the focus lands on the choice');
    // As a sachet: the candidates are the boxes the server accepts (not archived, not a sachet, not linked).
    await link.locator('.offer-seg-opt',{hasText:'ظرف من علبة'}).click();
    const names=await link.locator('.plink-pick b').allInnerTexts();
    assert.ok(names.includes('شاي الأعشاب · علبة')&&names.includes('قهوة الشعير · علبة'));
    assert.ok(!names.includes('علبة قديمة مؤرشفة')&&!names.includes('شاي الأعشاب · ظرف'),'archived and itself left out');
    await link.getByRole('button',{name:'ربط الظرف بالعلبة'}).click();
    assert.equal(await link.locator('[data-plink-error]').innerText(),'اختر علبة من المنتجات المتاحة');
    await link.locator('.plink-pick',{hasText:'قهوة الشعير · علبة'}).click();
    await link.locator('[data-plink-size]').fill('20');
    await page.evaluate(()=>{const s=window.products.find(x=>x.name==='قهوة الشعير · ظرف');s.pack_of='00000000-0000-4000-8000-000000000012';s.pack_size=5;});
    await link.getByRole('button',{name:'ربط الظرف بالعلبة'}).click();
    await page.waitForFunction(()=>document.querySelector('#pack-link [data-plink-error]')?.textContent==='العلبة «قهوة الشعير · علبة» مربوطة بظرف آخر');
    await settle(page);await shot(page,'p07-desktop-1280-studio-link-refused');
    await link.locator('.plink-pick',{hasText:'شاي الأعشاب · علبة'}).click();
    await link.getByRole('button',{name:'ربط الظرف بالعلبة'}).click();
    await link.locator('[data-plink-linked]').waitFor();
    assert.deepEqual(await lastCall(page,'admin_save_product_pack'),{p_sachet:SACHET,p:{box_id:BOX,size:20}});
    assert.match(await page.locator('#toast').innerText(),/رُبط «شاي الأعشاب · ظرف» بالعلبة «شاي الأعشاب · علبة»: 20 ظرفاً في كل علبة/);
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('studio box link from the box: it reads its sachet and opens it; a free box links a sachet; a new product says save first',async()=>{
   const {page,errors,close}=await open({hash:'catalogue'});
   try{
    await page.locator('#page .catalogue-table [data-action="edit"]',{hasText:'شاي الأعشاب · علبة'}).first().click();
    let form=page.locator('#sheet form.product-studio');await form.waitFor();
    await form.getByRole('tab',{name:'الخيارات والعلب'}).click();
    const link=page.locator('#pack-link');
    assert.match(await link.locator('.pack-tile.here').innerText(),/العلبة · هذا المنتج/);
    await link.getByRole('button',{name:'فتح الظرف'}).click();
    await page.locator('#sheet [name=name]').waitFor();
    assert.equal(await page.locator('#sheet [name=name]').inputValue(),'شاي الأعشاب · ظرف');
    await page.locator('#sheet .sheet-head [data-action="close"]').click();
    await page.locator('#page .catalogue-table [data-action="edit"]',{hasText:'قهوة الشعير · علبة'}).first().click();
    form=page.locator('#sheet form.product-studio');await form.waitFor();
    await form.getByRole('tab',{name:'الخيارات والعلب'}).click();
    await link.locator('.offer-seg-opt',{hasText:'علبة ظروف'}).click();
    const names=await link.locator('.plink-pick b').allInnerTexts();
    assert.deepEqual(names.sort(),['صابون الغار','قهوة الشعير · ظرف'].sort(),'a box, a linked sachet and itself are left out');
    await link.locator('.plink-pick',{hasText:'قهوة الشعير · ظرف'}).click();
    await link.locator('[data-plink-size]').fill('8');
    // Closing with a choice made asks first.
    await page.locator('#sheet .sheet-head [data-action="close"]').click();
    assert.match(await page.locator('#confirm').innerText(),/مغادرة التعديل؟/);
    await page.locator('#confirm [data-action="confirm-no"]').click();
    await link.getByRole('button',{name:'ربط العلبة بالظرف'}).click();
    await link.locator('[data-plink-linked]').waitFor();
    assert.deepEqual(await lastCall(page,'admin_save_product_pack'),{p_sachet:TEA_S,p:{box_id:TEA,size:8}});
    await page.locator('#sheet .sheet-head [data-action="close"]').click();
    await page.waitForTimeout(300);
    assert.equal(await page.locator('#confirm[open]').count(),0,'a saved link leaves nothing unsaved: closing asks nothing');
    await page.waitForFunction(()=>!document.querySelector('#sheet').open);
    await page.locator('#page [data-action="edit"][data-value="new-product"]').first().click();
    form=page.locator('#sheet form.product-studio');await form.waitFor();
    await form.getByRole('tab',{name:'الخيارات والعلب'}).click();
    assert.match(await page.locator('#pack-link').innerText(),/احفظ المنتج أولاً، ثم اربطه بعلبته أو بظروفه/);
    assert.match(await page.locator('#family-panel').innerText(),/احفظ المنتج أولاً، ثم أضف خياراته من هنا/);
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('reading staff: the box strip reads, its actions are hidden',async()=>{
   const {page,errors,close}=await open({readOnly:true});
   try{
    await warehouse(page);
    assert.match(strip(await row(page,BOX).locator('.pack-strip').innerText()),/علبة من 10 ظروف/);
    assert.equal(await row(page,BOX).locator('[data-action="inventory-pack"]:visible').count(),0);
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  for(const [label,viewport,large,long] of [['phone-375',{width:375,height:812},false,false],['phone-320-long-names',{width:320,height:640},false,true],['large-type-390',{width:390,height:844},true,false]]){
   await check(`${label}: the rows and the sheet fit; the stepper and the confirm stay within reach`,async()=>{
    const {page,errors,close}=await open({viewport,large,long});
    try{
     await warehouse(page);
     await row(page,BOX).scrollIntoViewIfNeeded();
     await noOverflow(page,label+' stock');
     await settle(page);await shot(page,`p08-${label}-stock-rows`);
     await row(page,BOX).getByRole('button',{name:'فتح علبة'}).click();
     const form=page.locator('#pack-form');await form.waitFor();
     // The sheet rises from the bottom: measure where it rests, once its finite entrance animations end.
     await page.evaluate(()=>Promise.all(document.getAnimations().filter(a=>a.effect?.getTiming?.().iterations!==Infinity).map(a=>a.finished.catch(()=>null))));
     assert.notEqual(await page.evaluate(()=>document.activeElement?.id),'pack-boxes','no keyboard pops up on its own on phones');
     await noOverflow(page,label+' sheet');
     for(const b of await form.locator('.pack-step,[data-pack-submit]').all()){const box=await b.boundingBox();assert.ok(box.height>=44,`${label}: a control is ${box.height}px tall`);}
     const submit=await form.locator('[data-pack-submit]').boundingBox();assert.ok(submit.y+submit.height<=viewport.height+1,'the confirm is on screen');
     await settle(page);await shot(page,`p09-${label}-pack-sheet`);
     // Android resizes the page for the keyboard (interactive-widget=resizes-content): focus, then shrink the viewport.
     await page.locator('#pack-boxes').focus();
     const kb=Math.min(300,viewport.height-300);
     await page.setViewportSize({width:viewport.width,height:viewport.height-kb});
     await page.waitForTimeout(700);
     const after=await form.locator('[data-pack-submit]').boundingBox(),input=await page.locator('#pack-boxes').boundingBox();
     assert.ok(after.y+after.height<=viewport.height-kb+1,`${label}: with the keyboard open the confirm ends at ${after.y+after.height} > ${viewport.height-kb}`);
     assert.ok(input.y>=0&&input.y+input.height<=viewport.height-kb,`${label}: with the keyboard open the field is at ${input.y}`);
     await shot(page,`p10-${label}-pack-sheet-keyboard`);
     assert.deepEqual(errors,[]);
    }finally{await close();}
   });
  }

  await check('phone 375: the studio box link fits and its controls are big enough',async()=>{
   const {page,errors,close}=await open({viewport:{width:375,height:812},hash:'catalogue'});
   try{
    await page.locator('#page .catalogue-table [data-action="edit"], #page .product-card [data-action="edit"]').first().waitFor();
    await page.evaluate(()=>{location.hash='#catalogue';});
    await page.locator('#page [data-action="edit"]',{hasText:'قهوة الشعير · علبة'}).first().click().catch(async()=>{await page.getByRole('button',{name:'جدول'}).click();await page.locator('#page [data-action="edit"]',{hasText:'قهوة الشعير · علبة'}).first().click();});
    const form=page.locator('#sheet form.product-studio');await form.waitFor();
    await form.getByRole('tab',{name:'الخيارات والعلب'}).click();
    await page.locator('#pack-link .offer-seg-opt',{hasText:'ظرف من علبة'}).click();
    await page.locator('#pack-link').scrollIntoViewIfNeeded();
    await noOverflow(page,'phone link');
    await settle(page);await shot(page,'p11-phone-375-studio-link-choose');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });

  await check('reduced motion: the glowing row and the busy spinner stay still',async()=>{
   const {page,errors,close}=await open({reducedMotion:'reduce'});
   try{
    await warehouse(page);
    await row(page,BOX).getByRole('button',{name:'فتح علبة'}).click();
    await page.locator('#pack-form [data-pack-submit]').click();
    await page.locator('#pack-form').waitFor({state:'hidden'});
    assert.equal(await row(page,BOX).locator('td').first().evaluate(e=>getComputedStyle(e).animationName),'none');
    assert.deepEqual(errors,[]);
   }finally{await close();}
  });
 }finally{
  await browser.close();server.close();
  console.log(`\n${passed} passed, ${failed} failed`);
  if(failed)process.exitCode=1;
 }
})();
