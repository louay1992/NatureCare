-- Synthetic catalogue-volume seed for the offer-engine benchmark (docs/offer-engine-performance.ar.md). No real data:
-- every name, phone and e-mail is generated. Run it only on a private local cluster built by catalogue-chain.cjs:
--   psql -h <socket dir> -p <port> -d <db> -v n=2000 -f scripts/perf/catalogue-seed.sql   (n=5200 is the opt-in large fixture)
-- n SKUs = (n-800) single products + 200 families of 4 options; 206 offers; 150,000 orders over a year.
\set ON_ERROR_STOP on
\timing on
begin;
set session_replication_role = replica;
select setseed(0.42);
create or replace function pg_temp.u(t text) returns uuid language sql immutable as $$ select md5(t)::uuid $$;
-- Single product number i, wrapped to the singles that exist (identical to i for every offer at n=5200).
select set_config('perf.singles',(:n-800)::text,false);
create or replace function pg_temp.p(i int) returns uuid language sql stable as $$ select md5('p'||(1+(i-1)%current_setting('perf.singles')::int))::uuid $$;
insert into public.project_subscription(id,starts_on,valid_until,renewal_amount,currency) values (true,'2026-01-01','2027-12-31',0,'USD') on conflict do nothing;
insert into public.commerce_settings(id,supervisor_min,supervisor_max) values (true,5,15) on conflict do nothing;
insert into auth.users(id,email,email_confirmed_at,encrypted_password) values (pg_temp.u('admin'),'admin@load.test',now(),'x');
insert into auth.sessions(id,user_id) values (pg_temp.u('admin'),pg_temp.u('admin'));
insert into naturecare_private.otp_verified_sessions(session_id,user_id) values (pg_temp.u('admin'),pg_temp.u('admin'));
insert into public.admins(email,auth_user_id) values ('admin@load.test',pg_temp.u('admin'));
update public.warehouses set is_main=false where is_main;
insert into public.delivery_provinces(id,name,active) select pg_temp.u('prov'||i),'prov-'||lpad(i::text,2,'0'),true from generate_series(1,14) i;
insert into public.warehouses(id,name,is_main,province_id) values
 (pg_temp.u('wh1'),'wh-1',true,pg_temp.u('prov1')),(pg_temp.u('wh2'),'wh-2',false,pg_temp.u('prov5')),(pg_temp.u('wh3'),'wh-3',false,pg_temp.u('prov9'));
insert into auth.users(id,email,email_confirmed_at,encrypted_password) select pg_temp.u('capu'||i),'cap'||i||'@load.test',now(),'x' from generate_series(1,40) i;
insert into auth.sessions(id,user_id) select pg_temp.u('capu'||i),pg_temp.u('capu'||i) from generate_series(1,40) i;
insert into naturecare_private.otp_verified_sessions(session_id,user_id) select pg_temp.u('capu'||i),pg_temp.u('capu'||i) from generate_series(1,40) i;
insert into public.captains(id,name,phone,email,warehouse_id,auth_user_id,delivery_fee)
  select pg_temp.u('cap'||i),'cap-'||lpad(i::text,3,'0'),'0944'||lpad(i::text,6,'0'),'cap'||i||'@load.test',pg_temp.u('wh'||(1+i%3)),pg_temp.u('capu'||i),2000 from generate_series(1,40) i;
insert into public.delivery_areas(id,province_id,name,captain_id,delivery_fee)
  select pg_temp.u('area'||i),pg_temp.u('prov'||(1+i%14)),'area-'||lpad(i::text,3,'0'),pg_temp.u('cap'||(1+i%40)),3000 from generate_series(1,140) i;
-- catalogue: :n SKUs = (:n-800) singles + 200 families x 4 options
insert into public.product_categories(id,name,active,position) select pg_temp.u('cat'||i),'cat-'||lpad(i::text,2,'0'),true,i from generate_series(1,30) i;
insert into public.products(id,name,price,cost,category_id,active,app_published,marketer_profit_cap,summary,description,usage,ingredients,warnings,tags,published_at,created_at,marketer_points,max_order_qty)
select pg_temp.u('p'||i),'product-'||lpad(i::text,5,'0'),(10000+(random()*190)::int*1000),5000,pg_temp.u('cat'||(1+i%30)),true,(i%50<>0),20,
  repeat('ملخص تجريبي للمنتج ',6), repeat('وصف تجريبي مطول للمنتج يشرح الفوائد والاستخدام. ',10),
  repeat('طريقة الاستعمال التجريبية. ',8), repeat('مكون تجريبي، ',15), repeat('تحذير تجريبي. ',6),
  array['tag'||(i%40),'tag'||(i%7),'natural'], now()-(random()*365||' days')::interval, now()-(random()*400||' days')::interval, (i%5), 20
