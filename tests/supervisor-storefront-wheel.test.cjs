// One funded wheel for both apps. The same RPCs cover a real supervisor, a member
// of her own team and a second supervisor, including the financial side effects.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {company,id}=require('./goals-fixture.cjs');
const {seedAccount,userId}=require('./database-fixture.cjs');

test('supervisor storefront | wheel and rewards against the full migration chain',async t=>{
 const db=new (await import('@electric-sql/pglite')).PGlite();
 t.after(()=>db.close());
 const previous='sfwheel-existing@test',active=id(14001);
 const c=await company('sfwheel',db,{availability:true,beforeMigration:async file=>{
  if(!file.endsWith('_supervisor_wheel_participation.sql'))return;
  // Seed the previous release before applying the new participation migration.
  await seedAccount(db,previous);
  await db.query(`insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone)
    values($1,$2,$3,'supervisor','ليلى المشرفة','0911000089')`,[userId(previous),id(14002),userId('sfwheel-admin@test')]);
  await db.query(`insert into naturecare_private.reward_wheel_campaigns(id,creation_request,creation_config,created_by,
    title,starts_at,ends_at,condition,threshold,spins_per_member,cash_budget,state,activated_at)
    values($1,$2,'{}',$3,'الحملة السارية',now()-interval '2 days',now()+interval '3 days','orders',1,1,0,'active',now())`,
    [active,id(14003),userId('sfwheel-admin@test')]);
  await db.query(`insert into naturecare_private.reward_wheel_prizes(campaign_id,position,kind,label,value,quantity,remaining,points_days)
    values($1,1,'points','جائزة سارية',12,2,2,5)`,[active]);
 }});
 c.emails.previous=previous;
 const {call,raw,count,who}=c;
 let seq=14400;
 const key=()=>id(seq++),when=h=>new Date(Date.now()+h*3600000).toISOString();
 const sup=who('sup').uid;
 const buyer={name:'Adel',phone:'0933111111',address:'Mazza street 1'};
 const basket=[{product_id:id(1),qty:1,profit:3}];
 const quote=(items,role='sup')=>call(role,'select supervisor_quote_sale($1,$2,$3,$4)',
  [c.province,c.area,JSON.stringify(items),'{}']);
 const submit=(items,q,k=key(),role='sup')=>call(role,'select supervisor_submit_sale($1,$2,$3,$4,$5,$6,$7)',
  [k,q.revision,c.province,c.area,JSON.stringify(buyer),JSON.stringify(items),'{}']);
 const sell=async(items=basket)=>{
  const o=await submit(items,await quote(items));
  await c.deliver(o);
  return o;
 };
 const peek=(role='sup')=>call(role,'select marketer_wheel_summary()');
 const open=(role='sup')=>call(role,'select marketer_reward_wheel()');
 const spin=(state,role='sup')=>call(role,'select marketer_spin_reward_wheel($1,$2)',[state.campaign,state.next_request]);
 const board=(campaign,role='sup')=>call(role,'select marketer_wheel_leaderboard($1,0)',[campaign]);
 const vouchers=(role='sup')=>call(role,'select marketer_reward_vouchers()');
 const points={kind:'points',value:30,label:'ثلاثون نقطة',quantity:1,points_days:13,unit_cost:10};
 const begin=async(sub,extra={})=>{
  const config={operation:key(),title:'قرص العناية',starts_at:when(-24),ends_at:when(144),condition:'orders',
   threshold:1,spins_per_member:1,prizes:[points],...extra};
  const campaign=await call('admin','select admin_reward_wheel_create($1)',[JSON.stringify(config)]);
  await call('admin',"select admin_reward_wheel_set_state($1,'active')",[campaign]);
  sub.after(()=>call('admin',"select admin_reward_wheel_set_state($1,'closed')",[campaign]));
  return campaign;
 };
 const award=async(sub,prize)=>{
  await begin(sub,{prizes:[prize]});await sell();
  const result=await spin(await open());
  assert.equal(result.draw.kind,prize.kind);
  return result.draw.id;
 };
 await c.marketer('Mira',key(),key(),'Mira','0900000401',c.teams.A,'sup');
 await raw('insert into subscription_owners(user_id) values($1)',[who('admin').uid]);
 await raw('update commerce_settings set personal_orders_enabled=true where id');
 await t.test('a pre-existing account automatically shares an already funded campaign with a new supervisor',async sub=>{
  sub.after(()=>call('admin',"select admin_reward_wheel_set_state($1,'closed')",[active]));
  await assert.rejects(open('previous'),{code:'42501'},'no active team yet');
  await c.as('admin');
  await c.save('team',null,{name:'Previous team',join_code:'PREVIOUS2026',supervisor_email:previous,default_margin:10});
  assert.equal((await peek('previous')).campaign,active);
  assert.equal((await peek()).campaign,active);
  const oid=await submit(basket,await quote(basket,'previous'),key(),'previous');
  await c.deliver(oid);
  const existing=await open('previous');
  assert.equal(existing.spins,1);
  assert.equal((await spin(existing,'previous')).draw.value,12);
  assert.equal((await peek()).spins,0);
  assert.equal(await count('select count(*) n from marketer_memberships where auth_user_id=$1',[userId(previous)]),0);
 });
 await t.test('permission requires an active staff account and assignment, independent of name visibility',async()=>{
  for(const role of ['cap1','manager','deputy','admin'])await assert.rejects(open(role),{code:'42501'});
  assert.equal((await peek()).campaign,null);
  await assert.rejects(call('sup','select * from naturecare_private.supervisor_wheel_accounts'),/permission denied/);
  assert.equal(await count('select count(*) n from marketer_memberships where auth_user_id=$1',[sup]),0);
  assert.equal(await call('sup','select marketer_wheel_visibility(false)'),false);
  assert.equal((await peek()).share_first_name,false);
  assert.equal((await peek('Mira')).share_first_name,true);
  assert.equal((await peek('supB')).share_first_name,true);
 });

 await t.test('only her personal retained sales qualify, reminders never reserve, and one prize cannot be paid twice',async sub=>{
  const predates=await submit(basket,await quote(basket));
  const campaign=await begin(sub,{bloom:{max_spins:1,grace_days:1,budget:10}});
  await c.deliver(predates);
  await c.sell('Mira',key());
  assert.deepEqual([(await peek()).progress,(await peek('Mira')).progress],[0,1]);
  const original=await sell();
  const tick=async hour=>(await raw(`select naturecare_private.wheel_reminder_tick(
    (date_trunc('day',now() at time zone 'Asia/Damascus')+make_interval(days=>1,hours=>$1)) at time zone 'Asia/Damascus') n`,[hour]))[0].n;
  assert.equal(await tick(8),0);
  assert.equal(await tick(12),2);
  assert.equal(await tick(14),0);
  assert.equal(await count('select count(*) n from naturecare_private.supervisor_wheel_reminders where user_id=$1',[sup]),1);
  assert.equal(await count('select count(*) n from naturecare_private.reward_wheel_grants where campaign_id=$1',[campaign]),0);
  const grant=await open();
  assert.equal(grant.spins,1);
  assert.equal((await open('Mira')).spins,0,'one shared pool');
  assert.equal((await spin(grant,'supB')).draw,null);
  await c.giveBack(original);
  assert.equal((await spin(grant)).draw,null,'a full return suspends the turn');
  await sell();
  const before=await call('sup','select supervisor_points()');
  const result=await spin(grant);
  assert.equal(result.draw.kind,'points');
  assert.deepEqual((await spin(grant)).draw,result.draw);
  assert.equal((await call('sup','select supervisor_points()')).available,before.available+30);
  const [lot]=await raw("select user_id,points,expires_at=earned_at+interval '13 days' expiry from naturecare_private.supervisor_bonus_lots where kind='wheel' and ref_id=$1",[result.draw.id]);
  assert.deepEqual([lot.user_id,Number(lot.points),lot.expiry],[sup,30,true]);
  const hidden=await board(campaign,'Mira');
  assert.deepEqual([hidden.rows[0].name,hidden.rows[0].paid,hidden.me],[null,1,null]);
  assert.ok(!JSON.stringify(hidden).includes(sup));
  await call('sup','select marketer_wheel_visibility(true)');
  assert.equal((await board(campaign)).me.name,'هدى');
  assert.equal((await board(campaign,'Mira')).rows[0].name,'هدى');
 });

 await t.test('a team goal cannot credit a supervisor for members’ orders',async sub=>{
  const goal=key();
  await raw(`insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric,team_id)
    values($1,'هدف الفريق','جائزة',2,$2,$3,true,'team_orders',$4)`,[goal,when(-2),when(2),c.teams.A]);
  await begin(sub,{condition:'goal',goal_id:goal});
  await c.sell('Mira',key());await c.sell('Mira',key());
  assert.equal((await peek()).progress,0);
  assert.equal((await peek('Mira')).progress,1);
  await sell();
  assert.equal((await peek()).progress,0);
  await sell();
  assert.equal((await peek()).progress,1);
 });

 await t.test('the guaranteed choice, its cash balance and the receipt are bound to her account',async sub=>{
  const cash={kind:'cash',role:'choice',label:'رصيد مالي',quantity:1,value:100,unit_cost:100};
  const other={...points,role:'choice',label:'جائزة نقاط',value:40};
  const campaign=await begin(sub,{bloom:{max_spins:2,guarantee_at:2,grace_days:1,budget:110},
    cash_budget:100,prizes:[points,cash,other]});
  await sell();await sell();
  const first=await spin(await open()),second=await spin(first);
  assert.ok(second.draw.choice_pending);
  const selected=second.pending_choice.options.find(p=>p.kind==='cash');
  const choose=(role,option=selected.id)=>call(role,'select marketer_wheel_choose($1,$2)',[second.draw.id,option]);
  for(const role of ['supB','Mira'])await assert.rejects(choose(role),{code:'42501'});
  const before=await c.balance('sup');
  const win=await choose('sup');
  assert.equal(win.draw.kind,'cash');
  assert.deepEqual((await choose('sup')).draw,win.draw);
  assert.equal(await c.balance('sup'),before+100);
  await assert.rejects(choose('sup',second.pending_choice.options.find(p=>p.kind==='points').id),/هدية أخرى/);
  assert.equal((await board(campaign)).me.paid,2);
 });

 const credit={kind:'invoice_percent',value:10,label:'خصم فاتورة',quantity:1,
   terms:{valid_days:10,channels:['customer','personal'],max_invoice:200}};
 await t.test('a single voucher works with both previews but can be redeemed only by its owner, once',async sub=>{
  const v=await award(sub,credit),cart=[...basket,{reward_voucher:v}];
  assert.ok((await vouchers()).some(x=>x.id===v&&x.state==='active'));
  for(const role of ['Mira','supB'])assert.deepEqual(await vouchers(role),[]);
  const advice=(role,channel,items,area)=>call(role,'select marketer_reward_advice($1,$2,$3,$4,$5,$6)',
    [channel,JSON.stringify(items),area,c.province,null,v]);
  assert.equal((await advice('sup','customer',basket,null)).status,'provisional');
  assert.equal((await advice('sup','customer',basket,c.area)).status,'ready');
  assert.equal((await advice('sup','personal',[{product_id:id(1),qty:1}],c.area)).status,'ready');
  assert.equal((await advice('Mira','customer',basket,c.area)).status,'unavailable');
  await assert.rejects(quote(cart,'supB'),/القسيمة لا تتبع/);
  await assert.rejects(call('Mira','select commerce_quote_order($1,$2,$3)',[c.province,c.area,JSON.stringify(cart)]),/القسيمة لا تتبع/);
  const q=await quote(cart);
  assert.deepEqual([q.discount,q.total],[10,100]);
  const req=key(),order=await submit(cart,q,req);
  assert.equal(await submit(cart,q,req),order);
  await assert.rejects(quote(cart),/استُخدمت/);
  assert.equal((await vouchers()).find(x=>x.id===v).order_id,order);
  assert.equal(await count('select count(*) n from stock_reservations where reward_order_id=$1',[order]),1);
 });

 await t.test('a personal balance order redeems her voucher without a markup or another turn',async sub=>{
  const v=await award(sub,credit);
  const items=JSON.stringify([{product_id:id(1),qty:1},{reward_voucher:v}]);
  const q=await call('sup','select personal_order_quote($1,$2,$3)',[c.teams.A,c.area,items]);
  assert.equal(q.total,97);
  const oid=await call('sup','select personal_order_submit($1,$2,$3,$4,$5,$6)',[key(),q.revision,c.teams.A,c.area,JSON.stringify(buyer),items]);
  assert.equal((await vouchers()).find(x=>x.id===v).order_id,oid);
  await c.deliver(oid);
  assert.equal((await peek()).progress,1);
 });

 const stock={kind:'product_delivery',label:'هدية زيت',value:1,quantity:1,terms:{
  valid_days:10,channels:['personal'],units:2,provinces:[c.province],product_id:id(4),wheel_stock:true,sale_profit:8}};
 await t.test('wheel stock sold at the admin price adds the company bonus only when delivered',async sub=>{
  const v=await award(sub,stock);
  const items=[{product_id:id(4),qty:2,profit:2},{reward_voucher:v+':sale'}];
  const q=await quote(items);
  assert.deepEqual([q.total,q.reward_voucher.wheel_use],[111,'sale']);
  const before=await c.balance('sup');
  const oid=await submit(items,q);
  assert.equal(await c.balance('sup'),before);
  await c.deliver(oid);
  assert.equal(await c.balance('sup'),before+20);
  await assert.rejects(quote(items),/استُخدم/);
  const ctx=await call('admin','select order_return_context($1)',[oid]);
  await call('admin','select order_return_submit($1,$2,$3,$4,$5,$6)',
   [key(),oid,ctx.revision,JSON.stringify([{item_id:ctx.items[0].item_id,qty:1}]),'إرجاع قطعة من المنتج',true]);
  assert.equal(await c.balance('sup'),before+10);
 });

 await t.test('a free product claim is separate from sales, private and safe to retry',async sub=>{
  const v=await award(sub,stock);
  const claim=role=>call(role,'select marketer_reward_product_claim($1,$2)',
   [v,JSON.stringify({...buyer,province_id:c.province,area_id:c.area})]);
  for(const role of ['Mira','supB'])await assert.rejects(claim(role),/غير صالحة لحسابك/);
  const receipt=await claim('sup');
  assert.deepEqual(await claim('sup'),receipt);
  assert.equal(await count('select count(*) n from naturecare_private.marketer_reward_claims where wheel_voucher_id=$1 and member_id is null and leader_auth_id=$2',[v,sup]),1);
  await assert.rejects(quote([...basket,{reward_voucher:v+':gift'}]),/استُخدم/);
  await raw('update sales_teams set active=false where id=$1',[c.teams.A]);
  await assert.rejects(open(),{code:'42501'});
  await assert.rejects(vouchers(),{code:'42501'});
 });
});
