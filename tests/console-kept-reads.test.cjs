// How the console reads its three large lists (console-data.js with console-kept.js): conditionally for a full
// administrator, whole for everybody else and on a server without the companions, never from what it holds alone, and
// nothing held once the session is over.
const {test}=require('node:test');
const assert=require('node:assert/strict');

const LISTS={admin_products_sync:'products',commerce_admin_data_sync:'commerce',admin_catalogue_sync:'catalogue'};
const answers=()=>({products:[{id:'p1',price:1}],commerce:{schema:1,teams:[{id:'t1'}],memberships:[]},catalogue:{products:[{id:'p1',price:1}],tags:['أ']}});
// A server that compares short values whole, as naturecare_private.console_value_sync does.
const mark=v=>'h'+JSON.stringify(v).length+'-'+[...JSON.stringify(v)].reduce((n,c)=>(n*31+c.charCodeAt(0))%1e9,7);
function server({now=answers(),sync=true}={}){
 const calls=[];
 const reply=async(name,args)=>{
  calls.push(args&&'p_known' in args?[name,args.p_known]:[name]);
  if(s.fail)return {data:null,error:s.fail(name)};
  if(LISTS[name]){
   if(!s.sync)return {data:null,error:{code:'PGRST202',message:'Could not find the function public.'+name}};
   if('broken' in s)return {data:s.broken,error:null};
   const list=LISTS[name],whole=list==='products'?{products:s.now.products}:s.now[list];
   return {data:structuredClone({schema:1,parts:Object.fromEntries(Object.entries(whole).map(([k,v])=>[k,args.p_known?.[k]===mark(v)?{same:true}:{hash:mark(v),value:v}]))}),error:null};
  }
  if(name==='admin_products')return {data:structuredClone(s.now.products),error:null};
  if(name==='commerce_admin_data')return {data:structuredClone(s.now.commerce),error:null};
  if(name==='admin_catalogue')return {data:structuredClone(s.now.catalogue),error:null};
  return {data:[],error:null};
 };
 const table=()=>{const q={then:(ok,no)=>Promise.resolve({data:[],error:null}).then(ok,no)};for(const k of ['select','order','limit','range','eq'])q[k]=()=>q;return q;};
 const s={now,sync,calls,client:{rpc:reply,from:table},names:()=>calls.splice(0).map(c=>c[0])};
 return s;
}
// What the browser stores, without a browser.
class Shelf{
 disk={owner:null,kept:new Map()};
 async start(owner){if(this.disk.owner!==owner)this.disk={owner,kept:new Map()};return new Map(structuredClone([...this.disk.kept]));}
 async put(name,held){this.disk.kept.set(name,structuredClone(held));}
 async only(owner){if(this.disk.owner!==owner)await this.erase();}
 async erase(){this.disk={owner:null,kept:new Map()};}
}
const idle=()=>new Promise(done=>setTimeout(done,350));
async function console_(s,shelf=new Shelf()){
 const {ConsoleBackend}=await import('../console-data.js'),{KeptLists}=await import('../console-kept.js');
 return new ConsoleBackend(s.client,new KeptLists(shelf));
}

test('console lists | without a full administrator the console reads whole, as before',async()=>{
 const s=server(),backend=await console_(s);
 assert.deepEqual(await backend.catalogue(),s.now.catalogue);
 const data=await backend.load();
 assert.deepEqual(data.products,s.now.products);
 assert.deepEqual(data.teams,s.now.commerce.teams);
 assert.deepEqual(s.names().filter(n=>/catalogue|products|commerce_admin/.test(n)),['admin_catalogue','commerce_admin_data','admin_products']);
});

