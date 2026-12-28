-- One rule for low stock (console finding 36). The home alert compared a fixed 3 with the sum of all warehouses and
-- counted products no warehouse ever received; the warehouse header used the setting on received products; the list
-- filter called never-received and archived products «نافد». So «المخزون المنخفض · 60» opened a page with none of them.
--
-- The rule, in one private view (stock_positions): a position is a product a warehouse has received (it has a stock
-- row), still on sale and not archived. Available is on hand minus reserved: out at 0 or less, low at or under the
-- setting «حد المخزون المنخفض», ok above it. A product without a position is «لم يُخزَّن بعد» (none): never out, never low.
-- The home alert, the warehouse header, the list filters and the new page «ينفد قريبًا» (admin_stock_runout) read it.
-- Left out: the products page. admin_catalogue gives one sum over all warehouses and its answer may not change
-- (tests/catalogue-sync-compat.test.cjs), so its number is no low-stock mark.
-- The transfer draft (admin_low_stock_draft) already used the same rule and stays as it is.
--
-- Released screens keep every field they read. Added: attention low_stock {out, never, threshold, filter}, warehouses
-- {out, none}, list rows {state} and the filters short and none. The days left repeat the catalogue forecast
-- (catalogue-planning.js forecast over admin_catalogue_launch), and a test holds the two together.
--
-- The warehouse list is written again from its definition after 20261231030000, and the new page searches with its
-- helpers, so this file needs that one and goes back before it.
--
-- To go back: docs/verification/stock-low-rule-rollback.sql.

create view naturecare_private.stock_positions with (security_invoker = true) as
  select x.warehouse_id, x.product_id, x.qty, x.reserved, x.available,
    case when x.available <= 0 then 'out' when x.available <= (select naturecare_private.inventory_threshold()) then 'low' else 'ok' end state
  from (select s.warehouse_id, s.product_id, s.qty, coalesce(r.qty, 0)::bigint reserved, s.qty - coalesce(r.qty, 0)::bigint available
    from public.stock s join public.products p on p.id = s.product_id and p.active and p.archived_at is null
    left join (select warehouse_id, product_id, sum(qty) qty from public.stock_reservations group by warehouse_id, product_id) r
      on r.warehouse_id = s.warehouse_id and r.product_id = s.product_id) x;
revoke all on naturecare_private.stock_positions from public, anon, authenticated;

-- What each warehouse delivered, net of returns, by Damascus days. The forecast part (first_sale over 60 days, orders
-- and units over the last 30) counts complete days only, exactly as admin_catalogue_launch does; sold_7 and sold_28 are
-- for reading and include today. A null p_warehouse reads all of them; a null warehouse_id is an order without one.
create function naturecare_private.stock_demand(p_today date, p_warehouse uuid)
returns table(product_id uuid, warehouse_id uuid, first_sale date, orders bigint, units bigint, sold_7 bigint, sold_28 bigint)
language sql stable security definer set search_path = '' as $$
  select product_id, warehouse_id, min(sold) filter (where units > 0 and sold < p_today),
    count(distinct order_id) filter (where units > 0 and sold >= p_today - 30 and sold < p_today),
    coalesce(sum(units) filter (where sold >= p_today - 30 and sold < p_today), 0),
    coalesce(sum(units) filter (where sold > p_today - 7), 0), coalesce(sum(units) filter (where sold > p_today - 28), 0)
  from (select i.product_id, o.fulfillment_warehouse_id warehouse_id, o.id order_id, (o.delivered_at at time zone 'Asia/Damascus')::date sold,
      greatest(i.qty - coalesce(r.qty, 0), 0) units
    from public.orders o join public.order_items i on i.order_id = o.id
    left join (select item_id, sum(qty) qty from naturecare_private.order_return_items group by item_id) r on r.item_id = i.id
    where o.status = 'delivered' and o.delivered_at >= ((p_today - 60)::timestamp at time zone 'Asia/Damascus')
      and (p_warehouse is null or o.fulfillment_warehouse_id = p_warehouse)) d
  group by product_id, warehouse_id
$$;

