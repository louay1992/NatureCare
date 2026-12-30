// The captain closes his round himself (owner, 29 December 2026). Its statement is complete at that moment: the orders he
// delivered, the cash that must be with him, his count of it, his wages and the movements of the round. Nobody reviews or
// approves it; the console reads the statements and changes nothing in them.
// On the real migration chain, each test with captains of its own.
const {test,before,after}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {randomUUID}=require('node:crypto');
const {consolePeople,id,uid,email}=require('./support/console-people.cjs');
const {bootstrap,seedAccount}=require('./database-fixture.cjs');

let world,n=500;
before(async()=>{world=await consolePeople();});
after(()=>world?.db.close());

// The clock of the test database counts whole milliseconds, and a round holds what came before its own moment.
const tick=()=>new Promise(done=>setTimeout(done,3));
async function captain(){
 const who='round-captain-'+(++n);
 await world.db.exec('reset role');
 await seedAccount(world.db,email(who),uid(who));
 await world.raw('insert into captains(id,name,phone,email,warehouse_id,auth_user_id) values($1,$2,$3,$4,$5,$6)',
  [id(n),'كابتن '+n,'0944'+String(n).padStart(6,'0'),email(who),id(11),uid(who)]);
 return {who,id:id(n),call:async(fn,args)=>{if(fn.includes('round'))await tick();return world.call(who,fn,args);}};
}
// An order out with him: the products and his wage, both paid by the customer.
async function order(cap,{price=100000,fee=10000,method='cash'}={}){
 const o=id(++n);
 await world.raw(`insert into orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,delivery_fee,total,payment_method)
  values($1,$2,$3,$4,'in_delivery',$5,$5,$6,$7,$8)`,[o,'زبون '+n,'0933'+String(n).padStart(6,'0'),cap.id,price,fee,price+fee,method]);
 return o;
}
async function deliver(cap,values){const o=await order(cap,values);await cap.call('deliver_order',{p_order:o});return o;}
const close=async(cap,args={})=>cap.call('captain_close_round',{p_request:randomUUID(),p_expected_last_seq:(await cap.call('captain_round_preview')).last_seq,...args});

test('closing a round is complete at once and waits for nobody',async()=>{
 const cap=await captain();
 await deliver(cap);
 const round=await close(cap);
 assert.equal(round.status,'closed');
 assert.equal((await cap.call('captain_round_preview')).previous.status,'closed');
 assert.equal((await world.call('full','admin_rounds',{p_captain:cap.id})).open,0,'nothing waits in the console');
});

test('the administration has nothing to review: an older console is told so, and the round stays as he closed it',async()=>{
 const cap=await captain();
 await deliver(cap);
 const round=await close(cap);
 await assert.rejects(world.call('full','admin_ack_round',{p_id:round.id,p_note:'مطابق'}),/إغلاق الجولة إجراء يخص الكابتن/);
 const [kept]=await cap.call('captain_rounds');
 assert.deepEqual([kept.status,kept.admin_note,kept.acknowledged_at],['closed',null,null]);
});

// Movements and orders written as they are, without what writes them.
const plain=async(table,rows)=>{
 await world.db.exec('reset role; set session_replication_role=replica');
 try{for(const row of rows)await world.db.query(`insert into ${table}(${Object.keys(row)}) values(${Object.keys(row).map((_,i)=>'$'+(i+1))})`,Object.values(row));}
 finally{await world.db.exec('set session_replication_role=origin');}
};
const moves=(cap,rows)=>plain('naturecare_private.custody_entries',rows.map(r=>({captain_id:cap.id,at:new Date().toISOString(),currency:'ل.س',...r})));

test('every kind of movement has a line, so the lines of the statement add up to what he owes',async()=>{
 const cap=await captain();
 const [{def}]=await world.raw(`select pg_get_constraintdef(oid) def from pg_constraint where conname='custody_entries_kind_check'`);
 const kinds=[...new Set([...def.matchAll(/'([a-z_]+)'::text/g)].map(found=>found[1]))];
 await moves(cap,kinds.map((kind,i)=>({kind,amount:2**i,invest_deposit_id:kind.startsWith('invest')?randomUUID():null,telecom_id:kind==='telecom'?randomUUID():null})));
 const m=(await cap.call('captain_round_preview')).money;
 assert.equal(m.closing,2**kinds.length-1);
 assert.equal(m.opening+m.collections+m.adjustments-m.pickups-m.payments-m.wallet_fees+m.peer_in-m.peer_out+m.invest_deposits
  +m.exchange_cash-m.exchange_fees-m.reward_delivery_fees+m.telecom-m.incentives,m.closing);
});

