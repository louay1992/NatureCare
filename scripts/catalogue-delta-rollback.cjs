#!/usr/bin/env node
/* Generates docs/verification/catalogue-delta-rollback.sql (catalogue-delta spec §16): the rollback of the change-only
   catalogue sync, 20261222100000 to the last of its corrections (20261222…_catalogue_… and 202612232…_catalogue_…). It runs the migration chain on
   PGlite, reads every function, relation, index and trigger of public and naturecare_private just before 20261222100000
   and again after the last one, and writes the difference as SQL (what a migration of other work between them did is
   kept):
   - the night jobs (the shards' too) unscheduled where pg_cron exists;
   - a guard: every function the script restores must still have the body the stage left (md5 of its source), so a
     later migration that changed one of them stops the rollback instead of being silently undone;
   - the triggers the chain added, dropped;
   - every function it changed, back to its previous definition (pg_get_functiondef), with its previous grants;
   - every function, procedure, index and table it added, dropped.
   The same way it writes docs/verification/catalogue-night-locks-rollback.sql, which undoes only the night jobs'
   correction 20261223230500 and leaves the sync in place (production has run the eight since 22 December 2026).
   tests/catalogue-delta-rollback.test.cjs runs both after the chain and checks the schema and every old answer.
   Usage: node scripts/catalogue-delta-rollback.cjs   (writes both files; run from the repository root) */
const fs=require('node:fs');
const path=require('node:path');
const crypto=require('node:crypto');
const {bootstrap}=require('../tests/database-fixture.cjs');

const FIRST='20261222100000_catalogue_rank_snapshot.sql';
// The stage's last migration: the cron's, or a later correction (the wait answers', the label requests', the night jobs').
const ofStage=f=>/^(20261222\d{6}|202612232\d{5})_catalogue_\w+\.sql$/.test(f);
const LAST=fs.readdirSync(path.join(__dirname,'../supabase/migrations')).filter(ofStage).sort().at(-1);
const NIGHT='20261223230500_catalogue_night_locks.sql';
const VERIFICATION=path.join(__dirname,'../docs/verification');
const STAGE={first:FIRST,last:LAST,out:path.join(VERIFICATION,'catalogue-delta-rollback.sql'),
 what:'the change-only catalogue sync',
 after:['-- After it: new apps get PGRST202 from the sync RPCs and fall back to the old ones; old apps are unaffected; ranks are',
  '-- live again.']};
const NIGHT_ONLY={first:NIGHT,last:NIGHT,out:path.join(VERIFICATION,'catalogue-night-locks-rollback.sql'),
 what:"the night jobs' correction alone",
 after:['-- After it: the sync, its data and every answer stay as they are; the night jobs are stopped and have the locks of',
  '-- 20261222104000 again, whose end of the night and prune can deadlock (docs/catalogue-night-jobs.ar.md). Run it only when no',
  '-- night job runs (the same document, section 3).']};
const S=`n.nspname in ('public','naturecare_private')`;
const md5=s=>crypto.createHash('md5').update(s,'utf8').digest('hex');

// Names are read with an empty search_path, so every one of them is schema-qualified.
async function snapshot(db){
 const path0=(await db.query('select current_setting(\'search_path\') p')).rows[0].p;
 await db.query("select set_config('search_path','',false)");
 try{return await read(db);}finally{await db.query("select set_config('search_path',$1,false)",[path0]);}
}
async function read(db){
 const q=async s=>(await db.query(s)).rows;
 const functions=new Map((await q(`select p.oid::regprocedure::text sig,p.prokind kind,pg_get_functiondef(p.oid) def,md5(p.prosrc) src,
   pg_get_function_arguments(p.oid) args,pg_get_function_result(p.oid) ret,coalesce(p.proacl::text,'') acl,p.proowner::regrole::text owner,
   coalesce((select json_agg(json_build_object('grantee',case when a.grantee=0 then 'public' else a.grantee::regrole::text end,'priv',a.privilege_type)
     order by a.grantee,a.privilege_type) from aclexplode(p.proacl) a where a.grantee<>p.proowner),'[]') grants
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where ${S}`)).map(r=>[r.sig,r]));
 const relations=new Map((await q(`select c.oid::regclass::text rel,c.relkind kind from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where ${S} and c.relkind in ('r','v','m','p')`)).map(r=>[r.rel,r]));
 const indexes=new Map((await q(`select schemaname||'.'||indexname name,tablename,indexdef from pg_indexes
  where schemaname in ('public','naturecare_private')`)).map(r=>[r.name,r]));
 const triggers=new Map((await q(`select quote_ident(t.tgname)||' on '||c.oid::regclass::text name,pg_get_triggerdef(t.oid) def
  from pg_trigger t join pg_class c on c.oid=t.tgrelid join pg_namespace n on n.oid=c.relnamespace where ${S} and not t.tgisinternal`)).map(r=>[r.name,r]));
 return {functions,relations,indexes,triggers};
}

const grantsSql=(f)=>{
 const what=`${f.kind==='p'?'procedure':'function'} ${f.sig}`;
 return [`revoke all on ${what} from public, anon, authenticated, service_role;`,
  ...f.grants.map(g=>`grant ${g.priv.toLowerCase()} on ${what} to ${g.grantee};`)].join('\n');
};

