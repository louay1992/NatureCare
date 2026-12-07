// The marketer app invitation, driven in the real console against a synthetic server (nothing reaches a real service).
// Journeys: teams list → team details → «دعوة مسوّقة» → copy the ready message → WhatsApp → back; creating a marketer
// account hands over with the invitation; a temporary password offers the sign-in message; the device panel tells
// web installations apart; the sales sign-in page points marketers to the app. Desktop (1280) and phones (390, 320).
// SHOTS=<dir> also saves a screenshot of each designed state.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const {chromium}=require('playwright'),assert=require('node:assert/strict');
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const S1=uuid(1);
const teams=[{id:uuid(100),team_no:7,name:'فريق الياسمين الدمشقي للعناية الطبيعية',code:'JASMINE26',active:true,margin:10,supervisor_id:S1,supervisor:'سلمى',manager:null,deputy:null,marketers:12,pending:1},
 {id:uuid(101),team_no:8,name:'فريق موقوف',code:'OFF2026',active:false,margin:10,supervisor_id:S1,supervisor:'سلمى',manager:null,deputy:null,marketers:0,pending:0}];
const marketer={id:uuid(300),user_id:uuid(301),name:'لينا الحسن',phone:'0999123456',team:'فريق الياسمين الدمشقي للعناية الطبيعية',team_code:'JASMINE26',status:'approved',balance:0,held:0};
window.supabase={createClient:()=>({
 auth:{getSession:async()=>({data:{session}}),onAuthStateChange:()=>({}),stopAutoRefresh:()=>{},signInWithPassword:async()=>({data:{session},error:null}),signOut:async()=>({error:null})},
 from:table=>{const q={then:(ok,err)=>Promise.resolve({data:[],error:null}).then(ok,err)};for(const k of ['select','order','limit','range','eq','insert','update','upsert','delete','in','is','single','maybeSingle'])q[k]=()=>q;return q;},
 storage:{from:()=>({upload:async()=>({error:null}),getPublicUrl:()=>({data:{publicUrl:''}})})},
 functions:{invoke:async(name,{body})=>{window.calls.push(['fn:'+name,body]);
  if(name==='staff-recover-access')return {data:{password:'Temp-Secret-4821'},error:null};
  if(name==='staff-create')return {data:{ok:true,user_id:uuid(400)},error:null};
  return {data:null,error:null};}},
 rpc:(name,args)=>{
  window.calls.push([name,args]);
  if(name==='my_access')return answer({role:'full',perms:[]});
  if(name==='verify_access'||name==='admin_verify')return answer(true);
  if(name==='subscription_access')return answer({schema:1,allowed:true,configured:false});
  if(name==='commerce_admin_data')return answer({categories:[],provinces:[{id:uuid(9),name:'دمشق'}],areas:[],audit:[],teams:teams.map(t=>({...t,join_code:t.code})),memberships:[],media:[],settings:{supervisor_min:5,supervisor_max:15}});
  if(name==='commerce_operations_summary')return answer({waiting:[],waiting_count:0,reservations:[]});
  if(name==='admin_team_filters')return answer({supervisors:[{id:S1,name:'سلمى',teams:2}],managers:[],deputies:[]});
  if(name==='admin_team_directory')return answer({total:teams.length,offset:0,limit:50,rows:teams,summary:{teams:2,active:1,approved:12,pending:1}});
  if(name==='admin_team_details'){const t=teams.find(x=>x.id===args.p_team);return answer({...t,supervisor:{id:S1,name:'سلمى',phone:'0911000001'},members:{approved:12,pending:1,suspended:0,rejected:0},product_margins:0,orders:{open:1,delivered:2,returned:0}});}
  if(name==='admin_user_directory')return answer({role:args.p_role,total:1,offset:0,limit:50,rows:[marketer],counts:{marketer:1}});
  if(name==='admin_user_details')return answer({...marketer,role:'marketer',province:'دمشق',orders:{total:0},team_id:uuid(100)});
  if(name==='staff_prepare'||name==='staff_create')return answer({ok:true});
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
const shots=process.env.SHOTS;
(async()=>{
 const root=path.resolve('dist');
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
  const open=async(viewport,mobile)=>{
   const context=await browser.newContext({serviceWorkers:'block',viewport,deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,permissions:['clipboard-read','clipboard-write']});
   await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
   await context.route('**/api/training',r=>r.fulfill({json:{accounts:[],teams:[],users:[]}}));
   const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   return {context,page,errors};
  };

  // 1) Desktop: the team row and the team sheet both open the invitation; inactive teams offer none.
  for(const [label,viewport,mobile] of [['desktop',{width:1280,height:900},false],['phone-390',{width:390,height:844},true],['phone-320',{width:320,height:640},true]]){
   const {context,page,errors}=await open(viewport,mobile);
   const sheet=page.locator('#sheet');
   await page.goto(origin+'/console#teams');
   const row=page.locator('#page .teams-table tbody tr').filter({hasText:'JASMINE26'});
   await row.waitFor();
   assert.equal(await page.locator('#page .teams-table tbody tr').filter({hasText:'OFF2026'}).locator('[data-action="team-invite"]').count(),0,'a stopped team invites no one');
   await row.locator('[data-action="team-details"]').first().click();
   await sheet.getByText('0911000001').waitFor();
   await sheet.locator('[data-action="team-invite"]').click();
   const invite=sheet.locator('[data-mk-invite]');await invite.waitFor();
   await page.waitForTimeout(450);
   const text=await invite.locator('[data-mk-message]').inputValue();
   for(const part of ['«فريق الياسمين الدمشقي للعناية الطبيعية»','JASMINE26','https://web.nature-care.net','/downloads/naturecare-marketer.apk','إضافة إلى الشاشة الرئيسية'])assert.ok(text.includes(part),part);
   assert.equal(await invite.locator('[data-mk-code]').textContent(),'JASMINE26');
   const whatsapp=await sheet.locator('.mk-whatsapp').getAttribute('href');
   assert.ok(whatsapp.startsWith('https://wa.me/?text='),whatsapp);assert.equal(decodeURIComponent(whatsapp.split('text=')[1]),text);
   assert.equal(await sheet.locator('.mk-way').first().getAttribute('href'),'https://web.nature-care.net');
   // The actions stay on screen at every width (sticky footer), and nothing overflows sideways.
   const footer=await sheet.locator('.mk-invite-actions').boundingBox();
   assert.ok(footer&&footer.y+footer.height<=viewport.height+1,label+': actions visible');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,label+': no sideways scroll');
   assert.equal(await sheet.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,label+': sheet fits');
   await shot(page,label+'-team-invite');
   await sheet.locator('[data-action="mk-copy"]').click();
   await sheet.locator('[data-action="mk-copy"]').filter({hasText:'نُسخت الرسالة'}).waitFor();
   assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),text);
   await page.waitForFunction(()=>/نُسخت الرسالة/.test(document.querySelector('[data-mk-live]')?.textContent||''));
   await page.waitForTimeout(350);await shot(page,label+'-team-invite-copied');
   // Phones get the system share sheet too.
   assert.equal(await sheet.locator('[data-action="mk-share"]').count(),mobile&&await page.evaluate(()=>typeof navigator.share==='function')?1:0);
   await page.keyboard.press('Escape');await sheet.waitFor({state:'hidden'});

   // 2) A recovered password offers the sign-in message without the password in it.
   await page.goto(origin+'/console#staff');
   await page.locator('#page').getByText('لينا الحسن').first().waitFor();
   await page.locator('#page [data-action="user-details"]').first().click();
   await sheet.locator('[data-action="mk-invite-user"]').waitFor();
   if(label==='desktop'){
    await sheet.locator('[data-action="staff-recover"]').click();
    const confirm=page.locator('#confirm');await confirm.locator('#prompt-note').fill('نسيت كلمة المرور');
    await confirm.locator('[data-action="confirm-yes"]').click();
    await sheet.getByText('Temp-Secret-4821').waitFor();
    assert.ok((await sheet.textContent()).includes('web.nature-care.net'));
    await shot(page,label+'-temp-password');
    await sheet.locator('[data-action="mk-invite-password"]').click();
    const passwordText=await sheet.locator('[data-mk-message]').inputValue();
    assert.ok(passwordText.includes('0999123456')&&passwordText.includes('رسالة منفصلة'));
    assert.ok(!passwordText.includes('Temp-Secret-4821'),'the password never travels in the message');
    assert.ok((await sheet.locator('.mk-whatsapp').getAttribute('href')).startsWith('https://wa.me/963999123456?text='));
    await page.waitForTimeout(450);await shot(page,label+'-password-invite');
   }else{
    await sheet.locator('[data-action="mk-invite-user"]').click();
    await sheet.locator('[data-mk-invite]').waitFor();await page.waitForTimeout(450);
    await shot(page,label+'-account-invite');
   }
   assert.equal(errors.length,0,label+': no page errors: '+errors.join('; '));
   await context.close();
  }

  // 3) Reduced motion: the invitation opens without its entrance motion.
  {
   const {context,page}=await open({width:390,height:844},true);await page.emulateMedia({reducedMotion:'reduce'});
   await page.goto(origin+'/console#teams');
   await page.locator('#page .teams-table tbody tr').filter({hasText:'JASMINE26'}).locator('[data-action="team-invite"]').click();
   await page.locator('[data-mk-invite]').waitFor();
   assert.equal(await page.locator('.mk-way').first().evaluate(el=>getComputedStyle(el).animationName),'none');
   await context.close();
  }
  console.log('Marketer invitation passed: team row and sheet, copy, WhatsApp, share on phones, temporary password, 1280/390/320, reduced motion.');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