// Cash he declared to the administration, and cash on its way to a colleague: handed over, or only set aside.
const pay=(cap,amount,args={})=>cap.call('captain_payment_request_submit',{p_id:randomUUID(),p_kind:'transfer',p_method:'cash',p_amount:amount,p_note:'سلّمتها للمكتب',...args});
const transfer=(cap,amount,handed)=>plain('naturecare_private.peer_transfers',[{id:randomUUID(),kind:'cash',sender_id:cap.id,receiver_id:id(21),
 sender_name:'كابتن',receiver_name:'سامي',status:'pending',revision:1,amount,currency:'ل.س',handed_over:handed}]);

test('the cash that must be with him leaves out what he handed over, until it is confirmed or comes back to him',async()=>{
 const cap=await captain();
 await deliver(cap,{price:150000});
 await pay(cap,30000);
 await transfer(cap,20000,true);
 await transfer(cap,7000,false);
 const {cash}=await cap.call('captain_round_preview');
 assert.deepEqual([cash?.custody,cash?.handed,cash?.given,cash?.held],[150000,30000,20000,100000]);
});

test('shipping money stands apart from the money of the round',async()=>{
 const cap=await captain();
 await deliver(cap,{price:60000});
 await moves(cap,[{kind:'collection',amount:40000,scope:'shipping',order_id:randomUUID()}]);
 await pay(cap,10000,{p_scope:'shipping'});
 const {cash}=await cap.call('captain_round_preview');
 assert.deepEqual([cash?.custody,cash?.shipping,cash?.held,cash?.shipping_held],[100000,40000,60000,30000]);
});

test('money that customers sent to his own Sham Cash account is not looked for among the notes',async()=>{
 const cap=await captain();
 await deliver(cap,{price:100000});
 await deliver(cap,{price:50000,fee:5000,method:'shamcash_cod'});
 const {cash}=await cap.call('captain_round_preview');
 assert.deepEqual([cash?.held,cash?.sham,cash?.pocket],[150000,50000,100000]);
});

test('his wages are those of the work of this round: orders, also one returned after he delivered it, pickups, gifts, exchanges and the incentive',async()=>{
 const cap=await captain();
 await deliver(cap,{fee:9000});
 await close(cap);
 await deliver(cap,{fee:10000});
 await deliver(cap,{fee:5000,method:'shamcash_cod'});
 const back=await deliver(cap,{fee:3000});
 await world.raw(`update orders set status='returned' where id=$1`,[back]);
 const now=new Date().toISOString(),pickup=randomUUID();
 const written={customer_name:'زبون',customer_phone:'0933999999',captain_id:cap.id,status:'delivered',delivered_at:now,items_total:60000,total:60000};
 await plain('orders',[{...written,order_source:'personal_wallet',delivery_fee:2500,owed_amount:0},
  {...written,fulfillment_type:'shipping',shipping_company_id:randomUUID(),shipping_stage:'delivered_by_carrier',delivery_fee:8000}]);
 await plain('naturecare_private.withdrawals',[{id:pickup,user_id:uid('marketer'),amount:50000,fee:2000,status:'paid',delivered_by_captain:cap.id,decided_at:now}]);
 await moves(cap,[{kind:'pickup_payout',amount:-50000,withdrawal_id:pickup},{kind:'reward_delivery_fee',amount:-1500,reward_claim_id:randomUUID()},
  {kind:'exchange_fee',amount:-700,exchange_id:randomUUID()},{kind:'incentive_offset',amount:-400,incentive_entry_id:randomUUID()}]);
 const {wages}=await cap.call('captain_round_preview');
 assert.deepEqual(wages,{orders:20500,pickups:2000,gifts:1500,exchanges:700,incentives:400,total:25100,sham:5000,sales:0});
});

