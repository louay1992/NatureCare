/* Generate a reviewable atomic SQL release. This command never connects to production. */
const fs=require('node:fs'),path=require('node:path'),{createHash}=require('node:crypto');
const {bootstrap}=require('../tests/database-fixture.cjs');
const releases=['20261128144901_naturecare_commerce_foundation.sql','20261128145100_naturecare_marketer_order_bridge.sql'];
(async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();const stopped=Symbol('baseline-complete');
 try{
  try{await bootstrap(db,{beforeMigration:file=>{if(file===releases[0])throw stopped;}});}catch(e){if(e!==stopped)throw e;}
  const names=['deliver_order','assign_order','edit_order','trg_dup_guard','admin_profit_items'];
  const fingerprints=(await db.query("select p.proname,pg_get_function_identity_arguments(p.oid) args,md5(p.prosrc) hash from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=any($1::text[]) order by p.proname",[names])).rows;
  const baseJournal=fs.readdirSync('supabase/migrations').sort().filter(f=>!releases.includes(f)).map(f=>({version:f.slice(0,14),name:f.slice(15,-4)}));
  const quote=s=>"'"+s.replaceAll("'","''")+"'";
  let sql=`begin;\nset local lock_timeout='5s';\nset local statement_timeout='90s';\nselect pg_advisory_xact_lock(61373,1);\n`;
  sql+=`do $preflight$ begin\n if (select jsonb_agg(jsonb_build_object('version',version,'name',name) order by version) from supabase_migrations.schema_migrations) is distinct from ${quote(JSON.stringify(baseJournal))}::jsonb then raise exception 'Migration journal differs from the reviewed baseline'; end if;\n`;
  for(const f of fingerprints)sql+=` if (select md5(prosrc) from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname='public' and p.proname=${quote(f.proname)} and pg_get_function_identity_arguments(p.oid)=${quote(f.args)}) is distinct from ${quote(f.hash)} then raise exception 'Function drift: ${f.proname}'; end if;\n`;
  sql+='end $preflight$;\n';
  const hashes={};
  for(const file of releases){const text=fs.readFileSync(path.join('supabase/migrations',file),'utf8');if(text.includes('$commerce_source$'))throw Error('SQL delimiter collision');hashes[file]=createHash('sha256').update(text).digest('hex');sql+='\n'+text+`\ninsert into supabase_migrations.schema_migrations(version,name,statements) values (${quote(file.slice(0,14))},${quote(file.slice(15,-4))},array[$commerce_source$${text}$commerce_source$]);\n`;}
  sql+="commit;\nselect version,name from supabase_migrations.schema_migrations order by version desc limit 2;\n";
  fs.mkdirSync('artifacts',{recursive:true});fs.writeFileSync('artifacts/naturecare-commerce-release.sql',sql);fs.writeFileSync('artifacts/naturecare-commerce-release.json',JSON.stringify({baseJournal,fingerprints,migrations:hashes,releaseSha256:createHash('sha256').update(sql).digest('hex')},null,2)+'\n');
  console.log('Prepared atomic release with complete baseline journal and function-drift guards. SQL bytes:',Buffer.byteLength(sql));
 }finally{await db.close();}
})().catch(e=>{console.error(e);process.exitCode=1;});
