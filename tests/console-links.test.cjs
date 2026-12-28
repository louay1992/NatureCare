// The address of an open record (console-links.js): what it says, and what is read back from one that is typed, cut or old.
const assert=require('node:assert/strict'),{test}=require('node:test');
const links=import('../console-links.js'),ID='00000000-0000-4000-8000-000000000160';

test('a record is named by its section and its own id, and read back the same',async()=>{
 const {recordHash,readAddress}=await links;
 for(const [record,hash] of [[{kind:'order',id:ID},'#orders/'+ID],[{kind:'product',id:ID},'#catalogue/'+ID],[{kind:'team',id:ID},'#teams/'+ID],
  [{kind:'followup',id:ID},'#followups/'+ID],[{kind:'transfer',id:ID},'#transfers/'+ID],[{kind:'person',role:'captain',id:ID},'#staff/captain/'+ID]]){
  assert.equal(recordHash(record),hash);assert.deepEqual(readAddress(hash),{route:hash.slice(1).split('/')[0],record,cut:false});
 }
});

test('nothing but an id goes into an address',async()=>{
 const {recordHash}=await links;
 for(const record of [null,{kind:'offer',id:ID},{kind:'order'},{kind:'order',id:null},{kind:'order',id:'زبونة الشام'},{kind:'order',id:'0933 111 222'},{kind:'person',id:ID},{kind:'person',role:'',id:ID}])
  assert.equal(recordHash(record),'',JSON.stringify(record));
});

test('an address of a section alone, an old one, or one that was cut names no record',async()=>{
 const {readAddress}=await links;
 for(const [hash,route,cut] of [['',"",false],['#orders','orders',false],['#nothing','nothing',false],['#orders/','orders',true],['#orders/a b','orders',true],
  ['#orders/'+ID+'/more','orders',true],['#staff/'+ID,'staff',true],['#finance/'+ID,'finance',true]])
  assert.deepEqual(readAddress(hash),{route,record:null,cut},hash);
});
