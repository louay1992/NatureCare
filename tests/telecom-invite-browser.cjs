// Exercise the real setup page and console router with synthetic Auth/RPC responses. No network or real mail.
const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const origin='https://telecom-setup.example.test';
const sdk=`
window.brokerCalls=[];window.brokerAllowed=true;window.granted=false;
const session={user:{id:'demo-broker',email:'broker@example.test'}};
window.supabase={createClient:()=>({
 auth:{
  getSession:async()=>({data:{session}}),onAuthStateChange(){},
  updateUser:async()=>{brokerCalls.push('password');return {error:null}},
  stopAutoRefresh(){},signOut:async()=>{brokerCalls.push('logout');return {error:null}},
 },
 rpc:async name=>{
  brokerCalls.push(name);
  if(name==='telecom_setup_access')return {data:{allowed:true,provider_name:'شركة اتصالات تجريبية ذات اسم طويل',email:session.user.email}};
  if(name==='telecom_complete_setup')return {data:{active:brokerCalls.filter(x=>x===name).length>1}};
  if(name==='telecom_access')return {data:{active:brokerAllowed,provider_id:'broker-provider',allow_payments:granted,allow_phone:false}};
  if(innerWidth<=375&&['subscription_access','my_access','admin_setup_access'].includes(name))return {error:{message:'TELECOM_SCOPE'}};
  if(name==='subscription_access')return {data:{schema:1,allowed:true}};
  if(name==='my_access')return {data:{role:'none'}};
  if(name==='telecom_panel')return {data:{owner:false,allow_payments:granted,allow_phone:false,provider_id:'broker-provider',providers:[{id:'broker-provider',name:'الوسيط التجريبي',mode:'credit',enabled:true,opening:0}],summary:{due:0,charges:0,credits:0,payments:0,pending_credit:0},orders:[],orders_total:0,entries:[],entries_total:0}};
  return {data:{allowed:false}};
 }
})};
`;
(async()=>{
 const browser=await chromium.launch({headless:true,...(process.env.NC_CHROMIUM?{executablePath:process.env.NC_CHROMIUM}:{})});
 try{
  const errors=[];
  for(const width of [320,375,844,1280]){
   const page=await browser.newPage({viewport:{width,height:width===844?390:780},colorScheme:width===375?'dark':'light',serviceWorkers:'block',reducedMotion:width===320?'reduce':'no-preference'});
   page.setDefaultTimeout(5000);page.on('pageerror',err=>errors.push(err.message));
   await page.route('**/*',r=>{
    const u=new URL(r.request().url());if(u.origin!==origin)return r.abort();
    if(u.pathname==='/vendor/supabase.js')return r.fulfill({contentType:'application/javascript',body:sdk});
    if(u.pathname==='/console')return r.fulfill({contentType:'text/html',body:'<!doctype html><title>Login</title>'});
    const f=path.resolve('.'+u.pathname);
    return f.startsWith(process.cwd()+path.sep)&&fs.existsSync(f)&&fs.statSync(f).isFile()?r.fulfill({path:f}):r.abort();
   });
   await page.goto(origin+'/account-setup.html#type=invite&access_token=fixture');
   if(width===375)await page.addStyleTag({content:'html{font-size:21px}'});
   await page.locator('#setup-form').waitFor();assert.match(await page.locator('#setup-kicker').innerText(),/وسيط اتصالات/);
   assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
   await page.fill('#setup-password','test-activation-only');await page.fill('#setup-confirm','test-different-value');
   await page.click('#setup-visibility');assert.equal(await page.locator('#setup-password').getAttribute('type'),'text');await page.click('#setup-visibility');
   await page.click('#setup-save');await page.getByText(/متطابقتان/).waitFor();
   assert.equal(await page.evaluate(()=>brokerCalls.includes('password')),false);
   await page.fill('#setup-confirm','test-activation-only');await page.click('#setup-save');
   await page.getByText('إكمال تفعيل الحساب',{exact:true}).waitFor();
   assert.equal(await page.inputValue('#setup-password'),'');
   await page.evaluate(()=>{window.addEventListener('pagehide',()=>sessionStorage.setItem('testCalls',JSON.stringify(brokerCalls)));});
   await page.click('#setup-save');await page.waitForURL(origin+'/console');
   const calls=await page.evaluate(()=>{const list=JSON.parse(sessionStorage.getItem('testCalls'));sessionStorage.removeItem('naturecare-console-account-ready');return list;});
   assert.deepEqual(calls.slice(-4),['password','telecom_complete_setup','telecom_complete_setup','logout']);
   await page.goto(origin+'/account-setup.html#type=invite&error=access_denied');
   await page.getByText(/انتهت صلاحيته/).waitFor();assert.equal(await page.isVisible('#setup-form'),false);
   await page.goto(origin+'/console.html#staff');await page.waitForURL(origin+'/console.html#telecom');
   await page.locator('.tc-portal .tc-head').waitFor();assert.equal(await page.locator('.sidebar').count(),0);
   assert.equal(await page.evaluate(()=>brokerCalls.includes('telecom_panel')),true);
   await page.evaluate(()=>{location.hash='#financial-statements'});await page.waitForURL(origin+'/console.html#telecom');
   await page.evaluate(()=>{if(innerWidth===844)window.granted=true;else window.brokerAllowed=false;dispatchEvent(new Event('focus'))});
   await page.locator('#login-form').waitFor();assert.equal(await page.locator('.tc-portal').count(),0);
   assert.equal(await page.evaluate(()=>brokerCalls.includes('admin_financial_statement')),false);
   await page.close();
  }
  assert.deepEqual(errors,[]);console.log('Telecom representative: email activation, retry, expired link, route confinement and revocation passed.');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