test('each delivered order says how its money came, and his wage in it',async()=>{
 const cap=await captain();
 await deliver(cap);
 await deliver(cap,{price:50000,fee:5000,method:'shamcash_cod'});
 const written={customer_name:'زبون',customer_phone:'0933999998',captain_id:cap.id,status:'delivered',delivered_at:new Date().toISOString(),items_total:60000,total:60000};
 await plain('orders',[{...written,tsa_managed:true,payment_method:'shamcash_cod',payment_status:'paid',delivery_fee:7000,owed_amount:-7000},
  {...written,order_source:'personal_wallet',delivery_fee:2500,owed_amount:0},
  {...written,fulfillment_type:'shipping',shipping_company_id:randomUUID(),shipping_stage:'delivered_by_carrier',delivery_fee:8000}]);
 const {delivered}=await cap.call('captain_round_preview');
 assert.deepEqual(delivered.map(o=>[o.method,o.amount,o.fee]).sort(),[['admin',-7000,7000],['cash',100000,10000],['sham',50000,5000],['shipping',60000,0],['wallet',0,2500]]);
});

test('the statement keeps the movements of the round, the newest first, each with what he owed after it',async()=>{
 const cap=await captain(),before=new Date(Date.now()-48*36e5).toISOString();
 await moves(cap,[{kind:'collection',amount:5000,at:before}]);
 await deliver(cap);
 await moves(cap,[{kind:'admin_payment',amount:-20000,note:'دفعة'}]);
 const {snapshot}=await close(cap);
 assert.deepEqual(snapshot.operations?.map(m=>[m.kind,m.title,m.party,m.amount,m.after]),
  [['admin_payment','تسديد للإدارة','الإدارة',-20000,85000],['collection','تحصيل طلب','زبون '+n,100000,105000]]);
 assert.equal(snapshot.operations_count,2);
});

test('a round of very many movements keeps the last 300 and says how many there were',async()=>{
 const cap=await captain();
 await moves(cap,Array.from({length:301},(_,i)=>({kind:'collection',amount:i+1})));
 const s=await cap.call('captain_round_preview');
 assert.deepEqual([s.operations?.length,s.operations_count,s.operations?.[0].amount,s.operations?.[0].after],[300,301,301,301*151]);
});

test('counted with his own money, the drawer also holds his wages and what the administration owed him when the round began',async()=>{
 const cap=await captain();
 await moves(cap,[{kind:'collection_adjust',amount:-10000,at:new Date(Date.now()-48*36e5).toISOString()}]);
 await deliver(cap,{price:100000,fee:12000});
 const {cash}=await cap.call('captain_round_preview');
 assert.deepEqual([cash.held,cash.own],[90000,22000]);
});

// A transfer to the administration out of his Sham Cash account, with its state; a settled one leaves what he owes.
const shamPay=async(cap,amount,values={})=>{const r={id:randomUUID(),captain_id:cap.id,actor_id:uid(cap.who),kind:'transfer',method:'shamcash',amount,scope:'delivery',...values};
 await plain('naturecare_private.captain_payment_requests',[r]);return r.id;};

test('what is in his Sham Cash account passes from one round to the next, and each transfer out of it is taken once',async()=>{
 const cap=await captain();
 await deliver(cap,{price:100000});
 await deliver(cap,{price:50000,method:'shamcash_cod'});
 await close(cap);
 await deliver(cap,{price:20000,method:'shamcash_cod'});
 const sent=await shamPay(cap,30000),lost=await shamPay(cap,5000);
 const second=(await close(cap)).snapshot.cash;
 assert.deepEqual([second.held,second.sham,second.pocket],[135000,35000,100000]);
 await world.raw(`set session_replication_role=replica`);
 await world.raw(`update naturecare_private.captain_payment_requests set status='approved',payment_id=gen_random_uuid(),decided_at=clock_timestamp() where id=$1`,[sent]);
 await world.raw(`update naturecare_private.captain_payment_requests set status='rejected',decided_at=clock_timestamp() where id=$1`,[lost]);
 await world.raw(`set session_replication_role=origin`);
 await moves(cap,[{kind:'admin_payment',amount:-30000}]);
 const {cash}=await cap.call('captain_round_preview');
 assert.deepEqual([cash.held,cash.sham,cash.pocket],[140000,40000,100000],'the settled one is not taken again, the refused one is back');
});

