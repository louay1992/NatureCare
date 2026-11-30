const { test } = require('node:test');
const assert = require('node:assert/strict');
const { generateKeyPairSync } = require('node:crypto');
test('a missing, malformed, or different Firebase project configuration cannot break existing Web Push',async()=>{
  const {parseFcmAccount}=await import('../supabase/functions/_shared/fcm.ts');
  assert.equal(parseFcmAccount(undefined),null); assert.equal(parseFcmAccount('{invalid'),null);
  assert.equal(parseFcmAccount(JSON.stringify({project_id:'wrong-project',client_email:'test@test',private_key:'BEGIN PRIVATE KEY'}),'expected-project'),null);
  assert.ok(parseFcmAccount(JSON.stringify({project_id:'expected-project',client_email:'test@test',private_key:'BEGIN PRIVATE KEY'}),'expected-project'));
  assert.equal(parseFcmAccount(JSON.stringify({project_id:'wrong-project',client_email:'test@test',private_key:'BEGIN PRIVATE KEY'})),null);
  assert.ok(parseFcmAccount(JSON.stringify({project_id:'naturecare-a7173',client_email:'test@test',private_key:'BEGIN PRIVATE KEY'})));
});

test('FCM uses an OAuth service-account signature and account-bound data-only messages', async () => {
  const { createFcmSender } = await import('../supabase/functions/_shared/fcm.ts');
  const { privateKey, publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const calls = [];
  const sender = createFcmSender({ project_id: 'test-project', client_email: 'sender@example.test', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }, async (url, options) => {
    calls.push({ url, options });
    return Response.json(url.includes('oauth2') ? { access_token: 'oauth-token', expires_in: 3600 } : { name: 'messages/test' });
  });
  const device = { fcm_token: 'device-token', binding_id: 'account-generation', app_scope: 'captain' };
  const result = await sender(device, { title: 'order', body: 'new order', url: 'https://evil.test/', order_id: '00000000-0000-0000-0000-000000000001' });
  assert.equal(result.ok, true);
  const jwt = calls[0].options.body.get('assertion'), [head, body, signature] = jwt.split('.');
  assert.equal(JSON.parse(Buffer.from(body, 'base64url')).iss, 'sender@example.test');
  assert.ok(require('node:crypto').verify('RSA-SHA256', Buffer.from(head + '.' + body), publicKey, Buffer.from(signature, 'base64url')));
  const message = JSON.parse(calls[1].options.body).message;
  assert.equal(message.notification, undefined); assert.equal(message.data.binding_id, 'account-generation');
  assert.equal(message.android.restricted_package_name, 'net.naturecare.delivery.captain'); assert.equal(message.android.priority, 'HIGH');
  assert.match(message.data.url, /^\/captain.html\?order=/);
  await sender(device, { title: 'second', body: '' }); assert.equal(calls.length, 3, 'OAuth token should be cached');
});
test('only a confirmed UNREGISTERED token is eligible for deletion', async () => {
  const { createFcmSender } = await import('../supabase/functions/_shared/fcm.ts');
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  let code = 'INVALID_ARGUMENT';
  const sender = createFcmSender({ project_id: 'test', client_email: 'test@test', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }, async url =>
    url.includes('oauth2') ? Response.json({ access_token: 'token' }) : Response.json({ error: { details: [{ errorCode: code }] } }, { status: 400 }));
  const device = { fcm_token: 'token', binding_id: 'binding', app_scope: 'admin' };
  assert.equal((await sender(device, { title: '', body: '' })).unregistered, false);
  code = 'SENDER_ID_MISMATCH';
  const mismatch = await sender(device, { title: '', body: '' });
  assert.equal(mismatch.error_code, 'SENDER_ID_MISMATCH');
  assert.equal(mismatch.unregistered, false, 'a sender configuration error must not delete a device');
  code = 'UNREGISTERED'; assert.equal((await sender(device, { title: '', body: '' })).unregistered, true);
});

test('FCM diagnostics expose known codes without echoing private response content', async () => {
  const { fcmErrorCode } = await import('../supabase/functions/_shared/fcm.ts');
  assert.equal(fcmErrorCode({error:{status:'PERMISSION_DENIED',message:'private-token'}}),'PERMISSION_DENIED');
  assert.equal(fcmErrorCode({error:{status:'private-token',details:[{errorCode:'private-token'}]}}),'UNSPECIFIED_ERROR');
  assert.equal(fcmErrorCode(null),'UNSPECIFIED_ERROR');
  assert.equal(fcmErrorCode({error:{status:'INVALID_ARGUMENT',details:[{errorCode:'SENDER_ID_MISMATCH'}]}}),'SENDER_ID_MISMATCH');
});
test('a marketer message goes only to the marketer package and shows lock-screen-safe text', async () => {
  const { createFcmSender, packageFor } = await import('../supabase/functions/_shared/fcm.ts');
  const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
  const calls = [];
  const sender = createFcmSender({ project_id: 'p', client_email: 'e@e', private_key: privateKey.export({ type: 'pkcs8', format: 'pem' }) }, async (url, options) => {
    calls.push(options); return Response.json(url.includes('oauth2') ? { access_token: 't' } : { name: 'messages/m' });
  });
  assert.equal(packageFor('captain'), 'net.naturecare.delivery.captain');
  await sender({ fcm_token: 'tok', binding_id: 'b1', app_scope: 'marketer' }, { title: 'تحديث طلبك رقم 12', body: 'قيد التوصيل', order_id: '00000000-0000-0000-0000-000000000009' });
  const m = JSON.parse(calls[1].body).message;
  assert.equal(m.android.restricted_package_name, 'net.naturecare.marketer');
  assert.deepEqual([m.android.notification.title, m.android.notification.body, m.android.notification.visibility], ['تحديث طلبك رقم 12', 'قيد التوصيل', 'PRIVATE']);
  assert.equal(m.data.binding_id, 'b1'); assert.match(m.data.url, /order=00000000-0000-0000-0000-000000000009/);
});


test('marketer pickup notification keeps the reference and falls back to the activity center',async()=>{
 const {notificationUrl}=await import('../supabase/functions/_shared/fcm.ts');
 const id='00112233-4455-4677-8899-aabbccddeeff';
 const url=new URL(notificationUrl('marketer',{pickup_id:id,title:'طلب قبض 12',body:'تم التسليم'}),'https://test.invalid');
 assert.equal(url.pathname,'/marketer.html');
 assert.equal(url.searchParams.get('pickup'),id);
 assert.equal(url.searchParams.get('notification'),'1');
 const generic=new URL(notificationUrl('marketer',{title:'تحديث',body:'متاح'}),'https://test.invalid');
 assert.equal(generic.searchParams.get('notification'),'1');
 assert.equal(generic.searchParams.has('order'),false);
});

test('preview backend restricts marketer notifications and live tracking to the preview Android package',async()=>{
 const {createFcmSender}=await import('../supabase/functions/_shared/fcm.ts');
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});let sent;
 const sender=createFcmSender({project_id:'p',client_email:'sender@example.test',private_key:privateKey.export({type:'pkcs8',format:'pem'})},async(url,options)=>{
  if(url.includes('oauth2'))return Response.json({access_token:'synthetic-token'});
  sent=JSON.parse(options.body).message;return Response.json({name:'synthetic-message'});
 },undefined,true);
 for(const live_tracking of [false,true]) {
  await sender({fcm_token:'synthetic-device',binding_id:'preview-binding',app_scope:'marketer',live_tracking},{title:'معاينة',body:'تحديث',tracking:{revision:1}});
  assert.equal(sent.android.restricted_package_name,'net.naturecare.marketer.preview');
  assert.equal(sent.data.binding_id,'preview-binding');
 }
 await sender({fcm_token:'synthetic-captain',binding_id:'captain-binding',app_scope:'captain'},{title:'طلب',body:'تحديث'});
 assert.equal(sent.android.restricted_package_name,'net.naturecare.delivery.captain');
});

