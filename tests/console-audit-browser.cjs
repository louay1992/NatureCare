// The activity log (console-audit.js, finding 50): each entry is a sentence with a way to its record and every change with its
// old and new value, on a desk and on a phone. What a server cannot say, or says late, never hides the list.
const {describe,test}=require('node:test'),assert=require('node:assert/strict');
const {open,reads,weakText,DESK,PHONE,uuid}=require('./console-live-harness.cjs');

const LONG='كريم الترطيب العميق بزبدة الشيا وزيت الأرغان المغربي للبشرة الجافة والحساسة '.repeat(3);
// `more`: what else the page starts with (window.access, window.missing, window.broken).
const setup=({long,...more})=>{
 Object.assign(window,more);
 const id=n=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0'),at=n=>new Date(Date.parse('2026-12-20T08:00:00Z')-n*36e5).toISOString();
 const change=(field,type,before,after)=>({field,type,before,after}),team={route:'teams',id:id(1001)};
 const entries=[
  {kind:'products',action:'UPDATE',name:'زيت الأرغان',target:{route:'catalogue',page:'products',id:id(1)},changes:[change('app_published','bool',false,true),change('cost','money',4000,5000),change('description','text','قصير',long),change('price','money',12000,15000),change('a_new_column')]},
  {kind:'sales_teams',action:'UPDATE',name:'فريق الورد',target:team,changes:[change('default_margin','number',5,7.5),{field:'join_code',hidden:true}]},
  {kind:'order_captain',action:'UPDATE',name:'طلب #160',target:{route:'orders',id:id(160)},changes:[change('captain_id','captain','سجل محذوف','نور'),change('status','choice','assigned','in_delivery')],reason:'تعطّل السيارة'},
  {kind:'access_recovery',action:'UPDATE',name:'ريم',target:null,no_before:true,changes:[{field:'event',type:'choice',before_missing:true,before:null,after:'issued'}]},
  {kind:'products',action:'DELETE',name:long,target:null,changes:[{field:'price',type:'money',before:9000}]},
  ...Array.from({length:45},(_,n)=>({kind:'delivery_areas',action:'UPDATE',name:'المزة '+n,target:{route:'coverage',page:'areas',id:id(901)},changes:[change('delivery_fee','money',1000*n,1000*n+500),change('active','bool',false,true)]})),
 ].map((e,i)=>({...e,id:1000-i,at:at(i),actor:'هدى'}));
 entries[0].changes[4]={field:'a_new_column',hidden:true};
 window.replies={
  admin_audit:a=>({total:120,offset:a.p_offset,limit:50,kinds:['products','sales_teams','order_captain','delivery_areas'],rows:entries.map(({changes,target,no_before,reason,...e})=>({...e,fields:e.action==='UPDATE'?changes.map(c=>c.field):[]}))}),
  admin_audit_changes:async a=>{if(window.late)await window.late;if(window.broken)throw Error('boom');return {rows:entries.filter(e=>a.p_ids.includes(e.id))};},
 };
};
const said=async(page,n)=>(await page.locator('[data-audit-row]').nth(n).innerText()).replace(/[\u2066-\u2069]/g,'').replace(/\s+/g,' ').trim();
const wide=page=>page.evaluate(()=>[...document.querySelectorAll('#page [data-audit-row] *')].filter(x=>x.getClientRects().length&&(x.getBoundingClientRect().left<-1||x.getBoundingClientRect().right>document.documentElement.clientWidth+1)).length+(document.documentElement.scrollWidth>document.documentElement.clientWidth?1:0));

