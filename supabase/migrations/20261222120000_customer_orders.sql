-- «طلباتي» and the order screen (docs/customer-app-plan.ar.md, sections 4.4 and 5.1; phase 4).
-- The customer reads her own orders, those she confirmed from her account, as a public projection of the real order,
-- worded as the study's public texts (§7) say: the stage, the delivery window the captain proposed or confirmed, the
-- shipping stage, her current captain once he is assigned (never a previous one), the lines with their returned pieces,
-- and paid − returned = net. Never a note, shares, margins, points or cost. The newest event rules: a postponement after
-- a missed call shows the window, a missed call after a postponement shows the missed call. An order that is not hers
-- reads exactly like one that does not exist, and a phone match alone grants nothing (ق8).
-- To undo: drop the seven functions below; nothing else is created or changed. No begin/commit: the chain test
-- (catalogue-sync-compat) runs every migration after 20261222100000 in one transaction, and the apply wraps each in one.

-- The open postponement of an order: the window the captain proposed, or agreed with her.
create function naturecare_private.customer_order_window(p_order uuid)
returns naturecare_private.order_followups language sql stable security definer set search_path = '' as $$
  select f from naturecare_private.order_followups f
  where f.order_id = p_order and f.kind = 'postpone' and f.status = 'open'
  order by f.updated_at desc, f.id desc limit 1
$$;

-- The stage a customer reads now.
create function naturecare_private.customer_order_stage(o public.orders)
returns text language plpgsql stable security definer set search_path = '' as $$
declare f naturecare_private.order_followups;
begin
  if o.status = 'cancelled' then return 'cancelled'; end if;
  if o.status = 'returned' then return 'returned'; end if;
  if o.status = 'delivered' then return 'delivered'; end if;
  if o.fulfillment_type = 'shipping' and o.shipping_stage is not null then
    return case o.shipping_stage
      when 'handed_to_carrier' then 'ship_moving' when 'in_transit' then 'ship_moving' when 'arrived' then 'ship_branch'
      when 'delivery_failed' then 'ship_failed' when 'delivered_by_carrier' then 'delivered'
      when 'return_started' then 'returning' when 'return_received' then 'returned' else 'ship_waiting' end;
  end if;
  f := naturecare_private.customer_order_window(o.id);
  if f.id is not null and f.updated_at >= coalesce(o.status_at, o.created_at) then
    return case when f.confirmed then 'scheduled' else 'postponed' end;
  end if;
  return case
    when o.status = 'new' or o.captain_id is null then 'awaiting_captain'
    when o.status = 'assigned' then 'preparing'
    when o.status = 'in_delivery' then 'on_the_way'
    when o.status = 'no_answer' then 'missed_call'
    when o.status = 'closed' then 'phone_off'
    else 'in_progress' end;
end $$;

-- The stage of one past event, for the public steps.
create function naturecare_private.customer_event_stage(p_status text, p_shipping boolean)
returns text language sql immutable set search_path = '' as $$
  select case p_status
    when 'new' then 'awaiting_captain' when 'assigned' then 'preparing'
    when 'in_delivery' then case when p_shipping then 'ship_moving' else 'on_the_way' end
    when 'no_answer' then 'missed_call' when 'closed' then 'phone_off' when 'delivered' then 'delivered'
    when 'cancelled' then 'cancelled' when 'returned' then 'returned' else 'in_progress' end
$$;

create function naturecare_private.customer_stage_label(p_stage text)
returns text language sql immutable set search_path = '' as $$
  select case p_stage
    when 'placed' then 'استلمنا طلبك'
    when 'awaiting_captain' then 'بانتظار تعيين كابتن التوصيل'
    when 'preparing' then 'جاري التحضير. انتظر مكالمة من كابتن التوصيل لتحديد الموعد'
    when 'scheduled' then 'تمت جدولة طلبك'
    when 'postponed' then 'تأجّل التوصيل'
    when 'on_the_way' then 'طلبك قيد التوصيل'
    when 'missed_call' then 'تعذّر على الكابتن التواصل معك لتحديد موعد'
    when 'phone_off' then 'كان هاتفك مغلقاً حين حاول الكابتن الاتصال بك'
    when 'ship_waiting' then 'بانتظار تسليمها للشركة'
    when 'ship_moving' then 'مع شركة الشحن'
    when 'ship_branch' then 'وصلت إلى الفرع'
    when 'ship_failed' then 'تعذّر الاستلام'
    when 'delivered' then 'تم التوصيل'
    when 'returning' then 'طلبك في طريق العودة'
    when 'returned' then 'أُعيد الطلب كاملاً'
    when 'cancelled' then 'أُلغي الطلب'
    else 'نتابع طلبك' end
