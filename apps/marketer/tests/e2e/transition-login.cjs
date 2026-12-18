// Run against an exported sales web bundle. All requests are intercepted locally.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const root=path.resolve(process.argv[2]||'dist/web');
const role=path.basename(root)==='supervisor'?'supervisor':'marketer';
const shots=path.resolve(process.argv[3]||'out/transition');
const b64=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const exp=Math.floor(Date.now()/1000)+3600;
const jwt=b64({alg:'HS256'})+'.'+b64({sub:'u1',exp,role:'authenticated',session_id:'80000000-0000-4000-8000-000000000001'})+'.sig';
const user={id:'u1',email:'0912345678@sales.naturecare.local',role:'authenticated',aud:'authenticated',app_metadata:{},user_metadata:{}};
async function run(){
 fs.mkdirSync(shots,{recursive:true});
 const browser=await chromium.launch({executablePath:process.env.CHROME_BIN});
 try{
 for(const width of (process.env.WIDTHS||'320,390,1366').split(',').map(Number)){
  const page=await browser.newPage({viewport:{width,height:width===320?640:850},reducedMotion:width===320?'reduce':'no-preference',serviceWorkers:'block'});
  page.setDefaultTimeout(22000);
  const errors=[],actions=[];
  page.on('pageerror',e=>errors.push(String(e)));
  const autofill=process.env.TEST_WEB_OTP==='1';
  if(autofill) await page.addInitScript(()=>{
    window.OTPCredential=class {};
    window.listening=false;
    Object.defineProperty(navigator,'credentials',{value:{get({otp,signal}){
      if(otp.transport[0]!=='sms')throw Error('wrong OTP transport');
      window.listening=true;
      return new Promise((resolve,reject)=>{
        window.receiveSms=code=>{window.listening=false;resolve({code});};
        signal.addEventListener('abort',()=>{window.listening=false;reject(new Error('cancelled'));});
      });
    }}});
  });
  let route='activate',enabled=true,claimed=false,entered=false;
  await page.route('**/*',async r=>{
    const req=r.request(),url=new URL(req.url()),p=url.pathname;
    if(url.hostname==='localhost'){
      const file=path.resolve(root,p==='/'?'index.html':p.replace(/^\/(marketer\/)?/,''));
      if(file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return r.fulfill({path:file});
      return r.abort();
    }
    const json=data=>r.fulfill({json:data,headers:{'access-control-allow-origin':'*','access-control-allow-headers':'*','access-control-allow-methods':'GET,POST,OPTIONS'}});
    if(req.method()==='OPTIONS')return json({});
    if(p.endsWith('/sales_login_mode'))return json(enabled);
    if(p.endsWith('/marketer-otp')){
      const b=req.postDataJSON();actions.push(b.action);
      if(autofill&&b.action==='transition'){
        assert.equal(b.surface,'web');
        if(!b.delivery)return json({choose:true});
        assert.equal(b.delivery,'sms');
        assert.equal(await page.evaluate(()=>window.listening),true,'receiver starts before sending');
        await page.evaluate(()=>window.receiveSms('012345'));
        return json({challenge:'mock',phone:'09•• ••• 678',resend_in:30,expires_in:300,channel:'sms'});
      }
      if(autofill&&b.action==='verify')assert.equal(b.code,'012345');
      if(b.action==='transition')return json({challenge:'mock',phone:'09•• ••• 678',resend_in:30,expires_in:300,channel:'whatsapp'});
      if(b.action==='verify')return json({ticket:'mock-verified',verified:true});
      if(b.action==='route')return json({step:route,name:'نور',team:'فريق الياسمين',role});
      if(b.action==='help')return json({step:'sent'});
      if(b.action==='reset')return json({reset:true});
      if(b.action==='claim'){claimed=true;return json({claimed:true});}
    }
    if(p.endsWith('/transition_entered')){entered=true;return json(null);}
    if(p.endsWith('/marketer_session_check'))return json({otp_required:!claimed});
    if(p.endsWith('/auth/v1/token'))return json({access_token:jwt,expires_in:3600,expires_at:exp,token_type:'bearer',refresh_token:'mock',user});
    if(p.endsWith('/auth/v1/user'))return json(user);
    if(p.endsWith('/supervisor_session'))return json({state:'active',teams:[{id:'t1',name:'فريق الياسمين',pending_members:0,primary:true}]});
    if(p.endsWith('/staff_my_profile'))return json({role,name:'نور',team:'فريق الياسمين',membership:'approved',province:'دمشق',must_change_password:false});
    if(p.endsWith('/commerce_catalog')||p.endsWith('/supervisor_storefront_catalog'))return json({products:[],categories:[],provinces:[]});
    if(p.endsWith('/marketer_account'))return json({id:'u1',name:'نور',phone:'0912345678',avatar_path:null});
    if(p.endsWith('/marketer_live_orders'))return json({as_of:new Date().toISOString(),orders:[]});
    if(p.endsWith('/auth/v1/logout'))return json({});
    if(/orders|feed|history|provinces|scheduled_cards/.test(p))return json([]);
    return r.fulfill({status:404,json:{message:'unavailable in fixture'},headers:{'access-control-allow-origin':'*'}});
  });
  const click=name=>page.getByRole('button',{name,exact:true}).click();
  await page.addLocatorHandler(page.getByTestId('install-steps'),()=>click('فهمت'));
  const shot=async label=>{
   await page.evaluate(()=>document.fonts.ready);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1));
   await page.screenshot({path:path.join(shots,width+'-'+label+'.png')});
  };
  const code=async()=>{
   await page.locator('input[aria-label="رقم الموبايل"]').fill('0912345678');
   await page.getByTestId('transition-start').click();
   if(autofill){
     await page.getByTestId('otp-delivery').waitFor();
     await shot('otp-choice');
     await page.getByTestId('otp-sms').click();
   }else await page.getByTestId('otp-field-input').fill('012345');
   await page.getByTestId('otp-continue').click();
  };
  try{
   await page.goto('http://localhost/');
   await page.getByTestId('transition-start').waitFor();
   await shot('smart');
   await click('عندي كلمة مرور');await click('أول مرة بالتطبيق الجديد؟');
   route='new';await code();await click('عندي حساب سابق · طلب مراجعة');
   await page.getByText('وصل طلبكِ للإدارة').waitFor();
   await click('العودة لتسجيل الدخول');
   route='activate';await code();await page.getByTestId('new-password-screen').waitFor();
   await shot('activation');
   await page.locator('input[aria-label="كلمة المرور الجديدة"]').fill('Test-only-123');
   await page.locator('input[aria-label="تأكيد كلمة المرور"]').fill('Test-only-123');
   await page.getByTestId('new-password-save').click();
   for(let i=0;i<100&&!entered;i++)await page.waitForTimeout(100);
   assert(entered&&claimed,'verified account reached workspace');
   assert.equal(actions.filter(a=>a==='transition').length,autofill?4:2);
   assert.equal(actions.filter(a=>a==='verify').length,2);
   await page.getByText('حسابي',{exact:true}).last().waitFor();
   await page.getByText('حسابي',{exact:true}).last().click();
   await page.locator('[aria-label="تسجيل الخروج"]').last().click();
   await page.getByText('تأكيد تسجيل الخروج',{exact:true}).waitFor();
   await page.getByRole('button',{name:'تسجيل الخروج',exact:true}).last().click();
   await page.getByText('أول مرة بالتطبيق الجديد؟').waitFor();
   await page.reload();await page.getByText('أول مرة بالتطبيق الجديد؟').waitFor();await shot('return');
   enabled=false;await page.reload();await page.locator('input[aria-label="كلمة المرور"]').waitFor();
   assert.equal(await page.getByTestId('transition-start').count(),0);
   assert.equal(await page.getByText('أول مرة بالتطبيق الجديد؟').count(),0);
   await page.getByRole('button',{name:/أنشئي حساب|إنشاء حساب جديد/}).first().click();
   await page.locator('input[aria-label="الاسم الكامل"]').waitFor();
   await click('لديّ حساب — تسجيل الدخول');
   await page.locator('input[aria-label="كلمة المرور"]').waitFor();
   assert.deepEqual(errors,[]);
   console.log(width,'ok');
  }catch(e){console.error(errors,actions,(await page.locator('body').innerText()).slice(0,350));await shot('error');throw e;}
  await page.close();
 }
 }finally{await browser.close();}
}
run().catch(e=>{console.error(e);process.exitCode=1;});
