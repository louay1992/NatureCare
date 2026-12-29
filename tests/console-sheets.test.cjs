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
test('the speed is that of the last tenth of a second, and none after a rest',async()=>{
 const {speed}=await load(),p=[[0,0],[200,10],[216,30],[232,50]];
 assert.equal(Math.round(speed(p,235)),1250);assert.equal(speed(p,400),0);assert.equal(speed([[0,5]],1),0);
});
test('the spring rests in about .35 s without going past, home or out, on a slow screen too',async()=>{
 const {springStep}=await load();
 for(const [y,to,v] of [[300,0,0],[300,0,-900],[100,600,1500]])for(const dt of [1/120,1/60,1/20]){
  const s={y,v};let t=0,past=0;while(!springStep(s,to,dt)&&t<2){t+=dt;past=Math.max(past,to?0:-s.y);}
  assert.ok(t<(dt>.03?1:.7),`${[y,to,v,dt]}: ${t}`);assert.equal(s.y,to);assert.ok(past<8,`${[y,v,dt]} past by ${past}`);
 }
});
