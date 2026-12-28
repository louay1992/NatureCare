// The marketer app invitation, driven in the real console against a synthetic server (nothing reaches a real service).
// Journeys: teams list → team details → «دعوة مسوّقة» (one level deeper, with a back control) → copy the ready message
// (the success colours hold while the pointer is still on the button) → WhatsApp → back to the same team; a recovered
// temporary password → its sign-in message → back shows the password again; an existing account's sign-in message
// promises no password and is not offered to a suspended account; the device panel filters web, Android and unknown
// installations; the sales sign-in page points a marketer to the app at 320 px with whole words. Desktop (1280) and
// phones (390, 320); reduced motion. The post-create handover is covered by tests/staff-flow-e2e-browser.cjs.
// SHOTS=<dir> also saves a screenshot of each designed state.
const fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
const pw=require('playwright'),assert=require('node:assert/strict');const chromium=process.env.ENGINE==='webkit'?pw.webkit:pw.chromium;
const fixture=`
const session={user:{id:'f0000000-0000-4000-8000-123456789012',email:'qa@example.test'},access_token:'fixture'};
window.calls=[];
const answer=data=>Promise.resolve({data,error:null});
const uuid=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0');
const S1=uuid(1);
const teams=[{id:uuid(100),team_no:7,name:'فريق الياسمين الدمشقي للعناية الطبيعية',code:'JASMINE26',active:true,margin:10,supervisor_id:S1,supervisor:'سلمى',manager:null,deputy:null,marketers:12,pending:1},
 {id:uuid(101),team_no:8,name:'فريق موقوف',code:'OFF2026',active:false,margin:10,supervisor_id:S1,supervisor:'سلمى',manager:null,deputy:null,marketers:0,pending:0}];
const marketer={id:uuid(300),user_id:uuid(301),name:'لينا الحسن',phone:'0999123456',team:'فريق الياسمين الدمشقي للعناية الطبيعية',team_code:'JASMINE26',status:'approved',balance:0,held:0};
const now=Date.now();
const devices=[{id:'m1',marketer:'لينا الحسن',installation:'i1',version:'1.4.2',build:10402,platform:'web',source_commit:'a1b2c3d4e5f6',seen_at:new Date(now).toISOString()},
 {id:'m2',marketer:'سارة العلي',installation:'i2',version:'1.4.1',build:10401,platform:'android',seen_at:new Date(now-864e5).toISOString()},
 {id:'m3',marketer:'ريم الشامي'}];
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
  if(name==='admin_user_details')return answer({...marketer,status:window.fixtureStatus||marketer.status,role:'marketer',province:'دمشق',orders:{total:0},team_id:uuid(100)});
  if(name==='admin_marketer_programme')return answer({devices});
  if(name==='staff_my_profile')return answer({role:'marketer',name:'لينا الحسن',province:'دمشق',team:'فريق الياسمين الدمشقي للعناية الطبيعية',membership:'approved',teams:[]});
  if(name==='staff_prepare'||name==='staff_create')return answer({ok:true});
  return answer([]);
 },
 channel:()=>{const q={on:()=>q,subscribe:()=>q};return q;},removeAllChannels:async()=>{}
})};`;
const shots=process.env.SHOTS;
const MINT='rgb(232, 238, 231)',FOREST='rgb(23, 63, 54)';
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
 const shot=async(page,name,full=false)=>{if(shots)await page.screenshot({path:path.join(shots,name+'.png'),fullPage:full});};
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const origin='http://127.0.0.1:'+server.address().port;
  const open=async(viewport,mobile)=>{
   const context=await browser.newContext({serviceWorkers:'block',viewport,deviceScaleFactor:1,isMobile:mobile,hasTouch:mobile,...(process.env.ENGINE==='webkit'?{}:{permissions:['clipboard-read','clipboard-write']})});
   await context.route('**/*',r=>r.request().url().endsWith('/vendor/supabase.js')?r.fulfill({contentType:'application/javascript',body:fixture}):r.request().url().startsWith(origin)?r.continue():r.abort());
   await context.route('**/api/training',r=>r.fulfill({json:{accounts:[],teams:[],users:[]}}));
   const page=await context.newPage();const errors=[];page.on('pageerror',e=>errors.push(e.message));
   return {context,page,errors};
  };

  for(const [label,viewport,mobile] of [['desktop',{width:1280,height:900},false],['phone-390',{width:390,height:844},true],['phone-320',{width:320,height:640},true]]){
   const {context,page,errors}=await open(viewport,mobile);
   const sheet=page.locator('#sheet');

   // 1) The team sheet opens the invitation one level deeper; inactive teams offer none.
   await page.goto(origin+'/console#teams');
   // A team is a row of the table on a desktop and one card on a phone, and the card itself opens the team.
   const row=page.locator('#page .teams-table tbody tr,#page [data-team-row]').filter({hasText:'JASMINE26'}),details=mobile?row:row.locator('[data-action="team-details"]').first();
   await row.waitFor();
   assert.equal(await page.locator('#page .teams-table tbody tr,#page [data-team-row]').filter({hasText:'OFF2026'}).locator('[data-action="team-invite"]').count(),0,'a stopped team invites no one');
   await details.click();
   await sheet.getByText('0911000001').waitFor();
   await sheet.locator('[data-action="team-invite"]').click();
   const invite=sheet.locator('[data-mk-invite]');await invite.waitFor();
   const back=sheet.locator('.mk-invite-head .record-back');
   assert.equal(await back.isVisible(),true,label+': the invitation opened from the team has a back control');
   await page.waitForTimeout(450);
   const text=await invite.locator('[data-mk-message]').inputValue();
   for(const part of ['«فريق الياسمين الدمشقي للعناية الطبيعية»','JASMINE26','https://web.nature-care.net','/downloads/naturecare-marketer.apk','إضافة إلى الشاشة الرئيسية','«مسوّقة جديدة؟ أنشئي حسابًا»','«كود الفريق»'])assert.ok(text.includes(part),part);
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
   const copy=sheet.locator('[data-action="mk-copy"]');
   await copy.click();
   await copy.filter({hasText:'نُسخت الرسالة'}).waitFor();
   if(process.env.ENGINE!=='webkit')assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),text);
   await page.waitForFunction(()=>/نُسخت الرسالة/.test(document.querySelector('[data-mk-live]')?.textContent||''));
   // The success state keeps its colours while the pointer is still on the button (it never reads as disabled).
   await copy.hover();await page.waitForTimeout(400);
   const done=await copy.evaluate(el=>({hover:el.matches(':hover'),bg:getComputedStyle(el).backgroundColor,color:getComputedStyle(el).color}));
   assert.deepEqual([done.bg,done.color],[MINT,FOREST],label+': copied colours while hovered '+JSON.stringify(done));
   await page.waitForTimeout(350);await shot(page,label+'-team-invite-copied');
   // Phones get the system share sheet too.
   assert.equal(await sheet.locator('[data-action="mk-share"]').count(),mobile&&await page.evaluate(()=>typeof navigator.share==='function')?1:0);
   // Back returns to the same team, its details as they were.
   await back.click();
   await sheet.getByText('0911000001').waitFor();
   assert.equal(await sheet.evaluate(d=>d.open),true,label+': back keeps the sheet open');
   assert.equal(await invite.count(),0);
   await page.waitForTimeout(350);await shot(page,label+'-team-after-back');
   await page.keyboard.press('Escape');await sheet.waitFor({state:'hidden'});

   // 2) An existing account: the sign-in message promises no password; back returns to her account.
   await page.goto(origin+'/console#staff');
   await page.locator('#page').getByText('لينا الحسن').first().waitFor();
   await page.locator('#page [data-action="user-details"]').first().click();
   // On a phone the bar names the next step alone, and the invitation is behind «إجراءات أخرى».
   const invitation=()=>label==='desktop'?sheet.locator('[data-action="mk-invite-user"]').waitFor():sheet.getByRole('button',{name:'إجراءات أخرى',exact:true}).waitFor();await invitation();
   if(label==='desktop'){
    // A recovered temporary password: its sign-in message, then back shows the password again.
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
    await page.goBack();
    await sheet.getByText('Temp-Secret-4821').waitFor();
    assert.equal(await sheet.evaluate(d=>d.open),true,'back from the message keeps the password sheet');
    await page.waitForTimeout(400);await shot(page,label+'-password-after-back');
    await page.keyboard.press('Escape');await sheet.waitFor({state:'hidden'});
   }else{
    const words=(await sheet.locator('[data-action="mk-invite-user"]').textContent()).trim();
    await sheet.getByRole('button',{name:'إجراءات أخرى',exact:true}).click();await page.locator('#order-more').getByRole('button',{name:words,exact:true}).click();
    await sheet.locator('[data-mk-invite][data-mk-kind="signin"]').waitFor();
    const signin=await sheet.locator('[data-mk-message]').inputValue();
    assert.ok(signin.includes('0999123456')&&signin.includes('التي اخترتِها')&&signin.includes('«نسيتِ كلمة المرور؟»'),signin);
    assert.ok(!/رسالة منفصلة|جاهز/.test(signin),'an existing account is promised no password');
    assert.doesNotMatch(await sheet.locator('.mk-invite-hero').textContent(),/الحساب جاهز|وسلّم كلمة المرور/);
    await page.waitForTimeout(450);await shot(page,label+'-account-invite');
    await sheet.locator('.mk-invite-head .record-back').click();
    await invitation();
    await page.keyboard.press('Escape');await sheet.waitFor({state:'hidden'});
   }
   // A suspended account is not sent a way in.
   await page.evaluate(()=>{window.fixtureStatus='suspended';});
   await page.locator('#page [data-action="user-details"]').first().click();
   await sheet.locator('[data-action="staff-recover"]').waitFor({state:'attached'});
   assert.equal(await sheet.locator('[data-action="mk-invite-user"]').count(),0,label+': no sign-in message for a suspended account');
   await page.evaluate(()=>{window.fixtureStatus='';});
   await page.keyboard.press('Escape');await sheet.waitFor({state:'hidden'});

   // 3) The device panel tells web and Android installations apart and filters them.
   await page.goto(origin+'/console#points');
   const club=page.locator('#page');
   const section=club.locator('[data-club-section="devices"]').filter({visible:true}).first();
   await club.locator('[data-club-section],.club-nav-menu summary').filter({visible:true}).first().waitFor();
   if(!await section.count())await club.locator('.club-nav-menu summary').click();
   await club.locator('[data-club-section="devices"]').filter({visible:true}).first().click();
   const panel=club.locator('.club-panel').filter({hasText:'آخر بلاغ لكل جهاز'});await panel.waitFor();
   const rows=panel.locator('.club-row');
   assert.equal(await rows.count(),3);
   assert.match(await rows.filter({hasText:'لينا الحسن'}).textContent(),/الويب[\s\S]*1\.4\.2 · a1b2c3d/);
   assert.match(await rows.filter({hasText:'سارة العلي'}).textContent(),/أندرويد[\s\S]*1\.4\.1 · 10401/);
   assert.match(await rows.filter({hasText:'ريم الشامي'}).textContent(),/الإصدار غير معروف/);
   await shot(page,label+'-device-panel');
   for(const [filter,name] of [['web','لينا الحسن'],['android','سارة العلي'],['unknown','ريم الشامي']]){
    await panel.locator('select').selectOption(filter);
    await page.waitForFunction(n=>{const r=[...document.querySelectorAll('#page .club-row h3')].map(h=>h.textContent);return r.length===1&&r[0]===n;},name);
   }
   await shot(page,label+'-device-panel-unknown');
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,label+': device panel fits');

   // 4) The sales sign-in page points a marketer to the app; at 320 px the domain and titles keep whole words.
   await page.goto(origin+'/staff-access.html');
   const getApp=page.locator('.mk-get-app');await getApp.waitFor();
   assert.equal(await getApp.locator('.mk-way').first().getAttribute('href'),'https://web.nature-care.net');
   const domain=await getApp.locator('.mk-domain').evaluate(el=>({lines:el.getClientRects().length,height:el.getBoundingClientRect().height,line:parseFloat(getComputedStyle(el).lineHeight)||20}));
   assert.ok(domain.lines===1&&domain.height<domain.line*1.5,label+': the domain never breaks '+JSON.stringify(domain));
   for(const b of await getApp.locator('.mk-way-text b').all()){
    const h=await b.evaluate(el=>({h:el.getBoundingClientRect().height,l:parseFloat(getComputedStyle(el).lineHeight)||22}));
    assert.ok(h.h<h.l*1.5,label+': a way title fits on one line '+JSON.stringify(h));
   }
   assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),true,label+': sign-in page fits');
   await page.waitForTimeout(450);await shot(page,label+'-staff-access',true);

   assert.equal(errors.length,0,label+': no page errors: '+errors.join('; '));
   await context.close();
  }

  // 5) Reduced motion: the invitation opens without its entrance motion; from the team row it has no back control.
  {
   // The row of a team keeps its own invitation on a desktop; on a phone the card opens the team, which has it.
   const {context,page}=await open({width:1280,height:900},false);await page.emulateMedia({reducedMotion:'reduce'});
   await page.goto(origin+'/console#teams');
   await page.locator('#page .teams-table tbody tr').filter({hasText:'JASMINE26'}).locator('[data-action="team-invite"]').click();
   await page.locator('[data-mk-invite]').waitFor();
   assert.equal(await page.locator('.mk-way').first().evaluate(el=>getComputedStyle(el).animationName),'none');
   assert.equal(await page.locator('#sheet .mk-invite-head .record-back').count(),0,'opened from the list, the invitation is the first level');
   await context.close();
  }
  console.log('Marketer invitation passed: team sheet invite and back, copy colours, WhatsApp, share on phones, temporary password and back, sign-in message, suspended account, device filters, sales sign-in page, 1280/390/320, reduced motion.');
 }finally{await browser?.close();server.close();}
})().catch(e=>{console.error(e);process.exit(1);});