from generate_series(1,:n-800) i;
insert into public.products(id,name,price,cost,category_id,active,app_published,marketer_profit_cap,summary,description,usage,ingredients,warnings,tags,published_at,family_id,family_name,option_name,option_value,option_position,max_order_qty)
select pg_temp.u('f'||f||'o'||o),'family-'||f||' opt '||o,(20000+o*1000),8000,pg_temp.u('cat'||(1+f%30)),true,true,20,
  repeat('ملخص تجريبي للمنتج ',6), repeat('وصف تجريبي مطول للمنتج يشرح الفوائد والاستخدام. ',10),
  repeat('طريقة الاستعمال التجريبية. ',8), repeat('مكون تجريبي، ',15), repeat('تحذير تجريبي. ',6),
  array['tag'||(f%40),'family'], now()-(random()*365||' days')::interval,
  case when o=1 then null else pg_temp.u('f'||f||'o1') end,'family-'||f,'الحجم','size-'||o,o,20
from generate_series(1,200) f, generate_series(1,4) o;
insert into public.product_media(product_id,kind,role,url,thumb_url,position,width,height,alt)
select id,'image','card','https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/public/catalogue-media/'||id||'.webp',
  'https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/public/catalogue-media/'||id||'-480.webp',0,1080,1080,name from public.products;
insert into public.product_media(product_id,kind,role,url,thumb_url,position,width,height,alt)
select p.id,'image','','https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/public/catalogue-media/'||md5(p.id::text||g)::uuid||'.webp',
  'https://abcdefghijklmnopqrst.supabase.co/storage/v1/object/public/catalogue-media/'||md5(p.id::text||g)::uuid||'-480.webp',g,1080,1350,p.name
from public.products p, generate_series(1,2) g where abs(hashtext(p.id::text))%10<6;
insert into public.product_relations(product_id,related_id,kind,position)
select a.id,b.id,'alternative',k from (select id,row_number() over(order by id) rn from public.products) a
 join (select id,row_number() over(order by id) rn from public.products) b on b.rn in (a.rn+1,a.rn+2)
 cross join lateral (select case when b.rn=a.rn+1 then 0 else 1 end k) kk where a.rn%2=0;
insert into public.product_relations(product_id,related_id,kind,position)
select a.id,b.id,'complement',0 from (select id,row_number() over(order by id) rn from public.products) a
 join (select id,row_number() over(order by id) rn from public.products) b on b.rn=a.rn+7 where a.rn%3=0;
insert into public.product_collections(id,name,kind,position,active) select pg_temp.u('col'||i),'col-'||i,'curated',i,true from generate_series(1,10) i;
insert into public.product_collection_items(collection_id,product_id,position)
select pg_temp.u('col'||(1+(rn%10))),id,rn from (select id,row_number() over(order by id) rn from public.products) x where rn%17=0;
insert into public.stock(warehouse_id,product_id,qty) select w.id,p.id,(case when random()<0.15 then 0 else (random()*60)::int end) from public.products p cross join public.warehouses w;
-- offers
insert into public.product_offers(id,title,kind,scope,product_ids,discount_type,discount_value,starts_at,active,total_limit,position,channels)
select pg_temp.u('off-d'||i),'خصم '||i,'discount','products',array[pg_temp.p(i*7),pg_temp.p(i*7+1),pg_temp.p(i*7+2)],'percent',10,now()-interval '5 days',true,
  case when i%5=0 then 5000 end,i,'{customer,personal}' from generate_series(1,150) i;
