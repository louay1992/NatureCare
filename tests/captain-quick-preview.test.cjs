const {test}=require('node:test');
const assert=require('node:assert/strict');
function config(env){const file=require.resolve('../apps/captain/app.config.js');const old={};for(const key of ['CAPTAIN_QUICK_PREVIEW','CAPTAIN_PREVIEW','NATURECARE_SHARED_PREVIEW','EXPO_PUBLIC_SOURCE_COMMIT']){old[key]=process.env[key];delete process.env[key];}Object.assign(process.env,env);delete require.cache[file];try{return require(file).expo;}finally{for(const key in old){if(old[key]===undefined)delete process.env[key];else process.env[key]=old[key];}delete require.cache[file];}}
test('captain quick preview has its own package, backend, project and channel; Firebase is deferred',()=>{
 const p=config({CAPTAIN_QUICK_PREVIEW:'1',CAPTAIN_PREVIEW:'1'});
 assert.equal(p.android.package,'net.naturecare.delivery.captain.preview');assert.equal(p.ios.bundleIdentifier,p.android.package);
 assert.equal(p.extra.delivery.supabaseUrl,'https://hhlxiiflagorbnodmhed.supabase.co');assert.match(p.extra.delivery.supabaseAnonKey,/^sb_publishable_/);
 assert.equal(p.extra.delivery.firebaseConfigured,false);assert.equal(p.android.googleServicesFile,undefined);
 assert.equal(p.extra.eas.projectId,'1e881b16-eab1-4f47-953a-2445d24a176f');
 assert.equal(p.updates.url,'https://u.expo.dev/'+p.extra.eas.projectId);assert.equal(p.updates.requestHeaders['expo-channel-name'],'captain-preview');assert.equal(p.updates.checkAutomatically,'NEVER');
 assert.equal(p.android.versionCode,35092);assert.equal(p.version,'3.5.92');assert.equal(p.scheme,'naturecare-captain-preview');
 assert.equal(p.updates.codeSigningCertificate,'./certs/preview-ota.pem');
 assert.deepEqual(p.updates.codeSigningMetadata,{keyid:'captain-preview-20261201',alg:'rsa-v1_5-sha256'});
 assert.ok(!p.android.intentFilters[0].data.some(d=>d.host==='applications.nature-care.net'));
});
test('JavaScript provenance does not alter the preview native configuration or its fingerprint inputs',()=>{
 const a=config({CAPTAIN_QUICK_PREVIEW:'1',EXPO_PUBLIC_SOURCE_COMMIT:'a'.repeat(40)});
 const b=config({CAPTAIN_QUICK_PREVIEW:'1',EXPO_PUBLIC_SOURCE_COMMIT:'b'.repeat(40)});
 assert.deepEqual(a,b);assert.deepEqual(a.runtimeVersion,{policy:'fingerprint'});
});
test('official identity, native version and update behavior retain their existing defaults',()=>{
 const p=config({});assert.equal(p.android.package,'net.naturecare.delivery.captain');assert.equal(p.android.versionCode,35005);assert.equal(p.version,'3.5.5');assert.equal(p.extra.delivery.quickPreview,undefined);assert.equal(p.extra.eas,undefined);assert.equal(p.updates.enabled,false);
});
