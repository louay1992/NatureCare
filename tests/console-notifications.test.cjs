// The console's notification centre (finding 42) on the real migration chain: every notice opens its record, the bell has
// an unread number, what still waits for a decision comes first, and an account sees and marks only its own sections.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('notifications open their records, count the unread and put the waiting work first',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const admin='notice-admin@test',second='notice-second@test',ordersDesk='notice-orders@test',cash='notice-cash@test',captain='notice-captain@test';
 const as=async(email,rpc='')=>{
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path',$2,false),set_config('request.method','POST',false)",[claims(email),rpc?'/rpc/'+rpc:'']);
 };
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const centre=(filter='all',offset=0,limit=50)=>one('select admin_notifications($1,$2,$3)',[filter,offset,limit]);
 const read=(ids=null,until=null)=>one('select admin_notifications_read($1,$2)',[ids,until]);
 let minute=600;
 // The notice as the real function sends it, one minute after the one before; a record beside it carries the same time.
 const notice=async(kind,title,body='',order=null,level='info')=>{
  await db.exec('reset role');minute--;
  await db.query("select notify('admin',null,$1,$2,$3,$4,$5)",[kind,level,title,body,order]);
  const row=(await db.query("update notifications set created_at=now()-make_interval(mins=>$1) where id=(select id from notifications where created_at>now()-interval '1 minute' and audience='admin' limit 1) returning id,created_at",[minute])).rows[0];
  return [row.id,row.created_at.toISOString()];
 };
 const raw=async(q,a)=>{await db.exec("reset role;set session_replication_role=replica");try{await db.query(q,a);}finally{await db.exec('set session_replication_role=origin');}};
 try{
  await bootstrap(db);
  for(const email of [admin,second,ordersDesk,cash,captain])await seedAccount(db,email);
  const O=n=>id(100+n),C=id(11);
  await db.exec(`insert into admins(email,auth_user_id,perms) values('${admin}','${userId(admin)}',null),('${second}','${userId(second)}',null),
    ('${ordersDesk}','${userId(ordersDesk)}',array['console:orders:read']),('${cash}','${userId(cash)}',array['console:pickups:read','console:peer-cash:read']);
   insert into captains(id,name,email,auth_user_id) values('${C}','سامي','${captain}','${userId(captain)}');
   set session_replication_role=replica;
   ${[1,2,3,4,5,6,7,8,9].map(n=>`insert into orders(id,customer_name,customer_phone,status,captain_id) values('${O(n)}','ليان','0933000900','${n===8?'new':'assigned'}',${n===8?'null':`'${C}'`});`).join('')}
   set session_replication_role=origin;delete from notifications where true;`);
  const N={},R={};
  [N.plain]=await notice('status','طلب #1 · سُلّم','الزبون: ليان',O(1));
  // One waiting record of each kind, and a handled twin where the same kind can wait.
  await raw(`insert into price_requests(id,order_id,captain_id,status,old_total,new_total,reason,created_at) values('${R.price=id(201)}','${O(2)}','${C}','pending',10,8,'س',now()-interval '1 day'),('${id(202)}','${O(3)}','${C}','approved',10,8,'س',now()-interval '1 day')`);
  [N.price]=await notice('price_request','طلب تعديل سعر','',O(2),'warn');[N.priced]=await notice('price_request','طلب تعديل سعر','',O(3),'warn');
  await raw(`insert into naturecare_private.order_decisions(id,order_id,captain_id,reason,note,status,created_at) values('${R.decision=id(203)}','${O(4)}','${C}','other','ملاحظة','open',now()-interval '1 day')`);
  [N.decision]=await notice('decision_request','طلب قرار من الكابتن','',O(4),'warning');
  await raw(`insert into naturecare_private.order_followups(id,order_id,captain_id,kind,due_at,deliver_from,deliver_to,confirmed,reason,status,created_at) values('${R.followup=id(204)}','${O(5)}','${C}','postpone',now(),now(),now(),true,'other','open',now()-interval '1 day')`);
  [N.earlier]=await notice('followup_escalated','طلب متكرر التأجيل','',O(5),'warning');
  [N.followup]=await notice('followup_escalated','طلب مؤجل فات موعده','',O(5),'warning');
  let at;
  [N.payment,at]=await notice('payment_request','طلب تأكيد دفعة من سامي','المبلغ: 500');
  await raw(`insert into naturecare_private.captain_payment_requests(id,captain_id,actor_id,kind,method,amount,created_at,balance_at_submit) values('${R.payment=id(205)}','${C}','${userId(captain)}','transfer','cash',500,$1::timestamptz+interval '40 milliseconds',0)`,[at]);
  await raw(`insert into naturecare_private.withdrawals(id,user_id,amount,request_no,area_id,status) overriding system value values('${R.withdrawal=id(206)}','${userId(captain)}',900,77,'${id(9)}','pending'),('${id(207)}','${userId(captain)}',900,7,'${id(9)}','paid')`);
  [N.withdrawal]=await notice('withdrawal','ألغى الكابتن طلب القبض #77','سامي: بعيد',null,'warn');[N.paidWithdrawal]=await notice('withdrawal','أعاد الكابتن طلب القبض #7','سامي: بعيد',null,'warn');
  await raw(`insert into supply_requests(id,captain_id,warehouse_id,captain_name,warehouse_name,items,fingerprint) values('${R.supply=id(208)}','${C}','${id(3)}','سامي','م','[]','f')`);
  const supplyNo=await one(`select request_no from supply_requests where id='${id(208)}'`);
  [N.supply]=await notice('supply_request','طلب توريد #'+supplyNo+' من سامي','1 منتج');
  [N.round,at]=await notice('round_closed','كابتن أغلق جولته','سامي أغلق جولته رقم 4. الطلبات المسلّمة: 3.');
  await raw(`insert into naturecare_private.captain_rounds(id,captain_id,period_from,period_to,snapshot,last_seq,created_at,request_id) values('${R.round=id(209)}','${C}',now()-interval '1 day',now(),'{}',1,$1,'${id(1209)}')`,[at]);
  await raw(`insert into naturecare_private.exchanges(id,request_id,actor_id,order_id,item_id,product_id,qty,reason,solution,shipping,note,quote,customer_delta,due_at,status) values('${R.exchange=id(210)}','${id(1210)}','${userId(captain)}','${O(6)}','${id(8)}','${id(7)}',1,'preference','other',false,'م','{}',0,now(),'review')`);
  const exchangeNo=await one(`select request_no from naturecare_private.exchanges where id='${id(210)}'`);
  [N.exchange]=await notice('order_exchange','تبديل #'+exchangeNo+' · الطلب #6','الطلب قيد المراجعة');
  [N.escalation,at]=await notice('supervisor_escalation','تصعيد من المشرفة','',O(7));
  await raw(`insert into naturecare_private.supervisor_escalations(id,supervisor_auth_id,team_id,kind,ref_id,order_id,note,created_at) values('${R.escalation=id(211)}','${userId(second)}','${id(6)}','late_order','${O(7)}','${O(7)}','تأخر',$1)`,[at]);
  [N.fresh]=await notice('staff_order','طلب جديد #8','',O(8));
  await raw(`insert into naturecare_private.express_contract(id,seller,policy,selection,payer,extra,original_total,base_fee,base_profit,phase,products,required,approval) values('${O(9)}','${userId(second)}','{}','{}','regular',0,10,0,0,'regular','[]',false,'dispute')`);
  [N.express]=await notice('status','اعتراض زبون #9','',O(9),'warn');
  await raw(`insert into naturecare_private.peer_transfers(id,transfer_no,kind,sender_id,receiver_id,sender_name,receiver_name,status,revision,amount,currency) overriding system value values('${R.cash=id(212)}',12,'cash','${C}','${id(12)}','سامي','نور','disputed',1,5,'ل.س'),('${R.stock=id(213)}',13,'stock','${C}','${id(12)}','سامي','نور','accepted',1,null,null)`);
  for(const [key,target] of [['cash',R.cash],['stock',R.stock]]){[N[key]]=await notice('peer_transfer','تحويل #','عملية');await db.query('update notifications set peer_transfer_id=$1 where id=$2',[target,N[key]]);}
  [N.balance]=await notice('negative_balance','رصيد سالب: رنا','الرصيد 5-',null,'warning');
  [N.suggestion]=await notice('availability_suggestion','تغيّر اقتراح التوفّر','زيت اللوز: تغيّرت الكميات في المستودعات. راجعي إدارة التوفّر.');
  [N.unknown]=await notice('something_new','نوع لا نعرفه','');
  await db.query("insert into notifications(audience,captain_id,kind,level,title,body) values('captain',$1,'order','info','للكابتن','')",[C]);

  await t.test('each kind opens its own record in the section that owns it',async()=>{
   await as(admin);
   const r=await centre(),by=Object.fromEntries(r.rows.map(x=>[x.id,x]));
   assert.equal(r.total,Object.keys(N).length);
   assert.ok(r.rows.every((x,i)=>!i||x.created_at<=r.rows[i-1].created_at),'the newest first');
   const target=key=>{const {route,id,...rest}=by[N[key]].target||{};return [route,id,rest];};
   assert.deepEqual(target('plain'),['orders',O(1),{order_id:O(1)}]);
   assert.deepEqual(target('price'),['orders',O(2),{order_id:O(2),page:'pricing',record:R.price}]);
   assert.deepEqual(target('decision'),['decisions',R.decision,{order_id:O(4)}]);
   assert.deepEqual(target('followup'),['followups',R.followup,{order_id:O(5)}]);
   assert.deepEqual(target('payment'),['captain-requests',R.payment,{}]);
   assert.deepEqual(target('withdrawal'),['pickups',R.withdrawal,{search:'77'}]);
   assert.deepEqual(target('supply'),['stock',R.supply,{page:'supply'}]);
   assert.deepEqual(target('round'),['rounds',R.round,{}]);
   assert.deepEqual(target('exchange'),['orders',R.exchange,{order_id:O(6),page:'exchanges'}]);
   assert.deepEqual(target('escalation'),['leadership',R.escalation,{order_id:O(7)}]);
   assert.deepEqual([target('cash'),target('stock')],[['peer-cash',R.cash,{}],['peer-stock',R.stock,{}]]);
   assert.deepEqual(target('balance'),['rewards',undefined,{search:'رنا'}]);
   assert.deepEqual(target('suggestion'),['catalogue',undefined,{page:'availability',search:'زيت اللوز'}]);
   assert.equal(by[N.unknown].target,null,'a kind nobody mapped is shown without a link, never with a wrong one');
   assert.ok(!JSON.stringify(r).includes('@test'),'no reader address leaves the server');
  });

  // A round that its captain closed is news: nothing in it waits for the administration.
  const WAITING=['cash','express','fresh','escalation','exchange','supply','withdrawal','payment','followup','decision','price'];
  await t.test('what still waits comes first, once for each record, and leaves when it is handled',async()=>{
   await as(admin);
   const r=await centre('all',0,5);
   assert.deepEqual(r.action.map(x=>x.id),WAITING.map(k=>N[k]),'the newest notice of each waiting record');
   assert.equal(r.action_count,WAITING.length);
   assert.ok(r.action.every(x=>x.needs_action&&x.target.route));
   const all=(await centre()).rows,flag=k=>all.find(x=>x.id===N[k]).needs_action;
   assert.deepEqual([flag('earlier'),flag('priced'),flag('paidWithdrawal'),flag('round'),flag('stock'),flag('plain'),flag('balance')],[true,false,false,false,false,false,false]);
   const first=await centre('action',0,5),rest=await centre('action',5,50);
   assert.deepEqual([first.total,...first.rows.map(x=>x.id),...rest.rows.map(x=>x.id)],[WAITING.length,...WAITING.map(k=>N[k])]);
   assert.deepEqual((await centre('all',5,5)).action,[],'the first page only');
   await raw(`update price_requests set status='approved' where id='${R.price}'`);
   await raw(`update naturecare_private.supervisor_escalations set closed_at=now(),close_note='عولج' where id='${R.escalation}'`);
   await as(admin);
   assert.deepEqual((await centre('action')).rows.map(x=>x.id),WAITING.filter(k=>!['price','escalation'].includes(k)).map(k=>N[k]));
   await assert.rejects(centre('nothing'),/تصنيف الإشعارات غير معروف/);
  });

  await t.test('the bell counts the unread of this account, and marking them read is safe to repeat',async()=>{
   await as(admin);
   const total=Object.keys(N).length,badge=await centre('all',0,0);
   assert.deepEqual([badge.unread,badge.rows,badge.action],[total,[],[]],'a limit of 0 is the bell: numbers only');
   assert.deepEqual(await read([N.plain]),{unread:total-1,marked:1});
   assert.deepEqual(await read([N.plain]),{unread:total-1,marked:0});
   const all=(await centre()).rows;
   assert.deepEqual([all.find(x=>x.id===N.plain).read,all.find(x=>x.id===N.price).read],[true,false]);
   assert.ok(!(await centre('unread')).rows.some(x=>x.id===N.plain));
   // A notice that arrived after the list was read stays unread.
   const until=all.find(x=>x.id===N.withdrawal).created_at,older=all.filter(x=>x.created_at<=until).length;
   assert.deepEqual(await read(null,until),{unread:total-older,marked:older-1});
   assert.equal((await read()).unread,0);
   await as(second);assert.equal((await centre()).unread,total,'another administrator reads for himself');
   await db.exec('reset role');
   assert.equal(await one("select count(*)::int from notifications where audience='captain' and cardinality(read_by)>0"),0,'the captain\'s own notices are not touched');
  });

  await t.test('an account sees and marks the notices of its own sections only',async()=>{
   await as(ordersDesk,'admin_notifications');
   const mine=await centre();
   assert.deepEqual(new Set(mine.rows.map(x=>x.id)),new Set(['plain','price','priced','exchange','fresh','express'].map(k=>N[k])));
   assert.deepEqual([mine.unread,mine.total],[6,6]);
   await as(ordersDesk,'admin_notifications_read');assert.deepEqual(await read(),{unread:0,marked:6});
   assert.deepEqual(await read([N.round,N.withdrawal]),{unread:0,marked:0},'an id from another section is ignored');
   await as(cash,'admin_notifications');
   assert.deepEqual(new Set((await centre()).rows.map(x=>x.id)),new Set(['withdrawal','paidWithdrawal','cash'].map(k=>N[k])),'peer cash, not peer stock');
   await as(captain);await assert.rejects(centre(),/يلزم حساب إدارة/);await assert.rejects(read(),/يلزم حساب إدارة/);
   await db.exec('reset role;set role anon');await assert.rejects(centre(),/permission denied/);await assert.rejects(read(),/permission denied/);
  });

  // Red step, run against 9bf7526c before the fix: no rows and an unread of 0, because the kind belonged to one section only.
  await t.test('an account with the finance section gets the payment requests it may decide',async()=>{
   const finance='notice-finance@test';await db.exec('reset role');await seedAccount(db,finance);
   await db.exec(`insert into admins(email,auth_user_id,perms) values('${finance}','${userId(finance)}',array['console:finance:read'])`);
   await as(finance,'admin_notifications');
   const r=await centre();
   assert.deepEqual([r.rows.map(x=>x.id),r.unread,r.action.map(x=>x.id)],[[N.payment],1,[N.payment]]);
   assert.deepEqual(r.rows[0].target,{route:'finance',id:R.payment},'the section it may open');
   await as(finance,'admin_notifications_read');assert.deepEqual(await read(),{unread:0,marked:1});
   await as(admin);
   assert.deepEqual((await centre()).rows.find(x=>x.id===N.payment).target,{route:'captain-requests',id:R.payment});
  });

  await t.test('a fast delivery waits for a full administrator, while its case is open, and only its own notices say so',async()=>{
   const state=async set=>raw(`update naturecare_private.express_contract set ${set} where id='${O(9)}'`);
   const top=async who=>{await as(who,'admin_notifications');const r=await centre();return [r.action.map(x=>x.id).filter(x=>[N.express,news].includes(x)),r.rows.find(x=>x.id===N.express).needs_action,r.rows.find(x=>x.id===news).needs_action];};
   // The trigger of the order writes its own news about it with the same kind and level.
   const [news]=await notice('status','الزبون لم يرد — طلب #9','',O(9),'warn');
   assert.deepEqual(await top(admin),[[N.express],true,false]);
   // An account of the orders reads both, and settles neither: the monitor is not open to it.
   assert.deepEqual(await top(ordersDesk),[[],false,false]);
   const desk=await centre('action');assert.deepEqual([desk.action_count,desk.rows.map(x=>x.id)],[2,[N.fresh,N.exchange]]);
   // An order that ended has nothing to settle, except a delivery the customer denies.
   for(const phase of ['cancelled','completed','returned']){await state(`phase='${phase}'`);assert.deepEqual(await top(admin),[[],false,false],phase);}
   await state("phase='completed',receipt='missing'");assert.deepEqual(await top(admin),[[N.express],true,false]);
   await state("phase='completed',receipt='missing',reviewed=now()");assert.deepEqual(await top(admin),[[],false,false]);
   await state("phase='regular',receipt=null,reviewed=null");assert.deepEqual(await top(admin),[[N.express],true,false]);
   await raw('delete from notifications where id=$1',[news]);
  });

  // Red step, run against 9bf7526c before the fix: the orders account was given the notice, because it names an order.
  await t.test('a kind nobody mapped is for full administrators only, even when it names an order',async()=>{
   const [stray]=await notice('something_new','نوع لا نعرفه','مبلغ',O(1));
   await as(ordersDesk,'admin_notifications');assert.ok(!(await centre()).rows.some(x=>x.id===stray));
   await as(ordersDesk,'admin_notifications_read');assert.deepEqual(await read([stray]),{unread:0,marked:0});
   await as(admin);
   assert.deepEqual((await centre()).rows.find(x=>x.id===stray).target,{route:'orders',id:O(1),order_id:O(1)});
  });

  // Red step, run against 9bf7526c before the fix: action_count 0 instead of 17, because the waiting records were looked for
  // among the newest 400 notices only.
  await t.test('waiting work stays on top however many notices came after it, and no kind of it is missed',async()=>{
   // The kinds the first fixture has no waiting record of; then 401 newer notices of an order that is with a captain.
   await raw(`update price_requests set status='pending' where id='${R.price}'`);
   await raw(`update naturecare_private.supervisor_escalations set closed_at=null,close_note=null where id='${R.escalation}'`);
   await raw(`insert into naturecare_private.order_edit_requests(id,order_id,captain_id,membership_id,items,created_at) values('${id(221)}','${O(1)}','${C}','${id(220)}','[{}]',now()-interval '1 day')`);
   await notice('order_edit','منتجات بانتظار تسعير المسوّقة','',O(1),'warn');await notice('followup_cancel_request','طلب إلغاء من الزبون','',O(5),'warning');await notice('new_order','طلب شخصي من الرصيد','',O(8));
   [,at]=await notice('supervisor_application','طلب مشرفة جديد: هبة');
   await raw(`insert into naturecare_private.supervisor_applications(id,user_id,name,phone,assignment_id,pinned,team_name,team_code,created_at) values('${id(222)}','${userId(second)}','هبة','0933000902','${id(6)}','{}','الورد','123456',$1)`,[at]);
   [,at]=await notice('team_request','طلب فريق إضافي: الندى');
   await raw(`insert into naturecare_private.team_requests(id,supervisor_auth_id,base_team_id,name,join_code,default_margin,pinned,created_at) values('${id(223)}','${userId(second)}','${id(6)}','الندى','123457',5,'{}',$1)`,[at]);
   await raw(`insert into naturecare_private.invest_deposits(id,user_id,role,channel,status,amount,currency,dest_code,dest_name) values('${id(224)}','${userId(second)}','marketer','shamcash','pending_review',50,'ل.س','c','n')`);
   await notice('invest_deposit','إيداع شام كاش بانتظار التحقق','NC-DEP-'+await one(`select deposit_no from naturecare_private.invest_deposits where id='${id(224)}'`)+' · رنا');
   [,at]=await notice('availability_inquiry','استعلام توفّر','بلسم · حلب · 2 قطعة');
   await raw(`insert into products(id,name,price) values('${id(225)}','بلسم',1)`);
   await raw(`insert into availability_inquiries(id,product_id,province_id,member_id,created_at) values('${id(226)}','${id(225)}','${id(227)}','${id(220)}',$1)`,[at]);
   await raw(`insert into notifications(audience,kind,level,title,body,order_id,created_at) select 'admin','staff_order','info','طلب جديد','','${O(1)}',now()-make_interval(secs=>g) from generate_series(1,401) g`);
   await db.exec('reset role');
   assert.deepEqual((await db.query(`select k.kind from naturecare_private.notice_kinds() k where k.waits and not exists(
     select from notifications n cross join lateral naturecare_private.notice_record(n) r where n.audience='admin' and n.kind=k.kind and r.waiting)`)).rows,[],'the check covers every kind that can wait');
   const every=(await db.query(`select id from (select distinct on (r.record_id) n.id,n.created_at from notifications n cross join lateral naturecare_private.notice_record(n) r
     where n.audience='admin' and r.waiting order by r.record_id,n.created_at desc) x order by created_at desc`)).rows.map(x=>x.id);
   await as(admin);const r=await centre('action',0,100);
   assert.deepEqual([r.action_count,r.rows.map(x=>x.id)],[every.length,every],'as if every notice had been asked');
  });

  await t.test('every kind the server sends to the administration is mapped, and the texts it is found by are still written',async()=>{
   await db.exec('reset role');
   const bodies=(await db.query("select p.proname name,p.prosrc src from pg_proc p join pg_namespace n on n.oid=p.pronamespace where n.nspname in ('public','naturecare_private')")).rows;
   const sent=new Set(bodies.flatMap(b=>[...b.src.matchAll(/notify\(\s*'admin'\s*,\s*null\s*,\s*'([a-z_]+)'/g)].map(m=>m[1])));
   const known=new Set((await db.query('select kind from naturecare_private.notice_kinds()')).rows.map(r=>r.kind));
   assert.ok(sent.size>=20);
   assert.deepEqual([...sent].filter(k=>!known.has(k)),[]);
   const src=name=>bodies.filter(b=>b.name===name).map(b=>b.src).join('');
   assert.ok(src('captain_cancel_withdrawal').includes("'ألغى الكابتن طلب القبض #' || w.request_no"));
   assert.ok(src('captain_return_withdrawal').includes("'أعاد الكابتن طلب القبض #'||w.request_no"));
   assert.ok(src('captain_supply_request').includes("'طلب توريد #' || saved.request_no"));
   assert.ok(src('exchange_api').includes("'تبديل #'||x.request_no"));
   assert.ok(src('invest_shamcash_submit').includes("'NC-DEP-' || d.deposit_no"));
   assert.ok(src('ledger_add').includes("'رصيد سالب: ' || naturecare_private.person_name(p_user)"));
   // The fast deliveries' own notices are told from the order's news by the words they begin with.
   const express=[...new Set(bodies.flatMap(b=>[...b.src.matchAll(/notify\(\s*'admin'\s*,\s*null\s*,\s*'status'\s*,\s*'warn'\s*,\s*'([^']+?) ?#?'/g)].map(m=>m[1])))].sort();
   assert.deepEqual(express,['اعتراض زبون','تحقق من التسليم','تصعيد اعتراض','متابعة تأكيد المنتجات والمبلغ','متابعة رسالة طلب','مراجعة Express','مراجعة التسليم'].sort());
   for(const title of express)assert.equal(await one(`select count(*)::int from naturecare_private.notice_record(jsonb_populate_record(null::notifications,$1))`,[JSON.stringify({kind:'status',level:'warn',title:title+' #9',order_id:O(9)})]),1,title);
  });
 }finally{await db.close();}
});
