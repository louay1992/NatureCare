const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');
test('NatureCare catalogue, membership, historical pricing and captain stock bridge',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'commerce-admin@test',supervisor:'supervisor@test',marketer:'marketer@test',other:'other@test',captain:'commerce-captain@test',
  applicant:'admin-approval-marketer@test',scoped:'approval-scoped@test'};
 const as=async role=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role])]);};
 const one=async(q,args)=>Object.values((await db.query(q,args)).rows[0])[0];
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const customer={name:'Synthetic customer',phone:'0900000011',address:'Unit 5, test street'};
 const items=qty=>[{product_id:id(1),qty,profit:10}];
 let province,area,category,team,member,order,quote;
 try{
  await bootstrap(db);for(const email of Object.values(emails))await seedAccount(db,email);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost) values('${id(1)}','Rose',100,40),('${id(9)}','Other',50,20);
   insert into warehouses(id,name) values('${id(3)}','Source'),('${id(4)}','Next source');
   insert into captains(id,name,email,warehouse_id,auth_user_id,delivery_fee) values('${id(2)}','Captain','${emails.captain}','${id(3)}','${userId(emails.captain)}',99);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',10),('${id(4)}','${id(1)}',20);`);
  await as('admin');
  await t.test('team leadership uses verified role accounts and preserves historical margins',async()=>{
   await db.exec('reset role');
   for(const role of ['supervisor','manager','deputy']){
    const email=role+'-lead@test';await seedAccount(db,email);
    await db.query("update auth.users set raw_app_meta_data=jsonb_build_object('sales_role',$1::text) where email=$2",[role,email]);
   }
   await as('admin');
   const args={name:'فريق الاختبار',join_code:'aaa123',supervisor_id:userId('supervisor-lead@test'),manager_id:userId('manager-lead@test')};
   const write=(changes={},key=id(900))=>one('select save_sales_team($1,$2::jsonb)',[key,JSON.stringify({...args,...changes})]);
   await write();
   let directory=await one('select team_directory()');assert.equal(directory.accounts.length,3);
   assert.equal(directory.teams[0].join_code,'AAA123');assert.equal(directory.teams[0].deputy_id,null);
   await write({deputy_id:userId('deputy-lead@test')});
   await assert.rejects(write({},id(901)),/مستخدم/);
   await assert.rejects(write({manager_id:args.supervisor_id}),/مديرة/);
   await assert.rejects(write({deputy_id:args.manager_id}),/نائبة/);
   await as('other');await assert.rejects(one('select team_directory()'),/غير مسموح/);
   await assert.rejects(write(),/غير مسموح/);await as('admin');
  });
  await t.test('configuration is explicit, atomic, scoped and not seeded from legacy text',async()=>{
   assert.equal((await one('select commerce_admin_data()')).provinces.length,0);
   province=await save('province',null,{name:'Damascus'});
   category=await save('category',null,{name:'Skincare'});
   await save('limits',null,{min:5,max:15});
   const metadata={name:'Mazza',province_id:province,delivery_fee:7};
   area=await save('area',null,metadata);
   const owner=()=>one('select captain_id from delivery_areas where id=$1',[area]);
   const assign=(add,remove)=>one('select save_captain_areas($1,$2,$3)',[id(2),add,remove]);
   assert.equal(await owner(),null);
   await assign([area],[]);
   await save('area',area,{...metadata,delivery_fee:0});
   assert.equal(await owner(),id(2));
   await as('captain');await assert.rejects(assign([],[area]),/غير مسموح/);await as('admin');
   await assert.rejects(assign([id(555)],[area]),/المناطق/);
   assert.equal(await owner(),id(2));
   await assign([],[area]);assert.equal(await owner(),null);
   await save('area',area,{...metadata,captain_id:id(2)});
   assert.equal(await owner(),null,'old area editors cannot assign a captain');
   await assign([area],[]);
   team=await save('team',null,{name:'Green team',join_code:'GREEN123',supervisor_email:emails.supervisor,default_margin:10});
   const media=[{kind:'image',url:'https://images.example/rose.png',alt:'Rose'},
    {kind:'video',url:'https://images.example/rose.mp4'},
    {kind:'spin360',frames:Array.from({length:12},(_,i)=>`https://images.example/${i}.png`)}];
   await save('product',id(1),{category_id:category,profit_cap:20,published:true,description:'Test description',media});
   await assert.rejects(save('product',id(1),{category_id:category,profit_cap:25,published:true,media:[{kind:'image',url:'javascript:alert(1)'}]}));
   assert.equal(Number((await db.query('select * from admin_products()')).rows.find(p=>p.id===id(1)).marketer_profit_cap),20,'invalid media must roll back all product changes');
   const saved=await one('select commerce_admin_data()');assert.equal(saved.media.length,3);assert.ok(saved.audit.some(a=>a.entity_kind==='products'&&a.actor_name===emails.admin),'configuration writes must have an actor and an audit entry');
   await as('captain');await assert.rejects(save('province',null,{name:'Forbidden'}),/غير مسموح/);
   assert.equal(Number(await one('select count(*) from commerce_audit_log')),0,'captain cannot read configuration audit');
   assert.equal(Number(await one('select count(*) from sales_teams')),0,'captain cannot enumerate codes or supervisors');
  });
  await t.test('console draft creation can retry its UUID without publishing or overwriting and requires an administrator',async()=>{
   await as('admin');
   const insert=(name)=>db.query('insert into public.products(id,name,price,cost,active,app_published) values($1,$2,25,10,true,false) on conflict(id) do nothing',[id(81),name]);
   await insert('Console draft');await insert('A retry cannot overwrite');
   assert.equal(await one('select name from products where id=$1',[id(81)]),'Console draft');
   assert.equal((await db.query('select * from admin_products()')).rows.find(p=>p.id===id(81)).app_published,false);
   await as('captain');await assert.rejects(db.query('insert into public.products(id,name,price,cost) values($1,$2,25,10)',[id(82),'Forbidden draft']));
  });
  await t.test('complete product writes are atomic and manual currency amounts stay independent',async()=>{
   await as('admin');
   const data={name:'New',description:'Details',price:90,price_usd:4,cost:40,cost_usd:1.5,
     max_order_qty:3,marketer_points:5,supervisor_points:2,category_id:category,profit_cap:20,published:false,media:[]};
   const store=(product,create,args)=>one('select commerce_save_product($1,$2,$3::jsonb)',[product,create,JSON.stringify(args)]);
   await assert.rejects(store(id(83),true,{...data,media:[{kind:'video',url:'bad'}]}));
   assert.equal(Number(await one('select count(*) from products where id=$1',[id(83)])),0);
   await store(id(83),true,data);await store(id(83),true,{...data,name:'Retry'});
   assert.equal(await one('select name from products where id=$1',[id(83)]),'New');
   const media=(await one('select commerce_admin_data()')).media.map(m=>({kind:m.kind,url:m.url,frames:m.frames,alt:m.alt}));
   await store(id(1),false,{...data,name:'Rose',price:100,published:true,media});
   await one('select set_usd_exchange_rate(2000)');
   assert.equal(Number((await db.query('select * from admin_products()')).rows.find(r=>r.id===id(1)).price),100);
   await as('captain');await assert.rejects(store(id(84),true,data),/غير مسموح/);
   await assert.rejects(one('select commerce_sales_results()'),/غير مسموح/);
  });
  await t.test('code alone never activates a marketer; only her supervisor can use the team decision',async()=>{
   await as('marketer');member=await one('select commerce_join_team($1,$2,$3,$4)',['GREEN123','Marketer','0900000000',province]);
   assert.equal((await one('select commerce_my_access()')).status,'pending');
   await assert.rejects(one('select commerce_catalog()'),/موافقة/);
   await as('admin');await assert.rejects(one('select commerce_decide_member($1,true)',[member]),/غير مسموح/);
   await as('supervisor');await one('select commerce_decide_member($1,true)',[member]);
   await assert.rejects(one('select commerce_decide_member($1,true)',[member]),/سابقًا/);
   await as('marketer');const catalog=await one('select commerce_catalog()');
   assert.equal(catalog.products.length,1);assert.equal(catalog.products[0].price,110);assert.equal(catalog.products[0].max_profit,22);
   assert.equal(catalog.products[0].max_order_qty,3);assert.equal(catalog.products[0].marketer_points,5);assert.equal(catalog.products[0].cost_usd,undefined);
   await assert.rejects(one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,JSON.stringify(items(4))]),/الحد الأعلى/);
   assert.equal(catalog.products[0].cost,undefined);assert.equal(catalog.products[0].admin_price,undefined);
  });
  await t.test('the full administration console can approve a pending membership and records its decision once',async()=>{
   await db.exec('reset role');
   await db.query("insert into admins(email,auth_user_id,perms) values($1,$2,array['console:staff:write'])",[emails.scoped,userId(emails.scoped)]);
   await as('admin');
   const approvalTeam=await save('team',null,{name:'Approval team',join_code:'ADMIN456',supervisor_email:emails.supervisor,default_margin:10});
   await as('applicant');
   const application=await one('select commerce_join_team($1,$2,$3,$4)',['ADMIN456','Admin approval candidate','0900000017',province]);
   const approve=(target=approvalTeam)=>one('select admin_approve_marketer_membership($1,$2)',[application,target]);
   await assert.rejects(approve(),/الإدارة الكامل/);
   await as('supervisor');await assert.rejects(approve(),/الإدارة الكامل/);
   await as('scoped');await assert.rejects(approve(),/الإدارة الكامل/);
   await as('admin');await assert.rejects(approve(id(900)),/تحقّق من الحساب والفريق/);
   await db.exec('reset role');
   await db.query('update sales_teams set active=false where id=$1',[approvalTeam]);
   await as('admin');await assert.rejects(approve(),/تحقّق من الحساب والفريق/);
   await db.exec('reset role');
   await db.query('update sales_teams set active=true where id=$1',[approvalTeam]);
   await as('admin');await approve();await approve();
   await as('applicant');assert.equal((await one('select commerce_my_access()')).status,'approved');
   assert.equal((await one('select commerce_catalog()')).products.length,1);
   await as('supervisor');
   await assert.rejects(one('select commerce_decide_member($1,true)',[application]),/سابقًا/);
   await db.exec('reset role');
   const decisions=(await db.query(`select actor_id,after_data->>'decided_by' as decider,after_data->>'marketer_id' as marketer
    from commerce_audit_log where entity_kind='marketer_memberships' and entity_id=$1 and action='UPDATE'`,[application])).rows;
   assert.equal(decisions.length,1);
   assert.equal(decisions[0].actor_id,userId(emails.admin));
   assert.equal(decisions[0].decider,userId(emails.admin));
   assert.ok(decisions[0].marketer);
  });
  await t.test('published cards are visible to an approved marketer and her saved profit stays private',async()=>{
   await as('admin');
   await db.query(`insert into marketer_home_cards(id,name,image_url,target_type,target_value,published)
     values($1,'Published','https://images.example/banner.jpg','product',$2,true),
           ($3,'Draft','https://images.example/draft.jpg','none','',false)`,[id(85),id(1),id(86)]);
   await assert.rejects(db.query("update marketer_home_cards set target_type='web',target_value='http://example.com' where id=$1",[id(85)]));
   await as('marketer');
   const feed=await db.query('select id,target_value from marketer_home_card_feed()');
   assert.deepEqual(feed.rows,[{id:id(85),target_value:id(1)}]);
   assert.equal(Number(await one('select count(*) from marketer_home_cards')),0);
   const saveProfit=amount=>one('select marketer_save_profit($1,$2)',[id(1),amount]);
   await saveProfit(0);
   assert.deepEqual(await one('select marketer_profit_preferences()'),{[id(1)]:0});
   await assert.rejects(saveProfit(23),/سقف/);
   await as('other');
   assert.equal((await db.query('select id from marketer_home_card_feed()')).rows.length,0);
   await assert.rejects(one('select marketer_profit_preferences()'),/عضوية/);
   await as('marketer');
   await saveProfit(null);
   assert.deepEqual(await one('select marketer_profit_preferences()'),{});
  });
  await t.test('quote rejects tampering, changed prices and wrong province, accepts exact retries once',async()=>{
   await assert.rejects(one('select commerce_quote_order($1,$2,$3::jsonb)',[id(55),area,JSON.stringify(items(2))]),/المحافظة/);
   await assert.rejects(one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,JSON.stringify([{product_id:id(1),qty:1,profit:30}])]),/السقف/);
   quote=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,JSON.stringify(items(2))]);
   assert.equal(quote.total,247);assert.equal(quote.items[0].cost,undefined);
   const submit=(key,revision=quote.revision,c=customer)=>one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,revision,province,area,JSON.stringify(c),JSON.stringify(items(2))]);
   await assert.rejects(submit(id(30),'stale'),/تغيّر السعر/);
   order=await submit(id(31));assert.equal(await submit(id(31)),order);
   assert.equal(await submit(id(31),quote.revision,{...customer,phone:'+٩٦٣ ٩٠٠-٠٠٠-٠١١'}),order,'old submit endpoint also normalizes the retry phone');
   await assert.rejects(submit(id(31),quote.revision,{...customer,name:'Changed'}),/بيانات مختلفة/);
   await as('admin');assert.equal(Number(await one('select count(*) from stock_reservations')),0);
   assert.equal(await one('select captain_id from orders where id=$1',[order]),id(2));
   assert.equal(Number(await one('select delivery_fee from orders where id=$1',[order])),7,'area fee wins, not captain current fee');
   assert.equal(Number(await one('select count(*) from order_price_snapshots')),1);
   await db.query('update products set price=200,cost_usd=3,marketer_points=12,supervisor_points=10 where id=$1',[id(1)]);
   await as('marketer');await assert.rejects(submit(id(32)),/تغيّر السعر/);
   assert.equal((await one('select commerce_my_orders()'))[0].total,247);
   await as('other');assert.deepEqual(await one('select commerce_my_access()'),{});await assert.rejects(one('select commerce_my_orders()'),/عضوية/);
  });
  await t.test('old line quantity edits retain the historic unit amounts and assigned fee',async()=>{
   await as('admin');await one('select assign_order($1,$2)',[order,id(2)]);
   assert.equal(Number(await one('select delivery_fee from orders where id=$1',[order])),7);
   await one('select edit_order($1,null,$2::jsonb)',[order,JSON.stringify([{product_id:id(1),qty:3,unit_price:120}])]);
   await assert.rejects(one('select edit_order($1,null,$2::jsonb)',[order,JSON.stringify([{product_id:id(1),qty:4,unit_price:120}])]),/الحد الأعلى/);
   assert.deepEqual((await one('select commerce_sales_results()')).rewards,[]);
   assert.equal(Number(await one('select total from orders where id=$1',[order])),367);
   assert.equal(Number(await one('select marketer_price from order_price_snapshots')),110);
   await assert.rejects(one('select edit_order($1,null,$2::jsonb)',[order,JSON.stringify([{product_id:id(1),qty:3,unit_price:230}])]),/التاريخي/);
  });
  await t.test('captain reserves on dispatch, protects stock from legacy sales and delivers once from original source',async()=>{
   await as('captain');await assert.rejects(one('select deliver_order($1,null)',[order]),/جاهز/);
   await one("select set_order_status($1,'in_delivery',null)",[order]);
   await as('admin');assert.equal(Number(await one('select sum(qty) from stock_reservations')),3);
   assert.equal(Number(await one('select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)])),10);
   await assert.rejects(db.query('update stock set qty=2 where warehouse_id=$1 and product_id=$2',[id(3),id(1)]),/محجوزة/);
   await assert.rejects(one('select edit_order($1,null,$2::jsonb)',[order,JSON.stringify([{product_id:id(1),qty:4,unit_price:120}])]),/محجوز/);
   await db.query('update captains set warehouse_id=$1 where id=$2',[id(4),id(2)]);
   await as('captain');await one('select deliver_order($1,null)',[order]);
   await assert.rejects(one('select deliver_order($1,null)',[order]),/جاهز/);
   await as('admin');assert.equal(Number(await one('select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)])),7);
   assert.equal(Number(await one('select qty from stock where warehouse_id=$1 and product_id=$2',[id(4),id(1)])),20);
   assert.equal(Number(await one('select count(*) from stock_reservations')),0);
   assert.equal(Number(await one('select count(*) from stock_movements where order_id=$1',[order])),1);
   const results=await one('select commerce_sales_results()');
   assert.equal(results.margins[0].margin,180);assert.equal(results.margins[0].margin_usd,7.5);
   assert.deepEqual(results.rewards.map(r=>[r.role,r.points]),[['marketer',15],['supervisor',6]]);
   await as('marketer');
   const [history]=await one('select marketer_order_history()');
   assert.equal(history.id,order);
   assert.equal(history.status,'delivered');
   assert.ok(history.delivered_at);
   assert.equal(history.items[0].points_per_unit*history.items[0].qty,15);
   await as('other');
   await assert.rejects(one('select marketer_order_history()'),/عضوية/);
  });
  await t.test('captain receipts settle the ledger exactly once and require a full administrator',async()=>{
   const receive=(key,amount)=>one('select receive_captain_payment($1,$2,$3,$4)',[key,id(2),amount,'Receipt']);
   const balance=async()=>Number(await one('select balance from captain_balances where captain_id=$1',[id(2)]));
   await as('admin');const before=await balance();assert.ok(before>10);
   await as('captain');await assert.rejects(receive(id(70),10),/غير مسموح/);
   await as('admin');await assert.rejects(receive(id(70),0),/غير صالح/);
   await assert.rejects(receive(id(70),'1.001'),/غير صالح/);
   await assert.rejects(receive(id(70),before+1),/تتجاوز/);
   assert.equal(await receive(id(70),10),id(70));
   await assert.rejects(receive(id(70),11),/بهذا المرجع/);
   assert.equal(await balance(),before-10);
   await receive(id(71),before-10);assert.equal(await balance(),0);
   assert.equal(await receive(id(70),10),id(70));assert.equal(await balance(),0);
   await assert.rejects(receive(id(72),1),/تتجاوز/);
  });
  await t.test('inactive captain accepts awaiting assignment; cancellation releases without a stock deduction',async()=>{
   await as('admin');await db.query('update captains set active=false where id=$1',[id(2)]);
   await as('marketer');const args=[province,area,JSON.stringify(items(1))];const quote=await one('select commerce_quote_order($1,$2,$3::jsonb)',args);
   const waiting=await one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(40),quote.revision,province,area,JSON.stringify(customer),JSON.stringify(items(1))]);
   await as('admin');assert.equal(await one('select status from orders where id=$1',[waiting]),'new');assert.equal(await one('select captain_id from orders where id=$1',[waiting]),null);
   await db.query('update captains set active=true where id=$1',[id(2)]);
   await one('select assign_order($1,$2)',[waiting,id(2)]);
   await db.exec('reset role');await seedSession(db,userId(emails.captain));await as('captain');await one("select set_order_status($1,'in_delivery',null)",[waiting]);await one("select cancel_order($1,'Test cancellation')",[waiting]);
   await as('admin');assert.equal(Number(await one('select count(*) from stock_reservations')),0);assert.equal(Number(await one('select qty from stock where warehouse_id=$1 and product_id=$2',[id(4),id(1)])),20);
  });

  await t.test('new role allocations are not automatically credited into the legacy ledger',async()=>{
   await as('admin');assert.equal(Number(await one('select count(*) from order_profits where order_id=$1',[order])),0);assert.equal(Number(await one('select earned from marketer_balances where marketer_id=(select marketer_id from marketer_memberships where id=$1)',[member])),0);
  });
  await t.test('a newly added product uses current pricing while existing product snapshots stay unchanged',async()=>{
   await as('admin');await save('product',id(9),{category_id:category,profit_cap:20,published:true,media:[]});
   await as('marketer');const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,JSON.stringify(items(1))]);
   const editable=await one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(50),q.revision,province,area,JSON.stringify(customer),JSON.stringify(items(1))]);
   await as('admin');await db.query('update products set price=300 where id=$1',[id(1)]);
   await one('select edit_order($1,null,$2::jsonb)',[editable,JSON.stringify([{product_id:id(1),qty:2,unit_price:230},{product_id:id(9),qty:1,unit_price:60}])]);
   assert.equal(Number(await one('select total from orders where id=$1',[editable])),527);
   const snapshots=(await db.query('select s.marketer_price::text,s.marketer_profit::text from order_price_snapshots s join order_items i on i.id=s.item_id where i.order_id=$1 order by i.product_id',[editable])).rows;
   assert.deepEqual(snapshots,[{marketer_price:'220.00',marketer_profit:'10.00'},{marketer_price:'55.00',marketer_profit:'5.00'}]);
   await as('supervisor');assert.equal((await one('select commerce_team_console($1)',[team])).members.length,1);
   await assert.rejects(one('select commerce_set_margins($1,$2,$3)',[team,[id(1)],20]),/خارج/);
   await one('select commerce_set_margins($1,$2,$3)',[team,[id(9)],7]);
   await as('marketer');assert.equal((await one('select commerce_catalog()')).products.find(p=>p.id===id(9)).price,53.5);
   await as('admin');await save('limits',null,{min:5,max:8});await as('marketer');
   const catalog=await one('select commerce_catalog()');assert.equal(catalog.products.length,1,'out-of-range products need supervisor review instead of silent repricing');
   assert.equal((await one('select commerce_my_orders()')).find(o=>o.id===editable).total,527);
  });
  await t.test('suspended legacy marketer and expired company cannot use the new catalogue',async()=>{
   await as('admin');await db.query('update marketers set active=false where id=(select marketer_id from marketer_memberships where id=$1)',[member]);
   await as('marketer');await assert.rejects(one('select commerce_catalog()'),/موافقة/);
   await db.exec('reset role');await db.exec("insert into project_subscription(id,starts_on,valid_until,renewal_amount,currency) values(true,current_date-10,current_date-1,0,'USD')");
   await as('admin');await assert.rejects(save('province',null,{name:'Expired'}),/غير مسموح/);
   await assert.rejects(db.query('insert into public.products(id,name,price,cost) values($1,$2,25,10)',[id(83),'Expired console draft']));
  });
 }finally{await db.close();}
});
