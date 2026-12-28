-- Do not read the whole sales history of an unrelated limited promotion when
-- pricing one item. The price, coverage check, audience and tie-breakers are
-- unchanged. Only candidates surviving the product join need their sold count.
create or replace function naturecare_private.offer_for(p_product uuid,p_channel text,p_qty integer)
returns jsonb language sql stable security definer set search_path = '' as $$
  with candidates as materialized (
    select f.*, p.price regular, naturecare_private.offer_price(f.discount_type,f.discount_value,p.price) price
    from public.products p join public.product_offers f on f.kind='discount' and f.active
      and f.starts_at <= now() and (f.ends_at is null or f.ends_at > now())
      and p_channel=any(f.channels) and (f.min_qty is null or f.min_qty<=coalesce(p_qty,0))
      and naturecare_private.offer_covers(f,p)
    where p.id=p_product
  ), priced as materialized (
    select c.*, case when c.total_limit is not null then naturecare_private.offer_used(c.id) end used
    from candidates c where c.price>0 and c.price<c.regular
  )
  select jsonb_build_object('id', f.id, 'kind', f.kind, 'title', f.title, 'description', f.description,
    'discount_type', f.discount_type, 'discount_value', f.discount_value, 'starts_at', f.starts_at, 'ends_at', f.ends_at,
    'max_per_order', f.max_per_order, 'remaining', f.total_limit - f.used,
    'style', f.style, 'total_limit', f.total_limit,
    'provinces', case when f.style = 'clearance' then coalesce((select jsonb_agg(d.name order by d.name)
      from public.delivery_provinces d where d.id = any(f.province_ids)), '[]'::jsonb) end,
    'regular_admin_price', f.regular, 'admin_price', f.price)
    || case when f.min_qty is not null then jsonb_build_object('min_qty', f.min_qty) else '{}'::jsonb end
  from priced f where f.total_limit is null or f.used < f.total_limit
  order by f.price, f.position, f.created_at, f.id limit 1
$$;

-- Reuse withdrawals_delivered_by and withdrawals_captain. Preserve the
-- precedence of delivered_by_captain on reassignment. The full overview builds
-- unrelated balances and every pending pickup just to discard all but settings.
-- Keep its settings contract pinned by the parity test, including an empty row.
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
   where (p_captain is null or w.delivered_by_captain=p_captain
     or (w.delivered_by_captain is null and w.captain_id=p_captain))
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
  'id',w.id,'request_no',w.request_no,'user_id',w.user_id,'name',coalesce(staff.name,naturecare_private.person_name(w.user_id)),
  'phone',staff.phone,
  'recipient_name',w.recipient_name,'recipient_phone',w.recipient_phone,'recipient_note',w.recipient_note,
  'amount',w.amount,'fee',w.fee,'net',w.amount-w.fee,'status',w.status,'cancelled_by_owner',w.cancelled_by_owner,
  'area_id',w.area_id,'area',a.name,'province_id',a.province_id,'province',p.name,'captain_id',w.shown_captain,
  'captain',c.name,'stage',w.stage,'stage_note',nullif(concat_ws(' · ',nullif(w.stage_note,''),case when w.recipient_note is not null then 'ملاحظة التسليم '||w.recipient_note end),''),'requested_at',w.requested_at,'decided_at',w.decided_at,
  'note',w.note,'custody_before',w.custody_before,'custody_after',w.custody_after,
  'events',coalesce((select jsonb_agg(jsonb_build_object('kind',e.kind,'note',e.detail,'at',e.created_at) order by e.id) from naturecare_private.pickup_events e where e.withdrawal_id=w.id),'[]'::jsonb)) order by w.requested_at desc, w.id)
  from page w left join naturecare_private.staff_accounts staff on staff.user_id=w.user_id
  left join public.delivery_areas a on a.id=w.area_id left join public.delivery_provinces p on p.id=a.province_id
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
    where c.active or exists(select 1 from naturecare_private.withdrawals w where w.delivered_by_captain=c.id
      or (w.delivered_by_captain is null and w.captain_id=c.id))),'[]'::jsonb),
  'provinces',coalesce((select jsonb_agg(jsonb_build_object('id',id,'name',name) order by name) from public.delivery_provinces),'[]'::jsonb),
  'settings',(select jsonb_build_object(
    'personal_orders_enabled',coalesce(s.personal_orders_enabled,false),
    'enabled',coalesce(s.withdrawals_enabled,false),'min',coalesce(s.withdrawal_min,0),
    'note',coalesce(s.withdrawal_note,''),'manager_rate',coalesce(s.manager_rate,0),
    'deputy_rate',coalesce(s.deputy_rate,0),'fee',coalesce(s.withdrawal_fee,0),
    'personal_offers',coalesce(s.personal_offers,'[]'::jsonb))
   from (select 1) seed left join public.commerce_settings s on s.id)));
end $function$;