-- The catalogue forecast's rule: at least 14 observed days and 3 orders in 30 days, else no honest number (null).
create function naturecare_private.stock_days_left(p_free bigint, p_units bigint, p_orders bigint, p_first date, p_today date)
returns integer language sql immutable set search_path = '' as $$
  select case when p_units > 0 and p_orders >= 3 and least(30, p_today - p_first) >= 14
    then least(2147483647, floor(greatest(p_free, 0) * least(30, p_today - p_first)::numeric / p_units))::integer end
$$;
revoke all on function naturecare_private.stock_demand(date, uuid), naturecare_private.stock_days_left(bigint, bigint, bigint, date, date)
  from public, anon, authenticated;

CREATE OR REPLACE FUNCTION naturecare_private.attention_base()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare items jsonb := '[]'::jsonb; r record;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  select count(*) n, min(created_at) oldest into r from public.orders where status = 'new' and captain_id is null;
  if r.n > 0 then items := items || jsonb_build_object('id', 'waiting', 'tone', 'amber', 'count', r.n, 'oldest', r.oldest, 'route', 'orders', 'filter', jsonb_build_object('statuses', jsonb_build_array('waiting'))); end if;
  select count(*) n, min(coalesce(status_at, created_at)) oldest into r from public.orders
    where status not in ('delivered', 'cancelled', 'returned') and coalesce(status_at, created_at) < now() - interval '24 hours';
  if r.n > 0 then items := items || jsonb_build_object('id', 'stale', 'tone', 'red', 'count', r.n, 'oldest', r.oldest, 'route', 'orders', 'filter', jsonb_build_object('stale', true)); end if;
  select count(*) n, min(created_at) oldest, sum(old_total - new_total) amount into r from public.price_requests where status = 'pending';
  if r.n > 0 then items := items || jsonb_build_object('id', 'pricing', 'tone', 'amber', 'count', r.n, 'oldest', r.oldest, 'amount', r.amount, 'route', 'orders', 'filter', jsonb_build_object('statuses', jsonb_build_array('pricing'))); end if;
  select count(*) n, sum(amount) amount, min(requested_at) oldest into r from naturecare_private.withdrawals where status = 'pending';
  if r.n > 0 then items := items || jsonb_build_object('id', 'withdrawals', 'tone', 'amber', 'count', r.n, 'amount', r.amount, 'oldest', r.oldest, 'route', 'rewards'); end if;
  select count(*) n, sum(t) amount into r from (select sum(amount) t from naturecare_private.ledger_entries group by user_id having sum(amount) < 0) x;
  if r.n > 0 then items := items || jsonb_build_object('id', 'negative', 'tone', 'red', 'count', r.n, 'amount', r.amount, 'route', 'rewards'); end if;
  -- The one low-stock rule: products some warehouse holds at or under the limit, the same number «ينفد قريبًا» opens on;
  -- out: of them, those no warehouse has a piece of.
  -- A product no warehouse ever received is counted apart (never) and raises nothing by itself. The five emptiest are named.
  select count(*) filter (where short > 0) n, count(*) filter (where short > 0 and free = 0) nowhere, count(*) filter (where cells = 0) never,
      array_to_string((array_agg(name order by available, name) filter (where short > 0))[1:5], '، ') names into r
    from (select p.name, count(s.product_id) cells, count(*) filter (where s.state in ('out', 'low')) short, coalesce(sum(s.available), 0) available,
        coalesce(sum(greatest(s.available, 0)), 0) free
      from public.products p left join naturecare_private.stock_positions s on s.product_id = p.id
      where p.active and p.archived_at is null group by p.id) x;
  if r.n > 0 then items := items || jsonb_build_object('id', 'low_stock', 'tone', 'red', 'count', r.n, 'out', r.nowhere, 'never', r.never,
    'threshold', naturecare_private.inventory_threshold(), 'names', r.names, 'route', 'stock', 'filter', jsonb_build_object('page', 'runout', 'state', 'short')); end if;
  select count(*) n, string_agg(name, '، ' order by name) names into r from public.products p
    where p.app_published and p.archived_at is null and cardinality(naturecare_private.product_issues(p)) > 0;
  if r.n > 0 then items := items || jsonb_build_object('id', 'not_ready', 'tone', 'amber', 'count', r.n, 'names', r.names, 'route', 'catalogue', 'filter', jsonb_build_object('status', 'published_issues')); end if;
  select count(*) n, min(requested_at) oldest into r from public.marketer_memberships where status = 'pending';
  if r.n > 0 then items := items || jsonb_build_object('id', 'memberships', 'tone', 'blue', 'count', r.n, 'oldest', r.oldest, 'route', 'teams'); end if;
  select count(*) n, sum(balance) amount into r from public.captain_balances where balance > 0;
  if r.n > 0 then items := items || jsonb_build_object('id', 'captain_due', 'tone', 'blue', 'count', r.n, 'amount', r.amount, 'route', 'finance'); end if;
  select count(*) n, min(ends_at) oldest, string_agg(name, '، ' order by ends_at) names into r from public.product_collections c
    where naturecare_private.collection_status(c) = 'active' and c.ends_at is not null and c.ends_at < now() + interval '3 days';
  if r.n > 0 then items := items || jsonb_build_object('id', 'campaigns_ending', 'tone', 'blue', 'count', r.n, 'oldest', r.oldest, 'names', r.names, 'route', 'catalogue', 'filter', jsonb_build_object('tab', 'collections')); end if;
  return jsonb_build_object('items', items, 'at', now());