insert into public.product_offers(id,title,kind,scope,category_id,discount_type,discount_value,starts_at,active,total_limit,position)
select pg_temp.u('off-c'||i),'خصم فئة '||i,'discount','category',pg_temp.u('cat'||i),'percent',5,now()-interval '5 days',true,case when i=1 then 20000 end,200+i from generate_series(1,3) i;
insert into public.product_offers(id,title,kind,scope,collection_id,discount_type,discount_value,starts_at,active,position)
values (pg_temp.u('off-col1'),'خصم مجموعة','discount','collection',pg_temp.u('col1'),'amount',1000,now()-interval '5 days',true,210);
insert into public.product_offers(id,title,kind,scope,product_ids,buy_qty,get_qty,starts_at,active,total_limit,position)
select pg_temp.u('off-b'||i),'اشترِ 2 واحصل 1 '||i,'bundle','products',array[pg_temp.p(1500+i*5)],2,1,now()-interval '5 days',true,case when i%4=0 then 3000 end,300+i from generate_series(1,20) i;
insert into public.product_offers(id,title,kind,scope,product_ids,buy_qty,get_qty,gift_product_id,starts_at,active,position)
select pg_temp.u('off-g'||i),'هدية '||i,'gift','products',array[pg_temp.p(1700+i*5)],1,1,pg_temp.p(1900+i),now()-interval '5 days',true,400+i from generate_series(1,10) i;
insert into public.product_offers(id,title,kind,scope,product_ids,buy_qty,get_qty,discount_type,discount_value,starts_at,active,position,channels)
select pg_temp.u('off-m'||i),'متعدد '||i,'multibuy','products',array[pg_temp.p(1100+i*3)],2,1,'percent',50,now()-interval '5 days',true,500+i,'{customer}' from generate_series(1,10) i;
insert into public.product_offers(id,title,kind,scope,category_id,free_delivery,starts_at,active,position,channels)
select pg_temp.u('off-del'||i),'توصيل مجاني '||i,'delivery','category',pg_temp.u('cat'||(10+i)),true,now()-interval '5 days',true,600+i,'{customer}' from generate_series(1,2) i;
insert into public.product_offers(id,title,kind,scope,product_ids,bundle_price,starts_at,active,position,channels)
select pg_temp.u('off-combo'||i),'كومبو '||i,'combo','products',array[pg_temp.p(800+i*2),pg_temp.p(801+i*2)],30000,now()-interval '5 days',true,700+i,'{customer}' from generate_series(1,5) i;
insert into public.product_offer_parts(offer_id,product_id,qty,position)
select pg_temp.u('off-combo'||i),pg_temp.p(800+i*2+k),1,k from generate_series(1,5) i, generate_series(0,1) k;
insert into public.product_offers(id,title,kind,scope,min_total,discount_type,discount_value,starts_at,active,position,channels)
select pg_temp.u('off-bask'||i),'سلة '||i,'basket','all',100000*i,'percent',5*i,now()-interval '5 days',true,800+i,'{customer,personal}' from generate_series(1,3) i;
insert into public.product_offers(id,title,kind,scope,product_ids,discount_type,discount_value,min_qty,starts_at,active,position,channels)
select pg_temp.u('off-pq'||i),'كمية '||i,'discount','products',array[pg_temp.p(2300+i)],'percent',15,5,now()-interval '5 days',true,900+i,'{personal}' from generate_series(1,2) i;
-- sales org (smaller than db-volume: 200 teams, 5,400 marketers; catalogue cost does not depend on it)
insert into auth.users(id,email,email_confirmed_at,encrypted_password) select pg_temp.u('supu'||i),'sup'||i||'@load.test',now(),'x' from generate_series(1,200) i;
insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone)
 select pg_temp.u('supu'||i),pg_temp.u('supreq'||i),pg_temp.u('admin'),'supervisor','s-'||lpad(i::text,4,'0'),'0911'||lpad(i::text,6,'0') from generate_series(1,200) i;
insert into public.sales_teams(id,name,join_code,supervisor_auth_id,default_margin,active,created_at)
 select pg_temp.u('team'||i),'team-'||lpad(i::text,4,'0'),'TEAM'||lpad(i::text,6,'0'),pg_temp.u('supu'||i),10,true,now()-interval '400 days' from generate_series(1,200) i;
insert into auth.users(id,email,email_confirmed_at,encrypted_password) select pg_temp.u('mu'||i),'m'||i||'@load.test',now(),'x' from generate_series(1,5400) i;
insert into public.marketers(id,name,phone,active) select pg_temp.u('mk'||i),'m-'||lpad(i::text,6,'0'),'0933'||lpad(i::text,6,'0'),true from generate_series(1,5400) i;
insert into public.marketer_memberships(id,auth_user_id,team_id,name,phone,province_id,status,marketer_id,requested_at,decided_at)
 select pg_temp.u('mm'||i),pg_temp.u('mu'||i),pg_temp.u('team'||(1+i%200)),'m-'||lpad(i::text,6,'0'),'0933'||lpad(i::text,6,'0'),
   pg_temp.u('prov'||(1+i%14)),'approved',pg_temp.u('mk'||i),now()-interval '380 days',now()-interval '379 days' from generate_series(1,5400) i;
