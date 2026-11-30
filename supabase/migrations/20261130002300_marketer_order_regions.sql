-- Add the recorded destination to the member-scoped paginated history.
-- Cursor, financial snapshots and membership scope are preserved.
create or replace function public.marketer_order_history(p_before timestamptz default null, p_id uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  return coalesce((select jsonb_agg(summary order by q.created_at desc,q.id desc)
    from (select o.* from public.orders o where o.membership_id=member
      and (p_before is null or (o.created_at,o.id)<(p_before,p_id))
      order by o.created_at desc,o.id desc limit 100) q
    cross join lateral (
      select jsonb_build_object('id',q.id,'order_no',q.order_no,'status',q.status,
        'area_id',q.area_id,'area',(select a.name from public.delivery_areas a where a.id=q.area_id),
        'province',(select p.name from public.delivery_provinces p where p.id=q.province_id),
        'customer_name',q.customer_name,'customer_phone',q.customer_phone,'customer_address',q.customer_address,'customer_note',q.note,
        'items_total',q.items_total,'delivery_fee',q.delivery_fee,'total',q.total,'assignment_reason',q.assignment_reason,
        'created_at',q.created_at,'delivered_at',q.delivered_at,'status_at',coalesce(
          (select max(e.created_at) from public.order_events e
           where e.order_id=q.id and e.status=q.status and q.status in ('delivered','cancelled','returned')
             and coalesce(e.note,'') not like 'وافق الإداري على تعديل%'),q.status_at),
        'items',coalesce((select jsonb_agg(jsonb_build_object('product_id',i.product_id,'name',s.product_name,
          'qty',i.qty,'unit_price',i.unit_price,'profit',s.marketer_profit,'points_per_unit',c.marketer_points) order by i.id)
          from public.order_items i
          join public.order_price_snapshots s on s.item_id=i.id
          left join public.order_item_capital c on c.item_id=i.id
          where i.order_id=q.id),'[]'::jsonb),
        'adjustments',coalesce((select jsonb_agg(jsonb_build_object('amount',p.old_total-p.new_total,
          'reason',p.reason,'decided_at',p.decided_at) order by p.decided_at,p.id)
          from public.price_requests p where p.order_id=q.id and p.status='approved'),'[]'::jsonb)
      ) summary
    ) data
  ),'[]'::jsonb);
end $$;

-- The unread count covers the whole inbox, so the member can also reach records older than its first page.
create function public.marketer_notice_history(p_before timestamptz, p_id uuid)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  if p_before is null or p_id is null then raise exception 'مؤشر الإشعارات غير صالح'; end if;
  return coalesce((select jsonb_agg(to_jsonb(n) - 'member_id' order by n.created_at desc,n.id desc)
    from (select * from naturecare_private.marketer_notices
      where member_id=member and (created_at,id)<(p_before,p_id)
      order by created_at desc,id desc limit 100) n),'[]'::jsonb);
end $$;
revoke all on function public.marketer_notice_history(timestamptz,uuid) from public,anon;
grant execute on function public.marketer_notice_history(timestamptz,uuid) to authenticated;
