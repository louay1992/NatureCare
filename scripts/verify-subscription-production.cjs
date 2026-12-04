/* Read-only verification using the existing production DB secret. Never print connection details or business data. */
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const {Client}=require('pg');
const {bootstrap}=require('../tests/database-fixture.cjs');
const names=['subscription_is_current','subscription_access','enforce_subscription_request','get_subscription','is_admin','has_perm','my_captain_id','native_push_targets','web_push_targets','owner_project_resources','owner_backup_console','owner_request_backup','owner_runtime_available','owner_admin_invites','owner_update_admin_profile','owner_begin_admin_email_change','owner_prepare_admin_delete','owner_admin_delete_target','owner_finish_admin_delete','complete_admin_setup','protect_owner_auth_delete','owner_storage_file_available'];
const metadata=`select n.nspname as schema,p.proname as name,pg_get_function_identity_arguments(p.oid) as args,md5(p.prosrc) as body_md5,p.prosecdef as security_definer,p.proconfig as config from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','owner_private') and p.proname=any($1::text[]) order by n.nspname,p.proname,pg_get_function_identity_arguments(p.oid)`;
const migrations=path.join(__dirname,'../supabase/migrations');
const migrationFiles=fs.readdirSync(migrations).filter(file=>/^\d{14}_.+\.sql$/.test(file)).sort();
function productionMigrationPlan(files){
 // The reviewed Ads launch is limited to preview. Change this list as part of a separately approved production release.
 const previewOnlyFiles=[
  '20261204120000_ads_funding.sql',
  '20261204120100_ads_creative_storage.sql',
  '20261204120200_ads_wallet_statement.sql',
  '20261204120300_ads_order_attribution.sql',
  '20261204120400_ads_meta_connect.sql',
  '20261204120500_ads_ad_accounts.sql',
 ];
 for(const file of previewOnlyFiles)assert.ok(files.includes(file),`Missing reviewed preview migration: ${file}`);
 const productionFiles=files.filter(file=>!previewOnlyFiles.includes(file)).sort();
 const sourceJournal=productionFiles.map(file=>({version:file.slice(0,14),name:file.slice(15,-4)}));
 return {sourceJournal,previewOnlyFiles,productionFiles};
}
function assertProductionJournal(journal,expectedSources){
 assert.deepEqual(journal.map(({version,name})=>({version,name})),expectedSources,'Production migration versions or names differ from GitHub');
}
async function main(){
 const {sourceJournal,previewOnlyFiles,productionFiles}=productionMigrationPlan(migrationFiles);
 const releaseFiles=migrationFiles.filter(file=>file>='20261127173253');
 const releaseSources=new Map();
 for(const file of releaseFiles){
  const source=fs.readFileSync(path.join(migrations,file),'utf8');
  if(!previewOnlyFiles.includes(file))releaseSources.set(file.slice(0,14),source);
  // Compare across the full RPC name set to detect preview functions even if their journal entries are missing.
  for(const match of source.matchAll(/\bcreate(?:\s+or\s+replace)?\s+function\s+(?:(?:public|owner_private)\.)?([a-z][a-z0-9_]+)\s*\(/gi))names.push(match[1]);
 }
 let credential=(process.env.SUPABASE_DB_URL||'').trim();
 if (/^(["']).*\1$/.test(credential)) credential=credential.slice(1,-1);
 if(!credential||/[\r\n\0]/.test(credential))throw Error('Missing or invalid production connection setting');
 const project='kppfaheorfkpifihjcpw';
 const isUri=credential.includes('://');
 const match=isUri?credential.match(/^(?:postgresql|postgres):\/\/([^:]+):(.+)@([a-z0-9.-]+)(?::5432)?\/postgres(?:\?[^#\s]*)?$/):null;
 if(isUri&&!match)throw Error('Invalid production PostgreSQL connection URI');
 const [,encodedUser,encodedPassword,host]=match??[null,`postgres.${project}`,credential,'aws-1-eu-central-1.pooler.supabase.com'];
 const user=decodeURIComponent(encodedUser),password=isUri?decodeURIComponent(encodedPassword):encodedPassword;
 if(/^\[?your[_-](?:database[_-])?password\]?$/i.test(password))throw Error('Production database password is still a placeholder');
 assert.ok(host===`db.${project}.supabase.co`&&user==='postgres'||host.endsWith('.pooler.supabase.com')&&user===`postgres.${project}`,'Unexpected database destination');
 const connectionOptions={host,port:5432,database:'postgres',user,password,ssl:{ca:fs.readFileSync(path.join(__dirname,'backup/supabase-prod-ca.crt'),'utf8'),rejectUnauthorized:true},connectionTimeoutMillis:15000,statement_timeout:15000};
 let client=new Client(connectionOptions);
 const {PGlite}=await import('@electric-sql/pglite'),expected=new PGlite();
 try{
  await bootstrap(expected,{migrationFiles:productionFiles});
  try{await client.connect();}catch(error){
   if(error.code!=='28P01'||!isUri||!encodedPassword.startsWith('[')||!encodedPassword.endsWith(']'))throw error;
   await client.end();client=new Client({...connectionOptions,password:password.slice(1,-1)});await client.connect();
  }
  await client.query('set default_transaction_read_only=on');
  let records;
  for(let attempt=0;attempt<60;attempt++){
   records=(await client.query('select version,name,statements from supabase_migrations.schema_migrations where version=any($1::text[]) order by version',[[...releaseSources.keys()]])).rows;
   if(records.length===releaseSources.size)break;
   if(attempt<59)await new Promise(resolve=>setTimeout(resolve,5000));
  }
  assert.equal(records.length,releaseSources.size,'Supabase has not recorded every release migration');
  const canonical=text=>text.replace(/--[^\n]*/g,'').replace(/[\s;]/g,'');
  const verifiedMigrations=records.map(record=>{
   const source=releaseSources.get(record.version);
   const statementsRecorded=Array.isArray(record.statements)&&record.statements.length>0;
   if(statementsRecorded)assert.equal(canonical(record.statements.join('\n')),canonical(source),'Live migration statements differ from source: '+record.version);
   return {version:record.version,name:record.name,statementsRecorded,sourceSHA256:require('node:crypto').createHash('sha256').update(source).digest('hex')};
  });
  const liveFunctions=(await client.query(metadata,[names])).rows,expectedFunctions=(await expected.query(metadata,[names])).rows;
  assert.deepEqual(liveFunctions,expectedFunctions,'Deployed function bodies/security settings differ from source');
  const missing=(await client.query("select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and c.relrowsecurity and ((n.nspname='public' and c.relname not in ('subscription_owners','project_subscription','subscription_changes','subscription_admin_invites')) or (n.nspname='storage' and c.relname='objects')) and not exists(select 1 from pg_policy p where p.polrelid=c.oid and p.polname='subscription_required' and not p.polpermissive)")).rows;
  assert.deepEqual(missing,[],'Some business tables lack the restrictive expiry policy');
  const missingRuntime=(await client.query("select n.nspname,c.relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where c.relkind in ('r','p') and c.relrowsecurity and ((n.nspname='public' and c.relname not in ('subscription_owners','project_subscription','subscription_changes','subscription_admin_invites')) or(n.nspname='storage' and c.relname='objects')) and not exists(select 1 from pg_policy p where p.polrelid=c.oid and p.polname='owner_runtime_required' and not p.polpermissive)")).rows;assert.deepEqual(missingRuntime,[]);
  const settings=(await client.query("select rolconfig from pg_roles where rolname='authenticator'")).rows[0].rolconfig;assert.ok(settings.includes('pgrst.db_pre_request=public.enforce_subscription_request'));
  const journal=(await client.query("select version,name,md5(array_to_string(statements,'')) as statements_md5 from supabase_migrations.schema_migrations order by version")).rows;
  assertProductionJournal(journal,sourceJournal);
  const previewArtifacts=(await client.query(`select
   to_regclass('naturecare_private.ads_settings') is not null as ads_settings,
   to_regprocedure('naturecare_private.statement_json_before_ads(uuid)') is not null as ads_statement,
   to_regclass('naturecare_private.ads_order_attribution') is not null as ads_attribution,
   to_regclass('naturecare_private.ads_meta_attempts') is not null as ads_meta_connect,
   exists(select 1 from pg_constraint where conrelid='naturecare_private.ledger_entries'::regclass
     and conname='ledger_entries_kind_check' and position('ad_campaign_' in pg_get_constraintdef(oid))>0) as ads_ledger,
   exists(select 1 from storage.buckets where id='ads-creatives') as ads_storage`)).rows[0];
  assert.ok(Object.values(previewArtifacts).every(present=>!present),'Production contains artifacts from a preview-only migration');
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
  const report={sourceCommit:process.env.GITHUB_SHA,verifiedMigrations,previewOnlyMigrations:previewOnlyFiles,migrationStatementsMatch:verifiedMigrations.every(record=>record.statementsRecorded)?true:null,resourceSnapshot,accountReadiness,ownerPrivateSchemaProtected:true,ownerResourceAndBackupRPCsVerified:resourceSnapshot!==null,functions:liveFunctions,missingRestrictivePolicies:missing,preRequestHookMatches:true,migrationJournal:journal};
  fs.mkdirSync('artifacts/verification',{recursive:true});fs.writeFileSync('artifacts/verification/subscription-production.json',JSON.stringify(report,null,2)+'\n');
  console.log('Verified production migration identifiers, available migration text, owner/expiry function bodies and security settings, restrictive policies and the API request hook.');
 }finally{await client.end();await expected.close();}
}
if(require.main===module)main().catch(error=>{console.error('Production subscription verification failed:',String(error.code||error.message).slice(0,180));process.exitCode=1;});
module.exports={productionMigrationPlan,assertProductionJournal};
