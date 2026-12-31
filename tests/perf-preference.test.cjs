const test=require("node:test"),assert=require("node:assert/strict"),vm=require("node:vm"),fs=require("node:fs");
const {stripTypeScriptTypes}=require("node:module");
test("a favourite responds before the server, ignores double taps and rolls back only its own row",async()=>{
 const src=fs.readFileSync("apps/captain/src/ui/PeerStockRequests.tsx","utf8");
 const code=src.match(/  async function favorite\(captain: PeerCaptain\) \{[\s\S]*?\n  }/)[0];
 const answer=Promise.withResolvers();
 // The captains it knows, and the ones the page shows now (the answer to his search).
 let rows=[{id:'one',favorite:false},{id:'two',favorite:false}],shown=rows,calls=0;
 const choose=vm.runInNewContext(stripTypeScriptTypes(code)+";favorite",{
   readonly:false,busy:false,starred:{current:false},alive:{current:true},setStarring(){},tick(){},
   setProviders:f=>{rows=f(rows)},setFound:f=>{shown=f(shown)},setError(){},dealSaid:String,
   api:{peerPreferences(){calls++;return answer.promise}}
 });
 const p=choose(rows[0]);await choose(rows[0]);assert.equal(calls,1);
 assert.ok(rows[0].favorite&&shown[0].favorite);
 rows[1]={...rows[1],favorite:true};answer.reject(Error('offline'));await p;
 assert.ok(!rows[0].favorite&&!shown[0].favorite);assert.equal(rows[1].favorite,true);
});
