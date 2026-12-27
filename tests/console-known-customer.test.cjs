// A new order by phone starts from the number (20261230034000_known_customer.sql): a customer who ordered before is known
// by it, with the name, the area, the address and the note last used, and her latest orders. Only for the accounts that
// may create orders.
const {test}=require('node:test');
const assert=require('node:assert/strict');
const {consolePeople,at,id}=require('./support/console-people.cjs');

test('a customer who ordered before is known by her phone',async t=>{
 const {db,raw,call,order}=await consolePeople();
 const known=(phone,who='ordersWrite')=>call(who,'admin_customer_by_phone',{p_phone:phone});
 const days=n=>at(-24*n),HERS='0933111222';
 try{
  await db.exec(`insert into delivery_areas(id,province_id,name,delivery_fee) values('${id(62)}','${id(51)}','كفرسوسة',7);
   insert into products(id,name,price) values('${id(1)}','سيروم',10),('${id(2)}','كريم',20);`);
  // Eight orders of hers, the phone written as each seller wrote it; the newest was taken by an old screen without an area.
  const spelled=['+963 933 111 222','0933-111-222','00963933111222','٠٩٣٣١١١٢٢٢'];
  for(let i=1;i<=6;i++)await order(i,{customer_phone:spelled[i%4],customer_name:'هبة',status:['delivered','delivered','returned','cancelled','delivered','delivered'][i-1],created_at:days(40-i),total:100+i});
  await order(7,{customer_phone:HERS,customer_name:'هبة قاسم',status:'in_delivery',created_at:days(2),area_id:id(62),customer_address:'جانب الحديقة',note:'اتصال قبل الوصول',total:207});
  await order(8,{customer_phone:HERS,customer_name:'هبة قاسم أحمد',status:'new',captain_id:null,created_at:days(1),area_id:null,province_id:null,customer_address:null,note:null,total:208});
  await order(20,{customer_phone:'0933111223',customer_name:'غيرها'});
  await order(21,{customer_phone:'',customer_name:'بلا هاتف'});
  await db.exec('set session_replication_role=replica');
  await raw("insert into order_items(order_id,product_id,qty,unit_price,list_price) values($1,$2,2,10,10),($1,$3,1,20,20)",[id(107),id(1),id(2)]);
  await db.exec('set session_replication_role=origin');

  await t.test('the answer fills the form: name, area, address and note, each as last used',async()=>{
   const c=await known(HERS);
   assert.deepEqual(Object.keys(c).sort(),['address','area','area_id','first_order_at','known','last_order_at','name','note','open','orders','past','phone','province','province_id']);
   assert.deepEqual([c.known,c.phone,c.name],[true,HERS,'هبة قاسم أحمد']);
   // The newest order has no area, so the place is the one of the newest order that has one, whole.
   assert.deepEqual([c.area_id,c.area,c.province_id,c.province,c.address,c.note],[id(62),'كفرسوسة',id(51),'دمشق','جانب الحديقة','اتصال قبل الوصول']);
   assert.deepEqual([c.open,c.past],[2,{delivered:4,returned:1,cancelled:1}]);
   assert.ok(Math.abs(new Date(c.last_order_at)-new Date(days(1)))<5e3&&Math.abs(new Date(c.first_order_at)-new Date(days(39)))<5e3);
   assert.deepEqual(c.orders.map(o=>o.order_no),[8,7,6,5,4],'the last five, newest first');
   assert.deepEqual(Object.keys(c.orders[1]).sort(),['created_at','id','order_no','products','status','total']);
   assert.deepEqual([c.orders[1].id,c.orders[1].status,Number(c.orders[1].total)],[id(107),'in_delivery',207]);
   assert.deepEqual(c.orders[1].products.map(p=>[p.name,Number(p.qty)]).sort(),[['سيروم',2],['كريم',1]].sort());assert.deepEqual(c.orders[0].products,[]);
  });
  await t.test('however the number is typed, she is the same customer',async()=>{
   const same=await known(HERS);
   for(const phone of ['+963933111222','00963 933 111 222','963933111222','933111222','٠٩٣٣ ١١١ ٢٢٢','۰۹۳۳۱۱۱۲۲۲',' 0933-111-222 '])assert.deepEqual(await known(phone),same,phone);
  });
  await t.test('an unknown, partial or empty number is nobody, without an error',async()=>{
   for(const [phone,kept] of [['0999888777','0999888777'],['0933111','0933111'],['',''],[null,''],['هبة',''],['0','0']])assert.deepEqual(await known(phone),{known:false,phone:kept},String(phone));
  });
  await t.test('orders without an area still give the last address',async()=>{
   await order(30,{customer_phone:'0944555666',area_id:null,province_id:null,customer_address:'قرب المدرسة',created_at:days(3)});
   const c=await known('0944555666');assert.deepEqual([c.known,c.area_id,c.area,c.province_id,c.address],[true,null,null,null,'قرب المدرسة']);
  });
  await t.test('for the accounts that may create orders only',async()=>{
   assert.equal((await known(HERS,'full')).known,true);
   for(const who of ['ordersRead','followupsWrite','both','catalogue','captain','marketer','supervisor'])await assert.rejects(known(HERS,who),{code:'PT403',message:'غير مسموح'},who);
   await assert.rejects(known(HERS,null),{code:'42501'});
  });
 }finally{await db.close();}
});
