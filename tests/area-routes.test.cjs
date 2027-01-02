const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');
const {sql}=require('../scripts/import-area-coverage.cjs');

test('area routes follow earlier console batches and are absent from older source sets',()=>{
 const {sourceMigrationFiles,productionMigrationPlan}=require('../scripts/production-ads-plan.cjs');
 const routes='20270102143000_area_routes.sql';
 const older=sourceMigrationFiles.filter(f=>f<routes);
 const prior=productionMigrationPlan(older).laterConsoleFiles;
 assert.ok(prior.length && !prior.includes(routes));
 const plan=productionMigrationPlan([routes,...older]);
 assert.deepEqual(plan.laterConsoleFiles,[...prior,routes]);
 assert.ok(!plan.productionFiles.includes(routes));
});

function fixture(){
 const plan={currency:'الليرة السورية الجديدة',fees_already_converted:true,governorates:Array.from({length:14},(_,i)=>
  ({name:'Province '+i,province_id:id(i+1),addresses:[]}))};
 Object.assign(plan.governorates[13],{classification:'محايدة',allowed_services:['shipping']});
 for(let i=1;i<=270;i++)plan.governorates[i%13].addresses.push({
  legacy_address_id:i,legacy_parent_id:1+i%13,name:"Place ' "+i,city:i===1?'Town':null,route:'Route '+i%3,
  coverage_scope:i===1?{type:'city_only',city:'Town',inherit_to_other_areas:false}:null,
  fulfillment_mode:i>252?'shipping':null,suggested_mode:null,delivery_fee:100+i,
  carrier:i>252?'Carrier':i<=9?'Partner':null,delivery_note:i===1?'At the gate':null,
  delivery_days:i<=51?['السبت','الأربعاء']:null
 });
 return plan;
}

test('area details and isolated draft import are atomic, repeatable and preserve existing terms',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const plan=fixture(),email='map@example.test';
 const one=async(s,params=[])=>Object.values((await db.query(s,params)).rows[0])[0];
 const apply=async p=>{try{await db.exec(sql(p,'apply'));}catch(e){await db.exec('rollback');throw e;}};
 const count=()=>one('select count(*)::int from delivery_areas');
 try{
  await bootstrap(db);
  const old=fs.readFileSync('docs/verification/area-routes-rollback.sql','utf8');
  await db.exec(old);
  await db.exec(fs.readFileSync('supabase/migrations/20270102143000_area_routes.sql','utf8'));
  await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id) values('${email}','${userId(email)}');
   insert into warehouses(id,name) values('${id(50)}','Central');
   insert into captains(id,name,email,warehouse_id,delivery_fee) values('${id(51)}','Captain','test@example.test','${id(50)}',1);
   insert into delivery_provinces(id,name) select x.province_id,x.name from jsonb_to_recordset('${JSON.stringify(plan.governorates.map(({name,province_id})=>({name,province_id})))}') x(name text,province_id uuid);
   insert into shipping_companies(id,name) values ('${id(54)}','Partner');`);
  await assert.rejects(apply(plan),/Carrier mismatch/);
  assert.equal(await count(),0);
  await db.exec(`insert into shipping_companies(id,name) values ('${id(55)}','Carrier');`);
  const dup=structuredClone(plan);
  dup.governorates[0].addresses[1].name=dup.governorates[0].addresses[0].name;
  await assert.rejects(apply(dup),/توجد في هذه المحافظة|duplicate key/);
  assert.equal(await count(),0);
  assert.equal(await one('select exists(select from naturecare_private.shipping_only_provinces)'),false);
  await db.exec(sql(plan,'rehearse'));
  assert.equal(await count(),0);
  const provinces=()=>one('select jsonb_agg(p order by p.name) from delivery_provinces p');
  const original=await provinces();
  assert.ok(original.every(p=>!('shipping_only' in p)));
  await apply(plan);await apply(plan);
  assert.deepEqual(await provinces(),original,'shipping restrictions do not alter catalogue province rows');
  assert.equal(await one("select has_table_privilege('authenticated','naturecare_private.shipping_only_provinces','select')"),false);
  assert.equal(await count(),270);
  assert.equal(await one('select count(*)::int from delivery_provinces'),14);
  assert.deepEqual((await db.query(sql(plan,'verify'))).rows[0],{matching_drafts:270,matching_provinces:14,scheduled:51,shipped:18,partner_delivery:9});
  await assert.rejects(db.exec(`insert into delivery_areas(province_id,name,delivery_fee) values ('${id(14)}','X',1)`),/للشحن فقط/);
  await db.exec('set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);
  const get=async()=> (await one('select admin_area_coverage_options(null::text)')).areas.find(a=>a.legacy_area_id===1);
  assert.deepEqual((await one('select admin_area_coverage_options(null::text)')).shipping_only_provinces,[id(14)]);
  const a=await get();
  assert.deepEqual([a.active,a.delivery_fee,a.coverage_city,a.city_only,a.delivery_note,a.delivery_days,a.delivery_partner_id],
    [false,101,'Town',true,'At the gate',[6,3],id(54)]);
  const save=r=>one('select admin_save_area_coverage($1)',[JSON.stringify([r])]);
  const edit={id:a.id,name:a.name,revision:a.revision,delivery_fee:a.delivery_fee,province_id:a.province_id,
   active:false,fulfillment_mode:'delivery',captain_id:id(51)};
  await assert.rejects(save({...edit,delivery_days:[4,4]}),/مرة واحدة/);
  await assert.rejects(save({...edit,delivery_days:[9]}),/coverage_weekdays/);
  assert.equal(await save(edit),1);
  const assigned=await get();
  assert.deepEqual(assigned.delivery_days,[6,3]);
  const change={...edit,revision:assigned.revision,delivery_days:[2],delivery_note:'New note'};
  assert.equal(await save(change),1);
  assert.equal(await save(change),1);
  await assert.rejects(save({...change,delivery_note:'stale'}),/تغيّرت المنطقة/);
  assert.deepEqual((await get()).delivery_days,[2]);
  assert.equal(await one("select admin_set_fulfillment(null,array[$1::uuid],'shipping',$2,$3)",[a.id,id(55),id(51)]),1);
  const shipped=await get();
  assert.deepEqual([shipped.delivery_days,shipped.delivery_partner_id,shipped.shipping_company_id],[null,null,id(55)]);
  await db.exec('reset role');
  await assert.rejects(apply(plan),/modified import/);
  assert.equal(await count(),270);
 }finally{await db.close();}
});
