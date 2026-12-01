-- Two read models for the console's new look (owner batch, console items 1 and 5).
-- admin_home_trends: orders created and delivered, and cash collected from captains, per Damascus day for the last
--   days (14 by default), for the charts on the home workspace. Counted on the server so the charts never depend on
--   the 300 closed orders and 100 payments the console happens to have loaded.
-- admin_low_stock_draft: the products of one captain warehouse that are low or out (the same rule and threshold as
--   the warehouse directory), with what the main warehouse can send and a suggested quantity that brings each one back
--   above the low-stock threshold. The console turns it into an editable transfer draft; nothing is written here.
begin;
set local lock_timeout='5s';

create function public.admin_home_trends(p_days integer default 14) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare span integer:=least(60,greatest(7,coalesce(p_days,14)));
 today date:=(now() at time zone 'Asia/Damascus')::date;
 first_day date; since timestamptz;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 first_day:=today-(span-1);
 since:=first_day::timestamp at time zone 'Asia/Damascus';
 return (with days as (
   select d::date as day from generate_series(first_day,today,interval '1 day') d
 ), created as (
   select (created_at at time zone 'Asia/Damascus')::date as day, count(*) n,
     count(*) filter (where status='delivered') delivered_now
   from public.orders where created_at>=since group by 1
 ), delivered as (
   select (delivered_at at time zone 'Asia/Damascus')::date as day, count(*) n
   from public.orders where delivered_at>=since group by 1
 ), collected as (
   select (created_at at time zone 'Asia/Damascus')::date as day, sum(amount) amount, count(*) n
   from public.captain_payments where kind='payment' and created_at>=since group by 1
 )
 select jsonb_build_object('days',span,'from',first_day,'to',today,'currency','ل.س',
  'series',coalesce((select jsonb_agg(jsonb_build_object('day',d.day,'created',coalesce(c.n,0),
    'delivered',coalesce(v.n,0),'collected',coalesce(p.amount,0),'payments',coalesce(p.n,0)) order by d.day)
   from days d left join created c on c.day=d.day left join delivered v on v.day=d.day left join collected p on p.day=d.day),'[]'::jsonb),
  'totals',jsonb_build_object('created',(select coalesce(sum(n),0) from created),
   'created_delivered',(select coalesce(sum(delivered_now),0) from created),
   'delivered',(select coalesce(sum(n),0) from delivered),
   'collected',(select coalesce(sum(amount),0) from collected),
   'payments',(select coalesce(sum(n),0) from collected))));
end $$;

create function public.admin_low_stock_draft(p_warehouse uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare low integer:=naturecare_private.inventory_threshold(); w public.warehouses; source public.warehouses;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 select * into w from public.warehouses where id=p_warehouse;
 if not found then raise exception 'المستودع غير موجود'; end if;
 if w.is_main then raise exception 'المستودع الرئيسي هو مصدر المناقلات؛ اختر مستودع كابتن'; end if;
 select * into source from public.warehouses where is_main order by name,id limit 1;
 return (with reserved as (
   select warehouse_id, product_id, sum(qty) qty from public.stock_reservations
   where warehouse_id in (p_warehouse, source.id) group by warehouse_id, product_id
 ), low_rows as (
   select p.id product_id, p.name, s.qty - coalesce(r.qty,0) available,
     coalesce(ms.qty,0) - coalesce(mr.qty,0) source_available
   from public.stock s join public.products p on p.id=s.product_id and p.active and p.archived_at is null
   left join reserved r on r.warehouse_id=p_warehouse and r.product_id=s.product_id
   left join public.stock ms on ms.warehouse_id=source.id and ms.product_id=s.product_id
   left join reserved mr on mr.warehouse_id=source.id and mr.product_id=s.product_id
   where s.warehouse_id=p_warehouse and s.qty - coalesce(r.qty,0) <= low
 )
 select jsonb_build_object('threshold',low,'warehouse_id',w.id,'warehouse',w.name,
  'source_id',source.id,'source',source.name,'total',(select count(*) from low_rows),
  'captains',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name)
    from public.captains c where c.warehouse_id=w.id and c.active),'[]'::jsonb),
  -- A transfer holds at most 150 products; the emptiest go first.
  'items',coalesce((select jsonb_agg(jsonb_build_object('product_id',x.product_id,'name',x.name,'available',x.available,
    'source_available',x.source_available,'suggested',greatest(1,low+1-x.available)) order by x.available,x.name,x.product_id)
   from (select * from low_rows order by available,name,product_id limit 150) x),'[]'::jsonb)));
end $$;

revoke all on function public.admin_home_trends(integer),public.admin_low_stock_draft(uuid) from public,anon;
grant execute on function public.admin_home_trends(integer),public.admin_low_stock_draft(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