end $function$;

CREATE OR REPLACE FUNCTION public.admin_inventory_warehouses()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  with holdings as (
    select warehouse_id, count(*) filter (where qty > 0) products from public.stock group by warehouse_id
  ), positions as (
    select warehouse_id, count(*) cells, count(*) filter (where state in ('out','low')) low, count(*) filter (where state = 'out') out
    from naturecare_private.stock_positions group by warehouse_id
  ), covered as (
    select count(*) n from public.products where active and archived_at is null
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',w.id,'name',w.name,'main',w.is_main,
    'province',coalesce(pr.name, nullif(array_to_string(w.governorates,'، '),''), w.governorate),'captains',c.names,
    'products',coalesce(h.products,0),'low',coalesce(s.low,0),'out',coalesce(s.out,0),
    'none',v.n - coalesce(s.cells,0)) order by w.is_main desc, w.name,w.id),'[]'::jsonb)
  into result from public.warehouses w left join public.delivery_provinces pr on pr.id = w.province_id
  left join holdings h on h.warehouse_id = w.id left join positions s on s.warehouse_id = w.id cross join covered v
  left join lateral (select string_agg(c.name,'، ' order by c.name) names from public.captains c
    where c.warehouse_id = w.id and c.active) c on true;
  return result;
end $function$;

-- The rows keep stock_state as released screens read it; state is the rule's own class: none for a product this
-- warehouse never received, off for one the rule does not cover (archived, or its sale stopped). The filters follow
-- state, so «منخفض» and «نافد» open the products the warehouse header counts and nothing else.
CREATE OR REPLACE FUNCTION public.admin_inventory_page_before_packs(p_warehouse uuid, p_search text DEFAULT ''::text, p_category uuid DEFAULT NULL::uuid, p_state text DEFAULT 'all'::text, p_sort text DEFAULT 'name'::text, p_offset integer DEFAULT 0, p_limit integer DEFAULT 50)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare result jsonb; limit_rows integer := least(200, greatest(1, coalesce(p_limit,50)));
  q text := lower(left(btrim(coalesce(p_search,'')),120));
  low integer; rx text := naturecare_private.search_text(left(p_search,120));
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if not exists(select from public.warehouses where id = p_warehouse) then raise exception 'المستودع غير موجود'; end if;
  low := naturecare_private.inventory_threshold();
  with reserved as (
    select product_id, sum(qty) qty from public.stock_reservations where warehouse_id = p_warehouse group by product_id
  ), matching as (
    select p.id product_id, p.name, left(p.id::text,8) code, cat.name category,
      coalesce(s.qty,0) qty, coalesce(r.qty,0) reserved, coalesce(s.qty,0) - coalesce(r.qty,0) available,
      m.created_at last_movement, p.archived_at is not null archived,
      case when not (p.active and p.archived_at is null) then 'off' when s.product_id is null then 'none' else c.state end state
    from public.products p left join public.stock s on s.product_id = p.id and s.warehouse_id = p_warehouse
    left join naturecare_private.stock_positions c on c.warehouse_id = p_warehouse and c.product_id = p.id
    left join reserved r on r.product_id = p.id left join public.product_categories cat on cat.id = p.category_id
    left join lateral (select created_at from public.stock_movements where warehouse_id = p_warehouse
      and product_id = p.id order by created_at desc,id desc limit 1) m on true
    where (p_category is null or p.category_id = p_category)
      and (q = '' or p.name ~* rx or strpos(p.id::text,q) > 0)
  ), filtered as (
    select *, case when available <= 0 then 'out' when available <= low then 'low' else 'ok' end stock_state
    from matching
  ), sorted as (
    select *, row_number() over(order by
      case when p_sort = 'quantity' then available end desc nulls last,
      case when p_sort = 'recent' then last_movement end desc nulls last, name, product_id) rn
    from filtered where p_state = 'all' or p_state = state or (p_state = 'available' and available > 0)
      or (p_state = 'short' and state in ('out','low'))
  )
  select jsonb_build_object('total',(select count(*) from sorted),'rows',
    coalesce((select jsonb_agg(to_jsonb(pg) - 'rn' order by pg.rn)
      from (select * from sorted order by rn offset greatest(0,coalesce(p_offset,0)) limit limit_rows) pg),'[]'::jsonb))
  into result;
  return result;
