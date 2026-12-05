begin;
-- The marketer's order history shows what came back from a delivered order (20261205140000_order_partial_returns):
-- the returned pieces of each line, the returned value, and each return receipt with the pieces, her own reversed
-- profit and points. The console's note and the other beneficiaries' shares stay out. Everything else is unchanged
-- (20261130002300_marketer_order_regions plus the payment field of 20261202150000_door_delivery_payments), except that
-- a partial return's own event (it keeps the order delivered) no longer moves the delivery's date.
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
        'payment',naturecare_private.order_payment_json(q.id),
        'created_at',q.created_at,'delivered_at',q.delivered_at,'status_at',coalesce(
          (select max(e.created_at) from public.order_events e
           where e.order_id=q.id and e.status=q.status and q.status in ('delivered','cancelled','returned')
             and coalesce(e.note,'') not like 'وافق الإداري على تعديل%'
             and coalesce(e.note,'') not like 'مرتجع جزئي:%'),q.status_at),
        'items',coalesce((select jsonb_agg(jsonb_build_object('product_id',i.product_id,'name',s.product_name,
          'qty',i.qty,'returned_qty',i.wallet_returned_qty,'unit_price',i.unit_price,'profit',s.marketer_profit,
          'points_per_unit',c.marketer_points) order by i.id)
          from public.order_items i
          join public.order_price_snapshots s on s.item_id=i.id
          left join public.order_item_capital c on c.item_id=i.id
          where i.order_id=q.id),'[]'::jsonb),
        'refunded_total',q.wallet_refunded_total,
        'returns',coalesce((select jsonb_agg(jsonb_build_object('id',r.id,'at',r.created_at,
          'pieces',(select sum(ri.qty) from naturecare_private.order_return_items ri where ri.return_id=r.id),
          'items',(select jsonb_agg(jsonb_build_object('name',s.product_name,'qty',ri.qty) order by i.id)
            from naturecare_private.order_return_items ri
            join public.order_items i on i.id=ri.item_id
            join public.order_price_snapshots s on s.item_id=i.id
            where ri.return_id=r.id),
          'profit',coalesce((select sum(x.amount) from naturecare_private.order_return_shares x
            where x.return_id=r.id and x.role='marketer'),0),
          'points',r.points) order by r.created_at,r.id)
          from naturecare_private.order_returns r where r.order_id=q.id),'[]'::jsonb),
        'adjustments',coalesce((select jsonb_agg(jsonb_build_object('amount',p.old_total-p.new_total,
          'reason',p.reason,'decided_at',p.decided_at) order by p.decided_at,p.id)
          from public.price_requests p where p.order_id=q.id and p.status='approved'),'[]'::jsonb)
      ) summary
    ) data
  ),'[]'::jsonb);
end $$;

-- Her timeline names each partial return as its own step instead of a second delivery. Its note (the console's own
-- words, the captain's debt and the warehouse) stays out. Otherwise as in 20261202150000_door_delivery_payments.
create or replace function public.commerce_my_order_events(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); who text;
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  select cancelled_by into who from public.orders where id = p_order and membership_id = member;
  if not found then raise exception 'الطلب غير موجود'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('status', e.status, 'at', e.created_at,
      'kind', case when e.n = 1 then 'created' when e.note like 'وافق الإداري على تعديل%' then 'price'
        when e.note like 'عدّلت المسوّقة الطلب%' then 'edit'
        when e.note like 'تأكيد الدفع المسبق%' then 'payment'
        when e.note like 'غيّر % طريقة الدفع:%' then 'payment_method'
        when e.note like 'مرتجع جزئي:%' and e.status = 'delivered' then 'partial_return'
        when e.status = 'cancelled' and who = 'admin' then 'admin_cancel'
        when e.status = 'cancelled' and who = 'marketer' then 'marketer_cancel' else 'status' end)
      || case when e.note like 'غيّر % طريقة الدفع:%' then jsonb_build_object('note', substring(e.note from 'طريقة الدفع: (.*)$')) else '{}'::jsonb end
    order by e.created_at, e.id)
    from (select x.*, row_number() over (order by x.created_at, x.id) n from public.order_events x where x.order_id = p_order) e), '[]'::jsonb);
end $$;

notify pgrst, 'reload schema';
commit;
