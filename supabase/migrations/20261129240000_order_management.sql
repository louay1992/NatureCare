-- Orders for the console at scale: one server-side list with integrated filters and status counts, a full view of
-- one order (lines, prices, shares, log, requests, ledger), moving an open order to another marketer or another
-- captain, who cancelled an order, and an export of the filtered orders with their lines.
--
-- Filters (p_filters jsonb, every key optional):
--   search        order number, customer name, phone or address (fewer than 4 digits: the order number only)
--   statuses      array of: new assigned in_delivery no_answer closed other delivered cancelled returned,
--                 plus waiting (new, no captain), followup (no_answer, closed, other), pricing (pending price request)
--   from, to                    creation date (Damascus), inclusive
--   delivered_from, delivered_to  delivery date (Damascus), inclusive
--   source        marketer_app | direct
--   province, area, warehouse, product, member      ids
--   captain       id or 'none'
--   team          team number or join code
--   supervisor, manager, deputy                       leader ids of the marketer's team
--   marketer      marketer name or phone
--   min_total, max_total
--   note          admin | captain | any | none
--   cancelled_by  admin | captain | system
--   stale         true: open and unchanged for more than 24 hours
--   sort          newest (default) | oldest | total_desc | total_asc | updated

create index if not exists orders_created on public.orders (created_at desc, id desc);
create index if not exists orders_status_created on public.orders (status, created_at desc);
create index if not exists orders_delivered on public.orders (delivered_at desc) where delivered_at is not null;
create index if not exists price_requests_pending_order on public.price_requests (order_id) where status = 'pending';

-- Who cancelled: the administration, the captain, or the system (no signed-in actor).
alter table public.orders add column cancelled_by text check (cancelled_by in ('admin', 'captain', 'system'));
create function naturecare_private.record_cancellation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    new.cancelled_by := case when public.is_admin() then 'admin' when public.my_captain_id() is not null then 'captain' else 'system' end;
  elsif new.status is distinct from 'cancelled' then
    new.cancelled_by := null;
  end if;
  return new;
end $$;
revoke all on function naturecare_private.record_cancellation() from public, anon, authenticated;
create trigger nc_record_cancellation before update of status on public.orders
  for each row execute function naturecare_private.record_cancellation();

-- The marketer app shows "cancelled by the administration" in the order timeline.
create or replace function public.commerce_my_order_events(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); by_admin boolean;
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  select cancelled_by = 'admin' into by_admin from public.orders where id = p_order and membership_id = member;
  if not found then raise exception 'الطلب غير موجود'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('status', e.status, 'at', e.created_at,
      'kind', case when e.n = 1 then 'created' when e.note like 'وافق الإداري على تعديل%' then 'price'
        when e.status = 'cancelled' and coalesce(by_admin, false) then 'admin_cancel' else 'status' end)
    order by e.created_at, e.id)
    from (select x.*, row_number() over (order by x.created_at, x.id) n from public.order_events x where x.order_id = p_order) e), '[]'::jsonb);
end $$;

