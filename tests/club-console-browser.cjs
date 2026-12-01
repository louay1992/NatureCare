// Exercises the actual admin club workspace with synthetic records and no production network.
const {chromium}=require('playwright');
const assert=require('node:assert/strict'),fs=require('node:fs/promises'),path=require('node:path'),http=require('node:http');
(async()=>{
 const root=path.resolve(__dirname,'..','dist');
 const server=http.createServer(async(req,res)=>{try{const pathname=new URL(req.url,'http://local').pathname;if(pathname==='/__club_test'){res.setHeader('Content-Type','text/html');res.end('<html lang="ar" dir="rtl"><link rel="stylesheet" href="/console.css"><dialog id="sheet"></dialog></html>');return;}const f=path.join(root,pathname);res.setHeader('Content-Type',f.endsWith('.js')?'application/javascript':f.endsWith('.css')?'text/css':'application/octet-stream');res.end(await fs.readFile(f));}catch{res.writeHead(404).end();}});
 await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined});const page=await browser.newPage({viewport:{width:1440,height:1000}}),errors=[];
  page.on('pageerror',e=>errors.push(e.message));const origin='http://127.0.0.1:'+server.address().port;
  await page.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());await page.goto(origin+'/__club_test');
  await page.evaluate(async()=>{
   const {manageSalesProgramme}=await import('/console-sales-programme.js');
   const sheet=document.querySelector('#sheet'),tables={marketer_programme_settings:[{id:true,level_days:30}],marketer_rewards:[],marketer_sales_goals:[],marketer_home_cards:[]};
   const programme={club_schema:1,claims:[{id:'claim-1',state:'pending',stage:'pending',revision:0,request_no:900,reward_name:'مجموعة العناية',marketer:'ليلى',cost:120,recipient_name:'ليلى',phone:'0933123456',address:'المزة'},{id:'claim-2',state:'pending',stage:'pending',revision:0,request_no:901,reward_name:'هدية تحدٍّ',marketer:'رنا',kind:'product',cost:0,recipient_name:'رنا',phone:'0933000111',address:''}],tiers:[{id:1,title:'بداية',threshold:0,benefits:''}],campaigns:[],collections:[{id:'collection-1',name:'العناية'}],metrics:{earned:600,available:130,reserved:120,redeemed:30,cost:50000,late:1}};
   window.clubCalls=[];const backend={read:async name=>tables[name]??[],rpc:async(name,args)=>{window.clubCalls.push([name,args]);if(name==='club_reward_action'){const claim=programme.claims.find(c=>c.id===args.p_claim);if(args.p_recipient)Object.assign(claim,{recipient_name:args.p_recipient.name,phone:args.p_recipient.phone,address:args.p_recipient.address});if(args.p_revision!==claim.revision)throw Error('stale revision');claim.stage=args.p_action==='prepare'?'preparing':'with_captain';claim.revision++;claim.captain='سامي';}return structuredClone(programme);},client:{from:table=>({upsert:async row=>{window.clubCalls.push([table,row]);tables[table]=[row];return {error:null};}})}};
   manageSalesProgramme({sheet,backend,data:{products:[{id:'product-1',name:'كريم',active:true}],teams:[],captains:[{id:'captain-1',name:'سامي',active:true}]},show:html=>{sheet.innerHTML=html;if(!sheet.open)sheet.showModal();},setDirty:()=>{},setBusy:()=>{}});
  });
  const sheet=page.locator('#sheet'),form=kind=>sheet.locator(`[data-programme-form="${kind}"]`),call=name=>page.evaluate(n=>window.clubCalls.filter(x=>x[0]===n).at(-1)?.[1],name),c1=sheet.locator('[data-claim="claim-1"]'),c2=sheet.locator('[data-claim="claim-2"]');
  await form('reward').waitFor();
  await form('reward').getByLabel('اسم العرض',{exact:true}).fill('مجموعة العناية');await form('reward').getByLabel('نوع الجائزة',{exact:true}).selectOption('product');
  await form('reward').getByLabel('قسم المتجر',{exact:true}).selectOption('sales');
  // Fill required native inputs, preserving real label names and browser validation.
  for(const input of await form('reward').locator('input[required]').all()){if(!await input.inputValue())await input.fill(await input.getAttribute('type')==='number'?'120':'تفاصيل الجائزة');}
  await form('reward').locator('button[type="submit"]').click();await page.waitForFunction(()=>window.clubCalls.some(x=>x[0]==='marketer_rewards'));assert.equal((await call('marketer_rewards')).category,'sales');
  await sheet.getByRole('button',{name:'حملات النقاط',exact:true}).click();
  await form('campaign').getByLabel('اسم الحملة',{exact:true}).fill('أسبوع العناية');await form('campaign').getByLabel('أو مجموعة محددة',{exact:true}).selectOption('collection-1');
  await form('campaign').getByLabel('البداية بتوقيت دمشق',{exact:true}).fill('2026-12-01T09:00');await form('campaign').getByLabel('النهاية بتوقيت دمشق',{exact:true}).fill('2026-12-05T21:00');await form('campaign').getByLabel('تفعيل الحملة',{exact:true}).check();
  await form('campaign').getByRole('button',{name:'حفظ الحملة',exact:true}).click();await page.waitForFunction(()=>window.clubCalls.some(x=>x[0]==='marketer_point_campaigns'));
  assert.equal((await call('marketer_point_campaigns')).collection_id,'collection-1');assert.equal((await call('marketer_point_campaigns')).starts_at,'2026-12-01T06:00:00.000Z');
  await sheet.getByRole('button',{name:'الأهداف',exact:true}).click();await form('goal').getByLabel('معيار التحدي',{exact:true}).selectOption('repeat');
  for(const input of await form('goal').locator('input[required]').all()){if(!await input.inputValue()){const type=await input.getAttribute('type');await input.fill(type==='number'?'3':type==='datetime-local'?'2026-12-01T09:00':'عودة عميل');}}
  const end=form('goal').locator('input[name="ends_at"]');await end.fill('2026-12-15T21:00');await form('goal').locator('button[type="submit"]').click();await page.waitForFunction(()=>window.clubCalls.some(x=>x[0]==='marketer_sales_goals'));assert.equal((await call('marketer_sales_goals')).metric,'repeat');
  await sheet.getByRole('button',{name:'طلبات الجوائز',exact:true}).click();await c1.getByLabel('كابتن ومستودع التجهيز',{exact:true}).selectOption('captain-1');await c1.getByRole('button',{name:'تجهيز وإسناد الجائزة',exact:true}).click();await c1.getByRole('button',{name:'تسليمها للكابتن',exact:true}).waitFor();assert.equal((await call('club_reward_action')).p_captain,'captain-1');
  await c1.getByRole('button',{name:'تسليمها للكابتن',exact:true}).click();await c1.getByRole('button',{name:'إثبات استرجاع الهدية وإلغاء',exact:true}).waitFor();assert.equal((await call('club_reward_action')).p_revision,1);
  // A claim without a delivery address (older apps): the admin enters the recipient while preparing.
  assert.equal(await c1.getByLabel('عنوان الاستلام',{exact:true}).count(),0);await c2.getByText('لا يوجد عنوان استلام لهذا الطلب. أدخلي بيانات المستلمة قبل التجهيز.',{exact:true}).waitFor();
  await c2.getByLabel('رقم المستلمة',{exact:true}).fill('0933 000-222');await c2.getByLabel('عنوان الاستلام',{exact:true}).fill('دمشق، المزة، شارع الجلاء');await c2.getByLabel('كابتن ومستودع التجهيز',{exact:true}).selectOption('captain-1');
  await c2.getByRole('button',{name:'تجهيز وإسناد الجائزة',exact:true}).click();await c2.getByRole('button',{name:'تسليمها للكابتن',exact:true}).waitFor();
  assert.deepEqual((await call('club_reward_action')).p_recipient,{name:'رنا',phone:'0933000222',address:'دمشق، المزة، شارع الجلاء'});assert.equal((await call('club_reward_action')).p_claim,'claim-2');
  await sheet.getByRole('button',{name:'مؤشرات النادي',exact:true}).click();await sheet.getByText('أثر برنامج المكافآت',{exact:true}).waitFor();assert.deepEqual(errors,[]);
  if(process.env.CLUB_SCREENSHOT)await page.screenshot({path:process.env.CLUB_SCREENSHOT});console.log('Club admin: reward metadata, collection campaign, repeat challenge, captain preparation and dispatch, recipient entry for an address-less claim passed.');
 }finally{await browser?.close();await new Promise(r=>server.close(r));}
})().catch(error=>{console.error(error);process.exitCode=1;});
