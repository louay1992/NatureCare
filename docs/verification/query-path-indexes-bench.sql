begin;
set local statement_timeout='30s';
set local lock_timeout='500ms';
set local search_path=pg_temp,pg_catalog;
create temp table membership_events(id bigint primary key,member_id uuid,team_id uuid,from_team_id uuid,at timestamptz,body text);
create index on membership_events(member_id,at desc);
create temp table staff_accounts(user_id uuid primary key,province_id uuid,role text,name text);
create index on staff_accounts(role);
create temp table marketer_notices(id uuid primary key,member_id uuid,created_at timestamptz,pickup_id uuid,ads_campaign_id uuid,ads_quote_id uuid,province_id uuid, body text);
create index on marketer_notices(member_id,created_at desc,id desc);
create temp table leader_notices(id uuid primary key,team_id uuid,user_id uuid,created_at timestamptz);
create index on leader_notices(user_id,created_at desc);
create temp table product_media(id uuid primary key,product_id uuid,kind text,role text,position integer,url text);
create index on product_media(product_id,position);
insert into membership_events select i,md5(i::text)::uuid,md5((i%703)::text)::uuid,case when i%991=0 then md5((i%703)::text)::uuid end,now()-i*interval '1 second',repeat('x',60) from generate_series(1,20000)i;
insert into staff_accounts select md5(i::text)::uuid,md5((i%13)::text)::uuid,'staff',repeat('n',30) from generate_series(1,20000)i;
insert into marketer_notices select md5(i::text)::uuid,md5((i%19000)::text)::uuid,now(),case when i%1000=0 then md5(i::text)::uuid end,case when i%10000=0 then md5(i::text)::uuid end,case when i%10000=0 then md5(i::text)::uuid end,case when i%20000=0 then md5(i::text)::uuid end,repeat('m',120) from generate_series(1,40000)i;
insert into leader_notices select md5(i::text)::uuid,md5((i%700)::text)::uuid,md5((i%500)::text)::uuid,now() from generate_series(1,2000)i;
insert into product_media select md5(i::text)::uuid,md5(((i-1)/5+1)::text)::uuid,case when i%5=0 then 'video' else 'image' end,case when i%5=3 then 'card' else 'other' end,i%5,repeat('u',100)||i from generate_series(1,26000)i;
analyze membership_events; analyze staff_accounts; analyze marketer_notices; analyze leader_notices; analyze product_media;
create temp table samples(stage text, scenario text,trial int,ms numeric, answer text,plan text);
create function pg_temp.sample(stage text) returns void language plpgsql as $measure$
declare rec record; a text; b timestamptz; j int; p json;
begin
 for rec in select * from (values
 ('team', $$select string_agg(id::text,',' order by id) from (select id from membership_events where team_id=md5('9')::uuid order by at desc,id desc limit 20) q$$),
 ('former_team', $$select count(*)::text from membership_events where from_team_id=md5('288')::uuid$$),
 ('province', $$select count(user_id)::text from staff_accounts where province_id=md5('7')::uuid$$),
 ('pickup', $$select count(*)::text from marketer_notices where pickup_id=md5('20000')::uuid$$),
 ('ads_campaign', $$select count(*)::text from marketer_notices where ads_campaign_id=md5('20000')::uuid$$),
 ('ads_quote', $$select count(*)::text from marketer_notices where ads_quote_id=md5('20000')::uuid$$),
 ('notice_province', $$select count(*)::text from marketer_notices where province_id=md5('20000')::uuid$$),
 ('leader_team', $$select count(*)::text from leader_notices where team_id=md5('12')::uuid$$),
 ('first_image_5200', $$select md5(string_agg((select v.url from product_media v where v.product_id=md5(i::text)::uuid and v.kind='image' order by (v.role='card') desc,v.position,v.id limit 1),',' order by i)) from generate_series(1,5200)i$$)
 ) v(s,q) loop
  execute 'explain (format json,costs off) '||rec.q into p;
  for j in 0..15 loop
   b:=clock_timestamp();
   execute rec.q into a;
   insert into samples values(stage,rec.s,j,extract(epoch from clock_timestamp()-b)*1000,a,p::text);
  end loop;
 end loop;
