// Review fixes for captain peer operations (#92/#94): wallet-paid delivery during a cash hold, receipt after a
// non-cash custody change, administrative settlement after a captain leaves, trusted server reads of balances,
// rebuilt reversal notes, custody log filters and the console's count-only attention read.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {seedPeerFixture,peerFixture:f,peerAs,peerOne:one,peerAction,id,userId,claims}=require('./captain-peer-fixture.cjs');
const {seedAccount}=require('./database-fixture.cjs');

async function walletOrder(db,email,n){
 const buyer=userId(email);
 await seedAccount(db,email);
 await db.query("insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone,province_id) values($1,$2,$3,'supervisor','مشترية المراجعة','0999700010',$4)",[buyer,id(n),userId(f.emails.admin),f.province]);
 await peerAs(db,'admin');
 const save=(kind,key,data)=>one(db,'select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 const category=await save('category',null,{name:'مراجعة المناقلات'});
 await save('limits',null,{min:5,max:15});
 const area=await save('area',null,{name:'منطقة المراجعة',province_id:f.province,delivery_fee:5000});
 await one(db,'select save_captain_areas($1,$2,$3)',[f.sender,[area],[]]);
 const team=await save('team',null,{name:'فريق المراجعة',join_code:'PEERFIX26',supervisor_email:email,default_margin:10});
 await save('product',f.product,{category_id:category,profit_cap:20,published:true,description:'منتج',media:[]});
 await one(db,'select earnings_save_settings($1::jsonb)',[JSON.stringify({enabled:true,personal_orders_enabled:true})]);
 await one(db,"select earnings_admin_adjust($1,$2,'reward',500000,'رصيد المراجعة')",[id(n+1),buyer]);
 await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email)]);
 const items=JSON.stringify([{product_id:f.product,qty:1}]);
 const quote=await one(db,'select personal_order_quote($1,$2,$3::jsonb)',[team,area,items]);
 return one(db,'select personal_order_submit($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[id(n+2),quote.revision,team,area,JSON.stringify({name:'المستلمة',phone:'0999700010',address:'عنوان',note:''}),items]);
}
// Reads captain_balances as the current caller, then the private ledger as the database owner. Leaves the role reset.
const ledgerMatches=async(db,label)=>{
 const rows=(await db.query('select captain_id,balance from captain_balances')).rows;
 await db.exec('reset role');
 for(const r of rows){
  const custody=await one(db,'select naturecare_private.custody_balance($1)',[r.captain_id]);
  assert.equal(Number(r.balance),Number(custody),`${label}: captain_balances must equal the custody ledger`);
 }
 return rows.length;
};

test('a wallet-paid delivery is not blocked by a cash hold, and the held transfer still settles',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await seedPeerFixture(db);
  const order=await walletOrder(db,'peer-fix-buyer@example.test',9300);
  await peerAs(db,'sender');
  const context=await one(db,"select peer_transfer_context('cash','')");
  const transfer=id(9310);
  await peerAction(db,transfer,9311,0,'send',{kind:'cash',receiver_id:f.receiver,amount:Number(context.available),currency:'ل.س',note:'كامل العهدة'});
  await one(db,"select set_order_status($1,'in_delivery',null)",[order]);
  await one(db,'select deliver_order($1,null)',[order]);
  assert.equal(await one(db,'select status from orders where id=$1',[order]),'delivered');
  await peerAs(db,'receiver');
  assert.equal((await peerAction(db,transfer,9312,1,'accept')).status,'accepted');
  await peerAs(db,'sender');
  const overview=await one(db,'select captain_account_overview()');
  assert.equal(Number(overview.balance),-5000,'the company now owes the sender the wallet delivery fee');
  assert.equal(Number(await one(db,'select captain_peer_cash_net($1)',[f.sender])),-1000000);
  // Another captain cannot read a colleague's peer net through the RPC.
  await peerAs(db,'other');
  assert.equal(Number(await one(db,'select captain_peer_cash_net($1)',[f.sender])),0);
  await peerAs(db,'admin');await ledgerMatches(db,'admin');
  // Trusted server readers (service role, scheduled jobs, monitoring) see the same balances.
  await db.exec("reset role;select set_config('request.jwt.claims','',false)");
  assert.equal(await ledgerMatches(db,'server'),3);
  // An admin payment still cannot spend custody held by another pending transfer.
  await peerAs(db,'receiver');
  await peerAction(db,id(9320),9321,0,'send',{kind:'cash',receiver_id:f.sender,amount:1200000,currency:'ل.س',note:'إعادة'});
  await peerAs(db,'admin');
  await assert.rejects(one(db,'select receive_captain_payment($1,$2,$3,$4)',[id(9322),f.receiver,1000,'دفعة']),/المتاح/);
 }finally{await db.close();}
});

test('an administrative settlement still works after the sender is deactivated',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await seedPeerFixture(db);
  await peerAs(db,'sender');
  const transfer=id(9330);
  await peerAction(db,transfer,9331,0,'send',{kind:'cash',receiver_id:f.receiver,amount:100000,currency:'ل.س',note:'قبل المغادرة'});
  await peerAction(db,transfer,9332,1,'handover');
  await db.exec('reset role');await db.query('update captains set active=false where id=$1',[f.sender]);
  await peerAs(db,'receiver');
  await assert.rejects(peerAction(db,transfer,9333,2,'accept'),/تغيّر ربط الكابتن/);
  await peerAs(db,'admin');
  assert.equal((await peerAction(db,transfer,9334,2,'admin_accept',{note:'استلام موثق بعد مغادرة المرسل',received:true})).status,'accepted');
  await ledgerMatches(db,'after settlement');
 }finally{await db.close();}
});

test('rebuilt reversal rows keep their note, log filters include peer rows, and the console reads counts only',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await seedPeerFixture(db);
  await peerAs(db,'sender');
  const transfer=id(9340);
  await peerAction(db,transfer,9341,0,'send',{kind:'cash',receiver_id:f.receiver,amount:300000,currency:'ل.س',note:'جزء'});
  await peerAs(db,'receiver');await peerAction(db,transfer,9342,1,'accept');
  await peerAs(db,'admin');await peerAction(db,transfer,9343,2,'reverse',{note:'أعيد المبلغ',returned:true});
  await peerAs(db,'sender');
  await peerAction(db,id(9350),9351,0,'send',{kind:'cash',receiver_id:f.receiver,amount:1000,currency:'ل.س',note:'معلّق'});
  await db.exec('reset role');
  const notes=async()=>(await db.query("select kind,note from naturecare_private.custody_entries where peer_transfer_id is not null order by kind")).rows.map(r=>r.kind+':'+r.note);
  const before=await notes();
  await one(db,'select naturecare_private.rebuild_custody()');
  assert.deepEqual(await notes(),before);
  await peerAs(db,'sender');
  const peer=await one(db,"select captain_custody_log(null,null,'peer')");
  assert.deepEqual(peer.rows.map(r=>r.kind).sort(),['peer_out','peer_reverse_in']);
  const adjustments=await one(db,"select captain_custody_log(null,null,'adjustment')");
  assert.deepEqual(adjustments.rows.map(r=>r.kind),['peer_reverse_in']);
  await assert.rejects(one(db,'select peer_transfer_attention()'),/الإدارة/);
  await peerAs(db,'admin');
  assert.deepEqual(await one(db,'select peer_transfer_attention()'),{pending:1,disputed:0,overdue:0});
 }finally{await db.close();}
});
