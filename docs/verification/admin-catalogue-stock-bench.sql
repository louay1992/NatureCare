-- Run on preview only, benchmarks the exact category/stock expressions with synthetic inputs.
begin;
set local statement_timeout='20s';
set local search_path=pg_temp,pg_catalog;
create temp table product_categories as select i id, 'category '||i as name from generate_series(0,12)i;
create unique index on product_categories(id);
create temp table products as select md5(i::text)::uuid id, i%13 as category_id from generate_series(1,5200)i;
create temp table stock as select md5(i::text)::uuid product_id, w qty from generate_series(1,4800)i cross join generate_series(1,3)w;
create index on stock(product_id);
create temp table stock_reservations as select md5(i::text)::uuid product_id, w qty from generate_series(1,2000)i cross join generate_series(1,2)w;
create index on stock_reservations(product_id);
analyze products;analyze product_categories;analyze stock;analyze stock_reservations;
create temp table samples(stage int,trial int,ms numeric,a text);
do $measure$
declare j int; k int; b timestamptz; a text;
begin
 for j in 0..10 loop
  for k in 0..1 loop
   b:=clock_timestamp();
   if (j+k)%2=0 then
    select md5(jsonb_agg(t order by t.id)::text) into a from (
    select p.id,(select name from product_categories where id=p.category_id) category,
       (select coalesce(sum(s.qty),0) from stock s where s.product_id=p.id) on_hand,
       (select coalesce(sum(r.qty),0) from stock_reservations r where r.product_id=p.id) reserved from products p) t;
   else
    select md5(jsonb_agg(t order by t.id)::text) into a from (
    select p.id,pc.name category,coalesce(stock_totals.qty,0) on_hand,coalesce(held_totals.qty,0) reserved
       from products p left join product_categories pc on pc.id=p.category_id
        left join (select product_id, sum(qty) qty from stock group by product_id) stock_totals on stock_totals.product_id=p.id
        left join (select product_id, sum(qty) qty from stock_reservations group by product_id) held_totals on held_totals.product_id=p.id) t;
   end if;
   insert into samples values((j+k)%2,j,extract(epoch from clock_timestamp()-b)*1000,a);
  end loop;
 end loop;
 if (select count(distinct samples.a)<>1 or count(samples.a)<>22 from samples) then raise exception 'Different stock summaries';end if;
end $measure$;
select stage, round(percentile_cont(.5) within group (order by ms)::numeric,3) p50, round(percentile_cont(.95) within group (order by ms)::numeric,3) p95, min(a) result from samples where trial>0 group by 1;
rollback;
