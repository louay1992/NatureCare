-- Reads that slowed down with every order ever taken (load test of 23 December 2026, scripts/perf/users-load.cjs,
-- docs/perf/scale-review-2026-12.ar.md). The answers stay exactly the same; tests/scale-reads.test.cjs compares each one
-- with the rule it replaces.
--
-- * working_orders read every order of the company twice, because its first CTE is used twice and PostgreSQL then keeps a
--   full copy of it. It now asks for the open orders and for the newest closed ones, each through an index.
-- * admin_order_directory called the row-by-row filter function three times for every order in the table: over 8 seconds
--   at 150,000 orders, so the console's order list could not open. The filters are now written into the query, and only
--   the ones that need the function (team, supervisor, manager, deputy, marketer, duplicate, trusted) still call it, for
--   the orders that remain.
-- * order_marks asked who is calling once for every order: a CTE used once is folded into the query, so its five access
--   checks ran per row. It is now asked once per call.
-- * captain_balances read a captain's delivered orders once for each of its seven totals. It now reads them once.
-- * norm_phone (the key of orders_customer_phone_norm_idx, called for every row of the two above) keeps its plan. The
--   same text comes out, so the index stays valid.

-- ---------------------------------------------------------------- indexes for the orders lists
-- The first column of orders_captain_created and of orders_captain_tracking: a third copy only slows the writes. It goes
-- first: its lock is the stronger one, and taking it after the others could meet a captain's update half way.
drop index if exists public.idx_orders_captain_id;
-- A captain's newest closed orders, and everybody's open ones (a small index: closed orders leave it).
create index if not exists orders_captain_created on public.orders (captain_id, created_at desc, id desc);
create index if not exists orders_open on public.orders (captain_id, created_at desc)
  where status not in ('delivered', 'returned', 'cancelled');

create or replace function public.norm_phone(p text) returns text language plpgsql immutable set search_path = '' as $$
begin return (
  select case when d='' then '' when d like '00963%' then '0'||substr(d,6) when d like '963%' then '0'||substr(d,4)
    when length(d)=9 and d like '9%' then '0'||d else d end
  from (select regexp_replace(translate(coalesce(p,''),'٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹','01234567890123456789'),'\D','','g') d) x
); end $$;

create or replace function public.order_marks(p_orders uuid[]) returns table (order_id uuid, duplicate_nos bigint[], trusted_customer boolean)
language sql stable security definer set search_path = '' as $$
  with viewer as materialized (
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
$$;

-- ---------------------------------------------------------------- the working list of the captain and the console
-- The orders are chosen first, with or without a captain, so that each case has its own index. (One query for both needs
-- plan_cache_mode = force_custom_plan, which also plans every query of the functions it calls again, order by order: 0.9 s
-- instead of 0.3 s for 1,300 orders.)
create or replace function public.working_orders(p_history_limit integer default 300, p_captain uuid default null)
returns jsonb language plpgsql stable security invoker set search_path = 'public' as $$
declare v_ids uuid[]; v_closed integer := greatest(0,least(coalesce(p_history_limit,300),1000));
begin
 if p_captain is null then
  v_ids := array(select o.id from orders o where o.status not in ('delivered','returned','cancelled'))
   || array(select o.id from orders o where o.status in ('delivered','returned','cancelled')
     order by o.created_at desc,o.id desc limit v_closed);
 else
  v_ids := array(select o.id from orders o where o.captain_id=p_captain and o.status not in ('delivered','returned','cancelled'))
   || array(select o.id from orders o where o.captain_id=p_captain and o.status in ('delivered','returned','cancelled')
     order by o.created_at desc,o.id desc limit v_closed);
 end if;
 return (with marks as materialized (select * from public.order_marks(v_ids))
  select coalesce(jsonb_agg(to_jsonb(o)||jsonb_build_object('order_items',
    coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'product_id',i.product_id,'qty',i.qty,
     'unit_price',i.unit_price,'list_price',i.list_price,'products',jsonb_build_object('name',p.name,'pack_of',p.pack_of,'pack_size',p.pack_size),
     'offer',i.offer-'regular_admin_price'-'admin_price') order by i.id)
     from order_items i join products p on p.id=i.product_id where i.order_id=o.id),'[]'::jsonb),
    'duplicates',coalesce((select jsonb_agg(jsonb_build_object('order_no',n) order by n) from unnest(m.duplicate_nos) n),'[]'::jsonb),
    'trusted_customer',coalesce(m.trusted_customer,false))
    order by o.created_at desc,o.id desc),'[]'::jsonb)
  from orders o left join marks m on m.order_id=o.id where o.id=any(v_ids));
