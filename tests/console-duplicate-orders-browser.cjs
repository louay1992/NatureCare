// Repeated orders in the real console against a synthetic server (20261206100000): the list flags each repeated order
// with the other order's number, the phone cards carry the same flag, the order opens with «طلب مكرر على النظام برقم …»
// and a button that opens the other order, and the quick view «طلبات مكررة» asks the server for the repeated orders
// with a removable chip. SHOTS=<dir> saves screenshots at 1440, 390 and 320 pixels (and with reduced motion).
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const P=uuid(900),A=uuid(901),C1=uuid(1),W1=uuid(3);
const base={customer_address:'المزة، شارع 1',province_id:P,province:'دمشق',area_id:A,area:'المزة',delivery_fee:5,created_at:'2026-12-06T08:00:00Z',status_at:'2026-12-06T08:00:00Z',order_source:'marketer_app',captain_id:C1,captain:'سامي',items_total:200,total:205,items_count:2,products:[{name:'ورد',qty:2}]};
const orders=[
 {...base,id:'o1',order_no:201,status:'assigned',customer_name:'عبد الرحمن المحمد الطويل الاسم للتجربة',customer_phone:'0933 111 222',team_no:7,team:'فريق الشام',marketer:'ميرا',duplicates:[{id:'o2',order_no:202}]},
 {...base,id:'o2',order_no:202,status:'assigned',customer_name:'عبد الرحمن',customer_phone:'+963933111222',team_no:9,team:'فريق حلب',marketer:'رنا',items_count:1,products:[{name:'ورد',qty:1}],duplicates:[{id:'o1',order_no:201}]},
 {...base,id:'o3',order_no:203,status:'new',captain_id:null,captain:null,customer_name:'شادي',customer_phone:'0944555666',duplicates:[]}
];
const full=o=>({...o,items:[{id:'i-'+o.id,product_id:uuid(10),name:'ورد',qty:o.items_count,unit_price:100,list_price:100,line_total:100*o.items_count}],
 breakdown:{items_total:o.items_total,delivery_fee:5,total:o.total,product_value:0,cost:0,supervisor:0,marketer:0,manager:0,deputy:0,company_net:0},events:[],price_requests:[],ledger:[],can:{edit:true,cancel:true,reassign:true,change_marketer:true}});
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{}},
 from:table=>{const rows={captains:[{id:C1,name:'سامي',active:true,warehouse_id:W1}],warehouses:[{id:W1,name:'مستودع المزة'}]}[table]||[];
  const q={then:(ok,err)=>Promise.resolve({data:rows,error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[{id:P,name:'دمشق',active:true}],areas:[{id:A,name:'المزة',province_id:P,captain_id:C1,delivery_fee:5,active:true}],audit:[],teams:[],memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='admin_products')return answer([{id:uuid(10),name:'ورد',price:100}]);
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_order_directory'){
   const rows=orders.filter(o=>!args.p_filters.duplicate||o.duplicates.length);
   return answer({total:rows.length,amount:rows.reduce((a,o)=>a+o.total,0),offset:args.p_offset,limit:args.p_limit,rows,facets:{all:3,waiting:1,new:1,assigned:2,in_delivery:0,followup:0,delivered:0,cancelled:0,returned:0,pricing:0,stale:0}});
  }
  if(name==='admin_order_details')return answer(full(orders.find(o=>o.id===args.p_order)));
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
(async()=>{
 const root=path.resolve('dist'),shots=process.env.SHOTS;
 const server=http.createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://localhost').pathname;
  const file=path.join(root,pathname==='/console'?'/console.html':pathname);
  try{const bytes=await fs.readFile(file);res.setHeader('content-type',file.endsWith('.js')?'application/javascript':file.endsWith('.css')?'text/css':file.endsWith('.svg')?'image/svg+xml':file.endsWith('.json')?'application/json':'text/html; charset=utf-8');res.end(bytes);}
  catch{res.statusCode=404;res.end('not found');}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));let browser;
 if(shots)await fs.mkdir(shots,{recursive:true});
 const shot=async(page,name)=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png')});};
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const open=async(viewport,options={})=>{
   const context=await browser.newContext({serviceWorkers:'block',viewport,...options});
   await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.goto(origin+'/console#orders');
   return {page,errors,context};
  };

  // 1) Desktop: the flag in the status column names the other order; the full sentence is its tooltip and screen-reader text.
  const {page,errors,context}=await open({width:1440,height:900});
  // Rows by their order: the other row's flag also says «#201».
  const row=id=>page.locator(`#page .orders-table tbody tr[data-row-order="${id}"]`),sheet=page.locator('#sheet');
  await row('o1').waitFor();
  const flag=row('o1').locator('.flag.duplicate');
  assert.equal(await flag.count(),1);
  assert.equal((await flag.locator('[aria-hidden="true"]').textContent()).trim(),'مكرر #202');
  assert.equal(await flag.getAttribute('title'),'طلب مكرر على النظام برقم #202');
  assert.equal(await flag.locator('.sr-only').textContent(),'طلب مكرر على النظام برقم #202');
  assert.equal(await row('o3').locator('.flag.duplicate').count(),0,'an order without a repeat has no flag');
  await shot(page,'console-list-1440');

  // 2) The order opens with the sentence and a button to the other order, which opens with the way back to the first.
  await row('o1').locator('[data-action="order"]').click();
  const block=sheet.locator('[data-testid="order-duplicates"]');
  await block.waitFor();
  assert.equal((await block.locator('h3').textContent()).trim(),'طلب مكرر على النظام برقم #202');
  assert.equal(await block.getAttribute('role'),'note');
  await page.waitForFunction(()=>window.calls.some(c=>c[0]==='admin_order_details'&&c[1].p_order==='o1'));
  await shot(page,'console-order-1440');
  await block.locator('[data-action="order"][data-value="o2"]').click();
  await sheet.locator('.sheet-head h2',{hasText:'#202'}).waitFor();
  assert.equal((await sheet.locator('[data-testid="order-duplicates"] h3').textContent()).trim(),'طلب مكرر على النظام برقم #201');
  assert.equal(await sheet.locator('[data-testid="order-duplicates"] [data-action="order"][data-value="o1"]').count(),1);
  await page.keyboard.press('Escape');

  // 3) The quick view asks the server for the repeated orders only, with a chip that removes it.
  await page.locator('[data-popover="views"] > summary').click();
  await page.locator('[data-action="order-view"][data-value="duplicate"]').click();
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1].p_filters.duplicate===true);
  await page.waitForFunction(()=>document.querySelectorAll('#page .orders-table tbody tr').length===2);
  const chip=page.locator('.filter-chip',{hasText:'مكررة'});
  assert.ok((await chip.textContent()).includes('الرقم نفسه والمنتجات نفسها'));
  await chip.locator('button').click();
  await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_order_directory').pop()[1].p_filters.duplicate===undefined);
  await page.waitForFunction(()=>document.querySelectorAll('#page .orders-table tbody tr').length===3);
  assert.deepEqual(errors,[]);
  await context.close();

  // 4) Phones (390 and 320, the second with reduced motion): the card carries the flag and the order the whole block,
  //    with nothing wider than the screen.
  for(const [width,motion] of [[390,'no-preference'],[320,'reduce']]){
   const {page,errors,context}=await open({width,height:780},{reducedMotion:motion,deviceScaleFactor:2,isMobile:true,hasTouch:true});
   const card=page.locator('.order-card[data-row-order="o1"]');
   await card.waitFor();
   assert.equal((await card.locator('.flag.duplicate [aria-hidden="true"]').textContent()).trim(),'مكرر #202');
   await shot(page,`console-cards-${width}`);
   await card.click();
   const phoneBlock=page.locator('#sheet [data-testid="order-duplicates"]');
   await phoneBlock.waitFor();
   // The record slides in on a phone: measure once every animation has settled.
   await page.waitForFunction(()=>document.getAnimations().every(a=>a.playState!=='running'||a.effect?.getComputedTiming().iterations===Infinity));
   const overflow=await page.evaluate(()=>{const s=document.querySelector('#sheet');return [...s.querySelectorAll('[data-testid="order-duplicates"] *')].filter(e=>e.getBoundingClientRect().right>innerWidth+1||e.getBoundingClientRect().left<-1).length;});
   assert.equal(overflow,0,`nothing in the block leaves a ${width}px screen`);
   const glyph=await page.locator('#sheet .duplicate-glyph i').first().evaluate(e=>getComputedStyle(e).animationName);
   assert.equal(glyph,motion==='reduce'?'none':'duplicate-echo',`the glyph moves only when motion is allowed (${motion})`);
   await page.waitForTimeout(800);
   await shot(page,`console-order-${width}${motion==='reduce'?'-reduced':''}`);
   assert.deepEqual(errors,[]);
   await context.close();
  }
  console.log('console duplicate orders: list flag, order block, link to the other order, quick view, phones 390/320 — passed');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
