const assert=require('node:assert/strict');
const {test}=require('node:test');
const {company,id}=require('./goals-fixture.cjs');
const {seedSession}=require('./database-fixture.cjs');

test('physical reward delivery routes, reserves stock and settles its company-funded fee atomically',async(t)=>{
 const c=await company('rewarddelivery');const {raw,call,count}=c;
 try {
  await c.marketer('Mira',id(20),id(120),'Mira','0933111222',c.teams.A,'sup');
  await c.sell('Mira',id(300),4);
  await raw("insert into public.marketer_rewards(id,name,kind,points,product_id,quantity,active) values($1,'Rose prize','product',5,$2,8,true)",[id(400),id(1)]);
  const recipient={name:'ميرا',phone:'0933111222',address:'المزة شارع المدارس',province_id:c.province,area_id:c.area,note:'الاتصال قبل الوصول'};
  const redeem=(claim,r=recipient)=>call('Mira','select public.marketer_club_redeem($1,$2,5,$3::jsonb)',[claim,id(400),JSON.stringify(r)]);
  await t.test('private helpers, fee rows and routing data reject unauthorised callers',async()=>{
   const grants=(await raw("select has_function_privilege('anon','public.marketer_reward_delivery_context()','execute') anon_context,has_function_privilege('authenticated','naturecare_private.route_reward_delivery(uuid,jsonb)','execute') route,has_function_privilege('authenticated','naturecare_private.marketer_redeem_before_delivery(uuid,uuid,integer)','execute') legacy"))[0];assert.deepEqual(grants,{anon_context:false,route:false,legacy:false});
   await assert.rejects(call('Mira','select count(*) from naturecare_private.reward_delivery_payments'),/permission denied/);
   await assert.rejects(call('Mira',"select naturecare_private.plus_check_claim($1,5,'{}')",[id(402)]),{code:'42501'});
   await assert.rejects(call('cap1','select public.marketer_reward_delivery_context()'),/عضوية/);
  });
  await t.test('requires the delivery destination and refuses unrelated areas without spending points',async()=>{
   const before=await call('Mira','select public.marketer_programme()');
   await assert.rejects(call('Mira','select public.marketer_redeem($1,$2,5)',[id(401),id(400)]),/بيانات استلام/);
   await assert.rejects(redeem(id(401),{...recipient,area_id:undefined}),/المحافظة والمنطقة/);
   await assert.rejects(redeem(id(401),{...recipient,province_id:id(987)}),/غير متاحة/);
   assert.equal(await count('select count(*) n from naturecare_private.marketer_reward_claims where id=$1',[id(401)]),0);
   assert.equal(Number((await call('Mira','select public.marketer_programme()')).available),Number(before.available));
  });
  let claim;
  await t.test('creates one automatically assigned task, one stock hold and a fee snapshot',async()=>{
   const programme=await redeem(id(402));claim=programme.claims.find(x=>x.id===id(402));
   assert.equal(claim.stage,'with_captain');assert.equal(claim.area,'Mazza');assert.equal(claim.province,'Damascus');
   assert.equal(claim.recipient_note,recipient.note);assert.equal(Number(claim.delivery_fee),7);
   assert.equal('captain_id' in claim,false);assert.equal('warehouse_id' in claim,false);
   assert.equal(await count('select count(*) n from public.stock_reservations where club_claim_id=$1',[id(402)]),1);
   assert.deepEqual((await redeem(id(402))).claims.find(x=>x.id===id(402)),claim);
   await assert.rejects(redeem(id(402),{...recipient,note:'changed on retry'}),{code:'22023'});
   await assert.rejects(redeem(id(402),{...recipient,name:'أخرى'}),{code:'22023'});
   await assert.rejects(call('Mira','select marketer_club_redeem($1,$2,6,$3)',[id(402),id(400),recipient]),{code:'22023'});
   assert.equal(await count('select count(*) n from public.stock_reservations where club_claim_id=$1',[id(402)]),1);
   assert.equal(await count('select count(*) n from naturecare_private.reward_delivery_payments'),0);
   const tasks=await call('cap1','select public.captain_club_rewards()');assert.equal(tasks.find(x=>x.claim_id===id(402)).stage,'with_captain');
   await raw('update public.delivery_areas set delivery_fee=99 where id=$1',[c.area]);
  });
  await t.test('delivery pays the frozen wage once, zero collection; failure rolls the entire operation back',async()=>{
   const before=Number((await raw('select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)]))[0].qty);
   const balance=Number((await raw('select balance from public.captain_balances where captain_id=$1',[id(2)]))[0].balance);
   await c.db.exec(`reset role;create function public.reward_fee_fail() returns trigger language plpgsql as $$begin raise exception 'fixture failed fee';end$$;create trigger reward_fee_fail before insert on naturecare_private.reward_delivery_payments for each row execute function public.reward_fee_fail()`);
   await assert.rejects(call('cap1',"select public.club_reward_action($1,$2,'deliver')",[id(402),claim.revision]),/fixture failed fee/);
   assert.equal(Number((await raw('select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)]))[0].qty),before);
   assert.equal(await count('select count(*) n from public.stock_reservations where club_claim_id=$1',[id(402)]),1);
   await c.db.exec('reset role;drop trigger reward_fee_fail on naturecare_private.reward_delivery_payments;drop function public.reward_fee_fail()');
   const delivered=await call('cap1',"select public.club_reward_action($1,$2,'deliver')",[id(402),claim.revision]);assert.equal(delivered.stage,'fulfilled');
   await call('cap1',"select public.club_reward_action($1,$2,'deliver')",[id(402),claim.revision]);
   assert.equal(Number((await raw('select qty from stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)]))[0].qty),before-1);
   assert.equal(await count('select count(*) n from naturecare_private.reward_delivery_payments'),1);
   const e=(await raw("select amount,currency from naturecare_private.custody_entries where reward_claim_id=$1 and kind='reward_delivery_fee'",[id(402)]))[0];
   assert.equal(Number(e.amount),-7);assert.ok(e.currency);
   const statement=await call('admin',"select public.admin_financial_statement($1,'captain','custody')",[id(2)]);
   const movement=statement.rows.find(x=>x.kind==='reward_delivery_fee');
   assert.equal(movement.ref_id,id(402),'the unified financial statement links the reward receipt');
   assert.equal(movement.detail.reward_claim_id,id(402));
   assert.equal(Number(movement.balance_after)-Number(movement.before),-7);

   assert.equal(Number((await raw('select balance from public.captain_balances where captain_id=$1',[id(2)]))[0].balance),balance-7);
   assert.equal(Number((await raw('select fees_total from public.captain_balances where captain_id=$1',[id(2)]))[0].fees_total),14,'one sale with 7 delivery + 7 reward wage');
   const overview=await call('cap1','select public.captain_account_overview()');
   assert.equal(Number(overview.reward_delivery_fees),7);assert.equal(Number(overview.wages.delivery),14);
   const wages=await call('cap1',"select public.captain_issue_statement((now() at time zone 'Asia/Damascus')::date,(now() at time zone 'Asia/Damascus')::date,'wages')");
   assert.equal(Number(wages.total_in),14);assert.equal(wages.rows.filter(x=>x.kind==='reward_delivery_fee').length,1);
   const round=(await raw("select naturecare_private.round_summary($1,now()-interval '1 day',now()+interval '1 day') x",[id(2)]))[0].x;
   assert.equal(Number(round.money.reward_delivery_fees),7);
   await raw('select naturecare_private.rebuild_custody()');
   assert.equal(await count("select count(*) n from naturecare_private.custody_entries where reward_claim_id=$1 and kind='reward_delivery_fee'",[id(402)]),1);
   assert.equal(Number((await raw('select balance from public.captain_balances where captain_id=$1',[id(2)]))[0].balance),balance-7);
  });
  await t.test('reward wage projections match trusted SQL and authorised readers without exposing another captain',async()=>{
   assert.equal(Number(await call('cap1','select public.captain_reward_delivery_fees($1)',[id(2)])),7);
   assert.equal(Number(await call('admin','select public.captain_reward_delivery_fees($1)',[id(2)])),7);
   assert.equal(Number(await call('Mira','select public.captain_reward_delivery_fees($1)',[id(2)])),0,'authenticated other user cannot read captain wages');
   const authorisedBalance=Number((await call('cap1','select public.captain_statement($1)',[id(2)])).balance.balance);
   await c.db.exec(`reset role;select set_config('request.jwt.claims','{}',false)`);
   const context=(await c.db.query("select session_user::text session_user,current_setting('role') role")).rows[0];
   assert.ok(['postgres','supabase_admin'].includes(context.session_user));assert.equal(context.role,'none');
   assert.equal(Number((await c.db.query('select public.captain_reward_delivery_fees($1) fee',[id(2)])).rows[0].fee),7);
   assert.equal(Number((await c.db.query('select balance from public.captain_balances where captain_id=$1',[id(2)])).rows[0].balance),authorisedBalance,'no-JWT trusted SQL reads the same due');
   await c.db.exec('set role authenticated');
   assert.equal(Number((await c.db.query('select public.captain_reward_delivery_fees($1) fee',[id(2)])).rows[0].fee),0,'trusted session_user does not bypass an authenticated role with missing uid');
   await c.db.exec('reset role;set role anon');
   await assert.rejects(c.db.query('select public.captain_reward_delivery_fees($1)',[id(2)]),/permission denied/);
   await c.db.exec('reset role;set role service_role');
   assert.equal(Number((await c.db.query('select public.captain_reward_delivery_fees($1) fee',[id(2)])).rows[0].fee),7,'actual service SQL role can project wages without a user JWT');
   await c.db.exec('reset role');
  });
  await t.test('a goal retry cannot route another member’s legacy pending claim',async()=>{
   await c.marketer('Rana',id(21),id(121),'Rana','0933111333',c.teams.A,'sup');
   await raw("insert into naturecare_private.marketer_reward_claims(id,member_id,reward_id,reward_name,kind,cost,state) values($1,$2,$3,'Legacy pending','product',0,'pending')",[id(420),c.members.Rana,id(400)]);
   await raw("insert into public.marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric,reward_id) values($1,'Four deliveries','Rose',1,now()-interval '1 day',now()+interval '1 day',true,'orders',$2)",[id(421),id(400)]);
   const awarded=await call('Mira','select public.marketer_claim_goal($1,$2,$3::jsonb)',[id(422),id(421),JSON.stringify(recipient)]);
   await assert.rejects(call('Mira','select marketer_club_redeem($1,$2,0,$3)',[id(422),id(400),recipient]),/مرجع استبدال/);
   const goalPrize=awarded.claims.find(x=>x.id===id(422));assert.equal(goalPrize.stage,'with_captain');assert.equal(Number(goalPrize.cost),0);assert.equal(Number(goalPrize.delivery_fee),99);
   assert.equal(await count('select count(*) n from public.stock_reservations where club_claim_id=$1',[id(422)]),1);
   await assert.rejects(call('Mira','select public.marketer_claim_goal($1,$2,$3::jsonb)',[id(420),id(421),JSON.stringify(recipient)]),/مرجع استبدال/);
   assert.equal((await raw('select stage from naturecare_private.marketer_reward_fulfilment where claim_id=$1',[id(420)]))[0].stage,'pending');
   await call('admin',"select public.club_reward_action($1,1,'returned',null,'أعيد المنتج إلى المستودع')",[id(422)]);
   assert.equal(await count('select count(*) n from naturecare_private.reward_delivery_payments'),1,'cancelled reward earns no wage');
  });
  await t.test('a cancelled delivery releases points and stock; a zero-fee delivery creates no payment',async()=>{
   const before=await call('Mira','select public.marketer_programme()');
   const physical=Number((await raw('select qty from public.stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)]))[0].qty);
   await redeem(id(430));
   await assert.rejects(call('admin',"select public.club_reward_action($1,1,'cancel',null,'إلغاء')",[id(430)]),/إثبات استلام/);
   await assert.rejects(call('Rana',"select public.club_reward_action($1,1,'deliver')",[id(430)]),/غير مسموح/);
   await call('admin',"select public.club_reward_action($1,1,'returned',null,'عاد المنتج إلى المستودع')",[id(430)]);
   await call('admin',"select public.club_reward_action($1,1,'returned',null,'عاد المنتج إلى المستودع')",[id(430)]);
   assert.equal(Number((await call('Mira','select public.marketer_programme()')).available),Number(before.available));
   assert.equal(await count('select count(*) n from public.stock_reservations where club_claim_id=$1',[id(430)]),0);
   assert.equal(Number((await raw('select qty from public.stock where warehouse_id=$1 and product_id=$2',[id(3),id(1)]))[0].qty),physical);
   await raw('update public.delivery_areas set delivery_fee=0 where id=$1',[c.area]);
   const zero=(await redeem(id(431))).claims.find(x=>x.id===id(431));
   await call('cap1',"select public.club_reward_action($1,$2,'deliver')",[id(431),zero.revision]);
   assert.equal(await count('select count(*) n from naturecare_private.reward_delivery_payments where claim_id=$1',[id(431)]),0);
   assert.equal(await count('select count(*) n from naturecare_private.custody_entries where reward_claim_id=$1',[id(431)]),0);
  });
  await t.test('stock and inactive captain failures roll back points, claim and reward quantity',async()=>{
   await raw('update public.stock set qty=0 where warehouse_id=$1 and product_id=$2',[id(3),id(1)]);
   await assert.rejects(redeem(id(403)),/غير متوفر/);
   assert.equal(await count('select count(*) n from naturecare_private.marketer_reward_claims where id=$1',[id(403)]),0);
   await raw('update public.stock set qty=20 where warehouse_id=$1 and product_id=$2',[id(3),id(1)]);
   await raw('update public.captains set active=false where id=$1',[id(2)]);
   await assert.rejects(redeem(id(403)),/كابتن فعال/);
   const context=await call('Mira','select public.marketer_reward_delivery_context()');assert.equal(context.areas.length,0);
  });
  await t.test('restoring an older destination snapshot preserves delivered and pending reward wages',async()=>{
   await raw('update public.captains set active=true where id=$1',[id(2)]);
   await seedSession(c.db,c.who('cap1').uid);
   await raw("insert into public.delivery_provinces(id,name) values($1,'Newer province')",[id(450)]);
   await raw("insert into public.delivery_areas(id,name,province_id,captain_id,delivery_fee) values($1,'Newer area',$2,$3,11)",[id(451),id(450),id(2)]);
   const destination={...recipient,province_id:id(450),area_id:id(451)};
   const paid=(await redeem(id(440),destination)).claims.find(x=>x.id===id(440));
   await call('cap1',"select public.club_reward_action($1,$2,'deliver')",[id(440),paid.revision]);
   const pending=(await redeem(id(441),destination)).claims.find(x=>x.id===id(441));
   await c.db.exec("reset role;select set_config('request.jwt.claims','{}',false)"); // A real restore reads the view without an end-user JWT.
   const before=Number((await raw('select balance from public.captain_balances where captain_id=$1',[id(2)]))[0].balance);
   const payments=await count('select count(*) n from naturecare_private.reward_delivery_payments');
   await c.db.exec("reset role;set session_replication_role='replica'");
   await raw('delete from public.delivery_areas where id=$1',[id(451)]);
   await raw('delete from public.delivery_provinces where id=$1',[id(450)]);
   await raw('select naturecare_private.club_restore_repair()');
   await c.db.exec("reset role;set session_replication_role='origin'");
   await raw('select naturecare_private.rebuild_custody()');
   await raw('select naturecare_private.club_rebuild_reservations()');
   const tasks=await call('cap1','select public.captain_club_rewards()');
   const stillPending=tasks.find(x=>x.claim_id===id(441));
   assert.equal(stillPending.stage,'with_captain');assert.equal(stillPending.revision,pending.revision);
   assert.equal(stillPending.address,recipient.address);assert.equal(Number(stillPending.delivery_fee),11);
   assert.equal(stillPending.area_id,null);assert.equal(stillPending.province_id,null);
   assert.equal(tasks.find(x=>x.claim_id===id(440)).stage,'fulfilled');
   assert.equal(await count('select count(*) n from naturecare_private.reward_delivery_payments'),payments);
   assert.equal(Number((await raw('select balance from public.captain_balances where captain_id=$1',[id(2)]))[0].balance),before);
   assert.equal(await count('select count(*) n from public.stock_reservations where club_claim_id=$1',[id(441)]),1);
   assert.equal(await count(`select count(*) n from naturecare_private.marketer_reward_fulfilment f where
    (f.area_id is not null and not exists(select 1 from public.delivery_areas a where a.id=f.area_id)) or
    (f.province_id is not null and not exists(select 1 from public.delivery_provinces p where p.id=f.province_id))`),0);
   await call('cap1',"select public.club_reward_action($1,$2,'deliver')",[id(441),pending.revision]);
   await call('cap1',"select public.club_reward_action($1,$2,'deliver')",[id(441),pending.revision]);
   assert.equal(await count('select count(*) n from naturecare_private.reward_delivery_payments'),payments+1);
   assert.equal(Number((await raw('select balance from public.captain_balances where captain_id=$1',[id(2)]))[0].balance),before-11);
   await raw('select naturecare_private.rebuild_custody()');
   assert.equal(await count("select count(*) n from naturecare_private.custody_entries where reward_claim_id=$1 and kind='reward_delivery_fee'",[id(441)]),1);
   assert.equal(Number((await raw('select balance from public.captain_balances where captain_id=$1',[id(2)]))[0].balance),before-11);
  });
 } finally {await c.db.close();}
});
