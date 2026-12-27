-- The heading of a column sorts its list, both ways (console finding 66).
--
-- Why: the console reads its long lists page by page, so only the server can sort them. The orders had five sorts and none
-- for most of their columns; the teams, the people, the transfers and the invoices had one order and no other.
--
-- What: a sort is «<column>_asc» or «<column>_desc». The empty values come last both ways, and rows that are equal keep one
-- stable order, so no row is skipped or repeated between two pages. A list asked without a sort comes exactly as before.
--   admin_order_directory (the key «sort» of its filters): number, customer, area, captain, status (the order of the work,
--     not of the alphabet), total, updated. The date keeps its names newest and oldest; every name of before still works.
--   admin_team_directory (the key «sort» of its filters): number, name, marketers, supervisor, pending.
--   admin_user_directory (p_sort): name and every column of the table of that role: the captains by warehouse, province,
--     areas, due, delivered, status; the marketers by team, supervisor, province, status, balance, held; the leaders by
--     teams, marketers, province, status, balance, held.
--   stock_transfer_page (p_sort): number, source, destination, captain, status, remaining, differences, updated.
--   inventory_invoice_page (p_sort): number, warehouse, sender, received, lines, status, created.
-- The last three gain an argument with a default, so they are made again under the same names; the captain's app, which
-- reads two of them, sends the same calls and gets the same rows. The page is chosen first and its rows are filled after, as
-- before. The names of the columns are turned into SQL only by list_order, from the lists written here.
-- No index is added: the sorts of the orders read the rows the count of the page reads already (measured on 50,000).
-- The products are whole in the browser and need nothing here. admin_inventory_page is left as it is, because
-- 20261230040000 (package 6) writes it again.
--
-- To go back: create again the last definitions before this file of admin_user_directory,
-- admin_user_directory_before_team_count (20261230030000 and before), stock_transfer_page, inventory_invoice_page,
-- admin_order_directory, admin_team_directory and check_order_filters_before_payment, after
--   drop function public.admin_user_directory(text, text, integer, integer, text), public.stock_transfer_page(uuid, text, integer, text),
--     public.inventory_invoice_page(uuid, text, text, integer, text),
--     naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer, text);
-- with their grants to authenticated, and then: drop function naturecare_private.list_order(text, jsonb);
-- Nothing is stored.

-- «name_desc» with {"name": "<SQL of the column>"} gives the words of ORDER BY; null when no sort is asked.
create function naturecare_private.list_order(p_sort text, p_columns jsonb) returns text
language plpgsql immutable set search_path = '' as $$
declare part text[] := regexp_match(p_sort, '^([a-z]+)_(asc|desc)$');
begin
  if coalesce(p_sort, '') = '' then return null; end if;
  if part is null or not p_columns ? part[1] then raise exception 'ترتيب غير معروف'; end if;
  return (p_columns ->> part[1]) || ' ' || part[2] || ' nulls last';
end $$;
revoke all on function naturecare_private.list_order(text, jsonb) from public, anon, authenticated;

-- The orders.
do $migration$
declare src text := pg_get_functiondef('naturecare_private.check_order_filters_before_payment(jsonb)'::regprocedure);
  old text := $q$not in ('newest', 'oldest', 'total_desc', 'total_asc', 'updated') then$q$;
  new text := $q$not in ('newest', 'oldest', 'updated')
    and f ->> 'sort' !~ '^(number|customer|area|captain|status|total|updated)_(asc|desc)$' then$q$;
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of check_order_filters_before_payment'; end if;
  execute replace(src, old, new);
end $migration$;

do $migration$
declare src text := pg_get_functiondef('public.admin_order_directory(jsonb,integer,integer)'::regprocedure);
  old text[] := array[
    $q$ arrange text;
begin$q$,
    $q$ when 'total_desc' then 'o.total desc, o.created_at desc, o.id desc'
    when 'total_asc' then 'o.total asc, o.created_at desc, o.id desc' when 'updated' then$q$,
    $q$    else 'o.created_at desc, o.id desc' end;$q$,
    $q$n from public.orders o
      where o.id in (select o.id from public.orders o where$q$,
    $q$order_filter_sql(f), arrange, lim, off) into rows;$q$];
  new text[] := array[
    $q$ arrange text; joined text := '';
begin$q$,
    $q$ when 'updated' then$q$,
    $q$    when 'newest' then 'o.created_at desc, o.id desc'
    else naturecare_private.list_order(sort, '{"number": "o.order_no", "customer": "o.customer_name", "area": "sorted.word", "captain": "sorted.word",
        "status": "array_position(array[''new'', ''assigned'', ''in_delivery'', ''no_answer'', ''closed'', ''other'', ''delivered'', ''returned'', ''cancelled''], o.status)",
        "total": "o.total", "updated": "coalesce(o.status_at, o.created_at)"}') || ', o.created_at desc, o.id desc' end;
  -- One column of the other table under a name of its own, so that no word of the filters can mean it.
  if sort like 'captain%' then joined := ' left join (select c.id sorted_id, c.name word from public.captains c) sorted on sorted.sorted_id = o.captain_id';
  elsif sort like 'area%' then joined := ' left join (select a.id sorted_id, a.name word from public.delivery_areas a) sorted on sorted.sorted_id = o.area_id'; end if;$q$,
    $q$n from public.orders o%5$s
      where o.id in (select o.id from public.orders o%5$s where$q$,
    $q$order_filter_sql(f), arrange, lim, off, joined) into rows;$q$];
