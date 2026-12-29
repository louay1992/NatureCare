// send-push for the console (idea 2): the notice's id comes in, the devices and their generic line come from
// console_push_targets, and nothing else is sent, to browsers and to the installed administrator app. The database of before
// the migration still sends the whole notice: none of its words go on. The captain's push stays byte for byte.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const NOTICE='00112233-4455-4677-8899-aabbccddeeff';
const FCM='https://fcm.googleapis.com/fcm/send/';
const line=(count=4)=>({title:'NatureCare',body:count+' طلبات قرار بانتظارك',tag:'console:decision',kind:'decision',count,target:{route:'decisions'},url:'/console?open=decisions',icon:'/icons/admin-192.png'});
const browser=name=>({id:'id-'+name,endpoint:FCM+name,p256dh:'p-'+name,auth:'a-'+name});
const phone=name=>({installation_id:'i-'+name,fcm_token:name,binding_id:'b-'+name,app_scope:'admin'});

// The function as it is deployed, with what it imports from outside handed in: no network and no credentials.
async function handler({rpc,answer=()=>201,native=()=>({ok:true}),fcm=true}){
 const source=fs.readFileSync(path.join(__dirname,'../supabase/functions/send-push/index.ts'),'utf8');
 const code=require('node:module').stripTypeScriptTypes(source.replace(/^import .+$/gm,''));
 const [{deliverWebPush},console_]=await Promise.all([import('../supabase/functions/_shared/web-push-delivery.ts'),import('../supabase/functions/_shared/console-push.ts')]);
 const log={rpc:[],web:[],native:[],removed:[]};let serve;
 const db={
  rpc:async(name,args)=>{log.rpc.push([name,args]);return rpc(name,args);},
  from:table=>{
   if(table==='push_config')return {select:()=>({data:['vapid_public','vapid_private','push_secret'].map(key=>({key,value:'local'}))})};
   const filters={};const query={delete:()=>query,eq:(key,value)=>{filters[key]=value;return query;},select:async()=>{log.removed.push([table,filters]);return {data:[{id:filters.id}],error:null};},
    then:resolve=>{log.removed.push([table,filters]);resolve({error:null});}};
   return query;
  },
 };
 require('node:vm').runInNewContext(code,{Response,Request,console:{warn(){}},Deno:{env:{get:()=>'local'}},fetch:()=>assert.fail('no other request'),createClient:()=>db,runtimeSettings:()=>({}),
  parseFcmAccount:()=>fcm?{}:null,vapidSubject:()=>'local',createFcmSender:()=>async(device,payload)=>{log.native.push([device.fcm_token,payload]);return native(device);},
  webpush:{generateRequestDetails:(target,body,options)=>({headers:{},body:JSON.stringify({keys:target.keys,message:body,options})})},
  deliverWebPush:(endpoint,build)=>deliverWebPush(endpoint,build,async(url,request)=>{const {keys,message,options}=JSON.parse(request.body);log.web.push({to:url.split('/').at(-1),keys,message,options});return new Response(null,{status:answer(url)});}),
  deliverConsoleNotice:console_.deliverConsoleNotice,generalConsoleNotice:console_.generalConsoleNotice,serveWithDiagnostics:(name,fn)=>{serve=fn;}});
 const push=async(body,secret='local')=>{const response=await serve(new Request('https://test.invalid',{method:'POST',headers:{'x-push-secret':secret},body:JSON.stringify(body)}));return {status:response.status,body:await response.json()};};
 return {push,log};
}

