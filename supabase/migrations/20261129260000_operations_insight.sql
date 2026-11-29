-- Operations insight for the console:
--  * admin_order_trace: the impact of every action on one order in one timeline: statuses and notes (who, when),
--    stock reserved and moved (warehouse, product, quantity), profit shares credited or reversed (person, amount),
--    price requests, and the captain's collection position, which is separate from delivery.
--  * admin_attention: what needs the administration now, each with a count or an amount, the oldest age, and
--    the filtered view that holds those records.
--  * admin_search: one search across orders, products, people and teams, from the server.
--  * admin_audit: the audit log filtered and paged on the server, with the changed fields of each update.

create function public.admin_order_trace(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  select * into o from public.orders where id = p_order;
  if not found then raise exception 'الطلب غير موجود'; end if;
  return jsonb_build_object(
    'entries', coalesce((select jsonb_agg(x order by x->>'at', x->>'seq') from (
      select jsonb_build_object('at', e.created_at, 'seq', 1, 'type', 'status', 'status', e.status, 'note', e.note, 'by', e.by_email) x
        from public.order_events e where e.order_id = o.id
      union all
      select jsonb_build_object('at', m.created_at, 'seq', 2, 'type', 'stock', 'kind', m.kind, 'qty', m.qty, 'note', m.note, 'by', m.created_by,
        'warehouse', (select name from public.warehouses where id = m.warehouse_id), 'product', (select name from public.products where id = m.product_id))
        from public.stock_movements m where m.order_id = o.id
      union all
      select jsonb_build_object('at', l.created_at, 'seq', 3, 'type', 'ledger', 'kind', l.kind, 'role', l.role, 'amount', l.amount,
        'person', naturecare_private.person_name(l.user_id), 'note', l.reason)
        from naturecare_private.ledger_entries l where l.order_id = o.id
      union all
      select jsonb_build_object('at', r.created_at, 'seq', 4, 'type', 'price', 'status', 'requested', 'old_total', r.old_total, 'new_total', r.new_total, 'note', r.reason)
        from public.price_requests r where r.order_id = o.id
      union all
      select jsonb_build_object('at', r.decided_at, 'seq', 5, 'type', 'price', 'status', r.status, 'old_total', r.old_total, 'new_total', r.new_total, 'note', r.admin_note)
        from public.price_requests r where r.order_id = o.id and r.decided_at is not null) y), '[]'::jsonb),
    'reserved', coalesce((select jsonb_agg(jsonb_build_object('warehouse', (select name from public.warehouses where id = r.warehouse_id),
        'product', (select name from public.products where id = r.product_id), 'qty', r.qty, 'at', r.created_at) order by r.created_at)
      from public.stock_reservations r where r.order_id = o.id), '[]'::jsonb),
    'collection', jsonb_build_object('captain', (select name from public.captains where id = o.captain_id),
      'counted', o.status = 'delivered', 'owed', case when o.status = 'delivered' then coalesce(o.owed_amount, o.total - coalesce(o.delivery_fee, 0)) end,
      'captain_due', (select b.balance from public.captain_balances b where b.captain_id = o.captain_id),
      'last_payment_at', (select max(p.created_at) from public.captain_payments p where p.captain_id = o.captain_id)));
end $$;

create function public.admin_attention() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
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
end $$;

create function public.admin_search(p_query text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare q text := btrim(coalesce(p_query, '')); pat text; num bigint;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if length(q) < 2 and q !~ '^[0-9]+$' then return jsonb_build_object('orders', '[]'::jsonb, 'products', '[]'::jsonb, 'people', '[]'::jsonb, 'teams', '[]'::jsonb); end if;
  pat := naturecare_private.like_pattern(q);
  num := case when q ~ '^[0-9]{1,18}$' then q::bigint end;
  return jsonb_build_object(
    'orders', coalesce((select jsonb_agg(x) from (select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'customer', o.customer_name, 'phone', o.customer_phone, 'status', o.status, 'total', o.total) x
      from public.orders o where o.order_no = num or (length(q) >= 4 and o.customer_phone like pat) or lower(o.customer_name) like pat
      order by (o.order_no = num) desc nulls last, o.created_at desc limit 6) y), '[]'::jsonb),
    'products', coalesce((select jsonb_agg(x) from (select jsonb_build_object('id', p.id, 'name', p.name, 'status', naturecare_private.product_status(p)) x
      from public.products p where lower(p.name) like pat or exists (select 1 from unnest(p.tags) t where lower(t) like pat) order by p.name limit 6) y), '[]'::jsonb),
    'people', coalesce((select jsonb_agg(x) from (
      select jsonb_build_object('role', 'captain', 'id', c.id, 'name', c.name, 'phone', c.phone) x, c.name n from public.captains c where lower(c.name) like pat or coalesce(c.phone, '') like pat
      union all
      select jsonb_build_object('role', 'marketer', 'id', m.id, 'name', m.name, 'phone', m.phone), m.name from public.marketer_memberships m where lower(m.name) like pat or m.phone like pat
      union all
      select jsonb_build_object('role', a.role, 'id', a.user_id, 'name', a.name, 'phone', a.phone), a.name from naturecare_private.staff_accounts a
        where a.role in ('supervisor', 'manager', 'deputy') and (lower(a.name) like pat or a.phone like pat)
      order by 2 limit 8) y), '[]'::jsonb),
    'teams', coalesce((select jsonb_agg(x) from (select jsonb_build_object('id', t.id, 'team_no', t.team_no, 'name', t.name, 'code', t.join_code) x
      from public.sales_teams t where t.team_no = num or lower(t.name) like pat or lower(t.join_code) like pat order by t.team_no limit 5) y), '[]'::jsonb));
end $$;

-- The audit log, filtered and paged on the server: kind, action, actor or record name, dates. Each row names the
-- record, the actor and, for an update, the fields that changed.
create function public.admin_audit(p_filters jsonb default '{}'::jsonb, p_limit integer default 50, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'::jsonb); pat text := naturecare_private.like_pattern(f ->> 'search');
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 100); off integer := greatest(coalesce(p_offset, 0), 0); total bigint; rows jsonb;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if nullif(f ->> 'from', '') is not null and f ->> 'from' !~ '^\d{4}-\d{2}-\d{2}$' or nullif(f ->> 'to', '') is not null and f ->> 'to' !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'تاريخ غير صالح'; end if;
  with named as (
    select a.*, coalesce(a.after_data ->> 'name', a.before_data ->> 'name', a.after_data ->> 'customer_name', '') entity_name,
      coalesce((select coalesce(nullif(ad.name, ''), ad.email) from public.admins ad where ad.auth_user_id = a.actor_id),
        case when a.actor_id is null then 'النظام' else naturecare_private.person_name(a.actor_id) end) actor_name
    from public.commerce_audit_log a
    where (nullif(f ->> 'kind', '') is null or a.entity_kind = f ->> 'kind')
      and (nullif(f ->> 'action', '') is null or a.action = f ->> 'action')
      and (nullif(f ->> 'from', '') is null or (a.created_at at time zone 'Asia/Damascus')::date >= (f ->> 'from')::date)
      and (nullif(f ->> 'to', '') is null or (a.created_at at time zone 'Asia/Damascus')::date <= (f ->> 'to')::date)),
  matched as (select * from named n where pat is null or lower(n.entity_name) like pat or lower(n.actor_name) like pat)
  select (select count(*) from matched),
    coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'kind', m.entity_kind, 'action', m.action, 'at', m.created_at, 'name', m.entity_name, 'actor', m.actor_name,
      'fields', case when m.action = 'UPDATE' then (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(m.after_data) k
        where k not in ('updated_at', 'status_at') and m.before_data -> k is distinct from m.after_data -> k) else '[]'::jsonb end) order by m.created_at desc, m.id desc)
      from (select * from matched order by created_at desc, id desc limit lim offset off) m), '[]'::jsonb)
  into total, rows;
  return jsonb_build_object('total', total, 'offset', off, 'limit', lim, 'rows', rows,
    'kinds', coalesce((select jsonb_agg(k order by k) from (select distinct entity_kind k from public.commerce_audit_log) x), '[]'::jsonb));
end $$;

revoke all on function public.admin_order_trace(uuid), public.admin_attention(), public.admin_search(text), public.admin_audit(jsonb, integer, integer) from public, anon;
grant execute on function public.admin_order_trace(uuid), public.admin_attention(), public.admin_search(text), public.admin_audit(jsonb, integer, integer) to authenticated;