test('console lists | a full administrator asks what changed, and the page gets the whole answer of now',async()=>{
 const s=server(),backend=await console_(s);
 backend.kept.start('admin-1');
 assert.deepEqual(await backend.catalogue(),s.now.catalogue);
 assert.deepEqual(s.calls.splice(0),[['admin_catalogue_sync',null]],'nothing held yet');
 const again=await backend.catalogue();
 assert.deepEqual(again,s.now.catalogue);
 assert.deepEqual(s.calls.splice(0),[['admin_catalogue_sync',{products:mark(s.now.catalogue.products),tags:mark(s.now.catalogue.tags)}]]);
 again.products[0].price=0;again.tags.push('من الصفحة');
 assert.deepEqual(await backend.catalogue(),s.now.catalogue,'what the page does to its rows stays there');
 s.now.catalogue.products[0].price=5;
 assert.equal((await backend.catalogue()).products[0].price,5,'a change is there on the next read');
 s.calls.length=0;
 const data=await backend.load();
 assert.deepEqual(data.products,s.now.products);
 assert.deepEqual(data.teams,s.now.commerce.teams);
 assert.deepEqual(await backend.commerce(),s.now.commerce);
 const names=s.names();
 for(const name of ['admin_products_sync','commerce_admin_data_sync'])assert.ok(names.includes(name),name);
 for(const name of ['admin_products','commerce_admin_data','admin_catalogue'])assert.ok(!names.includes(name),name);
 for(const name of ['working_orders','commerce_operations_summary','commerce_sales_results','earnings_admin_overview'])assert.ok(names.includes(name),name+' is read whole');
});

test('console lists | a server without the companions is asked once, then read whole',async()=>{
 const s=server({sync:false}),backend=await console_(s);
 backend.kept.start('admin-1');
 assert.deepEqual(await backend.catalogue(),s.now.catalogue);
 assert.deepEqual(s.names(),['admin_catalogue_sync','admin_catalogue']);
 assert.deepEqual(await backend.catalogue(),s.now.catalogue);
 assert.deepEqual((await backend.load()).products,s.now.products);
 assert.ok(s.names().every(n=>!n.endsWith('_sync')));
});

test('console lists | an answer that does not fit is never shown: asked again with nothing held, then read whole',async()=>{
 const s=server(),backend=await console_(s);
 backend.kept.start('admin-1');
 await backend.catalogue();s.calls.length=0;
 for(const broken of [[],null,{schema:1,parts:{products:{same:true},other:{same:true}}},{schema:1,parts:{products:{count:3,marks:{1:'x'},rows:[]}}}]){
  s.broken=broken;
  assert.deepEqual(await backend.catalogue(),s.now.catalogue);
  assert.deepEqual(s.calls.splice(0).map(([n,k])=>[n,k===undefined?'':k===null?'none':'held']),[['admin_catalogue_sync','held'],['admin_catalogue_sync','none'],['admin_catalogue','']]);
 }
});

test('console lists | a refusal is the page\'s to show; a slow answer is read whole',async()=>{
 const s=server(),backend=await console_(s);
 backend.kept.start('admin-1');
 await backend.catalogue();s.calls.length=0;
 s.fail=()=>({code:'P0001',message:'غير مسموح'});
 await assert.rejects(backend.catalogue(),/غير مسموح/);
 assert.deepEqual(s.names(),['admin_catalogue_sync'],'never what is held instead');
 s.fail=name=>name.endsWith('_sync')?{code:'57014',message:'canceling statement due to statement timeout'}:null;
 s.fail=(fail=>name=>fail(name)||undefined)(s.fail);
 const {rpc}=s.client;s.client.rpc=async(name,args)=>{const r=await rpc(name,args);if(!name.endsWith('_sync')){r.error=null;r.data=structuredClone(s.now.catalogue);}return r;};
 assert.deepEqual(await backend.catalogue(),s.now.catalogue);
 assert.deepEqual(s.names(),['admin_catalogue_sync','admin_catalogue']);
 // The limit is not waited out again before each later read of that list; the others go on as they were.
 assert.deepEqual(await backend.catalogue(),s.now.catalogue);
 assert.deepEqual(s.names(),['admin_catalogue'],'a list that ran out of time is read whole until the page is opened again');
 s.fail=null;
 assert.deepEqual(await backend.commerce(),s.now.commerce);
 assert.deepEqual(s.names(),['commerce_admin_data_sync']);
});

