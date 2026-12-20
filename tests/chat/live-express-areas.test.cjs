/* express_areas without a timer (20261220100300_express_areas_next_change.sql, spec C1.4): no Realtime topic, no state
   row and no trigger in captain transactions. The read gains one key, next_change_at: the earliest of the next Express
   window open or close of an enabled area (never a captain's shift end: review C1-SEC-1), so the app reads again
   then (plus jitter) instead of every 45 s. Every area entry stays as it was. Calls run as `set role authenticated`. */
const {test,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {company,id}=require('../goals-fixture.cjs');
const {REALTIME_STUB}=require('../realtime-stub.cjs');

const root=path.join(__dirname,'../..');
let shared;
async function setup(){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 let stubbed=false;
 const c=await company('lea',db,{beforeMigration:async()=>{if(!stubbed){stubbed=true;await db.exec(REALTIME_STUB);}}});
 c.m1=await c.marketer('m1',id(61),id(71),'Lina','0933000071',c.teams.A,'sup');
 // Local time of day fixed at 12:00, as tests/express.test.cjs does.
 await c.raw("create or replace function naturecare_private.express_local_time() returns timestamp language sql stable as $$ select timestamp '2026-12-16 12:00' $$");
 return c;
}
const company1=async()=>{shared??=setup();return shared;};
after(async()=>{if(shared)await (await shared).db.close();});

const policy=(c,data)=>c.call('admin','select express_admin($1,$2)',['save',{area:c.area,enabled:true,...data}]);
// The captain opens his shift through his own call; its end is then set exactly (his call cuts a shift at the next local
// midnight of the real clock, which would make the test depend on the hour it runs).
const shift=async(c,minutes)=>{
 await c.call('cap1','select express_captain($1,$2)',['shift',{areas:[c.area],minutes:1}]);
 await c.raw('update naturecare_private.express_shift set until_at=now()+make_interval(mins=>$1::int)',[minutes]);
};
// next_change_at minus the read's own now(), in seconds, measured in the caller's statement.
const ahead=async(c,role='m1')=>{
 await c.as(role);
 const r=(await c.db.query(`select a,extract(epoch from (a->>'next_change_at')::timestamptz-now())::float8 s from (select express_areas() a) x`)).rows[0];
 await c.db.exec('reset role');
 return {areas:r.a,s:r.s};
};

test('next_change_at: the nearest window boundary, never a captain shift end; every area entry unchanged',async()=>{
 const c=await company1();
 // Window 00:00 to 23:57 (closes 24:00 minus a 3-minute duration), shift ends in 60 minutes. The shift end is a captain's
 // own time and is never shown to sellers (review C1-SEC-1): the window close (11 h 57 min ahead) is the next change.
 await policy(c,{starts:0,closes:1440,duration:3,reply:1,depart:2,travel:1,customer_wait:1});
 await shift(c,60);
 let r=await ahead(c);
 assert.ok(Math.abs(r.s-(11*3600+57*60))<2,`the window close, not the shift end, got ${r.s}`);
 const until=(await c.raw('select until_at from naturecare_private.express_shift'))[0].until_at;
 assert.notEqual(Date.parse(r.areas.next_change_at),new Date(until).getTime(),'no shift end in the read');
 const entry=r.areas[c.area];
 assert.deepEqual(Object.keys(entry).sort(),['available','factor','messages','minutes','rural','updated']);
 assert.equal(entry.available,true);
 assert.deepEqual(Object.keys(r.areas).sort(),[c.area,'next_change_at'].sort());
 // The window opens at 13:00 local (one hour after the fixed 12:00), the shift ends in two hours: the opening is first.
 await policy(c,{starts:780,closes:1440,duration:180});
 await shift(c,120);
 r=await ahead(c);
 assert.equal(r.areas[c.area].available,false,'closed until 13:00');
 assert.ok(Math.abs(r.s-3600)<1,`window opens first, got ${r.s}`);
 // Open now, closing at 14:00 local (17:00 close minus 180 minutes), the shift ends in three hours: the close is first.
 await policy(c,{starts:0,closes:1020,duration:180});
 await shift(c,180);
 r=await ahead(c);
 assert.equal(r.areas[c.area].available,true);
 assert.ok(Math.abs(r.s-7200)<1,`window closes first, got ${r.s}`);
 // The window has passed for today: tomorrow's opening (00:00 local, 12 hours ahead) when no shift is sooner.
 await policy(c,{starts:0,closes:600,duration:180});
 await c.raw('delete from naturecare_private.express_shift');
 r=await ahead(c);
 assert.ok(Math.abs(r.s-12*3600)<1,`tomorrow's opening, got ${r.s}`);
});

test('no Express area: an empty object as before; no business account: an empty object; anon cannot call it',async()=>{
 const c=await company1();
 await c.raw('update naturecare_private.express_policy set enabled=false');
 try{
  const r=await ahead(c);
  assert.equal(r.areas.next_change_at,null,'a disabled area gives no boundary');
  await c.raw('delete from naturecare_private.express_policy');
  assert.deepEqual((await ahead(c)).areas,{next_change_at:null});
  // A session that is not the caller's own has no business account: the read stays empty, as before.
  await c.db.exec('reset role;set role authenticated');
  await c.db.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:c.who('m1').uid,role:'authenticated',session_id:id(9901)})]);
  assert.deepEqual((await c.db.query('select express_areas() a')).rows[0].a,{});
  await c.db.exec('reset role;set role anon');
  await assert.rejects(c.db.query('select express_areas()'),/permission denied/);
 }finally{
  await c.db.exec('reset role');
  await policy(c,{starts:0,closes:1440,duration:3,reply:1,depart:2,travel:1,customer_wait:1});
 }
});

test('no Realtime and no trigger for areas: the migration adds none, captain-written tables carry no new trigger',async()=>{
 const c=await company1();
 const file=fs.readFileSync(path.join(root,'supabase/migrations/20261220100300_express_areas_next_change.sql'),'utf8');
 assert.doesNotMatch(file.replace(/--.*$/gm,''),/create\s+(constraint\s+)?trigger|live_enqueue|realtime\./i);
 const triggers=(await c.raw(`select tgrelid::regclass::text t,tgname n from pg_trigger where not tgisinternal and tgrelid in
  ('naturecare_private.express_shift'::regclass,'naturecare_private.express_policy'::regclass,'naturecare_private.express_pause'::regclass,
   'public.delivery_areas'::regclass,'public.captains'::regclass) order by 1,2`)).map(r=>r.n);
 assert.deepEqual(triggers.filter(n=>/^(seller|team|live|express_live|areas)_/.test(n)),[]);
 // Still callable by signed-in business accounts only, as before.
 const grants=(await c.raw(`select has_function_privilege('authenticated','public.express_areas()','execute') a,
  has_function_privilege('anon','public.express_areas()','execute') n`))[0];
 assert.deepEqual(grants,{a:true,n:false});
});
