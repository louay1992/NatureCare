// The wide patches' memo and slots (step 6 of the gap plan, review findings security-wide-slot-starvation and
// wide-geo-memo-3 to -6): a team's wide page is computed once per (audience, change key, page count, page) under a
// server-wide slot and kept. Only the current event's pages are kept: a page token of an earlier event, or one a client
// forged, is answered for the call only and never writes the memo, so it can neither grow it nor evict the pages the
// rest of the team still needs. Every viewer's catalogue stays deep-equal to a fresh read.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture}=require('./support/catalogue-sync-client.cjs');

test('catalogue wide memo | only the current event is kept, under bounded slots',async t=>{
 const {c,check,states}=await syncFixture(t,{viewers:['A1','A2','B1']});
 await check('first download');
 const rows=async()=>Number(await c.one('select count(*) from naturecare_private.catalogue_team_patches'));
 const micros=async()=>(await c.raw('select (extract(epoch from clock_timestamp())*1000000)::bigint t'))[0].t;
 const nb=async()=>(await c.raw('select naturecare_private.catalogue_pages((select count(*) from naturecare_private.catalogue_base_fams())) n'))[0].n;

 await t.test('a page token of an earlier event is answered but never kept',async()=>{
  const cursor=states.A1.cursor;
  await c.raw('update sales_teams set default_margin=13 where id=$1',[c.teams.A]);
  const t1=await micros();
  const snap1=(await c.raw('select pg_current_snapshot()::text s'))[0].s;
  await c.raw('update sales_teams set default_margin=12 where id=$1',[c.teams.A]);
  const before=await rows();
  const late=await c.call('A1','select catalogue_sync($1,$2)',[cursor,`p1.0.${await nb()}.${t1}.${snap1}.-`]);
  assert.equal(late.mode,'delta',`the late page is answered (${JSON.stringify(late).slice(0,120)})`);
  assert.ok((late.patches||[]).length>0,'with its patches');
  assert.equal(await rows(),before,'and nothing is kept for its key');
  await check('after a late page token');
 });
});