test('console lists | the next visit of the same account asks with what this browser kept; no other account gets it',async()=>{
 const shelf=new Shelf(),s=server();
 const first=await console_(s,shelf);
 first.kept.start('admin-1');
 await first.catalogue();await idle();
 assert.ok(shelf.disk.kept.has('catalogue'));

 const next=await console_(s,shelf);
 next.kept.start('admin-1');s.calls.length=0;
 assert.deepEqual(await next.catalogue(),s.now.catalogue);
 assert.equal(s.calls[0][1].tags,mark(s.now.catalogue.tags));

 const other=await console_(s,shelf);
 other.kept.start('admin-2');s.calls.length=0;
 await other.catalogue();
 assert.deepEqual(s.calls,[['admin_catalogue_sync',null]]);
 assert.equal(shelf.disk.owner,'admin-2');
});

test('console lists | another account signs in where an administrator\'s lists were kept: they are erased',async()=>{
 const shelf=new Shelf(),s=server(),first=await console_(s,shelf);
 first.kept.start('admin-1');
 await first.catalogue();await idle();
 const other=await console_(s,shelf);
 await other.kept.only('broker-1');
 assert.deepEqual([shelf.disk.owner,shelf.disk.kept.size],[null,0]);
});

test('console lists | once the session is over nothing is held, and a late answer brings nothing back',async()=>{
 const shelf=new Shelf(),s=server(),backend=await console_(s,shelf);
 backend.kept.start('admin-1');
 await backend.catalogue();await idle();
 const late=backend.commerce();
 await backend.kept.erase();
 await late;await idle();
 assert.deepEqual([shelf.disk.owner,shelf.disk.kept.size,backend.kept.held.size],[null,0,0]);
 s.calls.length=0;
 await backend.catalogue();
 assert.deepEqual(s.names(),['admin_catalogue'],'whole reads again until an administrator is confirmed');
});

test('console lists | what the browser stores is one text, and reads back as it was',async()=>{
 const {pack,unpack}=await import('../console-kept.js');
 const row=n=>({id:`00000000-0000-4000-8000-0000000000${n}`,name:'سطر\nثانٍ «"\\» 🌿 \ud83c'});
 const texts=Array(128).fill('[]');texts[1]=JSON.stringify([row('01')]);texts[2]=JSON.stringify([row('02')]);
 const held={tags:{hash:'abc',text:JSON.stringify(['ترطيب\n'])},products:{marks:Array(128).fill('m'),order:[row('02').id,row('01').id],texts},none:{hash:'x',text:'null'}};
 const text=new TextDecoder().decode(await new Blob(pack(held)).arrayBuffer());
 assert.deepEqual(unpack(text),held);
 assert.deepEqual(unpack(pack({}).join('')),{});
 for(const cut of [text.slice(0,-1),text+' ',text.slice(20)])assert.throws(()=>unpack(cut));
});

test('console lists | a storage that fails or never answers costs nothing but the saving',async()=>{
 for(const shelf of [{start:()=>Promise.reject(Error('no storage')),put:()=>Promise.reject(Error('full')),erase:()=>Promise.reject(Error('no storage'))},
  {start:()=>new Promise(()=>{}),put:async()=>{},erase:async()=>{}}]){
  const s=server(),backend=await console_(s,shelf);
  backend.kept.start('admin-1');
  assert.deepEqual(await backend.catalogue(),s.now.catalogue);
  assert.deepEqual(await backend.catalogue(),s.now.catalogue);
  assert.ok(s.calls[1][1],'held in this page all the same');
  await idle();await backend.kept.erase();
 }
});

