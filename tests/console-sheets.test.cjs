// The movement of a phone sheet without a page (console-sheets.js): the spring, the give upwards, the speed and where it ends.
// ROOT=<repo> node --test console-sheets.test.cjs
const test=require('node:test'),assert=require('node:assert/strict'),path=require('node:path'),{pathToFileURL}=require('node:url');
const load=()=>import(pathToFileURL(path.join(process.env.ROOT||path.join(__dirname,'..'),'console-sheets.js')).href);
test('a slow long pull goes home, a short quick one closes',async()=>{
 const {leaves}=await load();assert.equal(leaves(200,0,600),false);assert.equal(leaves(100,2200,600),true);assert.equal(leaves(500,-3000,600),false);
});
test('it gives way upwards less and less',async()=>{
 const {resist}=await load();const at=[50,100,200,400].map(y=>-resist(-y,600));
 assert.ok(at.every((y,i)=>y>(at[i-1]||0)&&y<[50,100,200,400][i]*.2),String(at));assert.ok(at[3]-at[2]<at[1]*2);
});
