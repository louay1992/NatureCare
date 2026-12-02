-- Pickup requests in the console filter by captain, province and status on the server (owner batch, console item 2).
-- Before this the console filtered only the 300 most recent rows it had loaded, so an older request of a captain or a
-- province could never be found. The function keeps its name and every argument has a default, so the existing call
-- without arguments (older console builds, tests) returns the same unfiltered history.
-- It also returns, for the chosen captain and province, how many requests each status has and the held amounts, so
-- the status tabs and the summary cards describe the same set as the list.
begin;
set local lock_timeout='5s';

drop function public.earnings_admin_pickups();

create function public.earnings_admin_pickups(p_captain uuid default null, p_province uuid default null,
  p_status text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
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
end $$;

revoke all on function public.earnings_admin_pickups(uuid,uuid,text) from public,anon;
grant execute on function public.earnings_admin_pickups(uuid,uuid,text) to authenticated;
notify pgrst,'reload schema';
commit;