test('capable marketer receives an account-bound versioned snapshot without automatic duplicate notification',async()=>{
 const {createFcmSender}=await import('../supabase/functions/_shared/fcm.ts');
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048}); let sent;
 const sender=createFcmSender({project_id:'p',client_email:'e@e',private_key:privateKey.export({type:'pkcs8',format:'pem'})},async(url,options)=>{
  if(url.includes('oauth2'))return Response.json({access_token:'token'});
  sent=JSON.parse(options.body).message;return Response.json({name:'m'});
 });
 const tracking={id:'00112233-4455-4677-8899-aabbccddeeff',status:'delivered',revision:8,profit:20};
 await sender({fcm_token:'tok',binding_id:'b2',app_scope:'marketer',live_tracking:true},{title:'طلب 42',body:'تم التسليم',tracking});
 assert.equal(sent.notification,undefined);assert.equal(sent.android.notification,undefined);
 assert.equal(sent.data.binding_id,'b2');assert.equal(sent.data.kind,'order_tracking');
 assert.deepEqual(JSON.parse(sent.data.tracking),tracking);assert.equal(sent.android.ttl,'3600s');
});

test('free-form tracking notes are stripped per installation unless explicitly opted in',async()=>{
 const {createFcmSender}=await import('../supabase/functions/_shared/fcm.ts');
 const {privateKey}=generateKeyPairSync('rsa',{modulusLength:2048});let sent;
 const sender=createFcmSender({project_id:'p',client_email:'e@e',private_key:privateKey.export({type:'pkcs8',format:'pem'})},async(url,options)=>{
  if(url.includes('oauth2'))return Response.json({access_token:'token'});
  sent=JSON.parse(options.body).message;return Response.json({name:'m'});
 });
 const tracking={status:'other',status_note:'يرجى الاتصال لتحديد موعد جديد',revision:3};
 for(const allowed of [undefined,false,true]) {
  await sender({fcm_token:'tok',binding_id:'b',app_scope:'marketer',live_tracking:true,live_tracking_notes:allowed},{title:'طلب',body:'ملاحظة',tracking});
  assert.equal(JSON.parse(sent.data.tracking).status_note,allowed===true?tracking.status_note:undefined);
 }
 assert.equal(tracking.status_note,'يرجى الاتصال لتحديد موعد جديد','sender does not mutate shared payload between installations');
});
