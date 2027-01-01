// Run the installed definitions and their replacements on the same data and transaction clock.
// Compare the text rather than objects so ordering and numeric representation are checked too.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {chainAround,D}=require('./support/catalogue-delta-fixture.cjs');
const migration=fs.readdirSync(path.join(__dirname,'../supabase/migrations')).find(f=>/_catalogue_read_cost\.sql$/.test(f));
const rollback=fs.readFileSync(path.join(__dirname,'../docs/verification/catalogue-read-cost-rollback.sql'),'utf8');
const bodies=`select p.proname,p.prosrc,p.provolatile,p.prosecdef,p.proconfig::text,p.proacl::text,l.lanname
 from pg_proc p join pg_language l on l.oid=p.prolang where p.oid in (
 'naturecare_private.customer_store_before_threshold(text)'::regprocedure,
 'naturecare_private.catalogue_label_multi()'::regprocedure,
 'public.marketer_availability_catalogue()'::regprocedure) order by 1`;

async function seed(c){
 await c.raw(`update naturecare_private.marketer_tier_versions set enabled=true,bands='[{"until":null,"rate":20}]' where revision=1`);
 // Two provinces with two serving warehouses each; one repeats the same warehouse.
 const p=[await c.save('province',null,{name:'Read Cost A'}),await c.save('province',null,{name:'Read Cost B'})];
 await c.raw(`insert into warehouses(id,name,province_id) values ($1,'Read warehouse A',$3),($2,'Read warehouse B',$4)`,[D(950),D(951),...p]);
 await c.raw(`insert into captains(id,name,phone,email,warehouse_id,delivery_fee,active)
  values($1,'Read A','0945009921','read1@test',$3,0,true),($2,'Read B','0945009922','read2@test',$4,0,true)`,[D(952),D(953),D(950),D(951)]);
 for(const i of [0,1]){
  const areas=[];
  for(const k of [0,1])areas.push(await c.save('area',null,{name:'Read '+i+' '+k,province_id:p[k],delivery_fee:4}));
  if(!i)areas.push(await c.save('area',null,{name:'Read duplicate',province_id:p[i],delivery_fee:4}));
  await c.call('admin','select save_captain_areas($1,$2,$3)',[D(952+i),areas,[]]);
 }
 await c.raw(`with stores as (select store_id,row_number() over(order by store_id) n from seller_showcases)
  update seller_showcases sc set prices=coalesce((select jsonb_object_agg(id,3) from
    (select id from products order by id limit case s.n when 1 then 0 when 2 then 40 else 9999 end) picked),'{}')
    || '{"bad-key":3,"FFFFFFFF-FFFF-FFFF-FFFF-FFFFFFFFFFFF":1,"ffffffff-ffff-ffff-ffff-fffffffffffe":2}'::jsonb,
    published=coalesce(sc.published,'{}')||jsonb_build_object('hidden',jsonb_build_array($1::text))
    from stores s where s.store_id=sc.store_id`,[c.bulk[0]]);
 await c.raw("update seller_stores set status='active',published_revision=1");
}
async function read(c){
 const out={};
 for(const role of ['A1','sup'])out[role]=await c.call(role,'select marketer_availability_catalogue()::text');
 out.admin=await c.call('admin','select admin_catalogue()::text');
 out.multi=await c.one('select naturecare_private.catalogue_label_multi()::text');
 for(const {code} of await c.raw('select code from seller_stores order by code'))
  out['store '+code]=await c.call('anon','select customer_store($1)::text',[code]);
 return out;
}

test('catalogue read cost | unchanged store, admin, availability, sync, rights and rollback',async t=>{
 assert.ok(migration);
 let original,initial;
 const {c,state}=await chainAround(t,{before:migration,until:migration,inside:async c=>{
  original=await c.raw(bodies);
  initial=await c.one('select naturecare_private.catalogue_label_multi()::text');
  await seed(c);
  return read(c);
 }});
 assert.ok(JSON.parse(state.multi).length>=2);
 assert.notEqual(state.multi,initial);
 for(const role of ['A1','sup'])assert.deepEqual(JSON.parse(state[role]).multi_provinces,JSON.parse(state.multi));
 assert.ok(JSON.parse(state.admin).products.length>300);
 const pages=Object.entries(state).filter(([k])=>k.startsWith('store ')).map(([,s])=>JSON.parse(s));
 assert.ok(pages.some(s=>s.products?.length>100));
 assert.ok(pages.some(s=>s.products?.length===0));
 const fresh=await c.raw(bodies);
 const rights=fs=>fs.map(({prosrc,lanname,...r})=>r);
 assert.deepEqual(rights(fresh),rights(original));
 assert.ok(fresh.every((f,i)=>f.prosrc!==original[i].prosrc));
 await c.db.exec("set local track_functions='all'");
 const calls=()=>c.one(`select coalesce(sum(calls),0)::int from pg_stat_xact_user_functions where funcname='province_multi_warehouse'`);
 const n=await calls();
 const after=await read(c);
 for(const k of Object.keys(state))assert.ok(after[k]===state[k],k+' is byte-identical');
 assert.equal(await calls(),n,'no additional per-area or per-province checks');
 await c.db.exec(rollback);
 assert.deepEqual(await c.raw(bodies),original);
 await c.db.exec('rollback');
});
