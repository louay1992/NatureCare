-- Rollback of 20261224010000_scale_reads.sql: the reads, the view and the index as the chain had them before. Run only on the owner's decision.
begin;

CREATE OR REPLACE FUNCTION public.norm_phone(p text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
  select case when d='' then '' when d like '00963%' then '0'||substr(d,6) when d like '963%' then '0'||substr(d,4)
    when length(d)=9 and d like '9%' then '0'||d else d end
  from (select regexp_replace(translate(coalesce(p,''),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'),'\D','','g') d) x $function$;

CREATE OR REPLACE FUNCTION public.order_marks(p_orders uuid[])
 RETURNS TABLE(order_id uuid, duplicate_nos bigint[], trusted_customer boolean)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  with viewer as (
    select public.is_admin() admin, public.my_captain_id() captain, naturecare_private.member_id() member,
      public.has_perm('view_orders') staff, public.current_business_auth_id() auth_id
  ), visible as (
    select o.id from public.orders o cross join viewer v
    where o.id = any(p_orders)
      and (v.admin or o.captain_id = v.captain or o.membership_id = v.member or (v.staff and o.created_by_auth_user_id = v.auth_id))
  )
  select s.id,
    coalesce((select array_agg(d.other_no order by d.other_no) from naturecare_private.order_duplicates(array[s.id]) d), '{}'),
    naturecare_private.order_trusted(s.id)
  from visible s
$function$;

CREATE OR REPLACE FUNCTION public.working_orders(p_history_limit integer DEFAULT 300, p_captain uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE sql
 STABLE
 SET search_path TO 'public'
AS $function$
 with visible as (
  select o.* from orders o where (p_captain is null or o.captain_id=p_captain)
 ), chosen as (
  select * from visible where status not in ('delivered','returned','cancelled')
  union all (select * from visible where status in ('delivered','returned','cancelled')
   order by created_at desc,id desc limit greatest(0,least(coalesce(p_history_limit,300),1000)))
 ), marks as (
  select * from public.order_marks(array(select id from chosen))
 ) select coalesce(jsonb_agg(to_jsonb(o)||jsonb_build_object('order_items',
    coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'product_id',i.product_id,'qty',i.qty,
     'unit_price',i.unit_price,'list_price',i.list_price,'products',jsonb_build_object('name',p.name,'pack_of',p.pack_of,'pack_size',p.pack_size),
     'offer',i.offer-'regular_admin_price'-'admin_price') order by i.id)
     from order_items i join products p on p.id=i.product_id where i.order_id=o.id),'[]'::jsonb),
    'duplicates',coalesce((select jsonb_agg(jsonb_build_object('order_no',n) order by n)
     from marks m cross join unnest(m.duplicate_nos) n where m.order_id=o.id),'[]'::jsonb),
    'trusted_customer',coalesce((select m.trusted_customer from marks m where m.order_id=o.id),false))
    order by o.created_at desc,o.id desc),'[]'::jsonb) from chosen o;
$function$;

CREATE OR REPLACE FUNCTION public.admin_order_directory(p_filters jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 50, p_offset integer DEFAULT 0)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f jsonb := coalesce(p_filters, '{}'::jsonb); facets jsonb; total bigint; amount numeric; rows jsonb;
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 100); off integer := greatest(coalesce(p_offset, 0), 0);
  sort text := coalesce(nullif(f ->> 'sort', ''), 'newest');
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  perform naturecare_private.check_order_filters(f);
  -- One pass for the status counts (every filter except the statuses), the matching total and its amount.
  select jsonb_build_object(
      'all', count(*), 'new', count(*) filter (where o.status = 'new'), 'waiting', count(*) filter (where o.status = 'new' and o.captain_id is null),
      'assigned', count(*) filter (where o.status = 'assigned'), 'in_delivery', count(*) filter (where o.status = 'in_delivery'),
      'followup', count(*) filter (where o.status in ('no_answer', 'closed', 'other')), 'no_answer', count(*) filter (where o.status = 'no_answer'),
      'closed', count(*) filter (where o.status = 'closed'), 'other', count(*) filter (where o.status = 'other'),
      'delivered', count(*) filter (where o.status = 'delivered'), 'cancelled', count(*) filter (where o.status = 'cancelled'),
      'returned', count(*) filter (where o.status = 'returned'),
      'pricing', count(*) filter (where exists (select 1 from public.price_requests r where r.order_id = o.id and r.status = 'pending')),
      'stale', count(*) filter (where o.status not in ('delivered', 'cancelled', 'returned') and coalesce(o.status_at, o.created_at) < now() - interval '24 hours')),
    count(*) filter (where naturecare_private.order_status_matches(o, f -> 'statuses')),
    coalesce(sum(o.total) filter (where naturecare_private.order_status_matches(o, f -> 'statuses')), 0)
  into facets, total, amount
  from public.orders o where naturecare_private.order_matches(o, f - 'statuses');
  select coalesce(jsonb_agg(naturecare_private.order_row(x.r) order by x.n), '[]'::jsonb) into rows from (
    select o r, row_number() over (order by
      case when sort = 'oldest' then o.created_at end asc, case when sort = 'total_desc' then o.total end desc,
      case when sort = 'total_asc' then o.total end asc, case when sort = 'updated' then coalesce(o.status_at, o.created_at) end desc,
      o.created_at desc, o.id desc) n
    from public.orders o where naturecare_private.order_matches(o, f)
    order by n limit lim offset off) x;
  return jsonb_build_object('total', total, 'amount', amount, 'offset', off, 'limit', lim, 'rows', rows, 'facets', facets);
end $function$;

