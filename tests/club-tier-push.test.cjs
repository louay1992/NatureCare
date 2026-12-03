// A new club tier is pushed to the marketer the moment her level points cross it (owner, 2 December 2026): one push
// per crossing, computed for her at that moment (the tier her level points reach after the write against the tier they
// reached just before it), under the marketer lock every points writer takes. Gains inside a tier, tier downs (a
// deduction, a return, points leaving the level window) and repeated checks never push. A tier she fell back below and
// regains is pushed again. The message is lock-screen safe (no amounts) and opens «أهدافي» on that tier; the crossing
// is also a notice in her notification centre and the latest one is in her programme (`tier_up`) so the app celebrates
// it once even when the push was never opened.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('Club tier push',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'ctp-admin@test',sup:'ctp-sup@test',cap1:'ctp-cap1@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const anon=async()=>{await db.exec("reset role;set role anon");await db.query("select set_config('request.jwt.claims','{\"role\":\"anon\"}',false)");};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 let op=2000;const nextOp=()=>id(++op);
 const adjust=async(member,points,reason='تصحيح النقاط')=>{await as('admin');return one('select admin_club_adjust_points($1,$2,$3,null,$4)',[member,points,reason,nextOp()]);};
 const programme=async role=>{await as(role);return one('select marketer_programme()');};
 const level=async member=>Number((await raw('select naturecare_private.club_level_points($1) n',[member]))[0].n);
 const pushes=async()=>(await raw("select payload from net.calls where payload->>'tag'='club-tier' order by id")).map(r=>r.payload);
 const crossings=async member=>(await raw('select tier_id from naturecare_private.marketer_club_tier_ups where member_id=$1 order by id',[member])).map(r=>r.tier_id);
 let province,area,team;
 const place=async(role,key,items)=>{
  await as(role);const list=JSON.stringify(items);
  const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,list]);
  return one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,province,area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),list]);
 };
 const deliver=async o=>{await as('cap1');await one('select set_order_status($1,$2,null)',[o,'in_delivery']);await one('select deliver_order($1,null)',[o]);};
 // Rose earns 5 points per unit on delivery.
 const sell=async(role,key,qty)=>{const o=await place(role,key,[{product_id:id(1),qty,profit:2}]);await deliver(o);return o;};
 const marketer=async(role,request,uid,name,phone)=>{
  await as('admin');
  const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[request,'marketer',name,phone,province,team,null,[],null,null,null,null,null,null]);
  await db.exec('reset role');
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[uid,prepared.email,{nc_staff_request:request,sales_role:'marketer'}]);
  await seedSession(db,uid);managed[role]={email:prepared.email,uid};
  const member=await one('select id from marketer_memberships where auth_user_id=$1',[uid]);
  await as('sup');await one('select commerce_decide_member($1,true)',[member]);
  return member;
 };
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost,marketer_points) values('${id(1)}','Rose',100,40,5);
   insert into warehouses(id,name) values('${id(3)}','W1');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee,active) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0,true);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',5000);
   update marketer_programme_settings set validity_days=365;`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});
  const category=await save('category',null,{name:'Care'});await save('limits',null,{min:5,max:15});
  area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  team=await save('team',null,{name:'Team Alpha',join_code:'CTP2026',supervisor_email:emails.sup,default_margin:10});
  await save('product',id(1),{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  await db.exec(`reset role;update warehouses set province_id='${province}'`);
  const mira=await marketer('Mira',id(20),id(120),'Mira Saleh','0900000501');
  const rana=await marketer('Rana',id(21),id(121),'Rana Haddad','0900000502');
  await db.exec(`reset role;insert into push_config values('fn_url','https://test.invalid'),('push_secret','synthetic-only') on conflict(key) do update set value=excluded.value`);
  await db.query("select native_device_action($1::uuid,'marketer',$2,'bind',$4,$3)",[id(61),'a'.repeat(64),managed.Mira.uid,'fcm-token-mira']);
  await db.exec('delete from net.calls');

  await t.test('points gained inside a tier never push',async()=>{
   await sell('Mira',id(40),20);
   await adjust(mira,300);
   assert.equal(await level(mira),400);
   assert.deepEqual(await pushes(),[]);
   assert.deepEqual(await crossings(mira),[]);
  });

  await t.test('crossing a tier on delivery pushes once: lock-screen safe, opening «أهدافي» on that tier',async()=>{
   await sell('Mira',id(41),20);
   assert.equal(await level(mira),500);
   const sent=await pushes();
   assert.equal(sent.length,1,'exactly one push for the crossing');
   assert.deepEqual(sent[0],{marketer_user:managed.Mira.uid,tag:'club-tier',title:'أزهر مستوى جديد 🌸',
    body:'وصلتِ إلى مستوى متألقة في نادي NatureCare. افتحي أهدافي للاحتفال.',url:'/marketer.html?club=goals&celebrate=2'});
   assert.ok(!/[0-9٠-٩]/.test(sent[0].title+sent[0].body),'no amounts or points on the lock screen');
   assert.deepEqual(await crossings(mira),[2]);
   const notice=await raw("select kind,title,body from naturecare_private.marketer_notices where member_id=$1 and title='أزهر مستوى جديد' order by created_at",[mira]);
   assert.deepEqual(notice,[{kind:'points',title:'أزهر مستوى جديد',body:'وصلتِ إلى مستوى متألقة في نادي NatureCare.'}]);
  });

  await t.test('her programme carries the latest crossing for the app; another marketer sees none',async()=>{
   const p=await programme('Mira');
   assert.equal(p.tier_up.tier_id,2);
   assert.equal(typeof p.tier_up.id,'number');
   assert.ok(Math.abs(Date.parse(p.tier_up.at)-Date.now())<60000);
   assert.deepEqual(Object.keys(p.tier_up).sort(),['at','id','tier_id']);
   assert.equal(Number(p.level_points),500);
   assert.equal((await programme('Rana')).tier_up,null);
  });

  await t.test('more points in the same tier, or a write that does not change level points, never push again',async()=>{
   await sell('Mira',id(42),1);
   await db.exec(`reset role;update naturecare_private.marketer_point_lots set remaining=remaining-1 where member_id='${mira}' and source='order' and remaining>0`);
   assert.equal(await level(mira),505);
   assert.equal((await pushes()).length,1);
  });

  await t.test('a tier down never pushes; regaining the tier pushes again',async()=>{
   await adjust(mira,-100);
   assert.equal(await level(mira),405);
   assert.equal((await pushes()).length,1,'no push on a tier down');
   await adjust(mira,100);
   const sent=await pushes();
   assert.equal(sent.length,2,'regained: pushed again');
   assert.equal(sent[1].url,'/marketer.html?club=goals&celebrate=2');
   assert.deepEqual(await crossings(mira),[2,2]);
   const p=await programme('Mira');
   assert.ok(p.tier_up.id>0);
  });

  await t.test('points that left the level window lower the tier; regaining it pushes again',async()=>{
   await db.exec(`reset role;
    update naturecare_private.marketer_point_lots set earned_at=earned_at-interval '40 days' where member_id='${mira}';
    update naturecare_private.marketer_point_adjustments set created_at=created_at-interval '40 days' where member_id='${mira}';`);
   assert.equal(await level(mira),0);
   assert.equal((await pushes()).length,2,'moving out of the window is not a crossing');
   await sell('Mira',id(43),100);
   assert.equal(await level(mira),500);
   const sent=await pushes();
   assert.equal(sent.length,3);
   assert.equal(sent[2].url,'/marketer.html?club=goals&celebrate=2');
  });

  await t.test('a second write in the same transaction after the crossing does not push again',async()=>{
   await db.exec('reset role;begin');
   await db.query("select set_config('request.jwt.claims',$1,true)",[claims(emails.admin,userId(emails.admin))]);
   await db.exec('set local role authenticated');
   await db.query('select admin_club_adjust_points($1,1000,$2,null,$3)',[mira,'دفعة أولى',nextOp()]);
   await db.query('select admin_club_adjust_points($1,100,$2,null,$3)',[mira,'دفعة ثانية',nextOp()]);
   await db.exec('commit');
   assert.equal(await level(mira),1600);
   const sent=await pushes();
   assert.equal(sent.length,4,'one push for the write that crossed');
   assert.equal(sent[3].body,'وصلتِ إلى مستوى محترفة في نادي NatureCare. افتحي أهدافي للاحتفال.');
   assert.equal(sent[3].url,'/marketer.html?club=goals&celebrate=3');
   assert.equal((await programme('Mira')).tier_up.tier_id,3);
  });

  await t.test('a leap over two tiers is one crossing, for the highest tier; without a bound device nothing is sent',async()=>{
   await adjust(rana,1500);
   assert.equal(await level(rana),1500);
   assert.deepEqual(await crossings(rana),[3],'the skipped tier is not a crossing of its own');
   assert.equal((await pushes()).filter(p=>p.marketer_user===managed.Rana.uid).length,0);
   assert.equal((await programme('Rana')).tier_up.tier_id,3);
  });

  await t.test('a failing push never blocks the points write',async()=>{
   await db.exec(`reset role;create or replace function net.http_post(url text,body jsonb,headers jsonb) returns bigint language plpgsql as $$begin raise exception 'network down';end$$`);
   await db.query("select native_device_action($1::uuid,'marketer',$2,'bind',$4,$3)",[id(62),'b'.repeat(64),managed.Rana.uid,'fcm-token-rana']);
   await adjust(rana,1500);
   assert.equal(await level(rana),3000);
   assert.deepEqual(await crossings(rana),[3,4]);
  });

  await t.test('the check is a definer function with an empty search path, serialised by the marketer lock, and private',async()=>{
   const rows=await raw("select proname,prosecdef,proconfig,prosrc from pg_proc where proname in('club_tier_push','club_tier_crossing') order by proname");
   assert.deepEqual(rows.map(r=>r.proname),['club_tier_crossing','club_tier_push']);
   for(const fn of rows){
    assert.equal(fn.prosecdef,true,fn.proname);
    assert.ok(fn.proconfig.some(c=>/^search_path=(""|)$/.test(c)),fn.proname+' search_path is empty');
   }
   assert.match(rows.find(r=>r.proname==='club_tier_crossing').prosrc,/pg_advisory_xact_lock\(61374,hashtext\(p_member::text\)\)/);
   const triggers=(await raw("select tgname,tgrelid::regclass::text rel from pg_trigger where tgname like 'club_tier_push%' order by tgname")).map(r=>r.rel+':'+r.tgname);
   assert.deepEqual(triggers,['naturecare_private.marketer_point_lots:club_tier_push','naturecare_private.marketer_point_adjustments:club_tier_push_adjustment']);
   await anon();
   await assert.rejects(db.query('select * from naturecare_private.marketer_club_tier_ups'),/permission denied/);
   // The programme (with her crossing) is for a signed-in marketer only; the wrapped version is callable by no client.
   await assert.rejects(db.query('select public.marketer_programme()'),/permission denied/);
   await assert.rejects(db.query('select public.marketer_programme_before_tier_push()'),/permission denied/);
   await as('Mira');
   await assert.rejects(db.query('select naturecare_private.club_tier_crossing($1,1)',[mira]),/permission denied/);
   await assert.rejects(db.query('select public.marketer_programme_before_tier_push()'),/permission denied/);
  });
 }finally{await db.close();}
});
