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

 // Review finding wide-geo-memo-6: the memo keeps the pages of the current event and of the one before (the base), by
 // event, not by build time, so three keys of one event (viewers whose windows hold its log row, its clock boundary,
 // or both) never evict one another's pages.
 await t.test("the current event's pages are never evicted by its other keys",async()=>{
  const cursor=states.A1.cursor,pages=await nb();
  const snap0=(await c.raw('select pg_current_snapshot()::text s'))[0].s;
  const t0=await micros();
  await new Promise(r=>setTimeout(r,5));
  await c.raw(`insert into product_offers(id,title,kind,scope,discount_type,discount_value,position,active,starts_at,channels)
   values(gen_random_uuid(),'Store-wide -5','discount','all','percent',5,93,true,now(),array['customer','personal'])`);
  const t1=await micros();
  const snap1=(await c.raw('select pg_current_snapshot()::text s'))[0].s;
  const bucket0=async()=>(await c.raw(`select mkey from naturecare_private.catalogue_team_patches where aud=$1 and bucket=0 order by mkey`,[c.teams.A])).map(r=>r.mkey);
  const base=await bucket0();
  assert.equal(base.length,1,`the previous event's page: ${base}`);
  for(const page of [null,`p1.0.${pages}.${t0}.${snap1}.-`,`p1.0.${pages}.${t1}.${snap0}.-`]){
   const x=await c.call('A1','select catalogue_sync($1,$2)',[cursor,page]);
   assert.equal(x.mode,'delta');
  }
  const kept=await bucket0();
  assert.equal(kept.length,4,`three keys of the event and the base: ${kept.join(' ; ')}`);
  assert.ok(kept.includes(base[0]),'the base stays');
  await check('after three keys of one event');
 });

 // Review finding wide-geo-memo-5: the slots are server-wide, so the retry hint counts the pages every audience still
 // lacks (the events being computed now), not this audience's alone; spread, and never past 8 s.
 await t.test('the retry hint follows the server-wide backlog, capped at 8 s',async()=>{
  await c.raw(`insert into naturecare_private.catalogue_team_patches(aud,mkey,nb,bucket,body)
   select gen_random_uuid(),'margin|x1|',16,0,'{}'::jsonb from generate_series(1,10)`);
  const hints=(await c.raw(`select naturecare_private.catalogue_wide_retry_ms($1,'margin|x9|',2) ms from generate_series(1,20)`,[c.teams.A])).map(r=>r.ms);
  await c.raw(`delete from naturecare_private.catalogue_team_patches where mkey='margin|x1|'`);
  assert.ok(hints.every(ms=>ms>=4000&&ms<=8000),`ten audiences lack 150 pages: ${hints.join(', ')}`);
 });

 // Verifier finding (round 2): an event is counted by every page it has kept, not only by its pages kept in the last
 // 30 s. A finished event (16 of 16 pages, 6 of them recent) lacks nothing; an event under way with 10 of 16 pages (4
 // recent) lacks 6, not 12. Here: 2 own pages + 6 = 8 pages, 1.6 s over two slots, 1.2 to 2 s with the spread.
 await t.test('the retry hint counts each event by all the pages it kept',async()=>{
  await c.db.exec('begin');
  let hints;
  try{
   await c.db.query('delete from naturecare_private.catalogue_team_patches');
   await c.db.query(`insert into naturecare_private.catalogue_team_patches(aud,mkey,nb,bucket,body,at)
    select a.id,'margin|x1|',16,b,'{}'::jsonb,case when b<a.recent then now() else now()-interval '5 minutes' end
    from (values(gen_random_uuid(),16,6),(gen_random_uuid(),10,4)) a(id,kept,recent),generate_series(0,15) b where b<a.kept`);
   hints=(await c.db.query(`select naturecare_private.catalogue_wide_retry_ms($1,'margin|x9|',2) ms from generate_series(1,20)`,[c.teams.A])).rows.map(r=>r.ms);
  }finally{await c.db.exec('rollback');}
  assert.ok(hints.every(ms=>ms>=1200&&ms<=2000),`a finished event lacks nothing, one under way lacks 6 pages: ${hints.join(', ')}`);
 });

 // Review finding wide-geo-memo-4: the next pages a call computes are chosen first, then try-locked one by one up to
 // naturecare.catalogue_wide_group; a volatile try-lock in the query under `order by … limit` locked every candidate
 // until the commit, so the audience's other callers found nothing left to compute.
 await t.test('a call locks only the pages it computes',async()=>{
  const key='margin|x77|';
  await c.raw(`insert into naturecare_private.catalogue_team_patches(aud,mkey,nb,bucket,body) values($1,$2,4,3,'{}')`,[c.teams.A,key]);
  await c.as('A1','catalogue_sync');await c.db.exec('reset role');
  await c.db.exec("begin;set local naturecare.catalogue_wide_group='2'");
  let locked;
  try{
   await c.db.query(`select naturecare_private.catalogue_wide_page('m',$1,$2,'margin',4,0,false)`,[c.teams.A,key]);
   locked=(await c.db.query(`select b from generate_series(1,3) b where exists (select 1 from pg_locks l where l.locktype='advisory'
     and l.pid=pg_backend_pid() and l.objsubid=1 and ((l.classid::bigint<<32)|l.objid::bigint)=hashtextextended($1::text||'|'||$2||'|4|'||b,0))`,
     [c.teams.A,key])).rows.map(r=>r.b);
  }finally{await c.db.exec('rollback');}
  assert.deepEqual(locked,[1],'its own page and the next one only');
 });
});