end $$;

-- ---------------------------------------------------------------- the captains' balances, one read of the orders
create or replace view public.captain_balances with (security_invoker = true) as
select c.id as captain_id, c.name,
  d.delivered_total,
  d.delivery_fees + p.wallet_fees + public.captain_reward_delivery_fees(c.id) + public.captain_exchange_net(c.id, true) as fees_total,
  d.delivered_count,
  p.settled as paid_total,
  d.delivered_total - p.everything + public.captain_peer_cash_net(c.id) + public.captain_invest_deposits_net(c.id)
    - public.captain_reward_delivery_fees(c.id) + public.captain_exchange_net(c.id, false) - public.captain_incentive_offsets(c.id)
    + public.captain_telecom_due(c.id) - public.captain_return_wages(c.id) as balance,
  d.sales_total, d.list_total, d.variance,
  public.captain_peer_cash_net(c.id) as peer_net,
  p.wallet_fees as wallet_fees_total,
  public.captain_invest_deposits_net(c.id) as invest_deposits_total,
  public.captain_shipping_balance(c.id) as shipping_balance
from public.captains c
  cross join lateral (
    select coalesce(sum(coalesce(o.owed_amount, o.items_total)), 0::numeric) as delivered_total,
      coalesce(sum(case when o.fulfillment_type = 'shipping' then 0::numeric else o.delivery_fee end)
        filter (where o.order_source <> 'personal_wallet'), 0::numeric) as delivery_fees,
      count(*) as delivered_count,
      coalesce(sum(o.items_total - o.wallet_refunded_total), 0::numeric) as sales_total,
      coalesce(sum(o.list_total - w.returned), 0::numeric) as list_total,
      coalesce(sum(o.items_total - o.wallet_refunded_total - o.list_total + w.returned), 0::numeric) as variance
    from public.orders o
      cross join lateral (select case when o.order_source = 'personal_wallet' then coalesce((
        select sum(i.wallet_returned_qty::numeric * i.list_price) from public.order_items i where i.order_id = o.id), 0::numeric)
        else 0::numeric end as returned) w
    where o.captain_id = c.id and o.status = 'delivered') d
  cross join lateral (
    select coalesce(sum(x.amount) filter (where x.kind = 'wallet_fee'), 0::numeric) as wallet_fees,
      coalesce(sum(x.amount) filter (where x.kind <> 'wallet_fee'), 0::numeric) as settled,
      coalesce(sum(x.amount), 0::numeric) as everything
    from public.captain_payments x where x.captain_id = c.id) p;

