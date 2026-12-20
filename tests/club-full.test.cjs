// NatureCare Club end to end on the real migration chain: campaigns and their scope, points and levels, every
// preference, every reward kind and refusal, the product gift lifecycle with stock and the captain, challenges with
// every metric and refusal, notices, returns and debt, admin metrics, access control and restore repair.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('NatureCare Club: complete behaviour',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'cf-admin@test',sup:'cf-sup@test',supB:'cf-supb@test',cap1:'cf-cap1@test',cap2:'cf-cap2@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const anon=async()=>{await db.exec("reset role;set role anon");await db.query("select set_config('request.jwt.claims','{\"role\":\"anon\"}',false)");};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 // Historical pending claims are seeded through the old private implementation as database-owner fixtures.
 // Current authenticated product redemption and automatic routing are covered in reward-product-delivery.test.cjs.
 const legacyClaim=async(q,a)=>{await db.exec('reset role');const result=await one(q.replace('select marketer_club_redeem(', 'select naturecare_private.marketer_club_redeem_before_delivery(').replace('select marketer_claim_goal(', 'select naturecare_private.marketer_claim_goal_before_delivery(').replace('select marketer_redeem(', 'select naturecare_private.marketer_redeem_before_delivery('),a);await db.exec('set role authenticated');return result;};
 const count=async(q,a)=>Number((await raw(q,a))[0].n);
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const programme=async role=>{await as(role);return one('select marketer_programme()');};
 const fulfilment=async claim=>(await raw('select * from naturecare_private.marketer_reward_fulfilment where claim_id=$1',[claim]))[0];
 const stockQty=async(w,p)=>Number((await raw('select qty from stock where warehouse_id=$1 and product_id=$2',[w,p]))[0]?.qty??0);
 const held=async claim=>count('select coalesce(sum(qty),0) n from stock_reservations where club_claim_id=$1',[claim]);
 const recipient={name:'Mira Haddad',phone:'0933000000',address:'Damascus, Mazza, street 10'};
 let province,area,teamA,teamB,collection;
 const place=async(role,key,items)=>{
  await as(role);const list=JSON.stringify(items);
  const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,list]);
  return one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,province,area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),list]);
 };
 const deliver=async o=>{await as('cap1');await one('select set_order_status($1,$2,null)',[o,'in_delivery']);await one('select deliver_order($1,null)',[o]);};
 const marketer=async(role,request,uid,name,phone,team,supervisor)=>{
  await as('admin');
  const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[request,'marketer',name,phone,province,team,null,[],null,null,null,null,null,null]);
  await db.exec('reset role');
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[uid,prepared.email,{nc_staff_request:request,sales_role:'marketer'}]);
  await seedSession(db,uid);managed[role]={email:prepared.email,uid};
  const member=await one('select id from marketer_memberships where auth_user_id=$1',[uid]);
  await as(supervisor);await one('select commerce_decide_member($1,true)',[member]);
  return member;
 };
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost,marketer_points) values('${id(1)}','Rose',100,40,50),('${id(4)}','Oil',50,20,100),('${id(7)}','Musk',70,30,30);
   insert into warehouses(id,name) values('${id(3)}','W1'),('${id(5)}','W2');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee,active) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0,true),
    ('${id(6)}','Nour','0944000002','${emails.cap2}','${id(5)}','${userId(emails.cap2)}',0,true),
    ('${id(9)}','Off','0944000003','cf-off@test','${id(3)}',null,0,false);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',50),('${id(3)}','${id(4)}',50),('${id(3)}','${id(7)}',5),('${id(5)}','${id(1)}',10);`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});
  const category=await save('category',null,{name:'Care'});await save('limits',null,{min:5,max:15});
  area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  teamA=await save('team',null,{name:'Team A',join_code:'CLUBA2026',supervisor_email:emails.sup,default_margin:10});
  teamB=await save('team',null,{name:'Team B',join_code:'CLUBB2026',supervisor_email:emails.supB,default_margin:10});
  for(const p of [id(1),id(4),id(7)])await save('product',p,{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  await db.exec(`reset role;update warehouses set province_id='${province}'`);
  await as('admin');await one("update marketer_programme_settings set validity_days=30 returning validity_days");
  const mira=await marketer('Mira',id(20),id(120),'Mira','0900000201',teamA,'sup');
  const rana=await marketer('Rana',id(21),id(121),'Rana','0900000202',teamA,'sup');
  const huda=await marketer('Huda',id(22),id(122),'Huda','0900000203',teamB,'supB');
  await raw("insert into product_collections(id,name) values($1,'Care set')",[id(30)]);collection=id(30);
  await raw('insert into product_collection_items(collection_id,product_id) values($1,$2)',[collection,id(1)]);

  await t.test('campaigns: product, collection and team scope; inactive, expired and future never apply; snapshot at order time',async()=>{
   await as('admin');
   const camp=(cid,title,col,extra,start,end,active,team)=>raw(`insert into marketer_point_campaigns(id,title,${col},extra_points,starts_at,ends_at,active,team_id) values($1,$2,$3,$4,now()+$5::interval,now()+$6::interval,$7,$8)`,[cid,title,col==='collection_id'?collection:id(4),extra,start,end,active,team]);
   await camp(id(40),'Oil week','product_id',20,'-1 hour','1 day',true,null);
   await camp(id(41),'Care set','collection_id',10,'-1 hour','1 day',true,null);
   await camp(id(42),'Inactive','product_id',500,'-1 hour','1 day',false,null);
   await camp(id(43),'Expired','product_id',700,'-3 days','-1 day',true,null);
   await camp(id(44),'Future','product_id',800,'1 day','2 days',true,null);
   await camp(id(45),'Team B only','product_id',40,'-1 hour','1 day',true,teamB);
   const ids=async(role,product)=>{await as(role);return (await one('select commerce_catalog()')).products.find(p=>p.id===product).point_campaigns.map(c=>c.id).sort();};
   assert.deepEqual(await ids('Mira',id(4)),[id(40)]);assert.deepEqual(await ids('Mira',id(1)),[id(41)]);assert.deepEqual(await ids('Mira',id(7)),[]);
   assert.deepEqual(await ids('Huda',id(4)),[id(40),id(45)].sort());
   const o=await place('Mira',id(50),[{product_id:id(4),qty:2,profit:2},{product_id:id(1),qty:1,profit:10}]);
   assert.equal((await programme('Mira')).expected,2*(100+20)+(50+10),'pending points shown as expected');
   await raw('update marketer_point_campaigns set extra_points=999 where id=$1',[id(40)]);
   await deliver(o);
   const p=await programme('Mira');
   assert.equal(p.available,300);assert.equal(p.level_points,300);assert.equal(p.expected,0);assert.ok(p.next_expiry);
   assert.equal(p.tiers.length,4);assert.equal(p.club_schema,1);
   await raw('update marketer_point_campaigns set extra_points=20 where id=$1',[id(40)]);
   const h=await place('Huda',id(51),[{product_id:id(4),qty:1,profit:2}]);await deliver(h);
   assert.equal((await programme('Huda')).available,100+20+40,'team campaign applies to its own team only');
   const r=await place('Rana',id(52),[{product_id:id(7),qty:1,profit:2}]);await deliver(r);
   assert.equal((await programme('Rana')).available,30);
  });

  await t.test('preferences: every action and every invalid value',async()=>{
   await as('admin');
   await raw("insert into marketer_rewards(id,name,kind,points,quantity,active) values($1,'Hidden','gift',10,1,false),($2,'Mug','gift',10,0,true)",[id(60),id(61)]);
   await as('Mira');
   await assert.rejects(one("select marketer_club_preference('target',$1,null)",[id(60)]),/العرض غير متاح/);
   let p=await one("select marketer_club_preference('target',$1,null)",[id(61)]);assert.equal(p.preferences.target_reward,id(61));assert.equal(p.target.available_now,false);
   p=await one("select marketer_club_preference('favourite',$1,'true')",[id(61)]);assert.deepEqual(p.favourites,[id(61)]);
   for(const [action,value] of [['garden','show'],['garden','hide'],['garden','compact'],['account_target','true'],['reminders','false'],['reminders','true'],['remind_days','14']])
    await one('select marketer_club_preference($1,null,$2)',[action,value]);
   p=await one('select marketer_programme()');
   assert.deepEqual([p.preferences.garden,p.preferences.account_target,p.preferences.expiry_reminders,p.preferences.remind_days],['compact',true,true,14]);
   for(const [action,value] of [['garden','wide'],['remind_days','5'],['reminders','maybe'],['unknown','x'],['favourite','yes']])
    await assert.rejects(one('select marketer_club_preference($1,$2,$3)',[action,action==='favourite'?id(61):null,value]),/تفضيل غير صالح/,action+'='+value);
   p=await one("select marketer_club_preference('favourite',$1,'false')",[id(61)]);assert.deepEqual(p.favourites,[]);
   await one("select marketer_club_preference('favourite',$1,'true')",[id(61)]);
  });

  await t.test('restock: favourites are told when a sold-out reward returns',async()=>{
   await as('admin');await raw('update marketer_rewards set quantity=2 where id=$1',[id(61)]);
   assert.equal(await count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title='عادت جائزتك المفضلة'",[mira]),1);
   assert.equal(await count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title='عادت جائزتك المفضلة'",[rana]),0);
  });

  await t.test('rewards: every refusal, cash credited at once, gift accepted or rejected with refund, idempotent claims',async()=>{
   await raw(`insert into marketer_rewards(id,name,kind,points,cash,product_id,quantity,active,starts_at,company_cost) values
    ($1,'Balance','cash',50,5000,null,5,true,null,0),($2,'Card','gift',40,0,null,3,true,null,700),
    ($3,'Sold out','gift',10,0,null,0,true,null,0),($4,'Later','gift',10,0,null,5,true,now()+interval '1 day',0),
    ($5,'Big','gift',100000,0,null,5,true,null,0),($6,'Musk gift','product',60,0,$7,3,true,null,9000)`,[id(70),id(71),id(72),id(73),id(74),id(75),id(7)]);
   await as('Mira');
   await assert.rejects(one('select marketer_redeem($1,$2,100000)',[id(80),id(74)]),/لا تكفي/);
   await assert.rejects(one('select marketer_redeem($1,$2,10)',[id(80),id(72)]),/غير متاح/);
   await assert.rejects(one('select marketer_redeem($1,$2,10)',[id(80),id(73)]),/غير متاح/);
   await assert.rejects(one('select marketer_redeem($1,$2,49)',[id(80),id(70)]),/تغيّرت تكلفة/);
   await assert.rejects(one('select marketer_club_redeem($1,$2,50,$3::jsonb)',[id(80),id(70),JSON.stringify({expected_cash:4000})]),/تغيّرت شروط/);
   await assert.rejects(one('select marketer_club_redeem($1,$2,40,$3::jsonb)',[id(80),id(71),JSON.stringify({...recipient,phone:'abc'})]),/راجعي اسم المستلمة/);
   const before=(await one('select marketer_programme()')).available;
   let p=await one('select marketer_club_redeem($1,$2,50,$3::jsonb)',[id(80),id(70),JSON.stringify({expected_cash:5000})]);
   assert.equal(p.available,before-50);assert.equal(p.claims.find(c=>c.id===id(80)).state,'fulfilled');
   assert.equal(await count("select count(*) n from naturecare_private.ledger_entries where dedupe_key=$1",['marketer-redemption:'+id(80)]),1);
   assert.equal((await one('select marketer_club_redeem($1,$2,50,$3::jsonb)',[id(80),id(70),JSON.stringify({expected_cash:5000})])).available,before-50,'replay changes nothing');
   await assert.rejects(one('select marketer_redeem($1,$2,40)',[id(80),id(71)]),/مرجع استبدال غير صالح/);
   p=await one('select marketer_club_redeem($1,$2,40,$3::jsonb)',[id(81),id(71),JSON.stringify(recipient)]);
   assert.equal(p.reserved,40);assert.equal(p.available,before-90);
   await as('admin');await one('select admin_marketer_reward_decision($1,true,$2)',[id(81),'سُلّمت']);
   assert.equal((await fulfilment(id(81))).stage,'fulfilled');
   await as('Mira');await one('select marketer_club_redeem($1,$2,40,$3::jsonb)',[id(82),id(71),JSON.stringify(recipient)]);
   const qty=Number((await raw('select quantity from marketer_rewards where id=$1',[id(71)]))[0].quantity);
   await as('admin');await one('select admin_marketer_reward_decision($1,false,$2)',[id(82),'نفدت البطاقات']);
   p=await programme('Mira');assert.equal(p.available,before-90,'rejected gift points come back');assert.equal(p.reserved,0);
   assert.equal(Number((await raw('select quantity from marketer_rewards where id=$1',[id(71)]))[0].quantity),qty+1);
   assert.equal((await fulfilment(id(82))).stage,'rejected');
   await as('Huda');assert.equal((await one('select marketer_programme()')).claims.some(c=>[id(80),id(81),id(82)].includes(c.id)),false,'claims stay private');
  });

  await t.test('product gift: preparation refusals, captain scope, dispatch, delivery with stock, and every cancellation path',async()=>{
   const musk=await stockQty(id(3),id(7));
   await as('Mira');const start=(await one('select marketer_programme()')).available;
   await legacyClaim('select marketer_club_redeem($1,$2,60,$3::jsonb)',[id(90),id(75),JSON.stringify(recipient)]);
   await as('admin');
   await assert.rejects(one('select admin_marketer_reward_decision($1,true,$2)',[id(90),'x']),/مسار تجهيز/);
   await assert.rejects(one("select club_reward_action($1,0,'prepare',$2,'')",[id(90),id(9)]),/حددي كابتناً/,'inactive captain');
   await assert.rejects(one("select club_reward_action($1,0,'prepare',$2,'')",[id(90),id(6)]),/لا يكفي/,'no stock in that warehouse');
   await assert.rejects(one("select club_reward_action($1,0,'dispatch',null,'')",[id(90)]),/غير متاح في حالة/);
   let f=await one("select club_reward_action($1,0,'prepare',$2,'')",[id(90),id(2)]);
   assert.equal(f.stage,'preparing');assert.equal(Number(f.company_cost),9000,'the admin sees the cost');assert.equal(await held(id(90)),1);
   await as('cap1');await assert.rejects(one("select club_reward_action($1,1,'dispatch',null,'')",[id(90)]),/غير متاح في حالة/,'a captain cannot dispatch');
   await as('cap2');await assert.rejects(one("select club_reward_action($1,1,'deliver',null,'')",[id(90)]),/ليس معك/);
   await as('Mira');await assert.rejects(one("select club_reward_action($1,1,'deliver',null,'')",[id(90)]),/غير مسموح/);
   await as('admin');f=await one("select club_reward_action($1,1,'dispatch',null,'')",[id(90)]);assert.equal(f.stage,'with_captain');
   assert.equal(await count("select count(*) n from notifications where captain_id=$1 and title like 'هدية للمسوّقة%'",[id(2)]),1);
   await assert.rejects(one("select club_reward_action($1,2,'cancel',null,'no')",[id(90)]),/إثبات استلام/);
   await assert.rejects(one("select club_reward_action($1,2,'returned',null,'x')",[id(90)]),/إثبات استلام/,'proof note too short');
   await as('cap1');
   const tasks=await one('select captain_club_rewards()');const task=tasks.find(x=>x.claim_id===id(90));
   assert.equal(task.recipient_name,recipient.name);assert.equal(task.address,recipient.address);assert.equal(task.stage,'with_captain');
   assert.equal(JSON.stringify(tasks).match(/company_cost|"warehouse_id"|"captain_id"|"actor"/),null);
   await assert.rejects(one("select club_reward_action($1,1,'deliver',null,'')",[id(90)]),/تغير/);
   f=await one("select club_reward_action($1,2,'deliver',null,'')",[id(90)]);
   assert.equal(f.stage,'fulfilled');assert.equal(f.company_cost,undefined,'the captain never sees the cost');
   assert.equal((await one("select club_reward_action($1,2,'deliver',null,'')",[id(90)])).stage,'fulfilled','replay');
   assert.equal(await stockQty(id(3),id(7)),musk-1);assert.equal(await held(id(90)),0);
   assert.equal(await count("select count(*) n from stock_movements where note like $1",['تسليم جائزة النادي #'+f.request_no]),1);
   assert.equal(await count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title like $2",[mira,'تحديث جائزتك #'+f.request_no]),3);
   let p=await programme('Mira');assert.equal(p.available,start-60);assert.equal(p.claims.find(c=>c.id===id(90)).stage,'fulfilled');
   assert.equal(p.claims.find(c=>c.id===id(90)).events.length,4);
   // Cancel while preparing: the hold is released and the points come back.
   await legacyClaim('select marketer_club_redeem($1,$2,60,$3::jsonb)',[id(91),id(75),JSON.stringify(recipient)]);
   await as('admin');await one("select club_reward_action($1,0,'prepare',$2,'')",[id(91),id(2)]);assert.equal(await held(id(91)),1);
   await one("select club_reward_action($1,1,'cancel',null,'Out of stock')",[id(91)]);assert.equal(await held(id(91)),0);
   assert.equal((await programme('Mira')).available,start-60);
   // Returned by the captain: never delivered, so physical stock is unchanged.
   await legacyClaim('select marketer_club_redeem($1,$2,60,$3::jsonb)',[id(92),id(75),JSON.stringify(recipient)]);
   await as('admin');await one("select club_reward_action($1,0,'prepare',$2,'')",[id(92),id(2)]);await one("select club_reward_action($1,1,'dispatch',null,'')",[id(92)]);
   f=await one("select club_reward_action($1,2,'returned',null,'Gift back at W1')",[id(92)]);assert.equal(f.stage,'rejected');
   assert.equal((await one("select club_reward_action($1,2,'returned',null,'Gift back at W1')",[id(92)])).stage,'rejected','replay');
   assert.equal(await stockQty(id(3),id(7)),musk-1);assert.equal(await held(id(92)),0);
   p=await programme('Mira');assert.equal(p.available,start-60);assert.equal(p.reserved,0);
   // A cancelled claim cannot be acted on again.
   await as('admin');assert.equal((await one("select club_reward_action($1,3,'prepare',$2,'')",[id(92),id(2)])).stage,'rejected');
  });

  await t.test('challenges: every metric, refusals, single claim, re-claim after cancel, returns block preparation',async()=>{
   await as('admin');
   const goal=(gid,title,metric,target,extra={})=>raw(`insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric,reward_id,team_id,product_id,minimum_contribution) values($1,$2,'prize',$3,now()+$4::interval,now()+$5::interval,true,$6,$7,$8,$9,$10)`,
    [gid,title,target,extra.start||'-30 days',extra.end||'5 days',metric,extra.reward===undefined?id(75):extra.reward,extra.team||null,extra.product||null,extra.min||1]);
   await goal(id(100),'Units of Oil','units',2,{product:id(4)});
   await goal(id(101),'Orders','orders',1);await goal(id(102),'Variety','variety',2);await goal(id(103),'Points','points',200);
   await goal(id(104),'Improvement','improvement',1);await goal(id(105),'Repeat','repeat',1);
   await goal(id(106),'Team orders','team_orders',1,{min:1,team:teamA});await goal(id(107),'Team orders strict','team_orders',1,{min:2,team:teamA});
   await goal(id(108),'Far','units',100);await goal(id(109),'Cash prize','orders',1,{reward:id(70)});
   await goal(id(110),'Ended','orders',1,{start:'-60 days',end:'-20 days'});await goal(id(111),'Team B','orders',1,{team:teamB});
   const p=await programme('Mira');const g=x=>p.goals.find(y=>y.id===x);
   assert.equal(g(id(100)).progress,2);assert.equal(g(id(101)).progress,1);assert.equal(g(id(102)).progress,2);assert.equal(g(id(103)).progress,300);
   assert.equal(g(id(104)).progress,1);assert.equal(g(id(105)).progress,0,'no returning customer yet');
   assert.equal(g(id(106)).eligible,true);assert.equal(g(id(107)).eligible,false,'minimum personal contribution');
   assert.equal(g(id(111)),undefined,'another team challenge is hidden');assert.equal(g(id(110)),undefined,'ended challenges are hidden');
   assert.equal(JSON.stringify(p.goals).includes('company_cost'),false);
   await as('Mira');const rec=JSON.stringify(recipient);
   await assert.rejects(one('select marketer_claim_goal($1,$2,$3::jsonb)',[id(120),id(108),rec]),/لم تكتمل/);
   await assert.rejects(one('select marketer_claim_goal($1,$2,$3::jsonb)',[id(120),id(107),rec]),/لم تكتمل/);
   await assert.rejects(one('select marketer_claim_goal($1,$2,$3::jsonb)',[id(120),id(110),rec]),/لم تكتمل/);
   await assert.rejects(one('select marketer_claim_goal($1,$2,$3::jsonb)',[id(120),id(111),rec]),/لم تكتمل/);
   await assert.rejects(one('select marketer_claim_goal($1,$2,$3::jsonb)',[id(120),id(109),rec]),/العينية غير متاحة/);
   await assert.rejects(one('select marketer_claim_goal($1,$2,$3::jsonb)',[id(120),id(100),JSON.stringify({...recipient,address:''})]),/راجعي/);
   const available=(await one('select marketer_programme()')).available;
   let doc=await legacyClaim('select marketer_claim_goal($1,$2,$3::jsonb)',[id(120),id(100),rec]);
   assert.equal(doc.goals.find(x=>x.id===id(100)).claim_id,id(120));assert.equal(doc.available,available,'a challenge prize costs no points');
   doc=await legacyClaim('select marketer_claim_goal($1,$2,$3::jsonb)',[id(121),id(100),rec]);
   assert.equal(doc.goals.find(x=>x.id===id(100)).claim_id,id(120),'only one prize per challenge');
   await as('admin');await one("select club_reward_action($1,0,'cancel',null,'Postponed')",[id(120)]);
   await as('Mira');doc=await legacyClaim('select marketer_claim_goal($1,$2,$3::jsonb)',[id(122),id(100),rec]);
   assert.equal(doc.goals.find(x=>x.id===id(100)).claim_id,id(122),'re-claim after cancellation');
   await as('Rana');await assert.rejects(one('select marketer_claim_goal($1,$2,$3::jsonb)',[id(123),id(100),rec]),/لم تكتمل/,'progress is personal');
   // A return drops the progress below the target: preparation is refused.
   const order=(await raw("select o.id from orders o where o.membership_id=$1 and o.status='delivered' order by o.created_at limit 1",[mira]))[0].id;
   await as('admin');await one('select return_order($1,true,$2)',[order,'مرتجع']);
   await assert.rejects(one("select club_reward_action($1,0,'prepare',$2,'')",[id(122),id(2)]),/تغير استحقاق/);
   const after=await programme('Mira');assert.ok(after.debt>0||after.available<available,'returned points are reversed');
   await as('admin');const admin=await one('select admin_marketer_programme()');
   // The oldest challenge may be on a later page. Check inclusion and expiry across the whole report.
   const results=[...admin.goal_results];
   for(let offset=admin.goal_page.limit;offset<admin.goal_page.total;offset+=admin.goal_page.limit)
    results.push(...(await one('select admin_club_goal_page($1)',[offset])).rows);
   assert.equal(results.length,admin.goal_page.total);
   assert.ok(results.some(r=>r.goal_id===id(100)&&r.member_id===mira));assert.ok(!results.some(r=>r.goal_id===id(110)));
  });

  await t.test('notices: expiry reminder once a day, respects the preference, queue is service only',async()=>{
   await raw("update naturecare_private.marketer_point_lots set expires_at=now()+interval '2 days' where member_id=any($1)",[[rana,huda]]);
   await as('Rana');await one('select marketer_club_refresh()');await one('select marketer_club_refresh()');
   assert.equal(await count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title='استفيدي من نقاطك'",[rana]),1);
   await as('Huda');await one("select marketer_club_preference('reminders',null,'false')");await one('select marketer_club_refresh()');
   assert.equal(await count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title='استفيدي من نقاطك'",[huda]),0);
   await as('admin');await assert.rejects(one('select club_queue_expiry_notices()'),/permission denied/);
  });

  await t.test('admin view: metrics, full claims with cost, captain names',async()=>{
   await as('admin');const a=await one('select admin_marketer_programme()');
   assert.equal(a.club_schema,1);
   const claim=a.claims.find(c=>c.claim_id===id(90));assert.equal(Number(claim.company_cost),9000);assert.equal(claim.captain,'Sami');
   assert.ok(Number(a.metrics.cost)>=9000+5000+700);assert.ok(Number(a.metrics.redeemed)>=50+40+60);assert.ok(Number(a.metrics.earned)>0);
   assert.ok(a.campaigns.length>=6);assert.ok(a.collections.some(c=>c.id===collection));
  });

  await t.test('integration: the real server output drives the marketer and captain app code correctly',async()=>{
   const club=await import('../apps/marketer/src/live/storefront/club.ts');
   const captainClub=await import('../apps/captain/src/domain/club.ts');
   for(const role of ['Mira','Rana','Huda']){
    const p=await programme(role);
    for(const key of ['available','debt','expiring','rewards','goals','lots','claims','tiers','preferences','favourites','level_points','expected','reserved'])
     assert.ok(key in p,role+' programme has '+key);
    assert.equal(club.clubRewards(p,'all').length,p.rewards.length);
    for(const r of club.clubRewards(p,'available'))assert.ok(r.quantity>0&&r.points<=p.available,role+' available filter');
    for(const r of p.rewards){assert.equal(typeof r.points,'number');assert.equal(typeof r.quantity,'number');assert.equal('company_cost' in r,false);}
    const level=club.clubLevel(p);assert.ok(level.current&&level.current.threshold<=p.level_points);assert.ok(level.progress>=0&&level.progress<=1);
    for(const c of p.claims){assert.ok(c.stage in club.rewardStages,role+' claim stage '+c.stage);assert.ok(['pending','fulfilled','rejected'].includes(c.state));}
    for(const g of p.goals){assert.equal(typeof g.progress,'number');assert.equal(typeof g.eligible,'boolean');if(g.prize)assert.equal('company_cost' in g.prize,false);}
    if(p.target)assert.equal(typeof club.rewardProgress(p.available,p.target),'number');
   }
   const mira=await programme('Mira');
   assert.ok(club.clubRewards(mira,'favourites').some(r=>r.id===id(61)));assert.ok(club.clubRewards(mira,'cash').some(r=>r.id===id(70)));
   // The app's recipient check and the server's agree.
   await raw("insert into marketer_rewards(id,name,kind,points,quantity,active) values($1,'Probe','gift',1,20,true)",[id(150)]);
   let probe=0;
   for(const [name,phone,address,ok] of [['Mira','0933000000','Damascus street 10',true],['M','0933000000','Damascus street 10',false],['Mira','0933','Damascus street 10',false],['Mira','+963933000000','Damascus street 10',true],['Mira','0933000000','abc',false]]){
    assert.equal(club.validRecipient(name,phone,address),ok);
    await as('Mira');const attempt=db.query('select marketer_club_redeem($1,$2,1,$3::jsonb)',[id(210+probe++),id(150),JSON.stringify({name,phone,address})]).then(()=>true,e=>!/راجعي اسم المستلمة/.test(e.message));
    assert.equal(await attempt,ok,'server agrees for '+phone+' / '+address);
   }
   await as('cap1');for(const task of await one('select captain_club_rewards()'))assert.ok(task.stage in captainClub.clubStages,'captain stage '+task.stage);
  });

  await t.test('access control: anonymous, marketers, captains and private tables',async()=>{
   await anon();
   for(const q of ['select marketer_programme()','select admin_marketer_programme()','select captain_club_rewards()',"select marketer_club_preference('garden',null,'show')"])
    await assert.rejects(db.query(q),/permission denied/,q);
   await as('Mira');
   await assert.rejects(one('select admin_marketer_programme()'),/غير مسموح/);
   await assert.rejects(one("select club_reward_action($1,0,'prepare',$2,'')",[id(122),id(2)]),/غير مسموح/);
   await assert.rejects(one('select admin_marketer_reward_decision($1,true,$2)',[id(122),'x']),/غير مسموح/);
   await assert.rejects(one('select captain_club_rewards()'),/غير مسموح/);
   for(const table of ['marketer_reward_fulfilment','marketer_reward_claims','marketer_club_preferences','marketer_club_goal_awards'])
    await assert.rejects(one(`select count(*) from naturecare_private.${table}`),/permission denied/,table);
   await assert.rejects(one("insert into marketer_rewards(name,kind,points,quantity) values('x','gift',1,1) returning id"),/row-level security|permission denied/);
   await as('cap1');await assert.rejects(one('select marketer_programme()'),/عضوية/);
   await assert.rejects(one("select club_reward_action($1,0,'cancel',null,'')",[id(122)]),/ليس معك/);
  });

  await t.test('restore repair: missing membership, product, warehouse and collection never abort the restore',async()=>{
   await raw("insert into marketer_rewards(id,name,kind,points,product_id,quantity,active) values($1,'Musk sample','product',1,$2,5,true)",[id(131),id(7)]);
   await as('Huda');await legacyClaim('select marketer_club_redeem($1,$2,1,$3::jsonb)',[id(130),id(131),JSON.stringify({...recipient,name:'Huda'})]);
   await as('admin');await one("select club_reward_action($1,0,'prepare',$2,'')",[id(130),id(2)]);
   await raw("set session_replication_role='replica'");
   await raw('insert into naturecare_private.marketer_club_preferences(member_id) values($1)',[id(140)]);
   await raw('insert into naturecare_private.marketer_club_notice_keys values($1,$2)',[id(140),'expiry:x']);
   await raw("insert into products(id,name,price,cost) values($1,'Temp',10,5)",[id(141)]);
   await raw("insert into marketer_rewards(id,name,kind,points,product_id,quantity,active) values($1,'Temp gift','product',5,$2,1,true)",[id(142),id(141)]);
   await raw("insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,product_id) values($1,'Temp goal','x',1,now(),now()+interval '1 day',true,$2)",[id(143),id(141)]);
   await raw('delete from products where id=$1',[id(141)]);
   await raw('delete from warehouses where id=$1',[id(5)]);
   await raw('update naturecare_private.marketer_reward_fulfilment set warehouse_id=$2 where claim_id=$1',[id(130),id(5)]);
   await raw('select naturecare_private.club_restore_repair()');
   await raw("set session_replication_role='origin'");
   assert.equal(await count('select count(*) n from naturecare_private.marketer_club_preferences where member_id=$1',[id(140)]),0);
   assert.equal(await count('select count(*) n from naturecare_private.marketer_club_notice_keys where member_id=$1',[id(140)]),0);
   const reward=(await raw('select kind,product_id,active from marketer_rewards where id=$1',[id(142)]))[0];
   assert.deepEqual([reward.kind,reward.product_id,reward.active],['gift',null,false]);
   const goal=(await raw('select product_id,active from marketer_sales_goals where id=$1',[id(143)]))[0];
   assert.deepEqual([goal.product_id,goal.active],[null,false],'never widened silently');
   const f=await fulfilment(id(130));assert.deepEqual([f.stage,f.warehouse_id,f.captain_id],['pending',null,null]);
   assert.equal(await held(id(130)),0);
   await raw('select naturecare_private.club_rebuild_reservations()');
  });
 }finally{await db.close();}
});
