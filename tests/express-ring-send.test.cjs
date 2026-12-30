// A fast order rings (20261231113000_express_ring.sql), the functions' part. send-push: a phone that rings gets a message of its
// own that lives as long as the offer, his other phones and browsers the ordinary notice, and nobody gets it once it is over.
// native-device: the answer of a ringing phone, with the secret of the device and without a session of the app.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');

const CAPTAIN='10112233-4455-4677-8899-aabbccddeeff',ORDER='20112233-4455-4677-8899-aabbccddeeff',PHONE='30112233-4455-4677-8899-aabbccddeeff';
const phone=(name,installation_id='i-'+name)=>({installation_id,fcm_token:name,binding_id:'b-'+name,app_scope:'captain'});
const browser=name=>({id:'id-'+name,endpoint:'https://fcm.googleapis.com/fcm/send/'+name,p256dh:'p-'+name,auth:'a-'+name});
const offer={kind:'express_offer',admins:false,captain_id:CAPTAIN,title:'⚡ Express · طلب مستعجل #42',body:'بانتظار قبولك',tag:'notification:n1',order_id:ORDER,url:'/captain.html?order='+ORDER,icon:'/icons/captain-192.png'};
const reach=(devices,left=59500)=>({now:1000000,until:1000000+left,start:1120000,number:42,area:'المزة',base:7,fee:14,factor:2,near:3,active:6,devices});
const RING={kind:'express_ring',order_id:ORDER,now:'1000000',until:'1059500',start:'1120000',number:'42',area:'المزة',base:'7',fee:'14',factor:'2',near:'3',active:'6'};

// The function as it is deployed, with what it imports from outside handed in: no network and no credentials.
async function handler({rpc,native=()=>({ok:true}),fcm=true}){
 const source=fs.readFileSync(path.join(__dirname,'../supabase/functions/send-push/index.ts'),'utf8');
 const code=require('node:module').stripTypeScriptTypes(source.replace(/^import .+$/gm,''));
 const [{deliverWebPush},ring]=await Promise.all([import('../supabase/functions/_shared/web-push-delivery.ts'),import('../supabase/functions/_shared/express-ring.ts')]);
 const log={rpc:[],web:[],native:[],removed:[]};let serve;
 const db={rpc:async(name,args)=>{log.rpc.push([name,{...args}]);return rpc(name,args);},
  from:table=>{
   if(table==='push_config')return {select:()=>({data:['vapid_public','vapid_private','push_secret'].map(key=>({key,value:'local'}))})};
   const filters={};const query={delete:()=>query,eq:(key,value)=>{filters[key]=value;return query;},then:resolve=>{log.removed.push([table,{...filters}]);resolve({error:null});}};
   return query;
  }};
 require('node:vm').runInNewContext(code,{Response,Request,console:{warn(){}},Deno:{env:{get:()=>'local'}},fetch:()=>assert.fail('no other request'),createClient:()=>db,runtimeSettings:()=>({}),
  parseFcmAccount:()=>fcm?{}:null,vapidSubject:()=>'local',createFcmSender:()=>async(device,payload)=>{log.native.push([device.fcm_token,JSON.parse(JSON.stringify(payload))]);return native(device,payload);},
  webpush:{generateRequestDetails:(target,body,options)=>({headers:{},body:JSON.stringify({message:body,ttl:options.TTL})})},
  deliverWebPush:(endpoint,build)=>deliverWebPush(endpoint,build,async(url,request)=>{log.web.push({to:url.split('/').at(-1),...JSON.parse(request.body)});return new Response(null,{status:201});}),
  ...ring,serveWithDiagnostics:(name,fn)=>{serve=fn;}});
 const push=async body=>{const response=await serve(new Request('https://test.invalid',{method:'POST',headers:{'x-push-secret':'local'},body:JSON.stringify(body)}));return {status:response.status,body:await response.json()};};
 return {push,log};
}
const world=(devices,answer=reach([phone('rings')]))=>name=>({error:null,data:name==='express_ring_reach'?answer:name==='web_push_targets'?[browser('web')]:devices});

