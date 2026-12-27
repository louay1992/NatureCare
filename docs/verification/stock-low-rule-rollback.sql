-- The way back from supabase/migrations/20261231040000_stock_low_rule.sql: the home alert, the warehouse header and the
-- warehouse list as they were before it, without the run-out page. It changes functions only, never data. A screen that
-- calls admin_stock_runout must go first. The list is the one 20261231030000 leaves, so this runs before the way back of
-- that migration, never after it. 20261231045600_transfer_draft_days.sql reads the helpers dropped at the end, and Postgres
-- does not say so: its own way back, transfer-draft-days-rollback.sql, goes first, and this stops until it has.
do $$
begin
  if (select md5(prosrc) from pg_proc where oid = 'public.admin_low_stock_draft(uuid)'::regprocedure) <> 'af64da89341cbe397fe136a9c6eb7dcc' then
    raise exception 'admin_low_stock_draft still reads the low-stock rule: run docs/verification/transfer-draft-days-rollback.sql first';
  end if;
end $$;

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
  select count(*) n, string_agg(name, '، ' order by available) names into r from (
    select p.name, coalesce((select sum(s.qty) from public.stock s where s.product_id = p.id), 0)
      - coalesce((select sum(v.qty) from public.stock_reservations v where v.product_id = p.id), 0) available
    from public.products p where p.app_published and p.active and p.archived_at is null) x where available <= 3;
  if r.n > 0 then items := items || jsonb_build_object('id', 'low_stock', 'tone', 'red', 'count', r.n, 'names', r.names, 'route', 'stock'); end if;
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
  with reserved as (
    select warehouse_id, product_id, sum(qty) qty from public.stock_reservations group by warehouse_id, product_id
  ), holdings as (
    select s.warehouse_id, count(*) filter (where s.qty > 0) products,
      count(*) filter (where s.qty - coalesce(r.qty,0) <= naturecare_private.inventory_threshold()
        and p.active and p.archived_at is null) low
    from public.stock s join public.products p on p.id = s.product_id
    left join reserved r on r.warehouse_id = s.warehouse_id and r.product_id = s.product_id
    group by s.warehouse_id
  )
  select coalesce(jsonb_agg(jsonb_build_object('id',w.id,'name',w.name,'main',w.is_main,
    'province',coalesce(pr.name, nullif(array_to_string(w.governorates,'، '),''), w.governorate),'captains',c.names,
    'products',coalesce(h.products,0),'low',coalesce(h.low,0)) order by w.is_main desc, w.name,w.id),'[]'::jsonb)
  into result from public.warehouses w left join public.delivery_provinces pr on pr.id = w.province_id
  left join holdings h on h.warehouse_id = w.id
  left join lateral (select string_agg(c.name,'، ' order by c.name) names from public.captains c
    where c.warehouse_id = w.id and c.active) c on true;
  return result;
end $function$;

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
      m.created_at last_movement, p.archived_at is not null archived
    from public.products p left join public.stock s on s.product_id = p.id and s.warehouse_id = p_warehouse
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
    from filtered where p_state = 'all' or p_state = stock_state or (p_state = 'available' and available > 0)
  )
  select jsonb_build_object('total',(select count(*) from sorted),'rows',
    coalesce((select jsonb_agg(to_jsonb(pg) - 'rn' order by pg.rn)
      from (select * from sorted order by rn offset greatest(0,coalesce(p_offset,0)) limit limit_rows) pg),'[]'::jsonb))
  into result;
  return result;
end $function$;

drop function if exists public.admin_stock_runout(uuid, text, uuid, text, text, integer, integer);
drop function if exists naturecare_private.stock_demand(date, uuid);
drop function if exists naturecare_private.stock_days_left(bigint, bigint, bigint, date, date);
drop view if exists naturecare_private.stock_positions;
delete from naturecare_private.console_rpc_access where rpc = 'admin_stock_runout';