test('a console notice goes to the devices the database names, each with its own line, and with nothing else',async()=>{
 const reach=[{message:line(4),ttl:86400,web:[browser('desk'),browser('gone')],native:[phone('app')]},{message:line(5),ttl:1800,web:[browser('admin'),{...browser('x'),endpoint:'https://evil.test/x'}],native:[phone('lost')]}];
 const {push,log}=await handler({rpc:()=>({data:reach,error:null}),answer:url=>url.endsWith('gone')?410:201,native:device=>device.fcm_token==='lost'?{ok:false,unregistered:true}:{ok:true}});
 assert.equal((await push({kind:'console_notice',notice:NOTICE},'wrong')).status,403);
 for(const notice of [undefined,5,'',NOTICE+'x',"'; drop"])assert.equal((await push({kind:'console_notice',notice})).status,400);
 assert.deepEqual(log.rpc,[],'nobody is looked up for a request that is refused');
 const answer=await push({kind:'console_notice',notice:NOTICE,title:'ليان',body:'0933000900'});
 assert.deepEqual(answer,{status:200,body:{sent:2,removed:1,web_unsupported:1,web_failed:0,fcm_sent:1,fcm_removed:1,fcm_failed:0,native_error:null,web_error:null}});
 assert.deepEqual(log.rpc.map(([name,args])=>[name,{...args}]),[['console_push_targets',{p_notice:NOTICE}]]);
 const sent=Object.fromEntries(log.web.map(x=>[x.to,x]));
 assert.deepEqual(Object.keys(sent).sort(),['admin','desk','gone']);
 assert.deepEqual([JSON.parse(sent.desk.message),JSON.parse(sent.admin.message)],[line(4),line(5)]);
 assert.deepEqual(sent.admin.keys,{p256dh:'p-admin',auth:'a-admin'});
 const {vapidDetails,...options}=sent.admin.options;
 assert.deepEqual(options,{TTL:1800,urgency:'high',topic:'console-decision'},'a phone that was off gets the newest line of a kind alone, and not in its quiet hours');
 assert.equal(vapidDetails.publicKey,'local');
 assert.deepEqual(log.native.map(([to,payload])=>[to,{...payload}]),[['app',{title:'NatureCare',body:'4 طلبات قرار بانتظارك',tag:'console:decision',url:'/console?open=decisions',ttl:86400}],
  ['lost',{title:'NatureCare',body:'5 طلبات قرار بانتظارك',tag:'console:decision',url:'/console?open=decisions',ttl:1800}]]);
 assert.deepEqual(log.removed.map(([table,filters])=>[table,{...filters}]).sort(),[['native_push_devices',{installation_id:'i-lost',fcm_token:'lost',binding_id:'b-lost'}],
  ['push_subscriptions',{id:'id-gone',endpoint:FCM+'gone',p256dh:'p-gone',auth:'a-gone'}]],'only the registration that ended goes, not one renewed meanwhile');
});

test('a console notice that cannot be delivered says why, and the browsers do not wait for the phones',async()=>{
 const before=await handler({rpc:()=>({data:null,error:{code:'PGRST202'}})});
 const missing=await before.push({kind:'console_notice',notice:NOTICE});
 assert.deepEqual([missing.status,missing.body.web_error,missing.body.sent],[503,'CONSOLE_TARGETING_UNAVAILABLE',0]);
 const reach=[{message:line(),ttl:600,web:[browser('desk')],native:[phone('app')]}];
 const unset=await handler({rpc:()=>({data:reach,error:null}),fcm:false});
 const answer=(await unset.push({kind:'console_notice',notice:NOTICE})).body;
 assert.deepEqual([answer.sent,answer.fcm_sent,answer.native_error],[1,0,'FCM_NOT_CONFIGURED']);
 const broken=await handler({rpc:()=>({data:reach,error:null}),native:()=>{throw new Error('FCM_AUTH_FAILED');},answer:()=>500});
 const failed=(await broken.push({kind:'console_notice',notice:NOTICE})).body;
 assert.deepEqual([failed.sent,failed.web_failed,failed.fcm_failed,failed.removed],[0,1,1,0]);
 const nobody=await handler({rpc:()=>({data:[],error:null})});
 assert.deepEqual((await nobody.push({kind:'console_notice',notice:NOTICE})).body.sent,0);
});

