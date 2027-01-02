const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap}=require('./database-fixture.cjs');
const {catalogue}=require('./catalogue-offer-fixture.cjs');

test('catalogue | batch tier reads preserve each complete JSON answer and the band edges',async t=>{
  const {PGlite}=await import('@electric-sql/pglite');
  const db=new PGlite(); t.after(()=>db.close());
  const file='20270102100600_catalogue_band_batch.sql';
  const dir=path.join(__dirname,'../supabase/migrations');
  await bootstrap(db,{availability:true,migrationFiles:fs.readdirSync(dir).sort().filter(f=>f<file)});
  const c=await catalogue(db,'bandq');
  const capture=async()=>{
    const out={};
    for(const [role,rpc] of [['A1','commerce_catalog'],['A2','commerce_catalog'],['B1','commerce_catalog'],
      ['sup','supervisor_storefront_catalog'],['sup','supervisor_sale_catalog'],['supB','supervisor_sale_catalog']]){
      await c.as(role,rpc);
      out[role+rpc]=(await db.query('select public.'+rpc+'()::text data')).rows[0].data;
      assert.ok(JSON.parse(out[role+rpc]).products.length>0);
      if(rpc==='commerce_catalog'){
        await db.query("select set_config('naturecare.catalogue_fams',$1,true)",['{'+[c.P(1),c.P(2),c.P(20)].join(',')+'}']);
        out[role+' subset']=(await db.query('select public.commerce_catalog()::text data')).rows[0].data;
        assert.ok(JSON.parse(out[role+' subset']).products.length>0);
        await db.query("select set_config('naturecare.catalogue_fams','',true)");
      }
    }
    await db.exec('reset role');
    return out;
  };
  await db.exec("reset role;begin;set local track_functions='all'");
  try{
    await c.raw(`update naturecare_private.marketer_tier_versions set
      bands='[{"until":50,"rate":2.5},{"until":100,"rate":0},{"until":200,"rate":20},{"until":null,"rate":34.25}]'
      where revision=(select max(revision) from naturecare_private.marketer_tier_versions)`);
    const calls=async()=>Number((await c.raw(`select coalesce(sum(calls),0) n from pg_stat_xact_user_functions
      where funcname='customer_band_rate'`))[0].n);
    const start=await calls();
    const before=await capture();
    const baseline=await calls();
    assert.ok(baseline-start>100);
    await db.exec(fs.readFileSync(path.join(dir,file),'utf8'));
    const after=await capture();
    assert.deepEqual(Object.keys(after),Object.keys(before));
    for(const k of Object.keys(before))assert.equal(after[k],before[k],k);
    const end=await calls();
    assert.equal(end-baseline,0);
    t.diagnostic('customer_band_rate calls before '+(baseline-start)+', after '+(end-baseline));
    const diff=await c.raw(`with b as (select bands from naturecare_private.marketer_tier_versions order by revision desc limit 1)
      select k from b,unnest(array[null,-1,0,0.01,49.99,50,50.01,100,100.01,200,200.01,9999999999.99]::numeric[]) k
      where naturecare_private.customer_band_rate(k) is distinct from naturecare_private.catalogue_band_value(k,bands,false)
        or naturecare_private.marketer_ceiling(k,null,null) is distinct from naturecare_private.catalogue_band_value(k,bands,true)`);
    assert.deepEqual(diff,[]);
    const check=await c.raw(`select has_function_privilege('authenticated','naturecare_private.catalogue_band_value(numeric,jsonb,boolean)','execute') grant_ok`);
    assert.equal(check[0].grant_ok,false);
  }finally{await db.exec('rollback');}
});
