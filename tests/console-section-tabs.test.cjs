const {test}=require('node:test');
const assert=require('node:assert/strict');
const model=import('../console-model.js'),presentation=import('../console-presentation.js');

// The menu as a person reads it: the address, the name and the sections behind every entry.
const menu=html=>[...html.matchAll(/<a href="\/console#([\w-]+)" class="nav-item ([\w ]*)" data-routes="([\w -]+)" data-tip="([^"]*)"( aria-current="page")?/g)]
 .map(([,href,selected,routes,name,current])=>({href,name,routes:routes.split(' '),current:!!current&&selected.trim()==='selected'}));
const OWNER=['downloads','intros','backups','nature-ai','tsa','telecom'].map(id=>[id,id,'list','النظام']);

test('the menu gathers close sections in one entry, and every section stays behind exactly one of them',async()=>{
 const {ROUTES}=await model,{navigation}=await presentation;
 const routes=[...ROUTES,...OWNER],items=menu(navigation(routes,'home',0,()=>''));
 assert.deepEqual(items.flatMap(i=>i.routes).sort(),routes.map(([id])=>id).sort(),'no section is lost or repeated');
 // The AI section stands only on the dashboard's own address: without it, the 41 sections that were counted and 27 entries.
 assert.deepEqual([routes.length,items.length],[42,28]);
 assert.deepEqual(items.filter(i=>i.routes.length>1).map(i=>[i.name,...i.routes]),[
  ['المناقلات والتحويلات','transfers','peer-stock','peer-cash'],
  ['الفرق والمسوّقات','teams','leadership'],
  ['المستخدمون','staff','training'],
  ['متابعة الكباتن','followups','decisions','rounds','versions'],
  ['حوافز التوصيل','incentives','incentive-settings'],
  ['التحصيل والحسابات','finance','captain-requests','custody-reconciliation'],
  ['الأرصدة والقبض','rewards','pickups'],
  ['الأهداف','goals','my-goals'],
  ['التطبيقات','downloads','intros','diagnostics'],
 ]);
 assert.ok(items.every(i=>i.href===i.routes[0]),'an entry opens its first section');
});

test('a person who may open one of the gathered sections sees that one, by its own name',async()=>{
 const {ROUTES}=await model,{navigation,sectionTabs}=await presentation;
 const only=ids=>ROUTES.filter(([id])=>ids.includes(id)),entries=(ids,active)=>menu(navigation(only(ids),active,0,()=>''));
 for(const [id,name] of ROUTES){
  assert.deepEqual(entries([id],id),[{href:id,name,routes:[id],current:true}]);
  assert.deepEqual(sectionTabs(only([id]),id),[],id+' has no tab to go to');
 }
 // Two of four: the entry again, its first open section, and no tab of what is not allowed.
 assert.deepEqual(entries(['rounds','versions'],'versions'),[{href:'versions',name:'متابعة الكباتن',routes:['rounds','versions'],current:true}]);
 assert.deepEqual(sectionTabs(only(['orders','rounds','versions']),'rounds'),[['rounds','إقفال الجولات'],['versions','إصدارات التطبيق']]);
 // Sections of one entry that stood in two groups leave no empty group behind.
 assert.equal((navigation(only(['transfers','peer-cash']),'transfers',0,()=>'').match(/data-nc-group>/g)||[]).length,1);
});

test('the search still finds every section by its own name, by its tab and by its entry, and says where it stands',async()=>{
 const {ROUTES}=await model,{sectionResults}=await import('../console-daily-search.js');
 const find=(q,routes=ROUTES)=>sectionResults(q,routes).map(r=>r.id);
 for(const [id,name] of ROUTES)assert.equal(find(name)[0],id,name);
 assert.deepEqual(find('المناقلات والتحويلات').sort(),['peer-cash','peer-stock','transfers']);
 assert.equal(find('أموال بين الكباتن')[0],'peer-cash');
 const said=(id,routes=ROUTES,q=ROUTES.find(r=>r[0]===id)[1])=>sectionResults(q,routes).find(r=>r.id===id).subtitle;
 assert.equal(said('rounds'),'ضمن «متابعة الكباتن»');
 assert.equal(said('orders'),'قسم الإدارة');
 assert.equal(said('rounds',ROUTES.filter(([id])=>id==='rounds')),'قسم الإدارة','alone, it is a section of its own');
});