test('console references | orders and teams share one five-minute directory, writes and logout fence late replies',async()=>{
 const s=server(),backend=await console_(s);
 let calls=0,name='سلمى',delay;
 s.client.rpc=async rpc=>{
  if(rpc!=='admin_team_filters')return {data:true};
  calls++;
  const data={supervisors:[{id:'one',name,teams:1}],managers:[],deputies:[]};
  if(delay)await delay;
  return {data};
 };
 const [order,...teams]=await Promise.all(Array.from({length:10},()=>backend.teamFilters()));
 assert.ok(teams.every(t=>t===order));assert.equal(calls,1);
 assert.equal(await backend.teamFilters(),order);
 backend.references.get('leaders').until=Date.now()-1;
 assert.notEqual(await backend.teamFilters(),order);assert.equal(calls,2);
 for(const write of ['admin_user_update','staff_assign_marketer','admin_leader_assignment_save','save_sales_team','admin_supervisor_application_decide','owner_save_console_permissions']){
  name=write;
  await backend.rpc(write);
  assert.equal((await backend.teamFilters()).supervisors[0].name,write);
 }
 for(const reset of [()=>backend.clearReferences(),()=>backend.cancelReads(),()=>backend.referenceWrite('admin_user_update')]){
  backend.clearReferences();
  let release;
  delay=new Promise(done=>{release=done;});
  const old=backend.teamFilters();
  reset();delay=null;name+='!';
  const fresh=await backend.teamFilters();
  release();await assert.rejects(old,{obsolete:true});
  assert.equal(await backend.teamFilters(),fresh);
 }
 backend.clearReferences();
 s.client.rpc=async()=>({data:null});
 await assert.rejects(backend.teamFilters());
 assert.equal(backend.references.size,0);
});

test('console references | five Plus hints use one read. A timeout is unknown and can be retried',async()=>{
 const backend=await console_(server());
 let calls=0,fail=null;
 backend.read=async(table,columns)=>{
  assert.deepEqual([table,columns],['marketer_programme_settings','id']);
  calls++;if(fail)throw fail;return [{id:true}];
 };
 for(let i=0;i<5;i++)assert.equal(await backend.programmeAvailable(),true);
 assert.equal(calls,1);
 const hint=backend.references.get('programme');
 assert.equal(hint.until-hint.since,60000);
 hint.until=Date.now()-1;
 fail=new Error('offline');await assert.rejects(backend.programmeAvailable(),/offline/);
 fail=null;assert.equal(await backend.programmeAvailable(),true);assert.equal(calls,3);
 backend.referenceWrite('programme');fail={code:'42P01'};
 assert.equal(await backend.programmeAvailable(),false);
});

test('console references | ten coverage consumers share a flight, then the server confirms the names and supplies current fees',async()=>{
 const s=server(),backend=await console_(s);
 const seen=[];
 s.client.rpc=async(name,args)=>{
  assert.equal(name,'admin_area_coverage_options');seen.push(args.p_known);
  const known=args.p_known==='v1';
  return {data:{names_revision:'v1',areas:[{id:'a',...known?{}:{name:'دمشق'},delivery_fee:known?25:10}],companies:[],schedules:[],deadlines:[]}};
 };
 const first=await Promise.all(Array.from({length:10},()=>backend.directoryRead('coverage')));
 assert.deepEqual(seen,[null]);assert.equal(first[0].areas[0].delivery_fee,10);
 assert.deepEqual((await backend.directoryRead('coverage')).areas,[{id:'a',name:'دمشق',delivery_fee:25}]);
 assert.deepEqual(seen,[null,'v1']);
 assert.equal(JSON.stringify(backend.directories.get('coverage')).includes('delivery_fee'),false);
 backend.referenceWrite('admin_save_area_coverage');await backend.directoryRead('coverage');
 assert.deepEqual(seen,[null,'v1',null]);
 backend.cancelReads();assert.equal(backend.directories.size,0);
 s.client.rpc=async(name,args)=>'p_known' in args?{error:{code:'PGRST202'}}:{data:{areas:[],companies:[],schedules:[],deadlines:[]}};
 assert.deepEqual((await backend.directoryRead('coverage')).areas,[]);
});

