-- The orders' Excel file in pages, and an order's row with plans that are kept (load test of 23 December 2026,
-- docs/perf/scale-review-2026-12.ar.md).
--
-- The console asked for the whole file in one call: about 5 ms an order, so from some 1,500 orders on the call passed the
-- 8 seconds a request may take and no file came out. Two changes, the same rows:
--
-- * p_after_at and p_after_id: the console now asks for 500 orders at a time, each page from the last order it holds, and
--   joins them. A place and not a count: an order that leaves the filter between two pages moves no other out of sight.
--   The call without them stays beside it for a console open since before, with the same answer.
-- * order_row and the functions it is made of are planned once per connection and not once per order (the same reason and
--   the same change as 20261224011000): 1.3 ms an order. The order list, which shows 50 of them, gains too. Each body is
--   the current one, word for word, inside «begin return ( … ); end»; owner and grants stay (create or replace).
-- tests/order-export-pages.test.cjs compares both with the definitions this file replaces.
create or replace function naturecare_private.order_product_set(p_order uuid) returns uuid[] language plpgsql stable security definer set search_path = '' as $$
begin return (
  select array_agg(distinct i.product_id order by i.product_id) from public.order_items i where i.order_id = p_order
); end $$;

create or replace function naturecare_private.order_delivered_count(p_order uuid) returns integer language plpgsql stable security definer set search_path = '' as $$
begin return (
  select count(*)::integer
  from public.orders me
  join public.orders x on public.norm_phone(x.customer_phone) = public.norm_phone(me.customer_phone) and x.id <> me.id
  where me.id = p_order and public.norm_phone(me.customer_phone) <> '' and x.status = 'delivered'
); end $$;

create or replace function naturecare_private.order_payment_json(p_order uuid) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin return (
  select jsonb_build_object('delivery_mode', o.delivery_mode, 'door_fee', o.door_fee, 'area_fee', o.delivery_fee - o.door_fee,
    'door_address', o.door_address, 'method', o.payment_method,
    'method_label', naturecare_private.method_label(o.payment_method, o.fulfillment_type = 'shipping'),
    'status', o.payment_status, 'paid_at', o.paid_at, 'changed_at', o.payment_changed_at)
    || case when o.fulfillment_type = 'shipping' then jsonb_build_object('fulfillment', 'shipping', 'collection_fee', o.collection_fee) else '{}'::jsonb end
  from public.orders o where o.id = p_order
); end $$;

create or replace function naturecare_private.order_duplicate_json(p_order uuid, p_with_id boolean DEFAULT false) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin return (
  select coalesce(jsonb_agg(case when p_with_id then jsonb_build_object('id', d.other_id, 'order_no', d.other_no)
      else jsonb_build_object('order_no', d.other_no) end order by d.other_no), '[]'::jsonb)
  from naturecare_private.order_duplicates(array[p_order]) d
); end $$;

create or replace function naturecare_private.order_restore_block(o public.orders) returns text language plpgsql stable security definer set search_path = '' as $$
begin return (
  select case
    when o.status <> 'cancelled' then 'يمكن استرجاع الطلبات الملغية فقط'
    when o.order_source = 'personal_wallet' then 'الطلب الشخصي مغلق. أُعيد المبلغ إلى رصيد صاحبته'
    when o.order_source = 'captain_sale' then 'طلب البيع الخاص مغلق. أنشئ طلبًا جديدًا'
    when o.fulfillment_type = 'shipping' and o.shipping_stage = 'reassigned' then 'الشحنة حُوّلت إلى طلب آخر'
    when exists (select 1 from public.orders r where r.replaces_order_id = o.id and r.status <> 'cancelled') then 'للطلب بديل نشط؛ تابعي البديل'
    when o.membership_id is not null and o.origin_team_id is not null and exists (select 1 from public.marketer_memberships m
      where m.id = o.membership_id and (m.team_id <> o.origin_team_id or m.status <> 'approved')) then
      'نُقلت المسوّقة إلى فريق آخر بعد هذا الطلب؛ لا يُعاد فتحه. أنشئي طلباً بديلاً بعد تأكيد الزبون'
  end
); end $$;

