/* The heavy geography of the availability labels' budget (catalogue-delta spec §5.6, §12), added to the delta fixture:
   ten warehouses with a captain each, six governorates of three areas (three governorates served by several
   warehouses), the catalogue grown to `total` standalone SKUs with stock in forty patterns of warehouses, and the
   exceptions computed product by product: manual labels of every state, open orders with reservations, and boxes
   with sachets. Returns the exception counts and a plain product whose stock a test can move. */
const {id}=require('../database-fixture.cjs');

const G=n=>id(300000+n);

async function heavyGeography(c,total){
 const provinces=[];
 for(let p=0;p<6;p++)provinces.push(await c.save('province',null,{name:'Heavy province '+p}));
 const warehouses=Array.from({length:10},(_,i)=>G(i));
 const captains=Array.from({length:10},(_,i)=>G(20+i));
 await c.raw(`insert into warehouses(id,name,province_id) select w,'Heavy W'||n,($2::uuid[])[1+((n-1)%6)::int]
  from unnest($1::uuid[]) with ordinality u(w,n)`,[warehouses,provinces]);
 await c.raw(`insert into captains(id,name,phone,email,warehouse_id,delivery_fee,active)
  select k,'Heavy captain '||n,'0945'||lpad(n::text,6,'0'),'heavy-cap'||n||'@test',($2::uuid[])[n],0,true
  from unnest($1::uuid[]) with ordinality u(k,n)`,[captains,warehouses]);
 // Governorates 0-2: each area by another warehouse (labels by area); 3-5: one warehouse each.
 const byCaptain=new Map();
 for(let p=0;p<6;p++)for(let k=0;k<3;k++){
  const area=await c.save('area',null,{name:`Heavy ${p}-${k}`,province_id:provinces[p],delivery_fee:5});
  const w=p<3?p*3+k:[9,0,1][p-3];
  if(!byCaptain.has(w))byCaptain.set(w,[]);
  byCaptain.get(w).push(area);
 }
 for(const [w,areas] of byCaptain)await c.call('admin','select save_captain_areas($1,$2,$3)',[captains[w],areas,[]]);

 const have=Number((await c.raw('select count(*) n from products'))[0].n);
 const n=Math.max(0,total-have);
 const grown=Array.from({length:n},(_,i)=>G(1000+i));
 await c.raw(`insert into products(id,name,price,cost,category_id,marketer_profit_cap,app_published,published_at,description)
  select g.id,'Heavy '||lpad(g.n::text,5,'0'),20+(g.n*13)%400,5,$2,20,true,now()-interval '40 days','heavy '||g.n
  from unnest($1::uuid[]) with ordinality g(id,n)`,[grown,c.care]);
 // Forty patterns of warehouses with stock (some products have none).
 await c.raw(`insert into stock(warehouse_id,product_id,qty)
  select w.id,g.id,3 from unnest($1::uuid[]) with ordinality g(id,n) cross join unnest($2::uuid[]) with ordinality w(id,j)
  where (((g.n%40)+1)*(w.j+2))%7<3`,[grown,warehouses]);

 // Manual labels on every 35th product, cycling through the states.
 const manual=grown.filter((_,i)=>i%35===7);
 await c.raw(`insert into product_availability(product_id,mode,state,soon_line,eta_date,eta_source,blocked_visibility,label_text)
  select m.id,'manual',(array['soon','provinces','out','unavailable','available'])[1+(m.n%5)::int],m.n%3=0,
   case when m.n%5=0 then date '2027-01-15' end,case when m.n%5=0 then 'شحنة' end,
   case when m.n%2=0 then 'hide' else 'show' end,case when m.n%4=0 then 'نص '||m.n end
  from unnest($1::uuid[]) with ordinality m(id,n)`,[manual]);
 await c.raw(`insert into product_availability_provinces(product_id,province_id)
  select a.product_id,p from product_availability a cross join unnest($1::uuid[]) p
  where a.state='provinces' and a.product_id=any($2::uuid[]) and (p=$3 or p=$4)`,[provinces,manual,provinces[0],provinces[4]]);

 // Open orders with lines and reservations, and boxes with sachets (written without the triggers: seeding only).
 const orders=Array.from({length:60},(_,k)=>G(100000+k));
 const lines=orders.flatMap((o,k)=>[[o,grown[(k*41+11)%n]],[o,grown[(k*67+23)%n]]]);
 await c.db.exec('reset role;set session_replication_role=replica');
 try{
  await c.db.query(`insert into orders(id,customer_name,customer_phone,status,captain_id,order_source,items_total,total,list_total)
   select o,'Heavy client','0933000000',case when k%2=0 then 'new' else 'assigned' end,($2::uuid[])[1+(k%10)::int],'marketer_app',0,0,0
   from unnest($1::uuid[]) with ordinality u(o,k)`,[orders,captains]);
  await c.db.query(`insert into order_items(order_id,product_id,qty,unit_price,list_price,wallet_returned_qty)
   select o,p,1,1,1,0 from unnest($1::uuid[],$2::uuid[]) l(o,p) on conflict do nothing`,[lines.map(l=>l[0]),lines.map(l=>l[1])]);
  await c.db.query(`insert into stock_reservations(order_id,warehouse_id,product_id,qty)
   select distinct on (l.o) l.o,s.warehouse_id,l.p,1 from unnest($1::uuid[],$2::uuid[]) with ordinality l(o,p,n)
   join stock s on s.product_id=l.p and s.qty>0 where l.n%4=1 order by l.o,s.warehouse_id`,[lines.map(l=>l[0]),lines.map(l=>l[1])]);
 }finally{await c.db.exec('set session_replication_role=origin');}
 const boxes=grown.slice(4000,4030),sachets=grown.slice(3000,3030);
 await c.raw('update products set pack_of=b,pack_size=10 from unnest($1::uuid[],$2::uuid[]) x(s,b) where id=x.s',[sachets,boxes]);
 await c.raw('analyze');
 const sample=grown.find((x,i)=>i%35!==7&&i>=100&&i<3000&&!lines.some(l=>l[1]===x)&&((((i+1)%40)+1)*3)%7<3);
 return {exceptions:{manual:manual.length,order_lines:lines.length,boxes:boxes.length,sachets:sachets.length},sample,grown,warehouses,provinces};
}

module.exports={heavyGeography};
