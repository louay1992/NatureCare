// An order with free delivery (an offer waives the area fee, 7), delivered by the captain: the owner's decision of
// 23 December 2026 on a full return of such an order (the captain keeps his wage, the company owes him the waived part).
const {shop,id}=require('./customer-fixture.cjs');
async function freeDeliveryOrder(t,phone,key,{free=true}={}){
 const s=await shop(t); const {c,codes,customer,call}=s;
 if(free)await c.call('admin','select admin_save_customer_threshold($1,$2::jsonb)',[null,JSON.stringify({active:true,title:'توصيل مجاني',min_total:100,free_delivery:true})]);
 const who=await customer(phone,'أحمد');
 await call(who,'select customer_link($1,false)',[codes.sara]);
 const q=await call(who,'select customer_quote_order($1,$2,$3,$4::jsonb,$5::jsonb)',[codes.sara,c.province,c.area,JSON.stringify([{product_id:id(1),qty:2}]),'{}']);
 const o=(await call(who,'select customer_submit_order($1,$2,$3::jsonb)',[key,q.quote.id,JSON.stringify({recipient:{name:'أحمد',phone},address:'المزة'})])).order;
 await c.deliver(o.id);
 const [{captain}]=await c.raw('select captain_id::text captain from orders where id=$1',[o.id]);
 return {...s,o,captain};
}
const custody=async(c,o)=>Number((await c.raw('select coalesce(sum(amount),0)::float8 n from naturecare_private.custody_entries where order_id=$1',[o]))[0].n);
const balance=async(c,captain)=>Number((await c.raw('select balance::float8 n from captain_balances where captain_id=$1',[captain]))[0].n);
const ledger=async(c,captain)=>Number((await c.raw('select coalesce(sum(amount),0)::float8 n from naturecare_private.custody_entries where captain_id=$1',[captain]))[0].n);
async function returnAll(c,o,ref){
 const ctx=await c.call('admin','select order_return_context($1)',[o]);
 return c.call('admin','select order_return_submit($1,$2,$3,$4::jsonb,$5,true)',[ref,o,ctx.revision,JSON.stringify(ctx.items.map(i=>({item_id:i.item_id,qty:i.qty-(i.returned_qty||0)}))),'أعاد الطلب']);
}
module.exports={freeDeliveryOrder,custody,balance,ledger,returnAll,id};