test('ring | a phone that rings gets the offer with its end, the others the ordinary notice for as long as it lives',async()=>{
 const {push,log}=await handler({rpc:world([phone('older'),phone('rings')])});
 const answer=await push(offer);
 assert.equal(answer.status,200);
 assert.deepEqual([answer.body.ring_sent,answer.body.fcm_sent,answer.body.sent],[1,1,1]);
 assert.deepEqual(log.rpc,[['express_ring_reach',{p_order:ORDER,p_captain:CAPTAIN}],['web_push_targets',{p_admins:false,p_captain:CAPTAIN}],['native_push_targets',{p_admins:false,p_captain:CAPTAIN}]]);
 assert.deepEqual(log.native,[['rings',{title:'',body:'',data:RING,collapse:'offer-'+ORDER,ttl:60}],
  ['older',{title:offer.title,body:offer.body,tag:offer.tag,url:offer.url,order_id:ORDER,ttl:60}]],'one message for each phone');
 assert.deepEqual(log.web,[{to:'web',ttl:60,message:JSON.stringify({title:offer.title,body:offer.body,tag:offer.tag,url:offer.url,icon:offer.icon})}]);
 assert.ok(!JSON.stringify(log.native[0]).includes(offer.title));
});

test('ring | nobody is told of an offer that is over, and a last second is still a second',async()=>{
 const closed=await handler({rpc:world([phone('older')],null)});
 const answer=await closed.push(offer);
 assert.deepEqual([answer.status,answer.body.closed,closed.log.native,closed.log.web,closed.log.rpc.length],[200,true,[],[],1]);
 const last=await handler({rpc:world([],reach([phone('rings')],0))});await last.push(offer);
 assert.equal(last.log.native[0][1].ttl,1,'a time of zero would mean a message that is dropped');
 for(const change of [{order_id:undefined},{order_id:'x'},{captain_id:null}])assert.equal((await last.push({...offer,...change})).status,400);
});

test('ring | a ring that Firebase refuses, or a database that cannot answer, leaves the ordinary notice',async()=>{
 const refused=await handler({rpc:world([phone('rings'),phone('gone')],reach([phone('rings'),phone('gone')])),native:(device,payload)=>!payload.data?{ok:true}:device.fcm_token==='gone'?{ok:false,unregistered:true}:{ok:false}});
 const answer=(await refused.push(offer)).body;
 assert.deepEqual([answer.ring_sent,answer.ring_failed,answer.ring_removed,answer.fcm_sent],[0,1,1,1]);
 assert.deepEqual(refused.log.native.filter(([,payload])=>!payload.data).map(([to])=>to),['rings'],'not to the registration that ended');
 assert.deepEqual(refused.log.removed,[['native_push_devices',{installation_id:'i-gone',fcm_token:'gone',binding_id:'b-gone'}]]);
 const broken=await handler({rpc:world([],reach([phone('rings')])),native:()=>{throw new Error('FCM_AUTH_FAILED');}});
 assert.equal((await broken.push(offer)).body.ring_failed,1);
 const unknown=await handler({rpc:name=>name==='express_ring_reach'?{data:null,error:{code:'57014'}}:world([phone('rings')])(name)});
 assert.deepEqual([(await unknown.push(offer)).body.fcm_sent,unknown.log.native[0][1].ttl,unknown.log.web[0].ttl],[1,undefined,86400],'as it was before');
 const unset=await handler({rpc:world([phone('rings')]),fcm:false});
 assert.deepEqual((({sent,ring_sent,native_error})=>[sent,ring_sent,native_error])((await unset.push(offer)).body),[1,0,'FCM_NOT_CONFIGURED']);
});

test('ring | the end of an offer goes to the phones that ring but the one that answered, and to nobody else',async()=>{
 const end={kind:'express_offer_end',order_id:ORDER,captain_id:CAPTAIN,until:1059500,why:'accepted',except:PHONE};
 const {push,log}=await handler({rpc:()=>({data:[phone('second'),phone('lost')],error:null}),native:device=>device.fcm_token==='lost'?{ok:false,unregistered:true}:{ok:true}});
 const answer=await push(end);
 assert.deepEqual([answer.status,answer.body.ring_sent,answer.body.ring_removed],[200,1,1]);
 assert.deepEqual(log.rpc,[['express_ring_devices',{p_captain:CAPTAIN,p_except:PHONE}]]);
 assert.deepEqual(log.native[0],['second',{title:'',body:'',data:{kind:'express_ring_end',order_id:ORDER,until:'1059500',why:'accepted'},collapse:'offer-'+ORDER,ttl:600}],
  'in the place of an offer that did not reach the phone yet');
 assert.deepEqual(log.web,[]);
 assert.equal((await push({...end,why:'withdrawn',except:null})).status,200);
 for(const change of [{order_id:'x'},{captain_id:undefined},{until:'soon'},{until:1.5},{why:'other'},{except:'x'}])assert.equal((await push({...end,...change})).status,400,JSON.stringify(change));
 const older=await handler({rpc:()=>({data:null,error:{code:'PGRST202'}})});
 assert.equal((await older.push(end)).body.native_error,'NATIVE_MIGRATION_REQUIRED');
 const unset=await handler({rpc:()=>assert.fail('nobody is looked up'),fcm:false});
 assert.equal((await unset.push(end)).body.native_error,'FCM_NOT_CONFIGURED');
});

