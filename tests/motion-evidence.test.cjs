const {test}=require("node:test");
const assert=require("node:assert/strict");
const {matrix,review,profiles}=require("../scripts/ci/motion-evidence.cjs");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),crypto=require("node:crypto");
for(const [app,p] of Object.entries(profiles)){
 test(app+" requires its own approved build, device review and complete, paired timings",t=>{
  const root=fs.mkdtempSync(path.join(os.tmpdir(),"motion-"));
  t.after(()=>fs.rmSync(root,{force:true,recursive:true}));
  const file=path.join(root,"review.json");
  const sha="1".repeat(40);
  const check=r=>{fs.writeFileSync(file,JSON.stringify(r));return review(app,file,sha)};
  const ids=matrix(app);
  const video=i=>{
    const b=Buffer.alloc(1200,i);b.write("ftyp",4);
    fs.writeFileSync(path.join(root,"fixture"+i),b);
    return {path:"fixture"+i,sha256:crypto.createHash("sha256").update(b).digest("hex")};
  };
  const doc={app,commit:sha,approved:p.approved,defects:[],unreviewed:[],normalSpeed:true,slow4x:true,
    reviewer:"fixture",realDevice:"fixture",previewVideo:video(1),buildVideo:video(2),
    cases:Object.fromEntries(ids.map(id=>[id,{pass:true,reverse:true,interrupt:true,previewAt:1,buildAt:2,frameP95:[17,18],inputP95:[53,51]}]))};
  assert.equal(check(doc),ids.length);
  for (const patch of [{commit:"2".repeat(40)},{approved:""},{buildVideo:doc.previewVideo},{unreviewed:["sheet"]},{slow4x:false},{cases:{}},{realDevice:""}])
    assert.throws(()=>check({...doc,...patch}));
  doc.cases[ids.at(-1)].frameP95=[17,35];
  assert.throws(()=>check(doc),/regression/);
 });
}