create or replace function naturecare_private.order_row_before_personal(o public.orders) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin return (
  select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'created_at', o.created_at, 'status', o.status,
    'status_at', coalesce(o.status_at, o.created_at), 'delivered_at', o.delivered_at,
    'customer_name', o.customer_name, 'customer_phone', o.customer_phone, 'customer_address', o.customer_address,
    'province_id', o.province_id, 'province', coalesce((select name from public.delivery_provinces where id = o.province_id), o.governorate),
    'area_id', o.area_id, 'area', (select name from public.delivery_areas where id = o.area_id),
    'captain_id', o.captain_id, 'captain', c.name, 'captain_phone', c.phone,
    'member_id', o.membership_id, 'marketer', m.name, 'marketer_phone', m.phone,
    'team_no', t.team_no, 'team', t.name, 'team_code', t.join_code,
    'total', o.total, 'items_total', o.items_total, 'delivery_fee', o.delivery_fee,
    'items_count', (select coalesce(sum(i.qty), 0) from public.order_items i where i.order_id = o.id),
    'products', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(s.product_name, p.name, 'منتج'), 'qty', i.qty) order by i.qty desc, coalesce(s.product_name, p.name))
      from public.order_items i left join public.order_price_snapshots s on s.item_id = i.id left join public.products p on p.id = i.product_id
      where i.order_id = o.id), '[]'::jsonb),
    'note', nullif(btrim(coalesce(o.note, '')), ''), 'captain_note', nullif(btrim(coalesce(o.captain_note, '')), ''),
    'pricing', exists (select 1 from public.price_requests r where r.order_id = o.id and r.status = 'pending'),
    'source', o.order_source, 'order_source', o.order_source, 'cancelled_by', o.cancelled_by, 'assignment_reason', o.assignment_reason,
    'stale', o.status not in ('delivered', 'cancelled', 'returned') and coalesce(o.status_at, o.created_at) < now() - interval '24 hours')
  from (select 1) x
  left join public.captains c on c.id = o.captain_id
  left join public.marketer_memberships m on m.id = o.membership_id
  left join public.sales_teams t on t.id = m.team_id
); end $$;

create or replace function naturecare_private.order_row_before_plan(o public.orders) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin return (
 select naturecare_private.order_row_before_personal(o)||case when o.order_source='personal_wallet' then
 jsonb_build_object('personal_purchase',true,'payment_method','wallet','cash_to_collect',0,
 'buyer_name',naturecare_private.person_name(w.buyer_id),'buyer_role',w.buyer_role,'payment_state',w.state,
 'team_no',t.team_no,'team',t.name,'team_code',t.join_code) else '{}'::jsonb end
 from (select 1) x left join naturecare_private.personal_orders w on w.order_id=o.id
 left join public.sales_teams t on t.id=w.team_id
); end $$;

create or replace function naturecare_private.order_row_before_payment(o public.orders) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin return (
 select naturecare_private.order_row_before_plan(o)||jsonb_build_object('captain_eta', o.captain_eta)
); end $$;

create or replace function naturecare_private.order_row_before_duplicates(o public.orders) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin return (
  select naturecare_private.order_row_before_payment(o) || jsonb_build_object('payment', naturecare_private.order_payment_json(o.id))
); end $$;

create or replace function naturecare_private.order_row_before_reward_voucher(o public.orders) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin return (
  select naturecare_private.order_row_before_duplicates(o) || jsonb_build_object(
    'duplicates', naturecare_private.order_duplicate_json(o.id, true), 'trusted_customer', c.n >= 2, 'delivered_count', c.n,
    'fulfillment_type', o.fulfillment_type, 'marketer_profit', money.profit,
    'company_amount', case when o.order_source = 'captain_sale' then coalesce(
      (select sum(i.qty * s.admin_price) from public.order_items i
        join naturecare_private.captain_sale_lines s on s.item_id = i.id where i.order_id = o.id), o.items_total)
      else o.items_total - o.discount - coalesce(money.profit, 0) end,
    'restore_block', naturecare_private.order_restore_block(o),
    'can_restore_reassign', o.status = 'cancelled' and o.fulfillment_type = 'delivery' and naturecare_private.order_restore_block(o) is null
  ) || case when legacy.name is not null then jsonb_build_object('marketer', legacy.name) else '{}'::jsonb end
  from (select naturecare_private.order_delivered_count(o.id) n) c
  left join public.marketers legacy on o.order_source = 'operations' and legacy.id = o.marketer_id
  cross join lateral (
    select case when legacy.id is not null then (select profit from public.order_profits where order_id = o.id)
      else (select sum(i.qty * s.marketer_profit) from public.order_items i
        join public.order_price_snapshots s on s.item_id = i.id where i.order_id = o.id) end profit
  ) money
); end $$;

