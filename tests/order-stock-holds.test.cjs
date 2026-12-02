// Stock holds and supply requests (owner, 2 December 2026) on the real migration chain: FIFO shortage per warehouse,
// multi-line orders, the marketer's cart check and alternatives, holds that clear on receipt, adjustment, cancellation
// and the captain's confirmation, notifications, the console's attention list and settings, the idempotent supply
// request, and every refusal (anon, another captain, another marketer, a marketer or captain in the console).
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('order stock holds, supply requests and their permissions',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'sh-admin@test',sup:'sh-sup@test',cap1:'sh-cap1@test',cap2:'sh-cap2@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const anon=async()=>{await db.exec('reset role;set role anon');await db.query("select set_config('request.jwt.claims','',false)");};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const customer={name:'Adel',phone:'0933111111',address:'Mazza street 1',note:''};
 const W1=id(3),W2=id(5),MAIN=id(6),ROSE=id(1),OIL=id(4),LILY=id(7),MINT=id(8);
 let province,area,area2;
 const submit=async(key,items,marketer='Mira',where=area)=>{
  await as(marketer);const list=JSON.stringify(items.map(([product_id,qty])=>({product_id,qty,profit:0})));
  const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,where,list]);
  return one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,province,where,JSON.stringify(customer),list]);
 };
 const holds=async o=>(await raw(`select p.name,h.needed,h.short,h.state,h.eta_basis,h.transfer_id from order_stock_holds h join products p on p.id=h.product_id
   where h.order_id=$1 and h.resolved_at is null order by p.name`,[o])).map(h=>[h.name,h.needed,h.short,h.state]);
 const notices=async(kind,o)=>(await raw('select title,body from notifications where kind=$1 and order_id=$2 order by created_at,id',[kind,o]));
 const marketerNotices=async o=>(await raw("select title,body from naturecare_private.marketer_notices where order_id=$1 and title='توفّر مخزون طلبك'",[o]));
 const transfer=async(no,request,revision,action,payload)=>{await as('admin');return one('select stock_transfer_action($1,$2,$3,$4,$5::jsonb)',[id(no),id(request),revision,action,JSON.stringify(payload)]);};
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   update warehouses set is_main=false where is_main;
   insert into products(id,name,price,cost) values('${ROSE}','Rose',100,40),('${OIL}','Oil',50,20),('${LILY}','Lily',90,30),('${MINT}','Mint',60,20);
   insert into warehouses(id,name,is_main) values('${W1}','W1',false),('${W2}','W2',false),('${MAIN}','Main',true);
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${W1}','${userId(emails.cap1)}',0),
    ('${id(9)}','Rami','0944000002','${emails.cap2}','${W2}','${userId(emails.cap2)}',0);
   insert into stock(warehouse_id,product_id,qty) values('${W1}','${ROSE}',3),('${W1}','${LILY}',10),('${W1}','${MINT}',1),
    ('${MAIN}','${OIL}',50),('${MAIN}','${ROSE}',50);
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
    ('${userId(emails.sup)}','${id(81)}','${userId(emails.admin)}','supervisor','Salma','0911000081');`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});
  const category=await save('category',null,{name:'Care'});await save('limits',null,{min:5,max:15});
  area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  area2=await save('area',null,{name:'Malki',province_id:province,delivery_fee:7});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  await one('select save_captain_areas($1,$2,$3)',[id(9),[area2],[]]);
  await save('team',null,{name:'Team A',join_code:'TEAMS2026',supervisor_email:emails.sup,default_margin:10});
  const team=(await raw('select id from sales_teams limit 1'))[0].id;
  for(const p of [ROSE,OIL,LILY,MINT])await save('product',p,{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  await db.exec(`reset role;insert into product_relations(product_id,related_id,kind,position) values('${ROSE}','${LILY}','alternative',0),('${MINT}','${ROSE}','alternative',0)`);
  for(const [n,name,phone,uid] of [[20,'Mira','0900000201',120],[21,'Huda','0900000202',121]]){
   await as('admin');
   const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[id(n),'marketer',name,phone,province,team,null,[],null,null,null,null,null,null]);
   await db.exec('reset role');
   await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(uid),prepared.email,{nc_staff_request:id(n),sales_role:'marketer'}]);
   await seedSession(db,id(uid));managed[name]={email:prepared.email,uid:id(uid)};
   const member=await one('select id from marketer_memberships where auth_user_id=$1',[id(uid)]);
   await as('sup');await one('select commerce_decide_member($1,true)',[member]);
  }
  let A,B,C;

  await t.test('cart check before sending: free pieces after waiting orders, short, state and lead-time ETA',async()=>{
   await as('Mira');
   const check=await one('select marketer_stock_check($1,$2::jsonb)',[area,JSON.stringify([{product_id:ROSE,qty:2},{product_id:OIL,qty:1},{product_id:LILY,qty:2}])]);
   assert.equal(check.covered,true);assert.equal(check.any_short,true);assert.equal(check.lead_days,3);
   const by=Object.fromEntries(check.items.map(i=>[i.name,i]));
   assert.deepEqual([by.Rose.available,by.Rose.pending,by.Rose.free,by.Rose.short,by.Rose.state],[3,0,3,0,'tight']);
   assert.deepEqual([by.Oil.available,by.Oil.short,by.Oil.state,by.Oil.eta_basis],[0,1,'out','lead']);
   assert.ok(new Date(by.Oil.eta)-Date.now()>2.9*86400e3,'lead time of three days');
   assert.equal(by.Lily.state,'ok');
   const none=await one('select marketer_stock_check($1,$2::jsonb)',[await (async()=>{await as('admin');const a=await save('area',null,{name:'Nowhere',province_id:province,delivery_fee:7});await as('Mira');return a;})(),JSON.stringify([{product_id:ROSE,qty:1}])]);
   assert.equal(none.covered,false,'an area without a captain cannot be checked');
  });

  await t.test('FIFO: later orders are short by what earlier waiting orders leave, line by line',async()=>{
   A=await submit(id(30),[[ROSE,2]]);
   assert.deepEqual(await holds(A),[]);
   B=await submit(id(31),[[ROSE,2]]);
   assert.deepEqual(await holds(B),[['Rose',2,1,'low']],'one of three is left for the second order');
   C=await submit(id(32),[[ROSE,1],[OIL,1],[LILY,1]],'Huda');
   assert.deepEqual(await holds(C),[['Oil',1,1,'out'],['Rose',1,1,'out']],'multi-line: two short lines, Lily is fine');
   const n=await notices('stock_hold',C);
   assert.equal(n.length,1,'one notice per order, not per line');assert.match(n[0].body,/Oil/);assert.match(n[0].body,/Rose/);
   await as('Mira');
   const check=await one('select marketer_stock_check($1,$2::jsonb)',[area,JSON.stringify([{product_id:ROSE,qty:1}])]);
   assert.deepEqual([check.items[0].available,check.items[0].pending,check.items[0].pending_orders,check.items[0].free,check.items[0].short,check.items[0].state],[3,5,3,0,1,'low']);
  });

  await t.test('alternatives: the requested product first, then both directions of the relation, with availability',async()=>{
   await as('Mira');
   const alt=await one('select marketer_product_alternatives($1,$2,$3)',[area,ROSE,2]);
   assert.equal(alt.covered,true);
   assert.deepEqual(alt.items.map(i=>[i.name,i.role,i.state]),[['Rose','requested','low'],['Lily','alternative','ok'],['Mint','alternative','low']]);
   assert.equal(alt.items[1].free,9,'Lily: ten on hand, one waiting for an order');
  });

  await t.test('captain sees his held orders, the marketer hers only; others are refused',async()=>{
   await as('cap1');
   const mine=await one('select captain_stock_holds()');
   assert.deepEqual(mine.map(o=>o.order_id),[B,C]);
   assert.deepEqual(mine[1].lines.map(l=>[l.name,l.short]),[['Oil',1],['Rose',1]]);
   await as('cap1');assert.equal((await db.query('select * from order_stock_holds')).rows.length,3,'his rows through RLS');
   await as('cap2');assert.deepEqual(await one('select captain_stock_holds()'),[]);
   assert.equal((await db.query('select * from order_stock_holds')).rows.length,0);
   await assert.rejects(one('select captain_confirm_stock($1)',[B]),/غير متاح/);
   await as('Mira');const hers=await one('select marketer_order_stock_holds()');
   assert.deepEqual(Object.keys(hers),[B]);assert.equal(hers[B].lines[0].short,1);
   await as('Huda');assert.deepEqual(Object.keys(await one('select marketer_order_stock_holds()')),[C]);
   await assert.rejects(one('select captain_stock_holds()'),/غير مسموح/);
   await assert.rejects(one('select admin_stock_attention()'),/غير مسموح/);
   await as('cap1');await assert.rejects(one('select admin_stock_attention()'),/غير مسموح/);
   await assert.rejects(one('select marketer_stock_check($1,$2::jsonb)',[area,'[{"product_id":"'+ROSE+'","qty":1}]']),/عضوية/);
   await anon();
   for(const q of ['select captain_stock_holds()','select marketer_order_stock_holds()','select admin_stock_attention()','select captain_supply_report()'])
    await assert.rejects(db.query(q),/permission denied|غير مسموح/);
  });

  await t.test('cancelling an earlier order covers the next in line; marketer and captain are told once',async()=>{
   await as('cap1');await one('select cancel_order($1,$2)',[A,'الزبون ألغى']);
   assert.deepEqual(await holds(B),[],'Rose freed for B');
   assert.equal((await marketerNotices(B)).length,1);
   assert.equal((await notices('stock_ready',B)).length,1);
   assert.deepEqual(await holds(C),[['Oil',1,1,'out']],'C gets its Rose too, still waits for Oil');
   assert.equal((await marketerNotices(C)).length,0,'no "ready" while a line still waits');
   assert.equal((await raw("select resolution from order_stock_holds where order_id=$1 and product_id=$2",[B,ROSE]))[0].resolution,'covered');
  });

  await t.test('a dispatched transfer sets the transit ETA; confirm names it; receiving it clears the hold',async()=>{
   await transfer(100,201,0,'create',{source_id:MAIN,captain_id:id(2),items:[{product_id:OIL,qty:5}]});
   await transfer(100,202,1,'prepare',{items:[{product_id:OIL,qty:5}]});
   let h=(await raw('select eta_basis,transfer_id from order_stock_holds where order_id=$1 and product_id=$2',[C,OIL]))[0];
   assert.equal(h.eta_basis,'lead','a prepared transfer is not on its way yet');
   await transfer(100,203,2,'dispatch',{reference:'SHIP-1'});
   h=(await raw('select eta_basis,transfer_id,incoming,eta from order_stock_holds where order_id=$1 and product_id=$2',[C,OIL]))[0];
   assert.deepEqual([h.eta_basis,h.transfer_id,h.incoming],['transit',id(100),5]);
   assert.ok(Math.abs(new Date(h.eta)-Date.now()-24*3600e3)<120e3,'dispatch time plus 24 transit hours');
   await as('cap1');
   const confirm=await one('select captain_confirm_stock($1)',[C]);
   assert.equal(confirm.cleared,false);
   assert.deepEqual([confirm.lines[0].name,confirm.lines[0].short,confirm.lines[0].transfer.transfer_no>0,confirm.lines[0].transfer.remaining],['Oil',1,true,5]);
   await as('Huda');
   const check=await one('select marketer_stock_check($1,$2::jsonb)',[area,JSON.stringify([{product_id:OIL,qty:3}])]);
   assert.deepEqual([check.items[0].short,check.items[0].incoming,check.items[0].eta_basis],[3,5,'transit'],'4 of 5 incoming pieces are free after C');
   const big=await one('select marketer_stock_check($1,$2::jsonb)',[area,JSON.stringify([{product_id:OIL,qty:5}])]);
   assert.equal(big.items[0].eta_basis,'lead','more than what is on its way falls back to the lead time');
   await as('cap1');
   const rev=(await one('select stock_transfer_details($1)',[id(100)])).revision;
   await one('select stock_transfer_action($1,$2,$3,$4,$5::jsonb)',[id(100),id(204),rev,'receive',JSON.stringify({items:[{product_id:OIL,received:5,damaged:0,missing:0,excess:0}]})]);
   assert.deepEqual(await holds(C),[]);
   assert.equal((await marketerNotices(C)).length,1);
   assert.equal((await notices('stock_ready',C)).length,1);
  });

  await t.test('an admin stock adjustment and the captain confirmation clear a hold; a reserved order holds nothing',async()=>{
   const D=await submit(id(33),[[MINT,3]]);
   assert.deepEqual(await holds(D),[['Mint',3,2,'low']]);
   await as('cap1');await assert.rejects(one('select set_order_status($1,$2,null)',[D,'in_delivery']),/غير كافية/);
   await as('admin');await one('select adjust_stock($1,$2,$3,$4)',[W1,MINT,4,'جرد']);
   assert.deepEqual(await holds(D),[]);
   await as('cap1');const ok=await one('select captain_confirm_stock($1)',[D]);
   assert.equal(ok.cleared,true);
   await one('select set_order_status($1,$2,null)',[D,'in_delivery']);
   assert.equal((await raw('select count(*)::int n from order_stock_holds where order_id=$1 and resolved_at is null',[D]))[0].n,0);
   const E=await submit(id(34),[[LILY,6]]),F=await submit(id(35),[[LILY,5]]);
   assert.deepEqual(await holds(E),[]);
   assert.deepEqual(await holds(F),[['Lily',5,2,'low']],'ten on hand: C waits for one, E for six, three are left');
   // The captain serves the later order first (a reservation does not follow FIFO): the earlier one becomes short.
   await as('cap1');await one('select set_order_status($1,$2,null)',[F,'in_delivery']);
   assert.deepEqual(await holds(F),[]);
   assert.deepEqual(await holds(E),[['Lily',6,2,'low']]);
   assert.equal((await notices('stock_hold',E)).length,1);
   await as('Mira');await one('select marketer_edit_order($1,$2,$3,$4::jsonb,$5::jsonb)',[id(60),E,'assigned',JSON.stringify([{product_id:LILY,qty:4}]),JSON.stringify(customer)]);
   assert.deepEqual(await holds(E),[],'her edit is re-evaluated');
   assert.equal((await marketerNotices(E)).length,1);
  });

  await t.test('supply report lists low and out products with waiting orders, most urgent first',async()=>{
   await as('Mira');const G=await submit(id(36),[[OIL,7]]);
   await as('cap1');const report=await one('select captain_supply_report()');
   assert.equal(report.warehouse,'W1');assert.equal(report.low,3);
   const oil=report.rows.find(r=>r.name==='Oil');
   assert.deepEqual([oil.state,oil.available,oil.pending_qty,oil.pending_orders,oil.held_orders,oil.short,oil.urgent],['low',5,8,2,1,3,true]);
   assert.equal(report.rows[0].urgent,true,'urgent rows lead');
   assert.ok(report.rows.every(r=>r.available<=3||r.pending_qty>r.available));
   assert.ok(oil.suggested>=oil.short);
   assert.deepEqual(await holds(G),[['Oil',7,3,'low']]);
  });

  await t.test('supply request: recorded once per id, refused with other data, seen by the console, answered to the captain',async()=>{
   await as('cap1');
   const items=[{product_id:OIL,qty:10},{product_id:ROSE,qty:5}];
   const first=await one('select captain_supply_request($1,$2::jsonb,$3)',[id(70),JSON.stringify(items),'عاجل للطلبات']);
   assert.equal(first.status,'open');assert.equal(first.items.length,2);assert.equal(first.urgent,1);
   assert.equal(first.fingerprint,undefined);
   const again=await one('select captain_supply_request($1,$2::jsonb,$3)',[id(70),JSON.stringify(items),'عاجل للطلبات']);
   assert.deepEqual(again,first);
   await assert.rejects(one('select captain_supply_request($1,$2::jsonb,$3)',[id(70),JSON.stringify([{product_id:OIL,qty:11}]),null]),/لبيانات مختلفة/);
   await assert.rejects(one('select captain_supply_request($1,$2::jsonb,$3)',[id(71),JSON.stringify([{product_id:OIL,qty:0}]),null]),/كمية/);
   await assert.rejects(one('select captain_supply_request($1,$2::jsonb,$3)',[id(72),JSON.stringify([{product_id:id(999),qty:1}]),null]),/غير معروف/);
   await as('cap2');await assert.rejects(one('select captain_supply_request($1,$2::jsonb,$3)',[id(70),JSON.stringify(items),'عاجل للطلبات']),/لبيانات مختلفة/,'another captain cannot reuse the id');
   assert.equal((await db.query('select * from supply_requests')).rows.length,0,'nor read it');
   await as('Mira');await assert.rejects(one('select captain_supply_request($1,$2::jsonb,$3)',[id(73),JSON.stringify(items),null]),/غير مسموح/);
   assert.equal((await raw("select count(*)::int n from supply_requests")).at(0).n,1);
   const admin=await raw("select level,title from notifications where kind='supply_request' and audience='admin'");
   assert.equal(admin.length,1);assert.equal(admin[0].level,'warning');assert.match(admin[0].title,/Sami/);
   await as('admin');
   const view=await one('select admin_stock_attention()');
   assert.equal(view.counts.open_requests,1);assert.equal(view.counts.urgent_requests,1);
   assert.ok(view.holds.length>=1);assert.ok(view.holds.every(h=>h.lines.length&&h.captain_name));
   assert.deepEqual(view.settings,{lead_days:3,transit_hours:24});
   await assert.rejects(one('select admin_supply_request_action($1,$2,$3)',[id(70),'cancel',null]),/سبب/);
   assert.equal((await one('select admin_supply_request_action($1,$2,$3)',[id(70),'seen',null])).status,'seen');
   assert.equal((await one('select admin_supply_request_action($1,$2,$3)',[id(70),'fulfil','أرسلنا مناقلة'])).status,'fulfilled');
   await assert.rejects(one('select admin_supply_request_action($1,$2,$3)',[id(70),'cancel','تأخر']),/مغلق/);
   assert.equal((await raw("select count(*)::int n from notifications where kind='supply_request' and audience='captain' and captain_id=$1",[id(2)]))[0].n,2);
   await as('cap1');const report=await one('select captain_supply_report()');
   assert.equal(report.requests[0].status,'fulfilled');
   await assert.rejects(one('select admin_supply_request_action($1,$2,$3)',[id(70),'seen',null]),/غير مسموح/);
  });

  await t.test('console settings change the estimate of open holds; bad values and non-admins are refused',async()=>{
   await as('admin');
   await assert.rejects(one('select admin_save_stock_hold_settings($1,$2)',[0,24]),/من يوم/);
   await assert.rejects(one('select admin_save_stock_hold_settings($1,$2)',[3,0]),/من ساعة/);
   const before=(await raw("select eta,created_at from order_stock_holds where resolved_at is null and eta_basis='lead' limit 1"))[0];
   await as('admin');await one('select admin_save_stock_hold_settings($1,$2)',[7,48]);
   const after=(await raw("select eta,created_at from order_stock_holds where resolved_at is null and eta_basis='lead' and created_at=$1 limit 1",[before.created_at]))[0];
   assert.ok(Math.abs(new Date(after.eta)-new Date(before.created_at)-7*86400e3)<5e3,'lead time now seven days from the hold start');
   await as('cap1');await assert.rejects(one('select admin_save_stock_hold_settings($1,$2)',[3,24]),/غير مسموح/);
  });
 }finally{await db.close();}
});
