-- express_areas without a timer (PR C1; spec C1.4 with both review resolutions). Rollback:
-- docs/verification/team-chat-realtime-rollback.sql.
--
-- No Realtime topic, no state row and no trigger on any table a captain writes: an availability flip is seen at the next
-- read, and placing an order re-validates on the server anyway (express_submit). The read gains one top-level key,
-- next_change_at: the earliest future instant among each enabled area's window opening and closing today (the window of
-- naturecare_private.express_available: starts to closes minus duration, local time) and its opening tomorrow. A captain's
-- shift end is never a boundary here: it is the captain's own time and no other account may learn it ahead (review
-- C1-SEC-1); a shift that ends is seen at the next 5-minute read, and express_submit re-validates anyway. The app reads
-- on entering the cart's place or review stage, on resume, at next_change_at plus 0-20 s of jitter, and every 5 minutes
-- while that stage is on screen (was every 45 s).
-- Every area entry is unchanged; a caller without a business account still gets an empty object.
begin;

create or replace function public.express_areas() returns jsonb language sql stable security definer set search_path='' as $$
 with lt as (select naturecare_private.express_local_time() t),
 pol as (select p.area,p.starts,p.closes,p.duration from naturecare_private.express_policy p
   join public.delivery_areas a on a.id=p.area and a.active and a.fulfillment_mode='delivery' where p.enabled),
 bounds as (
  -- Local window boundaries become instants relative to now(), so they follow express_local_time() wherever it is set.
  select now()+(v.b-lt.t) instant from pol cross join lt cross join lateral (values
    (date_trunc('day',lt.t)+make_interval(mins=>pol.starts)),
    (date_trunc('day',lt.t)+make_interval(mins=>pol.closes-pol.duration)),
    (date_trunc('day',lt.t)+interval '1 day'+make_interval(mins=>pol.starts))) v(b)
  where v.b>lt.t)
 select case when public.current_business_auth_id() is null then '{}'::jsonb else
  (select coalesce(jsonb_object_agg(p.area,jsonb_build_object('rural',p.rural,'minutes',p.duration,'factor',p.factor,
   'updated',p.updated,'messages',p.messages,'available',e.area_id is not null)),'{}')
   from naturecare_private.express_policy p join public.delivery_areas a on a.id=p.area and a.active and a.fulfillment_mode='delivery'
   left join (select distinct area_id from naturecare_private.express_available()) e on e.area_id=p.area)
  || jsonb_build_object('next_change_at',(select min(instant) from bounds)) end
$$;

commit;
