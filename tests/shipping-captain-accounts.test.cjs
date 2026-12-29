// Shipping money follows the captain, not the company (owner, 5 December 2026). The administration deals only with the
// delivery captain who runs the shipping areas: when the shipping company delivers a parcel, the order's price falls on
// that captain as owed to NatureCare, exactly like a delivery order, in a «shipping» balance beside his «delivery»
// balance. What the shipping companies owe him is his own matter: he records the payments he receives from each
// company, follows the parcels not yet paid, and searches any order to see whether it was paid. Runs on the real
// migration chain, and checks that an order the company had not paid yet moves onto the captain when the change lands.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {bootstrap,id,claims,seedAccount,seedSession,userId}=require('./database-fixture.cjs');

const CHANGE='20261205150000_shipping_captain_accounts.sql';
const dir=path.join(__dirname,'..','supabase/migrations');

test('shipping: the captain owes the order price, two balances, his own settlement with the companies',async t=>{
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const emails={admin:'sc-admin@test',sup:'sc-sup@test',cap1:'sc-cap1@test',cap2:'sc-cap2@test'};
 const managed={};
 const who=role=>managed[role]||{email:emails[role],uid:userId(emails[role])};
 const as=async role=>{const w=who(role);await db.exec('reset role;set role authenticated');await db.query("select set_config('request.jwt.claims',$1,false)",[claims(w.email,w.uid)]);};
 const one=async(q,a)=>Object.values((await db.query(q,a)).rows[0])[0];
 const raw=async(q,a)=>{await db.exec('reset role');return (await db.query(q,a)).rows;};
 const save=(kind,key,data)=>one('select commerce_save($1,$2,$3::jsonb)',[kind,key,JSON.stringify(data)]);
 let province,area,team,member,zajilArea,fastArea,zajil,fast;
 const place=async(key,items,a=area)=>{
  await as('Mira');const list=JSON.stringify(items);
  const q=await one('select commerce_quote_order($1,$2,$3::jsonb)',[province,a,list]);
  return one('select commerce_submit_order($1,$2,$3,$4,$5::jsonb,$6::jsonb)',[key,q.revision,province,a,JSON.stringify({name:'Adel Haddad',phone:'0933111111',address:'Mazza street 1'}),list]);
 };
 const order=async o=>(await raw('select * from orders where id=$1',[o]))[0];
 const ledger=async o=>(await raw("select role,amount::numeric a from naturecare_private.ledger_entries where order_id=$1 and kind='order_profit' order by role",[o])).map(r=>[r.role,Number(r.a)]);
 const balances=async(c=id(2))=>{const r=(await raw('select balance,shipping_balance from captain_balances where captain_id=$1',[c]))[0];return [Number(r.balance),Number(r.shipping_balance)];};
 const confirmOrder=async o=>{await as('cap1');await one('select shipping_contact($1,$2,null,true,true)',[o,'confirmed']);};
 const receipt=async o=>{const rid=crypto.randomUUID();await raw(`insert into naturecare_private.shipping_receipts(id,order_id,actor_id,request_id,object_name,file_name,mime_type,size_bytes,kind,confirmed_at)
  values($1,$2,$3,$4,$5,'notice.jpg','image/jpeg',1000,'handoff',now())`,[rid,o,userId(emails.cap1),crypto.randomUUID(),o+'/'+rid]);return rid;};
 const handoff=async(o,w)=>{await confirmOrder(o);const r=await receipt(o);await as('cap1');await one('select shipping_handoff($1,$2,$3,null)',[o,w,r]);};
 const shipped=async(key,a,w,deliver=true)=>{const o=await place(id(key),[{product_id:id(1),qty:1,profit:10}],a);await handoff(o,w);if(deliver){await as('cap1');await one('select shipping_deliver($1,null)',[o]);}return o;};
 try{
  const files=fs.readdirSync(dir).sort();
  assert.ok(files.includes(CHANGE),'the migration exists');
  await bootstrap(db,{migrationFiles:files.filter(f=>f<CHANGE)});
  for(const e of Object.values(emails))await seedAccount(db,e);
  await db.exec(`insert into admins(email,auth_user_id) values('${emails.admin}','${userId(emails.admin)}');
   insert into products(id,name,price,cost) values('${id(1)}','Rose',100,40),('${id(4)}','Oil',50,20);
   insert into warehouses(id,name) values('${id(3)}','W1'),('${id(5)}','W2');
   insert into captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee) values
    ('${id(2)}','Sami','0944000001','${emails.cap1}','${id(3)}','${userId(emails.cap1)}',0),
    ('${id(6)}','Nour','0944000002','${emails.cap2}','${id(5)}','${userId(emails.cap2)}',0);
   insert into stock(warehouse_id,product_id,qty) values('${id(3)}','${id(1)}',40),('${id(3)}','${id(4)}',40),('${id(5)}','${id(1)}',40);
   insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone) values
    ('${userId(emails.sup)}','${id(81)}','${userId(emails.admin)}','supervisor','Salma','0911000081');`);
  await as('admin');
  province=await save('province',null,{name:'Damascus'});
  const category=await save('category',null,{name:'Care'});await save('limits',null,{min:5,max:15});
  area=await save('area',null,{name:'Mazza',province_id:province,delivery_fee:7});
  await one('select save_captain_areas($1,$2,$3)',[id(2),[area],[]]);
  team=await save('team',null,{name:'Team A',join_code:'TEAMA2026',supervisor_email:emails.sup,default_margin:10});
  for(const p of [id(1),id(4)])await save('product',p,{category_id:category,profit_cap:20,published:true,description:'x',media:[]});
  await db.exec(`reset role;update warehouses set province_id='${province}'`);
  await as('admin');
  const prepared=await one('select staff_prepare($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)',[id(20),'marketer','Mira','0900000201',province,team,null,[],null,null,null,null,null,null]);
  await db.exec('reset role');
  await db.query('insert into auth.users(id,email,email_confirmed_at,raw_app_meta_data) values($1,$2,now(),$3)',[id(120),prepared.email,{nc_staff_request:id(20),sales_role:'marketer'}]);
  await seedSession(db,id(120));managed.Mira={email:prepared.email,uid:id(120)};
  member=await one('select id from marketer_memberships where auth_user_id=$1',[id(120)]);
  await as('sup');await one('select commerce_decide_member($1,true)',[member]);
  await as('admin');
  zajil=await one('select admin_save_shipping_company(null,$1::jsonb)',[JSON.stringify({name:'Zajil',tracking_url:'https://zajil.example/t/{waybill}',remit_days:5})]);
  fast=await one('select admin_save_shipping_company(null,$1::jsonb)',[JSON.stringify({name:'Fast',remit_days:3})]);
  zajilArea=await save('area',null,{name:'Qudsaya',province_id:province,delivery_fee:15});
  fastArea=await save('area',null,{name:'Dummar',province_id:province,delivery_fee:20});
  await one('select admin_set_fulfillment($1,$2,$3,$4,$5,$6,$7)',[null,[zajilArea],'shipping',zajil,id(2),15,3]);
  await one('select admin_set_fulfillment($1,$2,$3,$4,$5,$6,$7)',[null,[fastArea],'shipping',fast,id(2),20,3]);
  await as('cap1');await one('select captain_save_shipping_fees($1,null,$2::jsonb)',[zajil,JSON.stringify([{from:0,to:null,fee:5}])]);

  // Before the change: a parcel the company delivered and has not paid yet is owed by the company.
  const legacy=await shipped(30,zajilArea,'ZJ-0030');
  assert.equal((await order(legacy)).cod_state,'due_from_carrier');
  assert.deepEqual(await ledger(legacy),[]);

  for(const f of files.filter(f=>f>=CHANGE))await db.exec(fs.readFileSync(path.join(dir,f),'utf8'));

  await t.test('the change moves an unpaid parcel onto its captain and credits the profit once',async()=>{
   const o=await order(legacy);
   assert.deepEqual([o.cod_state,Number(o.owed_amount)],['settled',Number(o.items_total)]);
   assert.deepEqual(await balances(),[Number(o.items_total),Number(o.items_total)]);
   const rows=await raw("select kind,scope,amount::numeric a from naturecare_private.custody_entries where order_id=$1",[legacy]);
   assert.deepEqual(rows.map(r=>[r.kind,r.scope,Number(r.a)]),[['collection','shipping',Number(o.items_total)]]);
   assert.ok((await ledger(legacy)).some(([r,a])=>r==='marketer'&&a===10));
  });

  let z1;
  await t.test('delivery by the company puts the order price on the captain, in the shipping balance',async()=>{
   const [before,shipBefore]=await balances();
   z1=await shipped(31,zajilArea,'ZJ-0031');
   const o=await order(z1);
   assert.deepEqual([o.status,o.shipping_stage,o.cod_state],['delivered','delivered_by_carrier','settled']);
   assert.equal(Number(o.owed_amount),Number(o.items_total),'the price of the order, like a delivery order');
   assert.equal(Number(o.cod_amount),Number(o.total),'the company still collects the full amount from the customer');
   assert.deepEqual(await balances(),[before+Number(o.items_total),shipBefore+Number(o.items_total)]);
   assert.ok((await ledger(z1)).some(([r])=>r==='marketer'),'profit at delivery, like a delivery order');
   const entry=(await raw("select kind,scope from naturecare_private.custody_entries where order_id=$1",[z1]))[0];
   assert.deepEqual([entry.kind,entry.scope],['collection','shipping']);
  });

  await t.test('a delivery order stays in the delivery balance; «حسابي» shows both, a captain without shipping none',async()=>{
   const d1=await place(id(32),[{product_id:id(4),qty:2,profit:4}],area);
   await as('cap1');await one('select set_order_status($1,$2,null)',[d1,'in_delivery']);await one('select deliver_order($1,null)',[d1]);
   assert.equal((await raw("select scope from naturecare_private.custody_entries where order_id=$1",[d1]))[0].scope,'delivery');
   const [all,ship]=await balances();
   assert.equal(all-ship,Number((await order(d1)).owed_amount));
   await as('cap1');
   const o=await one('select captain_account_overview(null,null)');
   assert.deepEqual([Number(o.scopes.delivery),Number(o.scopes.shipping),o.scopes.shipping_officer,Number(o.balance)],[all-ship,ship,true,all]);
   const log=await one('select captain_custody_log(null,null,null,null,$1,true,0,50)',['']);
   assert.ok(log.rows.some(r=>r.scope==='shipping')&&log.rows.some(r=>r.scope==='delivery'),'every entry says which balance it belongs to');
   await as('cap2');
   const other=await one('select captain_account_overview(null,null)');
   assert.deepEqual([Number(other.scopes.shipping),other.scopes.shipping_officer],[0,false]);
  });

  await t.test('the administration receives a payment against one balance',async()=>{
   await as('admin');
   const [all,ship]=await balances();
   await assert.rejects(one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(200),id(2),ship+1,null,'shipping']),/تتجاوز/);
   await assert.rejects(one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(200),id(2),1,null,'parcel']),/الرصيد/);
   await one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(200),id(2),100,'دفعة شحن','shipping']);
   assert.deepEqual(await balances(),[all-100,ship-100]);
   assert.equal(await one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(200),id(2),100,'دفعة شحن','shipping']),id(200),'a repeat is the same payment');
   await assert.rejects(one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(200),id(2),100,'دفعة شحن','delivery']),/بهذا المرجع/);
   await assert.rejects(one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(201),id(2),all-ship+1,null,'delivery']),/تتجاوز/);
   await one('select receive_captain_payment($1,$2,$3,$4)',[id(202),id(2),10,null]);
   assert.deepEqual(await balances(),[all-110,ship-100],'the four-argument call keeps paying the delivery balance');
   assert.equal((await raw('select scope from naturecare_private.custody_entries where payment_id=$1',[id(200)]))[0].scope,'shipping');
   await raw('delete from captain_payments where id=$1',[id(202)]);
   assert.deepEqual((await raw('select scope from naturecare_private.custody_entries where payment_id=$1 order by seq',[id(202)])).map(r=>r.scope),['delivery','delivery']);
   assert.deepEqual(await balances(),[all-100,ship-100]);
   await as('cap1');
   await assert.rejects(one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(209),id(2),1,null,'shipping']),/غير مسموح/);
  });

  let z2,z3,f1;
  await t.test('his accounts with each company: the orders the company has not paid him yet',async()=>{
   z2=await shipped(33,zajilArea,'ZJ-0033');
   await as('cap1');
   const z=(await one('select captain_carrier_overview()')).companies.find(c=>c.id===zajil);
   assert.equal(z.due.count,3);
  });

  await t.test('his accounts: the parcels the company holds and has not delivered yet',async()=>{
   z3=await shipped(34,zajilArea,'ZJ-0034',false);
   await as('cap1');
   const z=(await one('select captain_carrier_overview()')).companies.find(c=>c.id===zajil);
   assert.deepEqual([z.in_flight?.count,Number(z.in_flight?.total)],[1,Number((await order(z3)).total)]);
  });

  await t.test('his accounts: the fees the company keeps from what it owes him',async()=>{
   await as('cap1');
   const z=(await one('select captain_carrier_overview()')).companies.find(c=>c.id===zajil);
   assert.equal(Number(z.due.fees),15);
  });

  await t.test('his accounts: the totals over every company he ships with',async()=>{
   f1=await shipped(35,fastArea,'FS-0035');
   await as('cap1');
   const ov=await one('select captain_carrier_overview()');
   assert.deepEqual([ov.totals?.due?.count,ov.totals?.in_flight?.count],[4,1]);
  });

  await t.test('lists and search: every order with its state, paid or not, his own only',async()=>{
   await as('cap1');
   const due=await one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({state:'due',company:zajil})]);
   assert.equal(due.total,3);
   assert.ok(due.rows.every(r=>r.state==='due'&&Number(r.expected_fee)===5));
   const flight=await one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({state:'in_flight'})]);
   assert.deepEqual(flight.rows.map(r=>[r.id,r.state,r.waybill_no]),[[z3,'in_flight','ZJ-0034']]);
   const byWaybill=await one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({search:'fs-0035'})]);
   assert.deepEqual(byWaybill.rows.map(r=>[r.id,r.state,r.company_name]),[[f1,'due','Fast']]);
   const byNumber=await one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({search:'#'+(await order(z2)).order_no})]);
   assert.deepEqual(byNumber.rows.map(r=>r.id),[z2]);
   assert.equal((await one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({search:'Haddad'})])).total,5);
   await as('cap2');
   assert.equal((await one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({search:'ZJ-0033'})])).total,0);
  });

  await t.test('a phone typed in groups or in the international form finds its orders; a waybill is found as typed',async()=>{
   await as('cap1');
   const find=search=>one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({search})]);
   const all=(await find('Haddad')).total;
   for(const typed of ['0933 111 111','0933-111-111','+963 933 111 111','00963933111111','963933111111'])
    assert.equal((await find(typed)).total,all,typed);
   assert.deepEqual((await find('ZJ-0033')).rows.map(r=>r.waybill_no),['ZJ-0033']);
   assert.equal((await find('+963')).total,0,'too few digits to be a phone');
   // Digits in the middle of a number are matched as typed, even when they start with 963; only a whole number in
   // the international form (with + or 00, or 963 and nine digits) is read as one.
   const [o33]=await raw("select id,customer_phone from orders where waybill_no='ZJ-0033'");
   await raw("update orders set customer_phone='0999 963 456' where id=$1",[o33.id]);
   assert.equal((await order(o33.id)).customer_phone,'0999963456','new writes normalize the phone');
   for(const typed of ['963 456','963456','99 963 4'])
    assert.deepEqual((await find(typed)).rows.map(r=>r.waybill_no),['ZJ-0033'],typed);
   assert.equal((await find('963 9331')).total,0,'not the international form of 0933 1…');
   assert.equal((await find('+963 9331')).total,all-1,'with + it is');
   // These represent rows saved before mobile validation existed. Seed only that historical spelling with the
   // normalization trigger suspended in this isolated fixture transaction, then restore it before testing search.
   // Ordinary writes above still prove that the current guard canonicalizes a newly entered phone.
   const historicPhone=async phone=>{
    await db.exec('reset role;begin;alter table public.orders disable trigger nc_syrian_mobile_order');
    try{
     await db.query('update orders set customer_phone=$1 where id=$2',[phone,o33.id]);
     await db.exec('set constraints all immediate;alter table public.orders enable trigger nc_syrian_mobile_order;commit');
    }catch(error){await db.exec('rollback');throw error;}
    assert.equal((await order(o33.id)).customer_phone,phone,'the historical spelling is stored unchanged');
   };
   // A historical number stored in the international form is also found by its digits as typed.
   await historicPhone('+963 999 963 456');
   assert.deepEqual((await find('9639999')).rows.map(r=>r.waybill_no),['ZJ-0033']);
   for(const typed of ['3999','6399'])
    assert.equal((await find(typed)).total,0,typed+': digits that straddle the country code are not part of the number');
   // The same number stored with Arabic-Indic digits.
   await historicPhone('+٩٦٣ ٩٩٩ ٩٦٣ ٤٥٦');
   assert.deepEqual((await find('9639999')).rows.map(r=>r.waybill_no),['ZJ-0033']);
   await raw('update orders set customer_phone=$1 where id=$2',[o33.customer_phone,o33.id]);
   // A name typed with a zero-width non-joiner is found as pasted.
   const [{customer_name:name33}]=await raw('select customer_name from orders where id=$1',[o33.id]);
   await raw("update orders set customer_name='عبد‌الله' where id=$1",[o33.id]);
   assert.deepEqual((await find('عبد‌الله')).rows.map(r=>r.waybill_no),['ZJ-0033']);
   await raw('update orders set customer_name=$1 where id=$2',[name33,o33.id]);
   // A pasted number keeps no invisible direction marks, and «# 33» is the order number.
   assert.equal((await find('‎0933 111 111‏')).total,all);
   const no=(await order(o33.id)).order_no;
   assert.deepEqual((await find('# '+no)).rows.map(r=>r.order_no),[no]);
  });

  let pay;
  const rec=(req,company,amount,items,note=null)=>one('select captain_record_carrier_payment($1,$2,$3,$4,$5::jsonb,$6)',[req,company,'2026-12-05',amount,JSON.stringify(items),note]);
  await t.test('recording a payment from a company: checks, totals, once',async()=>{
   await as('cap1');
   await assert.rejects(rec(id(300),zajil,10,[{order_id:f1}]),/ليس لهذه الشركة/);
   await assert.rejects(rec(id(300),zajil,10,[{order_id:z3}]),/لم يُسلَّم/);
   await assert.rejects(rec(id(300),zajil,10,[]),/اختر/);
   await assert.rejects(rec(id(300),zajil,-1,[{order_id:z1}]),/المبلغ/);
   await assert.rejects(rec(id(300),zajil,10,[{order_id:z1,fee:999999}]),/رسوم/);
   await as('cap2');await assert.rejects(rec(id(300),zajil,10,[{order_id:z1}]),/ليس لهذه الشركة/);
   await as('cap1');
   const t1=Number((await order(z1)).total),t2=Number((await order(z2)).total),before=await balances();
   pay=await rec(id(301),zajil,t1+t2-20,[{order_id:z1},{order_id:z2,fee:7}],'حوالة الأسبوع');
   assert.deepEqual([Number(pay.gross_amount),Number(pay.fees_total),Number(pay.expected_net),Number(pay.received_amount),Number(pay.difference),pay.items.length],
    [t1+t2,12,t1+t2-12,t1+t2-20,-8,2]);
   assert.equal((await rec(id(301),zajil,t1+t2-20,[{order_id:z1},{order_id:z2,fee:7}],'حوالة الأسبوع')).id,pay.id,'a repeat after a lost reply');
   assert.equal((await rec(id(301),zajil,t1+t2-20,[{order_id:z2,fee:7},{order_id:z1}],'حوالة الأسبوع')).id,pay.id);
   for(const [received,fee,note] of [[t1+t2-21,7,'حوالة الأسبوع'],[t1+t2-20,8,'حوالة الأسبوع'],[t1+t2-20,7,'حوالة أخرى']])
    await assert.rejects(rec(id(301),zajil,received,[{order_id:z1},{order_id:z2,fee}],note),/بيانات مختلفة/);
   await assert.rejects(rec(id(302),zajil,1,[{order_id:z1}]),/مقبوض/,'an order is paid once');
   const found=await one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({search:'ZJ-0031'})]);
   assert.deepEqual([found.rows[0].state,found.rows[0].payment.payment_no,found.rows[0].payment.received_on],['received',pay.payment_no,'2026-12-05']);
   const z=(await one('select captain_carrier_overview()')).companies.find(c=>c.id===zajil);
   assert.deepEqual([z.name,z.due.count,Number(z.received.total),z.received.last_on],['Zajil',1,t1+t2-20,'2026-12-05']);
   assert.deepEqual(await balances(),before,'what he owes NatureCare does not move');
   const list=await one('select captain_carrier_payments(null,0)');
   assert.deepEqual(list.rows.map(r=>[r.id,r.orders,r.company_name]),[[pay.id,2,'Zajil']]);
   assert.equal((await one('select captain_carrier_payment($1)',[pay.id])).items.length,2);
   await as('cap2');await assert.rejects(one('select captain_carrier_payment($1)',[pay.id]),/غير موجودة/);
  });

  await t.test('voiding a mistaken payment returns its orders to unpaid',async()=>{
   await as('cap1');
   await assert.rejects(one('select captain_void_carrier_payment($1,$2)',[pay.id,'']),/سبب/);
   await as('cap2');await assert.rejects(one('select captain_void_carrier_payment($1,$2)',[pay.id,'خطأ']),/غير موجودة/);
   await as('cap1');
   const v=await one('select captain_void_carrier_payment($1,$2)',[pay.id,'سجلتها مرتين']);
   assert.deepEqual([!!v.voided_at,v.void_reason,v.items.length],[true,'سجلتها مرتين',2],'kept with its reason and its orders');
   assert.equal((await one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({search:'ZJ-0031'})])).rows[0].state,'due');
   await assert.rejects(one('select captain_void_carrier_payment($1,$2)',[pay.id,'مرة ثانية']),/أُلغيت/);
   const again=await rec(id(303),zajil,100,[{order_id:z1}]);
   assert.equal(again.items.length,1,'the orders can be paid again');
   const z=(await one('select captain_carrier_overview()')).companies.find(c=>c.id===zajil);
   assert.equal(Number(z.received.total),100,'a voided payment is not counted');
  });

  await t.test('the administration no longer settles with the companies; it sees each captain\'s shipping balance',async()=>{
   await as('admin');
   await assert.rejects(one("select admin_record_carrier_settlement(gen_random_uuid(),$1,current_date,1,'[]'::jsonb,null)",[zajil]),/does not exist/);
   await assert.rejects(one("select admin_write_off_shipping_order($1,'x')",[f1]),/does not exist/);
   const ov=await one('select admin_shipping_overview()');
   const sami=ov.officers.find(x=>x.captain_id===id(2));
   assert.deepEqual([sami.name,Number(sami.shipping_balance),sami.delivered,sami.in_flight],['Sami',(await balances())[1],4,1]);
   assert.ok(!('due_total' in ov.companies[0]),'no company dues for the administration');
   const listed=(await one('select admin_shipping_orders($1::jsonb)',[JSON.stringify({search:'ZJ-0031'})])).rows[0];
   assert.equal(Number(listed.owed_amount),Number((await order(z1)).items_total));
  });

  await t.test('cash he pays out beyond his delivery balance comes off the shipping balance, so the two always add up to what he owes',async()=>{
   const [all,ship]=await balances(),delivery=all-ship;
   // A pickup he pays out from his cash belongs to no particular balance.
   await raw("insert into captain_payments(captain_id,amount,note,kind,withdrawal_id) values($1,$2,'دفع طلب قبض','withdrawal',gen_random_uuid())",[id(2),delivery+50]);
   assert.deepEqual(await balances(),[ship-50,ship-50],'the delivery balance is used up first, then the shipping balance');
   await as('cap1');
   const o=await one('select captain_account_overview(null,null)');
   assert.deepEqual([Number(o.scopes.delivery),Number(o.scopes.shipping)],[0,ship-50]);
   await as('admin');
   await one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(210),id(2),ship-50,'تسوية الشحن','shipping']);
   assert.deepEqual(await balances(),[0,0],'nothing is left stuck on either balance');
  });

  await t.test('after the shipping balance was received in full, the next delivery order is delivery money only',async()=>{
   const d=await place(id(40),[{product_id:id(4),qty:2,profit:4}],area);
   await as('cap1');await one('select set_order_status($1,$2,null)',[d,'in_delivery']);await one('select deliver_order($1,null)',[d]);
   const owed=Number((await order(d)).owed_amount);
   assert.deepEqual(await balances(),[owed,0],'the cash he paid out from the shipping money does not come back as shipping debt');
   await as('admin');
   await one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(213),id(2),owed,null,'delivery']);
   assert.deepEqual(await balances(),[0,0]);
  });

  await t.test('the «مقبوضة» count is the orders the companies paid, beside the number of payments',async()=>{
   const f2=await shipped(36,fastArea,'FS-0036');
   await as('cap1');
   const paid=await rec(id(304),fast,Number((await order(f1)).total)+Number((await order(f2)).total),[{order_id:f1},{order_id:f2}]);
   assert.equal(paid.items.length,2);
   const ov=await one('select captain_carrier_overview()');
   const f=ov.companies.find(c=>c.id===fast);
   assert.deepEqual([f.received.count,f.received.payments],[2,1],'two orders in one payment');
   assert.deepEqual([ov.totals.received.count,ov.totals.received.payments],[3,2]);
  });

  await t.test('a parcel on its way back is not money the company will collect',async()=>{
   await as('cap1');await one('select shipping_start_return($1,$2)',[z3,'رفض الزبون الاستلام']);
   const z=(await one('select captain_carrier_overview()')).companies.find(c=>c.id===zajil);
   assert.deepEqual([z.in_flight.count,Number(z.in_flight.total)],[0,0]);
   const row=(await one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({search:'ZJ-0034'})])).rows[0];
   assert.equal(row.state,'returning');
   assert.equal((await one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({state:'in_flight'})])).total,0);
  });

  await t.test('voiding again after a lost reply returns the voided payment',async()=>{
   await as('cap1');
   const v=await one('select captain_void_carrier_payment($1,$2)',[pay.id,'سجلتها مرتين']);
   assert.deepEqual([!!v.voided_at,v.void_reason],[true,'سجلتها مرتين']);
   await assert.rejects(one('select captain_void_carrier_payment($1,$2)',[pay.id,'سبب آخر']),/أُلغيت/);
  });

  await t.test('the balance a receipt was taken against stays as it was',async()=>{
   await as('admin');
   await assert.rejects(db.query("update captain_payments set scope='delivery' where id=$1",[id(200)]),/الرصيد/);
   assert.equal((await raw('select scope from captain_payments where id=$1',[id(200)]))[0].scope,'shipping');
  });

  await t.test('a delivery receipt and a shipping receipt of the same amount are not a duplicate',async()=>{
   await shipped(37,zajilArea,'ZJ-0037');
   const d=await place(id(38),[{product_id:id(4),qty:2,profit:4}],area);
   await as('cap1');await one('select set_order_status($1,$2,null)',[d,'in_delivery']);await one('select deliver_order($1,null)',[d]);
   await as('admin');
   await one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(211),id(2),13,null,'delivery']);
   // The duplicate guard (same captain, amount and note within 15 seconds) must tell the two balances apart.
   await assert.doesNotReject(one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(212),id(2),13,null,'shipping']),
    'a shipping receipt right after a delivery receipt of the same amount is its own receipt, not a repeat');
   assert.equal((await raw('select count(*)::int n from captain_payments where id in ($1,$2)',[id(211),id(212)]))[0].n,2);
  });

  await t.test('a restore from a snapshot taken before the change moves its unpaid parcels onto the captain',async()=>{
   const s=await shipped(39,zajilArea,'ZJ-0039');
   // A snapshot from before 5 December brings this parcel back as owed by the company.
   await raw("set session_replication_role='replica'");
   await raw("update orders set cod_state='due_from_carrier',owed_amount=0 where id=$1",[s]);
   await raw("set session_replication_role='origin'");
   assert.equal(await one('select naturecare_private.shipping_restore_repair()'),1);
   const o=await order(s);
   assert.deepEqual([o.cod_state,Number(o.owed_amount)],['settled',Number(o.items_total)]);
   const src=fs.readFileSync(path.join(__dirname,'..','scripts/backup/operations.py'),'utf8');
   const at=src.indexOf('naturecare_private.shipping_restore_repair()');
   assert.ok(at>src.indexOf("session_replication_role='origin'")&&at<src.indexOf("select naturecare_private.rebuild_custody()"),'the restore repairs them before it rebuilds the custody ledger');
  });

  await t.test('the assistant\'s order snapshot carries what the captain owes for a shipping order',async()=>{
   await as('admin');
   const x=await one('select admin_ai_order_snapshot($1,false)',[z1]);
   assert.deepEqual([x.payment.method,x.payment.status,Number(x.payment.owed)],['carrier','settled',Number((await order(z1)).owed_amount)]);
  });

  await t.test('a parcel returned in part while the company owed it: once it moves onto him, the next return takes off the piece\'s share',async()=>{
   const s=await place(id(42),[{product_id:id(1),qty:3,profit:10}],zajilArea);
   await handoff(s,'ZJ-0042');await as('cap1');await one('select shipping_deliver($1,null)',[s]);
   // A snapshot from before 5 December: the company owed the parcel when the customer sent one piece back.
   await raw("set session_replication_role='replica'");
   await raw("update orders set cod_state='due_from_carrier',owed_amount=0 where id=$1",[s]);
   await raw("set session_replication_role='origin'");
   const item=(await raw('select id from order_items where order_id=$1',[s]))[0];
   const back=async(key,note)=>{await as('admin');const ctx=await one('select order_return_context($1)',[s]);
    return one('select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[key,s,ctx.revision,JSON.stringify([{item_id:item.id,qty:1}]),note,true]);};
   await back(id(502),'رجعت قطعة');
   assert.equal(Number((await order(s)).owed_amount),0,'nothing was on him then');
   assert.equal(await one('select naturecare_private.shipping_restore_repair()'),1);
   const moved=Number((await order(s)).owed_amount);
   await as('admin');
   const p=await one('select order_return_preview($1,$2::jsonb)',[s,JSON.stringify([{item_id:item.id,qty:1}])]);
   assert.equal(Number(p.owed_reduction),Math.round(moved/2*100)/100,'one of the two pieces he still owes for');
   await back(id(503),'رجعت قطعة أخرى');
   const o=await order(s);
   assert.equal(Number(o.owed_amount),Number(o.items_total)-Number(o.wallet_refunded_total),'he owes the one piece the customer kept');
  });

  // Receives both balances in full, sends an order back whole, delivers a delivery order.
  const settle=async(k1,k2)=>{const [all,ship]=await balances();await as('admin');
   if(ship>0)await one('select receive_captain_payment($1,$2,$3,$4,$5)',[k1,id(2),ship,'تسوية '+k1,'shipping']);
   if(all-ship>0)await one('select receive_captain_payment($1,$2,$3,$4,$5)',[k2,id(2),all-ship,'تسوية '+k2,'delivery']);
   assert.deepEqual(await balances(),[0,0]);};
  const returnAll=async(o,key)=>{await as('admin');const ctx=await one('select order_return_context($1)',[o]);
   const items=(await raw('select id,qty from order_items where order_id=$1',[o])).map(i=>({item_id:i.id,qty:i.qty}));
   await as('admin');await one('select order_return_submit($1,$2,$3,$4::jsonb,$5,$6)',[key,o,ctx.revision,JSON.stringify(items),'رجع الطرد كاملاً',true]);};
  const delivered=async key=>{const d=await place(id(key),[{product_id:id(4),qty:1,profit:4}],area);
   await as('cap1');await one('select set_order_status($1,$2,null)',[d,'in_delivery']);await one('select deliver_order($1,null)',[d]);
   return Number((await order(d)).owed_amount);};
  await t.test('a shipping parcel returned after its money went out: undoing that outflow later leaves no shipping debt',async()=>{
   const shipEntries=async()=>Number((await raw("select coalesce(sum(amount),0) s from naturecare_private.custody_entries where captain_id=$1 and scope='shipping'",[id(2)]))[0].s);
   // The snapshot test above left the ledger as it stood before its restore; rebuild it as the restore does.
   await raw('select naturecare_private.rebuild_custody()');
   await settle(id(214),id(215));
   const base=await shipEntries();
   // A pickup he paid out of the parcel's money, the parcel then sent back whole, a delivery order, and the pickup
   // payment deleted afterwards.
   const p1=await shipped(44,zajilArea,'ZJ-0044');
   const q1=Number((await order(p1)).owed_amount);
   const [w]=await raw("insert into captain_payments(captain_id,amount,note,kind,withdrawal_id) values($1,$2,'دفع طلب قبض','withdrawal',gen_random_uuid()) returning id",[id(2),q1]);
   assert.deepEqual(await balances(),[0,0]);
   await returnAll(p1,id(504));
   const r1=await delivered(45);
   assert.deepEqual(await balances(),[r1-q1,0]);
   await raw('delete from captain_payments where id=$1',[w.id]);
   assert.equal(await shipEntries(),base,'no shipping parcel is outstanding');
   assert.deepEqual(await balances(),[r1,0],'what he owes is the delivery order, not shipping money');
   await settle(id(216),id(217));
   // The same with a shipping receipt the administration deletes after the parcel came back.
   const p2=await shipped(46,zajilArea,'ZJ-0046');
   const q2=Number((await order(p2)).owed_amount);
   await as('admin');await one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(218),id(2),q2,null,'shipping']);
   await returnAll(p2,id(505));
   const r2=await delivered(47);
   await raw('delete from captain_payments where id=$1',[id(218)]);
   assert.equal(await shipEntries(),base);
   assert.deepEqual(await balances(),[r2,0]);
   // A restore rebuilds the ledger from the same rows and gives the same split.
   await raw('select naturecare_private.rebuild_custody()');
   assert.deepEqual(await balances(),[r2,0]);
  });

  await t.test('cash he received from another captain and later gave back is spent at its own time',async()=>{
   await raw('update naturecare_private.peer_settings set cash_enabled=true where id');
   await settle(id(219),id(220));
   // Nour holds cash: an order of Sami's area handed to him and delivered.
   const n=await place(id(48),[{product_id:id(1),qty:2,profit:10}],area);
   await as('admin');await one('select admin_order_reassign($1,$2,$3)',[n,id(6),'نور يغطي الطلب']);
   await as('cap2');await one('select set_order_status($1,$2,null)',[n,'in_delivery']);await one('select deliver_order($1,null)',[n]);
   const p=await shipped(49,zajilArea,'ZJ-0049');
   const q=Number((await order(p)).owed_amount);
   const peer=id(9400),[{c:currency}]=await raw('select naturecare_private.currency_label() c');
   await as('cap2');await one('select peer_transfer_action($1,$2,$3,$4,$5::jsonb)',[peer,id(9410),0,'send',JSON.stringify({kind:'cash',receiver_id:id(2),amount:q,currency,note:'عهدة'})]);
   await as('cap1');await one('select peer_transfer_action($1,$2,$3,$4,$5::jsonb)',[peer,id(9411),1,'accept','{}']);
   assert.deepEqual(await balances(),[2*q,q]);
   // The administration receives Nour's cash against delivery; the parcel money is still on him.
   await as('admin');await one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(221),id(2),q,'نقد نور','delivery']);
   const r=await delivered(50);
   assert.deepEqual(await balances(),[q+r,q]);
   await as('admin');await one('select peer_transfer_action($1,$2,$3,$4,$5::jsonb)',[peer,id(9412),2,'reverse',JSON.stringify({note:'عادت العهدة فعلياً',returned:true})]);
   assert.deepEqual(await balances(),[r,r],'the cash he gave back comes off delivery first, then off the parcel money no receipt covered');
   await raw('select naturecare_private.rebuild_custody()');
   assert.deepEqual(await balances(),[r,r],'the same after a restore');
  });

  await t.test('a returned order and a payment moved to him count where they were first recorded, as a restore rebuilds them',async()=>{
   const same=async why=>{const live=await balances();await raw('select naturecare_private.rebuild_custody()');assert.deepEqual(await balances(),live,why);};
   await settle(id(222),id(223));
   // A delivery order, a pickup paid out of its money, a parcel, another delivery order, then the first order sent back.
   const d1=await place(id(51),[{product_id:id(4),qty:1,profit:4}],area);
   await as('cap1');await one('select set_order_status($1,$2,null)',[d1,'in_delivery']);await one('select deliver_order($1,null)',[d1]);
   const r1=Number((await order(d1)).owed_amount);
   await raw("insert into captain_payments(captain_id,amount,note,kind,withdrawal_id) values($1,$2,'دفع طلب قبض','withdrawal',gen_random_uuid())",[id(2),Math.round(r1/2)]);
   await shipped(52,zajilArea,'ZJ-0052');
   await delivered(53);
   await returnAll(d1,id(506));
   await same('a returned order');
   // A pickup recorded on Nour by mistake, a delivery order of Sami's, then the payment moved to Sami.
   const [w]=await raw("insert into captain_payments(captain_id,amount,note,kind,withdrawal_id) values($1,30,'دفع طلب قبض لسامي','withdrawal',gen_random_uuid()) returning id",[id(6)]);
   await delivered(54);
   await raw('update captain_payments set captain_id=$1 where id=$2',[id(2),w.id]);
   await same('a payment moved to him');
  });

  await t.test('a receipt for a parcel that came back after it is credit for the next parcel, not a debt on delivery money',async()=>{
   await settle(id(224),id(225));
   // A delivery order, a parcel received in full against shipping, a second parcel, then the first parcel sent back.
   const r=await delivered(55);
   const p1=await shipped(56,zajilArea,'ZJ-0056');
   const q1=Number((await order(p1)).owed_amount);
   await as('admin');await one('select receive_captain_payment($1,$2,$3,$4,$5)',[id(226),id(2),q1,'تسوية الطرد','shipping']);
   const p2=await shipped(57,zajilArea,'ZJ-0057');
   const q2=Number((await order(p2)).owed_amount);
   assert.deepEqual(await balances(),[r+q2,q2]);
   await returnAll(p1,id(507));
   assert.equal(q1,q2);
   assert.deepEqual(await balances(),[r,0],'the receipt for the parcel that came back pays the second parcel; the delivery order stays delivery money');
   await raw('select naturecare_private.rebuild_custody()');
   assert.deepEqual(await balances(),[r,0],'the same after a restore');
   await settle(id(227),id(228));
  });

  await t.test('his accounts: a count of the parcels marked lost or disputed with each company',async()=>{
   await as('cap1');
   const z=(await one('select captain_carrier_overview()')).companies.find(c=>c.id===zajil);
   assert.deepEqual(z.flagged,{count:0,lost:0,disputed:0,total:0});
  });

  await t.test('a parcel marked lost stays in view, apart from the parcels on their way, and moves no money',async()=>{
   const lost=await shipped(60,zajilArea,'ZJ-0060',false);
   await as('cap1');
   const zOf=async()=>(await one('select captain_carrier_overview()')).companies.find(c=>c.id===zajil);
   const before=await zOf(),owed=await balances();
   const r=await one('select captain_flag_carrier_order($1,$2,$3)',[lost,'lost','الشركة لا تجد الطرد']);
   assert.deepEqual([r.id,r.state,r.flag.kind,r.flag.note,r.flag.base_state],[lost,'lost','lost','الشركة لا تجد الطرد','in_flight']);
   const z=await zOf();
   assert.deepEqual([z.in_flight.count,z.flagged.count,z.flagged.lost,Number(z.flagged.total)],[before.in_flight.count-1,1,1,Number((await order(lost)).total)]);
   assert.deepEqual((await one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({state:'flagged'})])).rows.map(x=>x.id),[lost]);
   assert.deepEqual(await balances(),owed);
  });

  await t.test('a disputed parcel leaves the unpaid ones; when the company pays it after all, the payment ends the mark',async()=>{
   const disputed=await shipped(61,zajilArea,'ZJ-0061');
   await as('cap1');
   const zOf=async()=>(await one('select captain_carrier_overview()')).companies.find(c=>c.id===zajil);
   const before=await zOf();
   await one('select captain_flag_carrier_order($1,$2,$3)',[disputed,'disputed','الشركة تقول إن الزبون لم يدفع']);
   const z=await zOf();
   assert.deepEqual([z.due.count,z.flagged.disputed],[before.due.count-1,1]);
   assert.equal((await one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({state:'due',search:'ZJ-0061'})])).total,0);
   const row=(await one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({state:'disputed'})])).rows[0];
   assert.deepEqual([row.id,Number(row.cod_amount),row.overdue],[disputed,Number((await order(disputed)).cod_amount),false]);
   const paid=await rec(id(305),zajil,50,[{order_id:disputed}]);
   const after=(await one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({search:'ZJ-0061'})])).rows[0];
   assert.deepEqual([after.state,after.flag],['received',null]);
   const kept=await raw('select resolution_note from public.captain_carrier_flags where order_id=$1',[disputed]);
   assert.deepEqual(kept.map(k=>k.resolution_note),['قبضته في الدفعة #'+paid.payment_no]);
  });

  await t.test('marking checks what he typed and the order; he clears a mark, and a parcel that moves on ends it',async()=>{
   const flag=(o,kind,note)=>one('select captain_flag_carrier_order($1,$2,$3)',[o,kind,note]);
   const clear=(o,note)=>one('select captain_clear_carrier_flag($1,$2)',[o,note]);
   const o=(await raw("select id from orders where waybill_no='ZJ-0060'"))[0].id;
   await as('cap1');
   await assert.rejects(flag(o,'stolen','x'),/نوع/);
   await assert.rejects(flag(o,'disputed',' '),/اكتب/);
   await assert.rejects(flag(z1,'disputed','x'),/لا يُعلَّم/,'a paid order is not marked');
   await as('cap2');await assert.rejects(flag(o,'disputed','x'),/ليس ضمن/);
   await assert.rejects(clear(o,'x'),/ليس ضمن/);
   await as('cap1');
   assert.equal((await flag(o,'lost','الشركة لا تجد الطرد')).flag.note,'الشركة لا تجد الطرد','the same mark again after a lost reply');
   assert.equal((await flag(o,'disputed','الشركة تنكر استلامه')).flag.kind,'disputed','a different mark changes it');
   const back=await clear(o,'وجدته الشركة');
   assert.deepEqual([back.state,back.flag],['in_flight',null]);
   await assert.rejects(clear(o,'x'),/غير معلّم/);
   await flag(o,'lost','ضاع مرة أخرى');
   await one('select shipping_deliver($1,null)',[o]);
   const row=(await one('select captain_carrier_orders($1::jsonb)',[JSON.stringify({search:'ZJ-0060'})])).rows[0];
   assert.deepEqual([row.state,row.flag],['due',null]);
   const kept=await raw('select kind,resolution_note from public.captain_carrier_flags where order_id=$1 order by flagged_at,resolved_at',[o]);
   assert.deepEqual(kept.map(k=>[k.kind,k.resolution_note]),[['disputed','وجدته الشركة'],['lost','تغيّرت حالة الطرد']]);
  });
 }finally{await db.close();}
});
