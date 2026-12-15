/* Availability alerts (20261213100000) on the actual migration chain: a marketer reads and cancels only her own alerts,
   and an alert alone is never an order or a supply claim (the future team transfer must not treat it as a blocker). */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('availability alerts belong to their marketer and are never orders',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'aw-admin@test',mira:'aw-mira@test',lina:'aw-lina@test',supervisor:'aw-supervisor@test'};
 const uid=role=>userId(emails[role]);
 const one=async(q,args)=>Object.values((await db.query(q,args)).rows[0])[0];
 const as=async role=>{
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role])]);
 };
 const raw=async(q,args)=>{await db.exec('reset role');return (await db.query(q,args)).rows;};
 const PRODUCT=id(1),PROVINCE=id(4),TEAM=id(7);
 const watch=()=>one('select marketer_watch_availability($1,$2,null,2)',[PRODUCT,PROVINCE]);
 const unwatch=w=>one('select marketer_unwatch_availability($1)',[w]);
 try{
  await bootstrap(db,{availability:true});for(const email of Object.values(emails))await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${uid('admin')}');
   insert into delivery_provinces(id,name) values('${PROVINCE}','Province');
   insert into product_categories(id,name) values('${id(6)}','Category');
   insert into products(id,name,price,cost,active,category_id,app_published) values('${PRODUCT}','Shampoo',100,40,true,'${id(6)}',true);
   insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin) values('${TEAM}','Team','WATCH123','${uid('supervisor')}',10);
   insert into marketers(id,name,phone) values('${id(8)}','Mira','0900000008'),('${id(18)}','Lina','0900000018');
   insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status,marketer_id) values
    ('${id(9)}','${uid('mira')}','${TEAM}','Mira','0900000008','${PROVINCE}','approved','${id(8)}'),
    ('${id(19)}','${uid('lina')}','${TEAM}','Lina','0900000018','${PROVINCE}','approved','${id(18)}');`);

  await t.test('a marketer cannot cancel another marketer\'s alert',async()=>{
   await as('lina');const lina=(await watch()).watch_id;
   await as('mira');assert.equal(await unwatch(lina),false);
   const [row]=await raw('select cancelled_at from availability_watches where id=$1',[lina]);
   assert.equal(row.cancelled_at,null,'her alert stays open');
  });

  // Characterization: pins the existing per-marketer scope of marketer_availability_watches (observed in the
  // scratch run: Mira lists only hers, Lina only hers; the scope removed, each sees both).
  await t.test('each marketer lists only her own alerts',async()=>{
   await as('mira');const mira=(await watch()).watch_id;
   const [lina]=(await raw('select id from availability_watches where member_id=$1',[id(19)])).map(r=>r.id);
   await as('mira');assert.deepEqual((await one('select marketer_availability_watches()')).map(w=>w.id),[mira]);
   await as('lina');assert.deepEqual((await one('select marketer_availability_watches()')).map(w=>w.id),[lina]);
  });

  // Characterization: pins the existing refusals (observed in the scratch run): her own alert cancels once; without
  // an approved membership the function refuses; the anonymous role has no EXECUTE on it.
  await t.test('her own alert cancels once, and no membership means no alert',async()=>{
   await as('mira');const [mira]=(await one('select marketer_availability_watches()')).map(w=>w.id);
   assert.equal(await unwatch(mira),true);assert.equal(await unwatch(mira),false);
   assert.deepEqual(await one('select marketer_availability_watches()'),[]);
   await as('supervisor');await assert.rejects(watch(),/عضوية فعالة/);
   await db.exec('reset role;set role anon');await assert.rejects(watch(),/permission denied/);
  });

  // Characterization: an alert alone creates no order and no supply claim, and the demand counts it apart from the
  // orders waiting for supply. The team transfer (docs/supervisor-app-plan.ar.md 4.9, not built yet) must block on
  // open order_supply_claims only, never on an alert.
  await t.test('an alert alone is not an order and claims no supply',async()=>{
   const [counts]=await raw(`select (select count(*) from orders)::int orders,(select count(*) from order_supply_claims)::int claims`);
   assert.deepEqual(counts,{orders:0,claims:0});
   const demand=await one('select naturecare_private.availability_demand($1)',[PRODUCT]);
   assert.equal(demand.watchers,1,'Lina is still waiting for her alert');
   assert.equal(demand.waiting_orders,0);assert.equal(Number(demand.waiting_units),0);
  });
 }finally{await db.close();}
});
