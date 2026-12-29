// Test-only browser journey. Every remote request is intercepted; no production financial data is touched.
const {chromium}=require('playwright'),http=require('node:http'),fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve('apps/marketer/dist'),out=process.env.PERSONAL_SHOTS||'/tmp/naturecare-personal-shots';fs.mkdirSync(out,{recursive:true});
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url'),exp=Math.floor(Date.now()/1000)+3600;
const user={id:'00000000-0000-4000-8000-000000000100',aud:'authenticated',role:'authenticated',email:'0912345678@sales.naturecare.local',app_metadata:{},user_metadata:{},created_at:new Date().toISOString()};
const jwt=`${b64({alg:'HS256'})}.${b64({sub:user.id,exp,role:'authenticated'})}.sig`;
(async()=>{
 const server=http.createServer((req,res)=>{let f=path.join(root,new URL(req.url,'http://localhost').pathname);if(!fs.existsSync(f)||fs.statSync(f).isDirectory())f=path.join(root,'index.html');res.setHeader('content-type',({'.js':'text/javascript','.html':'text/html','.ttf':'font/ttf','.png':'image/png'}[path.extname(f)]||'application/octet-stream'));fs.createReadStream(f).pipe(res);});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  const binary=process.env.BROWSER_BINARY;browser=await chromium.launch({executablePath:binary,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  // ':off' = the administration switched purchases off (nothing held); ':missing' = a server without the functions.
  for(const entry of (process.env.PERSONAL_ROLES?.split(',')||['supervisor','manager','deputy','marketer:off','supervisor:off','supervisor:missing'])){
   const [role,mode='']=entry.split(':');let contextCalls=0;
   const context=await browser.newContext({viewport:{width:Number(process.env.PERSONAL_WIDTH||375),height:812},reducedMotion:process.env.PERSONAL_MOTION==='1'?'no-preference':'reduce',locale:'ar',serviceWorkers:'block'}),page=await context.newPage();
   const orderId='00000000-0000-4000-8000-000000000501', missing=role==='deputy';
   let available=150000,posted=0,drop=true,history=[],lastPacket,submits=0,lookups=0;const errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.route('**/*',async route=>{
    const req=route.request(),url=new URL(req.url());if(url.hostname==='127.0.0.1')return route.continue();
    const json=(data,status=200)=>route.fulfill({status,contentType:'application/json',body:JSON.stringify(data),headers:{'access-control-allow-origin':'*'}});
    if(req.method()==='OPTIONS')return route.fulfill({status:204,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'*'}});
    if(url.pathname.endsWith('/auth/v1/token'))return json({access_token:jwt,refresh_token:'fixture',token_type:'bearer',expires_in:3600,expires_at:exp,user});
    if(url.pathname.endsWith('/auth/v1/user'))return json(user);
    // The shell reads the light context, the shop the full one: this fixture answers both alike.
    const rpc=url.pathname.split('/rpc/')[1]?.replace('personal_order_access','personal_order_context'),args=req.postDataJSON()??{};
    const price=role==='marketer'?110000:100000;
    if(rpc==='staff_my_profile')return json({name:'ليلى حسن',role,membership:role==='marketer'?'approved':null,team:'فريق الشام',province:'دمشق'});
    if(rpc==='personal_order_context'){contextCalls++;if(mode==='missing')return json({code:'PGRST202',message:'Could not find the function public.personal_order_context(p_team) in the schema cache',details:null,hint:null},404);}
    if(rpc==='personal_order_context')return json({enabled:mode!=='off',name:'ليلى حسن',phone:'0930000010',role,available,held:history.filter(o=>o.state==='held').reduce((n,o)=>n+o.total,0),team_id:'t1',teams:[{id:'t1',name:'فريق الشام'}],areas:[{id:'a1',name:'دمشق · المزة',province_id:'p1',delivery_fee:5000}],products:[{id:'product1',name:'مجموعة العناية',description:'',price,max_order_qty:20,image:null}]});
    if(rpc==='personal_order_list')return json(history);
    if(rpc==='personal_order_quote')return json({revision:'fixture-revision',items:args.p_items.map(i=>({...i,name:'مجموعة العناية',unit_price:price})),items_total:args.p_items.reduce((n,i)=>n+i.qty*price,0),delivery_fee:5000,total:args.p_items.reduce((n,i)=>n+i.qty*price,5000),available,remaining:available-args.p_items.reduce((n,i)=>n+i.qty*price,5000)});
    if(rpc==='seller_submission_result'){
     lookups++;assert.deepEqual(args.p_packet,lastPacket,'lookup uses the saved packet');
     return json(history[0]?.id??null);
    }
    if(rpc==='personal_order_submit'){
     submits++;
     if(lastPacket)assert.deepEqual(args,lastPacket,'same packet after lost reply');
     lastPacket=args;
     if(missing&&drop){drop=false;return route.abort('connectionfailed');}
     if(!posted){posted++;available-=price+5000;history=[{id:orderId,order_no:501,status:'assigned',state:'held',created_at:new Date().toISOString(),total:price+5000,items_total:price,delivery_fee:5000,customer_address:args.p_customer.address,customer_name:args.p_customer.name,customer_phone:args.p_customer.phone,items:[{name:'مجموعة العناية',qty:1,unit_price:price}]}];}
     if(drop){drop=false;return route.abort('connectionfailed');}return json(orderId);
    }
    if(rpc==='personal_order_cancel'){available+=history[0].total;history[0]={...history[0],status:'cancelled',state:'released'};return json(null);}
    if(rpc==='commerce_catalog')return json({products:[],categories:[],areas:[],provinces:[]});
    if(['commerce_my_orders','marketer_order_history','marketer_notice_history','marketer_notifications','marketer_followups','marketer_pricing_requests'].includes(rpc))return json([]);
    if(rpc==='earnings_my_statement')return json({balance:available,held:0,entries:[],withdrawals:[],settings:{enabled:false,min:0,note:''}});
    if(rpc==='marketer_live_orders')return json({orders:[]});
    if(rpc==='app_brand_logo')return json(null);
    if(rpc==='marketer_programme')return json(null);
    if(rpc==='marketer_club')return json({available:0,rewards:[],claims:[],tiers:[],goals:[],preferences:{}});
    return json(null);
   });
   await page.goto('http://127.0.0.1:'+server.address().port+'/');
   await page.getByRole('textbox',{name:'رقم الموبايل',exact:true}).fill('0912345678');await page.getByLabel('كلمة المرور',{exact:true}).fill('good');await page.getByRole('button',{name:'تسجيل الدخول',exact:true}).click();
   if(mode){
    if(role==='marketer'){
     await page.getByRole('tab',{name:'حسابي',exact:true}).click();await page.getByRole('button',{name:'مظهر التطبيق',exact:true}).waitFor();
     for(let i=0;i<50&&!contextCalls;i++)await page.waitForTimeout(100);assert.ok(contextCalls>0,'the switch is read from the server');await page.waitForTimeout(300);
     assert.equal(await page.getByRole('button',{name:'طلب لنفسي',exact:true}).count(),0,'switched off hides «طلب لنفسي»');
    }else{
     await page.getByText(mode==='off'?'الشراء من الرصيد مغلق الآن':'الشراء من الرصيد غير متاح حالياً.',{exact:true}).waitFor();
     assert.equal(await page.getByRole('button',{name:'أضيفي لطلبك الشخصي',exact:true}).count(),0);
     assert.ok(!(await page.locator('body').innerText()).includes('Could not find'),'no PostgREST English text');
    }
    await page.screenshot({path:path.join(out,role+'-'+mode+'.png'),fullPage:true});assert.deepEqual(errors,[]);await context.close();console.log(entry+': personal purchases hidden with an Arabic notice OK');continue;
   }
   if(role==='marketer'){
    await page.getByRole('tab',{name:'حسابي',exact:true}).click();
    if(process.env.PERSONAL_DARK==='1'){
     await page.getByRole('button',{name:'مظهر التطبيق',exact:true}).click();await page.getByRole('radio',{name:'ليلي',exact:true}).click();await page.getByRole('radio',{name:'أكبر',exact:true}).click();await page.getByRole('button',{name:'مراجعة التغييرات',exact:true}).click();await page.getByRole('button',{name:'اعتماد المظهر',exact:true}).click();
    }
    await page.getByRole('button',{name:'طلب لنفسي',exact:true}).click();
   }
   await page.getByRole('button',{name:'أضيفي لطلبك الشخصي',exact:true}).waitFor();await page.screenshot({path:path.join(out,role+'-shop.png'),fullPage:true});
   await page.getByRole('button',{name:'أضيفي لطلبك الشخصي',exact:true}).click();
   await page.getByRole('button',{name:'متابعة إلى العنوان والدفع',exact:true}).click();
   await page.getByRole('textbox',{name:'العنوان التفصيلي',exact:true}).fill('المزة، عنوان قبول اصطناعي');
   await page.getByRole('button',{name:'دمشق · المزة',exact:true}).click();await page.getByRole('button',{name:'مراجعة السعر والرصيد',exact:true}).click();
   await page.getByText('المتبقي بعد الطلب',{exact:true}).waitFor();await page.getByRole('button',{name:'تأكيد الطلب والدفع من رصيدي',exact:true}).scrollIntoViewIfNeeded();await page.screenshot({path:path.join(out,role+'-review.png'),fullPage:true});
   await page.getByRole('button',{name:'تأكيد الطلب والدفع من رصيدي',exact:true}).click();await page.getByRole('button',{name:'التحقق من الإرسال نفسه',exact:true}).click();
   if(missing){
    const retry=page.getByRole('button',{name:'إعادة الإرسال والدفع',exact:true});
    await retry.waitFor();assert.equal(submits,1);assert.equal(posted,0);assert.equal(lookups,1);
    await retry.click();
   }
   await page.getByText('طلب شخصي 501',{exact:true}).waitFor();
   assert.equal(lookups,missing?2:1);assert.equal(submits,missing?2:1);assert.equal(posted,1);assert.equal(available,role==='marketer'?35000:45000);
   await page.getByRole('button',{name:'إلغاء الطلب وفك حجز المبلغ',exact:true}).click();await page.getByRole('button',{name:'تأكيد الإلغاء وفك الحجز',exact:true}).click();
   await page.getByText('أُعيد الحجز لرصيدك',{exact:true}).waitFor();assert.equal(available,150000);
   const historyPrice=role==='marketer'?110000:100000;
   history=[{...history[0],id:'personal-returned',order_no:502,status:'delivered',state:'partially_refunded',total:historyPrice*2+5000,items_total:historyPrice*2,items:[{name:'منتج قبول',qty:2,unit_price:historyPrice,returned_qty:1}],returns:{refunded:historyPrice,net_products:historyPrice,fee_retained:5000,partial:true,history:[{id:'return1',at:new Date().toISOString(),amount:historyPrice,note:'قطعة مرتجعة',restock:true,items:[{name:'منتج قبول',qty:1,unit_price:historyPrice}]}]}}];
   await page.getByRole('button',{name:'تحديث الطلبات والرصيد',exact:true}).click();await page.getByText('طلب شخصي 502',{exact:true}).waitFor();
   await page.getByText('أُعيد إلى رصيدك',{exact:true}).waitFor();await page.getByRole('button',{name:'عرض إيصالات المرتجع',exact:true}).click();await page.getByText('قطعة مرتجعة',{exact:true}).waitFor();
   await page.getByRole('button',{name:'إخفاء إيصالات المرتجع',exact:true}).click();
   await page.screenshot({path:path.join(out,role+'-cancelled.png'),fullPage:true});assert.deepEqual(errors,[]);await context.close();console.log(role+': review, lost reply, one debit, receipt and cancellation OK');
  }
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(e=>{console.error(e);process.exitCode=1});
