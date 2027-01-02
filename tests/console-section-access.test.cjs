const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,claims,id,seedAccount}=require('./database-fixture.cjs');

test('console grants take effect through activation, individual sections, updates and existing sessions',async t=>{
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();
 const query=async (sql,args)=>Object.values((await db.query(sql,args)).rows[0]||{})[0];
 const email=n=>'scope'+n+'@example.test';
 const as=async (n,options={})=>{
  await db.exec('reset role; set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path','',false),set_config('request.method','',false)",[
   claims(email(n),id(n),options),
  ]);
 };
 const rpc=async (name,sql,args)=>{
  await db.query("select set_config('request.path',$1,false),set_config('request.method','POST',false)",['/rpc/'+name]);
  return query(sql,args);
 };
 const denied={code:'PT403'};
 const owner=901,reader=902,writer=903,full=904,legacy=905,invite=906;
 try {
  await bootstrap(db);
  for(const person of [owner,reader,writer,full,legacy,invite])await seedAccount(db,email(person),id(person));
  await db.query('insert into public.subscription_owners(user_id) values($1)',[id(owner)]);
  const readGrants=['console:orders:read','console:catalogue:write','console:ad-funding:read','console:peer-stock:read','console:coverage:read'];
  const writeGrants=['console:orders:write','console:coverage:write'];
  for(const [person,grants] of [[reader,readGrants],[writer,writeGrants],[full,null],[legacy,['ads_operations']]]) {
   await db.query('insert into public.admins(email,auth_user_id,perms) values($1,$2,$3)',[email(person),id(person),grants]);
  }
  // Every grantable page is a server section; a page that reads another section's grants (ROUTE_SECTION) has none.
  const {SECTION_ROUTES,ROUTE_SECTION}=await import('../console-model.js');
  const sections=await query('select naturecare_private.console_sections()');
  assert.deepEqual([...sections].sort(),SECTION_ROUTES.map(([route])=>route).sort());
  for(const section of Object.values(ROUTE_SECTION))assert.ok(sections.includes(section),section);
  await db.query("insert into public.orders(id,customer_name,customer_phone) values($1,'طلب الاختبار','0999555000')",[id(201)]);

  await t.test('rejects unknown sections, duplicate levels and implicit full invitations',async ()=>{
   await db.exec('reset role; set role service_role');
   const reserve=(mode,grants)=>query('select reserve_console_admin_invite($1,$2,null,$3,$4)',[id(owner),email(invite),mode,grants]);
   for(const [mode,grants] of [['custom',[]],['custom',['console:misspelled:read']],
    ['custom',['console:orders:read','console:orders:write']],['full',null],['full',['console:orders:read']]]) {
    await assert.rejects(reserve(mode,grants),{code:'PT400'});
   }
   const reservation=await reserve('custom',['console:orders:read']);
   assert.deepEqual(reservation.permissions,['console:orders:read']);
   await query('select finish_subscription_admin_invite($1,$2,true,$3)',[email(invite),reservation.send_token,id(invite)]);
  });
  await t.test('mailbox setup uses the reserved grants and verifies the owner-only editing path',async ()=>{
   await as(invite,{method:'otp'});
   assert.equal((await query('select admin_setup_access()')).allowed,true);
   await db.exec('reset role');
   await db.query("update auth.users set encrypted_password='changed-in-test' where id=$1",[id(invite)]);
   await as(invite,{method:'otp'});
   assert.equal((await query('select complete_admin_setup()')).active,true);
   assert.deepEqual((await query('select my_access()')).perms,['console:orders:read']);
   await as(full);
   const update='select owner_save_console_permissions($1,$2,$3,$4)';
   await assert.rejects(query(update,[email(invite),'full',[],['console:orders:read']]),/مالك النظام/);
   await as(owner,{aal:'aal1'});
   await assert.rejects(query(update,[email(invite),'full',[],['console:orders:read']]),/OWNER_MFA_REQUIRED/);
   await as(owner);
   await assert.rejects(query(update,[email(invite),'full',[],['console:orders:write']]),{code:'PT409'});
   assert.equal((await query(update,[email(invite),'full',[],['console:orders:read']])).mode,'full');
   await as(invite,{method:'otp'});
   assert.equal((await query('select my_access()')).role,'full');
  });
  await t.test('reads are scoped and the mixed write RPC verifies the exact kind',async ()=>{
   await as(reader);
   const directory=await rpc('admin_order_directory',"select admin_order_directory('{}',50,0)");
   assert.ok(directory.rows.some(order=>order.id===id(201)));
   const orders=await rpc('console_section_data',"select console_section_data('orders')");
   assert.equal(orders.balances,undefined);
   assert.equal(orders.products,undefined);
   await assert.rejects(rpc('console_section_data',"select console_section_data('finance')"),denied);
   await assert.rejects(rpc('commerce_admin_data','select commerce_admin_data()'),/غير مسموح/);
   await assert.rejects(rpc('set_order_note',"select set_order_note($1,'Note')",[id(201)]),/غير مسموح|صلاحية|حساب الإدارة/);
   await assert.rejects(rpc('order_return_context','select order_return_context($1)',[id(201)]),/حساب الإدارة/);
   assert.equal(await rpc('commerce_save',"select commerce_save('category',$1,$2)",[id(201),{name:'صنف الاختبار'}]),id(201));
   await assert.rejects(rpc('commerce_save',"select commerce_save('province',$1,$2)",[id(202),{name:'محافظة الاختبار'}]),denied);
   assert.equal(await rpc('is_admin','select is_admin()'),false);
   const ads=await rpc('ads_admin_workspace','select ads_admin_workspace()');
   assert.equal(ads.can_operate,false);
   assert.equal(ads.can_finance,false);
   assert.equal(ads.can_settings,false);
   assert.equal((await rpc('peer_transfer_page',"select peer_transfer_page('{\"kind\":\"stock\"}',0)")).total,0);
   await assert.rejects(rpc('peer_transfer_page',"select peer_transfer_page('{\"kind\":\"cash\"}',0)"),denied);
   assert.ok(Array.isArray((await rpc('admin_area_coverage_options','select admin_area_coverage_options()')).areas));
   await assert.rejects(rpc('admin_save_area_coverage',"select admin_save_area_coverage('[]')"),/غير مسموح/);
   await as(writer);
   await rpc('set_order_note',"select set_order_note($1,'ملاحظة من حساب التعديل')",[id(201)]);
   const detail=await rpc('admin_order_details','select admin_order_details($1)',[id(201)]);
   assert.equal(detail.note,'ملاحظة من حساب التعديل');
   assert.ok(Array.isArray((await rpc('order_return_context','select order_return_context($1)',[id(201)])).items));
   await assert.rejects(rpc('admin_save_area_coverage',"select admin_save_area_coverage('[]')"),/اختر مناطق/);
   assert.equal(await rpc('commerce_save',"select commerce_save('province',$1,$2)",[id(202),{name:'محافظة الاختبار'}]),id(202));
   await assert.rejects(rpc('commerce_save',"select commerce_save('category',$1,$2)",[id(203),{name:'صنف آخر'}]),denied);
  });
  await t.test('conditional console reads keep the same grants and only omit matching display fields',async()=>{
   const save=(company,name,days)=>rpc('admin_save_shipping_company','select admin_save_shipping_company($1,$2::jsonb)',[company,{name,remit_days:days}]);
   const shipping=revision=>rpc('admin_shipping_overview','select admin_shipping_overview(p_known=>$1)',[revision]);
   const coverage=revision=>rpc('admin_area_coverage_options','select admin_area_coverage_options(p_known=>$1)',[revision]);
   await as(full);
   const id=await save(null,'شركة للمراجعة',4);
   const a=await shipping(null),map=await coverage(null);
   assert.equal(a.companies.find(c=>c.id===id).name,'شركة للمراجعة');
   await save(id,'شركة للمراجعة',8);
   for(const doc of [await shipping(a.names_revision),await coverage(map.names_revision)]){
    const c=doc.companies.find(c=>c.id===id);
    assert.equal(c.name,undefined);assert.equal(c.remit_days,8);
   }
   await save(id,'الاسم الجديد',8);
   const fresh=await shipping(a.names_revision);
   assert.notEqual(fresh.names_revision,a.names_revision);
   assert.equal(fresh.companies.find(c=>c.id===id).name,'الاسم الجديد');
   const warehouses=revision=>rpc('admin_inventory_warehouses','select admin_inventory_warehouses(p_known=>$1)',[revision]);
   const list=await warehouses(null),counts=await warehouses(list.names_revision);
   assert.deepEqual(counts.warehouses,list.warehouses.map(({name,province,captains,...rest})=>rest));
   const plans=revision=>rpc('seller_pricing_plans','select seller_pricing_plans(p_known=>$1)',[revision]);
   const book=await plans(null);
   assert.deepEqual(await plans(book.revision),{unchanged:true,revision:book.revision});
   assert.deepEqual(await rpc('admin_design_studio',"select admin_design_studio(p_known=>'{}'::jsonb)"),await rpc('admin_design_studio','select admin_design_studio()'));
   await as(reader);
   await assert.rejects(shipping(fresh.names_revision),/غير مسموح/);
   assert.equal((await coverage(map.names_revision)).companies.find(c=>c.id===id).name,'الاسم الجديد');
  });
  await t.test('a downgrade immediately applies to the same authenticated identity and legacy ads rights stay valid',async ()=>{
   await as(owner);
   const changed=await query('select owner_save_console_permissions($1,$2,$3,$4)',[email(reader),'custom',['console:catalogue:read'],readGrants]);
   assert.deepEqual(changed.permissions,['console:catalogue:read']);
   await as(reader);
   await assert.rejects(rpc('console_section_data',"select console_section_data('orders')"),denied);
   await assert.rejects(rpc('commerce_save',"select commerce_save('category',$1,$2)",[id(204),{name:'جديد'}]),denied);
   assert.ok(Array.isArray((await rpc('admin_catalogue','select admin_catalogue()')).products));
   assert.deepEqual((await rpc('admin_offer_report',"select admin_offer_report('{}')")).offers,[]);
   await as(legacy);
   const ads=await rpc('ads_admin_workspace','select ads_admin_workspace()');
   assert.equal(ads.can_operate,true);
   assert.equal(ads.can_finance,false);
   assert.equal(await query("select console_can_access('orders')"),false);
   await db.exec('reset role');
   assert.equal(await query("select count(*)::int from owner_private.admin_audit where action='console_permissions_changed'"),2);
  });
 }finally{await db.close();}
});
