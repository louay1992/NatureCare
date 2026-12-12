/* Read-only verification using the existing production DB secret. Never print connection details or business data. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {connectProduction}=require('./production-postgres.cjs');
const {
 migrationDirectory,sourceMigrationFiles,ownerAccessFiles,productionMigrationPlan,assertProductionJournal,
 reviewedAdsSources,assertAdsMigrationText,assertProductionAdsArtifacts,
}=require('./production-ads-plan.cjs');
const {
 productionReleaseState,reviewedOwnerAccessSources,ownerAccessFunctionSnapshot,assertOwnerAccessProtections,
}=require('./production-owner-access-plan.cjs');
const {bootstrap}=require('../tests/database-fixture.cjs');
const names=['subscription_is_current','subscription_access','enforce_subscription_request','get_subscription','is_admin','has_perm','my_captain_id','native_push_targets','web_push_targets','owner_project_resources','owner_backup_console','owner_request_backup','owner_runtime_available','owner_admin_invites','owner_update_admin_profile','owner_begin_admin_email_change','owner_prepare_admin_delete','owner_admin_delete_target','owner_finish_admin_delete','complete_admin_setup','protect_owner_auth_delete','owner_storage_file_available'];
const metadata=`select n.nspname as schema,p.proname as name,pg_get_function_identity_arguments(p.oid) as args,md5(p.prosrc) as body_md5,p.prosecdef as security_definer,p.proconfig as config from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','owner_private') and p.proname=any($1::text[]) order by n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)`;
const adsMetadata=`select n.nspname as schema,p.proname as name,pg_get_function_identity_arguments(p.oid) as args,md5(p.prosrc) as body_md5,p.prosecdef as security_definer,p.proconfig as config
 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
 where (n.nspname in ('public','naturecare_private') and left(p.proname,4)='ads_')
   or (n.nspname='naturecare_private' and p.proname in ('statement_json','statement_json_before_ads'))
 order by n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)`;
async function main(){
 const plan=productionMigrationPlan(sourceMigrationFiles);
 const reviewed=reviewedAdsSources();
 const reviewedOwners=reviewedOwnerAccessSources();
 const baseline=plan.productionFiles.filter(file=>file>='20261127173253');
 const {PGlite}=await import('@electric-sql/pglite'),expected=new PGlite();
 let client;
 try{
  client=await connectProduction(process.env.SUPABASE_DB_URL);
  await client.query('set default_transaction_read_only=on');
  let journal;
  for(let attempt=0;attempt<60;attempt++){
   journal=(await client.query('select version from supabase_migrations.schema_migrations')).rows;
   const versions=new Set(journal.map(row=>row.version));
   if(baseline.every(file=>versions.has(file.slice(0,14))))break;
   if(attempt<59)await new Promise(resolve=>setTimeout(resolve,5000));
  }
  // The journal and schema must agree within one snapshot during a release.
  await client.query('begin isolation level repeatable read read only');
  journal=(await client.query("select version,name,md5(array_to_string(statements,'')) as statements_md5 from supabase_migrations.schema_migrations order by version")).rows;
  const {adsState,ownerAccessState}=productionReleaseState(journal,plan);
  // The pending web releases enter the schema snapshot once their migrations are recorded.
  const recorded=new Set(journal.map(row=>row.version));
  const pendingFiles=new Set([...plan.heldFiles,...plan.consolePermissionFiles,...plan.laterConsoleFiles]);
  const expectedFiles=(adsState==='pre-ads'?plan.productionFiles
   :sourceMigrationFiles.filter(file=>ownerAccessState==='applied'||!ownerAccessFiles.includes(file)))
   .filter(file=>!pendingFiles.has(file)||recorded.has(file.slice(0,14)));
  const releaseSources=new Map();
  for(const file of sourceMigrationFiles.filter(file=>file>='20261127173253')){
   const source=fs.readFileSync(path.join(migrationDirectory,file),'utf8');
   if(expectedFiles.includes(file))releaseSources.set(file.slice(0,14),source);
   for(const match of source.matchAll(/\bcreate(?:\s+or\s+replace)?\s+function\s+(?:(?:public|owner_private)\.)?([a-z][a-z0-9_]+)\s*\(/gi))names.push(match[1]);
  }
  await bootstrap(expected,{migrationFiles:expectedFiles});
  const records=(await client.query('select version,name,statements from supabase_migrations.schema_migrations where version=any($1::text[]) order by version',[[...releaseSources.keys()]])).rows;
  if(adsState==='applied')assertAdsMigrationText(records,reviewed);
  if(ownerAccessState==='applied')assertAdsMigrationText(records,reviewedOwners,'owner-access');
  const canonical=text=>text.replace(/--[^\n]*/g,'').replace(/[\s;]/g,'');
  const verifiedMigrations=records.map(record=>{
   const source=releaseSources.get(record.version);
   const statementsRecorded=Array.isArray(record.statements)&&record.statements.length>0;
   if(statementsRecorded)assert.equal(canonical(record.statements.join('\n')),canonical(source),'Live migration statements differ from source: '+record.version);
   return {version:record.version,name:record.name,statementsRecorded,sourceSHA256:require('node:crypto').createHash('sha256').update(source).digest('hex')};
  });
  const liveFunctions=(await client.query(metadata,[names])).rows,expectedFunctions=(await expected.query(metadata,[names])).rows;
  assert.deepEqual(liveFunctions,expectedFunctions,'Deployed function bodies/security settings differ from source');
  const liveAdsFunctions=(await client.query(adsMetadata)).rows,expectedAdsFunctions=(await expected.query(adsMetadata)).rows;
  assert.deepEqual(liveAdsFunctions,expectedAdsFunctions,'Deployed Ads and wallet function bodies/security settings differ from source');
  const liveOwnerAccessFunctions=await ownerAccessFunctionSnapshot(client);
  assert.deepEqual(liveOwnerAccessFunctions,await ownerAccessFunctionSnapshot(expected),'Deployed owner-access routines differ from source');
  await assertOwnerAccessProtections(client,ownerAccessState);
  const missing=(await client.query("select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and c.relrowsecurity and ((n.nspname='public' and c.relname not in ('subscription_owners','project_subscription','subscription_changes','subscription_admin_invites')) or (n.nspname='storage' and c.relname='objects')) and not exists(select 1 from pg_policy p where p.polrelid=c.oid and p.polname='subscription_required' and not p.polpermissive)")).rows;
  assert.deepEqual(missing,[],'Some business tables lack the restrictive expiry policy');
  const missingRuntime=(await client.query("select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and c.relrowsecurity and ((n.nspname='public' and c.relname not in ('subscription_owners','project_subscription','subscription_changes','subscription_admin_invites')) or(n.nspname='storage' and c.relname='objects')) and not exists(select 1 from pg_policy p where p.polrelid=c.oid and p.polname='owner_runtime_required' and not p.polpermissive)")).rows;assert.deepEqual(missingRuntime,[]);
  const settings=(await client.query("select rolconfig from pg_roles where rolname='authenticator'")).rows[0].rolconfig;assert.ok(settings.includes('pgrst.db_pre_request=public.enforce_subscription_request'));
  await assertProductionAdsArtifacts(client,adsState);
  assert.equal((await client.query("select has_schema_privilege('authenticated','owner_private','USAGE') as allowed")).rows[0].allowed,false);
  assert.equal((await client.query("select has_function_privilege('anon','public.owner_project_resources()','EXECUTE') as allowed")).rows[0].allowed,false);
  const session=(await client.query(`select s.id, s.user_id from auth.sessions s join public.subscription_owners o on o.user_id=s.user_id where o.active and (s.not_after is null or s.not_after>now()) order by s.updated_at desc nulls last limit 1`)).rows[0];
  let resourceSnapshot=null;
  if(session){
   await client.query('set role authenticated');await client.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({sub:session.user_id,session_id:session.id,aal:'aal1',role:'authenticated',iat:Math.floor(Date.now()/1000)})]);
   const metrics=(await client.query('select public.owner_project_resources() as value')).rows[0].value;
   const backupConsole=(await client.query('select public.owner_backup_console(1) as value')).rows[0].value;
   assert.ok(metrics.database_bytes>0);assert.ok(Array.isArray(metrics.storage.buckets));assert.equal(metrics.cpu_percent,null);assert.equal(metrics.memory_bytes,null);
   assert.ok(Array.isArray(backupConsole.files));assert.ok(backupConsole.jobs.every(job=>!job.result?.url),'An AAL1 session received a signed download URL');await client.query('reset role');
   resourceSnapshot={checked_at:metrics.checked_at,database_bytes:metrics.database_bytes,storage_bytes:metrics.storage.bytes,storage_objects:metrics.storage.objects,bucket_count:metrics.storage.buckets.length,table_count:metrics.tables.length,safe_cleanup_files:metrics.safe_cleanup.files};
  }
  const accountReadiness=(await client.query(`select (select count(*)::int from public.admins where auth_user_id is null) as unbound_admins, (select count(*)::int from public.captains where active and auth_user_id is null) as unbound_active_captains, (select count(*)::int from public.subscription_owners where active) as active_owners`)).rows[0];
  await client.query('commit');
  const report={sourceCommit:process.env.GITHUB_SHA,adsState,ownerAccessState,ownerAccessFunctionsCompared:liveOwnerAccessFunctions.length,verifiedMigrations,previewOnlyMigrations:adsState==='pre-ads'?plan.previewOnlyFiles:[],migrationStatementsMatch:verifiedMigrations.every(record=>record.statementsRecorded)?true:null,resourceSnapshot,accountReadiness,ownerPrivateSchemaProtected:true,ownerResourceAndBackupRPCsVerified:resourceSnapshot!==null,functions:liveFunctions,adsFunctionsCompared:liveAdsFunctions.length,missingRestrictivePolicies:missing,preRequestHookMatches:true,migrationJournal:journal};
  fs.mkdirSync('artifacts/verification',{recursive:true});fs.writeFileSync('artifacts/verification/subscription-production.json',JSON.stringify(report,null,2)+'\n');
  console.log('Verified production migration identifiers, available migration text, owner/expiry function bodies and security settings, restrictive policies and the API request hook.');
 }finally{if(client)await client.end();await expected.close();}
}
if(require.main===module)main().catch(error=>{const reason=error.code==='ERR_ASSERTION'?String(error.message).split('\n')[0]:String(error.code||'verification_error');console.error('Production subscription verification failed:',reason.slice(0,180));process.exitCode=1;});
module.exports={productionMigrationPlan,assertProductionJournal};
