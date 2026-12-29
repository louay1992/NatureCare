// Earnings ledger on the real migration chain: delivery credits the saved shares of the marketer, the supervisor,
// the sales manager and the deputy; withdrawals, administration rewards and deductions, supervisor rewards; a return
// after payout reverses every share, goes negative with an alert, and later profit covers it. Nothing counts twice.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('earnings: accrual on delivery, payouts, rewards, deductions, return after payout, negative alert, no double counting',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'earn-admin@test',supervisor:'earn-supervisor@test',captain:'earn-captain@test',manager:'earn-manager@test',deputy:'earn-deputy@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const customer={name:'Earn customer',phone:'0900000044',address:'Earn street 4',note:''};
 const balance=async role=>{await db.exec('reset role');return Number(await one('select naturecare_private.ledger_balance($1)',[who(role).uid]));};
 const mine=async role=>{await as(role);return one('select earnings_my_statement()');};
 let province,area,team,member;
 const placeOrder=async(key,qty=2,profit=10)=>{
  await as('marketer');
  const items=JSON.stringify([{product_id:id(1),qty,profit}]);
  const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,items]);
  return one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,province,area,JSON.stringify(customer),items]);
 };
 const deliver=async order=>{await as('captain');await one("select set_order_status($1,'in_delivery',null)",[order]);await one('select deliver_order($1,null)',[order]);};
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost) values('${id(1)}','Rose',100,40);
   insert into warehouses(id,name) values('${id(3)}','Main');
   insert into captains(id,name,email,warehouse_id,auth_user_id,delivery_fee) values('${id(2)}','Captain','${emails.captain}','${id(3)}','${userId(emails.captain)}',0);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',20);
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
    ('${userId(emails.supervisor)}','${id(81)}','${userId(emails.admin)}','supervisor','مشرفة','0911000081'),
    ('${userId(emails.manager)}','${id(82)}','${userId(emails.admin)}','manager','مديرة','0911000082'),
    ('${userId(emails.deputy)}','${id(83)}','${userId(emails.admin)}','deputy','نائبة','0911000083');`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});const category=await save('category',null,{name:'Care'});await save('limits',null,{min:5,max:15});
  area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  team=await save('team',null,{name:'Earn team',join_code:'EARN2026',supervisor_email:emails.supervisor,default_margin:10});
  await save('product',id(1),{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  await db.exec(`reset role;update sales_teams set manager_id='${userId(emails.manager)}',deputy_id='${userId(emails.deputy)}' where id='${team}'`);
  // The administration sets the leaders' per-unit rates (percent of the administration price) and withdrawal rules.
  await as('admin');await one("select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1}'::jsonb)");
  await as('admin');
  const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[id(20),'marketer','Mira','0900000201',province,team,null,[],null,null,null,null,null,null]);
  await db.exec('reset role');
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(120),prepared.email,{nc_staff_request:id(20),sales_role:'marketer'}]);
  await seedSession(db,id(120));managed.marketer={email:prepared.email,uid:id(120)};
  member=await one('select id from marketer_memberships where auth_user_id=$1',[id(120)]);
  await as('supervisor');await one('select commerce_decide_member($1,true)',[member]);

  await t.test('tracking-note consent belongs to the current installation, binding and active owner',async()=>{
   const installation=id(910),binding=id(911);
   await db.exec('reset role');
   await db.query("insert into native_push_devices(installation_id,app_scope,secret_hash,fcm_token,user_id,binding_id,enabled) values($1,'marketer',$2,'note-test-token',$3,$4,true)",[installation,'a'.repeat(64),who('marketer').uid,binding]);
   await as('marketer');
   assert.equal(await one('select marketer_enable_tracking_notes($1,$2,true)',[installation,id(912)]),false);
   assert.equal(await one('select marketer_enable_tracking_notes($1,$2,true)',[installation,binding]),true);
   await assert.rejects(one('select marketer_tracking_push_targets($1)',[who('marketer').uid]),/permission denied/);
   await as('supervisor');
   // Supervisors have their own scope. Neither enabling nor disabling a
   // marketer's installation is allowed, even with its current binding.
   assert.equal(await one('select marketer_enable_tracking_notes($1,$2,true)',[installation,binding]),false);
   assert.equal(await one('select marketer_enable_tracking_notes($1,$2,false)',[installation,binding]),false);
   await as('manager');
   await assert.rejects(one('select marketer_enable_tracking_notes($1,$2,true)',[installation,binding]),/عضوية/);
   await db.exec('reset role');
   assert.equal(await one('select live_tracking_notes from native_push_devices where installation_id=$1',[installation]),true);
   await db.query('update native_push_devices set binding_id=$2 where installation_id=$1',[installation,id(913)]);
   assert.equal(await one('select live_tracking_notes from native_push_devices where installation_id=$1',[installation]),false);
   await as('marketer');
   assert.equal(await one('select marketer_enable_tracking_notes($1,$2,true)',[installation,binding]),false);
  });
  let first;
  await t.test('delivery credits each saved share once: marketer 20, supervisor 20, manager 4, deputy 2',async()=>{
   first=await placeOrder(id(31));
   await db.exec('reset role');
   const snap=(await db.query('select manager_share::numeric m,deputy_share::numeric d,manager_auth_id,deputy_auth_id from order_price_snapshots')).rows[0];
   assert.deepEqual([Number(snap.m),Number(snap.d),snap.manager_auth_id,snap.deputy_auth_id],[2,1,who('manager').uid,who('deputy').uid],'the leaders’ shares are saved on the order line');
   assert.equal(await balance('marketer'),0,'nothing is due before delivery');
   await as('marketer');
   let feed = (await one('select marketer_live_orders()')).orders;
   assert.equal(feed.find(x=>x.id===first).started,false);
   assert.equal(feed.find(x=>x.id===first).profit_recorded,false);
   await assert.rejects(one('select marketer_live_order_snapshot($1,$2)',[who('marketer').uid,first]),/permission denied/);
   await db.exec('reset role');
   await db.query("update orders set status='other',captain_note=$2 where id=$1",[first,'ملاحظة خاصة '+ 'أ'.repeat(800)]);
   await as('marketer');
   const noteFeed=(await one('select marketer_live_orders()')).orders.find(x=>x.id===first);
   assert.equal(noteFeed.status_note.length,600);
   await db.exec('reset role');
   await db.query("update orders set status='assigned' where id=$1",[first]);
   await as('marketer');
   assert.equal((await one('select marketer_live_orders()')).orders.find(x=>x.id===first).status_note,null);
   await deliver(first);
   await as('marketer'); feed=(await one('select marketer_live_orders()')).orders;
   const tracking=feed.find(x=>x.id===first);
   assert.equal(tracking.status,'delivered'); assert.equal(tracking.started,true);
   assert.equal(Number(tracking.profit),20); assert.equal(tracking.profit_recorded,true);
   assert.ok(tracking.revision>0);
   for(const field of ['customer_name','customer_phone','customer_address','captain_id']) assert.equal(tracking[field],undefined);
   await one("select marketer_save_home_preferences(array['tracking','balance'],null)");
   assert.deepEqual((await one('select marketer_home_preferences()')).cards,['tracking','balance']);
   assert.equal((await one('select marketer_home_preferences()')).smart,true);
   await one("select marketer_save_home_layout(array['deals','pickup','points','arrivals'],12,false)");
   assert.deepEqual(await one('select marketer_home_preferences()'),{cards:['deals','pickup','points','arrivals'],goal:12,smart:false});
   await assert.rejects(one("select marketer_save_home_layout(array['deals','deals'],null,true)"),/البطاقات/);
   await assert.rejects(one("select marketer_save_home_layout(array['weather'],null,true)"),/check/);
   assert.deepEqual([await balance('marketer'),await balance('supervisor'),await balance('manager'),await balance('deputy')],[20,20,4,2]);
   // The same order cannot be credited again: a repeated delivery is refused.
   await as('captain');await assert.rejects(one('select deliver_order($1,null)',[first]),/جاهز/);
   const s=await mine('marketer');
   assert.equal(s.entries.length,1);assert.equal(s.entries[0].kind,'order_profit');assert.equal(Number(s.entries[0].order_no)>0,true);
  });

  await t.test('withdrawals follow the console rules, hold the amount at once and never exceed the balance',async()=>{
   await as('marketer');await assert.rejects(one('select earnings_request_withdrawal($1,10)',[id(401)]),/غير مفعّل/);
   await as('admin');await one("select earnings_save_settings('{\"enabled\":true,\"min\":5,\"note\":\"يُصرف نقداً عبر المشرفة\"}'::jsonb)");
   let s=await mine('marketer');assert.deepEqual([s.settings.enabled,Number(s.settings.min),s.settings.note],[true,5,'يُصرف نقداً عبر المشرفة'],'the app reads the console settings');
   await as('marketer');
   await assert.rejects(one('select earnings_request_withdrawal($1,3)',[id(401)]),/أقل مبلغ/);
   await assert.rejects(one('select earnings_request_withdrawal($1,30)',[id(401)]),/أكبر من الرصيد/);
   s=await one('select earnings_request_withdrawal($1,15)',[id(401)]);
   assert.deepEqual([Number(s.balance),Number(s.held)],[5,15]);
   s=await one('select earnings_request_withdrawal($1,15)',[id(401)]);
   assert.deepEqual([Number(s.balance),Number(s.held)],[5,15],'the same request again does not hold twice');
   await assert.rejects(one('select earnings_request_withdrawal($1,6)',[id(402)]),/أكبر من الرصيد/,'held money is not available');
   await as('admin');const o=await one('select earnings_admin_overview()');
   assert.equal(o.withdrawals.length,1);assert.equal(Number(o.withdrawals[0].amount),15);
   await one("select earnings_admin_withdrawal($1,true,'نقداً')",[id(401)]);
   await assert.rejects(one("select earnings_admin_withdrawal($1,false,null)",[id(401)]),/سابقاً/);
   s=await mine('marketer');assert.deepEqual([Number(s.balance),Number(s.held),s.withdrawals[0].status],[5,0,'paid']);
   // A rejected request gives the money back.
   await as('supervisor');await one('select earnings_request_withdrawal($1,10)',[id(403)]);
   assert.equal(await balance('supervisor'),10);
   await as('admin');await one("select earnings_admin_withdrawal($1,false,'بيانات ناقصة')",[id(403)]);
   assert.equal(await balance('supervisor'),20);
  });

  await t.test('administration rewards (company-funded) and deductions show with their reason',async()=>{
   await as('admin');
   await one("select earnings_admin_adjust($1,$2,'reward',7,'أفضل مبيعات الأسبوع')",[id(501),who('marketer').uid]);
   await one("select earnings_admin_adjust($1,$2,'deduction',3,'تأخر تسليم العهدة')",[id(502),who('marketer').uid]);
   await one("select earnings_admin_adjust($1,$2,'deduction',3,'تأخر تسليم العهدة')",[id(502),who('marketer').uid]);
   for(const args of [[who('marketer').uid,'reward',3,'تأخر تسليم العهدة'],[who('marketer').uid,'deduction',4,'تأخر تسليم العهدة'],
     [who('marketer').uid,'deduction',3,'سبب مختلف'],[who('supervisor').uid,'deduction',3,'تأخر تسليم العهدة']]){
    await assert.rejects(one('select earnings_admin_adjust($1,$2,$3,$4,$5)',[id(502),...args]),/مختلفة/);
   }
   await assert.rejects(one("select earnings_admin_adjust($1,$2,'deduction',3,'')",[id(503),who('marketer').uid]),/السبب/);
   assert.equal(await balance('marketer'),9,'5 + 7 - 3, the repeated deduction counted once');
   const s=await mine('marketer');
   const d=s.entries.find(e=>e.kind==='admin_deduction');assert.equal(d.reason,'تأخر تسليم العهدة');assert.equal(Number(d.amount),-3);
   await as('marketer');await assert.rejects(one("select earnings_admin_adjust($1,$2,'reward',100,'xxx')",[id(504),who('marketer').uid]),/الإدارة/);
  });

  await t.test('a supervisor rewards her marketer from her own balance, never beyond it',async()=>{
   await as('supervisor');
   await assert.rejects(one("select earnings_team_reward($1,$2,25,'تشجيع')",[id(601),member]),/أكبر من رصيدك/);
   await one("select earnings_team_reward($1,$2,8,'تشجيع')",[id(601),member]);
   await one("select earnings_team_reward($1,$2,8,'تشجيع')",[id(601),member]);
   assert.deepEqual([await balance('supervisor'),await balance('marketer')],[12,17],'moved once: 20-8 and 9+8');
   await as('manager');await assert.rejects(one("select earnings_team_reward($1,$2,1,'xxx')",[id(602),member]),/غير مسموح/);
  });

  await t.test('returning the delivered order after payout reverses every share; negative balances alert the administration',async()=>{
   await db.exec('reset role;delete from notifications');
   await as('admin');await one("select return_order($1,true,'الزبون رفض المنتج')",[first]);
   assert.deepEqual([await balance('marketer'),await balance('supervisor'),await balance('manager'),await balance('deputy')],[-3,-8,0,0],
    'marketer 17-20, supervisor 12-20, manager 4-4, deputy 2-2');
   await db.exec('reset role');
   assert.equal(Number(await one("select qty from stock where product_id=$1",[id(1)])),20,'the goods are back in stock');
   const alerts=(await db.query("select title,body from notifications where kind='negative_balance' and audience='admin' order by title")).rows;
   assert.equal(alerts.length,2,'one alert per person who went negative');
   assert.ok(alerts.every(a=>/مرتجع/.test(a.body)&&/-/.test(a.body)),JSON.stringify(alerts));
   await as('admin');const o=await one('select earnings_admin_overview()');
   assert.deepEqual(o.negative.map(n=>[n.name,Number(n.balance),n.cause.kind]).sort(),[['Mira',-3,'order_return'],['مشرفة',-8,'order_return']]);
   assert.deepEqual([o.negative.map(n=>n.role).sort(),Number(o.totals.people),Number(o.totals.held)],[['marketer','supervisor'],4,0],'totals come from the ledger, not a list of everyone');
   // The return can only happen once; a non-delivered order cannot be returned.
   await assert.rejects(one('select return_order($1,true,null)',[first]),/المُسلَّمة/);
   assert.equal(await balance('marketer'),-3);
   await as('marketer');await assert.rejects(one('select earnings_request_withdrawal($1,5)',[id(404)]),/أكبر من الرصيد/,'no withdrawal while negative');
  });

  await t.test('a deduction can also go negative and alerts; later profit covers the debt',async()=>{
   await db.exec('reset role;delete from notifications');
   await as('admin');await one("select earnings_admin_adjust($1,$2,'deduction',2,'فقدان عينة')",[id(505),who('deputy').uid]);
   assert.equal(await balance('deputy'),-2);
   await db.exec('reset role');assert.equal(Number(await one("select count(*) from notifications where kind='negative_balance' and body like '%فقدان عينة%'")),1);
   const second=await placeOrder(id(32));await deliver(second);
   assert.deepEqual([await balance('marketer'),await balance('supervisor'),await balance('deputy')],[17,12,0],'-3+20, -8+20, -2+2');
   await as('admin');assert.equal((await one('select earnings_admin_overview()')).negative.length,0);
  });

  await t.test('a new manager/deputy rate applies to new orders only; pending orders keep the rate they were placed with',async()=>{
   const [manager0,deputy0]=[await balance('manager'),await balance('deputy')];
   const pending=await placeOrder(id(33));
   await as('admin');await one('select earnings_save_settings($1::jsonb)',[JSON.stringify({manager_rate:5,deputy_rate:3})]);
   assert.deepEqual([Number((await one('select earnings_admin_overview()')).settings.manager_rate),Number((await one('select earnings_admin_overview()')).settings.deputy_rate)],[5,3]);
   const fresh=await placeOrder(id(34));
   await deliver(pending);
   assert.deepEqual([await balance('manager')-manager0,await balance('deputy')-deputy0],[4,2],'the pending order keeps 2% and 1% of the price (100 x 2 units)');
   await deliver(fresh);
   assert.deepEqual([await balance('manager')-manager0,await balance('deputy')-deputy0],[14,8],'the new order uses 5% and 3%');
   await db.exec('reset role');
   const shares=(await db.query('select s.manager_share::numeric m,s.deputy_share::numeric d from order_price_snapshots s join order_items i on i.id=s.item_id where i.order_id=any($1::uuid[]) order by s.manager_share',[[pending,fresh]])).rows.map(r=>[Number(r.m),Number(r.d)]);
   assert.deepEqual(shares,[[2,1],[5,3]],'each order line keeps the per-unit share it was saved with');
  });

  await t.test('the statement is the ledger: sums match, keys are unique, rows cannot be changed',async()=>{
   await db.exec('reset role');
   for(const role of ['marketer','supervisor','manager','deputy']){
    const s=await mine(role);
    const total=Math.round(s.entries.reduce((a,e)=>a+Number(e.amount),0)*100)/100;
    assert.equal(total,Number(s.balance),role+' statement sums to its balance');
   }
   await db.exec('reset role');
   assert.equal(Number(await one('select count(*)-count(distinct dedupe_key) from naturecare_private.ledger_entries')),0);
   await assert.rejects(db.query('update naturecare_private.ledger_entries set amount=1'),/لا تُعدَّل/);
   await assert.rejects(db.query('delete from naturecare_private.ledger_entries'),/لا تُعدَّل/);
   for(const role of ['anon','authenticated']){
    await db.exec('reset role;set role '+role);
    await assert.rejects(db.query('select * from naturecare_private.ledger_entries'),/permission denied/);
   }
   await db.exec('reset role');
  });
  await t.test('user directory: one paginated list per kind of user with balances, teams, captain account and areas',async()=>{
   await db.exec('reset role');
   // A team holds at most 100 active marketers: the new ones fill Earn team to 100, the rest join two teams with no leaders.
   const overflow=await one("insert into sales_teams(name,join_code,default_margin) values('Earn overflow','EARNXTRA',10) returning id");
   const overflow2=await one("insert into sales_teams(name,join_code,default_margin) values('Earn overflow 2','EARNXTRB',10) returning id");
   const room=100-Number(await one("select count(*) from marketer_memberships where team_id=$1 and status='approved'",[team]));
   await db.query(`insert into marketer_memberships(team_id,name,phone,province_id,status)
     select case when g<=$4 then $1::uuid when g<=$4+100 then $3::uuid else $5::uuid end,'مسوّقة '||lpad(g::text,4,'0'),'0955'||lpad(g::text,6,'0'),$2,'approved'
     from generate_series(1,250) g`,[team,province,overflow,room,overflow2]);
   const dir=async(role,search=null,limit=50,offset=0)=>{await as('admin');return one('select admin_user_directory($1,$2,$3,$4)',[role,search,limit,offset]);};
   let d=await dir('marketer');
   assert.deepEqual([d.total,d.rows.length,d.counts.marketer,d.counts.captain,d.counts.supervisor,d.counts.manager,d.counts.deputy],[251,50,251,1,1,1,1]);
   const page6=await dir('marketer',null,50,250);assert.equal(page6.rows.length,1,'the last page holds the remainder');
   assert.equal(Number((await dir('marketer',null,500)).limit),100,'a page never exceeds 100 rows');
   d=await dir('marketer','0900000201');
   assert.equal(d.total,1);const mira=d.rows[0];
   await db.exec('reset role');
   assert.deepEqual([mira.name,mira.team,mira.team_code,mira.supervisor,mira.province,Number(mira.balance)],
     ['Mira','Earn team','EARN2026','مشرفة','Damascus',Number(await one('select naturecare_private.ledger_balance($1)',[who('marketer').uid]))]);
   assert.equal((await dir('marketer','100%')).total,0,'search text is literal, never a pattern');
   // A marketer account created without a team is listed too, so it can be assigned.
   await db.exec('reset role');await seedAccount(db,'lina@sales.test');
   await db.query("insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id) values($1,$2,$3,'marketer','Lina','0933000777',$4)",[userId('lina@sales.test'),id(90),who('admin').uid,province]);
   d=await dir('marketer','lina');
   assert.deepEqual([d.total,d.rows[0].status,d.rows[0].team,d.counts.marketer],[1,'no_team',null,252]);
   await as('admin');assert.equal((await one("select admin_user_details('marketer',$1)",[userId('lina@sales.test')])).status,'no_team');
   d=await dir('captain');const cap=d.rows[0];
   assert.deepEqual([cap.name,cap.warehouse,Number(cap.areas),cap.linked,cap.collections],['Captain','Main',1,true,null]);
   assert.ok(Number(cap.delivered)>0&&Number(cap.due)>0,'the captain owes the delivered sales');
   for(const role of ['supervisor','manager','deputy']){
    d=await dir(role);assert.equal(d.rows.length,1,role);
    assert.equal(d.rows[0].teams,'Earn team · EARN2026');assert.equal(Number(d.rows[0].marketers),100,role+' sees the team marketers');
   }
   await as('admin');
   const capDetails=await one("select admin_user_details('captain',$1)",[id(2)]);
   assert.deepEqual(capDetails.areas.map(a=>[a.name,a.province,Number(a.fee)]),[['Mazza','Damascus',7]]);
   assert.equal(capDetails.warehouse.name,'Main');assert.equal(Number(capDetails.account.due),Number(cap.due));
   const md=await one("select admin_user_details('marketer',$1)",[member]);
   assert.deepEqual([md.team.code,md.team.manager,md.team.deputy,Number(md.orders.delivered)>0,Number(md.orders.returned)],['EARN2026','مديرة','نائبة',true,1]);
   const sd=await one("select admin_user_details('supervisor',$1)",[who('supervisor').uid]);
   assert.deepEqual([sd.phone,sd.teams[0].code,Number(sd.teams[0].marketers)],['0911000081','EARN2026',100]);
   // Edits: name and province for sales accounts, the name for a captain; audited; the phone stays the sign-in identity.
   await one("select admin_user_update('marketer',$1,$2::jsonb)",[member,JSON.stringify({name:'Mira Haddad'})]);
   await one("select admin_user_update('captain',$1,$2::jsonb)",[id(2),JSON.stringify({name:'Captain Sami'})]);
   await assert.rejects(one("select admin_user_update('manager',$1,$2::jsonb)",[who('manager').uid,JSON.stringify({name:' '})]),/الاسم/);
   await db.exec('reset role');
   assert.equal(await one('select name from naturecare_private.staff_accounts where user_id=$1',[who('marketer').uid]),'Mira Haddad');
   assert.equal(await one("select raw_user_meta_data->>'name' from auth.users where id=$1",[who('marketer').uid]),'Mira Haddad');
   assert.equal(await one('select name from captains where id=$1',[id(2)]),'Captain Sami');
   assert.equal(Number(await one("select count(*) from commerce_audit_log where entity_kind in ('user_marketer','user_captain')")),2);
   // Only the full administration can read or change the directory.
   for(const role of ['marketer','supervisor']){
    await as(role);
    await assert.rejects(one("select admin_user_directory('marketer')"),/الإدارة/);
    await assert.rejects(one("select admin_user_details('captain',$1)",[id(2)]),/الإدارة/);
   }
   await db.exec('reset role;set role anon');
   await assert.rejects(db.query("select admin_user_directory('marketer')"),/permission denied/);
   await db.exec('reset role');
  });
  await t.test('teams directory: 2000 teams, a page at a time, with number, code and leaders, filtered by each leader',async()=>{
   await db.exec('reset role');
   const sup2=userId('sup2@sales.test');await seedAccount(db,'sup2@sales.test');
   await db.query("insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values($1,$2,$3,'supervisor','مشرفة ثانية','0911000099')",[sup2,id(91),who('admin').uid]);
   await db.query(`insert into sales_teams(name,join_code,supervisor_auth_id,manager_id,deputy_id,default_margin)
     select 'فريق '||lpad(g::text,4,'0'),'BULK'||lpad(g::text,4,'0'),case when g%2=0 then $1::uuid else $2::uuid end,
       case when g%3=0 then $3::uuid end,case when g%5=0 then $4::uuid end,10 from generate_series(1,1999) g`,
     [who('supervisor').uid,sup2,who('manager').uid,who('deputy').uid]);
   const dir=async(f={},limit=50,offset=0)=>{await as('admin');return one('select admin_team_directory($1::jsonb,$2,$3)',[JSON.stringify(f),limit,offset]);};
   let d=await dir();
   assert.deepEqual([Number(d.total),d.rows.length,Number(d.summary.teams)],[2002,50,2002]);
   const first=d.rows[0];
   assert.deepEqual([Number(first.team_no),first.name,first.code,first.supervisor,first.manager,first.deputy,Number(first.marketers)],[1,'Earn team','EARN2026','مشرفة','مديرة','نائبة',100],'the oldest team keeps number 1');
   assert.equal((await dir({},50,1950)).rows.length,50);
   assert.equal(Number((await dir({},50,1950)).rows.at(-1).team_no),2000);
   // Filters by supervisor, manager and deputy, alone and together; 'none' finds teams with no one in that role.
   assert.equal(Number((await dir({supervisor:sup2})).total),1000);
   assert.equal(Number((await dir({manager:who('manager').uid})).total),1+666);
   assert.equal(Number((await dir({deputy:who('deputy').uid})).total),1+399);
   assert.equal(Number((await dir({deputy:'none'})).total),2002-400);
   assert.equal(Number((await dir({supervisor:who('supervisor').uid,manager:who('manager').uid,deputy:who('deputy').uid})).total),1+66,'all three filters at once (multiples of 30, plus the first team)');
   // Search by name, code or number; status.
   assert.equal((await dir({search:'BULK0042'})).rows[0].name,'فريق 0042');
   assert.equal((await dir({search:'43'})).rows.some(r=>Number(r.team_no)===43),true,'the team number is searchable');
   await db.exec('reset role');await db.query("update sales_teams set active=false where join_code='BULK0007'");
   assert.equal(Number((await dir({status:'inactive'})).total),1);
   await assert.rejects(dir({manager:'x;drop'}),/فلتر/);
   // Filter choices list each leader with the number of teams they lead.
   await as('admin');const f=await one('select admin_team_filters()');
   assert.deepEqual(f.supervisors.map(s=>[s.name,Number(s.teams)]).sort((a,b)=>a[0].length-b[0].length),[['مشرفة',1000],['مشرفة ثانية',1000]]);
   assert.deepEqual(f.deputies.map(s=>Number(s.teams)),[400]);
   const details=await one('select admin_team_details($1)',[team]);
   assert.deepEqual([details.code,details.supervisor.phone,details.manager.name,Number(details.members.approved),Number(details.orders.returned)],['EARN2026','0911000081','مديرة',100,1]);
   for(const role of ['marketer','supervisor']){await as(role);await assert.rejects(one("select admin_team_directory('{}'::jsonb)"),/الإدارة/);}
   await db.exec('reset role');
  });
 }finally{await db.close();}
});
