// Marketer web push (owner, 7 December 2026: the marketer app works on web.nature-care.net like on the phone, its order
// notifications included). A marketer's browser subscription is saved under her own account with the 'marketer' scope
// and its own binding; only the server reads it back, and only while she may sell. Every marketer sender (order status,
// captain operations, pickups, club tiers, investment) reaches send-push when she has a bound phone OR a browser
// subscription, never otherwise. Captain and admin browser subscriptions keep working unchanged.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

const APPLE='https://web.push.apple.com/QmFzZTY0VXJsU2FmZVRva2Vu';
const CHROME='https://fcm.googleapis.com/fcm/send/synthetic-endpoint';
const keys={p256dh:'B'+'a'.repeat(86),auth:'c'.repeat(22)};

test('Marketer web push',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'mwp-admin@test',sup:'mwp-sup@test',cap1:'mwp-cap1@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const anon=async()=>{await db.exec("reset role;set role anon");await db.query("select set_config('request.jwt.claims','{\"role\":\"anon\"}',false)");};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const subscribe=(role,endpoint,k=keys)=>as(role).then(()=>one('select save_marketer_push_subscription($1,$2,$3)',[endpoint,k.p256dh,k.auth]));
 const targets=async role=>(await raw('select * from marketer_web_push_targets($1)',[who(role).uid]));
 const calls=async()=>(await raw('select payload from net.calls order by id')).map(r=>r.payload);
 let op=3000;const nextOp=()=>id(++op);
 let province,area,team,mira,rana;
 const place=async(role,key)=>{
  await as(role);const list=JSON.stringify([{product_id:id(1),qty:2,profit:2}]);
  const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,list]);
  return one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,province,area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),list]);
 };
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
  team=await save('team',null,{name:'Team Web',join_code:'MWP2026',supervisor_email:emails.sup,default_margin:10});
  await save('product',id(1),{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  await db.exec(`reset role;update warehouses set province_id='${province}'`);
  mira=await marketer('Mira',id(20),id(120),'Mira Saleh','0900000601');
  rana=await marketer('Rana',id(21),id(121),'Rana Haddad','0900000602');
  await db.exec(`reset role;insert into push_config values('fn_url','https://test.invalid'),('push_secret','synthetic-only') on conflict(key) do update set value=excluded.value`);

  await t.test('a marketer saves her browser subscription under her account and gets its binding',async()=>{
   const binding=await subscribe('Mira',APPLE);
   assert.match(binding,/^[0-9a-f-]{36}$/);
   const [row]=await raw('select app_scope,auth_user_id,captain_id,admin_email,binding_id from push_subscriptions where endpoint=$1',[APPLE]);
   assert.deepEqual(row,{app_scope:'marketer',auth_user_id:managed.Mira.uid,captain_id:null,admin_email:null,binding_id:binding});
   assert.deepEqual((await targets('Mira')).map(r=>[r.endpoint,r.binding_id,r.p256dh,r.auth]),[[APPLE,binding,keys.p256dh,keys.auth]]);
   assert.equal(await subscribe('Mira',APPLE),binding,'saving the same subscription again keeps its binding');
  });

  await t.test('another account takes a browser subscription over only with its keys, and gets a new binding',async()=>{
   const before=(await targets('Mira'))[0].binding_id;
   await assert.rejects(subscribe('Rana',APPLE,{p256dh:'B'+'z'.repeat(86),auth:'y'.repeat(22)}),/مرتبط بحساب آخر/);
   assert.equal((await targets('Mira')).length,1,'a wrong key changes nothing');
   const binding=await subscribe('Rana',APPLE);
   assert.notEqual(binding,before,'a message queued for her never matches the new owner');
   assert.deepEqual(await targets('Mira'),[]);
   assert.deepEqual((await targets('Rana')).map(r=>r.binding_id),[binding]);
  });

  await t.test('only a marketer, only a known push service, only valid keys',async()=>{
   await assert.rejects(subscribe('cap1',CHROME),/غير مسموح/);
   await assert.rejects(subscribe('Mira','https://evil.test/push'),/غير صالحة/);
   await assert.rejects(subscribe('Mira',CHROME,{p256dh:'',auth:'x'}),/غير صالحة/);
   await anon();
   await assert.rejects(db.query('select save_marketer_push_subscription($1,$2,$3)',[CHROME,keys.p256dh,keys.auth]),/permission denied/);
   await as('Mira');
   await assert.rejects(db.query('select * from marketer_web_push_targets($1)',[managed.Mira.uid]),/permission denied/);
   await assert.rejects(db.query('select * from push_subscriptions'),/permission denied/);
  });

  await t.test('she removes her own subscription only',async()=>{
   await as('Mira');await one('select remove_marketer_push_subscription($1)',[APPLE]);
   assert.equal((await targets('Rana')).length,1,'another marketer cannot remove it');
   await as('Rana');await one('select remove_marketer_push_subscription($1)',[APPLE]);
   assert.deepEqual(await targets('Rana'),[]);
   await anon();
   await assert.rejects(db.query('select remove_marketer_push_subscription($1)',[APPLE]),/permission denied/);
  });

  await t.test('the server reaches her browser only while she may sell',async()=>{
   await subscribe('Mira',CHROME);
   await db.exec(`reset role;update sales_teams set active=false where id='${team}'`);
   assert.deepEqual(await targets('Mira'),[]);
   await db.exec(`reset role;update sales_teams set active=true where id='${team}';update marketer_memberships set status='suspended' where id='${mira}'`);
   assert.deepEqual(await targets('Mira'),[]);
   await db.exec(`reset role;update marketer_memberships set status='approved' where id='${mira}'`);
   assert.equal((await targets('Mira')).length,1);
  });

  await t.test('captain and admin browser subscriptions keep their scope and never return a marketer',async()=>{
   await as('cap1');await one('select save_push_subscription($1,$2,$3)',['https://fcm.googleapis.com/fcm/send/captain',keys.p256dh,keys.auth]);
   await as('admin');await one('select save_admin_push_subscription($1,$2,$3)',['https://fcm.googleapis.com/fcm/send/admin',keys.p256dh,keys.auth]);
   const scopes=Object.fromEntries((await raw('select endpoint,app_scope from push_subscriptions')).map(r=>[r.endpoint.split('/').pop(),r.app_scope]));
   assert.deepEqual(scopes,{'synthetic-endpoint':'marketer',captain:'captain',admin:'admin'});
   assert.deepEqual((await raw('select endpoint from web_push_targets(false,$1)',[id(2)])).map(r=>r.endpoint.split('/').pop()),['captain']);
   assert.deepEqual((await raw('select endpoint from web_push_targets(true,null)')).map(r=>r.endpoint.split('/').pop()),['admin']);
   await assert.rejects(raw(`insert into push_subscriptions(app_scope,captain_id,endpoint,p256dh,auth,auth_user_id) values('marketer','${id(2)}','https://fcm.googleapis.com/x','a','b','${managed.Mira.uid}')`),/push_sub_owner/);
  });

  await t.test('a marketer never takes a captain or admin browser subscription over, even with its keys',async()=>{
   await assert.rejects(subscribe('Mira','https://fcm.googleapis.com/fcm/send/captain'),/مرتبط بحساب آخر/);
   await assert.rejects(subscribe('Mira','https://fcm.googleapis.com/fcm/send/admin'),/مرتبط بحساب آخر/);
   const rows=Object.fromEntries((await raw('select endpoint,app_scope,auth_user_id from push_subscriptions')).map(r=>[r.endpoint.split('/').pop(),[r.app_scope,r.auth_user_id]]));
   assert.equal(rows.captain[0],'captain');assert.equal(rows.admin[0],'admin');
   assert.deepEqual((await raw('select endpoint from web_push_targets(false,$1)',[id(2)])).map(r=>r.endpoint.split('/').pop()),['captain']);
   assert.deepEqual((await raw('select endpoint from web_push_targets(true,null)')).map(r=>r.endpoint.split('/').pop()),['admin']);
   await as('cap1');await one('select save_push_subscription($1,$2,$3)',['https://fcm.googleapis.com/fcm/send/captain',keys.p256dh,keys.auth]);
  });

  await t.test('every marketer sender reaches send-push with only a browser subscription',async()=>{
   await db.exec('reset role;delete from net.calls');
   const order=await place('Mira',id(40));
   await as('cap1');await one('select set_order_status($1,$2,null)',[order,'in_delivery']);
   const status=(await calls()).filter(c=>c.tag==='m'+order);
   assert.equal(status.length,1,'the order status trigger');
   assert.equal(status[0].marketer_user,managed.Mira.uid);
   await db.exec('reset role;delete from net.calls');
   await raw('select naturecare_private.push_marketer_order($1,$2)',[order,'عدّل الكابتن الطلب']);
   await raw('select naturecare_private.push_withdrawal($1,$2,$3)',[managed.Mira.uid,7,'وصل طلب القبض']);
   await raw('select naturecare_private.invest_notify($1,$2,$3,$4)',[managed.Mira.uid,'invest-x','إيداع مؤكد','تم تأكيد إيداعك']);
   await as('admin');await one('select admin_club_adjust_points($1,$2,$3,null,$4)',[mira,600,'تصحيح النقاط',nextOp()]);
   const tags=(await calls()).map(c=>c.marketer_user===managed.Mira.uid&&c.tag);
   assert.deepEqual(tags,['m'+order,'w7','invest-x','club-tier']);
  });

  await t.test('without a phone or a browser subscription nothing is sent',async()=>{
   await db.exec('reset role;delete from net.calls');
   await raw('select naturecare_private.push_withdrawal($1,$2,$3)',[managed.Rana.uid,8,'x']);
   await raw('select naturecare_private.invest_notify($1,$2,$3,$4)',[managed.Rana.uid,'invest-y','x','y']);
   await as('admin');await one('select admin_club_adjust_points($1,$2,$3,null,$4)',[rana,600,'تصحيح النقاط',nextOp()]);
   assert.deepEqual(await calls(),[]);
   assert.equal((await raw('select naturecare_private.marketer_has_push_target($1) yes',[managed.Rana.uid]))[0].yes,false);
   assert.equal((await raw('select naturecare_private.marketer_has_push_target($1) yes',[managed.Mira.uid]))[0].yes,true);
   assert.equal((await raw('select naturecare_private.marketer_has_push_target(null) yes'))[0].yes,false);
  });
 }finally{await db.close();}
});
