-- Restore the two function bodies from before 20261231093000. Check later migrations before use.
-- 20261231111500 hides the custody amounts inside earnings_admin_pickups, which this file writes whole: roll that one back
-- first (pickup-custody-right-rollback.sql), or this file would show them to every reader without any error.
do $guard$
begin
  if position('case when money' in pg_get_functiondef('public.earnings_admin_pickups(uuid,uuid,text)'::regprocedure)) > 0 then
    raise exception 'guard: 20261231111500 is still applied; run pickup-custody-right-rollback.sql first';
  end if;
end $guard$;

CREATE OR REPLACE FUNCTION naturecare_private.offer_for(p_product uuid, p_channel text, p_qty integer)
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title, 'description', f.description,
    'discount_type', f.discount_type, 'discount_value', f.discount_value, 'starts_at', f.starts_at, 'ends_at', f.ends_at,
    'max_per_order', f.max_per_order, 'remaining', case when f.total_limit is not null then f.total_limit - u.used end,
    'style', f.style, 'total_limit', f.total_limit,
    'provinces', case when f.style = 'clearance' then coalesce((select jsonb_agg(d.name order by d.name) from public.delivery_provinces d
      where d.id = any(f.province_ids)), '[]'::jsonb) end,
    'regular_admin_price', p.price, 'admin_price', x.price)
    || case when f.min_qty is not null then jsonb_build_object('min_qty', f.min_qty) else '{}'::jsonb end
  from public.products p
    join public.product_offers f on f.kind = 'discount' and f.active and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())
      and p_channel = any(f.channels) and (f.min_qty is null or f.min_qty <= coalesce(p_qty, 0))
      and naturecare_private.offer_covers(f, p)
    cross join lateral (select naturecare_private.offer_price(f.discount_type, f.discount_value, p.price) price) x
    cross join lateral (select case when f.total_limit is null then 0 else naturecare_private.offer_used(f.id) end used) u
  where p.id = p_product and x.price > 0 and x.price < p.price and (f.total_limit is null or u.used < f.total_limit)
  order by x.price, f.position, f.created_at, f.id limit 1
$function$;

CREATE OR REPLACE FUNCTION public.earnings_admin_pickups(p_captain uuid DEFAULT NULL::uuid, p_province uuid DEFAULT NULL::uuid, p_status text DEFAULT NULL::text)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare st text:=nullif(btrim(coalesce(p_status,'')),'');
begin
 if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
 if st is not null and st not in ('pending','unassigned','paid','rejected','cancelled') then raise exception 'حالة طلب القبض غير معروفة'; end if;
 return (with scoped as (
   select w.*, coalesce(w.delivered_by_captain,w.captain_id) shown_captain, a.province_id
   from naturecare_private.withdrawals w left join public.delivery_areas a on a.id=w.area_id
   where (p_captain is null or coalesce(w.delivered_by_captain,w.captain_id)=p_captain)
     and (p_province is null or a.province_id=p_province)
 ), matched as (
   select * from scoped where st is null
    or (st='unassigned' and status='pending' and captain_id is null)
    or (st='cancelled' and cancelled_by_owner)
    or (st in ('pending','paid','rejected') and status=st and not cancelled_by_owner)
 ), page as (
   select * from matched order by requested_at desc, id limit 300
 )
 select jsonb_build_object('requests',coalesce((select jsonb_agg(jsonb_build_object(
  'id',w.id,'request_no',w.request_no,'user_id',w.user_id,'name',naturecare_private.person_name(w.user_id),
  'phone',(select phone from naturecare_private.staff_accounts where user_id=w.user_id),
  'recipient_name',w.recipient_name,'recipient_phone',w.recipient_phone,'recipient_note',w.recipient_note,
  'amount',w.amount,'fee',w.fee,'net',w.amount-w.fee,'status',w.status,'cancelled_by_owner',w.cancelled_by_owner,
  'area_id',w.area_id,'area',a.name,'province_id',a.province_id,'province',p.name,'captain_id',w.shown_captain,
  'captain',c.name,'stage',w.stage,'stage_note',nullif(concat_ws(' · ',nullif(w.stage_note,''),case when w.recipient_note is not null then 'ملاحظة التسليم '||w.recipient_note end),''),'requested_at',w.requested_at,'decided_at',w.decided_at,
  'note',w.note,'custody_before',w.custody_before,'custody_after',w.custody_after,
  'events',coalesce((select jsonb_agg(jsonb_build_object('kind',e.kind,'note',e.detail,'at',e.created_at) order by e.id) from naturecare_private.pickup_events e where e.withdrawal_id=w.id),'[]'::jsonb)) order by w.requested_at desc, w.id)
  from page w left join public.delivery_areas a on a.id=w.area_id left join public.delivery_provinces p on p.id=a.province_id
  left join public.captains c on c.id=w.shown_captain),'[]'::jsonb),
  'total',(select count(*) from matched),
  'counts',(select jsonb_build_object('all',count(*),
    'pending',count(*) filter (where status='pending' and not cancelled_by_owner),
    'unassigned',count(*) filter (where status='pending' and captain_id is null),
    'paid',count(*) filter (where status='paid' and not cancelled_by_owner),
    'rejected',count(*) filter (where status='rejected' and not cancelled_by_owner),
    'cancelled',count(*) filter (where cancelled_by_owner),
    'pending_amount',coalesce(sum(amount) filter (where status='pending'),0),
    'pending_net',coalesce(sum(amount-fee) filter (where status='pending'),0)) from scoped),
  'filters',jsonb_build_object('captain',p_captain,'province',p_province,'status',st),
  -- Assignment offers only active captains with a warehouse; the filter also lists captains found in the history.
  'captains',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name) order by c.name) from public.captains c join public.warehouses wh on wh.id=c.warehouse_id where c.active),'[]'::jsonb),
  'filter_captains',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'name',c.name,'active',c.active) order by c.active desc,c.name) from public.captains c
    where c.active or exists(select 1 from naturecare_private.withdrawals w where coalesce(w.delivered_by_captain,w.captain_id)=c.id)),'[]'::jsonb),
  'provinces',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from public.delivery_provinces),'[]'::jsonb),
  'settings',(public.earnings_admin_overview()->'settings')));
end $function$;