test('his count of the cash is kept with the statement, and its difference from what must be with him',async()=>{
 const cap=await captain();
 await deliver(cap,{price:100000});
 await deliver(cap,{price:50000,method:'shamcash_cod'});
 const round=await close(cap,{p_count:{notes:{5000:18,1000:5,500:0},sham:50000,expected:150000}});
 const kept={notes:{5000:18,1000:5},cash:95000,sham:50000,own:false,expected:150000,total:145000,gap:-5000};
 assert.deepEqual([round.cash_count,(await cap.call('captain_rounds'))[0].cash_count],[kept,kept]);
});

test('a sum that is no longer the one he was shown is not closed: a payment he declared meanwhile changes it without a movement',async()=>{
 const cap=await captain();
 await deliver(cap,{price:100000});
 const shown=await cap.call('captain_round_preview');
 await pay(cap,30000);
 await assert.rejects(cap.call('captain_close_round',{p_request:randomUUID(),p_expected_last_seq:shown.last_seq,p_count:{cash:100000,expected:shown.cash.held}}),
  error=>/تغيّرت حركات الجولة/.test(error.message)&&JSON.parse(error.detail).code==='round_changed');
 assert.equal((await cap.call('captain_rounds')).length,0);
});

test('a count that cannot be read closes nothing, and says so in Arabic',async()=>{
 const cap=await captain();
 await deliver(cap,{price:100000});
 for(const count of [[],'5',{},{expected:100000},{cash:1},{cash:'5',expected:100000},{cash:5,notes:{5000:1},expected:100000},{notes:[1],expected:100000},
  {notes:{0:1},expected:100000},{notes:{5000:1.5},expected:100000},{notes:{5000:-1},expected:100000},{notes:{5000:'2'},expected:100000},{notes:{'5e3':1},expected:100000},
  {cash:-1,expected:100000},{cash:0.001,expected:100000},{cash:1e30,expected:100000},{cash:5,sham:-5,expected:100000},{cash:5,own:'yes',expected:100000}])
  await assert.rejects(close(cap,{p_count:count}),/راجع عدّ النقد/,JSON.stringify(count));
 assert.equal((await cap.call('captain_rounds')).length,0);
 assert.equal((await close(cap,{p_count:null})).cash_count,null,'and a round may be closed without a count');
});

test('what he found in his Sham Cash account is where the next round begins, without the wages he counted with it',async()=>{
 const cap=await captain();
 await deliver(cap,{price:50000,fee:5000,method:'shamcash_cod'});
 const {cash}=await cap.call('captain_round_preview');
 await close(cap,{p_count:{cash:0,sham:35000,own:true,expected:cash.held+cash.own}});
 assert.equal((await cap.call('captain_round_preview')).cash.sham,30000);
});

test('the statement he has open names the round before it, and the difference he left in it',async()=>{
 const cap=await captain();
 await deliver(cap,{price:100000});
 const {id,round_no}=await close(cap,{p_count:{cash:95000,expected:100000}});
 const {previous}=await cap.call('captain_round_preview');
 assert.deepEqual([previous.id,previous.round_no,previous.gap],[id,round_no,-5000]);
});

test('the console reads the statement without his count of the cash, which is his own check',async()=>{
 const cap=await captain();
 await deliver(cap);
 await close(cap,{p_count:{cash:90000,expected:100000}});
 const [row]=(await world.call('full','admin_rounds',{p_captain:cap.id})).rows;
 assert.equal(row.snapshot.cash.held,100000);
 assert.deepEqual(['cash_count' in row,'operations' in row.snapshot,row.snapshot.operations_count],[false,false,1]);
});

test('the console is told once that he closed his round: news with the number of his orders, and nothing to review',async()=>{
 const cap=await captain();
 await deliver(cap);await deliver(cap);
 const round=await close(cap);
 const rows=(await world.call('full','admin_notifications',{p_filter:'all',p_offset:0,p_limit:50})).rows.filter(x=>x.kind==='round_closed'&&x.target?.id===round.id);
 assert.equal(rows.length,1);
 assert.match(rows[0].body,/رقم \d+/);assert.match(rows[0].body,/الطلبات المسلّمة: 2/);
 assert.doesNotMatch(rows[0].title+rows[0].body,/مراجعة/);
 assert.equal(rows[0].needs_action,false);
});

