const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('in-app logos: admins manage them, apps read only the one live logo, occasions win over the permanent logo',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const admin='branding-admin@test',marketer='branding-marketer@test';
 const as=async email=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);};
 const anon=async()=>{await db.exec("reset role;set role anon");await db.query("select set_config('request.jwt.claims','',false)");};
 const live=async app=>(await db.query('select app_brand_logo($1) logo',[app])).rows[0].logo;
 const hours=n=>new Date(Date.now()+n*3600_000).toISOString();
 try{
  await bootstrap(db);for(const email of [admin,marketer])await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id) values('${admin}','${userId(admin)}')`);
  const insert=(n,app,extra={})=>db.query(`insert into app_brand_logos(id,app,name,image_url,launcher_icon,starts_at,ends_at,published)
    values($1,$2,$3,$4,$5,$6,$7,$8)`,[id(n),app,extra.name||'Logo '+n,extra.url===undefined?`https://cdn.example/${n}.png`:extra.url,extra.icon??null,extra.starts??null,extra.ends??null,extra.published??true]);

  await t.test('only an administrator writes logos, and the stored values are checked',async()=>{
   await as(marketer);await assert.rejects(insert(1,'marketer'));
   assert.equal((await db.query('select count(*)::int n from app_brand_logos')).rows[0].n,0);
   await as(admin);
   await insert(1,'marketer',{name:'Permanent'});
   await assert.rejects(insert(2,'marketer',{url:'http://cdn.example/a.png'}));
   await assert.rejects(insert(3,'Marketer App'));
   await assert.rejects(insert(4,'marketer',{starts:hours(2),ends:hours(1)}));
   await assert.rejects(db.query('delete from app_brand_logos where id=$1',[id(1)]));
   const audit=await db.query("select action from commerce_audit_log where entity_kind='app_brand_logos'");
   assert.deepEqual(audit.rows.map(r=>r.action),['INSERT']);
  });

  await t.test('before sign-in the app reads the live logo only, never the table',async()=>{
   await anon();
   assert.equal((await live('marketer')).image_url,'https://cdn.example/1.png');
   assert.deepEqual(await live('marketer'),{id:id(1),image_url:'https://cdn.example/1.png',ends_at:null,icon:null,icon_ends_at:null});
   assert.equal(await live('captain'),null);
   await assert.rejects(db.query('select * from app_brand_logos'));
  });

  await t.test('an open occasion wins, a later start wins among occasions, drafts and other windows never show',async()=>{
   await as(admin);
   await insert(10,'marketer',{name:'Eid',starts:hours(-2),ends:hours(48)});
   await insert(11,'marketer',{name:'Last day of Eid',starts:hours(-1)});
   await insert(12,'marketer',{name:'Next occasion',starts:hours(24),ends:hours(48)});
   await insert(13,'marketer',{name:'Ended',starts:hours(-48),ends:hours(-24)});
   await insert(14,'marketer',{name:'Draft',published:false});
   await insert(15,'captain',{name:'Captain permanent'});
   await as(marketer);
   assert.equal((await live('marketer')).id,id(11));
   assert.equal((await live('captain')).id,id(15));
   await as(admin);await db.query('update app_brand_logos set published=false where id=$1',[id(11)]);
   await as(marketer);
   const eid=await live('marketer');
   assert.equal(eid.id,id(10));assert.ok(new Date(eid.ends_at)>new Date());
   await as(admin);await db.query('update app_brand_logos set published=false where id=$1',[id(10)]);
   await anon();assert.equal((await live('marketer')).id,id(1),'the permanent logo returns after the occasion');
  });

  await t.test('an occasion launcher icon is chosen on its own and leaves the permanent in-app logo in place',async()=>{
   await as(admin);
   await assert.rejects(insert(20,'marketer',{url:null}),/app_brand_logo_content/);
   await assert.rejects(insert(21,'marketer',{url:null,icon:'Eid Icon'}));
   await insert(22,'marketer',{name:'Eid icon',url:null,icon:'eid',starts:hours(-1),ends:hours(72)});
   await insert(23,'marketer',{name:'Permanent icon',url:null,icon:'ramadan'});
   await insert(24,'marketer',{name:'Future icon',url:null,icon:'newyear',starts:hours(24)});
   await anon();
   const now=await live('marketer');
   assert.equal(now.id,id(1),'the in-app logo is still the permanent one');
   assert.equal(now.icon,'eid');assert.ok(new Date(now.icon_ends_at)>new Date());
   await as(admin);await db.query('update app_brand_logos set published=false where id=$1',[id(22)]);
   await anon();assert.equal((await live('marketer')).icon,'ramadan');
   await as(admin);await db.query('update app_brand_logos set published=false where id in ($1,$2)',[id(1),id(23)]);
   await anon();assert.equal(await live('marketer'),null,'nothing live: the app keeps its bundled logo and icon');
   await as(admin);await db.query('update app_brand_logos set published=true where id=$1',[id(23)]);
   await anon();assert.deepEqual(await live('marketer'),{id:null,image_url:null,ends_at:null,icon:'ramadan',icon_ends_at:null});
  });

  await t.test('near starts return a timer without a future asset or a draft',async()=>{
   await as(admin);
   const soon=hours(0.1);
   await insert(25,'marketer',{starts:soon});
   await insert(26,'marketer',{starts:hours(0.01),published:false});
   await anon();
   const logo=await live('marketer');
   assert.equal(Date.parse(logo.next_at),Date.parse(soon));
   assert.equal(logo.image_url,null);
   assert.equal(logo.icon,'ramadan');
   assert.equal((await live('captain')).next_at,undefined);
  });

  await t.test('an expired subscription hides the console logo and the app falls back to its own',async()=>{
   await db.exec('reset role');
   await db.query("insert into project_subscription(id,starts_on,valid_until,renewal_amount,currency) values(true,'2020-01-01','2020-12-31',1,'USD') on conflict(id) do update set valid_until='2020-12-31'");
   await anon();assert.equal(await live('marketer'),null);
  });
 }finally{await db.close();}
});
