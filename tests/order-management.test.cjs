// Orders management on the real migration chain: the filtered list with status counts and rich rows, one order's
// full view, moving an open order to another marketer (credit follows her team) or to any captain (reservation
// released and taken again from the new warehouse), who cancelled, the marketer timeline, export, and access.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('orders management: filters, details, change marketer, reassign, cancellation, export',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'om-admin@test',supA:'om-supa@test',supB:'om-supb@test',cap1:'om-cap1@test',cap2:'om-cap2@test',manager:'om-manager@test',deputy:'om-deputy@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const dir=async(f={},limit=50,offset=0)=>{await as('admin');return one('select admin_order_directory($1::jsonb,$2,$3)',[JSON.stringify(f),limit,offset]);};
 let province,area,teamA,teamB,memberA,memberB;
 const place=async(role,key,items,customer)=>{
  await as(role);const list=JSON.stringify(items);
  const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,list]);
  return one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,province,area,JSON.stringify(customer),list]);
 };
 const marketer=async(key,name,phone,team,sup,uidNo)=>{
  await as('admin');
  const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[id(key),'marketer',name,phone,province,team,null,[],null,null,null,null,null,null]);
  await db.exec('reset role');
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(uidNo),prepared.email,{nc_staff_request:id(key),sales_role:'marketer'}]);
  await seedSession(db,id(uidNo));managed[name]={email:prepared.email,uid:id(uidNo)};
  const member=await one('select id from marketer_memberships where auth_user_id=$1',[id(uidNo)]);
  await as(sup);await one('select commerce_decide_member($1,true)',[member]);
  return member;
 };
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost) values('${id(1)}','Rose',100,40),('${id(4)}','Oil',50,20);
   insert into warehouses(id,name) values('${id(3)}','W1'),('${id(5)}','W2');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0),
    ('${id(6)}','Nour','0944000002','${emails.cap2}','${id(5)}','${userId(emails.cap2)}',0);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',20),('${id(3)}','${id(4)}',20),('${id(5)}','${id(1)}',20),('${id(5)}','${id(4)}',20);
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
    ('${userId(emails.supA)}','${id(81)}','${userId(emails.admin)}','supervisor','Salma','0911000081'),
    ('${userId(emails.supB)}','${id(82)}','${userId(emails.admin)}','supervisor','Reem','0911000082'),
    ('${userId(emails.manager)}','${id(83)}','${userId(emails.admin)}','manager','Huda','0911000083'),
    ('${userId(emails.deputy)}','${id(84)}','${userId(emails.admin)}','deputy','Lina','0911000084');`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});const category=await save('category',null,{name:'Care'});await save('limits',null,{min:5,max:15});
  area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  teamA=await save('team',null,{name:'Team A',join_code:'TEAMA2026',supervisor_email:emails.supA,default_margin:10});
  teamB=await save('team',null,{name:'Team B',join_code:'TEAMB2026',supervisor_email:emails.supB,default_margin:10});
  for(const p of [id(1),id(4)])await save('product',p,{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  await db.exec(`reset role;update sales_teams set manager_id='${userId(emails.manager)}',deputy_id='${userId(emails.deputy)}' where id='${teamA}'`);
  await as('admin');await one("select earnings_save_settings('{\"manager_rate\":2,\"deputy_rate\":1}'::jsonb)");
  memberA=await marketer(20,'Mira','0900000201',teamA,'supA',120);
  memberB=await marketer(21,'Rana','0900000202',teamB,'supB',121);
  const customer=(name,phone,note='')=>({name,phone,address:'Mazza street 1',note});
  const o1=await place('Mira',id(31),[{product_id:id(1),qty:2,profit:10}],customer('Adel','0933111111'));
  const o2=await place('Mira',id(32),[{product_id:id(1),qty:1,profit:5},{product_id:id(4),qty:3,profit:2}],customer('Basma','0933222222','اتصل قبل الوصول'));
  const o3=await place('Rana',id(33),[{product_id:id(4),qty:1,profit:4}],customer('Chadi','0933333333'));
  await as('admin');
  const directQ=await one('select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[province,area,JSON.stringify([{product_id:id(1),qty:1}])]);
  const o4=await one('select commerce_admin_submit_direct_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(34),directQ.revision,province,area,JSON.stringify(customer('Dana','0933444444')),JSON.stringify([{product_id:id(1),qty:1}])]);
  const no=async o=>Number(await one('select order_no from orders where id=$1',[o]));
  const nos=r=>r.rows.map(x=>Number(x.order_no));

  await t.test('the list: rich rows, status counts, and every filter on the server',async()=>{
   let d=await dir();
   assert.deepEqual([Number(d.total),Number(d.facets.all),Number(d.facets.assigned)],[4,4,4]);
   const r2=d.rows.find(r=>r.id===o2);
   assert.deepEqual([r2.customer_phone,r2.captain,r2.team,r2.team_code,r2.marketer,r2.note,r2.area],['0933222222','Sami','Team A','TEAMA2026','Mira','اتصل قبل الوصول','Mazza']);
   assert.deepEqual(r2.products.map(p=>[p.name,Number(p.qty)]),[['Oil',3],['Rose',1]],'every line, most units first');
   assert.equal(Number(r2.items_count),4);assert.ok(Number(r2.team_no)>0);
   assert.deepEqual(nos(await dir({search:'0933333333'})),[await no(o3)]);
   assert.deepEqual(nos(await dir({search:String(await no(o1))})),[await no(o1)],'the order number');
   assert.deepEqual(nos(await dir({source:'direct'})),[await no(o4)]);
   assert.equal(Number((await dir({source:'marketer_app'})).total),3);
   assert.deepEqual(nos(await dir({team:'TEAMB2026'})),[await no(o3)]);
   assert.equal(Number((await dir({supervisor:who('supA').uid})).total),2);
   assert.equal(Number((await dir({manager:who('manager').uid})).total),2);
   assert.equal(Number((await dir({deputy:who('deputy').uid})).total),2);
   assert.equal(Number((await dir({marketer:'رانا'})).total),0);assert.equal(Number((await dir({marketer:'0900000202'})).total),1);
   assert.deepEqual(nos(await dir({product:id(4)})).sort(),[await no(o2),await no(o3)].sort());
   assert.deepEqual(nos(await dir({note:'admin'})),[await no(o2)]);
   assert.equal(Number((await dir({note:'none'})).total),3);
   assert.equal(Number((await dir({captain:id(2)})).total),4);assert.equal(Number((await dir({captain:'none'})).total),0);
   assert.equal(Number((await dir({warehouse:id(3)})).total),4);
   const big=await dir({min_total:'40'});assert.ok(big.rows.every(r=>Number(r.total)>=40));
   const today=new Date(Date.now()+3*3600e3).toISOString().slice(0,10);
   assert.equal(Number((await dir({from:today,to:today})).total),4);assert.equal(Number((await dir({to:'2020-01-01'})).total),0);
   d=await dir({sort:'total_desc'});assert.ok(Number(d.rows[0].total)>=Number(d.rows.at(-1).total));
   // Status filter and counts: the counts ignore the status filter so every chip keeps its number.
   d=await dir({statuses:['delivered']});assert.deepEqual([Number(d.total),Number(d.facets.assigned)],[0,4]);
   await assert.rejects(dir({province:'x'}),/فلتر/);await assert.rejects(dir({from:'yesterday'}),/تاريخ/);await assert.rejects(dir({sort:'x'}),/ترتيب/);
   assert.equal((await dir({},2,0)).rows.length,2);
  });

  await t.test('one order in full: lines with prices and shares, the money breakdown and the log',async()=>{
   await as('admin');const d=await one('select admin_order_details($1)',[o2]);
   const rose=d.items.find(i=>i.name==='Rose');
   assert.deepEqual([Number(rose.admin_price),Number(rose.supervisor_share),Number(rose.marketer_profit),Number(rose.manager_share),Number(rose.deputy_share)],[100,10,5,2,1]);
   assert.deepEqual([Number(d.breakdown.supervisor),Number(d.breakdown.marketer),Number(d.breakdown.manager),Number(d.breakdown.deputy)],[10+3*5,5+3*2,2+3,1+1.5]);
   assert.equal(d.supervisor.name,'Salma');assert.equal(d.manager.phone,'0911000083');
   assert.ok(d.events.length>=1&&d.events.every(e=>e.at));
   assert.deepEqual(d.can,{edit:true,cancel:true,reassign:true,change_marketer:true});
  });

  await t.test('editing an open order: customer, address, quantities and added products, logged; refused after delivery',async()=>{
   await as('admin');
   await one('select edit_order($1,$2::jsonb,$3::jsonb)',[o3,JSON.stringify({name:'Chadi Haddad',phone:'0933333334',address:'Mazza street 9',map_url:'https://maps.example/9'}),
     JSON.stringify([{product_id:id(4),qty:2},{product_id:id(1),qty:1}])]);
   const d=await one('select admin_order_details($1)',[o3]);
   assert.deepEqual([d.customer_name,d.customer_phone,d.customer_address,d.map_url],['Chadi Haddad','0933333334','Mazza street 9','https://maps.example/9']);
   assert.deepEqual(d.items.map(i=>[i.name,Number(i.qty)]),[['Oil',2],['Rose',1]]);
   assert.ok(Number(d.items.find(i=>i.name==='Rose').admin_price)===100,'an added product is priced and its shares saved for the same marketer');
   assert.ok(d.events.some(e=>/عدّل الإداري/.test(e.note||'')));
   assert.equal(Number(d.total),Number(d.items_total)+Number(d.delivery_fee));
  });

  await t.test('an open order moves to another marketer; the credit follows her team; never after delivery',async()=>{
   await as('admin');
   await assert.rejects(one('select admin_order_change_marketer($1,$2,$3)',[o1,memberB,'']),/سبب/);
   await assert.rejects(one('select admin_order_change_marketer($1,$2,$3)',[o4,memberB,'خطأ إدخال']),/طلبات المسوّقات/);
   await one('select admin_order_change_marketer($1,$2,$3)',[o1,memberB,'سجّلته المسوّقة الخطأ']);
   await db.exec('reset role');
   const s=(await db.query('select s.team_id,s.supervisor_auth_id,s.manager_auth_id,s.manager_share::numeric ms,s.membership_id from order_price_snapshots s join order_items i on i.id=s.item_id where i.order_id=$1',[o1])).rows[0];
   assert.deepEqual([s.team_id,s.supervisor_auth_id,s.manager_auth_id,Number(s.ms),s.membership_id],[teamB,who('supB').uid,null,0,memberB],'team B has no sales manager, so no manager share');
   assert.equal(await one('select membership_id from orders where id=$1',[o1]),memberB);
   assert.match(await one("select note from order_events where order_id=$1 order by created_at desc, id desc limit 1",[o1]),/من المسوّقة Mira إلى Rana/);
   await as('cap1');await one("select set_order_status($1,'in_delivery',null)",[o1]);await one('select deliver_order($1,null)',[o1]);
   await db.exec('reset role');
   const credits=(await db.query("select user_id,role,amount::numeric a from naturecare_private.ledger_entries where order_id=$1 order by role",[o1])).rows;
   assert.deepEqual(credits.map(c=>[c.user_id,c.role,Number(c.a)]),[[who('Rana').uid,'marketer',20],[who('supB').uid,'supervisor',20]]);
   await as('admin');await assert.rejects(one('select admin_order_change_marketer($1,$2,$3)',[o1,memberA,'إعادة']),/بعد التسليم/);
   // The guard still refuses a direct change of the marketer outside this path.
   await db.exec('reset role');await assert.rejects(db.query('update orders set membership_id=$1 where id=$2',[memberB,o2]),/محفوظة/);
  });

  await t.test('an open order goes to any captain: the reservation is released and taken again from the new warehouse',async()=>{
   await as('cap1');await one("select set_order_status($1,'in_delivery',null)",[o2]);
   await db.exec('reset role');assert.equal(Number(await one('select count(*) from stock_reservations where order_id=$1 and warehouse_id=$2',[o2,id(3)])),2);
   await as('admin');
   await assert.rejects(one('select admin_order_reassign($1,$2,$3)',[o2,id(6),'x']),/سبب/);
   await one('select admin_order_reassign($1,$2,$3)',[o2,id(6),'الكابتن الأول في إجازة']);
   await db.exec('reset role');
   const o=(await db.query('select captain_id,status,fulfillment_warehouse_id,assignment_reason from orders where id=$1',[o2])).rows[0];
   assert.deepEqual([o.captain_id,o.status,o.fulfillment_warehouse_id,o.assignment_reason],[id(6),'assigned',null,'الكابتن الأول في إجازة'],'Nour does not cover Mazza; the administration decides');
   assert.equal(Number(await one('select count(*) from stock_reservations where order_id=$1',[o2])),0);
   await as('cap2');await one("select set_order_status($1,'in_delivery',null)",[o2]);await one('select deliver_order($1,null)',[o2]);
   await db.exec('reset role');
   assert.deepEqual((await db.query("select warehouse_id,product_id,qty from stock where warehouse_id=$1 order by product_id",[id(5)])).rows.map(r=>Number(r.qty)),[19,17],'stock left W2, not W1');
   assert.equal(Number(await one("select qty from stock where warehouse_id=$1 and product_id=$2",[id(3),id(1)])),18,'W1 only lost o1');
   await as('admin');await assert.rejects(one('select admin_order_reassign($1,$2,$3)',[o2,id(2),'إعادة']),/مسلّم/);
   await assert.rejects(one('select edit_order($1,$2::jsonb,null)',[o2,JSON.stringify({name:'X',phone:'0933'})]),/لا يمكن تعديل/);
   const d=await one('select admin_order_details($1)',[o2]);assert.ok(d.events.some(e=>/أعاد الإداري إسناد الطلب من Sami إلى Nour/.test(e.note)));
   assert.deepEqual(d.can,{edit:false,cancel:false,reassign:false,change_marketer:false});
  });

  await t.test('who cancelled is recorded and filterable; the marketer sees a cancellation by the administration',async()=>{
   await as('admin');await one('select cancel_order($1,$2)',[o3,'طلب الزبون']);
   await as('cap1');await one('select cancel_order($1,$2)',[o4,'لا يرد']);
   await db.exec('reset role');
   assert.deepEqual((await db.query('select cancelled_by from orders where id=any($1::uuid[]) order by order_no',[[o3,o4]])).rows.map(r=>r.cancelled_by),['admin','captain']);
   assert.deepEqual(nos(await dir({cancelled_by:'admin'})),[await no(o3)]);
   const row=(await dir({statuses:['cancelled']})).rows.find(r=>r.id===o3);assert.equal(row.cancelled_by,'admin');
   await as('Rana');const events=await one('select commerce_my_order_events($1)',[o3]);
   assert.equal(events.at(-1).kind,'admin_cancel');
   const facets=(await dir()).facets;assert.deepEqual([Number(facets.delivered),Number(facets.cancelled)],[2,2]);
  });

  await t.test('export: the filtered orders and their lines with prices and shares',async()=>{
   await as('admin');
   const x=await one('select admin_order_export($1::jsonb)',[JSON.stringify({statuses:['delivered']})]);
   assert.deepEqual([Number(x.total),x.truncated,x.orders.length],[2,false,2]);
   assert.ok(x.orders.every(o=>o.status==='delivered'&&o.customer_phone&&o.warehouse));
   assert.equal(x.items.length,3);assert.ok(x.items.some(i=>i.product==='Oil'&&Number(i.qty)===3&&Number(i.marketer_profit)===2));
   assert.equal(Number((await one('select admin_order_export($1::jsonb,$2)',[JSON.stringify({}),1])).orders.length),1);
  });

  await t.test('trace: every action on the order in one timeline, stock and shares included; collection stays separate',async()=>{
   await as('admin');
   const tr=await one('select admin_order_trace($1)',[o2]);
   const types=new Set(tr.entries.map(e=>e.type));
   assert.ok(types.has('status')&&types.has('stock')&&types.has('ledger'),[...types].join());
   const moved=tr.entries.filter(e=>e.type==='stock');
   assert.deepEqual(moved.map(m=>[m.warehouse,m.product,Number(m.qty)]).sort(),[['W2','Oil',-3],['W2','Rose',-1]],'stock left the warehouse of the captain who delivered');
   assert.ok(tr.entries.some(e=>e.type==='status'&&/أعاد الإداري إسناد الطلب/.test(e.note||'')));
   assert.ok(tr.entries.filter(e=>e.type==='ledger').every(e=>e.person&&Number(e.amount)>0));
   for(let i=1;i<tr.entries.length;i++)assert.ok(tr.entries[i-1].at<=tr.entries[i].at,'chronological');
   assert.deepEqual([tr.collection.captain,tr.collection.counted,tr.reserved.length],['Nour',true,0]);
   assert.ok(Number(tr.collection.captain_due)>0,'the captain owes the delivered order until the collection receipt');
   const cancelled=await one('select admin_order_trace($1)',[o3]);assert.equal(cancelled.collection.counted,false);
  });

  await t.test('attention: what needs the administration, with counts, amounts, age and the filtered view',async()=>{
   await db.exec('reset role');
   const lonely=await one("insert into delivery_areas(province_id,name,delivery_fee) values($1,'Kafar Souseh',5) returning id",[province]);
   await as('admin');
   const q=await one('select commerce_admin_quote_direct_order($1,$2,$3::jsonb)',[province,lonely,JSON.stringify([{product_id:id(1),qty:1}])]);
   const waiting=await one('select commerce_admin_submit_direct_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(35),q.revision,province,lonely,JSON.stringify(customer('Eyad','0933555555')),JSON.stringify([{product_id:id(1),qty:1}])]);
   await db.exec('reset role');
   await db.query("update orders set status_at=now()-interval '3 days' where id=$1",[waiting]);
   await db.query("update stock set qty=1 where product_id=$1",[id(4)]);
   await as('admin');
   const items=(await one('select admin_attention()')).items,byId=Object.fromEntries(items.map(i=>[i.id,i]));
   assert.equal(Number(byId.waiting.count),1);assert.deepEqual(byId.waiting.filter,{statuses:['waiting']});
   assert.equal(Number(byId.stale.count),1);assert.deepEqual(byId.stale.filter,{stale:true});
   assert.ok(byId.low_stock.names.includes('Oil'),'Oil is published with almost no stock left');
   assert.ok(Number(byId.not_ready.count)>=1&&byId.not_ready.route==='catalogue','published products missing a cover');
   assert.ok(Number(byId.captain_due.amount)>0);
   assert.ok(!byId.withdrawals&&!byId.negative,'nothing listed that needs no action');
  });

  await t.test('search: one query across orders, products, people and teams',async()=>{
   await as('admin');
   let r=await one('select admin_search($1)',[String(await no(o1))]);assert.equal(r.orders[0].id,o1);
   r=await one('select admin_search($1)',['0933222222']);assert.equal(r.orders[0].id,o2);
   r=await one('select admin_search($1)',['Ros']);assert.deepEqual(r.products.map(p=>p.name),['Rose']);
   r=await one('select admin_search($1)',['Rana']);assert.ok(r.people.some(p=>p.role==='marketer'&&p.name==='Rana'));
   r=await one('select admin_search($1)',['Sami']);assert.ok(r.people.some(p=>p.role==='captain'));
   r=await one('select admin_search($1)',['TEAMB']);assert.deepEqual(r.teams.map(t=>t.code),['TEAMB2026']);
   r=await one('select admin_search($1)',['x']);assert.deepEqual([r.orders.length,r.products.length],[0,0],'one letter is too short');
  });

  await t.test('a cancelled sale can be restored by its holder or reactivated directly with another captain',async()=>{
   await db.exec('reset role');
   await db.query('update stock set qty=20 where warehouse_id=any($1::uuid[]) and product_id=$2',[[id(3),id(5)],id(4)]);
   await as('cap2');
   await assert.rejects(one('select restore_order($1,null)',[o3]),/غير مسموح/);
   await as('cap1');
   await assert.rejects(one('select admin_restore_reassign_order($1,$2,$3)',[o3,id(6),'تغيير الكابتن']),/إذن/);
   await one('select restore_order($1,$2)',[o3,'أكد الزبون رغبته']);
   await assert.rejects(one('select restore_order($1,null)',[o3]),/الملغية فقط/);
   await one("select set_order_status($1,'in_delivery',null)",[o3]);
   await one('select cancel_order($1,$2)',[o3,'طلب التوصيل لاحقاً']);

   await as('admin');
   const closed=await one('select admin_order_details($1)',[o3]);
   assert.equal(closed.can_restore_reassign,true);
   await assert.rejects(one('select admin_restore_reassign_order($1,$2,$3)',[o3,id(2),'الكابتن نفسه']),/آخر/);
   await assert.rejects(one('select admin_restore_reassign_order($1,$2,$3)',[o3,id(999),'كابتن غير متاح']),/فعال/);
   await one('select admin_restore_reassign_order($1,$2,$3)',[o3,id(6),'متاح لتغطية الموعد']);
   await assert.rejects(one('select admin_restore_reassign_order($1,$2,$3)',[o3,id(2),'إعادة متزامنة']),/الملغية فقط/);
   const reactivated=await one('select admin_order_details($1)',[o3]);
   assert.equal(reactivated.order_no,closed.order_no);
   assert.equal(reactivated.total,closed.total);
   assert.equal(reactivated.captain_id,id(6));
   assert.equal(reactivated.status,'assigned');
   assert.equal(reactivated.cancelled_by,null);
   assert.equal(reactivated.reserved,false);
   assert.equal(reactivated.events.filter(e=>/استرجاع من الإلغاء وإعادة إسناد/.test(e.note||'')).length,1);
   await as('cap1');await assert.rejects(one("select set_order_status($1,'in_delivery',null)",[o3]),/غير مسموح/);
   await as('cap2');await one("select set_order_status($1,'in_delivery',null)",[o3]);

   const ids={marketer:who('Rana').uid,supervisor:who('supB').uid};
   const credits=async()=>(await db.query("select role, user_id, amount::float8 from naturecare_private.ledger_entries where order_id=$1 and kind='order_profit' order by role",[o3])).rows;
   const balance=role=>one('select naturecare_private.ledger_balance($1)::float8',[ids[role]]);
   await db.exec('reset role');
   assert.deepEqual(await credits(),[]);
   const before=Object.fromEntries(await Promise.all(Object.keys(ids).map(async role=>[role,await balance(role)])));
   await as('admin');const inTransit=await one('select admin_order_details($1)',[o3]);
   assert.ok(inTransit.profits.every(p=>p.balance_before===null&&p.balance_after===null));
   await as('cap2');await one('select deliver_order($1,null)',[o3]);

   await as('admin');
   const delivered=await one('select admin_order_details($1)',[o3]);
   assert.equal(delivered.status,'delivered');
   await db.exec('reset role');
   const posted=await credits();
   assert.deepEqual(posted,inTransit.profits.map(p=>({role:p.role,user_id:ids[p.role],amount:Number(p.profit)})));
   assert.ok(posted.length>0&&posted.every(p=>p.amount>0));
   for(const p of delivered.profits){
    assert.equal(Number(p.balance_before),before[p.role]);
    assert.equal(Number(p.balance_after),before[p.role]+Number(p.profit));
    assert.equal(await balance(p.role),Number(p.balance_after));
   }
   await as('cap2');
   await assert.rejects(one('select deliver_order($1,null)',[o3]),/مسل|تسليم|مغلق/);
   await db.exec('reset role');assert.deepEqual(await credits(),posted);

   await as('admin');await one('select restore_order($1,null)',[o4]);
   assert.equal((await one('select admin_order_details($1)',[o4])).status,'assigned');
  });

  await t.test('order profit balances are fixed at delivery, including a zero share, and historical credits stay readable',async()=>{
   await db.exec('reset role');
   await db.query('update stock set qty=20 where warehouse_id=$1 and product_id=$2',[id(3),id(1)]);
   await as('admin');
   const historical=await one('select admin_order_details($1)',[o2]);
   assert.equal(historical.can_view_profit_balances,true);
   assert.deepEqual(historical.profits.map(p=>p.role),['marketer','supervisor','manager','deputy']);
   assert.ok(historical.profits.every(p=>Number(p.balance_after)-Number(p.balance_before)===Number(p.profit)));
   const adjustment=(key,amount)=>one("select earnings_admin_adjust($1,$2,'reward',$3,'مكافأة اختبار الرصيد')",[id(key),who('Mira').uid,amount]);
   await adjustment(89,260);
   const order=await place('Mira',id(90),[{product_id:id(1),qty:1,profit:0}],customer('Noa','0933666666'));

   await as('admin');
   const before=await one('select admin_order_details($1)',[order]);
   assert.equal(Number(before.marketer_profit),0);
   assert.equal(Number(before.company_amount),Number(before.total)-Number(before.delivery_fee));
   assert.equal(before.profits.find(p=>p.role==='marketer').balance_before,null);
   await as('cap1');
   await one("select set_order_status($1,'in_delivery',null)",[order]);
   await one('select deliver_order($1,null)',[order]);

   await as('admin');
   const settled=await one('select admin_order_details($1)',[order]);
   const zero=settled.profits.find(p=>p.role==='marketer');
   assert.deepEqual([zero.profit,zero.balance_before,zero.balance_after],[0,271,271]);
   await adjustment(91,100);
   const after=await one('select admin_order_details($1)',[order]);
   assert.deepEqual(after.profits,settled.profits);
   await db.exec('reset role');
   await db.query('delete from naturecare_private.order_profit_balances where order_id=$1',[o2]);
   await as('admin');assert.deepEqual((await one('select admin_order_details($1)',[o2])).profits,historical.profits);

   await db.exec('reset role');
   const email='om-order-reader@test';
   await seedAccount(db,email);
   await db.query('insert into admins(email,auth_user_id,perms) values($1,$2,$3)',[email,userId(email),['console:orders:read']]);
   managed.reader={email,uid:userId(email)};
   await as('reader');
   await db.exec("set request.path='/rpc/admin_order_details';set request.method='POST'");
   const scoped=await one('select admin_order_details($1)',[order]);
   assert.equal(scoped.can_view_profit_balances,false);
   assert.ok(scoped.profits.length);
   assert.ok(scoped.profits.every(p=>p.balance_before===null&&p.balance_after===null));
   await db.exec("set request.path='/rpc/admin_restore_reassign_order'");
   await assert.rejects(one('select admin_restore_reassign_order($1,$2,$3)',[order,id(6),'تغيير الكابتن']),/إذن/);
   await db.exec('reset role;reset request.path;reset request.method');
   await as('admin');
   await one('select cancel_order($1,$2)',[o4,'تغيير موعد التوصيل']);
   await db.exec('reset role');
   await db.query("update admins set perms=array['console:orders:write'] where auth_user_id=$1",[userId(email)]);
   await as('reader');
   await one('select admin_restore_reassign_order($1,$2,$3)',[o4,id(6),'تغيير الكابتن']);
   await as('admin');
   assert.equal((await one('select admin_order_details($1)',[o4])).captain_id,id(6));
  });

  await t.test('only the full administration reads or changes orders here',async()=>{
   for(const role of ['Mira','cap1','supA']){
    await as(role);
    await assert.rejects(one("select admin_order_directory('{}'::jsonb)"),/الإدارة/);
    await assert.rejects(one('select admin_order_details($1)',[o1]),/الإدارة/);
    await assert.rejects(one('select admin_order_reassign($1,$2,$3)',[o1,id(2),'محاولة']),/الإدارة/);
    await assert.rejects(one('select admin_attention()'),/الإدارة/);await assert.rejects(one('select admin_search($1)',['Rose']),/الإدارة/);await assert.rejects(one('select admin_order_trace($1)',[o1]),/الإدارة/);
   }
   await db.exec('reset role;set role anon');await assert.rejects(db.query("select admin_order_directory('{}'::jsonb)"),/permission denied/);
   await db.exec('reset role');
  });
 }finally{await db.close();}
});
