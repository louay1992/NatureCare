// Owner's decisions, 2 December 2026, on the real migration chain:
//  * Cancelling a sales order (delivery or shipping) always needs a written reason.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {bootstrap,id,claims,seedAccount,userId}=require('./database-fixture.cjs');

test('cancelling a sales order needs a written reason',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const email='ca-cap1@test';
 try{
  await bootstrap(db);
  await seedAccount(db,email);
  await db.exec(`insert into warehouses(id,name) values('${id(3)}','W1');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id) values('${id(2)}','Sami','0944000001','${email}','${id(3)}','${userId(email)}');
   insert into orders(id,customer_name,customer_phone,captain_id,status,items_total,list_total,total) values('${id(300)}','Customer A','0999000300','${id(2)}','assigned',1000,1000,1000);`);
  await db.exec('set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email,userId(email))]);
  await assert.rejects(db.query('select cancel_order($1,null)',[id(300)]),/سبب الإلغاء/);
 }finally{await db.close();}
});

test('the captain cancels a pickup only with a reason',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const email='pk-cap1@test';
 try{
  await bootstrap(db);
  await seedAccount(db,email);
  await db.exec(`insert into warehouses(id,name) values('${id(3)}','W1');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id) values('${id(2)}','Sami','0944000001','${email}','${id(3)}','${userId(email)}');
   insert into auth.users(id,email) values('${id(120)}','mira@test');
   insert into naturecare_private.withdrawals(id,user_id,amount,captain_id,status) values('${id(401)}','${id(120)}',100000,'${id(2)}','pending');`);
  await db.exec('set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email,userId(email))]);
  await assert.rejects(db.query('select captain_cancel_withdrawal($1,$2)',[id(401),'  ']),/سبب الإلغاء/);
 }finally{await db.close();}
});

// One captain (Sami) holding one pending pickup of 100,000 for Mira; queries run as Sami.
async function lonePickup(db){
 const email='pk-cap1@test';
 await bootstrap(db);
 await seedAccount(db,email);
 await db.exec(`insert into warehouses(id,name) values('${id(3)}','W1');
  insert into captains(id,name,phone,email,warehouse_id,auth_user_id) values('${id(2)}','Sami','0944000001','${email}','${id(3)}','${userId(email)}');
  insert into auth.users(id,email) values('${id(120)}','mira@test');
  insert into naturecare_private.withdrawals(id,user_id,amount,captain_id,status) values('${id(401)}','${id(120)}',100000,'${id(2)}','pending');`);
 await db.exec('set role authenticated');
 await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email,userId(email))]);
}

test('a captain\'s cancellation returns the held amount to her balance once',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await lonePickup(db);
  await db.query('select captain_cancel_withdrawal($1,$2)',[id(401),'المسوّقة طلبت الإلغاء هاتفياً']);
  await db.exec('reset role');
  const released=(await db.query(`select amount from naturecare_private.ledger_entries where user_id='${id(120)}' and kind='withdrawal_release'`)).rows;
  assert.deepEqual(released.map(r=>Number(r.amount)),[100000]);
 }finally{await db.close();}
});

test('the administration hears who cancelled a pickup and why',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  await lonePickup(db);
  await db.query('select captain_cancel_withdrawal($1,$2)',[id(401),'المسوّقة طلبت الإلغاء هاتفياً']);
  await db.exec('reset role');
  const no=(await db.query('select request_no from naturecare_private.withdrawals')).rows[0].request_no;
  const notice=(await db.query("select title,body from notifications where audience='admin' and kind='withdrawal'")).rows;
  assert.deepEqual(notice,[{title:'ألغى الكابتن طلب القبض #'+no,body:'Sami: المسوّقة طلبت الإلغاء هاتفياً'}]);
 }finally{await db.close();}
});

// Four captains: Sami (holds the pickup) and Nour in Damascus, Rami in Aleppo, Hadi in Damascus but inactive.
// Returns a helper to act as any of them.
async function provinceCrew(db){
 await lonePickup(db);
 await db.exec('reset role');
 for(const e of ['pk-cap2@test','pk-cap3@test','pk-cap4@test'])await seedAccount(db,e);
 await db.exec(`insert into delivery_provinces(id,name) values('${id(50)}','Damascus'),('${id(51)}','Aleppo');
  insert into warehouses(id,name,province_id) values('${id(5)}','W2','${id(50)}'),('${id(9)}','W3','${id(51)}'),('${id(10)}','W4','${id(50)}');
  update warehouses set province_id='${id(50)}' where id='${id(3)}';
  insert into captains(id,name,phone,email,warehouse_id,auth_user_id,active) values
   ('${id(6)}','Nour','0944000002','pk-cap2@test','${id(5)}','${userId('pk-cap2@test')}',true),
   ('${id(7)}','Rami','0944000003','pk-cap3@test','${id(9)}','${userId('pk-cap3@test')}',true),
   ('${id(8)}','Hadi','0944000004','pk-cap4@test','${id(10)}','${userId('pk-cap4@test')}',false);`);
 return async email=>{await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email,userId(email))]);};
}

