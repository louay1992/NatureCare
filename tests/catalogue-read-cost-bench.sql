-- Preview only. Synthetic inputs isolate the three changed steps, not end-to-end RPC times.
-- All test relations and functions live in pg_temp.
begin;
set local statement_timeout='20s';
set local lock_timeout='1s';
set local jit=off;
create temp table products as
  select md5(i::text)::uuid id from generate_series(1,624) i;
create unique index on products(id);
create temp table prices as
  select n, (select jsonb_object_agg(id,10) from (select id from pg_temp.products order by id limit n) q) prices
  from (values (20),(624)) sizes(n);
create temp table areas as
  select md5((i%13)::text)::uuid province_id,
    md5((case when i%13<5 then i%3 else i%13 end)::text)::uuid warehouse_id
  from generate_series(1,260) i;
analyze pg_temp.products;
analyze pg_temp.areas;
create function pg_temp.served_areas() returns setof pg_temp.areas language sql stable set search_path='' as $$
  select * from pg_temp.areas
$$;
create function pg_temp.multi(p_province uuid) returns boolean language sql stable set search_path='' as $$
  select count(distinct s.warehouse_id)>1 from pg_temp.served_areas() s where s.province_id=p_province
$$;
create temp table samples(stage text, iteration integer, improved boolean, ms numeric, answer text);
do $measure$
declare
  sc pg_temp.prices; started timestamptz; improved boolean; r text; ids uuid[];
begin
  -- Alternate order after one untimed warm-up pair.
  for i in 0..6 loop
    foreach improved in array case when i%2=0 then array[false,true] else array[true,false] end loop
      started:=clock_timestamp();
      if improved then
        select coalesce(jsonb_agg(g.province_id order by g.province_id),'[]')::text into r
          from (select province_id from pg_temp.served_areas() group by province_id having count(distinct warehouse_id)>1) g;
      else
        select coalesce(jsonb_agg(distinct s.province_id),'[]')::text into r from pg_temp.served_areas() s
         where pg_temp.multi(s.province_id);
      end if;
      insert into samples values('availability_260_areas',i,improved,extract(epoch from clock_timestamp()-started)*1000,r);

      started:=clock_timestamp();
      if improved then
        select coalesce(jsonb_agg(g.province_id order by g.province_id),'[]')::text into r
          from (select province_id from pg_temp.served_areas() group by province_id having count(distinct warehouse_id)>1) g;
      else
        with s as materialized (select distinct province_id from pg_temp.served_areas())
        select coalesce(jsonb_agg(distinct s.province_id),'[]')::text into r from s where pg_temp.multi(s.province_id);
      end if;
      insert into samples values('sync_13_provinces',i,improved,extract(epoch from clock_timestamp()-started)*1000,r);

      for sc in select * from pg_temp.prices loop
        started:=clock_timestamp();
        if improved and pg_catalog.jsonb_typeof(sc.prices)='object' then
          ids:=array(select p.id from pg_catalog.jsonb_object_keys(sc.prices) k(key)
              join pg_temp.products p on p.id::text=k.key);
        else
          ids:=array(select p.id from pg_temp.products p where sc.prices ? p.id::text);
        end if;
        -- storefront_catalog_of consumes this list with ANY, so order is irrelevant.
        insert into samples values('store_selector_'||sc.n,i,improved,extract(epoch from clock_timestamp()-started)*1000,
          (select array_agg(id order by id)::text from unnest(ids) id));
      end loop;
    end loop;
  end loop;
  if exists (select from samples group by stage having count(distinct answer)<>1 or count(answer)<>14) then
    raise exception 'Different catalogue answers';
  end if;
end $measure$;
select stage, count(*) filter(where improved) as pairs,
 round((percentile_cont(.5) within group(order by ms) filter(where not improved))::numeric,3) before_ms,
 round((percentile_cont(.5) within group(order by ms) filter(where improved))::numeric,3) after_ms,
 count(distinct answer)=1 same
from samples where iteration>0 group by stage order by stage;
rollback;