test('console references | shipping movements and design audiences stay live and plans are confirmed before reuse',async()=>{
 const s=server(),backend=await console_(s);
 let balance=12,member='أ',allow=true;
 s.client.rpc=async(name,{p_known})=>{
  if(name==='admin_shipping_overview')return {data:{names_revision:'co1',companies:[{id:'c',...p_known?{}:{name:'شركة',tracking_url:'example'},active:allow}],officers:[{shipping_balance:balance}]}};
  if(name==='admin_design_studio')return {data:{edit:allow,campaigns:[{id:'d',serial:1,versions:[{revision:3,...p_known?.d===1?{}:{spec:{title:'قالب'}},members:[{name:member}]}]}]}};
  if(name==='seller_pricing_plans')return {data:p_known===7?{unchanged:true,revision:7}:{revision:7,percent:[1,2,3],amount:[1,2,3]}};
  throw Error(name);
 };
 await backend.directoryRead('shipping');await backend.directoryRead('design');
 const plans=await backend.directoryRead('plans');plans.amount[0]=42;
 balance=90;member='ب';allow=false;
 const live=await backend.directoryRead('shipping'),design=await backend.directoryRead('design');
 assert.equal(live.officers[0].shipping_balance,90);assert.equal(live.companies[0].name,'شركة');assert.equal(live.companies[0].active,false);
 assert.equal(design.edit,false);assert.deepEqual(design.campaigns[0].versions[0],{revision:3,spec:{title:'قالب'},members:[{name:'ب'}]});
 assert.equal((await backend.directoryRead('plans')).amount[0],1);
 for(const key of ['shipping','design','plans'])assert.equal(/members|shipping_balance|active|edit/.test(JSON.stringify(backend.directories.get(key))),false);
});

test('console references | operating and practice teams never share promises or replies',async()=>{
 const backend=await console_(server()),calls={live:0,practice:0};
 const read=source=>backend.teamDirectory(source,async()=>({accounts:[{source}],teams:[++calls[source]]}));
 for(let i=0;i<5;i++){
  const [a,b]=await Promise.all([read('live'),read('practice')]);
  assert.equal(a.accounts[0].source,'live');assert.equal(b.accounts[0].source,'practice');
 }
 assert.deepEqual(calls,{live:1,practice:1});
 backend.referenceWrite('practice');await read('practice');await read('live');
 assert.deepEqual(calls,{live:1,practice:2});
 backend.cancelReads();await read('practice');await read('live');
 assert.deepEqual(calls,{live:2,practice:3});
});

test('console references | stock and shipping have separate live reads even in parallel, an older reply cannot replace newer names',async()=>{
 for(const route of ['shipping','warehouses']){
  const s=server(),backend=await console_(s),codes=[];
  let release;
  const late=new Promise(done=>{release=done;});
  s.client.rpc=async(name,{p_known})=>{
   codes.push(p_known);const n=codes.length;
   if(n===1)await late;
   const field=route==='shipping'?'companies':'warehouses';
   return {data:{names_revision:n===1?'old':'new',[field]:[{id:'1',...n===3?{}:{name:n===1?'القديم':'الجديد'},low:n}]}};
  };
  const old=backend.directoryRead(route),fresh=backend.directoryRead(route);
  assert.deepEqual(codes,[null,null]);release();
  await Promise.all([old,fresh]);
  const next=await backend.directoryRead(route),row=(next.companies||next)[0];
  assert.deepEqual(codes,[null,null,'new']);
  assert.equal(row.name,'الجديد');assert.equal(row.low,3);
  assert.equal(JSON.stringify(backend.directories.get(route)).includes('low'),false);
 }
});