test('ring | the message for Firebase holds the fields of the offer, the binding of the phone, and no notice',async()=>{
 const {generateKeyPairSync}=require('node:crypto'),{createFcmSender}=await import('../supabase/functions/_shared/fcm.ts');
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});let message;
 const http=async(url,options)=>{if(url.includes('oauth2'))return Response.json({access_token:'token'});message=JSON.parse(options.body).message;return Response.json({name:'m'});};
 const account={project_id:'p',client_email:'e@e',private_key:privateKey.export({type:'pkcs8',format:'pem'})};
 await createFcmSender(account,http)(phone('his'),{title:'',body:'',data:{...RING,binding_id:'another',app_scope:'admin'},collapse:'offer-'+ORDER,ttl:60});
 assert.deepEqual(message,{token:'his',data:{...RING,binding_id:'b-his',app_scope:'captain'},
  android:{priority:'HIGH',ttl:'60s',collapse_key:'offer-'+ORDER,restricted_package_name:'net.naturecare.delivery.captain'}});
 await createFcmSender(account,http,undefined,true)(phone('his'),{title:'',body:'',data:RING,collapse:'c',ttl:5});
 assert.equal(message.android.restricted_package_name,'net.naturecare.delivery.captain.preview');
});

const SECRET='a'.repeat(64),HASH=require('node:crypto').createHash('sha256').update(SECRET).digest('hex'),BINDING='40112233-4455-4677-8899-aabbccddeeff';
const said={installation_id:PHONE,secret:SECRET,app_scope:'captain',action:'offer_accept',binding_id:BINDING,order_id:ORDER,until:1059500};
async function device(answer){
 const {nativeDeviceHandler}=await import('../supabase/functions/_shared/native-device.ts');const asked=[];
 const handle=nativeDeviceHandler({configured:false,authenticate:()=>assert.fail('no session of the app is asked for'),action:()=>assert.fail('the device itself is not changed'),send(){},
  answer:async params=>{asked.push(params);return answer(params);}});
 const post=async(change,headers={})=>{const response=await handle(new Request('https://api.example',{method:'POST',headers,body:JSON.stringify({...said,...change})}));return {status:response.status,body:await response.json()};};
 return {post,asked};
}
test('ring | a phone answers with its own secret, and hears how the offer stands',async()=>{
 const stands={state:'accepted',now:1001000,until:1059500,start:1120000,number:42};
 const {post,asked}=await device(()=>({data:stands,error:null}));
 assert.deepEqual(await post({}),{status:200,body:{ok:true,...stands}});
 assert.deepEqual(asked,[{p_installation:PHONE,p_secret_hash:HASH,p_binding:BINDING,p_order:ORDER,p_until:1059500,p_action:'accept'}]);
 for(const [action,p_action] of [['offer_ring','ring'],['offer_decline','decline']]){assert.equal((await post({action})).status,200);assert.equal(asked.at(-1).p_action,p_action);}
 const count=asked.length;
 for(const change of [{app_scope:'marketer'},{app_scope:'admin'},{action:'offer_arrive'},{action:'constructor'},{binding_id:undefined},{binding_id:'x'},{order_id:'x'},{until:undefined},{until:'1059500'},{until:-1},{until:1.5},{secret:'short'}])
  assert.equal((await post(change)).status,400,JSON.stringify(change));
 assert.equal((await post({},{origin:'https://evil.example'})).status,403);
 assert.equal(asked.length,count);
});

test('ring | what was refused, what was not recorded and what is not known are three answers',async()=>{
 const refused=await device(()=>({data:{state:'refused'},error:null}));
 assert.deepEqual(await refused.post({}).then(({status,body})=>[status,body.state,body.ok]),[403,'refused',undefined]);
 const failed=await device(()=>({data:null,error:{code:'P0001',message:'انتهت المهلة'}}));
 assert.deepEqual(await failed.post({}).then(({status,body})=>[status,body.state]),[409,'failed'],'the database took all of it back');
 assert.ok(!JSON.stringify((await failed.post({})).body).includes('انتهت المهلة'));
 const lost=await device(()=>({data:null,error:{message:'TypeError: fetch failed',code:''}}));
 assert.equal((await lost.post({})).status,503,'the database may have recorded it');
 const thrown=await device(()=>{throw new Error('x');});
 assert.equal((await thrown.post({})).status,503);
});