test('a captain sees the active captains of his province to hand a pickup to',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  const as=await provinceCrew(db);
  await as('pk-cap1@test');
  const peers=(await db.query('select captain_withdrawal_peers() p')).rows[0].p;
  assert.deepEqual(peers.map(p=>[p.id,p.name]),[[id(6),'Nour']]);
 }finally{await db.close();}
});

test('handing a pickup to a colleague needs a note for him',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  const as=await provinceCrew(db);
  await as('pk-cap1@test');
  await assert.rejects(db.query('select captain_assign_withdrawal($1,$2,$3)',[id(401),id(6),'  ']),/اكتب ملاحظة للكابتن/);
 }finally{await db.close();}
});

test('a pickup goes only to another active captain of the same province',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  const as=await provinceCrew(db);
  await as('pk-cap1@test');
  for(const [to,why] of [[id(7),'Aleppo'],[id(8),'inactive'],[id(2),'himself']])
   await assert.rejects(db.query('select captain_assign_withdrawal($1,$2,$3)',[id(401),to,'ملاحظة']),/كابتن فعّال آخر من المحافظة نفسها/,why);
 }finally{await db.close();}
});

test('the new captain holds the pickup, starts fresh and reads who handed it and why',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  const as=await provinceCrew(db);
  await as('pk-cap1@test');
  await db.query("select captain_withdrawal_stage($1,'no_answer',null)",[id(401)]);
  await db.query('select captain_assign_withdrawal($1,$2,$3)',[id(401),id(6),'أنا خارج المزة اليوم، المبلغ جاهز عندها']);
  assert.equal((await db.query('select captain_withdrawals() w')).rows[0].w.open.length,0);
  await as('pk-cap2@test');
  const open=(await db.query('select captain_withdrawals() w')).rows[0].w.open;
  assert.deepEqual(open.map(w=>[w.id,w.stage,w.handoff_from,w.handoff_note]),[[id(401),null,'Sami','أنا خارج المزة اليوم، المبلغ جاهز عندها']]);
  const row=(await db.query("select captain_pickups('all',0) p")).rows[0].p.rows[0];
  assert.deepEqual([row.id,row.state,row.handoff_from,row.handoff_note],[id(401),'new','Sami','أنا خارج المزة اليوم، المبلغ جاهز عندها']);
 }finally{await db.close();}
});

test('the new captain is notified with the note, and the pickup history says who handed it to whom',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  const as=await provinceCrew(db);
  await as('pk-cap1@test');
  await db.query('select captain_assign_withdrawal($1,$2,$3)',[id(401),id(6),'المبلغ جاهز عندها']);
  await db.exec('reset role');
  const no=(await db.query('select request_no from naturecare_private.withdrawals')).rows[0].request_no;
  const notice=(await db.query(`select title,body from notifications where captain_id='${id(6)}' and kind='withdrawal'`)).rows;
  assert.deepEqual(notice,[{title:'أسند إليك Sami طلب القبض #'+no,body:'المبلغ جاهز عندها'}]);
  const events=(await db.query(`select kind,detail from naturecare_private.pickup_events where withdrawal_id='${id(401)}' and kind='assigned'`)).rows;
  assert.deepEqual(events,[{kind:'assigned',detail:'من Sami إلى Nour: المبلغ جاهز عندها'}]);
 }finally{await db.close();}
});

test('an administration reassignment drops the old hand-over note',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 try{
  const as=await provinceCrew(db);
  await seedAccount(db,'pk-admin@test');
  await db.exec(`insert into admins(email,auth_user_id) values('pk-admin@test','${userId('pk-admin@test')}')`);
  await as('pk-cap1@test');
  await db.query('select captain_assign_withdrawal($1,$2,$3)',[id(401),id(6),'المبلغ جاهز عندها']);
  await as('pk-admin@test');
  await db.query('select earnings_admin_assign_withdrawal($1,$2)',[id(401),id(2)]);
  await as('pk-cap1@test');
  const open=(await db.query('select captain_withdrawals() w')).rows[0].w.open;
  assert.deepEqual(open.map(w=>[w.id,w.handoff_from,w.handoff_note]),[[id(401),null,null]]);
 }finally{await db.close();}
});

test('a cancelled pickup shows in the captain\'s «ملغى» with its reason',async()=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const email='pk-cap1@test';
 try{
  await bootstrap(db);
  await seedAccount(db,email);
  await db.exec(`insert into warehouses(id,name) values('${id(3)}','W1');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id) values('${id(2)}','Sami','0944000001','${email}','${id(3)}','${userId(email)}');
   insert into auth.users(id,email) values('${id(120)}','mira@test');
   insert into naturecare_private.withdrawals(id,user_id,amount,captain_id,status) values('${id(401)}','${id(120)}',100000,'${id(2)}','pending');`);
  await db.exec('set role authenticated');
  await db.query("select set_config('request.jwt.claims',$1,false)",[claims(email,userId(email))]);
  await db.query('select captain_cancel_withdrawal($1,$2)',[id(401),'المسوّقة طلبت الإلغاء هاتفياً']);
  const row=(await db.query("select captain_pickups('cancelled',0) p")).rows[0].p.rows[0];
  assert.deepEqual([row?.id,row?.state,row?.stage_note],[id(401),'cancelled','المسوّقة طلبت الإلغاء هاتفياً']);
 }finally{await db.close();}
});
