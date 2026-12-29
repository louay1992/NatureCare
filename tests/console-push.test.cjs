// The console's push notices (idea 2) on the real migration chain: every employee is reached in the sections the account may
// open at the moment of sending, one line for each kind with a count and a target, and nothing of the notice itself, no name,
// phone, address, amount or order number, ever leaves the database. The captain's push stays as it was.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

const FILE='20261231091000_console_push.sql',dir=path.join(__dirname,'../supabase/migrations');
const files=fs.readdirSync(dir).sort().filter(f=>f<=FILE);
const NAME='ليان الحلبي',PHONE='0933000900',ADDRESS='المزة شارع الجلاء بناء 7',AMOUNT='745000';
const CONFIG="insert into push_config(key,value) values('fn_url','https://push.test/send'),('push_secret','local') on conflict(key) do update set value=excluded.value";

test('the console push reaches each employee in the sections of the account, and says nothing private',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const mail=name=>'push-'+name+'@test',C=id(11),O=id(101),people=['admin','second','desk','orders','supply','cash','owner','captain','seller'];
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const replica=async q=>{await db.exec('reset role;set session_replication_role=replica');try{await db.exec(q);}finally{await db.exec('set session_replication_role=origin');}};
 const as=async(name,options)=>{
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path','',false),set_config('request.method','POST',false)",[claims(mail(name),userId(mail(name)),options)]);
 };
 const settings=()=>one('select admin_push_settings()');
 const choose=(kinds={},quiet={})=>one('select admin_push_settings_save($1::jsonb,$2::jsonb)',[JSON.stringify(kinds),JSON.stringify(quiet)]);
 const chosen=async(name,kinds={},quiet={})=>{await as(name);return choose(kinds,quiet);};
 const subscribe=(phone,keys='p')=>one('select save_admin_push_subscription($1,$2,$3)',['https://fcm.googleapis.com/fcm/send/'+phone,keys,'a']);
 const calls=async()=>(await raw('select payload from net.calls order by id')).map(r=>r.payload);
 const clean=()=>replica(`delete from net.calls where true;delete from notifications where true;delete from naturecare_private.order_decisions where true;
  delete from naturecare_private.withdrawals where true;delete from supply_requests where true;delete from price_requests where true;update orders set status='assigned',captain_id='${C}' where true;`);
 const notice=async(kind,{title='عنوان',body='',order=null,level='info'}={})=>{
  await db.exec('reset role');await db.query("select notify('admin',null,$1,$2,$3,$4,$5)",[kind,level,title,body,order]);
  return one("select id from notifications where audience='admin' order by created_at desc limit 1");
 };
 let made=500;
 // A decision a captain waits for, and its notice.
 const decision=async(order=O)=>{
  const key=id(++made);
  await replica(`insert into naturecare_private.order_decisions(id,order_id,captain_id,reason,note,status,created_at) values('${key}','${order}','${C}','other','ملاحظة','open',now())`);
  return {key,notice:await notice('decision_request',{order,level:'warning'})};
 };
 const targets=async n=>{
  await db.exec('reset role;set role service_role');await db.query("select set_config('request.jwt.claims','{\"role\":\"service_role\"}',false)");
  const list=await one('select console_push_targets($1)',[n]);
  assert.equal(await one("select current_setting('request.jwt.claims')"),'{"role":"service_role"}','the caller is itself again');
  return list;
 };
 // The phones a notice reaches, each with its message.
 const reach=async n=>Object.fromEntries((await targets(n)).flatMap(x=>[...x.web.map(d=>d.endpoint.split('/').at(-1)),...x.native.map(d=>d.fcm_token)].map(phone=>[phone,x.message])));
 const phones=async n=>Object.keys(await reach(n)).sort();
 // The captain's push of before the migration, to compare with the one after.
 let captainBefore;
 const captainPushes=async()=>{
  await db.exec(CONFIG);await db.query('insert into auth.users(id,email) values($1,$2)',[userId(mail('captain')),mail('captain')]);
  await db.exec(`insert into captains(id,name,email,auth_user_id) values('${C}','سامي','${mail('captain')}','${userId(mail('captain'))}');
   insert into push_subscriptions(captain_id,endpoint,p256dh,auth,auth_user_id) values('${C}','https://fcm.googleapis.com/fcm/send/captain','p','a','${userId(mail('captain'))}');
   select dispatch_order_push('captain','${C}','عنوان','نص','notification:${id(1)}','${O}');select dispatch_order_push('captain','${C}','عنوان','نص','notification:${id(1)}',null);`);
  captainBefore=await calls();await db.exec('delete from net.calls where true');
 };
 try{
  await bootstrap(db,{migrationFiles:files,beforeMigration:async file=>{if(file===FILE)await captainPushes();}});
  if(!captainBefore)await captainPushes();
  await seedSession(db,userId(mail('captain')));
  for(const name of people)if(name!=='captain')await seedAccount(db,mail(name));
  const perms={admin:'null',second:'null',desk:"array['console:decisions:read','console:pickups:write']",orders:"array['console:orders:read']",
   supply:"array['console:stock:read','console:catalogue:read']",cash:"array['console:finance:read','console:peer-cash:read']"};
  for(const [name,list] of Object.entries(perms))await db.exec(`insert into admins(email,auth_user_id,perms) values('${mail(name)}','${userId(mail(name))}',${list})`);
  await db.exec(`insert into captains(id,name) values('${id(12)}','نور');insert into subscription_owners(user_id) values('${userId(mail('owner'))}');insert into delivery_provinces(id,name) values('${id(4)}','دمشق');
   insert into delivery_areas(id,name,province_id,delivery_fee) values('${id(9)}','المزة','${id(4)}',7);`);
  await replica([O,id(102),id(103)].map((o,i)=>`insert into orders(id,customer_name,customer_phone,customer_address,status,captain_id,total,items_total) values('${o}','${NAME}','${PHONE}','${ADDRESS}','assigned','${C}',${AMOUNT},${AMOUNT});`).join(''));
  const orderNo=String(await one('select order_no from orders where id=$1',[O]));

  await t.test('an account chooses its kinds and its quiet hours, for all its devices',async()=>{
   await as('admin');
   const first=await settings();
   assert.deepEqual(first.quiet,{on:true,from:'22:00',to:'08:00',zone:'Asia/Damascus'});
   assert.deepEqual(first.kinds.map(k=>[k.id,k.label,k.main,k.on]),[
    ['decision','طلب قرار من كابتن',true,true],['escalated','متابعة تحتاج تدخل الإدارة',true,true],['payment','دفعة أو مصروف بانتظار التأكيد',true,true],
    ['price','طلب تعديل سعر',true,true],['withdrawal','طلب قبض بلا كابتن',true,true],['status','حركة الطلبات',false,false],['exchange','طلبات التبديل',false,false],
    ['round','جولات الكباتن',false,false],['supply','التزويد والتوفّر',false,false],['teams','المشرفات والفرق',false,false],['money','الأرصدة والاستثمار',false,false]]);
   const saved=await choose({decision:false,status:true},{from:'23:30'});
   assert.deepEqual(saved,await settings());
   assert.deepEqual([saved.kinds.filter(k=>k.on).map(k=>k.id),saved.quiet.from,saved.quiet.to],[['escalated','payment','price','withdrawal','status'],'23:30','08:00']);
   assert.deepEqual((await choose({decision:true},{on:false})).quiet,{on:false,from:'23:30',to:'08:00',zone:'Asia/Damascus'},'what is not named stays');
   await as('second');assert.deepEqual(await settings(),first,'another account keeps its own');
   await as('desk');assert.deepEqual((await settings()).kinds.map(k=>k.id),['decision','withdrawal'],'only the kinds of its sections');
   await as('cash');assert.deepEqual((await settings()).kinds.map(k=>k.id),['payment','money'],'finance decides the payment requests too, and peer-cash the transfers');
   await as('owner');assert.equal((await settings()).kinds.length,11,'the owner needs no row among the administrators');
   await as('admin');
   for(const [kinds,quiet,words] of [[{nothing:true},{},/PT400.*نوع إشعار غير معروف/],[{decision:'yes'},{},/PT400.*اختيار الأنواع غير صالح/],[[],{},/PT400.*اختيار الأنواع غير صالح/],
     [{},{from:'25:00'},/PT400.*وقت ساعات الهدوء غير صالح/],[{},{on:'x'},/PT400.*وقت ساعات الهدوء غير صالح/],[{},{until:'07:00'},/PT400.*وقت ساعات الهدوء غير صالح/],
     [{},{on:true,from:'09:00',to:'09:00'},/PT400.*بداية ساعات الهدوء ونهايتها/]])
    await assert.rejects(choose(kinds,quiet).catch(e=>{throw new Error(e.code+' '+e.message);}),words);
   assert.equal((await settings()).quiet.from,'23:30','a refused change leaves nothing');
   await as('desk');await assert.rejects(choose({status:true}).catch(e=>{throw new Error(e.code+' '+e.message);}),/PT403.*خارج أقسام حسابك/);
   for(const name of ['captain','seller']){
    await as(name);
    for(const refused of [settings,choose])await assert.rejects(refused().catch(e=>{throw new Error(e.code+' '+e.message);}),/PT403.*يلزم حساب إدارة/);
    await assert.rejects(subscribe('stranger'),/غير مسموح/);
   }
   await db.exec('reset role;set role anon');
   for(const q of ['admin_push_settings()',"admin_push_settings_save('{}','{}')",`console_push_targets('${id(1)}')`])await assert.rejects(db.query('select '+q),/permission denied/);
   await as('admin');await assert.rejects(db.query(`select console_push_targets('${id(1)}')`),/permission denied/);
   await assert.rejects(db.query('select * from naturecare_private.console_push_settings'),/permission denied/);
  });

  // Everybody turns the notices on, at any hour of the day the tests run.
  for(const name of people.slice(0,7)){await chosen(name,{},{on:false});await subscribe(name);}

  await t.test('each kind reaches the accounts that may open its section, and nobody else',async()=>{
   await clean();
   const {notice:asked}=await decision();
   assert.deepEqual(await calls(),[{kind:'console_notice',notice:asked}]);
   assert.deepEqual(await phones(asked),['admin','desk','owner','second']);
   await replica(`insert into naturecare_private.captain_payment_requests(id,captain_id,actor_id,kind,method,amount,created_at,balance_at_submit) values('${id(205)}','${C}','${userId(mail('captain'))}','transfer','cash',500,now()+interval '5 seconds',0)`);
   const paid=await notice('payment_request',{title:'طلب تأكيد دفعة من سامي'}),reached=await reach(paid);
   assert.deepEqual(Object.keys(reached).sort(),['admin','cash','owner','second']);
   assert.deepEqual([reached.cash.target,reached.admin.target],[{route:'finance',id:id(205)},{route:'captain-requests',id:id(205)}],'each opens it where the account may');
   await replica(`delete from naturecare_private.captain_payment_requests where true`);
   const news=await notice('status',{order:O});
   assert.deepEqual(await phones(news),['admin'],'the movement of the orders is off until chosen');
   await chosen('orders',{status:true});assert.deepEqual(await phones(news),['admin','orders']);
   await chosen('admin',{decision:false,status:false});assert.deepEqual(await phones(asked),['desk','owner','second'],'a kind that is off is off on every device');
   assert.deepEqual(await phones(news),['orders']);
   await chosen('admin',{decision:true});
   assert.deepEqual(await targets(id(999)),[],'a notice that is gone reaches nobody');
  });

  await t.test('a grant that was removed, a closed account and a signed-out device get nothing more',async()=>{
   await clean();
   const {notice:asked}=await decision(),desk=userId(mail('desk')),second=userId(mail('second'));
   await raw("update admins set perms=array['console:pickups:write'] where auth_user_id=$1",[desk]);
   assert.deepEqual(await phones(asked),['admin','owner','second'],'the section was taken from the account');
   await raw("update admins set perms=array['console:decisions:read','console:pickups:write'] where auth_user_id=$1",[desk]);
   assert.ok((await phones(asked)).includes('desk'));
   await raw("update auth.users set banned_until=now()+interval '1 day' where id=$1",[desk]);
   assert.ok(!(await phones(asked)).includes('desk'),'the account is closed');
   await raw('update auth.users set banned_until=null where id=$1',[desk]);
   await raw("update subscription_owners set active=false where user_id=$1",[userId(mail('owner'))]);
   assert.ok(!(await phones(asked)).includes('owner'),'no longer an owner');
   await raw("update subscription_owners set active=true where user_id=$1",[userId(mail('owner'))]);
   // Two devices of one account: the one that signed out is silent, the other is not.
   await seedSession(db,second,id(701));await as('second',{session:id(701)});await subscribe('second-phone');
   assert.deepEqual((await phones(asked)).filter(p=>p.startsWith('second')),['second','second-phone']);
   await raw('delete from auth.sessions where id=$1',[id(701)]);
   assert.deepEqual((await phones(asked)).filter(p=>p.startsWith('second')),['second']);
   await raw("update auth.sessions set not_after=now()-interval '1 minute' where id=$1",[second]);
   assert.deepEqual((await phones(asked)).filter(p=>p.startsWith('second')),[],'a session that has ended');
   await raw('update auth.sessions set not_after=null where id=$1',[second]);
   // The signed-out phone in the hands of another account; a phone in use stays where it is.
   await as('desk');await subscribe('second-phone','other');
   assert.ok((await phones(asked)).includes('second-phone'));
   await as('desk');await assert.rejects(subscribe('admin'),/مرتبط بحساب أو جلسة أخرى/);
   await one("select remove_push_subscription('https://fcm.googleapis.com/fcm/send/second-phone')");
   assert.ok(!(await phones(asked)).includes('second-phone'),'the switch of the device is its subscription');
   // A restored backup ends the sessions of before it.
   await raw("update owner_private.runtime_state set session_cutoff=now()+interval '1 second' where id");
   assert.deepEqual(await phones(asked),[]);
   await raw('update owner_private.runtime_state set session_cutoff=null where id');
   await raw('delete from admins where auth_user_id=$1',[second]);
   assert.deepEqual(await phones(asked),['admin','desk','owner']);
   await db.exec('reset role');await seedSession(db,second);await raw('insert into admins(email,auth_user_id) values($1,$2)',[mail('second'),second]);await as('second');await subscribe('second');
  });

  await t.test('one line for each kind: the count, the words and what it opens',async()=>{
   await clean();
   const desk=async n=>(await reach(n)).desk,first=await decision(O);
   assert.deepEqual(await desk(first.notice),{title:'NatureCare',body:'طلب قرار بانتظارك',tag:'console:decision',kind:'decision',count:1,
    target:{route:'decisions',id:first.key,order_id:O},url:`/console?open=decisions&id=${first.key}&order_id=${O}`,icon:'/icons/admin-192.png'});
   const next=await decision(id(102));
   const two=await desk(next.notice);
   assert.deepEqual([two.body,two.count,two.tag,two.target,two.url],['طلبا قرار بانتظارك',2,'console:decision',{route:'decisions'},'/console?open=decisions'],'several open their list');
   await decision(id(103)).then(async third=>assert.equal((await desk(third.notice)).body,'3 طلبات قرار بانتظارك'));
   await replica(`update naturecare_private.order_decisions set status='closed' where id='${next.key}'`);
   assert.deepEqual(await targets(next.notice),[],'the work was settled before the push left');
   const words=async(kind,waiting,news)=>(await raw('select naturecare_private.console_push_words($1,$2,$3) w',[kind,waiting,news]))[0].w;
   assert.deepEqual([await words('decision',11,0),await words('escalated',2,0),await words('round',100,0),await words('withdrawal',1,0),await words('withdrawal',4,0)],
    ['11 طلب قرار بانتظارك','متابعتان بانتظارك','100 جولة بانتظارك','طلب قبض بانتظارك','4 طلبات قبض بانتظارك']);
   assert.deepEqual([await words('status',2,5),await words('status',0,1),await words('money',0,2),await words('supply',12,0),await words('teams',3,0),await words('status',0,23)],
    ['طلبان بانتظارك و5 تحديثات: حركة الطلبات','تحديث جديد: حركة الطلبات','تحديثان جديدان: الأرصدة والاستثمار','12 عملًا بانتظارك: التزويد والتوفّر','3 أعمال بانتظارك: المشرفات والفرق','23 تحديثًا جديدًا: حركة الطلبات']);
  });

  await t.test('a kind with news counts what the account has not read yet, beside what waits',async()=>{
   await clean();
   await replica(`update orders set status='new',captain_id=null where id='${O}'`);
   const fresh=await notice('staff_order',{order:O}),moved=await notice('status',{order:id(102)});
   assert.deepEqual([(await reach(fresh)).orders,(await reach(moved)).orders].map(m=>[m.body,m.count,m.target]),Array(2).fill(['طلب بانتظارك وتحديث: حركة الطلبات',2,{route:'orders'}]));
   await as('orders');await one('select admin_notifications_read($1)',[[moved]]);
   assert.deepEqual((await reach(fresh)).orders.target,{route:'orders',id:O,order_id:O});
   assert.deepEqual(await phones(moved),[],'news that was read is not told again');
   await clean();
   await chosen('supply',{supply:true});
   await replica(`insert into supply_requests(id,captain_id,warehouse_id,captain_name,warehouse_name,items,fingerprint) values('${id(208)}','${C}','${id(3)}','سامي','م','[]','f')`);
   const asked=await notice('supply_request',{title:'طلب توريد #'+await one('select request_no from supply_requests')+' من سامي'}),changed=await notice('availability_suggestion',{body:'زيت اللوز: تغيّرت الكميات'});
   const mixed=(await reach(changed)).supply;
   assert.deepEqual([mixed.body,mixed.target,mixed.url],['عمل بانتظارك وتحديث: التزويد والتوفّر',{route:'notifications'},'/console?open=notifications'],'two pages open the notice centre');
   await replica(`update supply_requests set status='fulfilled' where true`);
   assert.deepEqual(await phones(asked),[],'work that was settled is no news');
   assert.deepEqual((await reach(changed)).supply.target,{route:'catalogue',page:'availability'},'the name of a product is never in a target');
  });

  await t.test('nothing is sent in the quiet hours, also across midnight',async()=>{
   await clean();
   const quiet=(from,to,at)=>one('select naturecare_private.console_push_quiet($1,$2,$3::timestamp at time zone \'Asia/Damascus\')',[from,to,'2026-12-20 '+at]);
   await db.exec('reset role');
   for(const [at,expected] of [['21:59',false],['22:00',true],['23:59',true],['00:00',true],['07:59',true],['08:00',false],['12:00',false]])assert.equal(await quiet('22:00','08:00',at),expected,at);
   for(const [at,expected] of [['12:59',false],['13:00',true],['14:59',true],['15:00',false],['00:00',false]])assert.equal(await quiet('13:00','15:00',at),expected,at);
   const {notice:asked}=await decision(),hour=async shift=>one("select to_char(now() at time zone 'Asia/Damascus'+make_interval(mins=>$1),'HH24:MI')",[shift]);
   const [before,later,after]=[await hour(-60),await hour(60),await hour(120)];
   await chosen('desk',{},{on:true,from:before,to:later});
   assert.ok(!(await phones(asked)).includes('desk'));
   await chosen('desk',{},{from:later,to:after});
   const desk=(await targets(asked)).find(x=>x.web.some(d=>d.endpoint.endsWith('/desk')));
   assert.ok(desk.ttl>3400&&desk.ttl<=3600,'a phone that is off is not woken by it once the quiet hours begin: '+desk.ttl);
   assert.ok((await targets(asked)).some(x=>x.ttl===86400));
   await chosen('desk',{},{on:false});
  });

  // What an installed app asks for its phone: «bind» with a sign-in, «sync» (a new address) and «unbind» without one.
  const app=(key,action,token,name)=>raw('select native_device_action($1,$2,$3,$4,$5,$6,null,$7)',[id(key),'admin',String(key).padStart(64,'0'),action,token,name&&userId(mail(name)),name&&mail(name)]);
  await t.test('the installed administrator app gets the same line, by the same rule',async()=>{
   await clean();
   await app(301,'bind','native-admin','admin');await app(303,'bind','native-off','admin');await app(303,'unbind');await app(304,'bind','native-desk','desk');
   const {notice:asked}=await decision(),reached=await reach(asked);
   assert.deepEqual(Object.keys(reached).filter(p=>p.startsWith('native')).sort(),['native-admin','native-desk']);
   assert.deepEqual(reached['native-admin'],reached.admin);
   assert.deepEqual(await raw('select native_only from native_push_preferences where user_id=$1',[userId(mail('admin'))]),[{native_only:true}],'what the app once chose takes nothing from a browser that was turned on');
   const device=(await targets(asked)).flatMap(x=>x.native)[0];
   assert.deepEqual(Object.keys(device).sort(),['app_scope','binding_id','fcm_token','installation_id']);
   await raw('delete from push_subscriptions where admin_email is not null');await raw('delete from net.calls where true');
   await decision(id(102));assert.equal((await calls()).length,1,'a phone with the installed app alone is reason enough to send');
   await raw("delete from native_push_devices where app_scope='admin'");await raw('delete from net.calls where true');
   await decision(id(103));assert.deepEqual(await calls(),[],'nobody turned the notices on: nothing leaves');
   for(const name of people.slice(0,7)){await as(name);await subscribe(name);}
   await chosen('orders',{status:false});await raw('delete from net.calls where true');
   await notice('order_exchange',{title:'تبديل #5'});assert.deepEqual(await calls(),[],'a kind nobody chose is not even sent');
  });

  await t.test('an installed app whose sign-in has ended stays silent when its account signs in elsewhere',async()=>{
   await clean();
   const {notice:asked}=await decision(),admin=userId(mail('admin')),installed=async()=>(await phones(asked)).filter(p=>p.startsWith('native'));
   try{
    await app(301,'bind','native-lost','admin');await app(304,'bind','native-desk','desk');
    for(const table of ['native_push_devices','native_push_preferences'])await raw(`update ${table} set updated_at=now()-interval '3 days' where user_id=$1`,[admin]);
    await raw("update auth.sessions set created_at=now()-interval '4 days' where user_id=$1",[admin]);
    assert.deepEqual(await installed(),['native-desk','native-lost']);
    await raw('delete from auth.sessions where user_id=$1',[admin]);await seedSession(db,admin,id(702));
    assert.deepEqual(await installed(),['native-desk'],'a new sign-in is not the one of that phone');
    await app(301,'sync','native-lost');
    assert.deepEqual(await installed(),['native-desk'],'a new address is not a sign-in');
    await raw('update owner_private.runtime_state set session_cutoff=clock_timestamp() where id');await app(304,'sync','native-desk');
    assert.deepEqual(await installed(),[],'nor is it one after a restored backup');
    await raw('update owner_private.runtime_state set session_cutoff=null where id');
    await app(301,'bind','native-lost','admin');
    assert.deepEqual(await installed(),['native-desk','native-lost'],'signed in on that phone again');
   }finally{
    await raw('update owner_private.runtime_state set session_cutoff=null where id');await raw("delete from native_push_devices where app_scope='admin'");await seedSession(db,admin);
   }
  });

  await t.test('a new pickup request that no captain takes tells the administration',async()=>{
   await clean();
   await raw(`insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values('${userId(mail('seller'))}','${id(81)}','${userId(mail('admin'))}','supervisor','${NAME}','${PHONE}')`);
   await raw("insert into commerce_settings(id,supervisor_min,supervisor_max,withdrawals_enabled) values(true,5,15,true) on conflict(id) do update set withdrawals_enabled=true");
   await raw('select naturecare_private.ledger_add($1,null,$2,$3,null,$4,$5,$6,$7)',[userId(mail('seller')),'admin_reward',900000,id(900),'رصيد',userId(mail('admin')),'test-credit']);
   await raw('delete from net.calls where true');
   await as('seller');await one('select earnings_request_withdrawal($1,$2,$3)',[id(401),745000,id(9)]);
   const [row]=await raw("select id,kind,level,title,body,(select request_no from naturecare_private.withdrawals where id=$1)::text no from notifications where audience='admin'",[id(401)]);
   assert.deepEqual([row.kind,row.level,row.title,row.body],['withdrawal','warn','طلب قبض بلا كابتن #'+row.no,NAME+' · المستحق للدفع 745000 ل.س']);
   assert.deepEqual(await calls(),[{kind:'console_notice',notice:row.id}]);
   const message=(await reach(row.id)).desk;
   assert.deepEqual([message.body,message.target],['طلب قبض بانتظارك',{route:'pickups',id:id(401)}],'the notice of the centre finds its record by the number');
   await as('admin');
   const listed=(await one("select admin_notifications('action',0,5)")).rows[0];
   assert.deepEqual([listed.id,listed.needs_action,listed.target.route],[row.id,true,'pickups']);
   await as('seller');await one('select earnings_request_withdrawal($1,$2,$3)',[id(401),745000,id(9)]);
   assert.equal((await raw("select count(*)::int n from notifications where kind='withdrawal'"))[0].n,1,'the same request again tells nobody twice');
   await as('seller');await one('select earnings_request_withdrawal($1,$2,$3)',[id(403),1250.5,id(9)]);
   assert.deepEqual((await raw("select body from notifications where kind='withdrawal' order by created_at desc limit 1")),[{body:NAME+' · المستحق للدفع 1250.5 ل.س'}],'the amount as it is, with its fraction');
   await replica(`insert into warehouses(id,name) values('${id(3)}','م');update captains set warehouse_id='${id(3)}' where id='${C}';update delivery_areas set captain_id='${C}' where id='${id(9)}';delete from notifications where true;`);
   await as('seller');await one('select earnings_request_withdrawal($1,$2,$3)',[id(402),5000,id(9)]);
   assert.deepEqual(await raw("select audience from notifications where kind='withdrawal'"),[{audience:'captain'}],'a request with a captain is his');
  });

  await t.test('a pickup request that loses its captain through an edit tells the administration too',async()=>{
   await clean();
   await replica(`insert into warehouses(id,name) values('${id(3)}','م') on conflict do nothing;update captains set warehouse_id='${id(3)}' where id='${C}';update delivery_areas set captain_id='${C}' where id='${id(9)}';
    insert into delivery_areas(id,name,province_id,delivery_fee) values('${id(10)}','المهاجرين','${id(4)}',7);`);
   await raw(`insert into sales_teams(id,name,join_code,default_margin,supervisor_auth_id) values('${id(71)}','فريق','ROSE22',0,'${userId(mail('seller'))}')`);
   const told=()=>raw("select audience,kind,level,title,body from notifications order by created_at,audience");
   const edit=async(operation,revision,amount,area)=>{await as('seller');return one('select marketer_edit_pickup($1,$2,$3,$4,$5,0,$6,$7)',[id(410),id(operation),revision,amount,id(area),'سلمى','0933111222']);};
   await as('seller');await one('select marketer_submit_pickup($1,$2,$3,0,$4,$5)',[id(410),5000,id(9),'سلمى','0933111222']);
   assert.deepEqual((await told()).map(x=>x.audience),['captain'],'the captain of the area has it');
   await raw('delete from notifications where true');await raw('delete from net.calls where true');
   await edit(411,0,6200.25,10);
   const [{no}]=await raw('select request_no::text no from naturecare_private.withdrawals where id=$1',[id(410)]);
   assert.deepEqual(await told(),[{audience:'admin',kind:'withdrawal',level:'warn',title:'طلب قبض بلا كابتن #'+no,body:NAME+' · المستحق للدفع 6200.25 ل.س'}],'the new amount, and nobody else');
   const [{id:lost}]=await raw('select id from notifications');
   assert.deepEqual(await calls(),[{kind:'console_notice',notice:lost}]);
   assert.deepEqual((({body,target})=>[body,target])((await reach(lost)).desk),['طلب قبض بانتظارك',{route:'pickups',id:id(410)}]);
   await as('desk');const centre=await one("select admin_notifications('action',0,5)");
   assert.deepEqual([centre.action_count,centre.rows[0].target.id],[1,id(410)],'the centre counts it');
   await edit(411,0,6200.25,10);await edit(412,1,6000,10);
   assert.equal((await told()).length,1,'the same edit again, and an edit of what waits already, tell nobody twice');
   await as('seller');await one('select earnings_request_withdrawal($1,$2,$3)',[id(413),7000,id(10)]);
   assert.equal((await reach((await raw("select id from notifications where audience='admin' order by created_at desc limit 1"))[0].id)).desk.body,'طلبا قبض بانتظارك','both wait, and both are counted');
   await edit(414,2,6000,9);
   assert.deepEqual((await told()).slice(-1).map(x=>[x.audience,x.title]),[['captain','تحديث طلب القبض #'+no]],'with a captain again it is his');
   assert.deepEqual(await targets(lost),[],'and waits for nobody else');
  });

  await t.test('no name, phone, address, amount or order number leaves, from any place that writes to the administration',async()=>{
   await clean();
   const UUID=/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;
   const sources=await raw("select p.oid::regprocedure::text name,pg_get_functiondef(p.oid) src from pg_proc p where p.prokind='f' and p.pronamespace in ('public'::regnamespace,'naturecare_private'::regnamespace,'owner_private'::regnamespace)");
   // Every place names its kind, and every kind belongs to a line of the settings.
   const places=sources.flatMap(({name,src})=>{
    const kinds=[...src.matchAll(/\bnotify\(\s*'admin'\s*,\s*null\s*,\s*'(\w+)'/gi)].map(m=>m[1]);
    assert.equal(kinds.length,(src.match(/\bnotify\(\s*'admin'/gi)||[]).length,name+' names the kind it writes');return kinds;
   });
   assert.ok(places.length>=38,'the walk found the places: '+places.length);
   const named=fn=>sources.filter(s=>fn(s.src)).map(s=>s.name).sort();
   assert.deepEqual(named(src=>/insert into (public\.)?notifications\b/i.test(src)&&/'admin'/.test(src)),['naturecare_private.peer_notify(uuid,text,boolean)','notify(text,uuid,text,text,text,text,uuid)'],'beside notify, the only one that writes its row itself');
   assert.deepEqual(named(src=>/dispatch_order_push\(\s*'admin'/i.test(src)),['naturecare_private.peer_notify(uuid,text,boolean)']);
   assert.deepEqual(named(src=>/'admins'\s*,\s*true|\/admin\.html/i.test(src)),[],'no other sender to the administrators is left');
   assert.deepEqual(named(src=>/push_to_admins/i.test(src)),['push_to_admins(text,text,text)'],'nothing calls it');
   await raw('select push_to_admins($1,$2,$3)',[NAME,PHONE,'tag']);assert.deepEqual(await calls(),[],'and a text without a notice reaches nobody');
   const kinds=[...new Set([...places,'peer_transfer'])].sort();
   assert.deepEqual((await raw('select kind from naturecare_private.console_push_kinds() order by kind collate "C"')).map(r=>r.kind),kinds,'each kind that is written has its line, and no line without a kind');
   assert.deepEqual((await raw('select kind from naturecare_private.notice_kinds() order by kind collate "C"')).map(r=>r.kind),kinds,'and its section');

   await as('admin');await choose(Object.fromEntries((await settings()).kinds.map(k=>[k.id,true])));
   const secrets=[NAME,'ليان',PHONE,ADDRESS,AMOUNT,'745,000','سامي','#'+orderNo],allowed=/^(\d+ )?[\u0621-\u0652 ]+(\d+ )?[\u0621-\u0652 ]*(: [\u0621-\u0652 ]+)?$/;
   const checked=[];
   const leaves=async(kind,n)=>{
    for(const call of await calls())assert.deepEqual(Object.keys(call).sort(),['kind','notice'],kind),assert.equal(call.kind,'console_notice'),assert.match(call.notice,UUID);
    for(const {message} of await targets(n)){
     assert.deepEqual(Object.keys(message).sort(),['body','count','icon','kind','tag','target','title','url'],kind);
     assert.equal(message.title,'NatureCare');assert.match(message.body,allowed,kind);
     const numbers=(message.body.match(/\d+/g)||[]).map(Number);assert.ok(numbers.every(x=>x<=message.count),kind+': a number is a count');
     for(const [key,value] of Object.entries(message.target))assert.match(value,['id','record','order_id'].includes(key)?UUID:/^[a-z-]+$/,kind+' '+key);
     assert.match(message.url,/^\/console\?open=[a-z-]+(&(page=[a-z-]+|(id|record|order_id)=[0-9a-f-]{36}))*$/);
     for(const secret of secrets)assert.ok(!JSON.stringify(message).includes(secret),kind+': '+secret);
     checked.push(kind);
    }
   };
   for(const kind of kinds){
    await clean();
    const n=await notice(kind,{title:`${NAME} #${orderNo}`,body:`${NAME}\n${PHONE}\n${ADDRESS}\n${AMOUNT} ل.س\nسامي`,order:O});
    assert.equal((await calls()).length,1,kind+' is sent');await leaves(kind,n);
   }
   for(const kind of ['status','captain_note','order_return','payment_method','negative_balance','info','availability_suggestion'])assert.ok(checked.includes(kind),kind);
   // The real senders, with their own words.
   const last=()=>one("select id from notifications where audience='admin' order by created_at desc limit 1"),titles=[];
   const real=async(kind,act)=>{await clean();await act();const [row]=await raw('select kind,title,body from notifications where id=$1',[await last()]);assert.equal(row.kind,kind);titles.push(row.title+row.body);await leaves(kind,await last());};
   await as('captain');
   await real('status',()=>raw("update orders set status='no_answer' where id=$1",[O]));
   await as('captain');
   await real('captain_note',()=>raw('update orders set captain_note=$2 where id=$1',[O,'هاتف آخر '+PHONE]));
   await real('price_request',()=>raw(`insert into price_requests(id,order_id,captain_id,old_total,new_total,reason) values('${id(201)}','${O}','${C}',745000,700000,'خصم')`));
   await real('peer_transfer',async()=>{
    await replica(`delete from naturecare_private.peer_transfers where true;insert into naturecare_private.peer_transfers(id,transfer_no,kind,sender_id,receiver_id,sender_name,receiver_name,status,revision,amount,currency) overriding system value values('${id(212)}',12,'cash','${C}','${id(12)}','${NAME}','سامي','disputed',1,745000,'ل.س')`);
    await raw('select naturecare_private.peer_notify($1,$2,true)',[id(212),`${NAME} ${AMOUNT}`]);await raw("delete from net.calls where payload->>'captain_id' is not null");
   });
   assert.ok(titles.slice(0,3).every(x=>x.includes(orderNo)&&x.includes(NAME)),'the notices themselves do say it, in the console');
   assert.ok(checked.includes('price_request')&&checked.includes('peer_transfer'));
  });

  await t.test('the push of the captain is what it was',async()=>{
   await clean();
   await raw(`select dispatch_order_push('captain','${C}','عنوان','نص','notification:${id(1)}','${O}'),dispatch_order_push('captain','${C}','عنوان','نص','notification:${id(1)}',null)`);
   assert.equal(captainBefore.length,2);assert.deepEqual(await calls(),captainBefore);
   await db.exec('reset role;set role service_role');
   assert.deepEqual((await db.query('select endpoint from web_push_targets(false,$1)',[C])).rows.map(r=>r.endpoint),['https://fcm.googleapis.com/fcm/send/captain']);
  });
 }finally{await db.close();}
});

test('the migration can be taken back, and leaves what there was',async()=>{
 const PICTURE=`select 'function' kind,p.oid::regprocedure::text name,pg_get_functiondef(p.oid)||coalesce(p.proacl::text,'') body from pg_proc p where p.pronamespace in ('public'::regnamespace,'naturecare_private'::regnamespace,'owner_private'::regnamespace) and p.prokind='f'
  union all select 'table',c.oid::regclass::text,concat_ws(' ',c.relkind,c.relrowsecurity,c.relacl) from pg_class c where c.relnamespace in ('public'::regnamespace,'naturecare_private'::regnamespace) and c.relkind in ('r','v','m')
  union all select 'index',indexrelid::regclass::text,pg_get_indexdef(indexrelid) from pg_index where indrelid in (select oid from pg_class where relnamespace in ('public'::regnamespace,'naturecare_private'::regnamespace))
  union all select 'trigger',tgrelid::regclass::text||'.'||tgname,pg_get_triggerdef(oid) from pg_trigger where not tgisinternal order by 1,2`;
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  let before;const picture=async()=>new Map((await db.query(PICTURE)).rows.map(r=>[r.kind+' '+r.name,r.body]));
  await bootstrap(db,{migrationFiles:files,beforeMigration:async file=>{if(file===FILE)before=await picture();}});
  await db.exec(fs.readFileSync(path.join(__dirname,'../docs/verification/console-push-rollback.sql'),'utf8'));
  const after=await picture();
  assert.deepEqual([...after.keys()].filter(k=>!before.has(k)),[],'left behind');assert.deepEqual([...before.keys()].filter(k=>!after.has(k)),[],'lost');
  assert.deepEqual([...before.keys()].filter(k=>before.get(k)!==after.get(k)),[],'changed');
 }finally{await db.close();}
});