end $measure$;
create temp table old_membership_events (like membership_events including indexes); insert into old_membership_events select * from membership_events;
create temp table old_staff_accounts (like staff_accounts including indexes); insert into old_staff_accounts select * from staff_accounts;
create temp table old_marketer_notices (like marketer_notices including indexes); insert into old_marketer_notices select * from marketer_notices;
create temp table old_leader_notices (like leader_notices including indexes); insert into old_leader_notices select * from leader_notices;
create temp table old_product_media (like product_media including indexes); insert into old_product_media select * from product_media;
select pg_temp.sample('before');
-- Keep locks bounded when applying via the transactional migration runner.
-- FK probes on operational tables. The address, transfer and historical import
-- tables are not part of this migration. Sparse links do not index null rows.
create index membership_events_team_at on pg_temp.membership_events(team_id, at desc, id desc);
create index membership_events_from_team on pg_temp.membership_events(from_team_id) where from_team_id is not null;
create index staff_accounts_by_province on pg_temp.staff_accounts(province_id);
create index marketer_notices_by_pickup on pg_temp.marketer_notices(pickup_id) where pickup_id is not null;
create index marketer_notices_by_campaign on pg_temp.marketer_notices(ads_campaign_id) where ads_campaign_id is not null;
create index marketer_notices_by_quote on pg_temp.marketer_notices(ads_quote_id) where ads_quote_id is not null;
create index marketer_notices_by_province on pg_temp.marketer_notices(province_id) where province_id is not null;
create index leader_notices_by_team on pg_temp.leader_notices(team_id) where team_id is not null;
-- Exact precedence shared by captain_stock, captain_sale_cards and basket_tiers.
create index product_media_image_first on pg_temp.product_media(product_id, (role='card') desc, position, id) where kind='image';

select pg_temp.sample('after');
-- Alternate equally sized fresh batches on independent copies. No repeated keys.
do $writes$
declare j int; k int; b timestamptz;
begin
 for j in 0..15 loop
  for k in 0..1 loop
   if (j+k)%2=0 then
    b:=clock_timestamp();
   insert into old_membership_events select 20000+j*200+i,md5(i::text)::uuid,md5((i%703)::text)::uuid,null,now(),repeat('x',60) from generate_series(1,200)i;
   insert into old_staff_accounts select md5(('s'||i||'/'||j)::text)::uuid,md5((i%13)::text)::uuid,'staff',repeat('n',30) from generate_series(1,200)i;
   insert into old_marketer_notices select md5(('m'||i||'/'||j)::text)::uuid,md5(i::text)::uuid,now(),null,null,null,null,repeat('m',120) from generate_series(1,200)i;
   insert into old_leader_notices select md5(('l'||i||'/'||j)::text)::uuid,md5(i::text)::uuid,md5(i::text)::uuid,now() from generate_series(1,200)i;
   insert into old_product_media select md5(('p'||i||'/'||j)::text)::uuid,md5(i::text)::uuid,'image','card',6,repeat('u',100) from generate_series(1,200)i;

    insert into samples values('before','insert_1000',j,extract(epoch from clock_timestamp()-b)*1000,'1000',null);
   else
    b:=clock_timestamp();
   insert into membership_events select 20000+j*200+i,md5(i::text)::uuid,md5((i%703)::text)::uuid,null,now(),repeat('x',60) from generate_series(1,200)i;
   insert into staff_accounts select md5(('s'||i||'/'||j)::text)::uuid,md5((i%13)::text)::uuid,'staff',repeat('n',30) from generate_series(1,200)i;
   insert into marketer_notices select md5(('m'||i||'/'||j)::text)::uuid,md5(i::text)::uuid,now(),null,null,null,null,repeat('m',120) from generate_series(1,200)i;
   insert into leader_notices select md5(('l'||i||'/'||j)::text)::uuid,md5(i::text)::uuid,md5(i::text)::uuid,now() from generate_series(1,200)i;
   insert into product_media select md5(('p'||i||'/'||j)::text)::uuid,md5(i::text)::uuid,'image','card',6,repeat('u',100) from generate_series(1,200)i;

    insert into samples values('after','insert_1000',j,extract(epoch from clock_timestamp()-b)*1000,'1000',null);
   end if;
  end loop;
 end loop;
end $writes$;
do $$begin if exists(select scenario from samples group by scenario having count(distinct answer)<>1 or count(*)<>32 or count(answer)<>32) then raise exception 'results diverged';end if;end$$;
select scenario,stage,round(percentile_cont(.5) within group (order by ms)::numeric,3) p50,round(percentile_cont(.95) within group (order by ms)::numeric,3) p95,
 max(substring(plan from '"Index Name": "([^"]+)"')) chosen, min(left(answer,12)) result_prefix
 from samples where trial>0 group by 1,2 order by 1,2;
rollback;