begin
  for i in 1..5 loop
    if length(src) - length(replace(src, old[i], '')) <> length(old[i]) then raise exception 'unexpected definition of admin_order_directory (%)', i; end if;
    src := replace(src, old[i], new[i]);
  end loop;
  execute src;
end $migration$;

-- The teams.
do $migration$
declare src text := pg_get_functiondef('public.admin_team_directory(jsonb,integer,integer)'::regprocedure);
  old text[] := array[
    $q$ total bigint; rows jsonb; v text;
begin$q$,
    $q$  if st not in ('all', 'active', 'inactive', 'full', 'near') then raise exception 'حالة غير معروفة'; end if;$q$,
    $q$  )
  select (select count(*) from picked), coalesce((select jsonb_agg(r order by r.team_no) from (
    select p.id,$q$,
    $q$ near
    from picked p order by p.team_no limit lim offset off) r), '[]'::jsonb)$q$];
  new text[] := array[
    $q$ total bigint; rows jsonb; v text; col text; down boolean;
begin$q$,
    $q$  if st not in ('all', 'active', 'inactive', 'full', 'near') then raise exception 'حالة غير معروفة'; end if;
  perform naturecare_private.list_order(f ->> 'sort', '{"number": "", "name": "", "marketers": "", "supervisor": "", "pending": ""}');
  col := split_part(f ->> 'sort', '_', 1); down := f ->> 'sort' like '%desc';$q$,
    $q$  ), keyed as (
    select p.*, case col when 'number' then p.team_no when 'marketers' then p.approved
        when 'pending' then (select count(*) from public.marketer_memberships m where m.team_id = p.id and m.status = 'pending') end amount,
      case col when 'name' then p.name when 'supervisor' then case when p.supervisor_auth_id is not null then naturecare_private.person_name(p.supervisor_auth_id) end end word
    from picked p
  ), placed as (
    select k.*, row_number() over (order by case when not down then k.amount end, case when down then k.amount end desc nulls last,
      case when not down then k.word end, case when down then k.word end desc nulls last, k.team_no) place from keyed k
  )
  select (select count(*) from picked), coalesce((select jsonb_agg(to_jsonb(r) - 'place' order by r.place) from (
    select p.place, p.id,$q$,
    $q$ near
    from placed p order by p.place limit lim offset off) r), '[]'::jsonb)$q$];
begin
  for i in 1..4 loop
    if length(src) - length(replace(src, old[i], '')) <> length(old[i]) then raise exception 'unexpected definition of admin_team_directory (%)', i; end if;
    src := replace(src, old[i], new[i]);
  end loop;
  execute src;
end $migration$;

