const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const {stripTypeScriptTypes}=require("node:module");
test("initial poll spreads a synchronized start without accelerating recurring polls",()=>{
 const src=fs.readFileSync("packages/naturecare-ui/src/staggeredPoll.ts","utf8").replace("export function","function");
 const first=[],periods=[],cleared=[];
 const start=vm.runInNewContext(stripTypeScriptTypes(src)+";staggeredPoll",{
   Math:{floor:Math.floor,random:()=>first.length/2000},
   setTimeout:(f,n)=>{first.push(n);f();return 1},setInterval:(_,n)=>{periods.push(n);return 2},
   clearInterval:n=>cleared.push(n),clearTimeout:n=>cleared.push(n)
 });
 for(let i=0;i<2000;i++)start(()=>{},30000)();
 assert.ok(Math.max(...first)<=30000&&Math.min(...first)>=24000);
 assert.equal(periods.length,2000);assert.ok(periods.every(x=>x===30000));assert.equal(cleared.length,4000);
 assert.equal(new Set(first.map(x=>Math.ceil(x/1000))).size,6);
});