end $function$;

-- «ينفد قريبًا»: every product short somewhere, across all warehouses (p_warehouse null) or in one.
-- short = out + low, the home alert's number; out: available nowhere in the scope; low: short in some warehouse of the
-- scope while another still has pieces (out_in says in how many it is at 0); none: never received there. days_left is the
-- scope's own, nearest_days the soonest of its warehouses, and a list by urgency reads whichever of the two comes first.
-- A plan for one warehouse and one for all of them differ too much to share: the plan follows the arguments.
create function public.admin_stock_runout(p_warehouse uuid default null, p_search text default '', p_category uuid default null,
  p_state text default 'short', p_sort text default 'urgent', p_offset integer default 0, p_limit integer default 50)
returns jsonb language plpgsql stable security definer set search_path = '' set plan_cache_mode = 'force_custom_plan' as $$
declare today date := (now() at time zone 'Asia/Damascus')::date; q text := lower(left(btrim(coalesce(p_search, '')), 120));
  rx text := naturecare_private.search_text(left(p_search, 120)); wanted text := coalesce(p_state, 'short'); result jsonb;
begin
  if not public.console_can_access('stock', false) then raise sqlstate 'PT403' using message = 'لا صلاحية لقراءة المستودعات'; end if;
  if wanted not in ('short', 'out', 'low', 'none', 'ok', 'all') then raise sqlstate 'PT400' using message = 'حالة المخزون غير معروفة'; end if;
  if p_warehouse is not null and not exists (select from public.warehouses where id = p_warehouse) then raise exception 'المستودع غير موجود'; end if;
  with demand as materialized (
    select * from naturecare_private.stock_demand(today, p_warehouse)
  ), sales as (
    select product_id, min(first_sale) first_sale, sum(orders)::bigint orders, sum(units)::bigint units, sum(sold_7) sold_7, sum(sold_28) sold_28
    from demand group by product_id
  ), coming as (
    select t.destination_id warehouse_id, i.product_id, sum(i.remaining) qty
    from public.stock_transfers t join public.stock_transfer_items i on i.transfer_id = t.id
    where t.status in ('in_transit', 'partial') and i.remaining > 0 and (p_warehouse is null or t.destination_id = p_warehouse) group by 1, 2
  ), arriving as (
    select product_id, sum(qty) qty from coming group by product_id
  ), cells as materialized (
    -- Once: the days and the boxes of a cell are read more than one time below.
    select s.*, w.name, w.is_main, coalesce(c.qty, 0) incoming, coalesce(d.sold_28, 0) sold_28,
      naturecare_private.stock_days_left(s.available, d.units, d.orders, d.first_sale, today) days_left,
      -- What opening this warehouse's boxes would give of a sachet that has one.
      case when p.pack_of is not null then coalesce((select greatest(b.available, 0) * p.pack_size from naturecare_private.stock_positions b
        where b.warehouse_id = s.warehouse_id and b.product_id = p.pack_of), 0) else 0 end openable
    from naturecare_private.stock_positions s join public.warehouses w on w.id = s.warehouse_id join public.products p on p.id = s.product_id
    left join demand d on d.product_id = s.product_id and d.warehouse_id = s.warehouse_id
    left join coming c on c.product_id = s.product_id and c.warehouse_id = s.warehouse_id
    where p_warehouse is null or s.warehouse_id = p_warehouse
  ), positions as (
    select product_id, sum(available) available, sum(greatest(available, 0))::bigint free, sum(reserved) reserved, sum(openable) openable,
      count(*) filter (where state = 'out') out_in, count(*) filter (where state = 'low') low_in, min(days_left) nearest_days,
      jsonb_agg(jsonb_build_object('id', warehouse_id, 'available', available, 'reserved', reserved, 'state', state, 'incoming', incoming,
        'openable', openable, 'sold_28', sold_28, 'days_left', days_left) order by is_main desc, name, warehouse_id) warehouses
    from cells group by product_id
  ), matching as (
    select p.id product_id, p.name, left(p.id::text, 8) code, cat.name category, p.app_published published,
      case when c.product_id is null then 'none' when c.free = 0 then 'out' when c.out_in + c.low_in > 0 then 'low' else 'ok' end state,
      coalesce(c.available, 0) available, coalesce(c.reserved, 0) reserved, coalesce(a.qty, 0) incoming, coalesce(c.openable, 0) openable,
      coalesce(s.sold_7, 0) sold_7, coalesce(s.sold_28, 0) sold_28,
      naturecare_private.stock_days_left(coalesce(c.free, 0), s.units, s.orders, s.first_sale, today) days_left, c.nearest_days,
      case when coalesce(s.units, 0) = 0 and coalesce(s.sold_28, 0) = 0 then 'no_sales' when s.orders < 3 then 'few_orders' when today - s.first_sale < 14 then 'new' end days_reason,
      coalesce(c.out_in, 0) + coalesce(c.low_in, 0) short_in, coalesce(c.out_in, 0) out_in, coalesce(c.warehouses, '[]'::jsonb) warehouses
    from public.products p left join positions c on c.product_id = p.id left join sales s on s.product_id = p.id
    left join arriving a on a.product_id = p.id left join public.product_categories cat on cat.id = p.category_id
    where p.active and p.archived_at is null and (p_category is null or p.category_id = p_category)
      and (q = '' or p.name ~* rx or strpos(p.id::text, q) > 0)
  ), listed as (
    select m.*, row_number() over (order by
      case when p_sort = 'name' then name end, case when p_sort = 'sold' then sold_28 end desc nulls last,
      array_position(array['out', 'low', 'ok', 'none'], state), least(nearest_days, days_left) nulls last, sold_28 desc, available, name, product_id) rn
    from matching m where wanted in ('all', state) or (wanted = 'short' and state in ('out', 'low'))
  )
  select jsonb_build_object('today', today, 'threshold', naturecare_private.inventory_threshold(), 'total', (select count(*) from listed),
    'counts', (select jsonb_build_object('all', count(*), 'short', count(*) filter (where state in ('out', 'low')), 'out', count(*) filter (where state = 'out'),
      'low', count(*) filter (where state = 'low'), 'none', count(*) filter (where state = 'none'), 'ok', count(*) filter (where state = 'ok')) from matching),
    -- The names once: the rows' warehouses carry the id only.
    'warehouses', (select coalesce(jsonb_agg(jsonb_build_object('id', w.id, 'name', w.name, 'main', w.is_main) order by w.is_main desc, w.name, w.id), '[]'::jsonb)
      from public.warehouses w where p_warehouse is null or w.id = p_warehouse),
    'rows', coalesce((select jsonb_agg(to_jsonb(g) - 'rn' order by g.rn) from (select * from listed order by rn
      offset greatest(0, coalesce(p_offset, 0)) limit least(200, greatest(1, coalesce(p_limit, 50)))) g), '[]'::jsonb)) into result;
  return result;
end $$;
revoke all on function public.admin_stock_runout(uuid, text, uuid, text, text, integer, integer) from public, anon;
grant execute on function public.admin_stock_runout(uuid, text, uuid, text, text, integer, integer) to authenticated;
insert into naturecare_private.console_rpc_access(rpc, section, write_required) values ('admin_stock_runout', 'stock', false);
