// Offline release review. Keep authenticated recordings off Git and out of CI logs.
const fs = require("node:fs");
const path = require("node:path");
const {createHash} = require("node:crypto");
const assert = require("node:assert/strict");
const common = ["home","products","product","orders","order","wallet","account","cart","checkout","offers","settings","customers","personalShop","activity","programme","invest","telecom","ads","monthly","monthlyDestination","showcase","chats","pricing","plus","pickup","interrupt","sheet"];
const team = ["team","shortcuts","members","join","rewards","finance","team-order","team-pricing","decision","statement","earnings","points","board","showcases","member-report","member-reward"];
const profiles = {
  marketer: {approved:"d4bd2c84fcd3bb9a03e892817dea2cf07b9b982ab4eeb9e2e37f92f58db305b4", cases:{marketer:common,supervisor:[...common,...team]}, themes:["original","jasmine"]},
  customer: {approved:"e7988121e4512d7b37f23e41860bb827fb5a7cd8b5eede43a293289026386866",cases:{customer:["store","product","zoom","gifts","cart","checkout","interrupt","sheet"]},themes:["glass"]},
  manager: {approved:"5d81c1ed384ffc1fa5dce200a150885bf837a72da6e52680a58b16cc2192361e",cases:{marketer:common,supervisor:[...common,...team],manager:["dashboard","teams","supervisors","team","leader","chat","wallet","statement","filters","interrupt","sheet"]}, themes:["original","jasmine"]},
};
function matrix(app) {
 const p=profiles[app];
 assert.ok(p?.cases,"unknown application");
 return Object.entries(p.cases).flatMap(([role,items])=>p.themes.flatMap(theme=>items.map(id=>[role,theme,id].join("/"))));
}
function review(app,file,commit) {
 const required = matrix(app);
 const r=JSON.parse(fs.readFileSync(file,"utf8"));
 assert.equal(r.app,app);
 assert.match(commit,/^[a-f0-9]{40}$/);
 assert.equal(r.commit,commit,"candidate changed");
 assert.equal(r.approved,profiles[app].approved,"unapproved preview");
 assert.ok(r.reviewer?.trim() && r.realDevice?.trim() && r.normalSpeed===true && r.slow4x===true,"device review missing");
 const root=fs.realpathSync(path.dirname(file));
 const hashes = new Set();
 for(const key of ["previewVideo","buildVideo"]){
   const asset=r[key];
   const at=fs.realpathSync(path.resolve(root,asset.path));
   assert.ok(at.startsWith(root+path.sep) && fs.statSync(at).isFile());
   const bytes=fs.readFileSync(at);
   assert.ok(bytes.length>1024 && (bytes.toString("ascii",4,8)==="ftyp" || bytes.readUInt32BE(0)===0x1a45dfa3),"record a video");
   const hash=createHash("sha256").update(bytes).digest("hex");
   assert.equal(hash,asset.sha256);
   assert.ok(!hashes.has(hash),"identical recordings");
   hashes.add(hash);
 }
 for (const id of required) {
   const sample=r.cases?.[id];
   assert.ok(sample?.pass===true && sample.reverse===true && sample.interrupt===true,id+" missing visual sign-off");
   for (const field of ["previewAt","buildAt"]) assert.ok(Number.isFinite(sample[field])&&sample[field]>=0,id+" timestamp");
   for (const name of ["frameP95","inputP95"]) {
     const pair=sample[name];
     assert.ok(Array.isArray(pair)&&pair.length===2&&pair.every(v=>Number.isFinite(v)&&v>0),id+" missing measured pair");
     // Same phone, dataset, refresh rate, cache state and interactions on each side.
     assert.ok(pair[1]<=pair[0]*1.1 && pair[1]<=(name==="frameP95"?34:100),id+" regression "+name);
   }
 }
 assert.deepEqual(r.unreviewed,[],"unreviewed routes or overlays");
 assert.deepEqual(r.defects,[],"unresolved motion defects");
 return required.length;
}
module.exports={review,matrix,profiles};
if(require.main===module){
 const [app,file,sha]=process.argv.slice(2);
 if(file==="--list") console.log(matrix(app).join("\n"));
 else {
   try{ console.log("Motion evidence verified",review(app,file,sha)); }
   catch(err){console.error("HOLD",err.message);process.exitCode=1;}
 }
}