test('his statements are listed light, and each opens whole, for him alone',async()=>{
 const cap=await captain(),other=await captain();
 await deliver(cap);
 const round=await close(cap);
 const [row]=await cap.call('captain_rounds');
 assert.deepEqual([row.id,row.round_no,row.snapshot.cash.held],[round.id,round.round_no,100000]);
 assert.deepEqual(row.counts,{delivered:1,postponed:0,returns:0});
 assert.deepEqual(['delivered','postponed','returns','pendingPeer','operations'].filter(k=>k in row.snapshot),[]);
 assert.deepEqual(await cap.call('captain_round',{p_id:round.id}),round);
 await assert.rejects(other.call('captain_round',{p_id:round.id}),/الكشف غير موجود/);
});

test('the statement lists what he handed over and waits for its confirmation, as it stood when he closed',async()=>{
 const cap=await captain();
 await deliver(cap,{price:150000});
 await pay(cap,30000);
 await transfer(cap,20000,true);
 const {snapshot}=await close(cap);
 assert.deepEqual(snapshot.pendingPayments?.map(x=>[x.label,x.amount,x.scope]),[['دفعة نقدية',30000,'delivery']]);
 assert.deepEqual(snapshot.pendingPeer.map(x=>[x.kind,x.amount,x.handed_over]),[['cash',20000,true]]);
});

test('a phone of the administration is told of it only when its account chose that line, and as news',async()=>{
 const cap=await captain();
 await deliver(cap);
 await world.call('full','save_admin_push_subscription',{p_endpoint:'https://fcm.googleapis.com/fcm/send/desk',p_p256dh:'p',p_auth:'a'});
 const told=async()=>{
  await close(cap);
  const [{targets}]=await world.raw(`select public.console_push_targets(id) targets from notifications where kind='round_closed' order by created_at desc limit 1`);
  return targets.map(x=>[x.message.body.replace(/^.*: /,''),x.message.target.route]);
 };
 assert.deepEqual(await told(),[],'off from the start');
 await world.call('full','admin_push_settings_save',{p_kinds:{round:true},p_quiet:{on:false}});
 assert.deepEqual(await told(),[['جولات الكباتن','rounds']]);
});

test('a statement left open on his other phone does not close a second, empty round',async()=>{
 const cap=await captain();
 await deliver(cap);
 const shown=await cap.call('captain_round_preview');
 await close(cap);
 await assert.rejects(cap.call('captain_close_round',{p_request:randomUUID(),p_expected_last_seq:shown.last_seq,p_from:shown.from}),
  {detail:'{"code": "round_changed"}'});
 assert.equal((await cap.call('captain_rounds')).length,1);
});

test('a movement that was written while the closing waited its turn is seen by him first, also when he did not count',async()=>{
 const cap=await captain();
 await deliver(cap);
 const shown=await cap.call('captain_round_preview');
 // Its writer began after the closing and was served before it, so its moment is later than the closing's own.
 await moves(cap,[{kind:'admin_payment',amount:-30000,at:new Date(Date.now()+60000).toISOString()}]);
 await assert.rejects(cap.call('captain_close_round',{p_request:randomUUID(),p_expected_last_seq:shown.last_seq,p_from:shown.from}),{detail:'{"code": "round_changed"}'});
 assert.equal((await cap.call('captain_rounds')).length,0);
});

test('no statement after it tells the console what he counted in his Sham Cash account',async()=>{
 const cap=await captain();
 await deliver(cap,{price:50000,method:'shamcash_cod'});
 await close(cap,{p_count:{cash:0,sham:33333,expected:50000}});
 await deliver(cap);
 assert.equal((await close(cap)).snapshot.cash.sham,33333,'it goes on from there in his own');
 for(const {snapshot:{cash}} of (await world.call('full','admin_rounds',{p_captain:cap.id})).rows)
  assert.deepEqual(['held' in cash,'sham' in cash,'pocket' in cash],[true,false,false]);
});