CREATE OR REPLACE FUNCTION naturecare_private.admin_order_export_before_team_deputy(p_filters jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 5000)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f jsonb := coalesce(p_filters, '{}'::jsonb) - 'sort'; lim integer := least(greatest(coalesce(p_limit, 5000), 1), 10000); total bigint;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  perform naturecare_private.check_order_filters(f);
  select count(*) into total from public.orders o where naturecare_private.order_matches(o, f);
  return (with picked as (select o r from public.orders o where naturecare_private.order_matches(o, f) order by o.created_at desc, o.id desc limit lim)
    select jsonb_build_object('total', total, 'truncated', total > lim,
      'orders', coalesce((select jsonb_agg(naturecare_private.order_row(p.r) || jsonb_build_object('map_url', (p.r).map_url,
          'warehouse', (select name from public.warehouses where id = coalesce((p.r).fulfillment_warehouse_id, (select warehouse_id from public.captains where id = (p.r).captain_id))))
        order by (p.r).created_at desc, (p.r).id desc) from picked p), '[]'::jsonb),
      'items', coalesce((select jsonb_agg(jsonb_build_object('order_no', (p.r).order_no, 'product', coalesce(s.product_name, pr.name, 'منتج'),
          'qty', i.qty, 'unit_price', i.unit_price, 'line_total', round(i.qty * i.unit_price, 2), 'admin_price', s.admin_price,
          'supervisor_share', s.marketer_price - s.admin_price, 'marketer_profit', s.marketer_profit, 'cost', coalesce(s.cost, pr.cost),
          'manager_share', s.manager_share, 'deputy_share', s.deputy_share) order by (p.r).created_at desc, (p.r).id desc, coalesce(s.product_name, pr.name))
        from picked p join public.order_items i on i.order_id = (p.r).id left join public.order_price_snapshots s on s.item_id = i.id
        left join public.products pr on pr.id = i.product_id), '[]'::jsonb)));
end $function$;

create or replace view public.captain_balances with (security_invoker = true) as
 SELECT id AS captain_id,
    name,
    COALESCE(( SELECT sum(COALESCE(o.owed_amount, o.items_total)) AS sum
           FROM orders o
          WHERE o.captain_id = c.id AND o.status = 'delivered'::text), 0::numeric) AS delivered_total,
    COALESCE(( SELECT sum(
                CASE
                    WHEN o.fulfillment_type = 'shipping'::text THEN 0::numeric
                    ELSE o.delivery_fee
                END) AS sum
           FROM orders o
          WHERE o.captain_id = c.id AND o.status = 'delivered'::text AND o.order_source <> 'personal_wallet'::text), 0::numeric) + COALESCE(( SELECT sum(p.amount) AS sum
           FROM captain_payments p
          WHERE p.captain_id = c.id AND p.kind = 'wallet_fee'::text), 0::numeric) + captain_reward_delivery_fees(id) + captain_exchange_net(id, true) AS fees_total,
    COALESCE(( SELECT count(*) AS count
           FROM orders o
          WHERE o.captain_id = c.id AND o.status = 'delivered'::text), 0::bigint) AS delivered_count,
    COALESCE(( SELECT sum(p.amount) AS sum
           FROM captain_payments p
          WHERE p.captain_id = c.id AND p.kind <> 'wallet_fee'::text), 0::numeric) AS paid_total,
    COALESCE(( SELECT sum(COALESCE(o.owed_amount, o.items_total)) AS sum
           FROM orders o
          WHERE o.captain_id = c.id AND o.status = 'delivered'::text), 0::numeric) - COALESCE(( SELECT sum(p.amount) AS sum
           FROM captain_payments p
          WHERE p.captain_id = c.id), 0::numeric) + captain_peer_cash_net(id) + captain_invest_deposits_net(id) - captain_reward_delivery_fees(id) + captain_exchange_net(id, false) - captain_incentive_offsets(id) + captain_telecom_due(id) - captain_return_wages(id) AS balance,
    COALESCE(( SELECT sum(o.items_total - o.wallet_refunded_total) AS sum
           FROM orders o
          WHERE o.captain_id = c.id AND o.status = 'delivered'::text), 0::numeric) AS sales_total,
    COALESCE(( SELECT sum(o.list_total -
                CASE
                    WHEN o.order_source = 'personal_wallet'::text THEN COALESCE(( SELECT sum(i.wallet_returned_qty::numeric * i.list_price) AS sum
                       FROM order_items i
                      WHERE i.order_id = o.id), 0::numeric)
                    ELSE 0::numeric
                END) AS sum
           FROM orders o
          WHERE o.captain_id = c.id AND o.status = 'delivered'::text), 0::numeric) AS list_total,
    COALESCE(( SELECT sum(o.items_total - o.wallet_refunded_total - o.list_total +
                CASE
                    WHEN o.order_source = 'personal_wallet'::text THEN COALESCE(( SELECT sum(i.wallet_returned_qty::numeric * i.list_price) AS sum
                       FROM order_items i
                      WHERE i.order_id = o.id), 0::numeric)
                    ELSE 0::numeric
                END) AS sum
           FROM orders o
          WHERE o.captain_id = c.id AND o.status = 'delivered'::text), 0::numeric) AS variance,
    captain_peer_cash_net(id) AS peer_net,
    COALESCE(( SELECT sum(p.amount) AS sum
           FROM captain_payments p
          WHERE p.captain_id = c.id AND p.kind = 'wallet_fee'::text), 0::numeric) AS wallet_fees_total,
    captain_invest_deposits_net(id) AS invest_deposits_total,
    captain_shipping_balance(id) AS shipping_balance
   FROM captains c;

drop function naturecare_private.order_filter_sql(jsonb), naturecare_private.order_status_sql(jsonb);
CREATE INDEX IF NOT EXISTS idx_orders_captain_id ON public.orders USING btree (captain_id);
drop index if exists public.orders_captain_created, public.orders_open;
commit;
