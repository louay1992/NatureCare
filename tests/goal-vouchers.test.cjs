// Goal vouchers and the goal simulation on the real migration chain: issue on delivery and on refresh, one voucher
// per goal and marketer, the winners cap and team scope, fixed and percent redemption credited once to the earnings
// ledger, every refusal (ownership, double use, expiry, wrong or foreign order, returns), audit, the simulation and
// access control.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('Goal vouchers and simulation',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'gv-admin@test',sup:'gv-sup@test',supB:'gv-supb@test',cap1:'gv-cap1@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const anon=async()=>{await db.exec("reset role;set role anon");await db.query("select set_config('request.jwt.claims','{\"role\":\"anon\"}',false)");};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const count=async(q,a)=>Number((await raw(q,a))[0].n);
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const programme=async role=>{await as(role);return one('select marketer_programme()');};
 const refresh=async role=>{await as(role);return one('select marketer_club_refresh()');};
 const voucherOf=(p,goal)=>p.vouchers.find(v=>v.goal_id===goal);
 const redeem=async(role,voucher,order=null)=>{await as(role);return one('select marketer_redeem_goal_voucher($1,$2)',[voucher,order]);};
 const credits=key=>count('select count(*) n from naturecare_private.ledger_entries where dedupe_key=$1',[key]);
 let province,area,teamA,teamB;
 const place=async(role,key,items)=>{
  await as(role);const list=JSON.stringify(items);
  const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,area,list]);
  return one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,province,area,JSON.stringify({name:'Adel',phone:'0933111111',address:'Mazza street 1'}),list]);
 };
 const deliver=async o=>{await as('cap1');await one('select set_order_status($1,$2,null)',[o,'in_delivery']);await one('select deliver_order($1,null)',[o]);};
 const sell=async(role,key,qty=1,product=id(1))=>{const o=await place(role,key,[{product_id:product,qty,profit:2}]);await deliver(o);return o;};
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
 const goal=(gid,title,extra={})=>raw(`insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric,team_id,product_id,voucher_kind,voucher_value,voucher_cap,voucher_days,max_winners)
   values($1,$2,'قسيمة',$3,now()+$4::interval,now()+$5::interval,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
  [gid,title,extra.target??2,extra.start||'-10 days',extra.end||'10 days',extra.active??true,extra.metric||'orders',extra.team||null,extra.product||null,
   pick(extra,'kind','fixed'),pick(extra,'value',5000),pick(extra,'cap',null),pick(extra,'days',10),extra.max??null]);
 function pick(o,key,fallback){return key in o?o[key]:fallback;}
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost,marketer_points) values('${id(1)}','Rose',100,40,5),('${id(4)}','Oil',50,20,10);
   insert into warehouses(id,name) values('${id(3)}','W1');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee,active) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0,true);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',500),('${id(3)}','${id(4)}',500);`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});
  const category=await save('category',null,{name:'Care'});await save('limits',null,{min:5,max:15});
  area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  teamA=await save('team',null,{name:'Team A',join_code:'GVA2026',supervisor_email:emails.sup,default_margin:10});
  teamB=await save('team',null,{name:'Team B',join_code:'GVB2026',supervisor_email:emails.supB,default_margin:10});
  for(const p of [id(1),id(4)])await save('product',p,{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  await db.exec(`reset role;update warehouses set province_id='${province}'`);
  const mira=await marketer('Mira',id(20),id(120),'Mira','0900000301',teamA,'sup');
  const rana=await marketer('Rana',id(21),id(121),'Rana','0900000302',teamA,'sup');
  const huda=await marketer('Huda',id(22),id(122),'Huda','0900000303',teamB,'supB');

  await t.test('shape: a voucher must be complete, a percent needs a cap and at most 100',async()=>{
   await assert.rejects(goal(id(90),'No days',{days:null}),/voucher_shape/);
   await assert.rejects(goal(id(90),'Percent without cap',{kind:'percent',value:10}),/voucher_shape/);
   await assert.rejects(goal(id(90),'Percent over 100',{kind:'percent',value:120,cap:10}),/voucher_shape/);
   await assert.rejects(goal(id(90),'Fixed with cap',{value:10,cap:10}),/voucher_shape/);
   await goal(id(90),'Plain goal',{kind:null,value:null,days:null});
  });

  await t.test('issue: on the delivery that reaches the goal, once per marketer, within team scope and the winners cap',async()=>{
   await goal(id(100),'Two orders',{target:2,value:5000});
   await goal(id(101),'Team B only',{target:1,team:teamB});
   await goal(id(102),'First winner only',{target:1,max:1,value:700});
   await goal(id(103),'Draft',{target:1,active:false});
   await goal(id(104),'Not started',{target:1,start:'1 day',end:'5 days'});
   await sell('Mira',id(50));
   let p=await programme('Mira');
   assert.equal(voucherOf(p,id(100)),undefined,'one order of two: not yet');
   assert.equal(voucherOf(p,id(102)).status,'active','the first winner of a capped goal');
   await sell('Rana',id(51));
   assert.equal(voucherOf(await programme('Rana'),id(102)),undefined,'the winners cap holds');
   await sell('Mira',id(52));
   p=await programme('Mira');const v=voucherOf(p,id(100));
   assert.ok(v,'issued on the delivery that reached the goal');assert.equal(v.status,'active');assert.equal(v.kind,'fixed');assert.equal(Number(v.value),5000);
   assert.match(v.code,/^NC-[0-9A-F]{4}-[0-9A-F]{4}$/);assert.equal('member_id' in v,false);
   assert.ok(Date.parse(v.expires_at)-Date.parse(v.issued_at)>=10*86400000-1000);
   assert.equal(voucherOf(p,id(101)),undefined,'another team goal never issues');
   assert.equal(voucherOf(p,id(103)),undefined,'a draft never issues');assert.equal(voucherOf(p,id(104)),undefined,'a future goal never issues');
   const g=p.goals.find(x=>x.id===id(100));assert.equal(g.voucher_kind,'fixed');assert.equal(Number(g.voucher_value),5000);
   await sell('Mira',id(53));
   assert.equal(await count('select count(*) n from naturecare_private.marketer_goal_vouchers where goal_id=$1 and member_id=$2',[id(100),mira]),1,'one voucher per goal');
   assert.equal(await count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title='حصلتِ على قسيمة'",[mira]),2);
   await sell('Huda',id(54));assert.ok(voucherOf(await programme('Huda'),id(101)),'its own team goal issues');
   assert.ok(await count("select count(*) n from commerce_audit_log where entity_kind='marketer_goal_vouchers' and action='INSERT'")>=3,'issue is audited');
  });

  await t.test('sweep: a goal published after the sales issues when the marketer opens her programme',async()=>{
   await goal(id(105),'Published late',{target:3,value:900});
   assert.equal(voucherOf(await programme('Mira'),id(105)),undefined,'reading alone never writes');
   assert.ok(voucherOf(await refresh('Mira'),id(105)),'refresh issues it');
   assert.equal(voucherOf(await refresh('Rana'),id(105)),undefined,'only marketers who reached it');
  });

  await t.test('redeem fixed: ownership, credited once, replay and double use refused, audited',async()=>{
   const v=voucherOf(await programme('Mira'),id(100));
   await assert.rejects(redeem('Rana',v.id),/القسيمة غير موجودة/,'another marketer cannot use it');
   await as('admin');await assert.rejects(one('select marketer_redeem_goal_voucher($1,null)',[v.id]),/عضوية/);
   const order=(await raw("select id from orders where membership_id=$1 and status='delivered' limit 1",[mira]))[0].id;
   await assert.rejects(redeem('Mira',v.id,order),/دون طلب/,'a fixed voucher takes no order');
   let p=await redeem('Mira',v.id);
   const used=voucherOf(p,id(100));assert.equal(used.status,'used');assert.equal(Number(used.amount),5000);assert.ok(used.used_at);
   assert.equal(await credits('goal-voucher:'+v.id),1);
   const entry=(await raw('select kind,amount,user_id,ref_id from naturecare_private.ledger_entries where dedupe_key=$1',['goal-voucher:'+v.id]))[0];
   assert.deepEqual([entry.kind,Number(entry.amount),entry.user_id,entry.ref_id],['admin_reward',5000,who('Mira').uid,v.id]);
   p=await redeem('Mira',v.id);assert.equal(voucherOf(p,id(100)).status,'used','a replay returns the programme');
   assert.equal(await credits('goal-voucher:'+v.id),1,'a replay never credits twice');
   await assert.rejects(redeem('Mira',v.id,order),/استُخدمت هذه القسيمة/,'double use refused');
   assert.ok(await count("select count(*) n from commerce_audit_log where entity_kind='marketer_goal_vouchers' and action='UPDATE' and entity_id=$1",[v.id])>=1,'redemption is audited');
   assert.equal(await count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title='استُخدمت قسيمتك'",[mira]),1);
  });

  await t.test('expiry: an expired voucher shows expired and cannot be used',async()=>{
   const v=voucherOf(await programme('Mira'),id(102));
   await raw("update naturecare_private.marketer_goal_vouchers set issued_at=now()-interval '20 days',expires_at=now()-interval '1 second' where id=$1",[v.id]);
   assert.equal(voucherOf(await programme('Mira'),id(102)).status,'expired');
   await assert.rejects(redeem('Mira',v.id),/انتهت صلاحية/);
   assert.equal(await credits('goal-voucher:'+v.id),0);
  });

  await t.test('redeem percent: only her own delivered order placed after the issue, capped, one voucher per order',async()=>{
   await goal(id(110),'Oil ten percent',{target:1,metric:'units',product:id(4),kind:'percent',value:10,cap:30,days:5});
   await goal(id(111),'Oil fifty percent',{target:1,metric:'units',product:id(4),kind:'percent',value:50,cap:1000000,days:5});
   const before=await sell('Mira',id(60),2,id(4));
   let p=await programme('Mira');const ten=voucherOf(p,id(110)),fifty=voucherOf(p,id(111));
   assert.ok(ten&&fifty);assert.equal(Number(ten.cap),30);
   assert.equal(p.voucher_orders.some(o=>o.id===before),false,'the order that earned it is not offered');
   await assert.rejects(redeem('Mira',ten.id),/اختاري الطلب/);
   await assert.rejects(redeem('Mira',ten.id,before),/أُنشئ بعد إصدارها/,'an order placed before the issue');
   const pending=await place('Mira',id(61),[{product_id:id(1),qty:3,profit:2}]);
   await assert.rejects(redeem('Mira',ten.id,pending),/طلب مسلَّم/,'an undelivered order');
   const foreign=await sell('Rana',id(62),1);
   await assert.rejects(redeem('Mira',ten.id,foreign),/الطلب غير متاح/,'another marketer order');
   await deliver(pending);
   p=await programme('Mira');const offered=p.voucher_orders.find(o=>o.id===pending);
   assert.ok(offered,'the delivered order is offered');
   const base=Number((await raw('select naturecare_private.goal_voucher_order_base($1) b',[pending]))[0].b);
   assert.equal(Number(offered.base),base);assert.ok(base>0);
   // The marketer app computes the same credit and offers the same orders from the real server output.
   const app=await import('../apps/marketer/src/live/storefront/vouchers.ts');
   assert.deepEqual(app.voucherOrders(ten,p.voucher_orders).map(o=>o.id).sort(),p.voucher_orders.map(o=>o.id).sort());
   const shown=app.voucherCredit(ten,offered);
   p=await redeem('Mira',ten.id,pending);
   const expected=Math.min(30,Math.round(base*10)/100);
   assert.equal(shown,expected,'the app shows what the server credits');
   for(const v of p.vouchers)assert.equal({soon:'active'}[app.voucherStatus(v)]??app.voucherStatus(v),v.status,'status '+v.code);
   assert.equal(Number(voucherOf(p,id(110)).amount),expected,'ten percent of the marketer price, capped');
   assert.equal(voucherOf(p,id(110)).order_id,pending);
   assert.equal(p.voucher_orders.some(o=>o.id===pending),false,'a used order is no longer offered');
   assert.equal(await credits('goal-voucher:'+ten.id),1);
   assert.equal(voucherOf(await redeem('Mira',ten.id,pending),id(110)).status,'used','replay with the same order');
   await assert.rejects(redeem('Mira',fifty.id,pending),/طُبّقت قسيمة أخرى/,'one voucher per order');
   const next=await sell('Mira',id(63),1);
   p=await redeem('Mira',fifty.id,next);
   const nextBase=Number((await raw('select naturecare_private.goal_voucher_order_base($1) b',[next]))[0].b);
   assert.equal(Number(voucherOf(p,id(111)).amount),Math.round(nextBase*50)/100);
  });

  await t.test('returns: a voucher whose goal is no longer reached cannot be used',async()=>{
   await goal(id(120),'Exactly two',{target:2,value:300,start:'0 seconds'});
   const o1=await sell('Huda',id(70)),o2=await sell('Huda',id(71));
   const v=voucherOf(await programme('Huda'),id(120));assert.ok(v);
   await as('admin');await one('select return_order($1,true,$2)',[o2,'مرتجع']);
   await assert.rejects(redeem('Huda',v.id),/تغيّر استحقاق القسيمة/);
   assert.equal(await credits('goal-voucher:'+v.id),0);
   assert.ok(o1);
  });

  await t.test('team goal: every eligible team member is issued on a teammate delivery',async()=>{
   await raw(`insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric,team_id,minimum_contribution,voucher_kind,voucher_value,voucher_days)
    values($1,'Team push','x',1,now(),now()+interval '1 day',true,'team_orders',$2,1,'fixed',100,3)`,[id(130),teamA]);
   await sell('Rana',id(72));
   assert.ok(voucherOf(await programme('Rana'),id(130)));
   assert.equal(voucherOf(await programme('Mira'),id(130)),undefined,'no own contribution in the period yet');
   await sell('Mira',id(73));assert.ok(voucherOf(await programme('Mira'),id(130)));
  });

  await t.test('simulation: audience, reached, winners cap, costs and distribution from recent history',async()=>{
   await as('admin');
   const draft={title:'Draft',metric:'orders',target:2,starts_at:new Date(Date.now()-86400000*3).toISOString(),ends_at:new Date(Date.now()+86400000*4).toISOString(),
    voucher_kind:'fixed',voucher_value:1000,voucher_days:7};
   let s=await one('select admin_goal_simulation($1::jsonb)',[JSON.stringify(draft)]);
   const delivered=async member=>count("select count(*) n from orders where membership_id=$1 and status='delivered' and delivered_at>=now()-interval '7 days'",[member]);
   const counts=[await delivered(mira),await delivered(rana),await delivered(huda)];
   const reached=counts.filter(n=>n>=2).length;
   assert.equal(s.audience,3);assert.equal(s.reached,reached);assert.equal(s.winners,reached);assert.equal(s.capped,false);
   assert.equal(Number(s.voucher_cost),1000*reached);assert.equal(Number(s.total_cost),1000*reached);
   assert.equal(s.distribution.reduce((a,b)=>a+b.count,0),3,'every marketer in one bucket');
   assert.deepEqual(s.distribution.map(b=>b.key),['none','quarter','half','three','near','reached']);
   assert.equal(s.distribution.find(b=>b.key==='reached').count,reached);
   assert.ok(Math.abs(Number(s.window.days)-7)<0.01,'the same length as the goal');
   assert.ok(s.leaders.length>0&&s.leaders.length<=5);
   s=await one('select admin_goal_simulation($1::jsonb)',[JSON.stringify({...draft,max_winners:1})]);
   assert.equal(s.winners,1);assert.equal(s.capped,reached>1);assert.equal(Number(s.voucher_cost),1000);
   s=await one('select admin_goal_simulation($1::jsonb)',[JSON.stringify({...draft,team_id:teamB})]);
   assert.equal(s.audience,1,'team audience');
   s=await one('select admin_goal_simulation($1::jsonb)',[JSON.stringify({...draft,voucher_kind:'percent',voucher_value:10,voucher_cap:5})]);
   assert.ok(Number(s.voucher_cost)<=5*s.winners);assert.equal(Number(s.voucher_max),5*s.winners);
   s=await one('select admin_goal_simulation($1::jsonb)',[JSON.stringify({...draft,target:100000})]);
   assert.equal(s.reached,0);assert.equal(Number(s.total_cost),0);
   await assert.rejects(one('select admin_goal_simulation($1::jsonb)',[JSON.stringify({...draft,target:0})]),/أكملي معيار الهدف/);
   await assert.rejects(one('select admin_goal_simulation($1::jsonb)',[JSON.stringify({...draft,ends_at:draft.starts_at})]),/أكملي معيار الهدف/);
   await assert.rejects(one('select admin_goal_simulation($1::jsonb)',[JSON.stringify({...draft,voucher_kind:'percent',voucher_value:10})]),/راجعي قيمة القسيمة/);
   const a=await one('select admin_marketer_programme()');
   assert.equal(a.voucher_schema,1);assert.ok(a.vouchers.length>=5);assert.ok(a.vouchers.every(v=>v.marketer));
   assert.ok(a.voucher_metrics.used>=3&&a.voucher_metrics.expired>=1);assert.ok(Number(a.voucher_metrics.credited)>=5000);
   assert.ok(a.club_schema===1&&Array.isArray(a.goal_results),'the club view is preserved');
  });

  await t.test('access control: private table and functions, the simulation is admin only',async()=>{
   await as('Mira');
   await assert.rejects(one('select admin_goal_simulation($1::jsonb)',['{}']),/غير مسموح/);
   await assert.rejects(one('select count(*) from naturecare_private.marketer_goal_vouchers'),/permission denied/);
   await assert.rejects(one('select naturecare_private.goal_voucher_issue($1,$2)',[id(100),mira]),/permission denied/);
   await assert.rejects(one('select naturecare_private.goal_voucher_sweep($1)',[mira]),/permission denied/);
   await anon();
   for(const q of ['select marketer_programme()','select marketer_club_refresh()',"select marketer_redeem_goal_voucher(gen_random_uuid(),null)","select admin_goal_simulation('{}')"])
    await assert.rejects(db.query(q),/permission denied/,q);
  });

  await t.test('restore repair keeps vouchers and clears a missing order reference',async()=>{
   const v=(await raw("select id,order_no from naturecare_private.marketer_goal_vouchers where order_id is not null limit 1"))[0];
   await raw("set session_replication_role='replica'");
   await raw('update naturecare_private.marketer_goal_vouchers set order_id=$2 where id=$1',[v.id,id(999)]);
   await raw('insert into naturecare_private.marketer_goal_vouchers(code,goal_id,member_id,title,kind,value,expires_at) values($1,$2,$3,$4,$5,$6,now()+interval \'1 day\')',['NC-GONE-0001',id(100),id(998),'x','fixed',1]);
   await raw('select naturecare_private.club_restore_repair()');
   await raw("set session_replication_role='origin'");
   const after=(await raw('select order_id,order_no from naturecare_private.marketer_goal_vouchers where id=$1',[v.id]))[0];
   assert.deepEqual([after.order_id,String(after.order_no)],[null,String(v.order_no)]);
   assert.equal(await count("select count(*) n from naturecare_private.marketer_goal_vouchers where code='NC-GONE-0001'"),0);
  });
 }finally{await db.close();}
});
