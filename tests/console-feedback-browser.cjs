// What the console says and asks (console-feedback.js), as a person meets it: messages above every open window and under a
// real pointer, the one confirmation window with its fields and its work, the busy button, the question before leaving and
// the connection strip. The page is the console's own document and styles; only the application script is replaced.
// SHOTS=<dir> also saves a screenshot of each step.
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const http=require('node:http');
const {chromium}=require('playwright');

// A message that is leaving is no longer one: it is inert and fades.
const SHOWN='.nc-message:not([data-state=leaving])';
const harness=`
 import {createMessages,createDialogs,createLeaveGuard,withBusy} from '/console-feedback.js';
 import {button,shell} from '/console-views.js';
 import {blankData} from '/console-model.js';
 const $=id=>document.getElementById(id);
 $('root').innerHTML=shell({route:'orders',data:blankData(),synced:0});
 $('page').innerHTML='<section class="panel padded"><div class="button-row"><button type="button" class="button primary" id="save"><span>حفظ التعديلات</span></button><button type="button" class="button primary" id="short"><span>حفظ</span></button></div></section>';
 const messages=createMessages(),dialogs=createDialogs();
 window.fb={...messages,...dialogs,withBusy,guard:createLeaveGuard(dialogs.confirmAction),button,
  sheet(text='الطلب 1042'){const s=$('sheet');s.innerHTML='<div class="sheet-head"><h2 tabindex="-1">'+text+'</h2></div><div class="sheet-body" style="min-height:60vh"><p>تفاصيل الطلب</p></div><footer class="sheet-footer" style="position:sticky;bottom:0"><button type="button" class="button primary" id="foot">تعديل الطلب</button></footer>';if(!s.open)s.showModal();}};
`;