-- The people: the rows of the page are chosen in their order, then filled as before.
drop function public.admin_user_directory(text, text, integer, integer);
drop function naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer);
create function naturecare_private.admin_user_directory_before_team_count(p_role text, p_search text, p_limit integer, p_offset integer, p_sort text)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare pat text := naturecare_private.search_text(p_search); ph text[] := naturecare_private.search_phones(p_search);
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 100); off integer := greatest(coalesce(p_offset, 0), 0);
  total bigint; rows jsonb; arrange text; page uuid[];
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if p_role not in ('captain', 'marketer', 'supervisor', 'manager', 'deputy') then raise exception 'نوع المستخدم غير معروف'; end if;
  if p_role = 'captain' then
    arrange := coalesce(naturecare_private.list_order(p_sort, '{"name": "c.name", "warehouse": "w.name", "province": "coalesce(p.name, w.governorate)",
      "areas": "(select count(*) from public.delivery_areas a where a.captain_id = c.id and a.active)",
      "due": "(select coalesce(sum(b.balance), 0) from public.captain_balances b where b.captain_id = c.id)",
      "delivered": "(select coalesce(sum(b.delivered_count), 0) from public.captain_balances b where b.captain_id = c.id)",
      "status": "case when not c.active then 2 when c.auth_user_id is null then 1 else 0 end"}') || ', ', '') || 'c.name, c.id';
    select count(*) into total from public.captains c
    where pat is null or c.name ~* pat or c.phone like any (ph) or c.email ~* pat or c.email like any (ph);
    execute format($q$select array(select c.id from public.captains c left join public.warehouses w on w.id = c.warehouse_id
      left join public.delivery_provinces p on p.id = w.province_id
      where $1 is null or c.name ~* $1 or c.phone like any ($2) or c.email ~* $1 or c.email like any ($2) order by %s limit $3 offset $4)$q$, arrange)
      into page using pat, ph, lim, off;
    select coalesce(jsonb_agg(to_jsonb(r) - 'place' order by r.place), '[]'::jsonb) into rows from (
      select x.place, c.id, c.auth_user_id user_id, c.name,
        coalesce(c.phone, case when c.email ~ '^09[0-9]{8}@' then split_part(c.email, '@', 1) end) phone,
        c.active, c.auth_user_id is not null linked, w.name warehouse, coalesce(p.name, w.governorate) province,
        (select count(*) from public.delivery_areas a where a.captain_id = c.id and a.active) areas,
        (select coalesce(sum(b.balance), 0) from public.captain_balances b where b.captain_id = c.id) due,
        (select coalesce(sum(b.delivered_count), 0) from public.captain_balances b where b.captain_id = c.id) delivered,
        null::numeric collections
      from unnest(page) with ordinality x(id, place) join public.captains c on c.id = x.id left join public.warehouses w on w.id = c.warehouse_id
      left join public.delivery_provinces p on p.id = w.province_id) r;
  elsif p_role = 'marketer' then
    arrange := coalesce(naturecare_private.list_order(p_sort, '{"name": "m.name", "team": "t.name",
      "supervisor": "case when t.supervisor_auth_id is not null then naturecare_private.person_name(t.supervisor_auth_id) end", "province": "p.name",
      "status": "array_position(array[''approved'', ''pending'', ''no_team'', ''rejected'', ''suspended''], m.status)",
      "balance": "case when m.user_id is null then 0 else naturecare_private.ledger_balance(m.user_id) end",
      "held": "case when m.user_id is null then 0 else naturecare_private.held_amount(m.user_id) end"}') || ', ', '') || 'm.name, m.id';
    select count(*) into total from naturecare_private.marketer_rows() m left join public.sales_teams t on t.id = m.team_id
    where pat is null or m.name ~* pat or m.phone like any (ph) or t.name ~* pat or t.join_code ~* pat;
    execute format($q$select array(select m.id from naturecare_private.marketer_rows() m left join public.sales_teams t on t.id = m.team_id
      left join public.delivery_provinces p on p.id = m.province_id
      where $1 is null or m.name ~* $1 or m.phone like any ($2) or t.name ~* $1 or t.join_code ~* $1 order by %s limit $3 offset $4)$q$, arrange)
      into page using pat, ph, lim, off;
    select coalesce(jsonb_agg(to_jsonb(r) - 'place' order by r.place), '[]'::jsonb) into rows from (
      select x.place, m.id, m.user_id, m.name, m.phone, m.status, m.requested_at, t.id team_id, t.name team, t.join_code team_code,
        case when t.supervisor_auth_id is null then null else naturecare_private.person_name(t.supervisor_auth_id) end supervisor, p.name province,
        case when m.user_id is null then 0 else naturecare_private.ledger_balance(m.user_id) end balance,
        case when m.user_id is null then 0 else naturecare_private.held_amount(m.user_id) end held
      from unnest(page) with ordinality x(id, place) join naturecare_private.marketer_rows() m on m.id = x.id
      left join public.sales_teams t on t.id = m.team_id left join public.delivery_provinces p on p.id = m.province_id) r;
  else
    arrange := coalesce(naturecare_private.list_order(p_sort, '{"name": "l.name", "province": "p.name",
      "teams": "(select count(*) from naturecare_private.leader_teams(l.id, $5) t where t.active)",
      "marketers": "(select count(*) from public.marketer_memberships m where m.status = ''approved'' and m.team_id in (select t.id from naturecare_private.leader_teams(l.id, $5) t))",
      "status": "exists (select 1 from auth.users u where u.id = l.id and u.banned_until > now())",
      "balance": "naturecare_private.ledger_balance(l.id)", "held": "naturecare_private.held_amount(l.id)"}') || ', ', '') || 'l.name, l.id';
    select count(*) into total from naturecare_private.leader_ids(p_role) l
    where pat is null or naturecare_private.person_name(l.id) ~* pat or naturecare_private.login_phone(l.id) like any (ph);
    execute format($q$select array(select l.id from (select x.id, naturecare_private.person_name(x.id) name, naturecare_private.login_phone(x.id) phone
          from naturecare_private.leader_ids($5) x) l
      left join naturecare_private.staff_accounts a on a.user_id = l.id left join public.delivery_provinces p on p.id = a.province_id
      where $1 is null or l.name ~* $1 or l.phone like any ($2) order by %s limit $3 offset $4)$q$, arrange)
      into page using pat, ph, lim, off, p_role;
    select coalesce(jsonb_agg(to_jsonb(r) - 'place' order by r.place), '[]'::jsonb) into rows from (
      select l.place, l.id, l.id user_id, l.name, l.phone, p.name province,
        (select string_agg(t.name || ' · ' || t.join_code, '، ' order by t.name) from naturecare_private.leader_teams(l.id, p_role) t) teams,
        (select count(*) from public.marketer_memberships m where m.status = 'approved'
           and m.team_id in (select t.id from naturecare_private.leader_teams(l.id, p_role) t)) marketers,
        naturecare_private.ledger_balance(l.id) balance, naturecare_private.held_amount(l.id) held,
        exists (select 1 from auth.users u where u.id = l.id and u.banned_until > now()) suspended
      from (select x.id, x.place, naturecare_private.person_name(x.id) name, naturecare_private.login_phone(x.id) phone
            from unnest(page) with ordinality x(id, place)) l
      left join naturecare_private.staff_accounts a on a.user_id = l.id
      left join public.delivery_provinces p on p.id = a.province_id) r;
  end if;
  return jsonb_build_object('role', p_role, 'total', total, 'offset', off, 'limit', lim, 'rows', rows,
    'counts', jsonb_build_object(
      'captain', (select count(*) from public.captains),
      'marketer', (select count(*) from naturecare_private.marketer_rows()),
      'supervisor', (select count(*) from naturecare_private.leader_ids('supervisor')),
      'manager', (select count(*) from naturecare_private.leader_ids('manager')),
      'deputy', (select count(*) from naturecare_private.leader_ids('deputy'))));
end $$;

create function public.admin_user_directory(p_role text, p_search text default null, p_limit integer default 50, p_offset integer default 0, p_sort text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare base jsonb := naturecare_private.admin_user_directory_before_team_count(p_role, p_search, p_limit, p_offset, p_sort);
begin
  if p_role not in ('supervisor', 'manager', 'deputy') then return base; end if;
  return jsonb_set(base, '{rows}', coalesce((select jsonb_agg(x.r || jsonb_build_object('team_count',
      (select count(*) from naturecare_private.leader_teams((x.r ->> 'id')::uuid, p_role) t where t.active)) order by x.o)
    from jsonb_array_elements(base -> 'rows') with ordinality x(r, o)), '[]'::jsonb));
end $$;

-- The transfers and the invoices, which the captain's app reads too.
drop function public.stock_transfer_page(uuid, text, integer);
create function public.stock_transfer_page(p_warehouse uuid default null, p_status text default 'all', p_offset integer default 0, p_sort text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare admin boolean := public.is_admin(); captain uuid := public.my_captain_id(); warehouse uuid := public.my_warehouse_id(); arrange text; result jsonb;
begin
  if not admin and (captain is null or warehouse is null) then raise exception 'غير مسموح'; end if;
  arrange := coalesce(naturecare_private.list_order(p_sort, '{"number": "m.transfer_no", "source": "m.source_name", "destination": "m.destination_name",
    "captain": "m.captain_name", "status": "array_position(array[''draft'', ''ready'', ''in_transit'', ''partial'', ''completed'', ''cancelled''], m.status)",
    "remaining": "(select coalesce(sum(i.remaining), 0) from public.stock_transfer_items i where i.transfer_id = m.id)",
    "differences": "(select coalesce(sum(i.damaged::bigint + i.missing + i.excess), 0) from public.stock_transfer_items i where i.transfer_id = m.id)",
    "updated": "m.updated_at"}') || ', ', '') || 'm.updated_at desc, m.id desc';
  execute format($q$with matching as (
    select t.id,t.transfer_no,t.source_name,t.destination_name,t.captain_name,t.status,t.shipping_reference,
      t.dispatched_by,t.last_received_by,t.updated_at
    from public.stock_transfers t
    where ($1 or (t.captain_id = $2 and t.destination_id = $3 and t.dispatched_at is not null))
      and ($4 is null or $4 in (t.source_id,t.destination_id))
      and ($5 = 'all' or $5 = t.status)
  ), page as (
    select m.*, row_number() over (order by %s) place from matching m order by place offset greatest(0,coalesce($6,0)) limit 50
  )
  select jsonb_build_object('total',(select count(*) from matching), 'rows',coalesce(
    (select jsonb_agg((to_jsonb(p) - 'place') || to_jsonb(q) order by p.place)
     from page p cross join lateral (select coalesce(sum(i.remaining),0) remaining,
       coalesce(sum(i.damaged::bigint+i.missing+i.excess),0) differences
       from public.stock_transfer_items i where i.transfer_id = p.id) q),'[]'::jsonb))$q$, arrange)
    into result using admin, captain, warehouse, p_warehouse, p_status, p_offset;
  return result;
end $$;

drop function public.inventory_invoice_page(uuid, text, text, integer);
create function public.inventory_invoice_page(p_warehouse uuid default null, p_search text default '', p_status text default 'all', p_offset integer default 0,
  p_sort text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare admin boolean := public.is_admin(); captain uuid := public.my_captain_id(); result jsonb; arrange text;
  actor uuid := public.current_business_auth_id(); warehouse uuid := public.my_warehouse_id();
  q text := lower(left(btrim(coalesce(p_search,'')),120));
  rx text := naturecare_private.search_text(left(p_search,120)); num text := naturecare_private.search_digits(left(p_search,120));
begin
  if not admin and captain is null then raise exception 'غير مسموح'; end if;
  arrange := coalesce(naturecare_private.list_order(p_sort, '{"number": "f.invoice_no", "warehouse": "f.warehouse_name", "sender": "f.submitter_name",
    "received": "f.received_on", "lines": "f.lines", "status": "array_position(array[''pending'', ''approved'', ''rejected''], f.status)",
    "created": "f.created_at"}') || ', ', '') || 'f.created_at desc, f.id desc';
  execute format($q$with documents as (
    select id, invoice_no, warehouse_id, warehouse_name, reference, source, received_on, submitter_name, status, decision_note, created_at,
      jsonb_array_length(items) lines, false legacy, i.submitted_by_admin
    from naturecare_private.inventory_invoices i
    where $1
      or (i.captain_id = $2 and i.submitted_by = $3)
      or (i.submitted_by_admin and i.warehouse_id = $4)
    union all
    select i.id, i.invoice_no, i.warehouse_id, w.name, left(i.id::text,8),
      case when i.deducted_from_main then 'مناقلة قديمة' else 'فاتورة قديمة' end,
      (i.created_at at time zone 'Asia/Damascus')::date, 'الإدارة', 'approved', '', i.created_at,
      (select count(*)::integer from public.stock_invoice_items where invoice_id = i.id), true, true
    from public.stock_invoices i join public.warehouses w on w.id = i.warehouse_id where $1
  ), filtered as (
    select * from documents where ($5 is null or warehouse_id = $5)
      and ($6 = 'all' or status = $6)
      and ($7 = '' or invoice_no::text = $8 or reference ~* $9
        or source ~* $9 or warehouse_name ~* $9)
  )
  select jsonb_build_object('total',(select count(*) from filtered),'rows',
    coalesce((select jsonb_agg(to_jsonb(pg) - 'place' order by pg.place) from (
      select f.*, row_number() over (order by %s) place from filtered f order by place offset greatest(0,coalesce($10,0)) limit 50
    ) pg),'[]'::jsonb))$q$, arrange)
    into result using admin, captain, actor, warehouse, p_warehouse, p_status, q, num, rx, p_offset;
  return result;
end $$;

revoke all on function naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer, text) from public, anon, authenticated;
revoke all on function public.admin_user_directory(text, text, integer, integer, text), public.stock_transfer_page(uuid, text, integer, text),
  public.inventory_invoice_page(uuid, text, text, integer, text) from public, anon;
grant execute on function public.admin_user_directory(text, text, integer, integer, text), public.stock_transfer_page(uuid, text, integer, text),
  public.inventory_invoice_page(uuid, text, text, integer, text) to authenticated;

notify pgrst, 'reload schema';
