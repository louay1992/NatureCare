// Test-only browser journey: a marketer pays an ordinary order from her balance inside the normal checkout.
// All remote requests are intercepted; no production data is touched.
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {openAllProducts,openDirectory}=require('../apps/marketer/tests/e2e/products-entry.cjs');
const root=path.resolve('apps/marketer/dist'),out=process.env.BALANCE_SHOTS||'/tmp/naturecare-balance-shots';fs.mkdirSync(out,{recursive:true});
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),exp=Math.floor(Date.now()/1000)+3600;
const user={id:'00000000-0000-4000-8000-000000000100',aud:'authenticated',role:'authenticated',email:'0912345678@sales.naturecare.local',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()};
const jwt=`${b64({alg:'HS256'})}.${b64({sub:user.id,exp,role:'authenticated'})}.sig`;
const catalog={categories:[{id:'c1',name:'العناية'}],provinces:[{id:'pr1',name:'دمشق'}],areas:[{id:'a1',name:'المزة',province_id:'pr1'}],
 products:[{id:'product1',name:'مجموعة العناية',category_id:'c1',description:'وصف',price:110000,max_profit:5000,max_order_qty:20,media:[]}]};
(async()=>{
 const server=http.createServer((req,res)=>{let f=path.join(root,new URL(req.url,'http://localhost').pathname);if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join(root,'index.html');res.setHeader('content-type',({'.js':'text/javascript','.html':'text/html','.ttf':'font/ttf','.png':'image/png'}[path.extname(f)]||'application/octet-stream'));fs.createReadStream(f).pipe(res);});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  for(const scenario of ['enough','short','disabled']){
   const context=await browser.newContext({viewport:{width:375,height:812},reducedMotion:'reduce',locale:'ar',serviceWorkers:'block'}),page=await context.newPage();
   let available=scenario==='short'?90000:300000,normalSubmits=0,walletSubmits=0,history=[];const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());if(url.hostname==='127.0.0.1')return route.continue();
    const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data),headers:{'access-control-allow-origin':'*'}});
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
    if(url.pathname.endsWith('/auth/v1/token'))return json({access_token:jwt,refresh_token:'fixture',token_type:'bearer',expires_in:3600,expires_at:exp,user});
    if(url.pathname.endsWith('/auth/v1/user'))return json(user);
    // The shell reads the light context, the cart the full one: this fixture answers both alike.
    const rpc=url.pathname.split('/rpc/')[1]?.replace('personal_order_access','personal_order_context'),args=req.postDataJSON()??{};
    if(rpc==='staff_my_profile')return json({name:'ليلى حسن',role:'marketer',membership:'approved',team:'فريق الشام',province:'دمشق'});
    if(rpc==='personal_order_context')return json({enabled:scenario!=='disabled',name:'ليلى حسن',phone:'0912345678',role:'marketer',available,held:0,team_id:'t1',teams:[{id:'t1',name:'فريق الشام'}],areas:[{id:'a1',name:'المزة',province_id:'pr1',delivery_fee:5000}],products:[{id:'product1',name:'مجموعة العناية',description:'',price:100000,max_order_qty:20,image:null}],offers:[{scope:'order',min:100000,kind:'amount',value:5000,free_delivery:false,label:''},{scope:'order',min:500000,kind:'percent',value:10,free_delivery:true,label:'عرض كبير'},{scope:'product',product_id:'product1',product_name:'مجموعة العناية',min_qty:3,kind:'amount',value:2000,free_delivery:false,label:''}]});
    if(rpc==='personal_order_list')return json(history);
    if(rpc==='personal_order_quote'){const items=args.p_items.reduce((n,i)=>n+i.qty*100000,0);assert.ok(!('profit' in args.p_items[0]),'the wallet quote carries no profit');return json({revision:'rev',items:args.p_items.map(i=>({...i,name:'مجموعة العناية',unit_price:100000})),items_total:items,delivery_fee:5000,discount:5000,delivery_discount:0,offer:{scope:'order',min:100000,kind:'amount',value:5000,free_delivery:false,label:''},offers_applied:[{scope:'order',min:100000,kind:'amount',value:5000,free_delivery:false,label:'',discount:5000,delivery_discount:0}],total:items,available,remaining:available-items});}
    if(rpc==='personal_order_submit'){walletSubmits++;available-=args.p_items.reduce((n,i)=>n+i.qty*100000,0);history=[{id:'w1',order_no:601,status:'assigned',state:'held',created_at:new Date().toISOString(),total:100000,items_total:100000,delivery_fee:5000,discount:5000,delivery_discount:0,customer_address:args.p_customer.address,customer_name:args.p_customer.name,customer_phone:args.p_customer.phone,items:[{name:'مجموعة العناية',qty:1,unit_price:100000}]}];return json('w1');}
    if(rpc==='commerce_quote_order')return json({revision:'n',items_total:110000,delivery_fee:5000,total:115000,items:args.p_items.map(i=>({name:'مجموعة العناية',qty:i.qty,unit_price:110000,profit:i.profit}))});
    if(rpc==='commerce_submit_order'){normalSubmits++;return json('n1');}
    if(rpc==='marketer_availability_catalogue')return json({checked_at:new Date().toISOString(),products:{},multi_provinces:[]});
    if(rpc==='marketer_availability_check')return json({province_id:args.p_province,area_id:args.p_area,items:args.p_items.map(({product_id,qty})=>({product_id,qty,state:'immediate'}))});
    if(rpc==='commerce_catalog')return json(catalog);
    if(['commerce_my_orders','marketer_order_history','marketer_notice_history','marketer_notifications','marketer_followups','marketer_pricing_requests'].includes(rpc))return json([]);
    if(rpc==='marketer_profit_preferences')return json({});
    if(rpc==='earnings_my_statement')return json({balance:available,held:0,entries:[],withdrawals:[],settings:{enabled:false,min:0,note:''}});
    if(rpc==='marketer_live_orders')return json({orders:[]});
    if(rpc==='marketer_club')return json({available:0,rewards:[],claims:[],tiers:[],goals:[],preferences:{}});
    return json(null);
   });
   await page.goto('http://127.0.0.1:'+server.address().port+'/');
   await page.getByRole('textbox',{name:'رقم الموبايل',exact:true}).fill('0912345678');await page.getByLabel('كلمة المرور',{exact:true}).fill('good');await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).click();
   // «طلب لنفسي» is gone from the account: the balance is a payment choice inside the order.
   await page.getByRole('tab',{name:'حسابي',exact:true}).click();await page.getByRole('button',{name:'مظهر التطبيق',exact:true}).waitFor();await page.waitForTimeout(400);
   assert.equal(await page.getByRole('button',{name:'طلب لنفسي',exact:true}).count(),0,'no separate personal-order entry in the account');
   await page.getByRole('tab',{name:'المنتجات',exact:true}).click();
   await openDirectory(page);
   if(scenario!=='disabled')await page.getByRole('button',{name:/اطلعي على عروض التسوق من الرصيد/}).first().waitFor();
   await page.getByRole('tab',{name:'الرئيسية',exact:true}).click();
   if(scenario!=='disabled'){
    // The section is reachable from the home page and from the product gallery, and a tapped offer leads to the products.
    await page.getByRole('button',{name:/اطلعي على عروض التسوق من الرصيد/}).first().click();
    await page.getByText('عند شراء 3 قطعة فأكثر من مجموعة العناية',{exact:false}).first().waitFor();
    await page.getByText('خصم 2,000 ل.س عن كل قطعة',{exact:false}).first().waitFor();
    await page.screenshot({path:path.join(out,scenario+'-offers.png'),fullPage:true});
    await page.getByRole('button',{name:/عرض المنتج/}).first().click();
    await page.getByRole('button',{name:'أضيفي إلى السلة',exact:true}).waitFor();
    await page.getByRole('button',{name:'رجوع',exact:true}).first().click();
    await page.getByRole('button',{name:/اختيار المنتجات/}).first().click();
    await page.getByRole('button',{name:'مجموعة العناية',exact:true}).first().waitFor();
   }else{
    await page.waitForTimeout(400);assert.equal(await page.getByRole('button',{name:/اطلعي على عروض التسوق من الرصيد/}).count(),0,'no offers section while purchases are off');
   }
   await page.getByRole('tab',{name:'المنتجات',exact:true}).click();
   await openAllProducts(page);
   await page.getByRole('button',{name:'مجموعة العناية',exact:true}).first().click();
   await page.getByRole('button',{name:'أضيفي إلى السلة',exact:true}).click();
   await page.getByRole('button',{name:'عرض السلة',exact:true}).click();
   await page.getByRole('button',{name:'إتمام الطلب',exact:true}).click();
   const toggle=page.getByRole('switch',{name:'اطلب وادفع من رصيدي',exact:true});
   if(scenario==='disabled'){await page.getByRole('textbox',{name:'اسم الزبون',exact:true}).waitFor();await page.waitForTimeout(400);assert.equal(await toggle.count(),0,'hidden while the administration has purchases off');await context.close();console.log('disabled: toggle hidden OK');continue;}
   await toggle.waitFor();
   assert.equal(await page.getByRole('textbox',{name:'اسم الزبون',exact:true}).inputValue(),'','fields stay empty by default');
   await toggle.click();
   await page.getByText('سيتم خصم ثمن هذا الطلب من رصيدك المالي.',{exact:true}).first().waitFor();
   await page.getByText('عروض التسوق من الرصيد',{exact:true}).filter({visible:true}).first().waitFor();
   await page.getByText(/حصلتِ على عرض: خصم 5,000 ل.س/).waitFor();
   await page.getByText(/لتصلي إلى خصم 10% \+ توصيل مجاني/).waitFor();
   if(scenario==='short'){
    await page.getByText('لا يمكن إتمام طلبك، رصيدك الحالي لا يكفي لإتمام الطلب.',{exact:true}).first().waitFor();
    assert.ok(await page.getByRole('button',{name:'التالي',exact:true}).isDisabled(),'cannot continue without enough balance');
    await page.screenshot({path:path.join(out,'short.png'),fullPage:true});assert.equal(walletSubmits+normalSubmits,0);assert.deepEqual(errors,[]);await context.close();console.log('short: immediate refusal OK');continue;
   }
   await page.getByRole('textbox',{name:'اسم الزبون',exact:true}).fill('سلمى');await page.getByRole('textbox',{name:'رقم موبايل الزبون',exact:true}).fill('0944000111');
   await page.screenshot({path:path.join(out,'enough-customer.png'),fullPage:true});
   await page.getByRole('button',{name:'التالي',exact:true}).click();
   await page.getByRole('button',{name:'اختاري المحافظة',exact:true}).click();await page.getByRole('textbox',{name:'ابحثي عن منطقة أو محافظة',exact:true}).fill('مزه');
   await page.getByRole('radio',{name:/^المزة.*دمشق$/}).click();await page.getByRole('heading',{name:'أين يصل الطلب؟',exact:true}).waitFor({state:'detached'});
   await page.getByRole('textbox',{name:'العنوان التفصيلي',exact:true}).fill('شارع المزة بجانب الجامع');
   await page.getByRole('button',{name:'مراجعة السعر وأجرة التوصيل',exact:true}).click();
   await page.getByText('يُخصم من رصيدك',{exact:true}).waitFor();await page.getByText('عرض الإدارة',{exact:true}).waitFor();await page.getByText('المتبقي بعد الطلب',{exact:true}).waitFor();
   assert.equal(await page.getByText('ربحك المتوقع',{exact:true}).count(),0,'no profit row on a balance order');
   await page.screenshot({path:path.join(out,'enough-review.png'),fullPage:true});
   await page.getByRole('button',{name:'تأكيد والدفع من رصيدي',exact:true}).click();
   await page.getByText('استلم النظام طلبك رقم 601.',{exact:true}).waitFor();
   assert.equal(walletSubmits,1);assert.equal(normalSubmits,0);assert.equal(available,200000);await page.getByText('وفّرتِ بعرض الإدارة',{exact:true}).waitFor();
   await page.getByRole('button',{name:'سجل طلباتي من الرصيد',exact:true}).waitFor();await page.screenshot({path:path.join(out,'enough-done.png'),fullPage:true});
   assert.deepEqual(errors,[]);await context.close();console.log('enough: toggle, notice, review without profit, one wallet debit, receipt OK');
  }
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1});
