const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const {stripTypeScriptTypes}=require("node:module");
test("passive account reads share one request, post-write refresh supersedes a slow response",async()=>{
 const source=fs.readFileSync("apps/marketer/src/live/Shell.tsx","utf8");
 const code=source.slice(source.indexOf("const refreshActivity ="),source.indexOf("  useEffect(",source.indexOf("const refreshActivity =")));
 const calls=[],values=[],loading=[];
 const read=vm.runInNewContext(stripTypeScriptTypes(code)+";refreshActivity",{
  useCallback:f=>f,activityFlight:{current:null},mounted:{current:true},setActivityLoading:x=>loading.push(x),setActivityError(){},
  setActivity:v=>values.push(v),loadActivity:()=>{const p=Promise.withResolvers();calls.push(p);return p.promise;}
 });
 const a=read(true);assert.equal(a,read(true));assert.equal(calls.length,1);
 const b=read();assert.equal(calls.length,2);
 calls[1].resolve("read");await b;calls[0].resolve("unread");await a;
 assert.deepEqual(values,["read"]);assert.deepEqual(loading,[true,true,false]);
});
