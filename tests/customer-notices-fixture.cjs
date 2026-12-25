/* The customer notification centre tests (20261226205000): the chat shop of tests/customer-chat-fixture.cjs with Rami,
   a second customer of Sara's store, and the calls every file of them makes. No test here. */
const {chatShop,id}=require('./customer-chat-fixture.cjs');

async function noticesShop(t){
 const s=await chatShop(t);
 const {c}=s;
 const read=(who=s.layla,stamp=null)=>s.call(who,'select customer_notices($1)',[stamp]);
 const events=async who=>(await read(who)).notices.map(n=>[n.event,!!n.read_at]);
 const settle=(who,args)=>s.call(who,'select customer_read_notices($1,$2,$3)',args);
 const status=(o,to)=>c.call('cap1','select set_order_status($1,$2,null)',[o,to]);
 const place=async(who,phone,request)=>{
  const q=await s.call(who,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[s.codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:1}]),'{}']);
  return (await s.call(who,'select customer_submit_order($1,$2,$3::jsonb)',[request,q.quote.id,JSON.stringify({recipient:{name:'زبون',phone},address:'المزة'})])).order.id;
 };
 const rami=await s.customer('0944500002','رامي');
 await s.call(rami,'select customer_link($1,false)',[s.codes.sara]);
 return {s,c,read,events,settle,status,place,rami};
}
module.exports={noticesShop,id};
