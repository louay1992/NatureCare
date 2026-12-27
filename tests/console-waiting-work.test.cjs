// Work that waits is counted (console finding 44) on the real migration chain: exchanges, Express follow-up, incentive
// cycles, shipping, telecom and Sham Cash. Every number equals the list it opens, and an account gets only the numbers of
// sections it may open. The rows are written directly: the journeys themselves have their own tests.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('the home counts the work that waits, and each number opens exactly its list',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const owner='wait-owner@test',admin='wait-admin@test',ordersDesk='wait-orders@test',shipDesk='wait-shipping@test',homeOnly='wait-home@test',stranger='wait-other@test',captain='wait-captain@test';
 const as=async(email,rpc='',options={})=>{
  await db.exec('reset role;set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false),set_config('request.path',$2,false),set_config('request.method','POST',false)",[claims(email,userId(email),options),rpc?'/rpc/'+rpc:'']);
 };
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const waiting=async()=>Object.fromEntries((await one('select admin_waiting_work()')).items.map(x=>[x.id,x]));
 const queue=(mode,rest={})=>{const args={p_mode:mode,...Object.fromEntries(Object.entries(rest).map(([k,v])=>['p_'+k,v]))};
  return one(`select admin_exchange_queue(${Object.keys(args).map((k,i)=>k+'=>$'+(i+1))})`,Object.values(args));};
 try{
  const definitions=async()=>(await db.query(`select p.oid::regprocedure::text name,pg_get_functiondef(p.oid) body,p.proacl::text acl
    from pg_proc p where p.proname in ('admin_shipping_orders','telecom_panel','admin_incentive_board') order by 1`)).rows;
  let before;
  await bootstrap(db,{beforeMigration:async file=>{if(file.endsWith('_console_waiting_work.sql'))before=await definitions();}});
  for(const email of [owner,admin,ordersDesk,shipDesk,homeOnly,stranger,captain])await seedAccount(db,email);
  let n=7000;const next=()=>id(n++);
  const C=[id(11),id(12),id(13),id(14)],company=id(20),product=id(21),provider=id(30),exchanges=[];
  const order=(extra='',values='')=>{const o=next();return [o,`insert into orders(id,customer_name,customer_phone,captain_id${extra&&','+extra}) values('${o}','ليان','0933000900','${C[0]}'${values&&','+values});`];};
  const exchange=(status,{shipping=false,due="now()+interval '3 days'"}={})=>{const [o,sql]=order('status',"'delivered'"),x=next();exchanges.push(x);
   return sql+`insert into naturecare_private.exchanges(id,request_id,actor_id,order_id,item_id,product_id,qty,reason,solution,shipping,note,quote,customer_delta,due_at,status)
    values('${x}','${next()}','${userId(stranger)}','${o}','${next()}','${product}',1,'preference','other',${shipping},'ملاحظة','{}',0,${due},'${status}');`;};
  const express=(phase,extra={})=>{const [o,sql]=order('status',phase==='completed'?"'delivered'":"'assigned'"),columns={approval:"'pending'",...extra};
   return sql+`insert into naturecare_private.express_contract(id,seller,policy,selection,payer,extra,original_total,base_fee,base_profit,phase,products,required,${Object.keys(columns)})
    values('${o}','${userId(stranger)}','{"alert_minutes":30,"pin_required":false,"cooldown":5}','{}','regular',0,10,0,0,'${phase}','[]',false,${Object.values(columns)});`;};
  const ship=(stage,extra={},status='assigned')=>{const columns={shipping_company_id:`'${company}'`,fulfillment_type:"'shipping'",fulfillment:"'shipping'",shipping_stage:`'${stage}'`,status:`'${status}'`,...extra};
   return order(Object.keys(columns).join(','),Object.values(columns).join(','))[1];};
  const transfer=(status,extra={})=>{const x=next(),columns={vendor_refunded:'false',created_at:'now()',provider_order_id:`'P${n}'`,...extra};
   return `insert into naturecare_private.telecom_transfers(id,request_id,user_id,role,full_name,service,provider_id,amount,phone,cost,bps,step,price,version,balance_before,balance_after,status,${Object.keys(columns)})
    select '${x}','${next()}','${userId(stranger)}','marketer','ليان','syriatel','${provider}',100,'0933000900',100,0,1,p,'${next()}',1000,1000-p,'${status}',${Object.values(columns)} from naturecare_private.telecom_sale('syriatel',100,0,1) p;`
    +`insert into naturecare_private.telecom_dispatch(id,alias,product_name,quantity,unit_price,issue) values('${x}','a','b',1,1,${extra.issue||'null'});`;};
  const verify=()=>{const sql=transfer('wait');return sql.replace(/1,1,null\);$/,"1,1,'verification');");};
  const intent=(status,amount,kind='deposit')=>`insert into naturecare_private.tsa_intents(id,actor,kind,amount,wallet,code,target,status) values('${next()}','${next()}','${kind}',${amount},'w','c${n}','{"subject":"${next()}"}','${status}');`;
  const cycle=(cap,from,to)=>{const c=next();return [c,`insert into naturecare_private.captain_incentive_cycles(id,cycle_no,captain_id,starts_at,ends_at,tiers,plan_source,sla_hours,currency)
    values('${c}',1,'${cap}',now()+interval '${from}',now()+interval '${to}','[{"key":"bronze","min":50,"per_order":100,"bonus":0}]','global',48,'ل.س');`];};
  const statement=(c,cap,status)=>{const s=next();return [s,`insert into naturecare_private.captain_incentive_statements(id,captain_id,status,summary,orders,fingerprint,currency,cycle_id,approved_at)
    values('${s}','${cap}','${status}',naturecare_private.incentive_summary('${c}',now()),'[]','f','ل.س','${c}',${status==='approved'?'now()':'null'});`];};
  const c1=cycle(C[0],'-40 days','-10 days'),c2=cycle(C[1],'-40 days','-10 days'),c3=cycle(C[2],'-40 days','-10 days'),c4=cycle(C[3],'-5 days','25 days');
  const s2=statement(c2[0],C[1],'review'),s3=statement(c3[0],C[2],'approved');
  await db.exec(`insert into subscription_owners(user_id) values('${userId(owner)}') on conflict do nothing;
   insert into admins(email,auth_user_id,perms) values('${owner}','${userId(owner)}',null),('${admin}','${userId(admin)}',null),
    ('${ordersDesk}','${userId(ordersDesk)}',array['console:home:read','console:orders:read']),
    ('${shipDesk}','${userId(shipDesk)}',array['console:home:read','console:shipping:read']),
    ('${homeOnly}','${userId(homeOnly)}',array['console:home:read']);
   insert into captains(id,name) values('${C[0]}','سامي'),('${C[1]}','نور'),('${C[2]}','رامي'),('${C[3]}','هادي');
   update captains set auth_user_id='${userId(captain)}',email='${captain}' where id='${C[0]}';
   insert into products(id,name,price) values('${product}','زيت',1);
   insert into shipping_companies(id,name) values('${company}','القدموس');
   insert into naturecare_private.telecom_providers(id,name,mode) values('${provider}','وسيط الاختبار','credit');
   set session_replication_role=replica;
   ${exchange('review',{due:"now()-interval '1 hour'"})}${exchange('info',{due:"now()+interval '5 hours'"})}${exchange('review')}
   ${exchange('ready')}${exchange('assigned',{shipping:true})}${exchange('assigned')}${exchange('closed',{due:"now()-interval '9 days'"})}
   ${express('offered',{offered_until:"now()+interval '10 minutes'"})}${express('regular',{approval:"'dispute'",readiness:"'call'"})}
   ${express('completed',{receipt:"'missing'"})}${express('completed',{approval:"'dispute'"})}${express('regular')}
   ${ship('delivered_by_carrier',{payment_method:"'shamcash_prepaid'",payment_status:"'paid'",delivery_fee:'25'},'delivered')}
   ${ship('delivered_by_carrier',{payment_method:"'shamcash_prepaid'",payment_status:"'paid'",delivery_fee:'15',officer_fee_paid_at:'now()'},'delivered')}
   ${ship('return_received',{return_loss_bearer:"'naturecare'",return_loss_amount:'9'},'returned')}
   ${ship('awaiting_confirmation',{payment_method:"'shamcash_prepaid'",payment_status:"'awaiting'",total:'70'})}
   ${ship('awaiting_handoff',{payment_method:"'shamcash_prepaid'",payment_status:"'awaiting'",tsa_managed:'true'})}
   ${ship('arrived',{shipping_handed_at:"now()-interval '8 days'"},'in_delivery')}${ship('in_transit',{shipping_handed_at:"now()-interval '20 days'"},'in_delivery')}
   ${ship('in_transit',{shipping_handed_at:"now()-interval '1 day'"},'in_delivery')}
   ${transfer('wait')}${verify()}${transfer('wait',{created_at:"now()-interval '3 hours'"})}
   ${transfer('refunded')}${transfer('refunded',{vendor_refunded:'true'})}
   ${intent('review',40)}${intent('review',60,'captain')}${intent('pending',5)}
   insert into naturecare_private.tsa_links(captain,actor,sender) values('${C[0]}','${userId(captain)}','${'ab'.repeat(16)}');
   ${c1[1]}${c2[1]}${c3[1]}${c4[1]}${s2[1]}${s3[1]}
   insert into naturecare_private.captain_incentive_ledger(id,captain_id,month,statement_id,kind,amount,currency,dedupe_key) values('${next()}','${C[2]}','2026-11-01','${s3[0]}','accrual',500,'ل.س','k1');
   insert into marketer_memberships(id,auth_user_id,team_id,province_id,name,phone,status) values('${id(40)}','${userId(stranger)}','${id(41)}','${id(42)}','رنا علي','0933111222','approved');
   update admins set name='محمد المدير' where auth_user_id='${userId(admin)}';
   update orders set membership_id='${id(40)}',customer_name='هالة',customer_phone='0944555666' where id=(select order_id from naturecare_private.exchanges where id='${exchanges[4]}');
   update naturecare_private.exchanges set owner_id='${userId(admin)}',lot='LOT-77',carrier_name='القدموس',tracking='TRK-9',reason='defect',photos='{p}' where id='${exchanges[4]}';
   set session_replication_role=origin;`);

  await t.test('exchanges: what is due, what needs a step and what is under review, equal to the desk',async()=>{
   const {filtered}=await import('../console-exchange-views.js');
   await as(admin);
   const w=await waiting(),desk=await one(`select exchange_api('list','{"role":"admin","offset":0}')`);
   assert.equal(desk.length,7);
   assert.deepEqual([w.exchanges_due.count,w.exchanges_due.late,w.exchanges_due.tone],[2,1,'red']);
   assert.deepEqual([w.exchanges_action.count,w.exchanges_review.count],[2,3]);
   for(const [item,mode] of [['exchanges_due','urgent'],['exchanges_action','action'],['exchanges_review','pending']]){
    const list=await queue(mode);
    assert.deepEqual(w[item].filter,{page:'exchanges',mode});
    assert.equal(w[item].route,'orders');
    assert.deepEqual(list.rows.map(x=>x.id).sort(),filtered(desk,{mode,search:''}).map(x=>x.id).sort(),mode+' keeps the rule the desk already shows');
    assert.deepEqual([list.total,list.counts[mode]],[w[item].count,w[item].count]);
   }
   assert.deepEqual((await queue('urgent')).rows.map(x=>x.id),exchanges.slice(0,2),'the nearest deadline first');
   const second=await queue('pending',{offset:1,limit:1});
   assert.deepEqual([second.total,second.rows.length],[3,1]);
   // Every word the desk already finds a case by: its number, order, customer, seller, follow-up owner, product, lot, carrier, waybill.
   const ids=rows=>rows.map(x=>x.id).sort(),marked=desk.find(x=>x.id===exchanges[4]);
   for(const search of ['EX-'+marked.request_no,'#'+marked.order_no,'هالة','0944555666','رنا','محمد المدير','زيت','lot-77','القدموس','TRK-9','لا أحد'])
    assert.deepEqual(ids((await queue('all',{search})).rows),ids(filtered(desk,{search})),search);
   // Its three selects, over every case and not only the loaded ones; an empty choice is no filter.
   for(const [mode,choice,count] of [['all',{status:'review'},2],['all',{transport:'shipping'},1],['pending',{transport:'delivery'},3],['all',{reason:'preference'},6],
     ['action',{status:'assigned',transport:'shipping',reason:'defect',search:'رنا'},1],['all',{status:'',transport:'',reason:''},7]]){
    const list=await queue(mode,choice);
    assert.deepEqual(ids(list.rows),ids(filtered(desk,{search:'',mode:mode==='all'?'':mode,...choice})),JSON.stringify(choice));
    assert.deepEqual([list.total,list.counts.all],[count,7],'the buttons keep counting every case');
   }
   await assert.rejects(queue('all',{transport:'air'}),/طريقة التنفيذ غير معروفة/);
   await assert.rejects(queue('nothing'),/حالة التبديل غير معروفة/);
  });

  await t.test('Express: one line for the follow-up, with the tasks the monitor filters by',async()=>{
   await as(admin);
   const w=(await waiting()).express,read=await one(`select express_admin('read','{"queue":"active"}')`);
   // The console's own task keys (console-express.js, monitor).
   const keys={risk:o=>o.response.risk,issue:o=>['dispute','unknown'].includes(o.approval)||o.phase==='review',
    receipt:o=>['missing','different'].includes(o.receipt)&&!o.reviewed,call:o=>o.response.readiness==='call'&&!o.response.ready_seen};
   assert.deepEqual(w.parts,{risk:1,issue:1,receipt:1,call:1});
   for(const [key,is] of Object.entries(keys))assert.equal(read.orders.filter(is).length,w.parts[key],key);
   assert.equal(w.count,read.orders.filter(o=>Object.values(keys).some(is=>is(o))).length,'an order with two tasks is one order');
   assert.deepEqual([w.count,w.tone,w.route,w.filter],[3,'red','coverage',{page:'express',task:'waiting'}]);
  });

  await t.test('incentives: the cycles that wait for a statement, a decision or a payment',async()=>{
   await as(admin);
   const w=await waiting();
   assert.deepEqual([w.incentives_ready.count,w.incentives_review.count,w.incentives_approved.count,w.incentives_approved.amount],[1,1,1,500]);
   for(const state of ['ready','review','approved']){
    const board=await one('select admin_incentive_board($1)',[state]);
    assert.deepEqual([w['incentives_'+state].count,w['incentives_'+state].filter,w['incentives_'+state].route],[board.total,{status:state},'incentives']);
   }
   assert.equal(w.incentives_review.names,'نور');
   // An objection waits in a running cycle too: only the board's own new filter shows it.
   assert.equal(w.incentives_objections,undefined);
   const o=next();
   await db.exec(`reset role;set session_replication_role=replica;
    insert into orders(id,customer_name,customer_phone,status,captain_id,created_at) values('${o}','ليان','0933000900','assigned','${C[3]}',now()-interval '3 days');
    insert into naturecare_private.captain_incentive_objections(id,captain_id,order_id,note,cycle_id) values('${next()}','${C[3]}','${o}','الزبون أجّل','${c4[0]}');
    set session_replication_role=origin;`);
   await as(admin);
   const item=(await waiting()).incentives_objections,board=await one("select admin_incentive_board('objections')");
   assert.deepEqual([item.count,item.names,item.filter,board.total,board.rows[0].name],[1,'هادي',{status:'objections'},1,'هادي']);
  });

  await t.test('shipping: fees and losses to pay, transfers to confirm, parcels past their days',async()=>{
   await as(admin);
   const w=await waiting(),overview=await one('select admin_shipping_overview()');
   const sum=rows=>[rows.reduce((a,x)=>a+x.orders,0),rows.reduce((a,x)=>a+Number(x.total),0)];
   assert.deepEqual([w.shipping_fees.count,w.shipping_fees.amount],[1,25]);
   assert.deepEqual([w.shipping_fees.count,w.shipping_fees.amount],sum(overview.officer_fees));
   assert.deepEqual([w.shipping_losses.count,w.shipping_losses.amount],sum(overview.reimbursements));
   assert.deepEqual([w.shipping_fees.filter,w.shipping_losses.filter],[{tab:'settlements'},{tab:'settlements'}]);
   assert.deepEqual([w.shipping_payments.count,w.shipping_payments.amount,w.shipping_due.count,w.shipping_due.late,w.shipping_due.tone],[1,70,2,1,'red']);
   for(const key of ['payment','due']){
    const list=await one('select admin_shipping_orders($1)',[JSON.stringify({waiting:key})]);
    const item=w[key==='due'?'shipping_due':'shipping_payments'];
    assert.deepEqual([list.total,list.rows.length,item.filter],[item.count,item.count,{tab:'orders',waiting:key}]);
   }
   const due=await one(`select admin_shipping_orders('{"waiting":"due"}')`);
   assert.ok(due.rows.every(x=>x.due.state));
   assert.equal((await one(`select admin_shipping_orders('{}')`)).total,8,'without the filter the list is as it was');
   assert.equal((await one(`select admin_shipping_orders('{"waiting":""}')`)).total,8);
  });

  // Red step, run against 9bf7526c before the fix: 16 calls instead of 10, one for every order and not only the open ones.
  await t.test('the shipping list never runs the waiting rule on a closed order',async()=>{
   // The closed ones are all the shipping orders ever made, and a closed order waits for nothing.
   await db.exec("reset role;set track_functions='all';begin");
   await as(admin);await one(`select admin_shipping_orders('{"waiting":"due"}')`);await db.exec('reset role');
   const calls=await one("select calls::int from pg_stat_xact_user_functions where funcname='shipping_waits'");
   await db.exec('commit;reset track_functions');
   assert.equal(calls,10,'five open orders, for the number and for the page');
  });

  await t.test('telecom and Sham Cash: for the owner after the second step only',async()=>{
   await as(owner);
   const w=await waiting();
   const panel=filters=>one('select telecom_panel($1,$2)',[provider,JSON.stringify(filters)]);
   for(const [item,key,count] of [['telecom_review','review',2],['telecom_credit','credit',1]]){
    assert.deepEqual([w[item].count,w[item].route,w[item].filter],[count,'telecom',{provider,waiting:key}]);
    const list=await panel(w[item].filter);
    assert.deepEqual([list.orders_total,list.orders.length],[count,count]);
   }
   assert.equal(w.telecom_credit.amount,(await panel({})).summary.pending_credit);
   assert.equal((await panel({})).orders_total,5,'without the filter the panel is as it was');
   const treasury=await one(`select owner_tsa('list','{"status":"review"}')`);
   assert.deepEqual([w.tsa_review.count,w.tsa_review.amount,w.tsa_review.route,w.tsa_review.filter],[treasury.review,100,'tsa',{status:'review'}]);
   assert.equal(treasury.items.length,2);
   assert.deepEqual([w.tsa_links.count,w.tsa_links.filter],[treasury.links.length,{section:'links'}]);
   await as(owner,'',{aal:'aal1'});
   assert.ok(!Object.keys(await waiting()).some(k=>/^(telecom|tsa)/.test(k)),'the owner before the second step');
   await as(admin);
   const plain=Object.keys(await waiting());
   assert.ok(plain.includes('express')&&!plain.some(k=>/^(telecom|tsa)/.test(k)),'an administrator who is not the owner');
  });

  // Red step, run in a scratch copy against 243f9ebb, before the queue read the typed text with the helpers of
  // 20261230030500_console_search.sql: «هاله» did not find the case of «هالة».
  await t.test('the desk finds a case however the number, the phone or the name is typed',async()=>{
   await as(admin);
   const [desk]=(await queue('all',{search:'TRK-9'})).rows,arabic=n=>String(n).replace(/\d/g,d=>String.fromCharCode(1632+ +d));
   const found=async search=>(await queue('all',{search})).rows.map(x=>x.id);
   for(const search of ['هاله','رنا على','محمّد المدير','القـدموس','ex-'+arabic(desk.request_no),'#'+arabic(desk.order_no),'# '+desk.order_no,'lot-٧٧',
     '+963 944 555 666','00963944555666','0944-555-666','٠٩٤٤٥٥٥٦٦٦','944555666'])assert.ok((await found(search)).includes(desk.id),search);
   for(const phone of ['+963944555666','0944 555 666'])assert.deepEqual(await found(phone),[desk.id],phone+' and nobody else');
   for(const signs of ['%','.*','^','(?i)x'])assert.deepEqual(await found(signs),[],signs);
   // The phone of an order may be stored with the country code and spaces.
   await db.exec(`reset role;set session_replication_role=replica;update orders set customer_phone='+963 944 777 888' where id='${desk.order_id}';set session_replication_role=origin;`);
   await as(admin);
   for(const phone of ['0944777888','+963 944 777 888'])assert.deepEqual(await found(phone),[desk.id],phone);
  });

  // Red step, run in a scratch copy against 243f9ebb, before the three lists were written again from their definitions after
  // 20261230030500_console_search.sql: {waiting:'due'} with «ليـان» counted 0 instead of 2.
  await t.test('what waits and what is typed narrow the same list together',async()=>{
   await as(admin);
   const total=async(rpc,...args)=>{const r=await one(`select ${rpc}(${args.map((_,i)=>'$'+(i+1))})`,args);return r.total??r.orders_total;};
   for(const [search,count] of [['ليـان',2],['+963 933 000 900',2],['هبة',0]])
    assert.equal(await total('admin_shipping_orders',JSON.stringify({waiting:'due',search})),count,search);
   assert.deepEqual([await total('admin_incentive_board','objections',null,'هادى'),await total('admin_incentive_board','objections',null,'نور')],[1,0]);
   await as(owner);
   for(const [q,count] of [['ليـان',2],['٠٩٠٠',2],['هبة',0]])assert.equal(await total('telecom_panel',provider,JSON.stringify({waiting:'review',q})),count,q);
  });

  await t.test('an account gets the numbers of its own sections, urgent first, and nobody else gets any',async()=>{
   const ids=async email=>{await as(email,'admin_waiting_work');return Object.keys(await waiting()).sort();};
   assert.deepEqual(await ids(ordersDesk),['exchanges_action','exchanges_due','exchanges_review']);
   assert.deepEqual(await ids(shipDesk),['shipping_due','shipping_fees','shipping_losses','shipping_payments']);
   assert.deepEqual(await ids(homeOnly),[]);
   for(const email of [stranger,captain]){await as(email,'admin_waiting_work');await assert.rejects(waiting(),/يلزم حساب إدارة/);}
   await as(shipDesk,'admin_exchange_queue');await assert.rejects(queue('urgent'),/لا صلاحية لقراءة الطلبات/);
   await as(ordersDesk,'admin_exchange_queue');assert.equal((await queue('urgent')).total,2);
   await as(admin);
   const tones=(await one('select admin_waiting_work()')).items.map(x=>x.tone);
   assert.deepEqual(tones,[...tones].sort((a,b)=>['red','amber','blue'].indexOf(a)-['red','amber','blue'].indexOf(b)));
   await db.exec('reset role;set role anon');await assert.rejects(waiting(),/permission denied/);await assert.rejects(queue('urgent'),/permission denied/);
  });

  await t.test('work that is done leaves the list',async()=>{
   await db.exec('reset role');
   await db.exec(`set session_replication_role=replica;update naturecare_private.exchanges set status='closed' where true;
    update public.orders set officer_fee_paid_at=now(),return_reimbursed_at=now(),payment_status='paid',shipping_handed_at=now() where fulfillment_type='shipping';
    update naturecare_private.express_contract set phase='completed',reviewed=now() where true;
    delete from naturecare_private.captain_incentive_ledger where true;delete from naturecare_private.captain_incentive_statements where true;delete from naturecare_private.captain_incentive_objections where true;
    update naturecare_private.captain_incentive_cycles set ends_at=now()+interval '1 day' where true;
    set session_replication_role=origin;`);
   await as(admin);assert.deepEqual(await waiting(),{});
  });

  await t.test('the way back restores the three lists as they were',async()=>{
   await db.exec('reset role');
   await db.exec(fs.readFileSync(path.join(__dirname,'../docs/verification/console-waiting-work-rollback.sql'),'utf8'));
   assert.deepEqual(await definitions(),before);
   assert.equal(await one("select count(*)::int from pg_proc where proname in ('admin_waiting_work','admin_exchange_queue','exchange_waits','shipping_waits','telecom_waits')"),0);
  });
 }finally{await db.close();}
});
