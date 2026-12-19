// T2 of the change-only catalogue (spec §5.2): the two price helpers every team price goes through,
// naturecare_private.supervisor_unit_price and naturecare_private.team_price_valid, are rewritten as single-expression
// SQL so that the planner inlines them into the catalogue queries. Their answers must not change at all: this test
// compares the new bodies with the old ones, taken verbatim from their own migrations, on a grid of more than 30,000
// cases each (prices with 0, 1 and 2 decimals, rates from -1 to 101 including 0.01 steps, nulls, the upper bound).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap}=require('./database-fixture.cjs');

const migrations=path.join(__dirname,'..','supabase','migrations');
// The original definition of a function, copied from the migration that created it, moved to the schema old_helpers.
function original(file,name){
 const sql=fs.readFileSync(path.join(migrations,file),'utf8');
 const m=sql.match(new RegExp(`create function naturecare_private\\.${name}\\s*\\([\\s\\S]*?\\$\\$;`));
 assert.ok(m,`${name} in ${file}`);
 return m[0].replace(/naturecare_private\./g,'old_helpers.');
}

test('price helpers | the inlinable bodies answer exactly as the old ones, and stay private',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 await bootstrap(db);
 await db.exec('create schema old_helpers');
 await db.exec(original('20261214120000_supervisor_pricing_book.sql','supervisor_unit_price'));
 await db.exec(original('20261214122000_supervisor_pinned_amounts.sql','team_price_valid'));

 // supervisor_unit_price: 201 bases × 161 rates = 32,361 cases.
 const unit=await db.query(`
   with bases(b) as (
     select null::numeric union all select 0 union all select 0.01 union all select 0.5 union all select 0.49
     union all select 9999999999.99 union all select 9999999999 union all select 9999999990 union all select 10000000000
     union all select 9900000000 union all select -1 union all select -0.5
     union all select g::numeric from generate_series(1, 60) g
     union all select (g * 17 + 3)::numeric / 10 from generate_series(1, 60) g
     union all select (g * 4231 + 7)::numeric / 100 from generate_series(1, 69) g
   ), rates(r) as (
     select null::numeric union all select 0 union all select 0.01 union all select 0.99 union all select 100
     union all select 100.01 union all select 101 union all select -1 union all select -0.01 union all select 50.5
     union all select g::numeric from generate_series(1, 99) g
     union all select (g * 13)::numeric / 100 from generate_series(1, 52) g
   )
   select count(*)::int n,
     count(*) filter (where naturecare_private.supervisor_unit_price(b, r) is distinct from old_helpers.supervisor_unit_price(b, r))::int diff,
     count(*) filter (where old_helpers.supervisor_unit_price(b, r) is null)::int nulls,
     (array_agg(jsonb_build_object('b', b, 'r', r)) filter (where naturecare_private.supervisor_unit_price(b, r)
       is distinct from old_helpers.supervisor_unit_price(b, r)))[1:5] sample
   from bases cross join rates`);
 const u=unit.rows[0];
 assert.ok(u.n>=30000,`${u.n} cases`);
 assert.ok(u.nulls>0&&u.nulls<u.n,'the grid reaches both answers');
 assert.equal(u.diff,0,JSON.stringify(u.sample));

 // team_price_valid: 41 bases × 41 rates × 3 blocked × 6 bounds = 30,258 cases.
 const valid=await db.query(`
   with bases(b) as (
     select null::numeric union all select 0 union all select 0.01 union all select 9999999999.99 union all select 9999999999
     union all select 9900000000 union all select (g * 1931 + 3)::numeric / 100 from generate_series(1, 35) g
   ), rates(r) as (
     select null::numeric union all select 0 union all select 0.01 union all select 100 union all select 100.01
     union all select -0.01 union all select (g * 307)::numeric / 100 from generate_series(1, 35) g
   ), blocked(k) as (values (null::boolean), (false), (true)),
   bounds(lo, hi) as (values (0::numeric, 100::numeric), (5, 40), (null, 40), (5, null), (null, null), (40, 5))
   select count(*)::int n,
     count(*) filter (where naturecare_private.team_price_valid(b, r, k, lo, hi) is distinct from old_helpers.team_price_valid(b, r, k, lo, hi))::int diff,
     count(*) filter (where old_helpers.team_price_valid(b, r, k, lo, hi))::int yes,
     count(*) filter (where naturecare_private.team_price_valid(b, r, k, lo, hi) is null)::int nulls
   from bases cross join rates cross join blocked cross join bounds`);
 const v=valid.rows[0];
 assert.ok(v.n>=30000,`${v.n} cases`);
 assert.ok(v.yes>0&&v.yes<v.n,'the grid reaches both answers');
 assert.equal(v.diff,0);
 assert.equal(v.nulls,0,'team_price_valid never answers null');

 // The same answers whatever the caller's search_path.
 for(const sp of ["''",'public','pg_catalog, public']){
  await db.exec(`set search_path = ${sp}`);
  const r=await db.query(`select naturecare_private.supervisor_unit_price(1234.5, 17.25)::text u,
    naturecare_private.team_price_valid(1234.5, 17.25, false, 0, 40) v`);
  assert.deepEqual(r.rows[0],{u:'1447',v:true},sp);
 }
 await db.exec('reset search_path');

 // Inlinable: plain SQL, immutable, parallel safe, not strict, no SET, not security definer.
 const procs=await db.query(`select p.proname, p.prosecdef, p.proconfig, p.provolatile, p.proisstrict, p.proparallel, l.lanname,
     has_function_privilege('anon', p.oid, 'execute') anon, has_function_privilege('authenticated', p.oid, 'execute') authed,
     has_function_privilege('public', p.oid, 'execute') pub
   from pg_proc p join pg_language l on l.oid = p.prolang
   where p.pronamespace = 'naturecare_private'::regnamespace and p.proname in ('supervisor_unit_price', 'team_price_valid')
   order by p.proname`);
 assert.deepEqual(procs.rows.map(r=>({...r})),['supervisor_unit_price','team_price_valid'].map(proname=>({proname,
  prosecdef:false,proconfig:null,provolatile:'i',proisstrict:false,proparallel:'s',lanname:'sql',anon:false,authed:false,pub:false})));
 // And the planner does inline them: over a table's columns (no constant folding) the plan shows round(), not the
 // function names.
 await db.exec('create temp table price_cases(b numeric, r numeric)');
 const plan=await db.query(`explain (verbose, format json) select naturecare_private.supervisor_unit_price(b, r) u,
     naturecare_private.team_price_valid(b, r, false, 0, 40) v from pg_temp.price_cases`);
 const text=JSON.stringify(plan.rows[0]);
 assert.ok(!/supervisor_unit_price|team_price_valid/.test(text),text);
 assert.match(text,/round/);
});