describe('the activity log',{concurrency:3},()=>{
for(const size of [DESK,PHONE,{width:320,height:640}])test(`an entry says who did what, with the old and the new value, ${size.width}`,async t=>{
 const page=await open(t,'activity',{size,setup,arg:{long:LONG}});await page.locator('.audit-changes').first().waitFor();
 assert.equal(await page.locator('[data-audit-row]').count(),50);
 const first=await said(page,0);
 for(const words of ['عُدّل المنتج زيت الأرغان بواسطة هدى','السعر: من 12,000 إلى 15,000 ل.س','التكلفة: من 4,000 إلى 5,000 ل.س','الوصف التفصيلي: تغيّر النص','تعديلان آخران'])assert.ok(first.includes(words),words+' in '+first);
 assert.ok(!first.includes('النشر'),'the fourth change is folded');
 await page.locator('.audit-more summary').first().click();
 assert.match(await said(page,0),/النشر: من لا إلى نعم حقل آخر: تغيّر، والقيمة محجوبة/);
 await page.locator('.audit-text summary').first().click();assert.ok((await said(page,0)).includes(LONG.trim()),'the whole text');
 assert.match(await said(page,1),/عُدّل فريق الورد بواسطة هدى.*كود انضمام المسوّقات: تغيّر، والقيمة محجوبة نسبة المشرفة: من 5% إلى 7\.5%/);
 assert.match(await said(page,2),/أُعيد إسناد طلب #160.*الكابتن: من «سجل محذوف» إلى «نور» الحالة: من «مسند» إلى «قيد التوصيل» السبب: تعطّل السيارة/);
 assert.match(await said(page,3),/الحدث: «أُصدرت كلمة مرور مؤقتة» لا قيمة سابقة لهذا الحدث/);
 assert.equal(await page.locator('[data-audit-row]').nth(4).locator('[data-action=way]').count(),0,'a removed record leads nowhere');
 assert.doesNotMatch(await page.locator('#page').innerText(),/[a-z]+_[a-z]+/,'no name of a column');
 assert.equal(await wide(page),0,'nothing is wider than the screen');
 if(size.width<761){
  const small=await page.evaluate(()=>[...document.querySelectorAll('#page [data-audit-row] :is(summary,[data-action=way])')].filter(x=>x.getClientRects().length&&x.getBoundingClientRect().height<43).length);
  assert.equal(small,0,'a finger finds every control');
 }
 assert.deepEqual(await weakText(page,'[data-audit-row]:nth-child(-n+4)'),[]);
});
test('what the log holds is said once',async t=>{
 const page=await open(t,'activity',{setup,arg:{long:LONG}});await page.locator('.audit-changes').first().waitFor();
 assert.equal((await page.locator('.page-heading').innerText()).match(/ومتى/g).length,1);
});

test('the name of the record opens it over the log, and Back returns to the same row',async t=>{
 const page=await open(t,'activity',{setup,arg:{long:LONG}});const link=page.locator('[data-audit-row="999"] [data-action=way]');await link.waitFor();await link.click();
 await page.locator('#sheet[open]').getByText('الورد').first().waitFor();assert.equal(await page.evaluate(()=>location.hash),'#teams/'+uuid(1001));
 await page.goBack();await page.waitForFunction(()=>!document.querySelector('#sheet').open);assert.equal(await page.locator('#main').getAttribute('data-route'),'activity');
});
test('an account with some sections follows its own links only',async t=>{
 const page=await open(t,'activity',{setup,arg:{long:LONG,access:{role:'staff',perms:['console:activity:read','console:teams:read']}}});await page.locator('.audit-changes').first().waitFor();
 assert.equal(await page.locator('[data-audit-row="999"] [data-action=way]').count(),1);assert.equal(await page.locator('[data-audit-row="1000"] [data-action=way]').count(),0);
 assert.match(await said(page,0),/عُدّل المنتج زيت الأرغان بواسطة هدى/);
});
test('slow values never hold the list, and their coming moves no row under the eye',async t=>{
 const page=await open(t,'activity',{setup,arg:{long:LONG}});await page.locator('.audit-changes').first().waitFor();
 await page.evaluate(()=>{window.late=new Promise(r=>{window.letGo=r;});});
 await page.locator('[data-audit-filter=kind]').selectOption('delivery_areas');
 await page.getByText('الحقول المتغيرة').first().waitFor();assert.match(await said(page,0),/الحقول المتغيرة: الوصف التفصيلي، السعر، التكلفة، النشر، حقل آخر/);
 await page.evaluate(()=>document.querySelector('[data-audit-row="980"]').scrollIntoView({block:'start'}));
 const top=()=>page.evaluate(()=>{const r=[...document.querySelectorAll('[data-audit-row]')].find(x=>x.getBoundingClientRect().top>=0);return [r.dataset.auditRow,Math.round(r.getBoundingClientRect().top)];}),before=await top();
 await page.evaluate(()=>window.letGo());await page.locator('.audit-changes').first().waitFor();assert.deepEqual(await top(),before);
});
test('values that cannot be read leave the names of the fields, a word and a way to ask again',async t=>{
 const page=await open(t,'activity',{setup,arg:{long:LONG,broken:true}});
 await page.getByText('تعذّر تحميل القيم القديمة والجديدة').waitFor();assert.equal(await page.locator('[data-audit-row]').count(),50);
 await page.evaluate(()=>{window.broken=false;});await page.locator('[data-action=audit-retry]').click();await page.locator('.audit-changes').first().waitFor();
 assert.equal(await page.getByText('تعذّر تحميل القيم').count(),0);
});
test('a server without the function shows the names of the fields in Arabic, and is asked once',async t=>{
 const page=await open(t,'activity',{setup,arg:{long:LONG,missing:['admin_audit_changes']}});await page.locator('.audit-note').first().waitFor();
 assert.match(await said(page,0),/عُدّل المنتج زيت الأرغان بواسطة هدى.*الحقول المتغيرة: الوصف التفصيلي، السعر/);
 await page.locator('[data-action=audit-page][data-value=next]').click();await page.waitForFunction(()=>window.calls.filter(c=>c[0]==='admin_audit').length===2);await page.waitForTimeout(300);
 assert.equal(await reads(page,'admin_audit_changes'),1);assert.equal(await page.locator('#page [role=alert]').count(),0);
});
test('the filter lists the kinds under their sections, and nothing here is live',async t=>{
 const page=await open(t,'activity',{setup,arg:{long:LONG}});await page.locator('.audit-changes').first().waitFor();
 assert.deepEqual(await page.locator('[data-audit-filter=kind] optgroup').evaluateAll(list=>list.map(g=>g.label+': '+[...g.children].map(o=>o.textContent).join('، '))),
  ['المنتجات والأصناف: المنتجات','خريطة التوصيل: المناطق','الفرق والمسوّقات: الفرق','الطلبات: إعادة إسناد الطلبات']);
 await page.evaluate(()=>window.signal('catalogue','catalogue'));await page.waitForTimeout(900);assert.equal(await reads(page,'admin_audit'),1);
});
});
