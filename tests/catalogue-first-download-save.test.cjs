// The copy of a first download's pages takes seconds on a weak phone. A price changed at each boundary of that save, once the
// ask that follows the pages had been read: the end of the save asks once more (apps/marketer/src/live/workspaceLoad.ts
// createCopyFollowUp), and that first ask never waits for the save. For a marketer and her supervisor, on the harness of
// tests/support/first-download.cjs.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {firstDownload}=require('./support/first-download.cjs');

test('catalogue sync | a price changes at each boundary of the save of a first download',{timeout:900_000},async t=>{
 const {take,reprice,both}=await firstDownload(t);
 // Each save boundary: a price changed once the ask after the pages was read, while the copy of those pages is still being
 // written.
 // The save takes seconds on a weak phone; its end asks once more, and the first catch-up never waits for it.
 const boundaries={
  'right after it was read, as the copy starts':()=>true,'in the middle of the copy':n=>n===20,'at the last page of the copy':(n,name,p)=>p.last===n,'as its manifest is written':(n,name)=>name==='m',
 };
 // How many files the copy has: the number of its last page.
 let files=0;
 for(const [name,at] of Object.entries(boundaries))await both(`a price changed ${name}: the catch-up had been read, the pages are still being saved`,async p=>{
  p.pace=60;p.last=files;
  let id=null,read=false,asked=0,started=0,changed=0;
  p.at('read','ask 1 page 0',()=>{read=true;});
  p.at('asked','ask 1 page 0',()=>{asked=p.clock.now();});
  p.onWrite=(n,file)=>{
   started||=p.clock.now();
   if(file==='m'){files||=n-1;}
   if(!id&&read&&at(n,file,p)){id=take(0);changed=p.clock.now();void reprice(id,1000);}
  };
  p.open();await p.pagesIn();
  const landed=p.app.log.find(r=>r.mode==='full').ended;
  assert.ok(await p.clock.until(()=>id,30_000),'it changed during the copy');
  await p.settles({within:15_000,asks:2});
  assert.ok(changed<=p.saves[0],'before its end');
  assert.ok(asked-landed<=500,`the first catch-up did not wait for the copy (${asked-landed} ms)`);
  assert.ok(p.saves[0]<=p.app.log.filter(r=>r.mode==='delta')[1].started,'the second came once the copy was written');
  assert.ok(p.saves[0]-started>1_000,'the copy takes its time');
  p.app.kill();
 });
});
