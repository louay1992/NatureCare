// Generate and test a function-only rollback, on a new PostgreSQL 17 cluster:
// bash scripts/ci/postgres-17.sh launch_replay bash -c 'node scripts/verification/launch-replay-rollback.cjs > /tmp/launch-replay.sql'
// Redirect the inner command only. The outer helper prints the PostgreSQL version.
const assert=require('node:assert/strict');
const {readdirSync}=require('node:fs');
const {join}=require('node:path');
const {Client}=require('pg');
const {bootstrap}=require('../../tests/database-fixture.cjs');

const stage=['seller_submission_result','financial_replays','preserve_pickup_notifications','stock_delivery_replays',
 'plus_replays','provider_replays','financial_receipt_lookup'];
const fingerprint="encode(sha256(convert_to(pg_get_functiondef(p.oid),'UTF8')),'hex')";
async function snapshot(db){
 // Empty search_path gives schema-qualified functions and argument types.
 await db.query("begin read only; set local search_path=''");
 const {rows}=await db.query(`select p.oid::regprocedure::text sig,pg_get_functiondef(p.oid) def,
   ${fingerprint} hash,p.proacl::text acl,p.proowner owner
   from pg_proc p join pg_namespace n on n.oid=p.pronamespace
   where n.nspname in ('public','naturecare_private') and p.prokind='f' order by 1`);
 await db.query('commit');
 return new Map(rows.map(r=>[r.sig,r]));
}

async function generate(){
 const connectionString=process.env.PG_TEST_URL||'';
 if(!/^postgresql:\/\/postgres:[a-f0-9]{48}@127\.0\.0\.1:\d+\/launch_replay$/.test(connectionString))
  throw Error('Use scripts/ci/postgres-17.sh launch_replay with a new empty cluster');
 const files=readdirSync(join(__dirname,'../../supabase/migrations')).filter(f=>f.endsWith('.sql')).sort();
 const ours=files.filter(f=>stage.includes(f.slice(15,-4)));
 assert.deepEqual(ours.map(f=>f.slice(15,-4)),stage,'review the seven launch migrations');
 const chain=files.slice(0,files.indexOf(ours.at(-1))+1);
 assert.deepEqual(chain.slice(-stage.length),ours,'review any interleaved migrations first');
 const db=new Client({connectionString});
 await db.connect();
 try{
  const {rows:[{safe}]}=await db.query(`select current_database()='launch_replay' and inet_server_addr()='127.0.0.1'::inet
    and current_setting('server_version_num')::int/10000=17
    and not exists(select from pg_tables where schemaname not in ('pg_catalog','information_schema'))
    and to_regnamespace('naturecare_private') is null as safe`);
  assert.ok(safe,'refuse any nonempty or nonlocal database');
  let before;
  await bootstrap({exec:sql=>db.query(sql),query:(q,a)=>db.query(q,a)},{
   availability:true,migrationFiles:chain,beforeMigration:async file=>{if(file===ours[0])before=await snapshot(db);}
  });
  const after=await snapshot(db);
  for(const [sig,f] of before){
   assert.ok(after.has(sig),'removed function requires review: '+sig);
   assert.equal(after.get(sig).acl,f.acl,'changed grants require review: '+sig);
  }
  const touched=[...after.values()].filter(f=>before.get(f.sig)?.def!==f.def);
  const changed=touched.filter(f=>before.has(f.sig)),added=touched.filter(f=>!before.has(f.sig));
  assert.ok(changed.length&&added.length);
  const expected=touched.map(f=>"('"+f.sig.replaceAll("'","''")+"','"+f.hash+"')").join(',\n    ');
  const sql=`-- Launch phase 2. Stop writes and switch back clients first. Review on preview.
-- Preserve all data, private tables, indexes and the migration ledger.
begin;
set local lock_timeout='3s';
set local search_path='';
do $verify$
declare mismatch text;
begin
  select string_agg(v.sig,', ') into mismatch from (values
    ${expected}
  ) as v(sig,expected)
  left join pg_proc p on p.oid=to_regprocedure(v.sig)
  where ${fingerprint} is distinct from v.expected;
  if mismatch is not null then raise exception 'Launch rollback stopped: %',mismatch; end if;
end $verify$;
${changed.map(f=>before.get(f.sig).def.trimEnd()+';').join('\n\n')}
${added.map(f=>'revoke execute on function '+f.sig+' from public,anon,authenticated,service_role;').join('\n')}
notify pgrst,'reload schema';
commit;
`;
  // A later change, even to a newly added function, must stop the entire script.
  const drift=sql.replace('begin;', 'begin; alter function '+added[0].sig+' cost 17777;');
  await assert.rejects(db.query(drift),/Launch rollback stopped/);
  await db.query('rollback');
  await db.query(sql);
  const restored=await snapshot(db);
  for(const [sig,f] of before)assert.deepEqual(restored.get(sig),f,sig);
  for(const f of added){
   assert.equal(restored.get(f.sig).def,f.def);
   const {rows:[{exposed}]}=await db.query(`select bool_or(has_function_privilege(r,$1,'EXECUTE')) exposed
     from unnest(array['anon','authenticated','service_role']) r`,[f.sig]);
   assert.equal(exposed,false,f.sig);
  }
  console.error('PG17: verified guard, restored '+changed.length+' definitions, retained '+before.size+
   ' original functions and grants, disabled client access to '+added.length+' additions.');
  process.stdout.write(sql);
 }finally{await db.end();}
}
generate().catch(e=>{console.error(e.message,e.where||'');process.exitCode=1;});