-- ---------------------------------------------------------------- the console's order directory and its export
-- The statuses filter of order_status_matches as a condition on «o». Only values of the known list reach the text, and
-- every value is written with %L.
create function naturecare_private.order_status_sql(p_statuses jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare v text[]; plain text[]; parts text[] := '{}';
begin
  if p_statuses is null or pg_catalog.jsonb_typeof(p_statuses) <> 'array' or pg_catalog.jsonb_array_length(p_statuses) = 0 then return 'true'; end if;
  v := array(select x from pg_catalog.jsonb_array_elements_text(p_statuses) x where x is not null);
  plain := array(select x from pg_catalog.unnest(v) x where x not in ('waiting', 'followup', 'pricing', 'moving', 'postponed', 'ended'));
  if 'followup' = any(v) then plain := plain || array['no_answer', 'closed', 'other']; end if;
  if 'ended' = any(v) then plain := plain || array['cancelled', 'returned', 'closed']; end if;
  if 'moving' = any(v) and 'postponed' = any(v) then plain := plain || array['new', 'assigned', 'in_delivery', 'no_answer', 'other']; end if;
  if pg_catalog.cardinality(plain) > 0 then parts := parts || pg_catalog.format('o.status = any(%L::text[])', plain); end if;
  if 'waiting' = any(v) then parts := parts || '(o.status = ''new'' and o.captain_id is null)'::text; end if;
  if 'pricing' = any(v) then
    parts := parts || 'exists (select 1 from public.price_requests r where r.order_id = o.id and r.status = ''pending'')'::text;
  end if;
  if ('moving' = any(v)) <> ('postponed' = any(v)) then
    parts := parts || pg_catalog.format('(o.status in (''new'', ''assigned'', ''in_delivery'', ''no_answer'', ''other'') and %s exists (
      select 1 from naturecare_private.order_followups u where u.order_id = o.id and u.status = ''open'' and u.kind = ''postpone''))',
      case when 'moving' = any(v) then 'not' else '' end);
  end if;
  if pg_catalog.cardinality(parts) = 0 then return 'false'; end if;
  return '(' || pg_catalog.array_to_string(parts, ' or ') || ')';
end $$;

-- The filters of order_matches as a condition on «o», the same rule for each key. check_order_filters runs before it.
-- A filter added to order_matches is added here too: the list would otherwise ignore it.
-- The keys that need another table's rules stay with order_matches, called only for the orders the rest lets through.
create function naturecare_private.order_filter_sql(f jsonb) returns text
language plpgsql stable set search_path = '' as $$
declare
  q text := naturecare_private.order_status_sql(f -> 'statuses');
  s text := nullif(pg_catalog.btrim(coalesce(f ->> 'search', '')), '');
  c text := nullif(pg_catalog.btrim(coalesce(f ->> 'channel', '')), '');
  pat text; k text; col text; rest jsonb;
