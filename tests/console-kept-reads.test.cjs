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
