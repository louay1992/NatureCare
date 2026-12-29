// One queue for decisions (console-queue.js) in the console's own sheet: one screen for a decision, «التالي» after it, the
// position and the end, an item settled elsewhere, a lost answer, and room for all of it on a small phone with long words.
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,DESK,PHONE}=require('./console-live-harness.cjs');

const start=page=>page.evaluate(async()=>{
 const [{createQueue},{money}]=await Promise.all([import('/console-queue.js'),import('/console-model.js')]),sheet=document.querySelector('#sheet');
 const show=(html,record)=>{sheet.classList.add('record');sheet.innerHTML=html;if(!sheet.open)sheet.showModal();window.shown=record;sheet.querySelector('#sheet-title').focus();};
 window.sent=[];window.answers=[];let busy=false;
 const queue=window.queue=createQueue({sheet,openRecord:show,replaceRecord:show,notify(){},working:b=>{b?.setAttribute('aria-busy','true');return()=>b?.removeAttribute('aria-busy');},
  isBusy:()=>busy,setBusy:v=>{busy=v;},setDirty:v=>{window.typed=v;},session:()=>1,verifyAccess:async()=>true});
 document.addEventListener('click',e=>{const b=e.target.closest('[data-action^=queue-]');if(b)void queue.click(b.dataset.action,b.dataset.value);});
 const long='مركز العناية المتقدمة بالبشرة والشعر والمنتجات الطبيعية في دمشق وريفها',items=Array.from({length:7},(_,n)=>({id:'q'+n,name:n===1?long:'سارة '+(n+1),amount:9500000*(n+1)}));
 await queue.open({name:'طلبات تعديل السعر',noun:'طلب',title:x=>x.name,subtitle:()=>'طلب #160',
  facts:x=>`<section class="detail-block"><dl class="transfer-facts"><div><dt>السعر الحالي</dt><dd>${money(x.amount)}</dd></div><div><dt>المطلوب</dt><dd>${money(x.amount-500000)}</dd></div></dl><p>${long}</p></section>`,
  decisions:()=>[{id:'yes',label:'اعتماد',icon:'check',done:()=>'اعتُمد السعر.'},{id:'no',label:'رفض',step:'يصل السبب للكابتن.',note:'required',confirm:'إرسال الرفض',refuses:true,done:()=>'رُفض الطلب.'}],
  run:async(x,decision,values,request)=>{window.sent.push([x.id,decision,values.note||'',request]);const e=window.answers.shift();if(e)throw e==='lost'?new TypeError('Failed to fetch'):Error(e);}},items);
});
const sheet=page=>page.locator('#sheet[open]'),press=(page,name)=>sheet(page).locator('.sheet-footer').getByRole('button',{name,exact:true}).click();
const at=async(page,words)=>{await sheet(page).locator('.queue-at',{hasText:words}).waitFor();};
const fits=async page=>assert.deepEqual(await page.locator('#sheet').evaluate(d=>{
 const f=d.querySelector('.sheet-footer').getBoundingClientRect(),small=[...f&&d.querySelectorAll('.sheet-footer .button')].filter(b=>b.offsetParent&&b.offsetHeight<44).map(b=>b.textContent.trim());
 return {wide:d.scrollWidth>d.clientWidth+1,below:f.bottom>innerHeight+1,small:innerWidth<760?small:[]};}),{wide:false,below:false,small:[]});

describe('one decision after another',{concurrency:3},()=>{
for(const size of [DESK,PHONE,{width:320,height:640}])test(`from the first to the end, ${size.width}`,async t=>{
 const phone=size.width<760,page=await open(t,'home',{size,options:size===PHONE?{reducedMotion:'reduce'}:{}});await page.locator('#page h2').first().waitFor();await start(page);
 await at(page,'1 من 7');await fits(page);await press(page,'اعتماد');await sheet(page).getByText('اعتُمد السعر.').waitFor();await fits(page);await press(page,'التالي');
 await at(page,'2 من 7');await fits(page);
 // The reason is asked for on the same screen, under the facts.
 if(phone){await press(page,'إجراءات أخرى');await page.locator('#order-more').getByRole('button',{name:'رفض',exact:true}).click();}else await press(page,'رفض');
 const note=sheet(page).locator('[name=note]');await note.waitFor();assert.equal(await note.evaluate(n=>n===document.activeElement),true);await sheet(page).getByText('المطلوب',{exact:true}).waitFor();await fits(page);
 await press(page,'إرسال الرفض');await sheet(page).getByText('يلزم كتابة السبب أولًا.').waitFor();assert.equal((await page.evaluate(()=>window.sent)).length,1);
 await note.fill('السعر أقل من كلفة المنتج');assert.equal(await page.evaluate(()=>window.typed),true);await press(page,'إرسال الرفض');await sheet(page).getByText('رُفض الطلب.').waitFor();
 assert.deepEqual((await page.evaluate(()=>window.sent[1])).slice(0,3),['q1','no','السعر أقل من كلفة المنتج']);await press(page,'التالي');
 // Settled elsewhere: the next one stands there, with a word about the one that was passed.
 await at(page,'3 من 7');await page.evaluate(()=>window.answers.push('تم البتّ في هذا الطلب مسبقاً'));await press(page,'اعتماد');await at(page,'4 من 7');await sheet(page).getByText('سارة 3: بُتّ فيه من حساب آخر.').waitFor();
 // The answer is lost: not known, and the same request goes again.
 await page.evaluate(()=>window.answers.push('lost'));await press(page,'اعتماد');await sheet(page).getByText('لم يصل جواب الخادم').waitFor();await fits(page);await press(page,'إعادة المحاولة');await sheet(page).getByText('اعتُمد السعر.').waitFor();
 const [first,again]=(await page.evaluate(()=>window.sent)).slice(-2);assert.deepEqual(again,first);
 await press(page,'التالي');await at(page,'5 من 7');
});
for(const size of [DESK,PHONE])test(`what is left without a decision may be gone through again, ${size.width}`,async t=>{
 const phone=size.width<760,page=await open(t,'home',{size});await page.locator('#page h2').first().waitFor();await start(page);await press(page,'اعتماد');await press(page,'التالي');
 for(let n=2;n<=7;n++){await at(page,n+' من 7');if(phone){await press(page,'إجراءات أخرى');await page.locator('#order-more').getByRole('button',{name:'التالي دون قرار'}).click();}else await press(page,'التالي دون قرار');}
 await sheet(page).getByText('بُتّ في طلب واحد، وبقي 6 طلبات دون قرار.').waitFor();await fits(page);
 await press(page,'عرض الباقي');await at(page,'1 من 6');
 await page.locator('#sheet .sheet-head :is([data-action=close],[data-action=record-back])').locator('visible=true').first().click();await page.waitForFunction(()=>!document.querySelector('#sheet').open);
});
});