const CAPTAIN='10112233-4455-4677-8899-aabbccddeeff',ORDER='20112233-4455-4677-8899-aabbccddeeff';
test('the whole notice an older database sends the administrators goes no further, and the captain gets what he always got',async()=>{
 const secrets={title:'🆕 طلب جديد #48291 من سامي',body:'الزبون: ليان\nالهاتف: 0933000900\nالمطلوب: 745,000 ل.س'};
 const {push,log}=await handler({rpc:name=>({data:name==='web_push_targets'?[browser('one')]:[phone('app')],error:null})});
 await push({admins:false,captain_id:CAPTAIN,...secrets,tag:'notification:'+NOTICE,order_id:ORDER,url:'/captain.html?order='+ORDER,icon:'/icons/captain-192.png'});
 await push({captain_id:CAPTAIN,title:'t',body:'b'});
 assert.equal(log.web[0].message,JSON.stringify({...secrets,tag:'notification:'+NOTICE,url:'/captain.html?order='+ORDER,icon:'/icons/captain-192.png'}));
 assert.equal(log.web[1].message,JSON.stringify({title:'t',body:'b',url:'/captain.html',icon:'/icons/captain-192.png'}));
 assert.deepEqual({...log.web[0].options,vapidDetails:0},{TTL:86400,urgency:'high',vapidDetails:0});
 assert.deepEqual(JSON.parse(JSON.stringify(log.native.map(x=>x[1]))),[{...secrets,tag:'notification:'+NOTICE,url:'/captain.html?order='+ORDER,order_id:ORDER},{title:'t',body:'b'}]);
 log.web.length=log.native.length=0;
 assert.equal((await push({admins:true,captain_id:null,...secrets,tag:'notification:'+NOTICE,order_id:ORDER,url:'/admin.html?order='+ORDER,icon:'/icons/admin-192.png'})).body.sent,1);
 const general={title:'NatureCare',body:'إشعار جديد في اللوحة',tag:'console:notice',url:'/console?open=notifications',icon:'/icons/admin-192.png'};
 assert.deepEqual(JSON.parse(log.web[0].message),general);
 for(const word of ['48291','سامي','ليان','0933000900','745,000',ORDER,NOTICE,'admin.html'])assert.ok(!JSON.stringify([log.web[0].message,log.native[0][1]]).includes(word),word);
 assert.deepEqual([log.native[0][1].title,log.native[0][1].body,log.native[0][1].url],[general.title,general.body,general.url]);
});

test('the installed administrator app is given an address of the console alone, and keeps a message no longer than asked',async()=>{
 const {generateKeyPairSync}=require('node:crypto'),{createFcmSender,notificationUrl}=await import('../supabase/functions/_shared/fcm.ts');
 const centre='/console?open=notifications',target='/console?open=decisions&id='+NOTICE;
 assert.equal(notificationUrl('captain',{title:'',body:'',order_id:ORDER}),'/captain.html?order='+ORDER+'&notification=1');
 assert.equal(notificationUrl('admin',{title:'',body:'',url:target}),target);
 for(const url of [undefined,'/admin.html?order='+ORDER,'/captain.html','https://evil.test/console?open=decisions','//evil.test/console','/console/../captain'])
  assert.equal(notificationUrl('admin',{title:'',body:'',url,order_id:ORDER,tag:'n'+ORDER}),centre,String(url));
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});let message;
 const send=createFcmSender({project_id:'p',client_email:'e@e',private_key:privateKey.export({type:'pkcs8',format:'pem'})},async(url,options)=>{
  if(url.includes('oauth2'))return Response.json({access_token:'token'});message=JSON.parse(options.body).message;return Response.json({name:'m'});});
 await send(phone('app'),{title:'NatureCare',body:'طلب قرار بانتظارك',tag:'console:decision',url:target,ttl:1800});
 assert.deepEqual(message,{token:'app',data:{title:'NatureCare',body:'طلب قرار بانتظارك',tag:'console:decision',binding_id:'b-app',app_scope:'admin',url:target},
  android:{priority:'HIGH',ttl:'1800s',restricted_package_name:'net.naturecare.delivery.admin'}});
 await send({...phone('his'),app_scope:'captain'},{title:'t',body:'b'});assert.equal(message.android.ttl,'86400s');
});
