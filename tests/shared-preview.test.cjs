const {test}=require('node:test');
const assert=require('node:assert/strict');
const {loadPreview,validatePreview,PREVIEW_ORIGIN}=require('../scripts/shared-preview-config.cjs');
test('shared preview rejects production backend, origin, missing or privileged keys',()=>{
 const good=loadPreview();
 for(const override of [{supabaseUrl:'https://kppfaheorfkpifihjcpw.supabase.co'},{projectRef:'kppfaheorfkpifihjcpw'},{appOrigin:'https://dashboard.nature-care.net'},{supabaseAnonKey:'sb_secret_test'},{supabaseAnonKey:''}])assert.throws(()=>validatePreview({...good,...override}));
 assert.equal(good.preview,true);assert.match(good.sessionNamespace,/hhlxiiflagorbnodmhed/);
});
test('captain web preview config is isolated and official config retains its defaults',()=>{
 const file=require.resolve('../apps/captain/app.config.js');
 const original=process.env.NATURECARE_SHARED_PREVIEW;
 try{
  process.env.NATURECARE_SHARED_PREVIEW='1';delete require.cache[file];const p=require(file).expo;
  assert.equal(p.extra.delivery.supabaseUrl,loadPreview().supabaseUrl);assert.equal(p.extra.delivery.preview,true);
  assert.equal(p.android.package,'net.naturecare.delivery.captain.preview');assert.equal(p.updates.enabled,false);assert.equal(p.experiments.baseUrl,'/captain');
  delete process.env.NATURECARE_SHARED_PREVIEW;delete require.cache[file];const live=require(file).expo;
  assert.equal(live.android.package,'net.naturecare.delivery.captain');assert.equal(live.extra.delivery.preview,false);assert.equal(live.experiments.baseUrl,undefined);
 }finally{if(original===undefined)delete process.env.NATURECARE_SHARED_PREVIEW;else process.env.NATURECARE_SHARED_PREVIEW=original;delete require.cache[file];}
});
test('edge preview identity selects preview origin independently of production environment defaults',async()=>{
 const {runtimeSettings,PREVIEW_BACKEND}=await import('../supabase/functions/_shared/runtime-settings.ts');
 const settings=o=>runtimeSettings({get:name=>o[name]});
 const previewConsole='https://naturecare-preview-console.netlify.app';
 assert.deepEqual(settings({SUPABASE_URL:PREVIEW_BACKEND,APP_ORIGIN:'https://dashboard.nature-care.net'}),{preview:true,appOrigin:previewConsole});
 assert.deepEqual(settings({SUPABASE_URL:'https://kppfaheorfkpifihjcpw.supabase.co',APP_ORIGIN:'https://dashboard.nature-care.net'}),{preview:false,appOrigin:'https://dashboard.nature-care.net'});
 const {businessRequestOrigin}=await import('../supabase/functions/_shared/app-origins.ts');
 assert.equal(businessRequestOrigin('https://dashboard.nature-care.net',previewConsole),null);
});
test('FCM preview delivery restricts messages to independent preview packages',async()=>{
 const {createFcmSender,packageFor}=await import('../supabase/functions/_shared/fcm.ts');
 const {privateKey}=require('node:crypto').generateKeyPairSync('rsa',{modulusLength:2048});
 const sent=[];
 const sender=createFcmSender({project_id:'test',client_email:'test@example.test',private_key:privateKey.export({type:'pkcs8',format:'pem'})},async(url,options)=>{if(url.includes('oauth2'))return Response.json({access_token:'test'});sent.push(JSON.parse(options.body).message);return Response.json({name:'test'});},PREVIEW_ORIGIN,true);
 for(const scope of ['marketer','captain','admin']){
  await sender({app_scope:scope,binding_id:'test',fcm_token:'synthetic-token'},{title:'test',body:'test'});
  assert.equal(sent.at(-1).android.restricted_package_name,packageFor(scope)+'.preview');
 }
});
test('preview functions accept the preview console that calls them, and refuse the retired shared preview site',async()=>{
 const {runtimeSettings,PREVIEW_BACKEND}=await import('../supabase/functions/_shared/runtime-settings.ts');
 const {businessRequestOrigin}=await import('../supabase/functions/_shared/app-origins.ts');
 const console='https://naturecare-preview-console.netlify.app';
 const previewOrigin=runtimeSettings({get:name=>({SUPABASE_URL:PREVIEW_BACKEND})[name]}).appOrigin;
 assert.equal(previewOrigin,console);
 assert.equal(businessRequestOrigin(console,previewOrigin),console);
 assert.equal(businessRequestOrigin('https://naturecare-quick-preview.louay-darweesh.chatgpt.site',previewOrigin),null);
});
