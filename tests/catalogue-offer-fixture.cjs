/* A catalogue with every kind of offer, every coverage scope, families, collections, club campaigns, sold pieces and
   a published store, on the real migration chain, for the set-based offer engine tests
   (docs/offer-engine-performance.ar.md). The accounts are the role matrix of the performance plan: a guest, a
   customer, an unapproved member, two marketers in two teams, their supervisors, a deputy, a sales manager, a captain,
   a warehouse staff member, a staff member limited to the catalogue and the administration.

   `catalogue(db)` needs only a database on which the chain (or the chain up to a given migration) has run, so a test
   can seed it from bootstrap's beforeMigration hook and read the old functions' answers before the migration runs.
   Accounts go through the same RPCs the apps call; offers, campaigns and sold pieces are written as rows. */
const {id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

const P=n=>id(100+n);                       // products
const day=86400000;

async function catalogue(db,prefix='ofr'){
 const emails={admin:prefix+'-admin@test',sup:prefix+'-sup@test',supB:prefix+'-supb@test',manager:prefix+'-manager@test',
  deputy:prefix+'-deputy@test',cap1:prefix+'-cap1@test',scoped:prefix+'-scoped@test',stock:prefix+'-stock@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 // A request as PostgREST makes it: the role, the claims and the RPC path (the console's scoped access reads it).
 const as=async(role,rpc='')=>{
  await db.exec('reset role');
  await db.query("select set_config('request.path',$1,false),set_config('request.method','POST',false)",['/rpc/'+rpc]);
  if(role==='anon'){
   await db.query("select set_config('request.jwt.claims','{\"role\":\"anon\"}',false)");
   await db.exec('set role anon');return;
  }
  const w=who(role);
  await db.query("select set_config('request.jwt.claims',$1,false)",[w.customer?JSON.stringify({sub:w.uid,email:w.email,role:'authenticated',session_id:w.uid}):claims(w.email,w.uid)]);
  await db.exec('set role authenticated');
 };
 const call=async(role,q,a,rpc)=>{await as(role,rpc||(q.match(/select\s+([a-z_]+)\(/)||[])[1]||'');try{return await one(q,a);}finally{await db.exec('reset role');}};
 const save=(kind,key,data)=>call('admin','select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const c={db,id,P,emails,who,as,one,call,raw,save,teams:{},members:{},orders:{}};

 for(const e of Object.values(emails))await seedAccount(db,e);
 await db.exec(`reset role;
  insert into admins(email,auth_user_id,perms) values('${emails.admin}','${userId(emails.admin)}',null),
   ('${emails.scoped}','${userId(emails.scoped)}',array['console:catalogue:read']),
   ('${emails.stock}','${userId(emails.stock)}',array['console:stock:write']);
  insert into warehouses(id,name) values('${id(3)}','W1');
  insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee,active) values
   ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0,true);
  insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
   ('${userId(emails.sup)}','${id(81)}','${userId(emails.admin)}','supervisor','هدى المشرفة','0911000081'),
   ('${userId(emails.supB)}','${id(84)}','${userId(emails.admin)}','supervisor','سلمى المشرفة','0911000084'),
   ('${userId(emails.manager)}','${id(82)}','${userId(emails.admin)}','manager','مديرة','0911000082'),
   ('${userId(emails.deputy)}','${id(83)}','${userId(emails.admin)}','deputy','نائبة','0911000083');
  update commerce_settings set availability_gate=false, personal_orders_enabled=true;`);
 c.province=await save('province',null,{name:'Damascus'});
 c.provinceB=await save('province',null,{name:'Aleppo'});
 c.care=await save('category',null,{name:'Care'});
 c.hair=await save('category',null,{name:'Hair'});
 await save('limits',null,{min:5,max:15});
 c.area=await save('area',null,{name:'Mazza',province_id:c.province,delivery_fee:7});
 await call('admin','select save_captain_areas($1,$2,$3)',[id(2),[c.area],[]]);
 c.teams.A=await save('team',null,{name:'Team A',join_code:prefix.toUpperCase()+'A2026',supervisor_email:emails.sup,default_margin:10});
 c.teams.B=await save('team',null,{name:'Team B',join_code:prefix.toUpperCase()+'B2026',supervisor_email:emails.supB,default_margin:12});
 await db.exec(`reset role;update warehouses set province_id='${c.province}';
  update sales_teams set manager_id='${userId(emails.manager)}',deputy_id='${userId(emails.deputy)}' where id='${c.teams.A}'`);

 // Products: n -> [name, price, category]. 1-25 published singles, 30 a family head with options 31 and 32 (added
 // below), 40 inactive, 41 archived, 42 not published, 43 an inactive gift, 44 a published gift. 25 is so cheap that
 // its offer price (1.2) has no team price: 1.2 plus 10% or 12% rounds to 1, below it (supervisor_unit_price).
 const items={1:['Rose',100,'care'],2:['Oil',50,'care'],3:['Soap',80,'care'],4:['Mask',20,'hair'],5:['Cream',120,'care'],
  6:['Serum',90,'hair'],7:['Balm',60,'care'],8:['Toner',70,'care'],9:['Mist',40,'hair'],10:['Gel',30,'hair'],
  11:['Scrub',55,'care'],12:['Butter',65,'care'],13:['Wash',35,'hair'],14:['Spray',45,'hair'],15:['Lotion',75,'care'],
  16:['Shampoo',25,'hair'],17:['Comb',15,'hair'],18:['Brush',18,'hair'],19:['Cap',12,'hair'],20:['Towel',22,'care'],
  21:['Pad',10,'care'],22:['Clip',8,'hair'],23:['Pin',5,'hair'],24:['Band',6,'hair'],25:['Drop',2,'care'],30:['Kohl',150,'care'],
  40:['Old',33,'care'],41:['Gone',44,'care'],42:['Draft',55,'care'],43:['Gift off',9,'care'],44:['Gift on',11,'care']};
 for(const [n,[name,price]] of Object.entries(items))
  await raw('insert into products(id,name,price,cost,marketer_points) values($1,$2,$3,$4,$5)',[P(+n),name,price,Math.round(price*0.4),Number(n)%4]);
 for(const [n,[,,cat]] of Object.entries(items)){
  if(+n===42){await raw('update products set category_id=$1 where id=$2',[c[cat],P(42)]);continue;}
  await save('product',P(+n),{category_id:c[cat],profit_cap:20,published:true,description:'d'+n,
   media:+n%3?[{kind:'image',url:'https://images.example/p'+n+'.png',alt:'p'+n}]:[]});
 }
 await raw("update products set active=false where id=any($1)",[[P(40),P(43)]]);
 await raw("update products set archived_at=now()-interval '2 days' where id=$1",[P(41)]);
 const family=await call('admin','select admin_save_product_options($1,$2::jsonb)',[P(30),
  JSON.stringify({option_name:'الحجم',options:[{id:P(30),value:'صغير'},{value:'وسط'},{value:'كبير'}]})]);
 c.options=family.options.map(o=>o.id);
 await raw('insert into stock(warehouse_id,product_id,qty) select $1,p.id,case when p.id=$2 then 0 else 40 end from products p',[id(3),c.options[2]]);
 await raw("insert into team_product_margins(team_id,product_id,margin) values($1,$2,14),($1,$3,6)",[c.teams.A,P(1),P(6)]);

 // Collections: one with a family option (so the whole family is covered) and singles, one inactive.
 await raw("insert into product_collections(id,name,kind,position,active) values($1,'Morning','curated',1,true),($2,'Closed','curated',2,false)",[id(61),id(62)]);
 await raw('insert into product_collection_items(collection_id,product_id,position) values($1,$3,1),($1,$4,2),($1,$5,3),($2,$6,1)',
  [id(61),id(62),c.options[1],P(14),P(15),P(16)]);

 // Club campaigns: Toner for every team and again for team A (two on one product), the open collection for team A,
 // team B's Soap, one ended and one stopped.
 await raw(`insert into marketer_point_campaigns(id,title,product_id,collection_id,team_id,extra_points,starts_at,ends_at,active) values
  ($1,'Rose week',$5,null,null,3,now()-interval '2 days',now()+interval '5 days',true),
  ($2,'Morning A',null,$6,$7,4,now()-interval '1 day',now()+interval '3 days',true),
  ($3,'Team B soap',$8,null,$9,5,now()-interval '1 day',now()+interval '3 days',true),
  ($4,'Ended',$5,null,null,6,now()-interval '9 days',now()-interval '1 day',true),
  ($10,'Stopped',$11,null,null,7,now()-interval '1 day',now()+interval '3 days',false),
  ($12,'Rose twice',$13,null,$7,2,now()-interval '1 day',now()+interval '3 days',true)`,
  [id(71),id(72),id(73),id(74),P(8),id(61),c.teams.A,P(3),c.teams.B,id(75),P(20),id(76),P(8)]);

 // Offers. The ids are fixed so that ties break the same way on every run; created_at is shared where the test wants
 // the id to decide.
 const t0=new Date(Date.now()-3*day).toISOString(), t1=new Date(Date.now()-day).toISOString(), soon=new Date(Date.now()+4*day).toISOString();
 const O=n=>id(500+n);
 const offers=[
  // [n, columns]
  [1,{title:'Rose and oil -10%',kind:'discount',scope:'products',product_ids:[P(1),P(2)],discount_type:'percent',discount_value:10,total_limit:5,position:1}],
  [2,{title:'Rose -5',kind:'discount',scope:'products',product_ids:[P(1)],discount_type:'amount',discount_value:5,position:2}],
  [3,{title:'Care -5% (sold out)',kind:'discount',scope:'category',category_id:c.care,discount_type:'percent',discount_value:5,total_limit:3,position:3}],
  [4,{title:'All -3% (personal orders)',kind:'discount',scope:'all',discount_type:'percent',discount_value:3,position:4,channels:['personal']}],
  [5,{title:'Morning -2',kind:'discount',scope:'collection',collection_id:id(61),discount_type:'amount',discount_value:2,position:5}],
  [6,{title:'Mask of the day',kind:'discount',scope:'products',product_ids:[P(4)],discount_type:'percent',discount_value:20,style:'daily',queue_position:1,ends_at:soon,total_limit:10,position:6}],
  [7,{title:'Clearance balm',kind:'discount',scope:'products',product_ids:[P(7)],discount_type:'percent',discount_value:30,style:'clearance',province_ids:[c.provinceB,c.province],total_limit:4,position:7}],
  [8,{title:'Three soaps (personal)',kind:'discount',scope:'products',product_ids:[P(3)],discount_type:'percent',discount_value:15,min_qty:3,channels:['personal'],position:8}],
  [9,{title:'Stopped',kind:'discount',scope:'products',product_ids:[P(5)],discount_type:'percent',discount_value:50,active:false,position:9}],
  [10,{title:'Tomorrow',kind:'discount',scope:'products',product_ids:[P(5)],discount_type:'percent',discount_value:40,starts_at:new Date(Date.now()+day).toISOString(),position:10}],
  [11,{title:'Yesterday',kind:'discount',scope:'products',product_ids:[P(5)],discount_type:'percent',discount_value:40,starts_at:new Date(Date.now()-5*day).toISOString(),ends_at:new Date(Date.now()-day).toISOString(),position:11}],
  [12,{title:'Too much',kind:'discount',scope:'products',product_ids:[P(23)],discount_type:'amount',discount_value:5,position:12}],
  [13,{title:'Kohl -10%',kind:'discount',scope:'products',product_ids:[c.options[2]],discount_type:'percent',discount_value:10,position:13}],
  [14,{title:'Serum tie',kind:'discount',scope:'products',product_ids:[P(6)],discount_type:'amount',discount_value:10,position:14,created_at:t0}],
  [15,{title:'Serum tie twin',kind:'discount',scope:'products',product_ids:[P(6)],discount_type:'amount',discount_value:10,position:14,created_at:t0}],
  [16,{title:'Personal oil -20%',kind:'discount',scope:'products',product_ids:[P(2),P(11)],discount_type:'percent',discount_value:20,channels:['personal'],position:16}],
  [17,{title:'Cream -10 (customer app only rule)',kind:'discount',scope:'products',product_ids:[P(5)],discount_type:'amount',discount_value:10,position:17,customer_app:false}],
  [19,{title:'Drop -40% (no team price)',kind:'discount',scope:'products',product_ids:[P(25)],discount_type:'percent',discount_value:40,position:19}],
  [18,{title:'Hair -1',kind:'discount',scope:'category',category_id:c.hair,discount_type:'amount',discount_value:1,position:18,total_limit:50}],
  [21,{title:'Balm 2+1',kind:'bundle',scope:'products',product_ids:[P(7)],buy_qty:2,get_qty:1,total_limit:4,position:21}],
  [22,{title:'Kohl 3+1',kind:'bundle',scope:'products',product_ids:[P(30)],buy_qty:3,get_qty:1,position:22}],
  [23,{title:'Gel 1+1 (sold out)',kind:'bundle',scope:'products',product_ids:[P(10)],buy_qty:1,get_qty:1,total_limit:2,position:23}],
  [24,{title:'Toner gift',kind:'gift',scope:'products',product_ids:[P(8)],buy_qty:1,get_qty:1,gift_product_id:P(44),position:24}],
  [25,{title:'Mist gift (gift stopped)',kind:'gift',scope:'products',product_ids:[P(9)],buy_qty:1,get_qty:1,gift_product_id:P(43),position:25}],
  [26,{title:'Mist 2+1',kind:'bundle',scope:'products',product_ids:[P(9)],buy_qty:2,get_qty:1,position:26}],
  [27,{title:'Hair gift',kind:'gift',scope:'category',category_id:c.hair,buy_qty:2,get_qty:1,gift_product_id:P(44),position:27,customer_app:false}],
  [28,{title:'Morning bundle',kind:'bundle',scope:'collection',collection_id:id(61),buy_qty:4,get_qty:1,position:28,total_limit:9}],
  [31,{title:'Scrub half',kind:'multibuy',scope:'products',product_ids:[P(11)],buy_qty:1,get_qty:1,discount_type:'percent',discount_value:50,position:31,channels:['customer']}],
  [32,{title:'Scrub third',kind:'multibuy',scope:'products',product_ids:[P(11)],buy_qty:2,get_qty:1,discount_type:'percent',discount_value:30,position:30,channels:['customer']}],
  [33,{title:'Butter (sold out)',kind:'multibuy',scope:'products',product_ids:[P(12)],buy_qty:1,get_qty:1,discount_type:'percent',discount_value:40,total_limit:1,position:33,channels:['customer']}],
  [34,{title:'Kohl half',kind:'multibuy',scope:'products',product_ids:[c.options[1]],buy_qty:1,get_qty:1,discount_type:'percent',discount_value:50,total_limit:20,position:34,channels:['customer']}],
  [35,{title:'Wash half',kind:'multibuy',scope:'category',category_id:c.hair,buy_qty:1,get_qty:1,discount_type:'percent',discount_value:25,position:35,channels:['customer'],customer_app:false}],
  [41,{title:'Free delivery hair',kind:'delivery',scope:'category',category_id:c.hair,free_delivery:true,position:41,channels:['customer']}],
  [42,{title:'Free delivery rose',kind:'delivery',scope:'products',product_ids:[P(1)],free_delivery:true,position:41,channels:['customer'],created_at:t0}],
  [43,{title:'Free delivery morning',kind:'delivery',scope:'collection',collection_id:id(61),free_delivery:true,position:43,channels:['customer'],customer_app:false}],
  // Ties of position (and of price or discount) that created_at breaks before the id: the older offer has the larger
  // id in each pair, and 67 is older than 41, which covers Brush through its category at the same position.
  [61,{title:'Wash -5 (newer)',kind:'discount',scope:'products',product_ids:[P(13)],discount_type:'amount',discount_value:5,position:60,created_at:t1}],
  [62,{title:'Wash -5 (older)',kind:'discount',scope:'products',product_ids:[P(13)],discount_type:'amount',discount_value:5,position:60,created_at:t0}],
  [63,{title:'Comb 2+1 (newer)',kind:'bundle',scope:'products',product_ids:[P(17)],buy_qty:2,get_qty:1,position:20,created_at:t1}],
  [64,{title:'Comb 3+1 (older)',kind:'bundle',scope:'products',product_ids:[P(17)],buy_qty:3,get_qty:1,position:20,created_at:t0}],
  [65,{title:'Shampoo third (newer)',kind:'multibuy',scope:'products',product_ids:[P(16)],buy_qty:2,get_qty:1,discount_type:'percent',discount_value:30,position:36,channels:['customer'],created_at:t1}],
  [66,{title:'Shampoo third (older)',kind:'multibuy',scope:'products',product_ids:[P(16)],buy_qty:2,get_qty:1,discount_type:'percent',discount_value:30,position:36,channels:['customer'],created_at:t0}],
  [67,{title:'Free delivery brush (older)',kind:'delivery',scope:'products',product_ids:[P(18)],free_delivery:true,position:41,channels:['customer'],created_at:t0}],
  [51,{title:'Basket -5%',kind:'basket',scope:'all',min_total:200,discount_type:'percent',discount_value:5,position:51,channels:['customer','personal']}],
  [52,{title:'Basket gift',kind:'basket',scope:'all',min_total:300,get_qty:1,gift_product_id:P(44),total_limit:6,position:52,channels:['customer','personal']}],
 ];
 for(const [n,o] of offers){
  const row={id:O(n),active:true,starts_at:t0,channels:['customer','personal'],...o};
  const cols=Object.keys(row);
  await raw(`insert into product_offers(${cols.join(',')}) select ${cols.map(k=>`r.${k}`).join(',')}
   from jsonb_populate_record(null::product_offers,$1::jsonb) r`,[JSON.stringify(row)]);
 }
 c.offers=Object.fromEntries(offers.map(([n])=>[n,O(n)]));

 // Marketers: A1 and A2 in team A (A2 is suspended in the revocation case), B1 in team B, and one still waiting.
 const marketer=async(role,request,uid,name,phone,team,supervisor,approve=true)=>{
  const prepared=await call('admin','select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[request,'marketer',name,phone,c.province,team,null,[],null,null,null,null,null,null]);
  await raw('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[uid,prepared.email,{nc_staff_request:request,sales_role:'marketer'}]);
  await seedSession(db,uid);managed[role]={email:prepared.email,uid};
  const member=(await raw('select id from marketer_memberships where auth_user_id=$1',[uid]))[0].id;
  if(approve)await call(supervisor,'select commerce_decide_member($1,true)',[member]);
  c.members[role]=member;return member;
 };
 await marketer('A1',id(20),id(120),'Mira','0900000801',c.teams.A,'sup');
 await marketer('A2',id(21),id(121),'Nour','0900000802',c.teams.A,'sup');
 await marketer('B1',id(22),id(122),'Lina','0900000803',c.teams.B,'supB');
 await marketer('pending',id(23),id(123),'Rana','0900000804',c.teams.A,'sup',false);

 // Sold pieces of the limited offers (synthetic order rows; the order triggers are not what is under test here).
 const sold=[[1,'discounted',2,0,'delivered'],[1,'discounted',1,1,'delivered'],[1,'discounted',3,0,'cancelled'],[1,'paid',4,0,'delivered'],
  [3,'discounted',3,0,'delivered'],[6,'discounted',4,0,'delivered'],[7,'discounted',1,0,'returned'],[7,'discounted',2,0,'new'],
  [21,'free',1,0,'delivered'],[21,'trigger',2,0,'delivered'],[23,'free',2,0,'delivered'],[28,'free',3,0,'delivered'],
  [33,'half',1,0,'delivered'],[34,'half',5,0,'delivered'],[52,'gift',2,0,'delivered'],[52,'basket',1,0,'delivered'],[18,'discounted',7,2,'delivered']];
 await db.exec('reset role;set session_replication_role=replica');
 for(const [k,[n,role,qty,back,status]] of sold.entries()){
  await db.query(`insert into orders(id,customer_name,customer_phone,status,created_at,items_total,total,list_total)
   values($1,'Client','0933000000',$2,now()-interval '2 days',0,0,0)`,[id(900+k),status]);
  await db.query(`insert into order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty,offer)
   values($1,$2,$3,1,1,$4,jsonb_build_object('id',$5::text,'role',$6::text))`,[id(900+k),P(1),qty,back,O(n),role]);
 }
 await db.exec('set session_replication_role=origin');

 // A1's store: profits on what she sells, a published showcase; a customer linked to it.
 for(const [n,v] of [[1,5],[2,3],[7,4],[11,2],[30,6],[4,1]])await call('A1','select marketer_save_profit($1,$2)',[P(n),v]);
 const draft=await call('A1','select showcase_open()');
 await call('A1','select showcase_save($1::jsonb,$2)',[JSON.stringify({...draft.draft,identity:{...draft.draft.identity,display_name:'معرض ميرا'},
  pins:[{id:P(1),note:'المفضل'}],picks:[P(2)],collections:[{id:'morning',name:'الصباح',product_ids:[P(1),P(7),P(30)]}]}),draft.draft_revision]);
 await call('A1','select showcase_publish($1)',[(await call('A1','select showcase_open()')).draft_revision]);
 c.code=(await call('A1','select showcase_open()')).store.code;
 await db.exec("reset role;set role service_role;select set_config('request.jwt.claims','',false)");
 const phone='0944300001';
 const started=(await db.query('select customer_otp_start($1,$2) r',[phone,'customer-link-client-01'])).rows[0].r;
 const ticket=(await db.query('select marketer_otp_verify($1,$2,null,null) r',[started.challenge,started.code])).rows[0].r.ticket;
 const opened=(await db.query('select customer_otp_session($1,$2) r',[ticket,'أحمد'])).rows[0].r;
 const cEmail=phone+'@customer.naturecare.local',cUid=userId(cEmail);
 await db.exec('reset role');
 await db.query("insert into auth.users(id,email,raw_app_meta_data) values($1,$2,jsonb_build_object('nc_customer_signup',$3::text))",[cUid,cEmail,opened.signup]);
 await db.query('insert into auth.sessions(id,user_id) values($1,$1)',[cUid]);
 managed.customer={email:cEmail,uid:cUid,customer:true};
 await call('customer','select customer_link($1,false)',[c.code]);

 // A marketer's order assigned to the captain, for the captain catalogue's marketer prices.
 await call('A1','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:P(2),qty:1,profit:2}])]);
 const q=await call('A1','select commerce_quote_order($1,$2,$3::jsonb)',[c.province,c.area,JSON.stringify([{product_id:P(2),qty:1,profit:2}])]);
 c.orders.A1=await call('A1','select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(950),q.revision,c.province,c.area,
  JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),JSON.stringify([{product_id:P(2),qty:1,profit:2}])]);
 await raw('update orders set captain_id=$1 where id=$2',[id(2),c.orders.A1]);
 return c;
}

// ---- Before and after the migration (catalogue-parity and catalogue-offer-rollback tests) ----
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap}=require('./database-fixture.cjs');
const OURS='20261219140000_set_based_offers.sql';
const chain=fs.readdirSync(path.join(__dirname,'../supabase/migrations')).sort().filter(f=>f<=OURS);

const ROLES=['anon','customer','pending','A1','A2','B1','sup','supB','deputy','manager','cap1','stock','scoped','admin'];
// [label, rpc, expression, parameters]
const CALLS=c=>[
 ['commerce_catalog','commerce_catalog','commerce_catalog()'],
 ['supervisor_storefront_catalog','supervisor_storefront_catalog','supervisor_storefront_catalog()'],
 ['captain_catalog','captain_catalog','captain_catalog(null)'],
 ['captain_catalog(marketer order)','captain_catalog','captain_catalog($1)',[c.orders.A1]],
 ['admin_catalogue','admin_catalogue','admin_catalogue()'],
 ['customer_store','customer_store','customer_store($1)',[c.code]],
 ['customer_quote_order','customer_quote_order','customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[c.code,c.province,c.area,
  JSON.stringify([{product_id:P(1),qty:2},{product_id:P(7),qty:3},{product_id:P(11),qty:2},{product_id:P(30),qty:4}]),'{}']],
 ['showcase_open','showcase_open','showcase_open()'],
 ['personal_order_context','personal_order_context','personal_order_context(null)'],
 ['personal_order_context(team A)','personal_order_context','personal_order_context($1)',[c.teams.A]],
 ['supervisor_personal_order_context','supervisor_personal_order_context','supervisor_personal_order_context()'],
 ['seller_price_evidence','seller_price_evidence','seller_price_evidence(true)'],
 ['supervisor_team_showcases','supervisor_team_showcases','supervisor_team_showcases($1)',[c.teams.A]],
 ['supervisor_team_showcase','supervisor_team_showcase','supervisor_team_showcase($1,$2)',[c.teams.A,c.members.A1]],
 ['supervisor_price_impact','supervisor_price_impact','supervisor_price_impact($1,$2,$3)',[c.teams.A,
  JSON.stringify({kind:'percent',rate:13,category:null}),c.bookRevision]],
 ['marketer_save_profit','marketer_save_profit','marketer_save_profit($1,$2)',[P(2),4]],
 ['marketer_save_profits_bulk','marketer_save_profits_bulk','marketer_save_profits_bulk($1::jsonb,true)',[JSON.stringify(c.bulk)]],
 ['showcase_save','showcase_save','showcase_save($1::jsonb,$2)',[JSON.stringify({...c.draft.draft,hidden:[P(2)]}),c.draft.draft_revision]],
];

// One answer: the JSON text, or the error's code and message. Each call runs in a savepoint that is rolled back, so
// writes (a saved profit, a saved draft) never change what the next call sees.
async function ask(c,role,rpc,expression,params=[]){
 await c.db.exec('savepoint ask');
 try{
  await c.as(role,rpc);
  // A quote gets a random id when it is stored; nothing else in any answer is random.
  return (await c.db.query(`select (${expression})::text r`,params)).rows[0].r
   ?.replace(/"quote": \{"id": "[0-9a-f-]{36}"/,'"quote": {"id": "random"');
 }catch(e){return `error ${e.code}: ${e.message}`;}
 finally{await c.db.exec('rollback to savepoint ask;release savepoint ask;reset role');}
}

async function capture(c){
 await c.db.exec('savepoint inputs');
 c.bookRevision=JSON.parse(await ask(c,'sup','supervisor_pricing_book','supervisor_pricing_book($1)',[c.teams.A])).revision;
 // Two products without an offer and without a saved profit (offer products are not saved in bulk).
 c.bulk=JSON.parse(await ask(c,'A1','commerce_catalog','commerce_catalog()')).products.filter(p=>[P(20),P(21)].includes(p.id))
  .map(p=>({id:p.id,price:p.price,cap:p.max_profit,amount:1,previous:null}));
 c.draft=JSON.parse(await ask(c,'A1','showcase_open','showcase_open()'));
 await c.db.exec('release savepoint inputs');
 const out={};
 for(const role of ROLES)for(const [label,rpc,expression,params] of CALLS(c))out[`${role} · ${label}`]=await ask(c,role,rpc,expression,params);
 // Revocation: a suspended membership and a marketer moved to another team get the answers and errors they got.
 const revoked=[
  ['A2 suspended',"update marketer_memberships set status='suspended' where id=$1",[c.members.A2],
   [['A2','commerce_catalog()'],['A2','showcase_open()'],['A2','personal_order_context(null)'],['A2','seller_price_evidence(true)'],
    ['sup','supervisor_team_showcase($1,$2)',[c.teams.A,c.members.A2]]]],
  ['B1 moved to team A','update marketer_memberships set team_id=$1 where id=$2',[c.teams.A,c.members.B1],
   [['B1','commerce_catalog()'],['B1','showcase_open()'],['B1','personal_order_context(null)'],
    ['supB','supervisor_team_showcase($1,$2)',[c.teams.B,c.members.B1]],['sup','supervisor_team_showcase($1,$2)',[c.teams.A,c.members.B1]]]],
 ];
 for(const [label,change,args,calls] of revoked){
  await c.db.exec('savepoint revoked');
  await c.raw(change,args);
  for(const [role,expression,params] of calls)
   out[`${label} · ${role} · ${expression}`]=await ask(c,role,expression.match(/^[a-z_]+/)[0],expression,params);
  await c.db.exec('rollback to savepoint revoked;release savepoint revoked');
 }
 return out;
}

// Who may do what: every function's grants and attributes (not its body), every table's grants, RLS and policies.
async function permissions(db){
 const functions=Object.fromEntries((await db.query(`select p.oid::regprocedure::text f,p.proowner::regrole::text owner,
   coalesce(p.proacl::text,'') acl,p.prosecdef secdef,p.provolatile volatile,p.proisstrict strict,coalesce(p.proconfig,'{}') config,
   p.prorettype::regtype::text returns,array(select r from unnest(array['public','anon','authenticated','service_role']) r
    where has_function_privilege(r,p.oid,'execute')) callers
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','naturecare_private')`)).rows.map(r=>[r.f,r]));
 const tables=Object.fromEntries((await db.query(`select c.oid::regclass::text t,coalesce(c.relacl::text,'') acl,c.relrowsecurity rls,
   c.relforcerowsecurity force from pg_class c join pg_namespace n on n.oid=c.relnamespace
  where n.nspname in ('public','naturecare_private') and c.relkind in ('r','v','m','p')`)).rows.map(r=>[r.t,r]));
 const policies=(await db.query(`select schemaname,tablename,policyname,permissive,roles::text,cmd,qual,with_check from pg_policies
  order by 1,2,3`)).rows;
 return {functions,tables,policies};
}

// Every function's full definition, as pg_get_functiondef prints it.
async function definitions(db){
 return Object.fromEntries((await db.query(`select p.oid::regprocedure::text f,pg_get_functiondef(p.oid) d from pg_proc p
  join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','naturecare_private') and p.prokind='f'`)).rows.map(r=>[r.f,r.d]));
}


// The chain up to and including the migration on a fresh PGlite. In the beforeMigration hook: seed the catalogue, open
// the transaction the migration then runs in (one now() for both), and read the old rights, definitions and answers.
async function beforeAndAfter(t){
 const {PGlite}=await import('@electric-sql/pglite');
 const db=new PGlite();t.after(()=>db.close());
 let c,before,rights,old;
 await bootstrap(db,{availability:true,migrationFiles:chain,beforeMigration:async file=>{
  if(file!==OURS)return;
  c=await catalogue(db);
  // A seller's first showcase_open creates her store with a random code; create them now, outside the comparison.
  for(const role of ['A2','B1','sup','supB'])await c.call(role,'select showcase_open()');
  await db.exec('begin');
  rights=await permissions(db);
  old=await definitions(db);
  before=await capture(c);
 }});
 return {db,c,before,rights,old,after:before&&await capture(c)};
}

module.exports={catalogue,P,id,OURS,capture,permissions,definitions,beforeAndAfter};