test('less in his Sham Cash account than the wages he counted with it leaves the next round nothing there, not a debt',async()=>{
 const cap=await captain();
 await deliver(cap,{price:50000,fee:5000,method:'shamcash_cod'});
 const {cash}=await cap.call('captain_round_preview');
 await close(cap,{p_count:{cash:55000,sham:0,own:true,expected:cash.held+cash.own}});
 await deliver(cap,{price:20000,method:'shamcash_cod'});
 assert.equal((await cap.call('captain_round_preview')).cash.sham,20000);
});

test('his profit on what he sold himself is his own money in the drawer, and no wage',async()=>{
 const cap=await captain(),product=id(++n);
 await world.db.exec('reset role');
 await world.raw(`insert into products(id,name,price,cost,marketer_profit_cap) values($1,'زيت الورد',100000,40000,20)`,[product]);
 await world.raw('insert into stock(warehouse_id,product_id,qty) values($1,$2,5)',[id(11),product]);
 const sold=await cap.call('captain_sale_submit',{p_request:randomUUID(),p_items:JSON.stringify([{product_id:product,qty:1,profit:15000}]),p_note:null});
 await cap.call('deliver_order',{p_order:sold.order_id});
 const {cash,wages}=await cap.call('captain_round_preview');
 assert.deepEqual([cash.held,cash.own,wages.total,wages.sales],[100000,15000,0,15000]);
 assert.equal((await close(cap,{p_count:{cash:115000,own:true,expected:115000}})).cash_count.gap,0);
});

test('a count without a look into his Sham Cash account says so in the statement',async()=>{
 const cap=await captain();
 await deliver(cap,{price:50000,method:'shamcash_cod'});
 const count={cash:0,sham:50000,expected:50000};
 await assert.rejects(close(cap,{p_count:{...count,sham_seen:'no'}}),/راجع عدّ النقد/);
 assert.equal((await close(cap,{p_count:{...count,sham_seen:false}})).cash_count.sham_seen,false);
});

test('the way back returns the review of rounds word for word, keeps every statement, and can be taken twice',async()=>{
 const NEW='20261231105000_captain_closes_his_round.sql',folder=path.join(__dirname,'..','supabase/migrations');
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await bootstrap(db,{migrationFiles:fs.readdirSync(folder).filter(f=>f<NEW).sort()});
  await db.exec(`reset role;set session_replication_role=replica;insert into captains(id,name) values('${id(700)}','كابتن');
   insert into naturecare_private.captain_rounds(captain_id,period_from,period_to,snapshot,status) values('${id(700)}',now()-interval '1 day',now(),'{"n":2}','submitted'),
    ('${id(700)}',now()-interval '2 days',now()-interval '1 day','{"n":1}','acknowledged');set session_replication_role=origin`);
  const shape=async()=>(await db.query(`select 'function '||p.oid::regprocedure name,md5(pg_get_functiondef(p.oid))||coalesce(p.proacl::text,'') is from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace where n.nspname in('public','naturecare_private') and p.prokind='f'
   union all select 'column '||table_schema||'.'||table_name||'.'||column_name,data_type||coalesce(column_default,'')||is_nullable from information_schema.columns
    where table_schema in('public','naturecare_private')
   union all select 'constraint '||conrelid::regclass||' '||conname,pg_get_constraintdef(oid) from pg_constraint where connamespace in('public'::regnamespace,'naturecare_private'::regnamespace)
   order by 1`)).rows;
  const rounds=async()=>(await db.query(`select snapshot->>'n' n,status from naturecare_private.captain_rounds order by 1`)).rows.map(r=>r.n+' '+r.status);
  const run=file=>db.transaction(tx=>tx.exec(fs.readFileSync(file,'utf8')));
  const before=await shape();
  await run(path.join(folder,NEW));
  assert.deepEqual(await rounds(),['1 acknowledged','2 closed']);
  for(const time of ['once','twice']){
   await run(path.join(__dirname,'..','docs/verification/captain-closes-his-round-rollback.sql'));
   assert.deepEqual(await rounds(),['1 acknowledged','2 submitted'],time);
   assert.deepEqual(await shape(),before,time);
  }
 }finally{await db.close();}
});
