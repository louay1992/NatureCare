// Real PostgreSQL transactions, only an explicitly supplied EMPTY disposable server.
const assert=require('node:assert/strict');const {Client}=require('pg');
const {company,id}=require('./goals-fixture.cjs');const {claims}=require('./database-fixture.cjs');
(async()=>{
 if(!process.env.PG_TEST_URL)throw Error('PG_TEST_URL must identify an empty disposable database');
 const clients=Array.from({length:3},()=>new Client({connectionString:process.env.PG_TEST_URL}));const [main,a,b]=clients;
 try{
 await main.connect();assert.equal(Number((await main.query("select count(*) n from pg_tables where schemaname='public'")).rows[0].n),0,'refuse a nonempty database');
 const c=await company('rvc',{exec:q=>main.query(q),query:(q,args)=>main.query(q,args)});
 await c.marketer('Mira',id(1001),id(1002),'Mira','0900000301',c.teams.A,'sup');
 await c.raw('insert into subscription_owners(user_id) values($1)',[c.who('admin').uid]);
 let seq=1010;const key=()=>id(seq++);
 const issue=async()=>{
 const campaign=await c.call('admin','select admin_reward_wheel_create($1)',[JSON.stringify({operation:key(),title:'اختبار تزامن',starts_at:new Date(Date.now()-3600000).toISOString(),ends_at:new Date(Date.now()+86400000).toISOString(),condition:'orders',threshold:1,spins_per_member:1,prizes:[{kind:'product_amount',label:'خصم وحدة',value:40,quantity:10,terms:{valid_days:10,channels:['customer','personal'],min_unit:100}}]})]);
 await c.call('admin',"select admin_reward_wheel_set_state($1,'active')",[campaign]);
 await c.sell('Mira',key());
 const s=await c.call('Mira','select marketer_reward_wheel()');
 assert.deepEqual([s.progress,s.spins],[1,1]);
 const r=await c.call('Mira','select marketer_spin_reward_wheel($1,$2)',[campaign,s.next_request]);await c.call('admin',"select admin_reward_wheel_set_state($1,'closed')",[campaign]);return r.draw.id;
 };
 await Promise.all([a.connect(),b.connect()]);
 for(const client of [a,b]){await client.query('set role authenticated');await client.query("select set_config('request.jwt.claims',$1,false)",[claims(c.who('Mira').email,c.who('Mira').uid)]);}
 const tx=async(client,q,args)=>{await client.query('begin');try{const r=Object.values((await client.query(q,args)).rows[0])[0];await client.query('commit');return r;}catch(e){await client.query('rollback');throw e;}};
 const customer=JSON.stringify({name:'اختبار تزامن',phone:'0933111111',address:'عنوان معزول'});
 const packet=v=>JSON.stringify([{product_id:id(1),qty:1,profit:2},{reward_voucher:v}]);
 const quote=v=>c.call('Mira','select commerce_quote_order($1,$2,$3)',[c.province,c.area,packet(v)]);
 const submit=(client,request,q,v)=>tx(client,'select commerce_submit_order($1,$2,$3,$4,$5,$6)',[request,q.revision,c.province,c.area,customer,packet(v)]);
 const v=await issue(),q=await quote(v),request=key();
 const same=await Promise.all([submit(a,request,q,v),submit(b,request,q,v)]);assert.equal(same[0],same[1],'lost replies return one order');
 const another=await issue(),q2=await quote(another);
 let result=await Promise.allSettled([submit(a,key(),q2,another),submit(b,key(),q2,another)]);
 assert.equal(result.filter(r=>r.status==='fulfilled').length,1,'one voucher cannot fund two requests');
 assert.match(result.find(r=>r.status==='rejected').reason.message,/استُخدمت|لم تعد متاحة/);
 // Give two distinct coupons only one remaining unit beyond all existing reservations.
 const v1=await issue(),v2=await issue();const q1=await quote(v1),q3=await quote(v2);
 await c.raw('update stock set qty=(select coalesce(sum(qty),0)+1 from stock_reservations where warehouse_id=$1 and product_id=$2) where warehouse_id=$1 and product_id=$2',[id(3),id(1)]);
 result=await Promise.allSettled([submit(a,key(),q1,v1),submit(b,key(),q3,v2)]);
 assert.equal(result.filter(r=>r.status==='fulfilled').length,1,'last stock is reserved by one coupon');
 assert.match(result.find(r=>r.status==='rejected').reason.message,/مخزون/);
 const rights=await c.call('Mira','select marketer_reward_vouchers()');assert.equal(rights.filter(v=>[v1,v2].includes(v.id)&&v.state==='used').length,1,'failed stock rolls back coupon use');
 console.log('reward voucher concurrent replay, single use and last-stock acceptance passed');

 // The same authenticated member chooses from two devices. The first opening
 // wins, both replies reconcile to it and two claims issue one prize.
 const monthly = await c.call('admin','select admin_monthly_activity_save($1,2)',[JSON.stringify({
   operation:key(),title:'اختبار قرار النشاط الشهري',starts_at:new Date(Date.now()-3600000).toISOString(),
   ends_at:new Date(Date.now()+86400000).toISOString(),claim_until:new Date(Date.now()+172800000).toISOString(),
   reward_points:13,reward_label:'نقاط الشهر',capacity:1,steps:[
     {metric:'orders',target:1,title:'طلب'},
     {metric:'product',target:1,product_id:id(4),title:'قطعة',alternative:{metric:'orders',target:1,title:'طلب جديد'}},
   ],
 })]);
 await c.call('admin',"select admin_monthly_activity_set_state($1,'active')",[monthly]);
 await c.call('Mira',"select marketer_monthly_activity_prizes('start',$1)",[monthly]);
 await c.sell('Mira',key(),1,id(4));
 const action=(client,name,step=null)=>tx(client,'select marketer_monthly_activity_prizes($1,$2,$3)',[name,monthly,step]);
 const [one,two]=await Promise.all([action(a,'choose_primary',2),action(b,'choose_alternative',2)]);
 assert.ok(['primary','alternative'].includes(one.task.choice));
 assert.deepEqual(one.task,two.task,'the losing device cannot replace the decision');
 assert.equal(one.task.confirmed,0);
 await c.sell('Mira',key(),1,id(4));
 const [first,again]=await Promise.all([action(a,'claim'),action(b,'claim')]);
 assert.equal(first.status,'claimed');
 assert.deepEqual(first.reward,again.reward);
 assert.equal(await c.count('select count(*) n from naturecare_private.marketer_point_adjustments where operation_id=$1',[first.reward.id]),1);
 console.log('monthly choice and claim concurrency passed');
 }finally{await Promise.allSettled(clients.map(c=>c.end()));}
})().catch(e=>{console.error(e);process.exit(1)});
