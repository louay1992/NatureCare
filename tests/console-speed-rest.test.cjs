// What console-speed.js does when storage, the library or the control is not there, and that the library is the published file.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const root=path.join(__dirname,'..');
const load=()=>import('../console-speed.js');
const element=(tag,attributes={},parent=null)=>{
 const e={tagName:tag.toUpperCase(),classList:(attributes.class||'').split(' ').filter(Boolean),getAttribute:name=>attributes[name]??null};
 e.closest=()=>tag==='span'?parent:e;return e;
};
const shelf=(kept={})=>({getItem:key=>kept[key]??null,setItem:(key,value)=>{kept[key]=String(value);}});

test('storage that is full, closed or holds something else never stops the console',async()=>{
 const {keepSlow,slowest}=await load();
 const closed={getItem(){throw Error('closed');},setItem(){throw Error('full');}};
 assert.doesNotThrow(()=>keepSlow({route:'orders',control:'button order',ms:900},{storage:closed}));
 assert.deepEqual(slowest({storage:closed}),[]);
 for(const odd of ['','{','7','{"a":1}','[null,3,{"route":"orders"},{"route":"<b>","control":"x","ms":"9","day":1}]'])assert.deepEqual(slowest({storage:shelf({'naturecare-console-slowest':odd})}),[],odd);
});

test('a slow answer is written under the section and the control of its press, though both are gone by then',async()=>{
 const {watchSpeed,slowest}=await load(),storage=shelf(),listeners={};let told,options,route='orders';
 const target={addEventListener:(name,run,how)=>{listeners[name]=run;assert.deepEqual(how,{capture:true,passive:true});}};
 await watchSpeed({route:()=>route,storage,target,load:async()=>({onINP:(run,o)=>{told=run;options=o;}})});
 assert.equal(options.reportAllChanges,true);
 listeners.pointerdown({timeStamp:1000,target:element('button',{'data-action':'order'})});
 route='products';
 listeners.keydown({timeStamp:5000,target:element('input',{name:'search'})});
 told({entries:[{startTime:1000.2,duration:480,target:null},{startTime:1090,duration:344,target:null}]});
 assert.deepEqual(slowest({storage}).map(({route,control,ms})=>[route,control,ms]),[['orders','button order',480]]);
 told({entries:[{startTime:5000,duration:264}]});told({entries:[]});told({});
 assert.deepEqual(slowest({storage}).map(({route,control})=>[route,control]),[['orders','button order'],['products','input search']]);
 await assert.doesNotReject(watchSpeed({route:()=>'',storage,target,load:async()=>{throw Error('offline');}}),'without the file nothing is measured, and nothing else changes');
});

test('the library is the published file, whole, with its licence',()=>{
 const about=JSON.parse(fs.readFileSync(path.join(root,'vendor/web-vitals-version.json'),'utf8')),file=fs.readFileSync(path.join(root,'vendor/web-vitals.js'));
 assert.deepEqual([about.package,about.version,about.license],['web-vitals','6.2.3','Apache-2.0']);
 assert.equal('sha256-'+crypto.createHash('sha256').update(file).digest('base64'),about.integrity);
 assert.match(fs.readFileSync(path.join(root,'vendor/WEB-VITALS-LICENSE.txt'),'utf8'),/Apache License\s+Version 2\.0/);
 const build=fs.readFileSync(path.join(root,'scripts/build-web.cjs'),'utf8');
 for(const name of ['vendor/web-vitals.js','vendor/WEB-VITALS-LICENSE.txt','vendor/web-vitals-version.json','console-speed.js'])assert.ok(build.includes(`'${name}'`),name);
});
