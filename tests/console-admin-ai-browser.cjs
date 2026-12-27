const {createServer}=require('node:http');
const {readFile,mkdir}=require('node:fs/promises');
const {resolve,join}=require('node:path');
const assert=require('node:assert/strict');
const {chromium}=require('playwright');

const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const orderId=id(102),decisionId=id(103),warehouseId=id(202),mainId=id(301),productId=id(207);
const mini='gpt-5.4-mini-2026-03-17',luna='gpt-6-luna';
const models=[
 {id:luna,label:'GPT-6 Luna',input_rate:0.1,cached_rate:0.01,output_rate:0.5},
 {id:mini,label:'GPT-5.4 mini',input_rate:0.75,cached_rate:0.075,output_rate:4.5},
];
const stamp=new Date().toISOString();
const order={id:orderId,order_no:1642,status:'assigned',status_at:stamp,created_at:stamp,customer_name:'زبون معاينة',
 customer_phone:'0900000000',captain_id:id(203),captain:'كابتن معاينة',total:167,delivery_fee:17,
 items:[],breakdown:{},events:[],price_requests:[],order_source:'marketer_app'};
const captain={id:order.captain_id,name:order.captain,active:true,warehouse_id:warehouseId};
const warehouses=[{id:warehouseId,name:'مستودع المزة'},{id:mainId,name:'المستودع الرئيسي',is_main:true}];
const rpcValues={
 subscription_access:{schema:1,allowed:true,configured:false},
 commerce_admin_data:{categories:[],provinces:[],areas:[],audit:[],teams:[],memberships:[],media:[],settings:{}},
 commerce_operations_summary:{waiting:[],waiting_count:0,reservations:[]},
 working_orders:[order],admin_products:[],admin_order_details:order,admin_order_trace:{entries:[],reserved:[]},
 admin_order_directory:{rows:[order],total:1,amount:167,facets:{}},
 admin_attention:{items:[{id:'stale',count:3,oldest:stamp,route:'orders',filter:{stale:true}}],at:stamp},
 admin_stock_attention:{settings:{},requests:[],holds:[],counts:{held_orders:0,open_requests:0,urgent_requests:0}},
 admin_home_trends:{to:'2026-12-05',from:'2026-12-05',currency:'ل.س',series:[{day:'2026-12-05',created:14,delivered:13,collected:3000}],
  yesterday:{created:11,delivered:12,collected:2000},totals:{created:14,created_delivered:13,delivered:13,collected:3000},split:{}},
 admin_decision_detail:{id:decisionId,order_id:orderId,order_no:1642,reason:'address',status:'open',note:'تأكيد نقطة اللقاء.',can_draft:true},
};