insert into naturecare_private.staff_accounts(user_id,request_id,created_by,role,name,phone)
 select pg_temp.u('mu'||i),pg_temp.u('mreq'||i),pg_temp.u('admin'),'marketer','m-'||lpad(i::text,6,'0'),'0933'||lpad(i::text,6,'0') from generate_series(1,5400) i;
insert into auth.sessions(id,user_id) select pg_temp.u('mu'||i),pg_temp.u('mu'||i) from generate_series(1,50) i;
insert into naturecare_private.otp_verified_sessions(session_id,user_id) select pg_temp.u('mu'||i),pg_temp.u('mu'||i) from generate_series(1,50) i;
insert into auth.sessions(id,user_id) select pg_temp.u('supu'||i),pg_temp.u('supu'||i) from generate_series(1,20) i;
insert into naturecare_private.otp_verified_sessions(session_id,user_id) select pg_temp.u('supu'||i),pg_temp.u('supu'||i) from generate_series(1,20) i;
-- team margins pinned for team 2 on 300 products
insert into public.team_product_margins(team_id,product_id,margin) select pg_temp.u('team2'),pg_temp.u('p'||i),12 from generate_series(1,300) i on conflict do nothing;
-- orders: 150,000 over a year; items reference singles; 5% of items carry an offer line
create temp table o_seed as
select g n, case when g<=2000 then 1 else 1+floor(5400*power(random(),2.2))::int end mi,
  now()-(power(random(),0.8)*365||' days')::interval created, 1+(g%140) ai from generate_series(1,150000) g;
alter table o_seed add column st text;
update o_seed set st = case when created > now()-interval '36 hours' then (array['new','assigned','in_delivery','no_answer'])[1+(n%4)]
      when n%25=0 then 'cancelled' when n%40=0 then 'returned' else 'delivered' end;
insert into public.orders(id,customer_name,customer_phone,captain_id,status,items_total,delivery_fee,total,list_total,created_at,delivered_at,status_at,
  marketer_id,membership_id,province_id,area_id,fulfillment_warehouse_id,seller_auth_id,seller_role,origin_team_id,order_source,created_by,created_by_auth_user_id,customer_address)
select pg_temp.u('o'||o.n),'c-'||lpad(o.n::text,6,'0'),'09'||lpad(((o.n*7919)%100000000)::text,8,'0'),pg_temp.u('cap'||(1+o.ai%40)),o.st,
  50000,3000,53000,50000,o.created,case when o.st='delivered' then o.created+interval '20 hours' end,o.created+interval '1 hour',
  pg_temp.u('mk'||o.mi),pg_temp.u('mm'||o.mi),pg_temp.u('prov'||(1+o.ai%14)),pg_temp.u('area'||o.ai),pg_temp.u('wh'||(1+(1+o.ai%40)%3)),
  pg_temp.u('mu'||o.mi),'marketer',pg_temp.u('team'||(1+o.mi%200)),'marketer_app','m'||o.mi||'@load.test',pg_temp.u('mu'||o.mi),'street '||o.n
from o_seed o;
insert into public.order_items(order_id,product_id,qty,unit_price,list_price,offer)
select pg_temp.u('o'||o.n), pg_temp.u('p'||(1+((o.n*31+k*977)%(:n-800)))), 1+(o.n+k)%3, 25000, 22000,
  case when (o.n+k)%20=0 then jsonb_build_object('id',pg_temp.u('off-d'||(5*(1+(o.n%30))))::text,'kind','discount','role','discounted','regular_admin_price',22000,'admin_price',19800) end
from o_seed o cross join lateral generate_series(1,1+(o.n%4)) k;
insert into public.stock_reservations(warehouse_id,product_id,qty,order_id)
select o2.fulfillment_warehouse_id,i.product_id,sum(i.qty),i.order_id from public.order_items i join public.orders o2 on o2.id=i.order_id
where o2.status in ('new','assigned','in_delivery','no_answer') group by 1,2,4;
set session_replication_role = origin;
commit;
analyze;
select (select count(*) from public.products) products,(select count(*) from public.product_media) media,(select count(*) from public.product_offers) offers,
 (select count(*) from public.orders) orders,(select count(*) from public.order_items) items,(select count(*) from public.order_items where offer is not null) offer_items,(select count(*) from public.stock) stock;