$$;

-- The tab an order belongs to. A delivered order that came back stays in «المكتملة» with its return badge.
create function naturecare_private.customer_order_tab(p_status text)
returns text language sql immutable set search_path = '' as $$
  select case when p_status = 'cancelled' then 'cancelled' when p_status in ('delivered','returned') then 'completed'
    else 'active' end
$$;

-- One order as the list shows it.
create function naturecare_private.customer_order_card(o public.orders)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare stage text := naturecare_private.customer_order_stage(o); tab text := naturecare_private.customer_order_tab(o.status);
  f naturecare_private.order_followups; summary jsonb; refunded numeric := coalesce(o.wallet_refunded_total, 0);
begin
  if tab = 'active' then f := naturecare_private.customer_order_window(o.id); end if;
  select pg_catalog.jsonb_build_object('pieces', coalesce(sum(i.qty), 0)::integer, 'lines', count(*)::integer,
      'names', coalesce(pg_catalog.jsonb_agg(p.name order by i.qty desc, p.name) filter (where p.id is not null), '[]'::jsonb))
    into summary from public.order_items i left join public.products p on p.id = i.product_id where i.order_id = o.id;
  return pg_catalog.jsonb_build_object('id', o.id, 'order_no', o.order_no, 'created_at', o.created_at,
    'stage', stage, 'stage_label', naturecare_private.customer_stage_label(stage), 'tab', tab,
    'revision', o.tracking_revision, 'updated_at', coalesce(o.tracking_updated_at, o.status_at, o.created_at),
    'total', o.total, 'net', o.total - refunded,
    'returns', case when o.status = 'returned' then 'full' when refunded > 0 then 'partial' else 'none' end,
    'partly_returned', o.status = 'delivered' and refunded > 0,
    'appointment', case when f.id is not null then pg_catalog.jsonb_build_object(
      'kind', case when f.confirmed then 'confirmed' else 'proposed' end, 'from', f.deliver_from, 'to', f.deliver_to) end,
    'summary', summary);
end $$;

-- Her orders, newest first, one tab at a time. p_before is the previous page's `next`: its last order's time and id.
create function public.customer_my_orders(p_tab text default 'all', p_before text default null, p_limit integer default 20)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.customer_required(); n integer := least(greatest(coalesce(p_limit, 20), 1), 50);
  rows jsonb; more boolean; at timestamptz; after uuid; last jsonb;
begin
  if p_tab is null or p_tab not in ('all','active','completed','cancelled') then
    raise exception 'TAB' using errcode = '22023', detail = 'اختر تبويباً من الكل أو الجارية أو المكتملة أو الملغاة.';
  end if;
  if p_before is not null then
    begin
      at := pg_catalog.split_part(p_before, '|', 1)::timestamptz; after := pg_catalog.split_part(p_before, '|', 2)::uuid;
    exception when others then
      raise exception 'PAGE' using errcode = '22023', detail = 'أعد فتح القائمة من أولها.';
    end;
  end if;
  with page as (
    select o, row_number() over (order by o.created_at desc, o.id desc) k from public.orders o
    where o.customer_account_id = me and o.entry_channel = 'customer'
      and (p_tab = 'all' or naturecare_private.customer_order_tab(o.status) = p_tab)
      and (at is null or (o.created_at, o.id) < (at, after))
    order by o.created_at desc, o.id desc limit n + 1)
  select coalesce(pg_catalog.jsonb_agg(naturecare_private.customer_order_card(p.o) order by p.k)
      filter (where p.k <= n), '[]'::jsonb), coalesce(max(p.k) > n, false)
    into rows, more from page p;
  last := rows -> (pg_catalog.jsonb_array_length(rows) - 1);
  return pg_catalog.jsonb_build_object('tab', p_tab, 'orders', rows,
    'next', case when more then (last ->> 'created_at') || '|' || (last ->> 'id') end);
end $$;

