// Orders for the tests that compare a faster read with the one it replaces: the chain up to a migration, 150 orders of
// every status, source and discount, and the rest of the chain applied when the test asks for it.
const fs=require('node:fs'),path=require('node:path');
const {bootstrap,id,claims,seedAccount,userId}=require('../database-fixture.cjs');
const folder=path.join(__dirname,'../../supabase/migrations'),ADMIN='scale-admin@test',SUP='scale-sup@test';

async function ordersBefore(migration){
 const {PGlite}=await import('@electric-sql/pglite'),db=new PGlite();
 const files=fs.readdirSync(folder).sort(),at=files.findIndex(f=>migration.test(f));
 if(at<0)throw Error('no migration '+migration);
 await bootstrap(db,{migrationFiles:files.slice(0,at)});
 for(const e of [ADMIN,SUP])await seedAccount(db,e);
 await db.exec(`set session_replication_role=replica;
  insert into admins(email,auth_user_id) values('${ADMIN}','${userId(ADMIN)}');
  insert into product_categories(id,name) values('${id(91)}','Care');
  insert into products(id,name,price,cost,category_id) values('${id(1)}','Rose',100,40,'${id(91)}'),('${id(2)}','Oil',50,20,null),('${id(3)}','Soap',30,10,'${id(91)}');
  insert into warehouses(id,name) values('${id(11)}','W1');
  insert into captains(id,name,phone,warehouse_id,delivery_fee) values('${id(21)}','Sami','0944000001','${id(11)}',5);
  insert into sales_teams(id,name,join_code,supervisor_auth_id,default_margin,team_no) overriding system value values('${id(31)}','Team A','TEAMA2026','${userId(SUP)}',10,701);
  insert into marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status) values('${id(41)}','${id(941)}','${id(31)}','Mira One','0900000201','${id(51)}','approved');
  insert into orders(id,customer_name,customer_phone,customer_address,note,captain_id,status,items_total,delivery_fee,total,list_total,created_at,delivered_at,status_at,
    membership_id,origin_team_id,order_source,fulfillment_type,discount,delivery_discount,offer,cancelled_by)
   select md5('so'||n)::uuid,'Customer '||n,(array['0933111111','0933222222','0944333'||lpad(n::text,3,'0')])[1+n%3],'Street '||n,case when n%6=0 then 'call first' end,
    case when n%4=0 then null else '${id(21)}'::uuid end,(array['new','assigned','delivered','cancelled','returned','delivered'])[1+n%6],100+n,5,105+n,90+n,
    now()-make_interval(hours=>n*7),case when 1+n%6 in (3,5,6) then now()-make_interval(hours=>n*7-5) end,now()-make_interval(hours=>n*6),
    case when n%5<>4 then '${id(41)}'::uuid end,case when n%5<>4 then '${id(31)}'::uuid end,(array['marketer_app','operations'])[1+(n%5=4)::int],'delivery',
    case when n%7=0 then 13 else 0 end,case when n%9=0 then 2 else 0 end,case when n%7=0 then '{"id":"o1","title":"Order offer"}'::jsonb end,case when 1+n%6=4 then 'admin' end
   from generate_series(1,150) n;
  insert into order_items(id,order_id,product_id,qty,unit_price,list_price,offer,wallet_returned_qty)
   select md5('si'||n||'-'||k)::uuid,md5('so'||n)::uuid,(array['${id(1)}','${id(2)}','${id(3)}'])[1+(n+k)%3]::uuid,k,50+n%7,45,
    case when n%12=0 then '{"id":"x","title":"Line offer","regular_admin_price":45,"admin_price":38}'::jsonb when n%11=0 and k=2 then '{"id":"y","role":"free"}'::jsonb end,case when n%13=0 then 1 else 0 end
   from generate_series(1,150) n cross join generate_series(1,3) k where k<=1+n%3;
  insert into order_price_snapshots(item_id,product_name,admin_price,supervisor_margin,marketer_price,marketer_profit,profit_cap,cost,team_id,supervisor_auth_id,membership_id,manager_share,deputy_share)
   select i.id,p.name,38,5,43,7,50,p.cost,'${id(31)}','${userId(SUP)}','${id(41)}',2,1 from order_items i join products p on p.id=i.product_id join orders o on o.id=i.order_id where o.membership_id is not null;
  insert into order_item_capital(item_id,capital,cost) select i.id,38,p.cost from order_items i join products p on p.id=i.product_id where i.qty<3;
  set session_replication_role=origin;`);
 await db.query("select set_config('request.jwt.claims',$1,false)",[claims(ADMIN)]);
 return {db,id,
  one:async(sql,args)=>Object.values((await db.query(sql,args)).rows[0])[0],
  apply:async()=>{for(const f of files.slice(at))await db.exec(fs.readFileSync(path.join(folder,f),'utf8'));},
 };
}
module.exports={ordersBefore};
