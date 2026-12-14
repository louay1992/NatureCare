const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const shell = fs.readFileSync("apps/marketer/src/live/Shell.tsx","utf8");
const body = shell.slice(shell.indexOf("async function confirm()"), shell.indexOf("const confirmPending ="));
for (const wallet of [false,true]) test("checkout waits for the server ID, not history, wallet="+wallet, async()=>{
 const events=[], sent=Promise.withResolvers(), history=Promise.withResolvers();
 const submit=vm.runInNewContext(body+";confirm",{
  sales:{send:()=>sent.promise,fromBalance:wallet}, protection:{locks:{}}, locked:{current:false}, mounted:{current:true},
  run:task=>task(),setLayers:()=>{},setTab:()=>{},setConfirmationWallet:w=>events.push(w),
  setConfirmationId:id=>events.push(id),refresh:()=>history.promise
 });
 const work=submit();assert.deepEqual(events,[]);sent.resolve("confirmed");
 await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(events,[wallet,"confirmed"]);
 history.reject(Error("slow connection"));await work;
 assert.deepEqual(events,[wallet,"confirmed"]);
});
