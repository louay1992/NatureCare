CREATE OR REPLACE FUNCTION public.marketer_order_history(p_before timestamp with time zone DEFAULT NULL::timestamp with time zone, p_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare member uuid := naturecare_private.member_id();
  own_seller uuid := case when member is null then naturecare_private.supervisor_storefront_user() end;
begin
  if member is null and own_seller is null then raise exception 'يتطلب عضوية فعالة'; end if;
  -- Same projection, membership boundary and cursor. Evaluate phone and product-set marks as a page.
  return coalesce((with page as materialized (
    select o.created_at,o.id,o.order_no,o.status,o.area_id,o.province_id,o.customer_name,o.customer_phone,o.customer_address,o.note,o.items_total,o.delivery_fee,o.total,o.reward_voucher,o.discount,o.delivery_discount,o.offer,o.assignment_reason,o.delivered_at,o.status_at,o.wallet_refunded_total, public.norm_phone(o.customer_phone) phone_key
    from public.orders o where (o.membership_id=member or (o.seller_auth_id=own_seller and naturecare_private.supervisor_owns_sale(o,own_seller)))
      and (p_before is null or (o.created_at,o.id)<(p_before,p_id))
    order by o.created_at desc,o.id desc limit 100
  ), phones as materialized (
    select distinct phone_key from page where phone_key<>''
  ), related as materialized (
    select x.id,x.order_no,x.status,p.phone_key
    from phones p join public.orders x on public.norm_phone(x.customer_phone)=p.phone_key
    where x.status not in ('cancelled','returned')
  ), customers as (
    select phone_key,count(*) filter(where status='delivered') delivered from related group by phone_key
  ), open_sets as materialized (
    select x.id,x.order_no,x.phone_key,array_agg(distinct i.product_id order by i.product_id) products
    from related x join public.order_items i on i.order_id=x.id
    where x.status<>'delivered' group by x.id,x.order_no,x.phone_key
  ), dups as (
    select x.id,jsonb_agg(jsonb_build_object('order_no',y.order_no) order by y.order_no) entries
    from page p join open_sets x on x.id=p.id
    join open_sets y on y.phone_key=x.phone_key and y.products=x.products and y.id<>x.id
    group by x.id
  )
  select jsonb_agg(summary order by q.created_at desc,q.id desc)
    from page q left join dups on dups.id=q.id left join customers on customers.phone_key=q.phone_key
cross join lateral (
      select jsonb_build_object('id',q.id,'order_no',q.order_no,'status',q.status,
        'area_id',q.area_id,'area',(select a.name from public.delivery_areas a where a.id=q.area_id),
        'province',(select p.name from public.delivery_provinces p where p.id=q.province_id),
        'customer_name',q.customer_name,'customer_phone',q.customer_phone,'customer_address',q.customer_address,'customer_note',q.note,
        'items_total',q.items_total,'delivery_fee',q.delivery_fee,'total',q.total,'reward_voucher',q.reward_voucher,'discount',q.discount,'delivery_discount',q.delivery_discount,'offer',q.offer,'assignment_reason',q.assignment_reason,'duplicates',coalesce(dups.entries,'[]'::jsonb),'trusted_customer',coalesce(customers.delivered - (q.status='delivered')::int >= 2,false),
        'payment',naturecare_private.order_payment_json(q.id),
        'created_at',q.created_at,'delivered_at',q.delivered_at,'status_at',coalesce(
          (select max(e.created_at) from public.order_events e
           where e.order_id=q.id and e.status=q.status and q.status in ('delivered','cancelled','returned')
             and coalesce(e.note,'') not like 'وافق الإداري على تعديل%'
             and coalesce(e.note,'') not like 'مرتجع جزئي:%'),q.status_at),
        'items',coalesce((select jsonb_agg(jsonb_build_object('product_id',i.product_id,'name',s.product_name,
          'qty',i.qty,'returned_qty',i.wallet_returned_qty,'unit_price',i.unit_price,'profit',s.marketer_profit+coalesce((select b.wheel_sale_unit from naturecare_private.reward_order_lines b where b.item_id=i.id),0),
          'points_per_unit',c.marketer_points,'offer',naturecare_private.offer_public(i.offer)) order by i.id)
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
            where x.return_id=r.id and x.role=case when own_seller is not null then 'supervisor_sale' else 'marketer' end),0),
          'points',r.points) order by r.created_at,r.id)
          from naturecare_private.order_returns r where r.order_id=q.id),'[]'::jsonb),
        'adjustments',coalesce((select jsonb_agg(jsonb_build_object('amount',p.old_total-p.new_total,
          'reason',p.reason,'decided_at',p.decided_at) order by p.decided_at,p.id)
          from public.price_requests p where p.order_id=q.id and p.status='approved'),'[]'::jsonb)
      ) summary
    ) data
  ),'[]'::jsonb);
end $function$;
