-- The console's home workspace redesign (owner's decision, 4 December 2026).
-- 1. Today against yesterday at the same hour: admin_home_trends returns `yesterday` (orders created, orders delivered
--    and captain cash collected from yesterday's Damascus midnight up to this time yesterday), so a morning never reads
--    as a drop against a whole day.
-- 2. One bar instead of the delivery ring: `split` counts the period's orders by where each stands now. Each part opens
--    the orders list on the same rule, so the bar and the list always agree. The parts are statuses the order filter
--    understands, next to waiting, followup and pricing:
--      delivered  delivered
--      moving     still in hand (new, assigned, in delivery, no answer, other note) without an open postponement
--      postponed  still in hand with an open postponement (naturecare_private.order_followups, kind postpone)
--      ended      closed without delivery (cancelled, returned, closed)
begin;
set local lock_timeout='5s';

create or replace function naturecare_private.order_status_matches(o public.orders, p_statuses jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_statuses is null or jsonb_typeof(p_statuses) <> 'array' or jsonb_array_length(p_statuses) = 0
    or exists (select 1 from jsonb_array_elements_text(p_statuses) st where st = o.status
      or (st = 'waiting' and o.status = 'new' and o.captain_id is null)
      or (st = 'followup' and o.status in ('no_answer', 'closed', 'other'))
      or (st = 'pricing' and exists (select 1 from public.price_requests r where r.order_id = o.id and r.status = 'pending'))
      or (st in ('moving', 'postponed') and o.status in ('new', 'assigned', 'in_delivery', 'no_answer', 'other')
        and (st = 'postponed') = exists (select 1 from naturecare_private.order_followups f
          where f.order_id = o.id and f.status = 'open' and f.kind = 'postpone'))
      or (st = 'ended' and o.status in ('cancelled', 'returned', 'closed')))
$$;

create or replace function public.admin_home_trends(p_days integer default 14) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare span integer:=least(60,greatest(7,coalesce(p_days,14)));
 today date:=(now() at time zone 'Asia/Damascus')::date;
 first_day date; since timestamptz; yesterday_start timestamptz; same_hour timestamptz:=now()-interval '1 day';
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 first_day:=today-(span-1);
 since:=first_day::timestamp at time zone 'Asia/Damascus';
 yesterday_start:=(today-1)::timestamp at time zone 'Asia/Damascus';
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
   'payments',(select coalesce(sum(n),0) from collected)),
  'split',(select jsonb_build_object(
    'delivered',count(*) filter (where naturecare_private.order_status_matches(o,'["delivered"]'::jsonb)),
    'moving',count(*) filter (where naturecare_private.order_status_matches(o,'["moving"]'::jsonb)),
    'postponed',count(*) filter (where naturecare_private.order_status_matches(o,'["postponed"]'::jsonb)),
    'ended',count(*) filter (where naturecare_private.order_status_matches(o,'["ended"]'::jsonb)))
   from public.orders o where o.created_at>=since),
  'yesterday',jsonb_build_object(
   'created',(select count(*) from public.orders where created_at>=yesterday_start and created_at<=same_hour),
   'delivered',(select count(*) from public.orders where delivered_at>=yesterday_start and delivered_at<=same_hour),
   'collected',(select coalesce(sum(amount),0) from public.captain_payments
     where kind='payment' and created_at>=yesterday_start and created_at<=same_hour))));
end $$;

notify pgrst,'reload schema';
commit;
