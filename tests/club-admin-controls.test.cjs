// Club admin controls on the real migration chain (supabase/migrations/20261202120000_club_admin_controls.sql):
// manual vouchers issued, redeemed, cancelled and extended; points added and deducted with debt semantics; the member
// ledger, members and vouchers lists; store offer order, duplicate and archive; idempotency, audit, notices and access.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

test('Club admin controls',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'ca-admin@test',admin2:'ca-admin2@test',sup:'ca-sup@test',supB:'ca-supb@test',cap1:'ca-cap1@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const anon=async()=>{await db.exec("reset role;set role anon");await db.query("select set_config('request.jwt.claims','{\"role\":\"anon\"}',false)");};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const count=async(q,a)=>Number((await raw(q,a))[0].n);
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const programme=async role=>{await as(role);return one('select marketer_programme()');};
 const redeem=async(role,voucher,order=null)=>{await as(role);return one('select marketer_redeem_goal_voucher($1,$2)',[voucher,order]);};
 const days=n=>new Date(Date.now()+n*86400000).toISOString();
 let op=1000;const nextOp=()=>id(++op);
 const issue=async(args,role='admin')=>{await as(role);const a={marketers:[],kind:'fixed',value:1000,cap:null,min:null,expires:days(10),title:'مكافأة',reason:'تعويض تأخير',op:nextOp(),team:null,...args};
  return one('select admin_club_issue_vouchers($1::uuid[],$2,$3,$4,$5,$6,$7,$8,$9,$10)',[a.marketers,a.kind,a.value,a.cap,a.min,a.expires,a.title,a.reason,a.op,a.team]);};
 const action=async(voucher,act,args={})=>{await as(args.role||'admin');return one('select admin_club_voucher_action($1,$2,$3,$4,$5)',[voucher,act,args.expires??null,args.reason??null,args.op||nextOp()]);};
 const adjust=async(member,points,reason='تصحيح',expires=null,operation=nextOp(),role='admin')=>{await as(role);return one('select admin_club_adjust_points($1,$2,$3,$4,$5)',[member,points,reason,expires,operation]);};
 const available=async role=>Number((await programme(role)).available);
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
 try{
  await bootstrap(db);for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}'),('${emails.admin2}','${userId(emails.admin2)}');
   insert into products(id,name,price,cost,marketer_points) values('${id(1)}','Rose',100,40,5),('${id(4)}','Oil',50,20,10);
   insert into warehouses(id,name) values('${id(3)}','W1');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee,active) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0,true);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',500),('${id(3)}','${id(4)}',500);
   update marketer_programme_settings set validity_days=30;`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});
  const category=await save('category',null,{name:'Care'});await save('limits',null,{min:5,max:15});
  area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  teamA=await save('team',null,{name:'Team Alpha',join_code:'CAA2026',supervisor_email:emails.sup,default_margin:10});
  teamB=await save('team',null,{name:'Team Beta',join_code:'CAB2026',supervisor_email:emails.supB,default_margin:10});
  for(const p of [id(1),id(4)])await save('product',p,{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  await db.exec(`reset role;update warehouses set province_id='${province}'`);
  const mira=await marketer('Mira',id(20),id(120),'Mira Saleh','0900000301',teamA,'sup');
  const rana=await marketer('Rana',id(21),id(121),'Rana Haddad','0900000302',teamA,'sup');
  const huda=await marketer('Huda',id(22),id(122),'Huda Nasser','0900000303',teamB,'supB');

  await t.test('issue: validation in Arabic, several marketers and a team in one call, idempotent, audited and notified',async()=>{
   await assert.rejects(issue({marketers:[mira],kind:'gift'}),/نوع القسيمة/);
   await assert.rejects(issue({marketers:[mira],value:0}),/مبلغ القسيمة/);
   await assert.rejects(issue({marketers:[mira],cap:10}),/لقسيمة النسبة فقط/);
   await assert.rejects(issue({marketers:[mira],kind:'percent',value:120}),/نسبة القسيمة/);
   await assert.rejects(issue({marketers:[mira],kind:'percent',value:10,cap:-1}),/الحد الأعلى/);
   await assert.rejects(issue({marketers:[mira],expires:days(-1)}),/تاريخ انتهاء القسيمة/);
   await assert.rejects(issue({marketers:[mira],expires:days(900)}),/تاريخ انتهاء القسيمة/);
   await assert.rejects(issue({marketers:[mira],reason:' '}),/سبب القسيمة/);
   await assert.rejects(issue({marketers:[]}),/مسوّقة واحدة/);
   await assert.rejects(issue({marketers:[id(999)]}),/غير موجودات أو غير مفعّلات/);
   await assert.rejects(issue({marketers:[mira],op:null}),/محاولة غير صالحة/);
   const operation=nextOp();
   const r=await issue({marketers:[huda,huda],team:teamA,value:2500,op:operation,title:'هدية العيد',reason:'تميز الأداء'});
   assert.equal(r.count,3,'deduplicated: Huda plus both Team Alpha members');
   assert.deepEqual(r.issued.map(x=>x.marketer_id).sort(),[mira,rana,huda].sort());
   for(const x of r.issued)assert.match(x.code,/^NC-[0-9A-F]{4}-[0-9A-F]{4}$/);
   const again=await issue({marketers:[huda],op:operation});
   assert.equal(again.replayed,true);assert.deepEqual(again.issued,r.issued,'a replay returns the first result');
   assert.equal(await count("select count(*) n from naturecare_private.marketer_goal_vouchers where operation_id=$1",[operation]),3,'a replay never issues twice');
   await assert.rejects(issue({marketers:[huda],op:operation},'admin2'),/محاولة غير صالحة/,'another admin cannot reuse the operation');
   await as('admin');await assert.rejects(one('select admin_club_adjust_points($1,5,$2,null,$3)',[mira,'سبب صالح',operation]),/محاولة غير صالحة/,'nor another kind');
   const p=await programme('Mira');const v=p.vouchers.find(x=>x.source==='manual');
   assert.ok(v);assert.equal(v.status,'active');assert.equal(v.goal_id,null);assert.equal(v.title,'هدية العيد');assert.equal(v.reason,'تميز الأداء');
   for(const hidden of ['member_id','issued_by','cancelled_by','operation_id'])assert.equal(hidden in v,false,hidden);
   assert.equal(await count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title='حصلتِ على قسيمة' and body like '%تميز الأداء%'",[mira]),1);
   assert.ok(await count("select count(*) n from commerce_audit_log where entity_kind='marketer_goal_vouchers' and action='INSERT'")>=3);
   assert.equal(await count("select count(*) n from commerce_audit_log where entity_kind='club_admin_operations' and entity_id=$1",[operation]),1);
  });

  await t.test('redeem manual vouchers: fixed credits the ledger once; percent honours its minimum order and may have no cap',async()=>{
   const fixed=(await programme('Huda')).vouchers.find(x=>x.source==='manual');
   let p=await redeem('Huda',fixed.id);
   assert.equal(p.vouchers.find(x=>x.id===fixed.id).status,'used');
   const entry=(await raw('select kind,amount,reason from naturecare_private.ledger_entries where dedupe_key=$1',['goal-voucher:'+fixed.id]))[0];
   assert.equal(entry.kind,'admin_reward');assert.equal(Number(entry.amount),2500);assert.match(entry.reason,/^قسيمة · هدية العيد · NC-/);
   await redeem('Huda',fixed.id);
   assert.equal(await count('select count(*) n from naturecare_private.ledger_entries where dedupe_key=$1',['goal-voucher:'+fixed.id]),1);
   const r=await issue({marketers:[huda],kind:'percent',value:50,cap:null,min:250,title:'نصف الطلب'});
   const voucher=r.issued[0].id;
   const small=await sell('Huda',id(40),1);           // Rose: below the minimum order
   const big=await sell('Huda',id(41),4,id(1));
   const base=async o=>Number((await raw('select naturecare_private.goal_voucher_order_base($1) b',[o]))[0].b);
   assert.ok(await base(small)<250&&await base(big)>=250,'fixture: one order under and one over the minimum');
   await assert.rejects(redeem('Huda',voucher,small),/الحد الأدنى للقسيمة/);
   p=await redeem('Huda',voucher,big);
   assert.equal(Number(p.vouchers.find(x=>x.id===voucher).amount),Math.round(await base(big)*50)/100,'no cap: the full share');
   // The marketer app computes the same credit, minimum and uncapped value from the server output.
   const app=await import('../apps/marketer/src/live/storefront/vouchers.ts');
   const shaped={...p.vouchers.find(x=>x.id===voucher),state:'active',status:'active'};
   assert.equal(app.voucherCredit(shaped,{id:big,order_no:1,created_at:new Date().toISOString(),base:await base(big)}),Math.round(await base(big)*50)/100);
   assert.deepEqual(app.voucherOrders(shaped,[{id:small,order_no:1,created_at:new Date().toISOString(),base:await base(small)}]),[]);
  });

  await t.test('cancel and extend: cancelled vouchers cannot be used, used ones cannot change, expired ones can be revived',async()=>{
   const r=await issue({marketers:[rana],value:700,expires:days(3)});const v=r.issued[0].id;
   await assert.rejects(action(v,'cancel'),/سبب الإلغاء/);
   await assert.rejects(action(v,'pause',{reason:'xxx'}),/إجراء غير صالح/);
   await assert.rejects(action(v,'extend',{expires:days(2)}),/بعد الصلاحية الحالية/);
   const operation=nextOp();
   let res=await action(v,'extend',{expires:days(20),reason:'طلب المشرفة',op:operation});
   assert.ok(Date.parse(res.voucher.expires_at)>Date.now()+19*86400000);assert.equal(res.voucher.marketer,'Rana Haddad');
   assert.equal((await action(v,'extend',{expires:days(25),op:operation})).replayed,true,'replay changes nothing');
   assert.equal(await count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title='مُدّدت صلاحية قسيمتك'",[rana]),1);
   res=await action(v,'cancel',{reason:'أُصدرت بالخطأ'});
   assert.equal(res.voucher.status,'cancelled');assert.equal(res.voucher.cancel_reason,'أُصدرت بالخطأ');
   const seen=(await programme('Rana')).vouchers.find(x=>x.id===v);
   assert.equal(seen.status,'cancelled');assert.equal(seen.state,'cancelled');
   const app=await import('../apps/marketer/src/live/storefront/vouchers.ts');
   assert.equal(app.voucherStatus(seen),'cancelled','the app reads it as cancelled, never usable');
   await assert.rejects(redeem('Rana',v),/أُلغيت هذه القسيمة/);
   await assert.rejects(action(v,'cancel',{reason:'مرة ثانية'}),/ملغاة من قبل/);
   await assert.rejects(action(v,'extend',{expires:days(40)}),/ملغاة من قبل/);
   const used=(await programme('Huda')).vouchers.find(x=>x.status==='used');
   await assert.rejects(action(used.id,'cancel',{reason:'لا يجوز'}),/استُخدمت القسيمة/);
   const late=(await issue({marketers:[rana],value:300})).issued[0].id;
   await raw("update naturecare_private.marketer_goal_vouchers set issued_at=now()-interval '20 days',expires_at=now()-interval '1 hour' where id=$1",[late]);
   assert.equal((await programme('Rana')).vouchers.find(x=>x.id===late).status,'expired');
   await action(late,'extend',{expires:days(5)});
   assert.equal((await programme('Rana')).vouchers.find(x=>x.id===late).status,'active','an expired, unused voucher is revived');
   await assert.rejects(action(id(998),'cancel',{reason:'غير موجود'}),/القسيمة غير موجودة/);
   const goalVoucher=await raw(`insert into marketer_sales_goals(id,title,reward,target,starts_at,ends_at,active,metric,voucher_kind,voucher_value,voucher_days)
     values($1,'One order','x',1,now()-interval '1 day',now()+interval '5 days',true,'orders','fixed',100,5)`,[id(300)]);
   assert.ok(goalVoucher);await sell('Rana',id(42));
   const gv=(await programme('Rana')).vouchers.find(x=>x.goal_id===id(300));
   assert.equal((await action(gv.id,'cancel',{reason:'هدف ملغى'})).voucher.source,'goal','goal vouchers can be cancelled too');
  });

  await t.test('adjust points: additions are lots with the normal validity, deductions use available points only, all visible to her',async()=>{
   await assert.rejects(adjust(mira,0),/غير صفري/);
   await assert.rejects(adjust(mira,10,'x'),/سبب التعديل/);
   await assert.rejects(adjust(mira,-10,'خصم',days(10)),/للنقاط المضافة فقط/);
   await assert.rejects(adjust(mira,10,'إضافة',days(0.5)),/بين يوم وخمس سنوات/);
   await assert.rejects(adjust(id(999),10),/المسوّقة غير موجودة/);
   const start=await available('Mira');
   const levelBefore=Number((await programme('Mira')).level_points);
   assert.ok(levelBefore<500,'fixture: Mira starts in the first tier');
   const operation=nextOp();
   let r=await adjust(mira,100,'تعويض نقاط طلب',null,operation);
   assert.equal(Number(r.available),start+100);assert.equal(Number(r.debt),0);
   assert.ok(Math.abs(Date.parse(r.expires_at)-(Date.now()+30*86400000))<120000,'the normal validity');
   assert.equal((await adjust(mira,100,'تعويض نقاط طلب',null,operation)).replayed,true);
   assert.equal(await available('Mira'),start+100,'a replay adds nothing');
   r=await adjust(mira,50,'حملة خاصة',days(3));
   assert.ok(Math.abs(Date.parse(r.expires_at)-Date.parse(days(3)))<120000,'an explicit expiry');
   let p=await programme('Mira');
   assert.equal(Number(p.level_points),levelBefore+150,'additions count in tier progress');
   assert.equal(p.point_adjustments.length,2);assert.equal(p.point_adjustments[0].reason,'حملة خاصة');assert.equal(Number(p.point_adjustments[0].remaining),50);
   assert.equal(p.lots.some(l=>l.order_id===r.adjustment_id),false,'order lots stay order lots');
   // A deduction consumes the soonest expiring lot first, and lowers tier progress.
   r=await adjust(mira,-30,'تصحيح خطأ إدخال');
   assert.equal(Number(r.applied),30);assert.equal(Number(r.debt_added),0);assert.equal(Number(r.available),start+120);
   const special=(await raw("select l.remaining from naturecare_private.marketer_point_lots l join naturecare_private.marketer_point_adjustments a on a.id=l.order_id where a.reason='حملة خاصة'"))[0];
   assert.equal(Number(special.remaining),20,'FIFO by expiry');
   assert.equal(Number((await programme('Mira')).level_points),levelBefore+120);
   // Tier rises after an addition and falls after a deduction, for her and in the console.
   const club=await import('../apps/marketer/src/live/storefront/club.ts');
   const tierOf=async()=>{await as('admin');return (await one('select admin_club_member($1)',[mira])).summary;};
   assert.equal((await tierOf()).tier.id,1);
   await adjust(mira,500,'ترقية استثنائية');
   let s=await tierOf();
   assert.equal(s.tier.id,2,'tier rises after an addition');assert.equal(Number(s.level_points),levelBefore+620);
   assert.equal(s.next_tier.id,3);assert.equal(Number(s.next_tier.gap),1500-(levelBefore+620));
   p=await programme('Mira');assert.equal(Number(p.level_points),levelBefore+620);assert.equal(club.clubLevel(p).current?.id,2,'the app shows the higher tier');
   await as('admin');assert.equal((await one("select admin_club_members('mira',null,0,10)")).rows[0].tier.id,2,'the members list agrees');
   await adjust(mira,-500,'إلغاء الترقية');
   s=await tierOf();assert.equal(s.tier.id,1,'tier falls after a deduction');assert.equal(Number(s.level_points),levelBefore+120);
   assert.equal(club.clubLevel(await programme('Mira')).current?.id,1);
   // A deduction above the available balance is refused with the real numbers, and changes nothing.
   const all=await available('Mira');
   const before=await count('select count(*) n from naturecare_private.marketer_point_adjustments where member_id=$1',[mira]);
   await assert.rejects(adjust(mira,-(all+7),'استرجاع نقاط مكررة'),err=>err.message===`لا يمكن خصم ${all+7} نقطة: الرصيد المتاح ${all} نقطة فقط.`);
   assert.equal(await available('Mira'),all);assert.equal(Number((await programme('Mira')).debt),0,'never a debt');
   assert.equal(await count('select count(*) n from naturecare_private.marketer_point_adjustments where member_id=$1',[mira]),before);
   // The exact balance can be deducted.
   r=await adjust(mira,-all,'استرجاع نقاط مكررة');
   assert.equal(Number(r.available),0);assert.equal(Number(r.applied),all);assert.equal(Number(r.debt_added),0);assert.equal(Number(r.debt),0);
   assert.equal(await count('select count(*) n from naturecare_private.marketer_point_adjustments where debt_added<>0'),0);
   await sell('Mira',id(43),2);                         // 10 points
   p=await programme('Mira');assert.equal(Number(p.debt),0);assert.equal(Number(p.available),10);
   assert.equal(await count("select count(*) n from naturecare_private.marketer_notices where member_id=$1 and title='تعديل على نقاطك'",[mira]),6);
   assert.ok(await count("select count(*) n from commerce_audit_log where entity_kind='marketer_point_adjustments'")>=6);
   // The marketer app lists the adjustments in her points history with their sign and reason.
   const history=await import('../apps/marketer/src/live/storefront/pointsHistory.ts');
   const rows=history.pointsHistory(p).filter(x=>x.kind==='adjusted');
   assert.equal(rows.length,6);assert.ok(rows.some(x=>x.gain&&x.points===100));assert.ok(rows.some(x=>!x.gain&&x.points===30&&x.detail==='تصحيح خطأ إدخال'));
  });

  await t.test('tier progress never goes below zero',async()=>{
   // Rana's sales fall outside the level window; a deduction of her (still valid) points would make progress negative.
   await raw("update naturecare_private.marketer_point_lots set earned_at=earned_at-interval '60 days' where member_id=$1 and source='order'",[rana]);
   assert.equal(Number((await programme('Rana')).level_points),0);
   const r=await adjust(rana,-1,'تصحيح');assert.equal(Number(r.applied),1);
   assert.equal(Number((await programme('Rana')).level_points),0,'clamped at zero');
   await as('admin');const s=(await one('select admin_club_member($1)',[rana])).summary;
   assert.equal(Number(s.level_points),0);assert.equal(s.tier.id,1);assert.equal(Number(s.next_tier.gap),500);
  });

  await t.test('points added by the admin can be redeemed, and a rejected claim returns them to their lot',async()=>{
   await raw("insert into marketer_rewards(id,name,kind,points,quantity,active) values($1,'Scarf','gift',40,3,true)",[id(500)]);
   await adjust(huda,60,'هدية افتتاح');
   const claim=id(501);
   await as('Huda');await one('select marketer_club_redeem($1,$2,$3,$4::jsonb)',[claim,id(500),40,JSON.stringify({name:'Huda Nasser',phone:'0900000303',address:'Mazza street 9'})]);
   const used=await raw('select u.points,l.source from naturecare_private.marketer_point_uses u join naturecare_private.marketer_point_lots l on l.order_id=u.order_id where u.claim_id=$1',[claim]);
   assert.ok(used.some(u=>u.source==='adjustment'),'a manual lot was consumed');
   const before=await available('Huda');
   await as('admin');await one('select admin_marketer_reward_decision($1,false,$2)',[claim,'نفاد']);
   assert.equal(await available('Huda'),before+40);
  });

  await t.test('members list: search by name, phone and team, team filter, pages with total',async()=>{
   await as('admin');
   let r=await one('select admin_club_members(null,null,0,50)');
   assert.equal(r.total,3);assert.deepEqual(r.rows.map(x=>x.name),['Huda Nasser','Mira Saleh','Rana Haddad']);
   const m=r.rows.find(x=>x.id===mira);
   assert.equal(m.team,'Team Alpha');assert.equal(Number(m.available),10);assert.ok(m.tier&&m.tier.id===1);assert.ok(m.last_activity);
   assert.equal(r.rows.find(x=>x.id===rana).active_vouchers,2);
   assert.equal((await one("select admin_club_members('mira',null,0,50)")).total,1);
   assert.equal((await one("select admin_club_members('0302',null,0,50)")).rows[0].id,rana);
   assert.equal((await one("select admin_club_members('beta',null,0,50)")).rows[0].id,huda);
   assert.equal((await one('select admin_club_members(null,$1,0,50)',[teamA])).total,2);
   r=await one('select admin_club_members(null,null,1,1)');assert.equal(r.total,3);assert.equal(r.rows.length,1);assert.equal(r.rows[0].name,'Mira Saleh');
   r=await one('select admin_club_members(null,null,10,5)');assert.equal(r.total,3);assert.deepEqual(r.rows,[]);
   assert.equal((await one("select admin_club_members('%',null,0,50)")).total,0,'wildcards are literal');
   await assert.rejects(one('select admin_club_members(null,null,0,500)'),/حدود الصفحة/);
  });

  await t.test('member ledger: summary and a dated history of every movement',async()=>{
   await as('admin');
   const r=await one('select admin_club_member($1)',[mira]);
   assert.equal(r.member.name,'Mira Saleh');assert.equal(r.member.team,'Team Alpha');
   const s=r.summary;
   assert.equal(Number(s.available),10);assert.equal(Number(s.debt),0);assert.equal(Number(s.adjusted_in),650);assert.ok(Number(s.adjusted_out)>530);
   assert.ok(s.tier&&s.next_tier&&Number(s.next_tier.gap)===Number(s.next_tier.threshold)-Number(s.level_points));
   const kinds=new Set(r.history.map(h=>h.kind));
   for(const k of ['earned','adjustment','voucher_issued'])assert.ok(kinds.has(k),k);
   const times=r.history.map(h=>Date.parse(h.at));assert.deepEqual(times,[...times].sort((a,b)=>b-a),'newest first');
   assert.ok(r.history.some(h=>h.kind==='adjustment'&&h.reason==='تصحيح خطأ إدخال'&&Number(h.points)===-30));
   const rh=await one('select admin_club_member($1)',[rana]);
   const rk=new Set(rh.history.map(h=>h.kind));
   for(const k of ['voucher_cancelled','voucher_extended','voucher_issued'])assert.ok(rk.has(k),k);
   const hh=await one('select admin_club_member($1)',[huda]);
   const hk=new Set(hh.history.map(h=>h.kind));
   for(const k of ['voucher_used','redeemed','released'])assert.ok(hk.has(k),k);
   assert.ok(hh.vouchers.length>=2&&hh.vouchers.every(v=>v.marketer==='Huda Nasser'));
   await assert.rejects(one('select admin_club_member($1)',[id(999)]),/المسوّقة غير موجودة/);
  });

  await t.test('vouchers list: search, status and source filters, pages, metrics',async()=>{
   await as('admin');
   let r=await one('select admin_club_vouchers(null,null,null,0,50)');
   const total=await count('select count(*) n from naturecare_private.marketer_goal_vouchers');
   assert.equal(r.total,total);assert.equal(r.metrics.issued,total);
   assert.equal(r.metrics.active+r.metrics.used+r.metrics.expired+r.metrics.cancelled,total);
   assert.ok(r.metrics.cancelled>=2&&r.metrics.used>=2&&Number(r.metrics.credited)>=2500);
   r=await one("select admin_club_vouchers(null,'cancelled',null,0,50)");
   assert.ok(r.rows.length>=2&&r.rows.every(v=>v.status==='cancelled'));assert.equal(r.metrics.issued,total,'metrics ignore the status filter');
   r=await one("select admin_club_vouchers(null,null,'goal',0,50)");
   assert.ok(r.rows.every(v=>v.source==='goal'&&v.goal==='One order'));
   const code=(await raw("select code from naturecare_private.marketer_goal_vouchers where source='manual' limit 1"))[0].code;
   r=await one('select admin_club_vouchers($1,null,null,0,50)',[code.toLowerCase()]);assert.equal(r.total,1);assert.equal(r.rows[0].code,code);
   // A code never matches a phone: one of Rana's vouchers takes a code whose digits (000301) sit inside Mira's phone
   // (0900000301), and searching that code still finds that voucher alone. Digits alone (spaces allowed) still find a phone.
   const ranaVoucher=(await raw("select v.id from naturecare_private.marketer_goal_vouchers v join marketer_memberships m on m.id=v.member_id where m.name='Rana Haddad' and v.source='manual' limit 1"))[0].id;
   await raw("update naturecare_private.marketer_goal_vouchers set code='NC-0003-01AB' where id=$1",[ranaVoucher]);
   await as('admin');
   r=await one("select admin_club_vouchers('nc-0003-01ab',null,null,0,50)");assert.equal(r.total,1,'a code search finds that voucher alone');assert.equal(r.rows[0].code,'NC-0003-01AB');
   r=await one("select admin_club_vouchers('0900 000 301',null,null,0,50)");assert.ok(r.total>=1);assert.ok(r.rows.every(v=>v.marketer==='Mira Saleh'),'a phone search finds her vouchers');
   r=await one("select admin_club_vouchers('rana',null,'manual',0,1)");assert.ok(r.total>=2);assert.equal(r.rows.length,1);assert.equal(r.rows[0].marketer,'Rana Haddad');
   await assert.rejects(one("select admin_club_vouchers(null,'lost',null,0,50)"),/حالة القسيمة/);
   await assert.rejects(one("select admin_club_vouchers(null,null,'gift',0,50)"),/مصدر القسيمة/);
  });

  await t.test('store offers: order, badge, duplicate and archive; archived offers leave the marketer store',async()=>{
   await raw(`insert into marketer_rewards(id,name,kind,points,quantity,active) values($1,'Bag','gift',90,5,true),($2,'Pen','gift',10,5,true)`,[id(510),id(511)]);
   const order=async()=>(await programme('Mira')).rewards.map(r=>r.name);
   assert.deepEqual(await order(),['Scarf','Bag','Pen'],'new offers go last, in insertion order');
   await as('admin');
   await assert.rejects(one('select admin_club_reorder_rewards($1::uuid[])',[[id(511),id(511)]]),/تكرار/);
   await assert.rejects(one('select admin_club_reorder_rewards($1::uuid[])',[[id(999)]]),/غير موجودة/);
   await one('select admin_club_reorder_rewards($1::uuid[])',[[id(511),id(510)]]);
   assert.deepEqual(await order(),['Pen','Bag','Scarf']);
   await raw("update marketer_rewards set badge='featured' where id=$1",[id(510)]);
   await assert.rejects(raw("update marketer_rewards set badge='hot' where id=$1",[id(510)]),/badge/);
   assert.equal((await programme('Mira')).rewards.find(r=>r.id===id(510)).badge,'featured');
   await as('admin');const operation=nextOp();
   const dup=await one('select admin_club_duplicate_reward($1,$2)',[id(510),operation]);
   assert.equal(dup.reward.name,'Bag (نسخة)');assert.equal(dup.reward.active,false);
   await as('admin');assert.equal((await one('select admin_club_duplicate_reward($1,$2)',[id(510),operation])).reward.id,dup.reward.id,'idempotent');
   assert.equal(await count("select count(*) n from marketer_rewards where name='Bag (نسخة)'"),1);
   await raw('update marketer_rewards set active=true where id=$1',[dup.reward.id]);
   assert.deepEqual(await order(),['Pen','Bag','Bag (نسخة)','Scarf'],'the copy sits right after its original');
   await as('Mira');await one("select marketer_club_preference('target',$1)",[id(510)]);
   await as('admin');const archived=await one('select admin_club_archive_reward($1,true)',[id(510)]);
   assert.ok(archived.reward.archived_at);assert.equal(archived.reward.active,false);
   let p=await programme('Mira');
   assert.equal(p.rewards.some(r=>r.id===id(510)),false,'archived offers leave the store');assert.equal(p.target,null,'and stop being her target');
   await as('Mira');await assert.rejects(one('select marketer_redeem($1,$2,90)',[id(900),id(510)]),/العرض غير متاح/);
   await raw('update marketer_rewards set active=true where id=$1',[id(510)]);
   assert.equal((await raw('select archived_at from marketer_rewards where id=$1',[id(510)]))[0].archived_at,null,'switching it on brings it back');
   await as('admin');await one('select admin_club_archive_reward($1,true)',[id(510)]);await one('select admin_club_archive_reward($1,false)',[id(510)]);
   const back=(await raw('select active,archived_at from marketer_rewards where id=$1',[id(510)]))[0];
   assert.deepEqual([back.active,back.archived_at],[false,null],'unarchived offers stay off until the admin publishes them');
  });

  await t.test('admin programme: 30-day redemption windows by fulfilment time, honest previous window, full stage counts, one voucher metric source',async()=>{
   const metrics=async()=>{await as('admin');return (await one('select admin_marketer_programme()')).metrics;};
   // The club started 50 days ago: the previous window (60 to 30 days ago) is not fully covered, so it has no number.
   await raw("update naturecare_private.marketer_point_lots set earned_at=now()-interval '50 days' where earned_at<now()-interval '50 days'");
   let m=await metrics();
   assert.ok(Math.abs(Date.parse(m.club_started_at)-(Date.now()-50*86400000))<120000,'the earliest lot or claim');
   assert.equal(m.redeemed_prev_30d,null,'never a fake 0');
   const base=Number(m.redeemed_30d);
   const claim=(n,cost,state,decided)=>raw(`insert into naturecare_private.marketer_reward_claims(id,member_id,reward_id,reward_name,kind,cost,state,decided_at)
     values($1,$2,$3,'Window','gift',$4,$5,${decided})`,[id(n),huda,id(500),cost,state]);
   await claim(6001,7,'fulfilled',"now()-interval '1 day'");
   await claim(6002,11,'fulfilled',"now()-interval '30 days'+interval '2 minutes'");   // just inside the last 30 days
   await claim(6003,13,'fulfilled',"now()-interval '30 days'-interval '2 minutes'");   // just inside the previous window
   await claim(6004,17,'fulfilled',"now()-interval '60 days'+interval '2 minutes'");
   await claim(6005,19,'fulfilled',"now()-interval '60 days'-interval '2 minutes'");   // outside both
   await claim(6006,23,'rejected',"now()-interval '2 days'");                          // not fulfilled
   await claim(6007,29,'pending','null');
   m=await metrics();
   assert.equal(Number(m.redeemed_30d),base+18,'counted by fulfilment time, last 30 days only');
   assert.equal(m.redeemed_prev_30d,null);
   // Activity 90 days ago covers the previous window: it now has a number.
   await raw("update naturecare_private.marketer_point_lots set earned_at=now()-interval '90 days' where order_id=(select order_id from naturecare_private.marketer_point_lots order by earned_at limit 1)");
   m=await metrics();
   assert.ok(Math.abs(Date.parse(m.club_started_at)-(Date.now()-90*86400000))<120000);
   assert.equal(Number(m.redeemed_prev_30d),30,'13 + 17: from 60 to 30 days ago');
   // Stage counts cover every claim, beyond the 200 rows the claims list returns.
   await raw(`insert into naturecare_private.marketer_reward_claims(id,member_id,reward_id,reward_name,kind,cost,state)
     select gen_random_uuid(),$1,$2,'Bulk','gift',1,'pending' from generate_series(1,210)`,[huda,id(500)]);
   m=await metrics();
   const stages=await raw('select stage,count(*) n from naturecare_private.marketer_reward_fulfilment group by stage');
   const expected={pending:0,preparing:0,with_captain:0,fulfilled:0,rejected:0};for(const r of stages)expected[r.stage]=Number(r.n);
   assert.deepEqual(m.claims_by_stage,expected);assert.ok(m.claims_by_stage.pending>210);
   await as('admin');const doc=await one('select admin_marketer_programme()');
   assert.equal(doc.claims.length,200,'the list stays capped');
   for(const k of ['earned','available','reserved','redeemed','cost','late'])assert.ok(k in doc.metrics,'existing metric '+k);
   assert.ok(doc.club_schema===1&&doc.voucher_schema===1&&Array.isArray(doc.vouchers),'existing shape kept');
   const list=await one("select admin_club_vouchers(null,null,'goal',0,1)");
   assert.deepEqual(doc.voucher_metrics,list.metrics,'one source for goal voucher metrics');
   assert.equal(doc.voucher_metrics.manual,0);assert.ok(doc.voucher_metrics.cancelled>=1);
  });

  await t.test('access control: admin only, private tables closed, anon refused',async()=>{
   await as('Mira');
   for(const q of ["select admin_club_members(null,null,0,10)","select admin_club_vouchers(null,null,null,0,10)",`select admin_club_member('${mira}')`,
     `select admin_club_adjust_points('${mira}',5,'سبب صالح',null,'${id(7777)}')`,`select admin_club_voucher_action('${id(1)}','cancel',null,'سبب','${id(7778)}')`,
     `select admin_club_issue_vouchers(array['${mira}']::uuid[],'fixed',1,null,null,now()+interval '2 days','x','سبب صالح','${id(7779)}')`,
     `select admin_club_reorder_rewards(array['${id(510)}']::uuid[])`,`select admin_club_duplicate_reward('${id(510)}','${id(7780)}')`,`select admin_club_archive_reward('${id(510)}',true)`])
    await assert.rejects(db.query(q),/غير مسموح/,q);
   for(const table of ['club_admin_operations','marketer_point_adjustments'])
    await assert.rejects(db.query(`select count(*) from naturecare_private.${table}`),/permission denied/,table);
   await assert.rejects(db.query(`select naturecare_private.club_member_summary('${mira}')`),/permission denied/);
   await anon();
   for(const q of ["select admin_club_members(null,null,0,10)","select admin_club_vouchers(null,null,null,0,10)",`select admin_club_member('${mira}')`])
    await assert.rejects(db.query(q),/permission denied/,q);
  });

  await t.test('restore repair keeps the journal and clears missing memberships',async()=>{
   await raw("set session_replication_role='replica'");
   await raw(`insert into naturecare_private.club_admin_operations(id,actor,kind,member_id,result) values($1,$2,'adjust_points',$3,'{}')`,[id(8000),userId(emails.admin),id(997)]);
   await raw('select naturecare_private.club_restore_repair()');
   await raw("set session_replication_role='origin'");
   assert.equal((await raw('select member_id from naturecare_private.club_admin_operations where id=$1',[id(8000)]))[0].member_id,null);
  });
 }finally{await db.close();}
});
