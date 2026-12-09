/* Exercise reversible suspension against the actual migration chain, including prior order settlement. */
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('marketer membership state: full administration, retries, stale decisions and retained financial rights',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'state-admin@test',second:'state-second-admin@test',scoped:'state-scoped@test',
  supervisor:'state-supervisor@test',marketer:'state-marketer@test',captain:'state-captain@test'};
 const uid=role=>userId(emails[role]);
 const one=async(q,args)=>Object.values((await db.query(q,args)).rows[0])[0];
 const as=async role=>{
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role])]);
  await db.exec("select set_config('request.path','',false),set_config('request.method','',false)");
 };
 const state=()=>one('select to_jsonb(m) from public.marketer_memberships m where id=$1',[id(9)]);
 const details=()=>one("select admin_user_details('marketer',$1)",[id(9)]);
 const set=(active,expected,team=id(7),member=id(9))=>one('select admin_set_marketer_membership_active($1,$2,$3,$4)',[member,active,team,expected]);
 const decisions=()=>db.query(`select actor_id,before_data,after_data from public.commerce_audit_log
  where entity_kind='marketer_memberships' and entity_id=$1 and action='UPDATE'
  and before_data->>'status' is distinct from after_data->>'status' order by id`,[id(9)]);
 const items=JSON.stringify([{product_id:id(1),qty:2,profit:10}]);
 const customer=JSON.stringify({name:'Existing customer',phone:'0900000000',address:'Existing order address'});
 let initial,disabled,restored,quote,order,snapshot,authBefore,sessionsBefore;
 try{
  await bootstrap(db);for(const email of Object.values(emails))await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id,perms) values
   ('${emails.admin}','${uid('admin')}',null),('${emails.second}','${uid('second')}',null),
   ('${emails.scoped}','${uid('scoped')}',array['console:staff:write']);
   insert into warehouses(id,name) values('${id(3)}','Membership test stock');
   insert into captains(id,name,email,warehouse_id,auth_user_id) values('${id(2)}','Captain','${emails.captain}','${id(3)}','${uid('captain')}');
   insert into delivery_provinces(id,name) values('${id(4)}','Province');
   insert into delivery_areas(id,province_id,name,captain_id,delivery_fee) values('${id(5)}','${id(4)}','Area','${id(2)}',7);
   insert into product_categories(id,name) values('${id(6)}','Category');
   insert into products(id,name,price,cost,active,category_id,app_published,marketer_profit_cap,marketer_points)
    values('${id(1)}','Product',100,40,true,'${id(6)}',true,20,5);
   insert into commerce_settings(id,supervisor_min,supervisor_max) values(true,5,15);
   insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin)
    values('${id(7)}','Membership team','STATE123','${uid('supervisor')}',10);
   insert into marketers(id,name,phone) values('${id(8)}','Marketer','0900000000');
   insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status,marketer_id,decided_by,decided_at)
    values('${id(9)}','${uid('marketer')}','${id(7)}','Marketer','0900000000','${id(4)}','approved','${id(8)}','${uid('admin')}','2026-01-01T00:00:00Z'),
    ('${id(10)}',null,'${id(7)}','Pending','0900000010','${id(4)}','pending',null,null,null),
    ('${id(11)}',null,'${id(7)}','Rejected','0900000011','${id(4)}','rejected',null,null,null);
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id)
    values('${uid('marketer')}','${id(12)}','${uid('admin')}','marketer','Marketer','0900000000','${id(4)}'),
    ('${uid('supervisor')}','${id(13)}','${uid('admin')}','supervisor','Supervisor','0900000001','${id(4)}');
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',10);`);
  authBefore=await one('select to_jsonb(u) from auth.users u where id=$1',[uid('marketer')]);
  sessionsBefore=await one('select jsonb_agg(to_jsonb(s)) from auth.sessions s where user_id=$1',[uid('marketer')]);
  await as('admin');initial=await details();

  await t.test('only full administration can change an approved or suspended membership',async()=>{
   for(const role of ['marketer','supervisor','captain','scoped']){
    await as(role);await assert.rejects(set(false,initial.decided_at),/الإدارة الكامل/);
   }
   await as('scoped');
   await db.exec("select set_config('request.path','/rpc/admin_user_update',false),set_config('request.method','POST',false)");
   assert.equal(await one('select is_admin()'),true,'a staff-scoped route grants ordinary console access');
   await assert.rejects(set(false,initial.decided_at),/الإدارة الكامل/,'contextual console access cannot grant this decision');
   await db.exec('reset role;set role anon');
   await assert.rejects(set(false,initial.decided_at),/permission denied/);
   await as('admin');
   await assert.rejects(set(null,initial.decided_at),/قرار العضوية/);
   await assert.rejects(set(false,initial.decided_at,null),/قرار العضوية/);
   await assert.rejects(set(false,initial.decided_at,id(999)),/تغيّر الفريق/);
   await assert.rejects(set(false,initial.decided_at,id(7),id(999)),/العضوية متاحة/);
   await assert.rejects(set(false,null),/تغيّرت حالة العضوية/);
   for(const member of [id(10),id(11)])for(const active of [true,false])
    await assert.rejects(set(active,null,id(7),member),/المعتمدة أو الموقوفة/);
   assert.equal((await details()).status,'approved');
   assert.equal((await decisions()).rows.length,0);
  });

  await t.test('suspension records one decision and blocks new work without revoking the identity or balance',async()=>{
   await as('marketer');
   await one('select marketer_save_profit($1,6)',[id(1)]);
   quote=await one('select commerce_quote_order($1,$2,$3::jsonb)',[id(4),id(5),items]);
   assert.equal(quote.total,247);
   order=await one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(20),quote.revision,id(4),id(5),customer,items]);
   await as('admin');
   await one("select earnings_admin_adjust($1,$2,'reward',50,'Balance before suspension')",[id(21),uid('marketer')]);
   snapshot=await one('select jsonb_agg(to_jsonb(s)) from order_price_snapshots s where item_id in(select id from order_items where order_id=$1)',[order]);
   await set(false,initial.decided_at);disabled=await details();
   assert.equal(disabled.status,'suspended');
   assert.notEqual(disabled.decided_at,initial.decided_at);
   await set(false,initial.decided_at);
   assert.equal((await details()).decided_at,disabled.decided_at,'a lost-response retry leaves the decision timestamp intact');
   const log=(await decisions()).rows;
   assert.equal(log.length,1);assert.equal(log[0].actor_id,uid('admin'));
   assert.equal(log[0].before_data.status,'approved');assert.equal(log[0].after_data.status,'suspended');
   assert.equal(log[0].before_data.decided_at,initial.decided_at);assert.equal(log[0].after_data.decided_by,uid('admin'));
   await assert.rejects(one('select admin_approve_marketer_membership($1,$2)',[id(9),id(7)]),/سابقًا/,'pending approval cannot reactivate a suspended membership');
   await as('supervisor');await assert.rejects(one('select commerce_decide_member($1,true)',[id(9)]),/سابقًا/,'the team decision cannot bypass administrative suspension');
   await as('marketer');
   assert.equal(await one('select current_business_auth_id()'),uid('marketer'));
   assert.equal((await one('select staff_my_profile()')).membership,'suspended');
   assert.equal((await one('select commerce_my_access()')).status,'suspended');
   assert.equal((await one('select earnings_my_statement()')).balance,50);
   await assert.rejects(one('select commerce_catalog()'),/عضوية|موافقة/);
   await assert.rejects(one('select commerce_quote_order($1,$2,$3::jsonb)',[id(4),id(5),items]),/عضوية/);
   await assert.rejects(one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(22),quote.revision,id(4),id(5),customer,items]),/عضوية/);
   await assert.rejects(one('select commerce_submit_order_v2($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(23),quote.revision,id(4),id(5),customer,items]),/عضوية/);
   await assert.rejects(one('select personal_order_quote($1,$2,$3::jsonb)',[id(7),id(5),items]),/حساب مبيعات فعال/);
   await assert.rejects(one('select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(24),'stale',id(7),id(5),customer,items]),/حساب مبيعات فعال/);
   await assert.rejects(one('select marketer_save_profit($1,7)',[id(1)]),/عضوية/);
   await db.exec('reset role');
   await assert.rejects(db.query("insert into orders(customer_name,customer_phone,membership_id,marketer_id) values('Blocked','0900000000',$1,$2)",[id(9),id(8)]),/عضوية فعالة/,'the insertion boundary cannot bypass suspension');
   await assert.rejects(db.query("insert into naturecare_private.personal_orders(order_id,buyer_id,buyer_role,team_id,amount) values($1,$2,'marketer',$3,1)",[order,uid('marketer'),id(7)]),/عضوية فعالة/,'wallet purchases use the same membership boundary');
   const m=await state();
   assert.equal(m.marketer_id,id(8));assert.equal(m.auth_user_id,uid('marketer'));assert.equal(m.team_id,id(7));
   assert.equal(await one('select active from marketers where id=$1',[id(8)]),true);
   assert.deepEqual(await one('select to_jsonb(u) from auth.users u where id=$1',[uid('marketer')]),authBefore);
   assert.deepEqual(await one('select jsonb_agg(to_jsonb(s)) from auth.sessions s where user_id=$1',[uid('marketer')]),sessionsBefore);
   assert.equal(Number(await one('select count(*) from orders')),1);
   assert.equal(Number(await one('select count(*) from order_submissions')),1);
  });

  await t.test('a previous order still delivers, accrues its saved shares and points, and can be returned',async()=>{
   await as('captain');
   await one("select set_order_status($1,'in_delivery',null)",[order]);await one('select deliver_order($1,null)',[order]);
   await as('marketer');assert.equal((await one('select earnings_my_statement()')).balance,70);
   await as('supervisor');assert.equal((await one('select earnings_my_statement()')).balance,20);
   await db.exec('reset role');
   assert.equal(Number(await one('select earned from naturecare_private.marketer_point_lots where order_id=$1',[order])),10);
   await as('admin');await one("select return_order($1,true,'Return after suspension')",[order]);
   assert.equal(await one('select status from orders where id=$1',[order]),'returned');
   assert.equal(Number(await one('select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)])),10);
   assert.deepEqual(await one('select jsonb_agg(to_jsonb(s)) from order_price_snapshots s where item_id in(select id from order_items where order_id=$1)',[order]),snapshot);
   await as('marketer');assert.equal((await one('select earnings_my_statement()')).balance,50);
   await as('supervisor');assert.equal((await one('select earnings_my_statement()')).balance,0);
  });

  await t.test('reactivation requires the linked account, active team and existing active marketer',async()=>{
   await db.exec('reset role');await db.query('update sales_teams set active=false where id=$1',[id(7)]);
   await as('admin');await assert.rejects(set(true,disabled.decided_at),/فريقًا فعالًا/);
   await db.exec('reset role');await db.query('update sales_teams set active=true where id=$1',[id(7)]);
   await db.query('update marketers set active=false where id=$1',[id(8)]);
   await as('admin');await assert.rejects(set(true,disabled.decided_at),/سجل المسوّقة موقوف/);
   await db.exec('reset role');await db.query('update marketers set active=true where id=$1',[id(8)]);
   await db.query('update marketer_memberships set auth_user_id=null where id=$1',[id(9)]);
   await as('admin');await assert.rejects(set(true,disabled.decided_at),/حساب مسوّقة مرتبطًا/);
   await db.exec('reset role');await db.query('update marketer_memberships set auth_user_id=$1 where id=$2',[uid('marketer'),id(9)]);
   await as('second');
   await assert.rejects(set(true,initial.decided_at),/تغيّرت حالة العضوية/);
   await set(true,disabled.decided_at);restored=await details();await set(true,disabled.decided_at);
   assert.equal(restored.status,'approved');assert.notEqual(restored.decided_at,disabled.decided_at);
   assert.equal((await details()).decided_at,restored.decided_at);
   const log=(await decisions()).rows;
   assert.equal(log.length,2);assert.equal(log[1].actor_id,uid('second'));
   assert.equal(log[1].before_data.decided_by,uid('admin'));assert.equal(log[1].after_data.decided_by,uid('second'));
   assert.equal(log[1].before_data.decided_at,disabled.decided_at);
   await as('marketer');assert.equal((await one('select commerce_my_access()')).status,'approved');
   assert.equal((await one('select commerce_catalog()')).products.length,1);
   assert.deepEqual(await one('select marketer_profit_preferences()'),{[id(1)]:6});
   assert.equal((await one('select earnings_my_statement()')).balance,50);
   await db.exec('reset role');assert.equal(Number(await one('select count(*) from marketers')),1);
   assert.equal((await state()).marketer_id,id(8));
  });

  await t.test('stale and ABA decisions cannot undo later transitions, including within one transaction',async()=>{
   await as('admin');await assert.rejects(set(false,initial.decided_at),/تغيّرت حالة العضوية/);
   await db.exec('begin');
   try{
    await set(false,restored.decided_at);const suspended=await details();
    await set(true,suspended.decided_at);const approved=await details();
    assert.notEqual(approved.decided_at,suspended.decided_at,'transaction time must not reuse a decision token');
    assert.equal(await one('select $1::timestamptz>$2::timestamptz',[approved.decided_at,suspended.decided_at]),true);
    await db.exec('commit');restored=approved;
   }catch(error){await db.exec('rollback');throw error;}
   await assert.rejects(set(false,initial.decided_at),/تغيّرت حالة العضوية/);
   await assert.rejects(set(false,disabled.decided_at),/تغيّرت حالة العضوية/);
   assert.equal((await details()).status,'approved');
   assert.equal((await decisions()).rows.length,4);
  });

  await t.test('deactivation is available for an inactive team and supports legacy null decision timestamps',async()=>{
   await db.exec('reset role');
   await db.query('update sales_teams set active=false where id=$1',[id(7)]);
   await db.query('update marketer_memberships set decided_at=null where id=$1',[id(9)]);
   await as('admin');await set(false,null);await set(false,null);
   assert.equal((await details()).status,'suspended');assert.ok((await details()).decided_at);
   assert.equal((await decisions()).rows.length,5);
   await db.exec('reset role');
   assert.equal((await state()).marketer_id,id(8));assert.equal(await one('select active from marketers where id=$1',[id(8)]),true);
   assert.equal(Number(await one('select count(*) from orders where membership_id=$1',[id(9)])),1);
   assert.equal(Number(await one('select count(*) from naturecare_private.staff_accounts where user_id=$1',[uid('marketer')])),1);
  });
 }finally{await db.close();}
});
