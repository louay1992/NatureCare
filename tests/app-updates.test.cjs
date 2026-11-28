const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const {createHash}=require('node:crypto');
const context=vm.createContext({URL,module:{exports:{}}});vm.runInContext(fs.readFileSync('app-updates.js','utf8'),context);const updates=context.module.exports;
// A release manifest in the published format, built here so the test owns its fixture.
function generated(version='1.4.0',versionCode=7,notes='تحسين التحديثات'){
 const apps={};
 for(const role of ['admin','captain']){
  const label=role==='admin'?'Admin':'Captain',bytes=Buffer.from('signed fixture '+label);
  apps[role]={packageName:'net.naturecare.delivery.'+role,versionCode,versionName:version,minSdk:23,size:bytes.length,
   sha256:createHash('sha256').update(bytes).digest('hex'),
   url:'https://github.com/louay1992/NatureCare/releases/download/android-v'+version+'/Delivery-'+label+'-'+version+'.apk',notes};
 }
 return {schema:1,sourceCommit:'a'.repeat(40),generatedAt:new Date().toISOString(),apps};
}
test('published metadata identifies both APKs, their exact hashes and the reviewed source',()=>{
 const manifest=generated();for(const role of ['admin','captain']){const item=updates.release(manifest,role);assert.ok(item);assert.equal(item.packageName,'net.naturecare.delivery.'+role);assert.match(item.sha256,/^[a-f0-9]{64}$/);assert.equal(item.versionCode,7);}
 assert.equal(manifest.sourceCommit,'a'.repeat(40));assert.notEqual(manifest.apps.admin.sha256,manifest.apps.captain.sha256);
 assert.equal(updates.newer('1.4.0','1.3.0'),true);assert.equal(updates.newer('1.4.0','1.4.0'),false);assert.equal(updates.newer('1.4.0','1.5.0'),false);assert.equal(updates.newer('1.10.0','1.9.0'),true);
});
test('the legacy offer rejects another application, untrusted URLs and invalid release data',()=>{
 const manifest=generated();for(const url of ['javascript:alert(1)','https://github.com.evil.example/update.apk','https://github.com/another/repo/releases/download/v1/Delivery-Admin-1.4.0.apk',manifest.apps.captain.url,manifest.apps.admin.url+'?redirect=evil']){
  const input=structuredClone(manifest);input.apps.admin.url=url;assert.equal(updates.release(input,'admin'),null);
 }
 for(const [key,value] of [['sha256','bad'],['versionCode',-1],['size',101*1024*1024],['versionName','1.4.0.1'],['packageName','net.naturecare.delivery.captain']]){const input=structuredClone(manifest);input.apps.admin[key]=value;assert.equal(updates.release(input,'admin'),null);}
 assert.equal(updates.release({...manifest,schema:2},'admin'),null);
});
test('the first NatureCare release uses version 1.0 and upgrades to later versions',()=>{
 const manifest=generated('1.0',1,'الإصدار الأول');
 assert.equal(updates.release(manifest,'admin').versionName,'1.0');
 assert.equal(updates.newer('1.0.0','1.0'),false);
 assert.equal(updates.newer('1.0.1','1.0'),true);
});