create or replace function naturecare_private.order_row_before_channel(o public.orders) returns jsonb language plpgsql stable set search_path = '' as $$
begin return (
 select naturecare_private.order_row_before_reward_voucher(o)||jsonb_build_object('reward_voucher',o.reward_voucher)
); end $$;

create or replace function naturecare_private.order_row(o public.orders) returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin return (
  select naturecare_private.order_row_before_channel(o) || jsonb_build_object(
    'entry_channel', o.entry_channel,
    'customer_account', (select jsonb_build_object('id', a.id, 'name', a.name, 'phone', a.phone)
      from public.customer_accounts a where a.id = o.customer_account_id))
); end $$;

-- The inner function takes the new arguments, so the old one goes, and its grants are given again.
drop function naturecare_private.admin_order_export_before_team_deputy(jsonb, integer);

CREATE OR REPLACE FUNCTION naturecare_private.admin_order_export_before_team_deputy(p_filters jsonb DEFAULT '{}'::jsonb, p_limit integer DEFAULT 5000, p_after_at timestamp with time zone DEFAULT NULL::timestamp with time zone, p_after_id uuid DEFAULT NULL::uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare f jsonb := coalesce(p_filters, '{}'::jsonb) - 'sort'; lim integer := least(greatest(coalesce(p_limit, 5000), 1), 10000); total bigint; left_over bigint;
  cond text; chosen uuid[]; after text := 'true';
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  perform naturecare_private.check_order_filters(f);
  cond := naturecare_private.order_filter_sql(f);
  if p_after_id is not null then after := pg_catalog.format('(o.created_at, o.id) < (%L::timestamptz, %L::uuid)', p_after_at, p_after_id); end if;
  execute pg_catalog.format('select count(*), count(*) filter (where %2$s) from public.orders o where %1$s', cond, after) into total, left_over;
  execute pg_catalog.format('select array(select o.id from public.orders o where %s and %s order by o.created_at desc, o.id desc limit %s)', cond, after, lim) into chosen;
  return (with picked as (select o r from public.orders o where o.id = any(chosen))
    select jsonb_build_object('total', total, 'truncated', left_over > lim,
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

revoke all on function naturecare_private.admin_order_export_before_team_deputy(jsonb, integer, timestamptz, uuid) from public, anon, authenticated, service_role;

-- No defaults here: a call with two arguments can only mean the one below.
CREATE FUNCTION public.admin_order_export(p_filters jsonb, p_limit integer, p_after_at timestamp with time zone, p_after_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare r jsonb := naturecare_private.admin_order_export_before_team_deputy(p_filters, p_limit, p_after_at, p_after_id);
begin
  return r || jsonb_build_object('items', coalesce((
    select jsonb_agg(jsonb_build_object('order_no', o.order_no, 'product', coalesce(s.product_name, pr.name, 'منتج'),
        'qty', i.qty, 'unit_price', i.unit_price, 'line_total', round(i.qty * i.unit_price, 2), 'admin_price', s.admin_price,
        'supervisor_share', s.marketer_price - s.admin_price, 'marketer_profit', s.marketer_profit, 'cost', coalesce(s.cost, pr.cost),
        'manager_share', s.manager_share, 'deputy_share', s.deputy_share)
        || case when s.item_id is null then '{}'::jsonb else naturecare_private.line_team_deputy(s) end
      order by e.n, coalesce(s.product_name, pr.name))
    from jsonb_array_elements(r -> 'orders') with ordinality e(v, n)
    join public.orders o on o.id = (e.v ->> 'id')::uuid
    join public.order_items i on i.order_id = o.id
    left join public.order_price_snapshots s on s.item_id = i.id
    left join public.products pr on pr.id = i.product_id), '[]'::jsonb));
end $function$;

revoke all on function public.admin_order_export(jsonb, integer, timestamptz, uuid) from public, anon;
grant execute on function public.admin_order_export(jsonb, integer, timestamptz, uuid) to authenticated;
create or replace function public.admin_order_export(p_filters jsonb default '{}'::jsonb, p_limit integer default 5000) returns jsonb
language sql stable security definer set search_path = '' as $$ select public.admin_order_export(p_filters, p_limit, null, null) $$;