begin
  if c is not null then
    if c not in ('customer', 'seller') then raise exception 'CHANNEL: unknown order channel %', c using errcode = '22023'; end if;
    q := q || pg_catalog.format(' and o.entry_channel = %L', c);
  end if;
  if s is not null then
    pat := naturecare_private.like_pattern(s);
    if s ~ '^[0-9]{1,18}$' then
      -- A number shorter than 4 digits is an order number; a longer one is an order number or part of a phone.
      q := q || case when pg_catalog.length(s) < 4 then pg_catalog.format(' and o.order_no = %L::bigint', s)
        else pg_catalog.format(' and (o.order_no = %L::bigint or o.customer_phone like %L)', s, pat) end;
    else
      q := q || pg_catalog.format(' and (lower(o.customer_name) like %1$L or o.customer_phone like %1$L or lower(coalesce(o.customer_address, '''')) like %1$L)', pat);
    end if;
  end if;
  -- Days are Damascus days.
  if nullif(f ->> 'from', '') is not null then q := q || pg_catalog.format(' and o.created_at >= (%L::date::timestamp at time zone ''Asia/Damascus'')', f ->> 'from'); end if;
  if nullif(f ->> 'to', '') is not null then q := q || pg_catalog.format(' and o.created_at < ((%L::date + 1)::timestamp at time zone ''Asia/Damascus'')', f ->> 'to'); end if;
  if nullif(f ->> 'delivered_from', '') is not null then q := q || pg_catalog.format(' and o.delivered_at >= (%L::date::timestamp at time zone ''Asia/Damascus'')', f ->> 'delivered_from'); end if;
  if nullif(f ->> 'delivered_to', '') is not null then q := q || pg_catalog.format(' and o.delivered_at < ((%L::date + 1)::timestamp at time zone ''Asia/Damascus'')', f ->> 'delivered_to'); end if;
  q := q || case f ->> 'source' when 'marketer_app' then ' and o.order_source = ''marketer_app''' when 'personal_wallet' then ' and o.order_source = ''personal_wallet'''
    when 'direct' then ' and o.order_source not in (''marketer_app'', ''personal_wallet'')' else '' end;
  for k, col in select * from (values ('province', 'province_id'), ('area', 'area_id'), ('member', 'membership_id')) x(a, b) loop
    if nullif(f ->> k, '') is not null then q := q || pg_catalog.format(' and o.%I = %L::uuid', col, f ->> k); end if;
  end loop;
  for k in select * from pg_catalog.unnest(array['payment_method', 'payment_status', 'delivery_mode', 'cancelled_by']) loop
    if nullif(f ->> k, '') is not null then q := q || pg_catalog.format(' and o.%I = %L', k, f ->> k); end if;
  end loop;
  if f ->> 'captain' = 'none' then q := q || ' and o.captain_id is null';
  elsif nullif(f ->> 'captain', '') is not null then q := q || pg_catalog.format(' and o.captain_id = %L::uuid', f ->> 'captain'); end if;
  if nullif(f ->> 'warehouse', '') is not null then
    q := q || pg_catalog.format(' and coalesce(o.fulfillment_warehouse_id, (select w.warehouse_id from public.captains w where w.id = o.captain_id)) = %L::uuid', f ->> 'warehouse');
  end if;
  if nullif(f ->> 'product', '') is not null then
    q := q || pg_catalog.format(' and exists (select 1 from public.order_items i where i.order_id = o.id and i.product_id = %L::uuid)', f ->> 'product');
  end if;
  if nullif(f ->> 'min_total', '') is not null then q := q || pg_catalog.format(' and o.total >= %L::numeric', f ->> 'min_total'); end if;
  if nullif(f ->> 'max_total', '') is not null then q := q || pg_catalog.format(' and o.total <= %L::numeric', f ->> 'max_total'); end if;
  q := q || case f ->> 'note' when 'admin' then ' and btrim(coalesce(o.note, '''')) <> ''''' when 'captain' then ' and btrim(coalesce(o.captain_note, '''')) <> '''''
    when 'any' then ' and (btrim(coalesce(o.note, '''')) <> '''' or btrim(coalesce(o.captain_note, '''')) <> '''')'
    when 'none' then ' and btrim(coalesce(o.note, '''')) = '''' and btrim(coalesce(o.captain_note, '''')) = ''''' else '' end;
  if coalesce((f ->> 'stale')::boolean, false) then
    q := q || ' and o.status not in (''delivered'', ''cancelled'', ''returned'') and coalesce(o.status_at, o.created_at) < now() - interval ''24 hours''';
  end if;
  -- A repeated order is an open one: the closed ones need no look.
  if f ->> 'duplicate' = 'true' then q := q || ' and o.status not in (''delivered'', ''cancelled'', ''returned'')'; end if;
  select pg_catalog.jsonb_object_agg(x.key, x.value) into rest from pg_catalog.jsonb_each(f) x
    where (x.key in ('team', 'supervisor', 'manager', 'deputy', 'marketer') and nullif(f ->> x.key, '') is not null)
      or (x.key in ('duplicate', 'trusted') and f ->> x.key = 'true');
  if rest ?| array['team', 'supervisor', 'manager', 'deputy', 'marketer'] then
    -- The sellers' orders come through the members the filter names; a wallet order is judged by order_matches alone.
    q := q || ' and (o.order_source = ''personal_wallet'' or o.membership_id in (select m.id from public.marketer_memberships m join public.sales_teams t on t.id = m.team_id where true'
      || case when rest ? 'team' then pg_catalog.format(' and (t.team_no::text = %1$L or lower(t.join_code) = lower(%1$L))', pg_catalog.btrim(f ->> 'team')) else '' end
      || case when rest ? 'supervisor' then pg_catalog.format(' and t.supervisor_auth_id = %L::uuid', f ->> 'supervisor') else '' end
      || case when rest ? 'manager' then pg_catalog.format(' and t.manager_id = %L::uuid', f ->> 'manager') else '' end
      || case when rest ? 'deputy' then pg_catalog.format(' and t.deputy_id = %L::uuid', f ->> 'deputy') else '' end
      || case when rest ? 'marketer' then pg_catalog.format(' and (lower(m.name) like %1$L or m.phone like %1$L)', naturecare_private.like_pattern(f ->> 'marketer')) else '' end || '))';
  end if;
  if rest is not null then q := q || pg_catalog.format(' and naturecare_private.order_matches(o, %L::jsonb)', rest); end if;
  return q;
end $$;
revoke all on function naturecare_private.order_status_sql(jsonb), naturecare_private.order_filter_sql(jsonb) from public, anon, authenticated;

create or replace function public.admin_order_directory(p_filters jsonb default '{}'::jsonb, p_limit integer default 50, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'::jsonb); facets jsonb; total bigint; amount numeric; rows jsonb;
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 100); off integer := greatest(coalesce(p_offset, 0), 0);
  sort text := coalesce(nullif(f ->> 'sort', ''), 'newest'); arrange text;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  perform naturecare_private.check_order_filters(f);
  -- One pass for the status counts (every filter except the statuses), the matching total and its amount.
  execute pg_catalog.format($q$select jsonb_build_object(
      'all', count(*), 'new', count(*) filter (where o.status = 'new'), 'waiting', count(*) filter (where o.status = 'new' and o.captain_id is null),
      'assigned', count(*) filter (where o.status = 'assigned'), 'in_delivery', count(*) filter (where o.status = 'in_delivery'),
      'followup', count(*) filter (where o.status in ('no_answer', 'closed', 'other')), 'no_answer', count(*) filter (where o.status = 'no_answer'),
      'closed', count(*) filter (where o.status = 'closed'), 'other', count(*) filter (where o.status = 'other'),
      'delivered', count(*) filter (where o.status = 'delivered'), 'cancelled', count(*) filter (where o.status = 'cancelled'),
      'returned', count(*) filter (where o.status = 'returned'),
      'pricing', count(*) filter (where exists (select 1 from public.price_requests r where r.order_id = o.id and r.status = 'pending')),
      'stale', count(*) filter (where o.status not in ('delivered', 'cancelled', 'returned') and coalesce(o.status_at, o.created_at) < now() - interval '24 hours')),
    count(*) filter (where %1$s), coalesce(sum(o.total) filter (where %1$s), 0)
    from public.orders o where %2$s$q$, naturecare_private.order_status_sql(f -> 'statuses'), naturecare_private.order_filter_sql(f - 'statuses'))
  into facets, total, amount;
  arrange := case sort when 'oldest' then 'o.created_at asc, o.id desc' when 'total_desc' then 'o.total desc, o.created_at desc, o.id desc'
    when 'total_asc' then 'o.total asc, o.created_at desc, o.id desc' when 'updated' then 'coalesce(o.status_at, o.created_at) desc, o.created_at desc, o.id desc'
    else 'o.created_at desc, o.id desc' end;
  -- The page first, then the full rows of those orders only.
  execute pg_catalog.format($q$select coalesce(jsonb_agg(naturecare_private.order_row(x.r) order by x.n), '[]'::jsonb) from (
      select o r, row_number() over (order by %2$s) n from public.orders o
      where o.id in (select o.id from public.orders o where %1$s order by %2$s limit %3$s offset %4$s)) x$q$,
    naturecare_private.order_filter_sql(f), arrange, lim, off) into rows;
  return jsonb_build_object('total', total, 'amount', amount, 'offset', off, 'limit', lim, 'rows', rows, 'facets', facets);
end $$;

create or replace function naturecare_private.admin_order_export_before_team_deputy(p_filters jsonb default '{}'::jsonb, p_limit integer default 5000)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'::jsonb) - 'sort'; lim integer := least(greatest(coalesce(p_limit, 5000), 1), 10000); total bigint;
  cond text; chosen uuid[];
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  perform naturecare_private.check_order_filters(f);
  cond := naturecare_private.order_filter_sql(f);
  execute pg_catalog.format('select count(*) from public.orders o where %s', cond) into total;
  execute pg_catalog.format('select array(select o.id from public.orders o where %s order by o.created_at desc, o.id desc limit %s)', cond, lim) into chosen;
  return (with picked as (select o r from public.orders o where o.id = any(chosen))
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

