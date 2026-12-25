// The rollbacks of the pricing and customer store migrations (docs/verification/20261225210000- to 214000-rollback.sql),
// newest first, bring back every function, table and trigger the chain had before them, and keep her store and her prices.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {company,id}=require('./goals-fixture.cjs');

const root=path.resolve(__dirname,'..'), NEW=['20261225214000','20261225213000','20261225212000','20261225211000','20261225210000'];
const files=fs.readdirSync(path.join(root,'supabase/migrations')).filter(f=>f.endsWith('.sql')).sort();
const shape=async db=>({
 functions:(await db.query(`select p.oid::regprocedure::text sig,md5(pg_get_functiondef(p.oid)) body,p.proacl::text acl from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname in ('public','naturecare_private') and p.prokind in ('f','p') order by 1`)).rows,
 columns:(await db.query(`select table_schema||'.'||table_name||'.'||column_name c from information_schema.columns where table_schema in ('public','naturecare_private') order by 1`)).rows.map(r=>r.c),
 triggers:(await db.query("select tgrelid::regclass::text||' '||tgname t from pg_trigger where not tgisinternal order by 1")).rows.map(r=>r.t),
});

test('the five rollbacks bring the schema back, keep every price, and show no offer she had stopped',async t=>{
 const older=files.filter(f=>f<NEW.at(-1)), newer=files.filter(f=>NEW.some(v=>f.startsWith(v)));
 assert.equal(newer.length,5);
 const [before,c]=await Promise.all([company('rba','',{migrationFiles:older}),company('rbb','',{migrationFiles:[...older,...newer]})]);
 t.after(()=>Promise.all([before.db.close(),c.db.close()]));
 await c.marketer('Mira',id(20),id(120),'Mira','0900000401',c.teams.A,'sup');
 const mine=(sql,args)=>c.call('Mira',sql,args);
 await mine('select marketer_save_profit($1,20)',[id(1)]);await mine('select marketer_save_profit($1,5)',[id(4)]);
 let s=await mine('select showcase_open()');
 const offer=(o,p)=>({id:o,kind:'discount',product_id:p,discount_type:'amount',discount_value:2,ends_at:null});
 s=await mine('select showcase_save($1::jsonb,$2)',[JSON.stringify({...s.draft,offers:[offer('a',id(1)),offer('b',id(4))]}),s.draft_revision]);
 s=(await mine('select showcase_publish($1)',[s.draft_revision])).state;
 s=await mine("select showcase_offer_action('a','pause',$1)",[s.draft_revision]);
 await mine('select seller_pricing_template($1::jsonb)',[JSON.stringify({action:'save',id:randomUUID(),name:'قالب',limits:[1,2,3,4,5],values:[6,5,4,3,2,1]})]);
 const prices=await mine('select marketer_profit_preferences()');
 await c.db.exec('reset role');
 for(const v of NEW)await c.db.exec(fs.readFileSync(path.join(root,`docs/verification/${v}-rollback.sql`),'utf8'));
 await before.db.exec('reset role');
 const [was,is]=await Promise.all([shape(before.db),shape(c.db)]);
 assert.deepEqual(is.columns,was.columns);assert.deepEqual(is.triggers,was.triggers);assert.deepEqual(is.functions,was.functions);
 assert.deepEqual(await mine('select marketer_profit_preferences()'),prices);
 await c.db.exec('reset role;set role anon');
 const store=(await c.db.query('select customer_store($1) r',[s.store.code])).rows[0].r;
 assert.deepEqual([store.products.map(p=>p.price).sort(),store.offers.map(o=>o.id)],[[130,60],['b']]);
});
