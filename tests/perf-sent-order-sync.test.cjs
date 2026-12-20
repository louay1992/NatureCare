const {test} = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const vm = require("node:vm");
// Performance plan, PR 2: a sent order changes her orders and maybe her balance, not the catalogue. The confirmation asks
// Shell's refresh for a light sync with the wallet lane instead of reloading the whole workspace (the 8.5 MB catalogue
// and every order page).
const shell = fs.readFileSync("apps/marketer/src/live/Shell.tsx","utf8");
const body = require("node:module").stripTypeScriptTypes(
 shell.slice(shell.indexOf("async function confirm("), shell.indexOf("const confirmPending ="))
);
test("a sent order syncs her orders and wallet lightly, never the whole workspace", async()=>{
 const requests=[];
 const submit=vm.runInNewContext(body+";confirm",{
  sales:{send:()=>Promise.resolve("order-1"),fromBalance:false}, protection:{locks:{}}, locked:{current:false}, mounted:{current:true},
  run:task=>task(),setLayers:()=>{},setTab:()=>{},setConfirmationWallet:()=>{},setConfirmationId:()=>{},
  refresh:request=>{requests.push(request);return Promise.resolve()}
 });
 await submit(undefined);
 assert.equal(requests.length,1);
 assert.deepEqual(JSON.parse(JSON.stringify(requests[0])),{light:true,lanes:["wallet"]},"a light sync with the wallet lane, not a full reload");
});
