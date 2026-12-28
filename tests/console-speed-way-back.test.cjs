// «To go back» of the console's packages «answering the customer» (030500), «speed of work» (035000) and «what waits for you»
// (080000), as each migration says it: done from the last to the first, it leaves the functions, grants, tables, indexes, triggers
// and console rights there were before each of them.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap}=require('./database-fixture.cjs');

const dir=path.join(__dirname,'../supabase/migrations'),read=file=>fs.readFileSync(path.join(dir,file),'utf8');
const FILES=['20261231030000_console_search.sql','20261231031000_console_order_appointment.sql','20261231032000_quick_search_answer.sql','20261231033000_followup_result.sql','20261231034000_known_customer.sql',
 '20261231035000_order_batches.sql','20261231035200_order_undo.sql','20261231035400_order_captains.sql','20261231035600_product_prices.sql','20261231035800_list_sorts.sql',
 '20261231080000_stock_low_rule.sql','20261231081000_console_waiting_work.sql','20261231082000_console_notifications.sql','20261231083000_audit_log_changes.sql'];
const PICTURE=`select 'function' kind,p.oid::regprocedure::text name,pg_get_functiondef(p.oid)||coalesce(p.proacl::text,'') body from pg_proc p where p.pronamespace in ('public'::regnamespace,'naturecare_private'::regnamespace) and p.prokind='f'
 union all select 'table',c.oid::regclass::text,concat_ws(' ',c.relkind,c.relrowsecurity,c.relacl) from pg_class c where c.relnamespace in ('public'::regnamespace,'naturecare_private'::regnamespace) and c.relkind in ('r','v','m')
 union all select 'index',indexrelid::regclass::text,pg_get_indexdef(indexrelid) from pg_index where indrelid in (select oid from pg_class where relnamespace in ('public'::regnamespace,'naturecare_private'::regnamespace))
 union all select 'trigger',tgrelid::regclass::text||'.'||tgname,pg_get_triggerdef(oid) from pg_trigger where not tgisinternal
 union all select 'right',rpc,to_jsonb(a)::text from naturecare_private.console_rpc_access a order by 1,2`;
// The statements of the note, and the blocks of the file with «old» and «new» exchanged, the last first.
const note=file=>read(file).split(/^(?!--)/m)[0].split(/-- To go back[^:]*:/)[1].replace(/^--/gm,'');
const drops=file=>[...note(file).matchAll(/^\s*(?:\d\. )?((?:drop|delete)\s[^;]*;)/gm)].map(m=>m[1]).join('\n');
const block=/do \$migration\$[\s\S]*?end \$migration\$;/g;
const turned=file=>read(file).match(block).reverse().map(b=>{
 const t=b.replace(/\bold (text(?:\[\])? :=)/,'@ $1').replace(/\bnew (text(?:\[\])? :=)/,'old $1').replace('@ ','new ');
 assert.notEqual(t,b);return t;}).join('\n');
const made=(file,name)=>read(file).match(new RegExp('create (?:or replace )?function '+name.replaceAll('.','\\.')+'\\([\\s\\S]*?\\n(?:\\); )?(?:end )?\\$\\$;'))[0].replace(/^create (?:or replace )?/,'create or replace ');
const swapped=(text,a,b)=>{const t=text.replace(a,'\0').replace(b,a).replace('\0',b);assert.notEqual(t,text);return t;};
const from=(version,name)=>made(fs.readdirSync(dir).find(f=>f.startsWith(version)),name);
const verified=name=>()=>fs.readFileSync(path.join(__dirname,'../docs/verification',name),'utf8');
const back={
 '20261231083000_audit_log_changes.sql':drops,
 '20261231082000_console_notifications.sql':drops,
 '20261231081000_console_waiting_work.sql':verified('console-waiting-work-rollback.sql'),
 '20261231080000_stock_low_rule.sql':verified('stock-low-rule-rollback.sql'),
 '20261231035800_list_sorts.sql':file=>{const text=read(file),patch=text.match(block)[0],t=patch.replace('x(target, old, new, n)','x(target, new, old, n)');assert.notEqual(t,patch);
  return text.match(/-- To go back: (drop function [\s\S]*?;)/)[1].replace(/^--/gm,'')+t+text.match(/drop function naturecare_private\.list_column[^;]*;/)[0];},
 '20261231035600_product_prices.sql':file=>turned(file)+drops(file),
 '20261231035400_order_captains.sql':drops,
 '20261231035200_order_undo.sql':file=>made('20261231035000_order_batches.sql','naturecare_private.console_only_step')+turned(file)+drops(file),
 // captain_postpone_order: the definition of the first file the note names, then the blocks of the others that patch it.
 '20261231035000_order_batches.sql':file=>{
  const [first,...later]=note(file).match(/\b\d{14}\b/g).map(n=>fs.readdirSync(dir).find(f=>f.startsWith(n)));
  const his=later.map(f=>read(f).match(block).join('\n').replace(/^.*'public\.captain_set_call_reminder.*\n/m,'')).join('\n');
  return made(first,'public.captain_postpone_order')+his+turned(file)+drops(file);},
 '20261231034000_known_customer.sql':drops,
 '20261231033000_followup_result.sql':file=>from('20261201000000','public.admin_followups')+from('20261222195000','naturecare_private.customer_window_set_at')+turned(file)+drops(file),
 '20261231032000_quick_search_answer.sql':file=>swapped(read(file).match(block)[0],'old_part constant','new_part constant'),
 '20261231031000_console_order_appointment.sql':file=>from('20261224023000','naturecare_private.order_row')+drops(file),
 '20261231030000_console_search.sql':file=>swapped(read(file).match(block)[0],'x(target, old, new','x(target, new, old')
  +[...read(file).matchAll(/^create function (naturecare_private\.\w+\([^)]*\))/gm)].map(m=>'drop function '+m[1].replace(/p_\w+ /g,'')+';').join('\n'),
};

test('each migration of the package can be taken back as it says, and leaves what there was',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();t.after(()=>db.close());
 const before={},picture=async()=>new Map((await db.query(PICTURE)).rows.map(r=>[r.kind+' '+r.name,r.body]));
 // A later migration of other work would have to go back first, so only these are applied from the first of them on.
 await bootstrap(db,{migrationFiles:fs.readdirSync(dir).sort().filter(f=>f<FILES[0]||FILES.includes(f)),beforeMigration:async file=>{if(FILES.includes(file))before[file]=await picture();}});
 for(const file of [...FILES].reverse())await t.test(file,async()=>{
  await db.exec(back[file](file));
  const now=await picture(),was=before[file];
  assert.deepEqual([...now.keys()].filter(k=>!was.has(k)),[],'left behind');assert.deepEqual([...was.keys()].filter(k=>!now.has(k)),[],'lost');
  assert.deepEqual([...was.keys()].filter(k=>was.get(k)!==now.get(k)),[],'changed');
 });
});
