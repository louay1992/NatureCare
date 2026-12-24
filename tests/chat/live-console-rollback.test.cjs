/* Rollback of the console's live signals (docs/verification/console-realtime-rollback.sql): the chain up to
   20261224040000 and then the script gives exactly the database of the chain without it: the same live functions with
   the same text and rights, the same policies, triggers and switches. The older rollback of the team chat drops the
   signal core the console's triggers call, so it refuses to run before this one. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrapRealtime}=require('../realtime-stub.cjs');

const root=path.join(__dirname,'../..');
const console_='20261224040000_console_live_signals.sql';
const chain=fs.readdirSync(path.join(root,'supabase/migrations')).sort();
const script=name=>fs.readFileSync(path.join(root,'docs/verification',name),'utf8');

const state=async db=>({
 functions:(await db.query(`select pg_get_functiondef(p.oid) d,p.proacl::text a from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','naturecare_private') and (p.proname like 'live\\_%' or p.proname like 'console\\_%') order by p.oid::regprocedure::text`)).rows,
 policies:(await db.query("select policyname n,permissive p,cmd c,roles::text r,qual q,with_check w from pg_policies where schemaname='realtime' order by 1")).rows,
 triggers:(await db.query("select tgrelid::regclass::text t,tgname n,pg_get_triggerdef(oid) d from pg_trigger where not tgisinternal order by 1,2")).rows,
 switches:(await db.query("select to_jsonb(s) s from naturecare_private.live_switches s")).rows,
});

test('console realtime rollback | the database is the one before the migration, and the team chat rollback waits for it',async()=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite(),before=new PGlite();
 try{
  await bootstrapRealtime(db,{migrationFiles:chain.filter(f=>f<=console_)});
  await bootstrapRealtime(before,{migrationFiles:chain.filter(f=>f<console_)});
  const applied=await state(db);
  assert.ok(applied.triggers.some(t=>t.n==='console_rt_orders_upd')&&'console' in applied.switches[0].s,'the migration ran');
  // That script's text is pinned by its md5 (scripts/realtime-production-apply.cjs), so the refusal is the database's own:
  // console_rt_on() depends on the core.
  await assert.rejects(db.exec(script('team-chat-realtime-rollback.sql')),e=>/depend on it/.test(e.message)&&/console_rt_on/.test(e.detail));
  await db.exec('rollback');
  assert.deepEqual(await state(db),applied,'the refused script changed nothing');
  await db.exec(script('console-realtime-rollback.sql'));
  const rolled=await state(db),was=await state(before);
  for(const part of Object.keys(was))assert.deepEqual(rolled[part],was[part],part);
  // An order written afterwards works and signals no console topic.
  await db.exec("insert into orders(id,customer_name,customer_phone) values('00000000-0000-4000-8000-000000000001','x','0999555000')");
  assert.equal((await db.query("select count(*)::int n from realtime.messages where topic like 'console:%'")).rows[0].n,0);
  // Run twice, it still leaves the same database.
  await db.exec(script('console-realtime-rollback.sql'));
  assert.deepEqual((await state(db)).functions,was.functions);
  // The team chat rollback runs now.
  await db.exec(script('team-chat-realtime-rollback.sql'));
 }finally{await db.close();await before.close();}
});
