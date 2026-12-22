// Bounded memo caps (owner's decision of 2026-12-20). The audiences' card memo keeps one row per (audience, viewer kind,
// family) that a sync computed: without a bound, a day of catalogue-wide narrow edits would grow it towards every family
// of every audience (400 audiences × 4,800 families at 5,200 SKUs, about 19 MB of cards each). It keeps at most
// naturecare.catalogue_card_memo_cap families per audience and kind (default 300, one page of families), evicting the
// oldest on write, and at most naturecare.catalogue_card_memo_total rows in all (default 40,000), evicting the oldest in
// catalogue_prune. An evicted family is only computed again: every viewer's catalogue stays deep-equal to a fresh read.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {syncFixture}=require('./support/catalogue-sync-client.cjs');

test('catalogue memo caps | the card memo stays bounded and exact',async t=>{
 const {c,check}=await syncFixture(t,{viewers:['A1','A2','B1','sup']});
 await check('first download');
 await c.db.exec("set naturecare.catalogue_card_memo_cap = '3'");
 const perAudience=async()=>(await c.raw(`select maud::text||kind::text k,count(*)::int n from naturecare_private.catalogue_card_memo group by 1`))
  .reduce((m,r)=>Math.max(m,r.n),0);

 await t.test('one family edited at a time: at most the cap per audience, every viewer exact',async()=>{
  for(let i=0;i<8;i++){
   await c.raw("update products set description='capped '||$2 where id=$1",[c.bulk[20+i],i]);
   await check(`edit ${i}`);
   assert.ok(await perAudience()<=3,`after edit ${i}: ${await perAudience()} families in one audience's memo`);
  }
  assert.ok(Number(await c.one('select count(*) from naturecare_private.catalogue_card_memo'))>0,'the memo is used');
 });

 await t.test('an evicted family edited again is computed again, exactly',async()=>{
  await c.raw("update products set description='capped again' where id=any($1::uuid[])",[[c.bulk[20],c.bulk[21]]]);
  await check('evicted families again');
  assert.ok(await perAudience()<=3);
 });

 await t.test('the prune keeps the newest rows in all',async()=>{
  await c.db.exec("set naturecare.catalogue_card_memo_total = '4'");
  const newest=(await c.raw(`select maud::text||kind::text||fam::text k from naturecare_private.catalogue_card_memo order by at desc,maud,kind,fam limit 1`))[0].k;
  await c.raw('select naturecare_private.catalogue_prune()');
  const left=(await c.raw(`select maud::text||kind::text||fam::text k from naturecare_private.catalogue_card_memo`)).map(r=>r.k);
  assert.ok(left.length<=4,`${left.length} rows left`);
  assert.ok(left.includes(newest),'the newest row stays');
  await c.raw("update products set description='after the prune' where id=$1",[c.bulk[25]]);
  await check('after the prune');
 });

 // Review finding wide-geo-memo-9: with the night's jobs off (the default), the total held only per audience (up to
 // 337 rows each, about 540 MB over 400 audiences), never in the day.
 await t.test('the total stays bounded in the day too, without the prune',async()=>{
  await c.db.exec("set naturecare.catalogue_card_memo_total = '4'");
  let most=0;
  for(let i=0;i<6;i++){
   await c.raw("update products set description='day total '||$2 where id=$1",[c.bulk[30+i],i]);
   await check(`day edit ${i}`);
   most=Math.max(most,Number(await c.one('select count(*) from naturecare_private.catalogue_card_memo')));
  }
  assert.ok(most<=4,`${most} rows in all`);
 });

 // Review finding wide-geo-memo-9 (left by round 2): the wide pages' memo kept the rows of a page count the catalogue
 // no longer has (16 pages, then 32) and of teams that closed, forever. The prune drops them; the rows of the current
 // page count of an active audience stay.
 await t.test('the prune drops wide pages of an abandoned page count and of closed teams',async()=>{
  const nb=Number(await c.one('select naturecare_private.catalogue_pages((select count(*) from naturecare_private.catalogue_base_fams()))'));
  const closed=(await c.raw(`insert into sales_teams(name,join_code,default_margin,active) values('Closed team','CLOSED01',10,false) returning id`))[0].id;
  await c.raw(`insert into naturecare_private.catalogue_team_patches(aud,mkey,nb,bucket,body) values
   ($1,'margin|x1|',$2,0,'{"keep":1}'),($1,'margin|x1|',$3,0,'{"old":1}'),($4,'margin|x1|',$2,0,'{"closed":1}'),
   (gen_random_uuid(),'margin|x1|',$2,0,'{"gone":1}')`,[c.teams.A,nb,nb*2,closed]);
  await c.raw('select naturecare_private.catalogue_prune()');
  const left=(await c.raw(`select body from naturecare_private.catalogue_team_patches where mkey='margin|x1|'`)).map(r=>Object.keys(r.body)[0]);
  assert.deepEqual(left,['keep'],`only the current page count of an active team stays: ${left}`);
  await c.raw(`delete from naturecare_private.catalogue_team_patches where mkey='margin|x1|'`);
 });

 // The night's jobs are off by default: an audience's pages of an abandoned page count also go in the day, as soon as
 // a page of the current count is kept for it.
 await t.test('a page of the current count drops the audience pages of an abandoned count, in the day',async()=>{
  const nb=Number(await c.one('select naturecare_private.catalogue_pages((select count(*) from naturecare_private.catalogue_base_fams()))'));
  await c.raw(`insert into naturecare_private.catalogue_team_patches(aud,mkey,nb,bucket,body) values
   ($1,'margin|x1|',$2,0,'{"old":1}'),($3,'margin|x1|',$2,0,'{"other":1}')`,[c.teams.A,nb*2,c.teams.B]);
  await c.raw('update sales_teams set default_margin=default_margin+1 where id=$1',[c.teams.A]);
  await check('after a margin change of team A');
  const left=(await c.raw(`select body from naturecare_private.catalogue_team_patches where mkey='margin|x1|' order by 1`)).map(r=>Object.keys(r.body)[0]);
  assert.deepEqual(left,['other'],`A's abandoned page count goes, B's waits for B's own next page: ${left}`);
  assert.ok(Number((await c.raw('select count(*) n from naturecare_private.catalogue_team_patches where aud=$1 and nb=$2',[c.teams.A,nb]))[0].n)>0,
   "A's current pages are kept");
  await c.raw(`delete from naturecare_private.catalogue_team_patches where mkey='margin|x1|'`);
 });
});
