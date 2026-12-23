// The faster reads of 20261224010000_scale_reads.sql give the very answers of the definitions they replace: the captain's
// and console's working list, the captains' balances, the console's order directory and its export. The old definitions
// are copied under other names just before the migration runs, and both are asked the same questions about the same orders.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

const MIGRATION=/_scale_reads\.sql$/;
const keepOld=`do $keep$ begin
  execute 'create view public.old_captain_balances with (security_invoker=true) as '||pg_get_viewdef('public.captain_balances'::regclass);
  execute 'grant select on public.old_captain_balances to authenticated';
  execute replace(pg_get_functiondef('public.working_orders(integer,uuid)'::regprocedure),'public.working_orders','public.old_working_orders');
  execute replace(pg_get_functiondef('public.admin_order_directory(jsonb,integer,integer)'::regprocedure),'public.admin_order_directory','public.old_admin_order_directory');
  execute replace(pg_get_functiondef('naturecare_private.admin_order_export_before_team_deputy(jsonb,integer)'::regprocedure),
    'naturecare_private.admin_order_export_before_team_deputy','public.old_admin_order_export');
end $keep$`;

test('the faster order reads answer exactly as the ones they replace',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'sr-admin@test',cap1:'sr-cap1@test',cap2:'sr-cap2@test',supervisor:'sr-sup@test',manager:'sr-manager@test',deputy:'sr-deputy@test'};
 const as=async role=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails[role])]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 try{
  let kept=false;
  await bootstrap(db,{beforeMigration:async file=>{if(MIGRATION.test(file)){await db.exec(keepOld);kept=true;}}});
  assert.ok(kept,'the migration that makes the reads faster is in the chain');
  for(const e of Object.values(emails))await seedAccount(db,e);
  // Rows written as they are (no triggers): every status, source, channel, day and note the filters tell apart.
  await db.exec(`set session_replication_role=replica;
   insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost) values('${id(1)}','Rose',100,40),('${id(2)}','Oil',50,20);
   insert into warehouses(id,name) values('${id(11)}','W1'),('${id(12)}','W2');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
    ('${id(21)}','Sami','0944000001','${emails.cap1}','${id(11)}','${userId(emails.cap1)}',5),
    ('${id(22)}','Nour','0944000002','${emails.cap2}','${id(12)}','${userId(emails.cap2)}',5),('${id(23)}','Idle','0944000003',null,null,null,5);
   insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin,manager_id,deputy_id,team_no) overriding system value values
    ('${id(31)}','Team A','TEAMA2026','${userId(emails.supervisor)}',10,'${userId(emails.manager)}',null,701),
    ('${id(32)}','Team B','TEAMB2026',null,10,null,'${userId(emails.deputy)}',702);
   insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status) values
    ('${id(41)}','${id(941)}','${id(31)}','Mira One','0900000201','${id(51)}','approved'),
    ('${id(42)}','${id(942)}','${id(32)}','Rana Two','0900000202','${id(52)}','approved');
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values('${id(943)}','${id(944)}','${id(945)}','marketer','Wallet Buyer','0900000777');
   insert into orders(id,customer_name,customer_phone,customer_address,note,captain_note,captain_id,status,items_total,delivery_fee,total,list_total,owed_amount,
     created_at,delivered_at,status_at,membership_id,province_id,area_id,fulfillment_warehouse_id,order_source,cancelled_by,payment_method,payment_status,delivery_mode,
     wallet_refunded_total,fulfillment_type,shipping_company_id,shipping_stage,cod_amount,customer_account_id)
    select md5('sr'||n)::uuid, (array['Adel','basma','Ruba 50%','سلمى'])[1+n%4], (array['0933111111','0933222222','0944333'||lpad(n::text,3,'0')])[1+n%3],
     case when n%5=0 then null else 'Mazza street '||n end, case when n%6=0 then 'call first' when n%6=1 then '  ' end, case when n%7=0 then 'closed door' end,
     case n%4 when 0 then null when 3 then '${id(22)}'::uuid else '${id(21)}'::uuid end,
     (array['new','assigned','in_delivery','no_answer','closed','other','delivered','cancelled','returned','delivered','delivered'])[1+n%11],
     100+n,5,105+n,90+n,case when n%8=0 then 60+n end,
     now()-make_interval(hours=>n*5), case when (1+n%11) in (7,10,11) then now()-make_interval(hours=>n*5-3) end, case when n%9<>0 then now()-make_interval(hours=>n*4) end,
     case when n%5=4 then null when n%2=0 then '${id(41)}'::uuid else '${id(42)}'::uuid end,(array['${id(51)}','${id(52)}'])[1+n%2]::uuid,(array['${id(61)}','${id(62)}','${id(63)}'])[1+n%3]::uuid,
     case when n%3=0 then '${id(11)}'::uuid end,(array['operations','marketer_app','personal_wallet','captain_sale','marketer_app'])[1+n%5],
     case when (1+n%11)=8 then (array['admin','captain','marketer'])[1+n%3] end,(array['cash','shamcash_cod','shamcash_prepaid'])[1+n%3],(array['due','awaiting','paid'])[1+n%3],
     (array['street','door'])[1+n%2],case when n%5=2 then n%40 else 0 end,case when n%10=9 then 'shipping' else 'delivery' end,
     case when n%10=9 then '${id(71)}'::uuid end,case when n%10=9 then 'in_transit' end,case when n%10=9 then 100+n end,null
    from generate_series(1,220) n;
   insert into order_items(order_id,product_id,qty,unit_price,list_price,offer,wallet_returned_qty)
    select md5('sr'||n)::uuid,case when k=1 then '${id(1)}'::uuid else '${id(2)}'::uuid end,k,50,45,
     case when n%12=0 then '{"id":"x","kind":"discount","regular_admin_price":9,"admin_price":8}'::jsonb end,case when n%5=2 then 1 else 0 end
    from generate_series(1,220) n cross join generate_series(1,2) k where k=1 or n%4<>0;
   insert into naturecare_private.personal_orders(order_id,buyer_id,buyer_role,team_id,amount)
    select md5('sr'||n)::uuid,'${id(943)}','marketer',case when n%2=0 then '${id(31)}'::uuid else '${id(32)}'::uuid end,10 from generate_series(1,220) n where n%5=2;
   insert into price_requests(order_id,captain_id,reason,old_total,new_total,status) select md5('sr'||n)::uuid,'${id(21)}','r',1,2,case when n%3=0 then 'approved' else 'pending' end from generate_series(1,60,7) n;
   insert into naturecare_private.order_followups(order_id,captain_id,kind,status,due_at,deliver_from,deliver_to) select md5('sr'||n)::uuid,'${id(21)}',case when n%2=0 then 'postpone' else 'call' end,
     case when n%5=0 then 'done' else 'open' end,now(),now(),now()+interval '1 day' from generate_series(1,90,3) n;
   insert into captain_payments(captain_id,amount,kind,note,wallet_order_id) values('${id(21)}',30,'payment','p',null),('${id(21)}',4,'wallet_fee','w',md5('sr7')::uuid),('${id(22)}',11,'payment','p',null);
   set session_replication_role=origin;`);

  await t.test('the working list: the console and each captain, at every length',async()=>{
   for(const role of ['admin','cap1','cap2'])for(const [limit,captain] of [[0,null],[7,null],[300,null],[null,id(21)],[1,id(21)],[7,id(22)]]){
    await as(role);
    const now=await one('select working_orders($1,$2)',[limit,captain]);
    assert.deepEqual(now,await one('select old_working_orders($1,$2)',[limit,captain]),`${role} ${limit} ${captain}`);
    if(role==='admin'&&limit===300)assert.ok(now.length>40);
   }
  });
  await t.test('the balances, to the last figure',async()=>{
   for(const role of ['admin','cap1','cap2']){
    await as(role);const read=async v=>(await db.query(`select * from ${v} order by captain_id`)).rows;
    const now=await read('captain_balances');assert.deepEqual(now,await read('old_captain_balances'));
    assert.equal(now.length,role==='admin'?3:1);assert.ok(now.some(x=>Number(x.delivered_count)>10));
   }
  });
  const day=n=>new Date(Date.now()-n*864e5).toISOString().slice(0,10);
  const filters=[{},{statuses:[]},...['new','assigned','delivered','waiting','followup','pricing','moving','postponed','ended'].map(s=>({statuses:[s]})),
   {statuses:['moving','postponed']},{statuses:['waiting','delivered','pricing']},{statuses:[null]},{statuses:['unknown']},{statuses:'new'},
   {search:'1'},{search:'14'},{search:'0933111'},{search:'0944333007'},{search:'BAS'},{search:'50%'},{search:'سلم'},{search:'street 12'},{search:'  '},
   {from:day(10)},{to:day(10)},{from:day(20),to:day(5)},{from:day(3),to:day(3)},{delivered_from:day(15)},{delivered_to:day(15)},{delivered_from:day(12),delivered_to:day(4),statuses:['delivered']},
   {source:'marketer_app'},{source:'direct'},{source:'personal_wallet'},{province:id(51)},{area:id(62)},{captain:id(21)},{captain:'none'},{warehouse:id(11)},{warehouse:id(12)},
   {product:id(2)},{member:id(41)},{team:'701'},{team:' teamb2026 '},{supervisor:userId(emails.supervisor)},{manager:userId(emails.manager)},{deputy:userId(emails.deputy)},
   {marketer:'rana'},{marketer:'0900000201'},{marketer:'wallet'},{team:'701',source:'direct'},{team:'702',source:'personal_wallet',marketer:'buyer'},{team:'999'},
   {min_total:'150'},{max_total:'180.5'},{min_total:'150',max_total:'200'},{note:'admin'},{note:'captain'},{note:'any'},{note:'none'},{cancelled_by:'captain'},
   {payment_method:'shamcash_cod'},{payment_status:'paid'},{delivery_mode:'door'},{channel:'seller'},{channel:'customer'},{channel:' '},{stale:true},{stale:false},{stale:'true'},
   {duplicate:true},{trusted:true},{duplicate:false,trusted:false},{duplicate:true,statuses:['delivered']},{trusted:true,captain:id(22),from:day(30)},
   {statuses:['new','no_answer'],captain:id(21),province:id(52),from:day(40),payment_method:'cash'},{search:'0933',statuses:['delivered'],source:'marketer_app',team:'701'}];
  await t.test('the directory: every filter alone and together, every order and page',async()=>{
   await as('admin');let filled=0;
   for(const f of filters){
    const q=JSON.stringify(f);
    const now=await one('select admin_order_directory($1::jsonb,6,0)',[q]);
    assert.deepEqual(now,await one('select old_admin_order_directory($1::jsonb,6,0)',[q]),q);
    if(now.total)filled++;
   }
   assert.ok(filled>55,`only ${filled} filters matched anything`);
   for(const sort of ['newest','oldest','total_desc','total_asc','updated',null])for(const [limit,offset] of [[9,0],[9,9],[7,90],[5,9999]]){
    const q=JSON.stringify({sort,statuses:['delivered','new','cancelled']});
    assert.deepEqual(await one('select admin_order_directory($1::jsonb,$2,$3)',[q,limit,offset]),await one('select old_admin_order_directory($1::jsonb,$2,$3)',[q,limit,offset]),`${sort} ${limit} ${offset}`);
   }
  });
  await t.test('the export: the same orders and lines',async()=>{
   await as('admin');
   for(const f of [{},{statuses:['delivered']},{team:'701'},{search:'0933',captain:id(21)},{duplicate:true}])for(const limit of [5000,10]){
    await db.exec('reset role');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(emails.admin)]);
    const now=await one('select naturecare_private.admin_order_export_before_team_deputy($1::jsonb,$2)',[JSON.stringify(f),limit]);
    assert.deepEqual(now,await one('select old_admin_order_export($1::jsonb,$2)',[JSON.stringify(f),limit]));
   }
  });
  await t.test('bad filters are refused as before, and nothing in a filter can become a query',async()=>{
   await as('admin');
   for(const f of [{captain:'x'},{from:'2026'},{min_total:'a'},{sort:'x'},{payment_method:'x'},{channel:'x'}])
    for(const fn of ['admin_order_directory','old_admin_order_directory'])await assert.rejects(one(`select ${fn}($1::jsonb)`,[JSON.stringify(f)]),JSON.stringify(f));
   const total=(await one("select admin_order_directory('{}'::jsonb)")).total;
   for(const evil of ["' or true --","'); drop table orders; --","\\' or 1=1 --","%L","$1"])for(const key of ['search','team','marketer','cancelled_by']){
    const now=await one('select admin_order_directory($1::jsonb)',[JSON.stringify({[key]:evil})]);assert.equal(now.total,0,`${key} ${evil}`);
    assert.equal((await one('select admin_order_directory($1::jsonb)',[JSON.stringify({statuses:[evil]})])).total,0);
   }
   assert.equal((await one("select admin_order_directory('{}'::jsonb)")).total,total);
   await as('cap1');await assert.rejects(one("select admin_order_directory('{}'::jsonb)"),/الإدارة/);
   await assert.rejects(one("select naturecare_private.order_filter_sql('{}'::jsonb)"),/permission denied/);
  });
  await t.test('the common filters no longer call the row-by-row rule',async()=>{
   await db.exec('reset role');
   const sql=async f=>one('select naturecare_private.order_filter_sql($1::jsonb)',[JSON.stringify(f)]);
   for(const f of filters.filter(f=>!Object.keys(f).some(k=>['team','supervisor','manager','deputy','marketer','duplicate','trusted'].includes(k))))
    assert.doesNotMatch(await sql(f),/order_matches/,JSON.stringify(f));
   assert.match(await sql({team:'701'}),/order_matches/);assert.match(await sql({trusted:true}),/order_matches/);
  });
 }finally{await db.close();}
});