const browserFixture=`
const data=${JSON.stringify(rpcValues)},tables=${JSON.stringify({captains:[captain],warehouses})};
const role=new URL(location.href).searchParams.get('role')||'full';
const session={user:{id:'fixture-full',email:'qa@example.test'},access_token:role};
const answer=data=>Promise.resolve({data,error:null});
window.calls=[];
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:fn=>{window.authState=fn;return{}},stopAutoRefresh:()=>{}},
 from:table=>{const q={then:(ok,err)=>answer(tables[table]||[]).then(ok,err)};for(const k of ['select','order','limit','range','eq','in'])q[k]=()=>q;return q;},
 rpc:(name,args)=>{window.calls.push([name,args]);if(name==='my_access')return answer(role==='staff'?{role,perms:['ads_operations']}:{role:'full',perms:[],is_owner:role==='owner'});
  return answer(data[name]??[]);},
 functions:{invoke:async(name,options)=>{
  if(name!=='admin-ai')return {data:null,error:new Error('fixture: unknown function')};
  const r=await fetch('/fixture/agent',{method:'POST',headers:{'content-type':'application/json',authorization:'Bearer '+session.access_token},body:JSON.stringify(options.body),signal:options.signal});
  return r.ok?{data:await r.json(),error:null}:{data:null,error:{context:r}};
 }},
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;

async function main(){
 const {createAdminAiHandler}=await import('../supabase/functions/admin-ai/handler.js');
 let stockFault=true, available=2, selected=mini, rejectSettings=false;
 const providerCalls=[];
 const settings=previous=>({
  month:previous?'2026-11-01':'2026-12-01',models,selected,limit:1000,attempts:previous?0:4,measured:previous?0:3,
  failed:0,input_tokens:previous?0:1500,cached_tokens:previous?0:100,output_tokens:previous?0:30,web_searches:previous?0:1,
  estimated_usd:previous?null:0.00121,by_model:previous?[]:[
   {model:luna,label:'GPT-6 Luna',attempts:2,input_tokens:1000,output_tokens:20,estimated_usd:0.00011},
   {model:mini,label:'GPT-5.4 mini',attempts:1,input_tokens:500,output_tokens:10,estimated_usd:0.0011},
  ],
 });
 const handler=createAdminAiHandler({origin:'http://local.test',enabled:true,now:()=>stamp,
  interpret:async()=>null,
  modelRpc:async name=>name==='admin_ai_begin_model_call'?{id:id(701),model:selected}:name==='admin_ai_confirm_model_call',
  consultant:{
   plan:async(_model,question,ctx)=>{
    providerCalls.push(['plan',question,ctx.history.length]);
    if(question.includes('المبيعات'))return {usage:{input:100,cached:5,output:20},plan:{kind:'reports',topics:['sales'],days:7}};
    return {usage:{input:100,cached:5,output:20},plan:{kind:'general',reply:'فكرة أولى\nفكرة ثانية'}};
   },
   answer:async()=>({usage:{input:100,cached:5,output:20},reply:'فيك تراجع المبيعات من مساحة العمل.'}),
   research:async(_model,question)=>{
    providerCalls.push(['research',question]);
    return {usage:{input:100,cached:5,output:20},reply:'نتيجة من مرجع عام.',citations:[{url:'https://example.org/article',title:'مرجع الاختبار',at:17}],searches:1};
   },
  },
  session:async token=>async(name,args)=>{
   if(name==='my_access')return {role:token==='staff'?'staff':'full',is_owner:token==='owner'};
   if(name==='admin_ai_model_settings')return settings(args.p_previous);
   if(name==='admin_ai_set_model'){
    if(rejectSettings)throw Error('fixture save failure');
    selected=args.p_model;
    return settings(args.p_previous);
   }
   if(name==='admin_stock_attention'&&stockFault)throw Error('fixture partial failure');
   if(name==='admin_ai_order_snapshot'){
    if(args.p_ref!==orderId&&args.p_ref!=='1642')return null;
    return {id:orderId,number:'1642',status:'assigned',status_at:stamp,at:stamp,assigned:true,type:'delivery',reserved:{units:0},
     payment:{method:'cash',status:'due'},followup:{kind:'postpone',confirmed:false},decision:{id:decisionId,reason:'address'},
     holds:[{product_id:productId,product:'كريم مثال',warehouse_id:warehouseId,warehouse:warehouses[0].name,
       short:3,incoming:0,source_available:available,transferable:true,eta:stamp}],source:{id:mainId,name:warehouses[1].name}};
   }
   return rpcValues[name];
  },
 });
 const type={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.css':'text/css',
  '.svg':'image/svg+xml','.ttf':'font/ttf','.json':'application/json','.png':'image/png'};
 const server=createServer(async(req,res)=>{
  const pathname=new URL(req.url,'http://127.0.0.1').pathname;
  try{
   if(pathname==='/fixture/agent'){
    const chunks=[];
    for await(const chunk of req)chunks.push(chunk);
    const response=await handler(new Request('http://local.test/fixture/agent',{method:'POST',
     headers:{authorization:req.headers.authorization},body:Buffer.concat(chunks).toString()}));
    res.writeHead(response.status,{'content-type':'application/json'});
    return res.end(await response.text());
   }
   if(pathname==='/app-config.js'||pathname==='/vendor/supabase.js'){
    res.writeHead(200,{'content-type':type['.js']});
    return res.end(pathname==='/app-config.js'?
     'globalThis.DELIVERY_CONFIG={supabaseUrl:"http://local.test",supabaseAnonKey:"fixture",adminAi:true};':browserFixture);
   }
   const file=resolve('dist','.'+(pathname==='/console'?'/console.html':pathname));
   if(!file.startsWith(resolve('dist')+'/'))throw Error('outside test files');
   res.writeHead(200,{'content-type':type[file.slice(file.lastIndexOf('.'))]||'application/octet-stream'});
   return res.end(await readFile(file));
  }catch{if(!res.headersSent)res.writeHead(404);res.end();}
 });
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const context=await browser.newContext({viewport:{width:1440,height:900},serviceWorkers:'block'});
  await context.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  const page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.goto(origin+'/console#home');
  const dialog=page.locator('#admin-ai');
  const trigger=page.getByRole('button',{name:'سؤال وكيل NatureCare'});
  await trigger.click();
  assert.equal(await dialog.getByRole('button',{name:'إعدادات الوكيل والاستهلاك'}).count(),0);
  assert.equal(await dialog.getByRole('button',{name:'بحث بالويب'}).count(),0);
  await dialog.getByRole('heading',{name:'ما المطلوب مراجعته اليوم؟'}).waitFor();
  const screenshotDir=process.env.ADMIN_AI_SCREENSHOT_DIR;
  if(screenshotDir){
   await mkdir(screenshotDir,{recursive:true});
   await page.screenshot({path:join(screenshotDir,'naturecare-admin-ai-desktop.png'),animations:'disabled'});
  }
  await dialog.getByRole('button',{name:'موجز اليوم',exact:true}).click();
  await dialog.getByText('تعذّرت قراءة المخزون والتوريد.',{exact:true}).waitFor();
  assert.match(await dialog.locator('.ai-metrics').textContent(),/14/);
  stockFault=false;
  await dialog.getByRole('button',{name:'تحديث الموجز'}).click();
  await dialog.getByRole('heading',{name:'موجز اليوم'}).waitFor();
  assert.equal(await dialog.getByText('تعذّرت قراءة المخزون والتوريد.',{exact:true}).count(),0);
  await dialog.getByRole('button',{name:'افتح الطلبات المطابقة'}).click();
  await page.waitForURL('**/console#orders');
  await page.waitForFunction(()=>window.calls.some(([name,params])=>name==='admin_order_directory'&&params?.p_filters?.stale===true));
  const orderButton=page.locator('#page [data-action="order"][data-value="'+orderId+'"]').first();
  await orderButton.click();
  const sheet=page.locator('#sheet');
  const askOrder=sheet.getByRole('button',{name:'سؤال الوكيل عن هذا الطلب'});
  await askOrder.click();
  await dialog.getByRole('heading',{name:'محقّق الطلب #1642'}).waitFor();
  await dialog.getByText('موعد تأجيل مقترح',{exact:true}).waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  assert.equal(await sheet.isVisible(),true);
  assert.equal(await askOrder.evaluate(node=>document.activeElement===node),true);

  await askOrder.click();
  await dialog.getByRole('heading',{name:'محقّق الطلب #1642'}).last().waitFor();
  await dialog.getByRole('button',{name:'جهّز مسودة رد'}).last().click();
  await dialog.getByRole('heading',{name:'مسودة رد للكابتن'}).waitFor();
  assert.match(await dialog.locator('.ai-draft textarea').inputValue(),/تأكيد العنوان/);
  await dialog.getByRole('button',{name:'راجع الرد على طلب القرار'}).click();
  await sheet.locator('#ops-decision-form').waitFor();
  assert.equal(await page.evaluate(()=>window.calls.some(([name])=>name==='admin_answer_decision')),false);

  await sheet.getByRole('button',{name:'إغلاق',exact:true}).first().click();
  await trigger.click();
  await dialog.getByRole('button',{name:'جهّز مسودة مناقلة'}).last().click();
  await dialog.getByRole('heading',{name:'مسودة مناقلة للطلب #1642'}).waitFor();
  assert.match(await dialog.locator('.ai-draft dl').textContent(),/قطعتان من أصل 3 قطع ناقصة/);
  available=1;
  await dialog.getByRole('button',{name:'راجع المناقلة'}).click();
  await dialog.getByText('تغيّرت البيانات. يلزم مراجعة المسودة المحدّثة قبل المتابعة.').waitFor();
  assert.match(await dialog.locator('.ai-draft dl').textContent(),/قطعة واحدة من أصل 3 قطع ناقصة/);
  await dialog.getByRole('button',{name:'راجع المناقلة'}).click();
  await sheet.getByText('مناقلة مقترحة لنقص الطلب',{exact:false}).waitFor();
  assert.equal(await sheet.locator('[data-transfer-line] input').inputValue(),'1');
  assert.equal(await page.evaluate(()=>window.calls.some(([name])=>name==='admin_create_stock_transfer')),false);

  await page.evaluate(()=>window.authState('SIGNED_OUT'));
  await page.getByRole('heading',{name:'دخول الإدارة'}).waitFor();
  assert.equal(await dialog.locator('.ai-turn').count(),0);
  const scoped=await context.newPage();
  scoped.on('pageerror',error=>errors.push(error.message));
  await scoped.goto(origin+'/console?role=staff#ad-funding');
  await scoped.waitForFunction(()=>window.calls.some(([name])=>name==='my_access'));
  assert.equal(await scoped.getByRole('button',{name:'سؤال وكيل NatureCare'}).count(),0);
  assert.equal(await scoped.locator('#admin-ai[open]').count(),0);
  assert.deepEqual(errors,[]);

  const owner=await context.newPage();
  owner.on('pageerror',error=>errors.push(error.message));
  await owner.goto(origin+'/console?role=owner#home');
  await owner.getByRole('button',{name:'سؤال وكيل NatureCare'}).click();
  const ownerDialog=owner.locator('#admin-ai');
  await ownerDialog.getByRole('button',{name:'موجز اليوم',exact:true}).click();
  await ownerDialog.getByRole('heading',{name:'موجز اليوم'}).waitFor();
  const options=ownerDialog.getByRole('button',{name:'إعدادات الوكيل والاستهلاك'});
  await options.click();
  await ownerDialog.getByText('مفتاح الخدمة مضبوط').waitFor();
  const model=ownerDialog.getByLabel('موديل OpenAI');
  const save=ownerDialog.getByRole('button',{name:'حفظ الموديل'});
  assert.equal(await model.inputValue(),mini);
  assert.equal(await save.isDisabled(),true);
  await model.selectOption(luna);
  assert.match(await ownerDialog.locator('#ai-model-price').textContent(),/إدخال 0\.1 دولار/);
  rejectSettings=true;
  await save.click();
  await ownerDialog.getByText('تعذّر حفظ الموديل. يمكن إعادة المحاولة.').waitFor();
  assert.equal(await model.inputValue(),luna);
  rejectSettings=false;
  await save.click();
  await ownerDialog.getByText('تم حفظ الموديل.').waitFor();
  assert.equal(selected,luna);
  assert.equal(await save.isDisabled(),true);
  assert.match(await ownerDialog.locator('.ai-usage-metrics').textContent(),/0\.00121 دولار/);
  const period=ownerDialog.getByLabel('فترة الاستهلاك');
  await period.selectOption('previous');
  await ownerDialog.getByText('لا استدعاءات مسجّلة في هذه الفترة.').waitFor();
  await period.selectOption('current');
  await ownerDialog.getByText('0.00121 دولار',{exact:true}).waitFor();
  if(screenshotDir)await owner.screenshot({path:join(screenshotDir,'naturecare-admin-ai-settings-desktop.png'),animations:'disabled'});
  await owner.keyboard.press('Escape');
  assert.equal(await options.evaluate(node=>document.activeElement===node),true);
  assert.equal(await ownerDialog.getByRole('heading',{name:'موجز اليوم'}).isVisible(),true);
  await options.click();
  await ownerDialog.getByText('0.00121 دولار',{exact:true}).waitFor();
  assert.equal(await model.inputValue(),luna);
  await ownerDialog.getByText('عمليات البحث بالويب',{exact:true}).waitFor();
  await ownerDialog.getByRole('button',{name:'رجوع للمحادثة'}).click();
  const ownerInput=ownerDialog.getByRole('textbox',{name:'سؤالك للوكيل'});
  const ownerSend=ownerDialog.getByRole('button',{name:'إرسال السؤال'});
  await ownerInput.fill('عطيني أفكار لموضوع خارج الشركة');
  await ownerSend.click();
  await ownerDialog.getByRole('heading',{name:'رد الوكيل'}).waitFor();
  assert.match(await ownerDialog.locator('.ai-answer-text').last().textContent(),/فكرة أولى\nفكرة ثانية/);
  await ownerInput.fill('وسّع الفكرة الأولى');
  await ownerSend.click();
  await ownerDialog.getByRole('heading',{name:'رد الوكيل'}).nth(1).waitFor();
  assert.equal(providerCalls.at(-1)[2],1);
  await ownerInput.fill('حلل المبيعات آخر أسبوع');
  await ownerSend.click();
  await ownerDialog.getByRole('heading',{name:'تحليل NatureCare'}).waitFor();
  await ownerDialog.getByRole('button',{name:'افتح القسم',exact:true}).click();
  await ownerDialog.waitFor({state:'hidden'});

  await owner.getByRole('button',{name:'سؤال وكيل NatureCare'}).click();
  const webMode=ownerDialog.getByRole('button',{name:'بحث بالويب'});
  await webMode.click();
  assert.equal(await webMode.getAttribute('aria-pressed'),'true');
  await ownerInput.fill('ابحث عن موضوع حديث');
  await ownerSend.click();
  await ownerDialog.getByRole('heading',{name:'بحث خارجي'}).waitFor();
  const citation=ownerDialog.getByRole('link',{name:'مرجع الاختبار',exact:true});
  assert.equal(await citation.getAttribute('href'),'https://example.org/article');
  assert.equal(await citation.getAttribute('rel'),'noopener noreferrer');
  assert.deepEqual(providerCalls.at(-1),['research','ابحث عن موضوع حديث']);
  assert.deepEqual(errors,[]);

  const mobileContext=await browser.newContext({viewport:{width:375,height:720},isMobile:true,hasTouch:true,deviceScaleFactor:1,
   serviceWorkers:'block',reducedMotion:'reduce',colorScheme:'dark'});
  await mobileContext.route('**/*',route=>route.request().url().startsWith(origin)?route.continue():route.abort());
  const mobile=await mobileContext.newPage();
  await mobile.goto(origin+'/console?role=owner#home');
  await mobile.getByRole('button',{name:'سؤال وكيل NatureCare'}).tap();
  const mobileDialog=mobile.locator('#admin-ai');
  await mobileDialog.getByRole('textbox',{name:'سؤالك للوكيل'}).fill('ليش الطلب #١٦٤٢ واقف؟');
  await mobileDialog.getByRole('button',{name:'إرسال السؤال'}).tap();
  await mobileDialog.getByRole('heading',{name:'محقّق الطلب #1642'}).waitFor();
  await mobile.evaluate(()=>document.documentElement.dataset.type='large');
  assert.equal(Math.round((await mobileDialog.boundingBox()).width),375);
  assert.equal(await mobileDialog.evaluate(el=>getComputedStyle(el).animationName),'none');
  if(screenshotDir)await mobile.screenshot({path:join(screenshotDir,'naturecare-admin-ai-mobile.png'),animations:'disabled'});
  await mobileDialog.getByRole('button',{name:'إعدادات الوكيل والاستهلاك'}).tap();
  await mobileDialog.getByText('0.00121 دولار',{exact:true}).waitFor();
  if(screenshotDir)await mobile.screenshot({path:join(screenshotDir,'naturecare-admin-ai-settings-mobile.png'),animations:'disabled'});
  const mobileSettings=mobileDialog.locator('#admin-ai-settings');
  assert.equal(await mobileSettings.evaluate(el=>getComputedStyle(el).animationName),'none');
  for(const viewport of [{width:320,height:650},{width:667,height:375}]){
   await mobile.setViewportSize(viewport);
   const geometry=await mobileDialog.evaluate(d=>({w:d.clientWidth,s:d.scrollWidth,
    children:[...d.children].map(c=>[c.className,c.clientWidth,c.scrollWidth,Math.round(c.getBoundingClientRect().left)])}));
   assert.ok(geometry.s<=geometry.w, JSON.stringify({viewport,...geometry}));
   assert.ok((await mobileSettings.evaluate(el=>el.scrollWidth-el.clientWidth))<=1);
   assert.ok(await mobileDialog.getByRole('button',{name:'حفظ الموديل'}).isVisible());
  }
  await mobileDialog.getByRole('button',{name:'إغلاق وكيل NatureCare'}).tap();
  assert.equal(await mobileDialog.isVisible(),false);
  console.log('Admin AI browser: operational flows, owner-only model save and retry, usage periods, chat return, phone/landscape/dark/reduced motion');
 }finally{
  await browser?.close();
  await new Promise(resolve=>server.close(resolve));
 }
}
main().catch(error=>{console.error(error);process.exitCode=1;});