create function naturecare_private.order_status_matches(o public.orders, p_statuses jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_statuses is null or jsonb_typeof(p_statuses) <> 'array' or jsonb_array_length(p_statuses) = 0
    or exists (select 1 from jsonb_array_elements_text(p_statuses) st where st = o.status
      or (st = 'waiting' and o.status = 'new' and o.captain_id is null)
      or (st = 'followup' and o.status in ('no_answer', 'closed', 'other'))
      or (st = 'pricing' and exists (select 1 from public.price_requests r where r.order_id = o.id and r.status = 'pending')))
$$;

create function naturecare_private.order_matches(o public.orders, f jsonb) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare s text := nullif(btrim(coalesce(f ->> 'search', '')), ''); pat text; local_created date; local_delivered date;
begin
  if s is not null then
    pat := naturecare_private.like_pattern(s);
    -- A number shorter than 4 digits is an order number; a longer one is an order number or part of a phone.
    if s ~ '^[0-9]{1,18}$' then
      if not (o.order_no = s::bigint or (length(s) >= 4 and coalesce(o.customer_phone, '') like pat)) then return false; end if;
    elsif not (lower(o.customer_name) like pat or coalesce(o.customer_phone, '') like pat or lower(coalesce(o.customer_address, '')) like pat) then
      return false;
    end if;
  end if;
  if not naturecare_private.order_status_matches(o, f -> 'statuses') then return false; end if;
  local_created := (o.created_at at time zone 'Asia/Damascus')::date;
  if nullif(f ->> 'from', '') is not null and local_created < (f ->> 'from')::date then return false; end if;
  if nullif(f ->> 'to', '') is not null and local_created > (f ->> 'to')::date then return false; end if;
  if nullif(f ->> 'delivered_from', '') is not null or nullif(f ->> 'delivered_to', '') is not null then
    if o.delivered_at is null then return false; end if;
    local_delivered := (o.delivered_at at time zone 'Asia/Damascus')::date;
    if nullif(f ->> 'delivered_from', '') is not null and local_delivered < (f ->> 'delivered_from')::date then return false; end if;
    if nullif(f ->> 'delivered_to', '') is not null and local_delivered > (f ->> 'delivered_to')::date then return false; end if;
  end if;
  if f ->> 'source' = 'marketer_app' and o.order_source is distinct from 'marketer_app' then return false; end if;
  if f ->> 'source' = 'direct' and o.order_source = 'marketer_app' then return false; end if;
  if nullif(f ->> 'province', '') is not null and o.province_id is distinct from (f ->> 'province')::uuid then return false; end if;
  if nullif(f ->> 'area', '') is not null and o.area_id is distinct from (f ->> 'area')::uuid then return false; end if;
  if f ->> 'captain' = 'none' and o.captain_id is not null then return false; end if;
  if nullif(f ->> 'captain', '') is not null and f ->> 'captain' <> 'none' and o.captain_id is distinct from (f ->> 'captain')::uuid then return false; end if;
  if nullif(f ->> 'warehouse', '') is not null and coalesce(o.fulfillment_warehouse_id,
      (select c.warehouse_id from public.captains c where c.id = o.captain_id)) is distinct from (f ->> 'warehouse')::uuid then return false; end if;
  if nullif(f ->> 'product', '') is not null and not exists (select 1 from public.order_items i where i.order_id = o.id and i.product_id = (f ->> 'product')::uuid) then return false; end if;
  if nullif(f ->> 'member', '') is not null and o.membership_id is distinct from (f ->> 'member')::uuid then return false; end if;
  if nullif(f ->> 'team', '') is not null or nullif(f ->> 'supervisor', '') is not null or nullif(f ->> 'manager', '') is not null
    or nullif(f ->> 'deputy', '') is not null or nullif(f ->> 'marketer', '') is not null then
    if not exists (select 1 from public.marketer_memberships m join public.sales_teams t on t.id = m.team_id where m.id = o.membership_id
      and (nullif(f ->> 'team', '') is null or t.team_no::text = btrim(f ->> 'team') or lower(t.join_code) = lower(btrim(f ->> 'team')))
      and (nullif(f ->> 'supervisor', '') is null or t.supervisor_auth_id = (f ->> 'supervisor')::uuid)
      and (nullif(f ->> 'manager', '') is null or t.manager_id = (f ->> 'manager')::uuid)
      and (nullif(f ->> 'deputy', '') is null or t.deputy_id = (f ->> 'deputy')::uuid)
      and (nullif(f ->> 'marketer', '') is null or lower(m.name) like naturecare_private.like_pattern(f ->> 'marketer')
        or m.phone like naturecare_private.like_pattern(f ->> 'marketer'))) then return false; end if;
  end if;
  if nullif(f ->> 'min_total', '') is not null and o.total < (f ->> 'min_total')::numeric then return false; end if;
  if nullif(f ->> 'max_total', '') is not null and o.total > (f ->> 'max_total')::numeric then return false; end if;
  if f ->> 'note' = 'admin' and nullif(btrim(coalesce(o.note, '')), '') is null then return false; end if;
  if f ->> 'note' = 'captain' and nullif(btrim(coalesce(o.captain_note, '')), '') is null then return false; end if;
  if f ->> 'note' = 'any' and nullif(btrim(coalesce(o.note, '')), '') is null and nullif(btrim(coalesce(o.captain_note, '')), '') is null then return false; end if;
  if f ->> 'note' = 'none' and (nullif(btrim(coalesce(o.note, '')), '') is not null or nullif(btrim(coalesce(o.captain_note, '')), '') is not null) then return false; end if;
  if nullif(f ->> 'cancelled_by', '') is not null and o.cancelled_by is distinct from f ->> 'cancelled_by' then return false; end if;
  if coalesce((f ->> 'stale')::boolean, false) and not (o.status not in ('delivered', 'cancelled', 'returned')
    and coalesce(o.status_at, o.created_at) < now() - interval '24 hours') then return false; end if;
  return true;
end $$;

create function naturecare_private.check_order_filters(f jsonb) returns void
language plpgsql immutable set search_path = '' as $$
declare k text;
begin
  if f is not null and jsonb_typeof(f) <> 'object' then raise exception 'فلاتر غير صالحة'; end if;
  foreach k in array array['province', 'area', 'warehouse', 'product', 'member', 'supervisor', 'manager', 'deputy', 'captain'] loop
    if nullif(f ->> k, '') is not null and not (k = 'captain' and f ->> k = 'none')
      and f ->> k !~ '^[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}$' then raise exception 'فلتر غير صالح'; end if;
  end loop;
  foreach k in array array['from', 'to', 'delivered_from', 'delivered_to'] loop
    if nullif(f ->> k, '') is not null and f ->> k !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'تاريخ غير صالح'; end if;
  end loop;
  foreach k in array array['min_total', 'max_total'] loop
    if nullif(f ->> k, '') is not null and f ->> k !~ '^\d{1,12}(\.\d{1,2})?$' then raise exception 'مبلغ غير صالح'; end if;
  end loop;
  if coalesce(f ->> 'sort', 'newest') not in ('newest', 'oldest', 'total_desc', 'total_asc', 'updated') then raise exception 'ترتيب غير معروف'; end if;
end $$;

-- One list row: everything the console shows without opening the order.
create function naturecare_private.order_row(o public.orders) returns jsonb
language sql stable security definer set search_path = '' as $$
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
$$;

revoke all on function naturecare_private.order_status_matches(public.orders, jsonb), naturecare_private.order_matches(public.orders, jsonb),
  naturecare_private.check_order_filters(jsonb), naturecare_private.order_row(public.orders) from public, anon, authenticated;

create function public.admin_order_directory(p_filters jsonb default '{}'::jsonb, p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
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
end $$;

-- Everything about one order.
create function public.admin_order_details(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders; t public.sales_teams; m public.marketer_memberships; is_open boolean;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'الطلب غير موجود'; end if;
  select * into m from public.marketer_memberships where id = o.membership_id;
  select * into t from public.sales_teams where id = m.team_id;
  is_open := o.status not in ('delivered', 'cancelled', 'returned');
  return naturecare_private.order_row(o) || jsonb_build_object(
    'map_url', o.map_url, 'list_total', o.list_total, 'price_adjust', o.price_adjust, 'status_at', o.status_at,
    'captain_note_at', o.captain_note_at, 'governorate', o.governorate,
    'area_fee', (select delivery_fee from public.delivery_areas where id = o.area_id),
    'area_captain', (select c.name from public.delivery_areas a join public.captains c on c.id = a.captain_id where a.id = o.area_id),
    'warehouse', (select name from public.warehouses where id = coalesce(o.fulfillment_warehouse_id, (select warehouse_id from public.captains where id = o.captain_id))),
    'reserved', o.fulfillment_warehouse_id is not null,
    'member_status', m.status,
    'supervisor', (select jsonb_build_object('name', naturecare_private.person_name(x), 'phone', naturecare_private.login_phone(x)) from (select t.supervisor_auth_id x) y where x is not null),
    'manager', (select jsonb_build_object('name', naturecare_private.person_name(x), 'phone', naturecare_private.login_phone(x)) from (select t.manager_id x) y where x is not null),
    'deputy', (select jsonb_build_object('name', naturecare_private.person_name(x), 'phone', naturecare_private.login_phone(x)) from (select t.deputy_id x) y where x is not null),
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', i.id, 'product_id', i.product_id, 'name', coalesce(s.product_name, p.name, 'منتج'),
        'qty', i.qty, 'unit_price', i.unit_price, 'list_price', i.list_price, 'line_total', round(i.qty * i.unit_price, 2),
        'admin_price', s.admin_price, 'supervisor_share', s.marketer_price - s.admin_price, 'marketer_price', s.marketer_price,
        'marketer_profit', s.marketer_profit, 'cost', coalesce(s.cost, p.cost), 'manager_share', s.manager_share, 'deputy_share', s.deputy_share)
        order by coalesce(s.product_name, p.name))
      from public.order_items i left join public.order_price_snapshots s on s.item_id = i.id left join public.products p on p.id = i.product_id
      where i.order_id = o.id), '[]'::jsonb),
    'breakdown', (select jsonb_build_object('items_total', o.items_total, 'delivery_fee', o.delivery_fee, 'total', o.total,
        'product_value', sum(i.qty * coalesce(s.admin_price, i.unit_price)), 'cost', sum(i.qty * coalesce(s.cost, p.cost, 0)),
        'supervisor', sum(i.qty * coalesce(s.marketer_price - s.admin_price, 0)), 'marketer', sum(i.qty * coalesce(s.marketer_profit, 0)),
        'manager', sum(i.qty * coalesce(s.manager_share, 0)), 'deputy', sum(i.qty * coalesce(s.deputy_share, 0)),
        'company_net', sum(i.qty * (coalesce(s.admin_price, i.unit_price) - coalesce(s.cost, p.cost, 0) - coalesce(s.manager_share, 0) - coalesce(s.deputy_share, 0))))
      from public.order_items i left join public.order_price_snapshots s on s.item_id = i.id left join public.products p on p.id = i.product_id
      where i.order_id = o.id),
    'events', coalesce((select jsonb_agg(jsonb_build_object('status', e.status, 'note', e.note, 'by', e.by_email, 'at', e.created_at) order by e.created_at desc, e.id desc)
      from public.order_events e where e.order_id = o.id), '[]'::jsonb),
    'price_requests', coalesce((select jsonb_agg(jsonb_build_object('status', r.status, 'old_total', r.old_total, 'new_total', r.new_total,
        'reason', r.reason, 'admin_note', r.admin_note, 'at', r.created_at, 'decided_at', r.decided_at) order by r.created_at desc)
      from public.price_requests r where r.order_id = o.id), '[]'::jsonb),
    'ledger', coalesce((select jsonb_agg(jsonb_build_object('name', naturecare_private.person_name(l.user_id), 'role', l.role, 'kind', l.kind,
        'amount', l.amount, 'at', l.created_at) order by l.created_at, l.id)
      from naturecare_private.ledger_entries l where l.order_id = o.id), '[]'::jsonb),
    'can', jsonb_build_object('edit', is_open, 'cancel', is_open, 'reassign', is_open, 'change_marketer', is_open and o.order_source = 'marketer_app'));
