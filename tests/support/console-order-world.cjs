// The orders the console handles several at a time, on the people of console-people.cjs. The area id(61) has the captain
// سامي (id(21)), id(62) has none. نور (id(22)) shares his warehouse id(11), جاد (id(23)) works from id(12), and هاني
// (id(24)) has stopped. Both products are in id(11), only the first in id(12).
const {randomUUID}=require('node:crypto');
const {consolePeople,id}=require('./console-people.cjs');

async function orderWorld(options){
 const people=await consolePeople(options),{db,raw,order,call}=people;
 await db.exec(`set session_replication_role=replica;
  insert into delivery_areas(id,province_id,name,delivery_fee) values('${id(62)}','${id(51)}','برزة',5);
  insert into warehouses(id,name) values('${id(12)}','W2');
  insert into captains(id,name,phone,email,warehouse_id,active,delivery_fee) values('${id(23)}','جاد','0944000003','jad@test','${id(12)}',true,9),
   ('${id(24)}','هاني','0944000004','hani@test','${id(11)}',false,5);
  update delivery_areas set captain_id='${id(21)}' where id='${id(61)}';
  insert into products(id,name,price,cost) values('${id(71)}','سيروم الورد',50,20),('${id(72)}','كريم الليل',50,20);
  insert into stock(warehouse_id,product_id,qty) values('${id(11)}','${id(71)}',20),('${id(11)}','${id(72)}',20),('${id(12)}','${id(71)}',20);
  insert into commerce_settings(id,supervisor_min,supervisor_max,availability_gate) values(true,0,20,false);
  insert into marketers(id,name) values('${id(42)}','ربى');
  update marketer_memberships set marketer_id='${id(42)}' where id='${id(41)}';
  set session_replication_role=origin;`);
 let next=0;
 // An order nobody has yet, with its lines ([product, pieces]), written as it is.
 const fresh=async(values={},items=[[71,2]])=>{
  const o=await order(++next,{status:'new',captain_id:null,...values});
  await db.exec('set session_replication_role=replica');
  for(const [p,qty] of items)await db.query('insert into order_items(order_id,product_id,qty,unit_price,list_price) values($1,$2,$3,50,50)',[o,id(p),qty]);
  await db.exec('set session_replication_role=origin');
  return o;
 };
 const assign=(items,args={},who='ordersWrite')=>call(who,'admin_orders_assign',{p_items:JSON.stringify(items.map(x=>typeof x==='string'?{order_id:x}:x)),p_request:randomUUID(),...args});
 const row=async o=>(await raw('select * from orders where id=$1',[o]))[0];
 const history=o=>raw('select status,note,by_email from order_events where order_id=$1 order by created_at,id',[o]);
 const told=o=>raw("select captain_id,kind,title,body from notifications where audience='captain' and order_id=$1 order by created_at,kind",[o]);
 const reserved=o=>raw('select warehouse_id,product_id,qty from stock_reservations where order_id=$1 order by product_id',[o]);
 return {...people,fresh,assign,row,history,told,reserved};
}
const states=answer=>answer.results.map(r=>r.state);

module.exports={orderWorld,states};
