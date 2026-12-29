// The console's side of its push notices, without a browser: the address of a pressed notice, the server's key and the worker
// (console-push-sw.js). The journey is tests/console-push-browser.cjs.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm'),{test}=require('node:test'),assert=require('node:assert/strict');
const root=path.resolve(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const ID='10000000-0000-4000-8000-000000000001',ORDER='20000000-0000-4000-8000-000000000002';

test('the address of a pressed notice gives identifiers and names of pages only, and only of the console',async()=>{
 const {readPush}=await import('../console-push.js');
 assert.deepEqual(readPush(`/console?open=decisions&id=${ID}&order_id=${ORDER}`),{target:{route:'decisions',id:ID,order_id:ORDER},kind:''});
 assert.deepEqual(readPush('/console?open=orders&page=pricing'),{target:{route:'orders',page:'pricing'},kind:''});
 assert.equal(readPush('/console?open=teams').kind,'team_request');assert.equal(readPush('/console?open=points').kind,'info');
 assert.deepEqual(readPush('/console?open=orders&id=%3Cimg%3E&next=https://example.test'),{target:{route:'orders'},kind:''});
 for(const bad of ['','/','/console','/captain?open=orders','/console/x?open=orders','/console?open=','/console?open=a%20b','/console?open='+'a'.repeat(65),'javascript:alert(1)','http://['])assert.equal(readPush(bad),null,bad);
});

test('the key of the server is taken as bytes, and a word that is not one is refused in Arabic',async()=>{
 const {keyBytes}=await import('../console-push.js');
 assert.equal(keyBytes('B'+'A'.repeat(86)).length,65);assert.deepEqual([...keyBytes('-_'.repeat(12)).slice(0,3)],[251,255,191]);
 for(const bad of [undefined,'','<html>','A'.repeat(300)])assert.throws(()=>keyBytes(bad),/[\u0600-\u06ff]/);
});

/** The worker's own file with the few things a browser gives it. */
function worker(windows=[]){
 const on={},did={shown:[],opened:[],log:[]};
 const self={addEventListener:(name,run)=>{on[name]=run;},skipWaiting:async()=>{did.skipped=true;},
  registration:{showNotification:async(title,options)=>{did.shown.push({title,...options});}},
  clients:{matchAll:async()=>windows,openWindow:async to=>{did.opened.push(to);},claim:async()=>{}}};
 self.location=new URL('https://console.invalid/console-push-sw.js');
 const context=vm.createContext({self,clients:self.clients,URL,JSON,Promise,location:self.location});vm.runInContext(read('console-push-sw.js'),context);
 const fire=async(name,event={})=>{let wait;on[name]({waitUntil:p=>{wait=p;},...event});await wait;};
 return {on,did,fire,push:data=>fire('push',{data:data===undefined?null:{json:()=>JSON.parse(data),text:()=>data}}),
  click:url=>fire('notificationclick',{notification:{close(){did.log.push('close');},data:{url}}})};
}
const plain=value=>JSON.parse(JSON.stringify(value));

test('the worker shows the line it was sent, replaces it by its tag, and always shows something',async()=>{
 const w=worker();await w.push(JSON.stringify({title:'NatureCare',body:'4 طلبات قرار بانتظارك',tag:'console:decision',url:'/console?open=decisions'}));
 const [one]=plain(w.did.shown);assert.equal(one.title,'NatureCare');assert.equal(one.body,'4 طلبات قرار بانتظارك');assert.equal(one.tag,'console:decision');assert.equal(one.renotify,true);assert.equal(one.data.url,'/console?open=decisions');
 for(const bad of [undefined,'not json','null','[]','{}',JSON.stringify({body:7})])await w.push(bad);
 const rest=plain(w.did.shown.slice(1));assert.equal(rest.length,6);
 for(const line of rest){assert.equal(line.title,'NatureCare');assert.match(line.body,/[\u0600-\u06ff]/);assert.ok(line.tag);assert.equal(line.data.url,'/console?open=notifications');}
});

test('a press never leads out of the console',async()=>{
 for(const bad of ['https://example.test/console?open=orders','//example.test/console?open=orders','/captain?open=orders','/console','/console/../captain?open=x','javascript:alert(1)',undefined,7]){
  const w=worker();await w.click(bad);assert.deepEqual(w.did.opened,['/console?open=notifications'],String(bad));
 }
 const w=worker();await w.click(`/console?open=decisions&id=${ID}`);assert.deepEqual(w.did.opened,[`/console?open=decisions&id=${ID}`]);assert.deepEqual(w.did.log,['close']);
});

test('a press goes to an open console, the one in use first, and leaves the other apps alone',async()=>{
 const told=[],page=(path,more={})=>({url:'https://console.invalid'+path,focused:false,visibilityState:'hidden',postMessage:m=>told.push([path,plain(m)]),focus:async()=>{told.push([path,'focus']);},...more});
 const url='/console?open=decisions';
 await worker([page('/captain'),page('/console#orders'),page('/console#home',{focused:true,visibilityState:'visible'})]).click(url);
 assert.deepEqual(told.splice(0),[['/console#home',{type:'naturecare-console-open',url}],['/console#home','focus']]);
 const w=worker([page('/captain'),page('/')]);await w.click(url);assert.deepEqual(told,[]);assert.deepEqual(w.did.opened,[url]);
});

test('the worker intercepts no request and keeps no file',()=>{
 assert.deepEqual(Object.keys(worker().on).sort().filter(n=>!['install','activate','push','notificationclick'].includes(n)),[]);
 assert.doesNotMatch(read('console-push-sw.js'),/\bcaches\b|respondWith|\bfetch\s*\(/);
});

test('the calls of the notices are known for what they are: one reads, three write',async()=>{
 const {writes}=await import('../console-errors.js'),at=name=>writes('https://x.invalid/rest/v1/rpc/'+name,{method:'POST'});
 assert.equal(at('admin_push_settings'),false);for(const name of ['admin_push_settings_save','save_admin_push_subscription','remove_push_subscription'])assert.equal(at(name),true,name);
});
