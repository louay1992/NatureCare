-- Shipping orders, part 8 (owner's decision, 2 December 2026): two stages move by themselves.
-- * «في الطريق»: 24 hours after the parcel was handed to the company.
-- * «تم الوصول»: after the days the officer set for the area in his settings («بعد كم يوماً يصير جاهزاً للاستلام», default 7),
--   counted from the hand-over, the same clock as «جاهزة للاستلام».
-- The officer can still record either earlier by hand. A failed attempt and the way back are never moved: a return stays manual.
-- pg_cron runs the tick every 10 minutes where available; each move writes the order event the marketer reads.
begin;

create function naturecare_private.shipping_auto_tick() returns integer
language plpgsql security definer set search_path = '' as $$
declare o record; n integer := 0; target text;
begin
  for o in select x.id, x.shipping_stage, x.shipping_handed_at, d.pickup_days
    from public.orders x cross join lateral naturecare_private.shipping_days(x.id) d
    where x.fulfillment_type = 'shipping' and x.status = 'in_delivery' and x.shipping_handed_at is not null
      and x.shipping_stage in ('handed_to_carrier','in_transit')
      and x.shipping_handed_at <= now() - interval '24 hours'
    order by x.shipping_handed_at, x.id
    for update of x skip locked loop
    target := case when o.shipping_handed_at <= now() - make_interval(days => o.pickup_days) then 'arrived'
      when o.shipping_stage = 'handed_to_carrier' then 'in_transit' end;
    continue when target is null or target = o.shipping_stage;
    update public.orders set shipping_stage = target where id = o.id;
    insert into public.order_events(order_id, status, note) values (o.id, 'in_delivery', case target
      when 'in_transit' then 'الشحنة في الطريق · تلقائياً بعد 24 ساعة من التسليم لشركة الشحن'
      else format('وصلت الشحنة إلى فرع الشركة · تلقائياً بعد %s أيام من التسليم (إعداد المنطقة)', o.pickup_days) end);
    n := n + 1;
  end loop;
  return n;
end $$;
revoke all on function naturecare_private.shipping_auto_tick() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('naturecare-shipping-stages', '*/10 * * * *', 'select naturecare_private.shipping_auto_tick()');
  end if;
exception when others then raise notice 'pg_cron unavailable: shipping stages move only by hand';
end $$;

commit;
