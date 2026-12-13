const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict'),test=require('node:test');
const {stripTypeScriptTypes}=require('node:module');
for (const file of ['apps/captain/src/services/api.ts','captain-app.js']) {
 const source=fs.readFileSync(file,'utf8').match(/async function paymentHistory[\s\S]*?\n}/)[0];
 for (const fail of [false,true]) test(file+' handles tied timestamps and late errors '+fail,async()=>{
  const data=Array.from({length:1201},(_,i)=>({id:String(1201-i).padStart(6,'0'),amount:i,created_at:'2026-12-01T10:00:00.123456+00:00'}));
  const client={from(){
   let id='999999',limit;
   return {select(){return this},eq(){return this},order(){return this},limit(n){limit=n;return this},
    or(cursor){id=cursor.match(/id.lt.(\d+)\)/)[1];assert.ok(cursor.includes('.123456+00:00'));return this},
    then(resolve){resolve(fail&&id!=='999999'?{error:Error('offline')}:{data:data.filter(x=>x.id<id).slice(0,limit)})}};
  }};
  const result=await vm.runInNewContext(stripTypeScriptTypes(source)+';paymentHistory("me")',{client,sb:client});
  if(fail){assert.ok(result.error);assert.equal(result.data,undefined)}
  else assert.deepEqual(Array.from(result.data),data);
 });
}