end $$;

-- Move an open marketer order to another approved marketer. Prices and saved shares stay as they were; the credit
-- moves to the new marketer and to her team's supervisor, sales manager and deputy.
create function public.admin_order_change_marketer(p_order uuid, p_member uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; m public.marketer_memberships; t public.sales_teams; old_name text; v_note text := regexp_replace(btrim(coalesce(p_reason, '')), '\s+', ' ', 'g');
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if length(v_note) not between 3 and 300 then raise exception 'اكتب سبب التغيير (3 أحرف على الأقل)'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if o.order_source is distinct from 'marketer_app' then raise exception 'تغيير المسوّقة لطلبات المسوّقات فقط'; end if;
  if o.status in ('delivered', 'cancelled', 'returned') then raise exception 'لا يمكن تغيير المسوّقة بعد التسليم أو الإلغاء'; end if;
  select mm.* into m from public.marketer_memberships mm join public.marketers k on k.id = mm.marketer_id and k.active
    join public.sales_teams st on st.id = mm.team_id and st.active where mm.id = p_member and mm.status = 'approved';
  if not found then raise exception 'اختر مسوّقة بعضوية فعالة'; end if;
  if m.id = o.membership_id then raise exception 'الطلب مسجّل لهذه المسوّقة'; end if;
  select * into t from public.sales_teams where id = m.team_id;
  select name into old_name from public.marketer_memberships where id = o.membership_id;
  perform set_config('naturecare.order_override', 'member:' || o.id::text, true);
  update public.orders set membership_id = m.id, marketer_id = m.marketer_id where id = o.id;
  perform set_config('naturecare.order_override', '', true);
  update public.order_price_snapshots s set membership_id = m.id, team_id = t.id, supervisor_auth_id = t.supervisor_auth_id,
    manager_auth_id = t.manager_id, deputy_auth_id = t.deputy_id,
    manager_share = case when t.manager_id is null then 0 else s.manager_share end,
    deputy_share = case when t.deputy_id is null then 0 else s.deputy_share end
  where s.item_id in (select id from public.order_items where order_id = o.id);
  insert into public.order_events(order_id, status, note)
  values (o.id, o.status, 'نقل الإداري الطلب من المسوّقة ' || coalesce(old_name, '—') || ' إلى ' || m.name || ' — ' || v_note);
  insert into public.commerce_audit_log(actor_id, entity_kind, entity_id, action, before_data, after_data)
  values (public.current_business_auth_id(), 'order_marketer', o.id::text, 'UPDATE', jsonb_build_object('membership_id', o.membership_id),
    jsonb_build_object('membership_id', m.id, 'reason', v_note));
end $$;

-- Hand an open order to any active captain linked to a warehouse. A marketer order's stock reservation is released
-- and the order goes back to "assigned", so the new captain reserves from his own warehouse when he starts delivery.
create function public.admin_order_reassign(p_order uuid, p_captain uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; c public.captains; old_name text; v_note text := regexp_replace(btrim(coalesce(p_reason, '')), '\s+', ' ', 'g');
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if length(v_note) not between 3 and 300 then raise exception 'اكتب سبب الإسناد (3 أحرف على الأقل)'; end if;
  select * into o from public.orders where id = p_order for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if o.status in ('delivered', 'cancelled', 'returned') then raise exception 'لا يمكن إسناد طلب مسلّم أو ملغى أو مرتجع'; end if;
  select * into c from public.captains where id = p_captain and active and warehouse_id is not null for share;
  if not found then raise exception 'اختر كابتناً فعالاً مرتبطاً بمستودع'; end if;
  if c.id is not distinct from o.captain_id then raise exception 'الطلب مسند لهذا الكابتن'; end if;
  select name into old_name from public.captains where id = o.captain_id;
  if o.order_source = 'marketer_app' then
    if exists (select 1 from public.stock_reservations where order_id = o.id) then
      perform public.lock_stock(array[o.fulfillment_warehouse_id], array(select product_id from public.stock_reservations where order_id = o.id));
      delete from public.stock_reservations where order_id = o.id;
    end if;
    perform set_config('naturecare.order_override', 'reassign:' || o.id::text, true);
    update public.orders set captain_id = c.id, status = 'assigned', fulfillment_warehouse_id = null, assignment_reason = v_note where id = o.id;
    perform set_config('naturecare.order_override', '', true);
  else
    update public.orders set captain_id = c.id, status = 'assigned', assignment_reason = v_note where id = o.id;
  end if;
  insert into public.order_events(order_id, status, note)
  values (o.id, 'assigned', 'أعاد الإداري إسناد الطلب' || coalesce(' من ' || old_name, '') || ' إلى ' || c.name || ' — ' || v_note);
  insert into public.commerce_audit_log(actor_id, entity_kind, entity_id, action, before_data, after_data)
  values (public.current_business_auth_id(), 'order_captain', o.id::text, 'UPDATE', jsonb_build_object('captain_id', o.captain_id, 'status', o.status),
    jsonb_build_object('captain_id', c.id, 'reason', v_note));
end $$;

-- The filtered orders with their lines, prices and shares, for a spreadsheet (at most 10000 orders per file).
create function public.admin_order_export(p_filters jsonb default '{}'::jsonb, p_limit integer default 5000) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
end $$;

revoke all on function public.admin_order_directory(jsonb, integer, integer), public.admin_order_details(uuid),
  public.admin_order_change_marketer(uuid, uuid, text), public.admin_order_reassign(uuid, uuid, text),
  public.admin_order_export(jsonb, integer) from public, anon;
grant execute on function public.admin_order_directory(jsonb, integer, integer), public.admin_order_details(uuid),
  public.admin_order_change_marketer(uuid, uuid, text), public.admin_order_reassign(uuid, uuid, text),
  public.admin_order_export(jsonb, integer) to authenticated;