(async()=>{
 const root=path.resolve('dist'),shots=process.env.SHOTS||'';
 if(shots)await fs.mkdir(shots,{recursive:true});
 const page0=(await fs.readFile(path.join(root,'console.html'),'utf8')).replace(/<script\b[^>]*><\/script>/g,'').replace('</body>','<script type="module" src="/harness.js"></script></body>').replace('<html','<html data-nc-style="modern"');
 const server=http.createServer(async(req,res)=>{
  const {pathname}=new URL(req.url,'http://localhost'),file=path.join(root,pathname);
  if(pathname==='/console'){res.writeHead(200,{'Content-Type':'text/html; charset=utf-8'}).end(page0);return;}
  if(pathname==='/harness.js'){res.writeHead(200,{'Content-Type':'text/javascript'}).end(harness);return;}
  if(!file.startsWith(root+path.sep)){res.writeHead(404).end();return;}
  const types={'.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.png':'image/png','.ttf':'font/ttf'};
  try{const bytes=await fs.readFile(file);res.writeHead(200,{'Content-Type':types[path.extname(file)]||'application/octet-stream'}).end(bytes);}
  catch{res.writeHead(404).end();}
 });
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const origin='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
  browser=await chromium.launch({executablePath:process.env.BROWSER_BINARY||undefined,headless:true});
  const open=async(viewport,extra={})=>{
   const phone=viewport.width<=760,context=await browser.newContext({serviceWorkers:'block',viewport,isMobile:phone,hasTouch:phone,...extra});
   await context.addInitScript(()=>{window.online=true;Object.defineProperty(Navigator.prototype,'onLine',{configurable:true,get:()=>window.online});});
   await context.route('**/*',r=>r.request().url().startsWith(origin)?r.continue():r.abort());
   const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
   await page.clock.install();await page.goto(origin+'/console');await page.waitForFunction(()=>window.fb);
   const shot=async name=>{if(shots){await page.waitForTimeout(350);await page.screenshot({path:path.join(shots,viewport.width+'-'+name+'.png')});}};
   const texts=()=>page.evaluate(()=>[...document.querySelectorAll('#toast .nc-message:not([data-state=leaving]) p')].map(p=>p.textContent));
   // Real time passes as well: the clock is moved in the steps the messages count in.
   const pass=async ms=>{await page.clock.runFor(ms);await page.waitForTimeout(20);};
   return {context,page,errors,shot,texts,pass,phone};
  };
  const top=(page,selector)=>page.evaluate(s=>{const el=document.querySelector(s),b=el.getBoundingClientRect(),at=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);return Boolean(at&&(at===el||el.contains(at)));},selector);

  for(const viewport of [{width:1440,height:900},{width:390,height:844},{width:320,height:640}]){
   const {context,page,errors,shot,texts,pass,phone}=await open(viewport);

   // ---- on the page: three kinds, told apart by shape and words, not by colour alone ----
   await page.evaluate(()=>{fb.notify('حُفظت الملاحظة.');fb.notify('حدّث السجل أولاً.',{kind:'info'});fb.notify('تعذّر الحفظ. أعد المحاولة.',{kind:'error'});});
   assert.deepEqual(await texts(),['تعذّر الحفظ. أعد المحاولة.','حدّث السجل أولاً.','حُفظت الملاحظة.'],'the newest is nearest to the edge');
   const looks=await page.evaluate(()=>[...document.querySelectorAll('.nc-message')].map(m=>({kind:m.dataset.kind,role:m.getAttribute('role'),shape:m.querySelector('svg').innerHTML,colour:getComputedStyle(m.querySelector('.nc-message-mark')).color})));
   assert.equal(new Set(looks.map(x=>x.shape)).size,3,'each kind has its own shape');assert.equal(new Set(looks.map(x=>x.colour)).size,3,'and its own colour');
   assert.deepEqual(looks.map(x=>x.role),['alert',null,null],'a failure is announced at once');
   assert.deepEqual(await page.evaluate(()=>{const h=document.getElementById('toast');return [h.getAttribute('role'),h.getAttribute('aria-live'),h.classList.contains('visible')];}),['status','polite',true],'the rest are announced politely');
   await page.waitForTimeout(350);
   const spots=await page.evaluate(()=>{const s=document.querySelector('.nc-messages-stack').getBoundingClientRect(),bar=document.querySelector('.tabbar').getBoundingClientRect(),head=document.querySelector('.topbar').getBoundingClientRect();return {left:s.left,right:s.right,top:s.top,bottom:s.bottom,bar:bar.top,head:head.bottom,wide:document.documentElement.clientWidth,scroll:document.documentElement.scrollWidth};});
   assert.ok(spots.left>=0&&spots.right<=spots.wide&&spots.scroll<=spots.wide,'the messages fit the screen');if(phone)assert.ok(spots.bottom<spots.bar,'and never cover the bottom bar');
   if(phone)assert.ok(spots.top>=spots.head,'on the phone they come under the bar at the top');
   await shot('page');
   // The same words twice are one message, and three are the most: a failure outlives the others.
   await page.evaluate(()=>{fb.notify('حُفظت الملاحظة.');});assert.equal((await texts()).filter(t=>t==='حُفظت الملاحظة.').length,1);
   await page.evaluate(()=>{fb.notify('أُسند الطلب.');fb.notify('نُسخ الرمز.');});
   assert.equal((await texts()).length,3);assert.ok((await texts()).includes('تعذّر الحفظ. أعد المحاولة.'));
   // A success leaves by itself, a failure stays until it is closed.
   await page.mouse.move(viewport.width/2,viewport.height-10);await pass(4000);assert.equal((await texts()).length,3);await pass(1000);
   assert.deepEqual(await texts(),['تعذّر الحفظ. أعد المحاولة.']);await pass(120000);assert.equal((await texts()).length,1);
   await page.locator(SHOWN+' .nc-message-close').click();assert.deepEqual(await texts(),[]);
   assert.equal(await page.evaluate(()=>document.getElementById('toast').classList.contains('visible')),false);
   // A technical text that reaches it anyway is never shown.
   await page.evaluate(()=>{fb.notify('TypeError: Failed to fetch',{kind:'error'});});assert.match((await texts())[0],/^لم يصل جواب الخادم|^تعذّر الاتصال بالخادم/);await page.locator(SHOWN+' .nc-message-close').click();
   // Failures are never dropped for a newer one: three show, and the rest wait and are counted.
   await page.evaluate(()=>{for(const n of [1,2,3,4,5])fb.notify('تعذّر حفظ البند '+n+'.',{kind:'error'});});
   assert.deepEqual((await texts()).filter(Boolean),['تعذّر حفظ البند 5.','تعذّر حفظ البند 4.','تعذّر حفظ البند 3.']);assert.equal(await page.locator('.nc-messages-more').innerText(),'رسالتان أخريان بعدها');
   await page.locator(SHOWN+' .nc-message-close').first().click();assert.deepEqual((await texts()).filter(Boolean),['تعذّر حفظ البند 4.','تعذّر حفظ البند 3.','تعذّر حفظ البند 2.']);assert.equal(await page.locator('.nc-messages-more').innerText(),'رسالة أخرى بعدها');
   for(let i=0;i<4;i++)await page.locator(SHOWN+' .nc-message-close').first().click();assert.deepEqual(await texts(),[]);assert.equal(await page.locator('.nc-messages-more').count(),0);
   // A plain message in the way of the next press leaves at once; a failure is not lost that way.
   await page.evaluate(()=>{fb.notify('حُفظت الملاحظة.');});await page.locator(SHOWN+' p').click();assert.deepEqual(await texts(),[]);
   await page.evaluate(()=>{fb.notify('تعذّر الحفظ. أعد المحاولة.',{kind:'error'});});await page.locator(SHOWN+' p').click();assert.equal((await texts()).length,1);await page.locator(SHOWN+' .nc-message-close').click();
   // Progress keeps one place.
   await page.evaluate(()=>{fb.notify('جارٍ التجهيز… 1',{kind:'info',key:'x'});fb.notify('جارٍ التجهيز… 2',{kind:'info',key:'x'});fb.notify('صُدّر الملف.',{key:'x'});});assert.deepEqual(await texts(),['صُدّر الملف.']);
   // Under the keyboard (and the pointer where there is one) it waits.
   await page.evaluate(()=>{fb.clear();window.undone=0;fb.notify('أُلغي الطلب 1042.',{action:{label:'تراجع',run:()=>{window.undone++;}}});});
   await page.locator('.nc-message-action').focus();await pass(30000);assert.equal((await texts()).length,1,'a focused message waits');
   await page.evaluate(()=>document.activeElement.blur());
   if(!phone){await page.locator('.nc-message').hover();await pass(30000);assert.equal((await texts()).length,1,'a hovered message waits');}
   await page.locator(SHOWN+' .nc-message-action').click();assert.equal(await page.evaluate(()=>window.undone),1);assert.deepEqual(await texts(),[]);
   // The pointer rests where the last press was: a message that comes under it is not being read, and leaves in its time.
   if(!phone){
    await page.waitForTimeout(400);await page.evaluate(()=>{fb.notify('حُفظت الصلاحيات.');});await page.waitForTimeout(400);
    assert.equal(await page.evaluate(()=>document.querySelector('#toast').matches(':hover')),true,'the message lies under the pointer');
    await pass(5000);assert.deepEqual(await texts(),[],'a pointer that rests holds no message');
   }
   await page.evaluate(()=>{fb.notify('أُلغي الطلب 1042.',{action:{label:'تراجع',run:async()=>{throw new TypeError('Failed to fetch');}}});});
   await page.locator(SHOWN+' .nc-message-action').click();await page.locator('.nc-message[data-kind=error]').waitFor();
   assert.match((await texts())[0],/لم يصل جواب الخادم: لا يُعرف إن نُفّذ الإجراء/);await page.locator(SHOWN+' .nc-message-close').click();

   // ---- over an open record, and over a question on top of it ----
   await page.evaluate(()=>{fb.sheet();window.undone=0;fb.notify('أُسند الطلب 1042 إلى سامر.',{action:{label:'تراجع',run:()=>{window.undone++;}}});});
   await page.waitForTimeout(400);assert.ok(await top(page,'.nc-message-action'),'the message is drawn above the record');
   const foot=await page.evaluate(()=>[document.querySelector('.nc-messages-stack').getBoundingClientRect().bottom,document.querySelector('.sheet-footer').getBoundingClientRect().top]);assert.ok(foot[0]<foot[1],'and leaves its bar free');
   // Said while the record still slides in: it is placed where the record will be, under its title, and does not jump later.
   if(phone)assert.ok(await page.evaluate(()=>document.querySelector('.nc-messages-stack').getBoundingClientRect().top>=document.querySelector('#sheet .sheet-head').getBoundingClientRect().bottom),'and its title');
   // Beside a record there is a free column on a wide screen: nothing of the record is covered.
   else assert.ok(await page.evaluate(()=>{const m=document.querySelector('.nc-messages-stack').getBoundingClientRect(),s=document.getElementById('sheet').getBoundingClientRect();return m.left>=s.right||m.right<=s.left;}),'and all of it');
   await shot('sheet');
   // The record is drawn again under it: the message is still there and still answers.
   await page.evaluate(()=>fb.sheet('الطلب 1042 · مسند'));await page.waitForTimeout(50);
   assert.deepEqual(await texts(),['أُسند الطلب 1042 إلى سامر.']);await page.locator(SHOWN+' .nc-message-action').click();assert.equal(await page.evaluate(()=>window.undone),1);
   await page.evaluate(()=>{window.answer=fb.confirmAction('إلغاء الطلب 1042؟','لا يعود الطلب بعد إلغائه.','إلغاء الطلب','danger');fb.notify('تعذّر الحفظ. أعد المحاولة.',{kind:'error'});});
   await page.waitForTimeout(400);assert.ok(await top(page,'.nc-message-close'),'the message is above the question too');await shot('confirm');
   await page.locator(SHOWN+' .nc-message-close').click();assert.equal(await page.evaluate(()=>document.getElementById('confirm').open),true,'closing a message answers nothing');
   const buttons=page.locator('#confirm .button-row .button');
   assert.deepEqual(await buttons.allInnerTexts(),['رجوع','إلغاء الطلب']);assert.match(await buttons.nth(1).getAttribute('class'),/danger/);
   await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>window.answer),false);
   await page.evaluate(()=>{fb.notify('حُفظت الملاحظة.');});await page.waitForTimeout(100);
   assert.equal(await page.evaluate(()=>document.getElementById('toast').parentNode.id),'sheet','back over the record');
   await page.evaluate(()=>document.getElementById('sheet').close());assert.equal(await page.evaluate(()=>{fb.clear();return document.getElementById('toast').parentNode===document.body;}),true);

   // ---- the question does the work: what was typed survives a failure ----
   await page.evaluate(()=>{window.sent=[];window.answer=fb.ask({title:'تحويل مبلغ إلى سامر',description:'يُسجَّل في كشفه.',label:'تسجيل التحويل',fields:[{name:'amount',label:'المبلغ',type:'number',required:true,min:1,max:500,problem:'اكتب المبلغ أولاً.'},{name:'reason',label:'السبب',required:true}],
    run:values=>new Promise((ok,no)=>{window.sent.push(values);window.finish=ok;window.refuse=no;})});});
   const field=name=>page.locator('#confirm [name='+name+']'),yes=page.locator('#confirm [data-action=confirm-yes]');
   await yes.click();assert.equal(await page.locator('#ask-amount-problem').innerText(),'اكتب المبلغ أولاً.');assert.equal(await field('amount').getAttribute('aria-invalid'),'true');
   assert.equal(await page.evaluate(()=>document.activeElement.name),'amount','the first field with a problem is ready to write in');
   await field('amount').fill('900');assert.equal(await page.locator('#ask-amount-problem').innerText(),'أعلى رقم مسموح 500.');
   await field('amount').fill('٢٥٠');assert.equal(await page.locator('#ask-amount-problem').innerText(),'');await field('reason').fill('سلفة أسبوعية');
   assert.equal(await page.evaluate(()=>window.sent.length),0);
   const wide=(await yes.boundingBox()).width;await yes.dblclick();
   assert.deepEqual(await page.evaluate(()=>window.sent),[{amount:250,reason:'سلفة أسبوعية'}],'two presses send once');
   assert.match(await yes.innerText(),/جارٍ الحفظ…/);assert.equal(await yes.getAttribute('aria-busy'),'true');assert.ok(Math.abs((await yes.boundingBox()).width-wide)<1,'the button keeps its width');
   await page.keyboard.press('Escape');await page.keyboard.press('Escape');assert.equal(await page.evaluate(()=>document.getElementById('confirm').open),true,'it cannot be closed while it works');
   assert.equal(await page.locator('#confirm [data-action=confirm-no]').isDisabled(),true);
   await page.evaluate(()=>window.refuse(new Error('الرصيد لا يكفي.')));await page.locator('#confirm-problem').getByText('الرصيد لا يكفي.').waitFor();await shot('refused');
   assert.equal(await field('amount').inputValue(),'٢٥٠');assert.equal(await field('reason').inputValue(),'سلفة أسبوعية');assert.match(await yes.innerText(),/تسجيل التحويل/);
   await yes.click();await page.evaluate(()=>window.refuse(new TypeError('Failed to fetch')));await page.locator('#confirm-problem').getByText('لم يصل جواب الخادم').waitFor();
   await yes.click();await page.evaluate(()=>window.finish('T-1'));
   assert.deepEqual(await page.evaluate(()=>window.answer),{amount:250,reason:'سلفة أسبوعية',result:'T-1'});assert.equal(await page.evaluate(()=>document.getElementById('confirm').open),false);
   // The session ends while a question works: it closes for good, nothing of it stays on the page, and its late answer closes no other question.
   await page.evaluate(()=>{window.answer=fb.ask({title:'إلغاء الطلب 1042',label:'إلغاء الطلب',fields:[{name:'reason',label:'السبب'}],run:()=>new Promise((ok,no)=>{window.finish=ok;window.refuse=no;})});});
   await field('reason').fill('اتصلت سمر الحلبي');await yes.click();await page.evaluate(()=>{fb.reset();window.late=window.finish;});
   assert.equal(await page.evaluate(()=>window.answer),null);await page.waitForTimeout(80);
   assert.deepEqual(await page.evaluate(()=>[document.getElementById('confirm').open,document.getElementById('confirm').textContent]),[false,'']);
   await page.evaluate(()=>{window.answer=fb.ask({title:'إسناد الطلب 1043؟',label:'إسناد',run:()=>new Promise(ok=>{window.finish=ok;})});});
   await yes.click();await page.evaluate(()=>window.late('T-0'));await page.waitForTimeout(80);
   assert.deepEqual([await page.evaluate(()=>document.getElementById('confirm').open),await yes.getAttribute('aria-busy')],[true,'true'],'the next question still works');
   await page.evaluate(()=>window.finish('T-2'));assert.deepEqual(await page.evaluate(()=>window.answer),{result:'T-2'});
   // The way every order action asks today.
   await page.evaluate(()=>{window.answer=fb.promptAction({title:'إلغاء الطلب',label:'إلغاء الطلب',note:'required',restock:true});});
   await yes.click();assert.equal(await page.locator('#prompt-error').innerText(),'يلزم كتابة الملاحظة أولًا.');await page.locator('#prompt-note').fill('طلب الزبون');await page.locator('#prompt-restock').uncheck();await yes.click();
   assert.deepEqual(await page.evaluate(()=>window.answer),{note:'طلب الزبون',restock:false});

   // ---- a busy button ----
   for(const id of ['save','short']){
    const button=page.locator('#'+id),before=[(await button.boundingBox()).width,await button.innerHTML()];
    await page.evaluate(id=>{window.runs=0;const work=()=>{window.runs++;return new Promise((ok,no)=>{window.finish=ok;window.refuse=no;});},b=document.getElementById(id);b.focus();window.done=Promise.all([fb.withBusy(b,work),fb.withBusy(b,work)]);},id);
    assert.equal(await page.evaluate(()=>window.runs),1);assert.equal((await button.innerText()).trim(),'جارٍ الحفظ…');
    const [box,text]=[await button.boundingBox(),await button.locator('.nc-busy-text').boundingBox()];assert.ok(Math.abs(box.width-before[0])<1);assert.ok(text.width<=box.width+1,'the words fit the button');
    await page.evaluate(()=>window.finish(7));assert.deepEqual(await page.evaluate(()=>window.done),[7,null].map(x=>x??undefined));
    assert.equal(await button.innerHTML(),before[1]);assert.equal(await button.getAttribute('aria-busy'),null);assert.equal(await page.evaluate(()=>document.activeElement.id),id);
   }
   assert.equal(await page.evaluate(()=>{const b=document.getElementById('save');return fb.withBusy(b,async()=>{throw Error('لا');}).catch(e=>e.message+b.disabled);}),'لاfalse','a failure gives the button back and reaches the caller');

   // ---- leaving with unsaved work ----
   await page.evaluate(()=>{window.draft=true;fb.guard.add('draft',{dirty:()=>window.draft,discard:()=>{window.draft=false;}});window.answer=fb.guard.ask();});
   await page.locator('#confirm').getByText('مغادرة التعديل؟').waitFor();await page.locator('#confirm').getByRole('button',{name:'متابعة التعديل',exact:true}).click();assert.equal(await page.evaluate(()=>window.answer),false);
   await page.evaluate(()=>{window.answer=fb.guard.ask();});await page.locator('#confirm').getByRole('button',{name:'مغادرة دون حفظ',exact:true}).click();
   assert.deepEqual(await page.evaluate(async()=>[await window.answer,window.draft,await fb.guard.ask()]),[true,false,true]);

   // ---- a window with a form of its own (data-unsaved) ----
   await page.evaluate(()=>{const d=document.createElement('dialog');d.id='own';document.body.append(d);window.shut=0;window.own=fb.guard.window(d,{close(){window.shut++;d.close();}});
    window.show=()=>{d.innerHTML='<form data-unsaved><input type="search" aria-label="بحث"><textarea aria-label="السبب"></textarea><button type="button" aria-label="إغلاق">×</button></form>';d.querySelector('button').onclick=()=>void own();d.showModal();};show();});
   const own=page.locator('#own'),isOpen=()=>own.evaluate(d=>d.open),reason=own.getByLabel('السبب'),question=page.locator('#confirm').getByText('مغادرة التعديل؟'),says=async text=>{await question.waitFor();await page.locator('#confirm').getByRole('button',{name:text,exact:true}).click();await page.waitForTimeout(60);};
   await own.getByLabel('بحث').fill('كريم');await own.getByLabel('إغلاق').click();await page.waitForTimeout(60);assert.equal(await isOpen(),false,'a search is not unsaved work');
   await page.evaluate(()=>show());await reason.fill('سعر قديم');assert.deepEqual(await page.evaluate(()=>[fb.guard.dirty(),fb.guard.dirty(document.getElementById('own')),fb.guard.dirty(document.getElementById('sheet'))]),[true,true,false]);
   await own.getByLabel('إغلاق').click();await says('متابعة التعديل');assert.equal(await isOpen(),true);assert.equal(await reason.inputValue(),'سعر قديم');
   // Escape again and again: the browser listens to a page that refuses only once between two presses.
   for(let i=0;i<9;i++){await page.keyboard.press('Escape');await page.waitForTimeout(80);}
   assert.equal(await isOpen(),true,'the window with the text is still there');assert.equal(await reason.inputValue(),'سعر قديم');
   if(await page.locator('#confirm').evaluate(d=>d.open))await page.locator('#confirm').getByRole('button',{name:'متابعة التعديل',exact:true}).click();
   await own.getByLabel('إغلاق').click();await says('مغادرة دون حفظ');assert.equal(await isOpen(),false);assert.equal(await page.evaluate(()=>fb.guard.dirty()),false);
   // Saved without drawing the form again, and drawn again: neither is unsaved work.
   await page.evaluate(()=>show());await reason.fill('سعر جديد');await page.evaluate(()=>fb.guard.saved(document.querySelector('#own form')));assert.equal(await page.evaluate(()=>fb.guard.dirty()),false);
   await reason.fill('سعر أجدد');await page.evaluate(()=>{document.querySelector('#own form').outerHTML='<p>حُفظ</p>';});assert.equal(await page.evaluate(()=>fb.guard.dirty()),false);
   await page.evaluate(()=>{document.getElementById('own').close();document.getElementById('own').remove();});

   // ---- the strip ----
   const strip=page.locator('.nc-offline:not([data-state=leaving])');assert.equal(await strip.count(),0);
   await page.evaluate(()=>{window.online=false;dispatchEvent(new Event('offline'));});await strip.getByText('لا يوجد اتصال. تعود اللوحة وحدها عند رجوعه').waitFor();
   await page.evaluate(()=>{fb.notify('حُفظت الملاحظة.');});await page.waitForTimeout(400);await shot('strip');
   const [line,first]=await page.evaluate(()=>[document.querySelector('.nc-offline').getBoundingClientRect().bottom,document.querySelector('.nc-message').getBoundingClientRect().top]);assert.ok(first>=line,'the messages come under the strip');
   await page.evaluate(()=>{fb.setOnline(false);window.online=true;dispatchEvent(new Event('online'));});assert.equal(await strip.count(),1,'the server is still away');
   await page.evaluate(()=>fb.setOnline(true));assert.equal(await strip.count(),0,'it leaves by itself');assert.equal(await page.evaluate(()=>document.documentElement.hasAttribute('data-nc-offline')),false);
   assert.deepEqual(errors,[]);await context.close();
  }

  // Reduced motion: a fade, and nothing moves.
  {
   const {context,page}=await open({width:390,height:844},{reducedMotion:'reduce'});
   await page.evaluate(()=>{window.moved=[];document.addEventListener('transitionrun',e=>{if(e.target.closest?.('#toast'))window.moved.push(e.propertyName);},true);fb.notify('الأولى');fb.notify('الثانية');});await page.waitForTimeout(400);
   assert.deepEqual([...new Set(await page.evaluate(()=>window.moved))].filter(x=>x!=='opacity'),[],'only the opacity changes');
   await context.close();
  }
  console.log('console feedback browser: passed');
 }finally{await browser?.close();server.close();}
})().catch(error=>{console.error(error);process.exit(1);});