async function generate({first,last,what,after}=STAGE){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 const files=fs.readdirSync(path.join(__dirname,'../supabase/migrations')).sort().filter(f=>f.endsWith('.sql')&&f<=last);
 let pre,open;
 // A migration of other work between the stage's own (20261222110000): what it did stays, so it becomes part of the
 // state the script goes back to. If the stage had changed the same object before it, the two cannot be told apart.
 const close=async()=>{
  if(!open)return;
  const now=await snapshot(db);
  for(const k of Object.keys(now))for(const name of new Set([...open.at[k].keys(),...now[k].keys()])){
   const a=JSON.stringify(open.at[k].get(name)),b=now[k].get(name);
   if(a===JSON.stringify(b))continue;
   if(a!==JSON.stringify(pre[k].get(name)))throw new Error(`${open.file} changes ${name}, which the stage changed before it`);
   if(b)pre[k].set(name,b);else pre[k].delete(name);
  }
  open=null;
 };
 await bootstrap(db,{availability:true,migrationFiles:files,beforeMigration:async file=>{
  await close();
  if(file===first)pre=await snapshot(db);
  else if(pre&&!ofStage(file))open={file,at:await snapshot(db)};
 }});
 if(!pre)throw new Error(`${first} is not in the chain`);
 const post=await snapshot(db);
 await db.close();

 const out=[];
 const added=[...post.functions.values()].filter(f=>!pre.functions.has(f.sig));
 const changed=[...pre.functions.values()].filter(f=>{const p=post.functions.get(f.sig);return !p||p.def!==f.def||p.acl!==f.acl;});
 out.push(`-- Rollback of ${what}, ${first===last?first:`${first} to ${last}`} (catalogue-delta spec §16).`,
  '-- Generated by scripts/catalogue-delta-rollback.cjs from the migration chain (do not edit by hand; regenerate it when a',
  '-- migration of the stage changes). The previous bodies are pg_get_functiondef output taken just before the first',
  '-- migration. Run it in one transaction, on preview first, with the same md5 guard as a migration; it stops at the guard',
  '-- if a later migration changed a function it restores. tests/catalogue-delta-rollback.test.cjs runs it after the chain',
  '-- and checks every function, grant, table, index, trigger and old catalogue answer against the state before the stage.',
  ...after,
  '-- It locks tables that every order and every catalogue read use. When a session holds one of them, it gives up after 3 s',
  '-- with nothing done, instead of keeping them all behind it: run it again then.',
  "begin;\nset local lock_timeout = '3s';",'',
  '-- 1. The night jobs, where pg_cron exists.',
  `do $$ begin
  if pg_catalog.to_regclass('cron.job') is not null and pg_catalog.to_regprocedure('cron.unschedule(bigint)') is not null then
    perform cron.unschedule(j.jobid) from cron.job j where j.jobname in ('naturecare-catalogue-nightly', 'naturecare-catalogue-prune')
      or j.jobname like 'naturecare-catalogue-nightly-%';
  end if;
end $$;`,'',
  '-- 2. Guard: the functions restored below still have the bodies the stage left.',
  'do $$ declare v text; begin',
  '  select string_agg(x.sig, \', \') into v from (values');
 const guarded=changed.filter(f=>post.functions.has(f.sig));
 out.push(guarded.map(f=>`    ('${f.sig.replace(/'/g,"''")}', '${post.functions.get(f.sig).src}')`).join(',\n')
  +`) x(sig, src)\n    left join pg_catalog.pg_proc p on p.oid = pg_catalog.to_regprocedure(x.sig)
  where p.oid is null or pg_catalog.md5(p.prosrc) <> x.src;
  if v is not null then raise exception 'catalogue rollback: changed after ${last}: %. Regenerate the script.', v; end if;
end $$;`,'');
 const newTriggers=[...post.triggers.keys()].filter(name=>!pre.triggers.has(name));
 if(newTriggers.length)out.push('-- 3. The capture triggers.');
 for(const name of newTriggers)out.push(`drop trigger if exists ${name};`);
 if(newTriggers.length)out.push('');
 out.push('-- 4. The previous definitions and grants.');
 for(const f of changed){
  const p=post.functions.get(f.sig);
  const replace=p&&p.args===f.args&&p.ret===f.ret&&p.kind===f.kind;
  if(p&&!replace)out.push(`drop ${p.kind==='p'?'procedure':'function'} ${f.sig};`);
  out.push(f.def.trimEnd()+';');
  if(!p||!replace||p.acl!==f.acl)out.push(grantsSql(f));
  out.push('');
 }
 out.push('-- 5. What the stage added.');
 const replaced=new Set(changed.filter(f=>{const p=post.functions.get(f.sig);return p&&!(p.args===f.args&&p.ret===f.ret&&p.kind===f.kind);}).map(f=>f.sig));
 for(const f of added.sort((a,b)=>a.sig.localeCompare(b.sig)))if(!replaced.has(f.sig))out.push(`drop ${f.kind==='p'?'procedure':'function'} if exists ${f.sig};`);
 const newRels=[...post.relations.values()].filter(r=>!pre.relations.has(r.rel));
 for(const [name,ix] of post.indexes)if(!pre.indexes.has(name)&&!newRels.some(r=>r.rel.split('.').pop()===ix.tablename))out.push(`drop index if exists ${name};`);
 for(const r of newRels.sort((a,b)=>a.rel.localeCompare(b.rel)))out.push(`drop ${r.kind==='v'?'view':r.kind==='m'?'materialized view':'table'} if exists ${r.rel};`);
 out.push('','commit;','');
 const removedTables=[...pre.relations.keys()].filter(r=>!post.relations.has(r));
 if(removedTables.length)throw new Error(`the chain dropped relations the script cannot restore: ${removedTables.join(', ')}`);
 return out.join('\n');
}

if(require.main===module){
 (async()=>{for(const plan of [STAGE,NIGHT_ONLY]){
  const sql=await generate(plan);fs.writeFileSync(plan.out,sql);
  console.log(`wrote ${path.relative(process.cwd(),plan.out)} (${sql.length} bytes, md5 ${md5(sql)})`);
 }})().catch(e=>{console.error(e);process.exit(1);});
}
module.exports={generate,snapshot,ofStage,FIRST,LAST};
