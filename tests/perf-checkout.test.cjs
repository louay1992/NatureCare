const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
const shell = fs.readFileSync("apps/marketer/src/live/Shell.tsx","utf8");
const body = require("node:module").stripTypeScriptTypes(
 shell.slice(shell.indexOf("async function confirm("), shell.indexOf("const confirmPending ="))
);
for (const wallet of [false,true]) test("checkout waits for the server ID, not history, wallet="+wallet, async()=>{
 const selection=wallet?undefined:{payer:"profit",extra:7};
 const events=[], sent=Promise.withResolvers(), history=Promise.withResolvers();
 const submit=vm.runInNewContext(body+";confirm",{
  sales:{send:service=>{assert.equal(service,selection);return sent.promise},fromBalance:wallet}, protection:{locks:{}}, locked:{current:false}, mounted:{current:true},
  run:task=>task(),setLayers:()=>{},setTab:()=>{},setConfirmationWallet:w=>events.push(w),
  setConfirmationId:id=>events.push(id),refresh:()=>history.promise
 });
 const work=submit(selection);assert.deepEqual(events,[]);sent.resolve("confirmed");
 await new Promise(resolve=>setImmediate(resolve));assert.deepEqual(events,[wallet,"confirmed"]);
 history.reject(Error("slow connection"));await work;
 assert.deepEqual(events,[wallet,"confirmed"]);
});