-- One of her orders in full: what the order screen, the tracking and the receipt read.
create function public.customer_order_view(p_order uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid := naturecare_private.customer_required(); o public.orders; who public.customer_order_contacts;
  store text; lines jsonb; timeline jsonb; courier jsonb; shipping boolean;
begin
  if p_order is null then raise exception 'ORDER' using errcode = '22023', detail = 'رقم الطلب مطلوب.'; end if;
  select * into o from public.orders where id = p_order and customer_account_id = me and entry_channel = 'customer';
  if o.id is null then return '{"status":"not_found"}'::jsonb; end if;
  shipping := o.fulfillment_type = 'shipping';
  select * into who from public.customer_order_contacts where order_id = o.id;
  select s.display_name into store from public.customer_quotes q join public.seller_stores s on s.id = q.store_id
    where q.id = who.quote_id;
  -- Her captain now, while the order is on its way to her: never one the order was taken from.
  if naturecare_private.customer_order_tab(o.status) = 'active' and o.captain_id is not null and o.status <> 'new' then
    select pg_catalog.jsonb_build_object('name', c.name, 'phone', c.phone) into courier
      from public.captains c where c.id = o.captain_id;
  end if;

  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('product_id', i.product_id, 'name', p.name,
      'image', (select coalesce(v.thumb_url, v.url) from public.product_media v where v.product_id = i.product_id
        and v.kind = 'image' order by (v.role = 'card') desc, v.position, v.id limit 1),
      'qty', i.qty, 'returned_qty', coalesce(i.wallet_returned_qty, 0), 'unit_price', i.unit_price,
      'list_price', i.list_price, 'line_total', i.qty * i.unit_price, 'free', i.unit_price = 0)
      order by p.name, i.id), '[]'::jsonb)
    into lines from public.order_items i left join public.products p on p.id = i.product_id where i.order_id = o.id;

  -- The public steps: placed, then each change of stage, with no note, actor or internal status. The creation's own
  -- event shares the order's time and stays out.
  with steps as (
    select o.created_at at, '00000000-0000-0000-0000-000000000000'::uuid k, 'placed'::text stage
    union all
    select e.created_at, e.id, naturecare_private.customer_event_stage(e.status, shipping)
    from public.order_events e where e.order_id = o.id and e.created_at > o.created_at
      and e.status in ('new','assigned','in_delivery','no_answer','closed','other','delivered','cancelled','returned')
  ), ordered as (
    select at, k, stage, lag(stage) over (order by at, k) prev from steps
  )
  select coalesce(pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('stage', stage, 'at', at,
      'label', naturecare_private.customer_stage_label(stage)) order by at, k), '[]'::jsonb)
    into timeline from ordered where prev is distinct from stage;

  return pg_catalog.jsonb_build_object('status', 'ok', 'order', naturecare_private.customer_order_card(o)
    || pg_catalog.jsonb_build_object(
      'seller', pg_catalog.jsonb_build_object('name', store),
      'courier', courier,
      'recipient', pg_catalog.jsonb_build_object('name', o.customer_name, 'phone', o.customer_phone,
        'contact_phone', who.contact_phone),
      'delivery', pg_catalog.jsonb_build_object('mode', o.delivery_mode,
        'kind', case when shipping then 'shipping' else 'delivery' end,
        'address', o.customer_address, 'door_address', o.door_address,
        'shipping_stage', case when shipping then o.shipping_stage end),
      'payment', pg_catalog.jsonb_build_object('method', o.payment_method,
        'method_label', naturecare_private.method_label(o.payment_method, shipping)),
      'money', pg_catalog.jsonb_build_object('items_total', o.items_total, 'discount', coalesce(o.discount, 0),
        'area_fee', o.delivery_fee - o.door_fee, 'door_fee', o.door_fee, 'delivery_discount', coalesce(o.delivery_discount, 0),
        'total', o.total, 'returned', coalesce(o.wallet_refunded_total, 0),
        'net', o.total - coalesce(o.wallet_refunded_total, 0)),
      'lines', lines, 'timeline', timeline, 'delivered_at', o.delivered_at));
end $$;

revoke all on function naturecare_private.customer_order_window(uuid), naturecare_private.customer_order_stage(public.orders),
  naturecare_private.customer_event_stage(text, boolean), naturecare_private.customer_stage_label(text),
  naturecare_private.customer_order_tab(text), naturecare_private.customer_order_card(public.orders)
  from public, anon, authenticated;
revoke all on function public.customer_my_orders(text, text, integer), public.customer_order_view(uuid)
  from public, anon, authenticated;
grant execute on function public.customer_my_orders(text, text, integer), public.customer_order_view(uuid)
  to authenticated, service_role;

notify pgrst, 'reload schema';
