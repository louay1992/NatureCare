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
-- The last three keep the functions they have, which the captain's app calls too, and gain a second one of the same name with
-- p_sort at its end. None of its arguments has a default, so a call without a sort can only mean the first (as for
-- admin_order_export). The second hands the sort over in naturecare.list_sort, for that call alone, and calls the first.
-- The functions are patched, not written again: the search of 20261230030500 stays in them word for word, and its way
-- back still works.
-- No index is added: the sorts of the orders read the rows the count of the page reads already (measured on 50,000).
-- The products are whole in the browser and need nothing here. admin_inventory_page is left as it is, because
-- 20261230040000 (package 6) writes it again.
--
-- To go back: drop function public.admin_user_directory(text, text, integer, integer, text),
--     public.stock_transfer_page(uuid, text, integer, text), public.inventory_invoice_page(uuid, text, text, integer, text);
--   run the block below again with x(target, old, new, n) read as x(target, new, old, n), then
--   drop function naturecare_private.list_column(text, text[]);
-- Nothing is stored. tests/console-list-sorts.test.cjs does it and compares every definition.

-- The column of «name_desc», which must be one of the list's; null when no sort is asked.
create function naturecare_private.list_column(p_sort text, p_columns text[]) returns text
language plpgsql immutable set search_path = '' as $$
declare part text[] := regexp_match(p_sort, '^([a-z]+)_(asc|desc)$');
begin
  if coalesce(p_sort, '') = '' then return null; end if;
  if part is null or part[1] <> all (p_columns) then raise exception 'ترتيب غير معروف'; end if;
  return part[1];
end $$;
revoke all on function naturecare_private.list_column(text, text[]) from public, anon, authenticated;

-- A list has a number or a word for the column asked, null for the others, and KEYS puts them in order: the rows of a list
-- asked without a sort are all equal here, so the order they always had decides.
do $migration$
declare r record; src text;
  keys constant text := $k$case when not down then k.amount end, case when down then k.amount end desc nulls last,
      case when not down then k.word end, case when down then k.word end desc nulls last$k$;
begin
  for r in select x.target, x.n, replace(x.old, 'KEYS', keys) old, replace(x.new, 'KEYS', keys) new,
      row_number() over (partition by x.target order by x.n) = 1 first, row_number() over (partition by x.target order by x.n desc) = 1 last
    from (select v.*, row_number() over () n from (values
    -- The orders.
    ('naturecare_private.check_order_filters_before_payment(jsonb)',
$old$not in ('newest', 'oldest', 'total_desc', 'total_asc', 'updated') then$old$,
$new$not in ('newest', 'oldest', 'updated')
    and f ->> 'sort' !~ '^(number|customer|area|captain|status|total|updated)_(asc|desc)$' then$new$),
    ('public.admin_order_directory(jsonb, integer, integer)',
$old$ arrange text;
begin$old$,
$new$ arrange text; joined text := '';
begin$new$),
    ('public.admin_order_directory(jsonb, integer, integer)',
$old$ when 'total_desc' then 'o.total desc, o.created_at desc, o.id desc'
    when 'total_asc' then 'o.total asc, o.created_at desc, o.id desc' when 'updated' then$old$,
$new$ when 'updated' then$new$),
    ('public.admin_order_directory(jsonb, integer, integer)',
$old$    else 'o.created_at desc, o.id desc' end;$old$,
$new$    when 'newest' then 'o.created_at desc, o.id desc'
    else (jsonb '{"number": "o.order_no", "customer": "o.customer_name", "area": "sorted.word", "captain": "sorted.word",
        "status": "array_position(array[''new'', ''assigned'', ''in_delivery'', ''no_answer'', ''closed'', ''other'', ''delivered'', ''returned'', ''cancelled''], o.status)",
        "total": "o.total", "updated": "coalesce(o.status_at, o.created_at)"}'
        ->> naturecare_private.list_column(sort, array['number', 'customer', 'area', 'captain', 'status', 'total', 'updated']))
      || case when sort like '%desc' then ' desc' else ' asc' end || ' nulls last, o.created_at desc, o.id desc' end;
  -- One column of the other table under a name of its own, so that no word of the filters can mean it.
  if sort like 'captain%' then joined := ' left join (select c.id sorted_id, c.name word from public.captains c) sorted on sorted.sorted_id = o.captain_id';
  elsif sort like 'area%' then joined := ' left join (select a.id sorted_id, a.name word from public.delivery_areas a) sorted on sorted.sorted_id = o.area_id'; end if;$new$),
    ('public.admin_order_directory(jsonb, integer, integer)',
$old$n from public.orders o
      where o.id in (select o.id from public.orders o where$old$,
$new$n from public.orders o%5$s
      where o.id in (select o.id from public.orders o%5$s where$new$),
    ('public.admin_order_directory(jsonb, integer, integer)',
$old$order_filter_sql(f), arrange, lim, off) into rows;$old$,
$new$order_filter_sql(f), arrange, lim, off, joined) into rows;$new$),
    -- The teams.
    ('public.admin_team_directory(jsonb, integer, integer)',
$old$ total bigint; rows jsonb; v text;
begin$old$,
$new$ total bigint; rows jsonb; v text; col text; down boolean := f ->> 'sort' like '%desc';
begin$new$),
    ('public.admin_team_directory(jsonb, integer, integer)',
$old$  if st not in ('all', 'active', 'inactive', 'full', 'near') then raise exception 'حالة غير معروفة'; end if;$old$,
$new$  if st not in ('all', 'active', 'inactive', 'full', 'near') then raise exception 'حالة غير معروفة'; end if;
  col := naturecare_private.list_column(f ->> 'sort', array['number', 'name', 'marketers', 'supervisor', 'pending']);$new$),
    ('public.admin_team_directory(jsonb, integer, integer)',
$old$  )
  select (select count(*) from picked), coalesce((select jsonb_agg(r order by r.team_no) from (
    select p.id,$old$,
$new$  ), placed as (
    select p.*, row_number() over (order by KEYS, p.team_no) place
    from picked p cross join lateral (select case col when 'number' then p.team_no when 'marketers' then p.approved
        when 'pending' then (select count(*) from public.marketer_memberships m where m.team_id = p.id and m.status = 'pending') end amount,
      case col when 'name' then p.name when 'supervisor' then case when p.supervisor_auth_id is not null then naturecare_private.person_name(p.supervisor_auth_id) end end word) k
  )
  select (select count(*) from picked), coalesce((select jsonb_agg(to_jsonb(r) - 'place' order by r.place) from (
    select p.place, p.id,$new$),
    ('public.admin_team_directory(jsonb, integer, integer)',
$old$ near
    from picked p order by p.team_no limit lim offset off) r), '[]'::jsonb)$old$,
$new$ near
    from placed p order by p.place limit lim offset off) r), '[]'::jsonb)$new$),
    -- The people.
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$ total bigint; rows jsonb;
begin$old$,
$new$ total bigint; rows jsonb; col text; down boolean := current_setting('naturecare.list_sort', true) like '%desc';
begin$new$),
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$raise exception 'نوع المستخدم غير معروف'; end if;$old$,
$new$raise exception 'نوع المستخدم غير معروف'; end if;
  col := naturecare_private.list_column(current_setting('naturecare.list_sort', true), case p_role
    when 'captain' then array['name', 'warehouse', 'province', 'areas', 'due', 'delivered', 'status']
    when 'marketer' then array['name', 'team', 'supervisor', 'province', 'status', 'balance', 'held']
    else array['name', 'teams', 'marketers', 'province', 'status', 'balance', 'held'] end);$new$),
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$jsonb_agg(r order by r.name, r.id), '[]'::jsonb) into rows from (
      select c.id,$old$,
$new$jsonb_agg(to_jsonb(r) - 'place' order by r.place), '[]'::jsonb) into rows from (
      select row_number() over (order by KEYS, c.name, c.id) place, c.id,$new$),
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$on p.id = w.province_id
      where$old$,
$new$on p.id = w.province_id
      cross join lateral (select case col when 'areas' then (select count(*) from public.delivery_areas a where a.captain_id = c.id and a.active)
          when 'due' then (select coalesce(sum(b.balance), 0) from public.captain_balances b where b.captain_id = c.id)
          when 'delivered' then (select coalesce(sum(b.delivered_count), 0) from public.captain_balances b where b.captain_id = c.id)
          when 'status' then case when not c.active then 2 when c.auth_user_id is null then 1 else 0 end end amount,
        case col when 'name' then c.name when 'warehouse' then w.name when 'province' then coalesce(p.name, w.governorate) end word) k
      where$new$),
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$order by c.name, c.id limit lim offset off) r;
  elsif$old$,
$new$order by place limit lim offset off) r;
  elsif$new$),
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$jsonb_agg(r order by r.name, r.id), '[]'::jsonb) into rows from (
      select m.id,$old$,
$new$jsonb_agg(to_jsonb(r) - 'place' order by r.place), '[]'::jsonb) into rows from (
      select m.place, m.id,$new$),
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$from (select m.* from naturecare_private.marketer_rows() m left join public.sales_teams t on t.id = m.team_id
$old$,
$new$from (select m.*, row_number() over (order by KEYS, m.name, m.id) place
            from naturecare_private.marketer_rows() m left join public.sales_teams t on t.id = m.team_id
            cross join lateral (select case col when 'status' then array_position(array['approved', 'pending', 'no_team', 'rejected', 'suspended'], m.status)
                when 'balance' then case when m.user_id is null then 0 else naturecare_private.ledger_balance(m.user_id) end
                when 'held' then case when m.user_id is null then 0 else naturecare_private.held_amount(m.user_id) end end amount,
              case col when 'name' then m.name when 'team' then t.name when 'province' then (select p.name from public.delivery_provinces p where p.id = m.province_id)
                when 'supervisor' then case when t.supervisor_auth_id is not null then naturecare_private.person_name(t.supervisor_auth_id) end end word) k
$new$),
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$order by m.name, m.id limit lim offset off) m$old$,
$new$order by place limit lim offset off) m$new$),
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$jsonb_agg(r order by r.name, r.id), '[]'::jsonb) into rows from (
      select l.id,$old$,
$new$jsonb_agg(to_jsonb(r) - 'place' order by r.place), '[]'::jsonb) into rows from (
      select row_number() over (order by KEYS, l.name, l.id) place, l.id,$new$),
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$on p.id = a.province_id
      where$old$,
$new$on p.id = a.province_id
      cross join lateral (select case col when 'teams' then (select count(*) from naturecare_private.leader_teams(l.id, p_role) t where t.active)
          when 'marketers' then (select count(*) from public.marketer_memberships m where m.status = 'approved' and m.team_id in (select t.id from naturecare_private.leader_teams(l.id, p_role) t))
          when 'status' then case when exists (select 1 from auth.users u where u.id = l.id and u.banned_until > now()) then 1 else 0 end
          when 'balance' then naturecare_private.ledger_balance(l.id) when 'held' then naturecare_private.held_amount(l.id) end amount,
        case col when 'name' then l.name when 'province' then p.name end word) k
      where$new$),
    ('naturecare_private.admin_user_directory_before_team_count(text, text, integer, integer)',
$old$order by l.name, l.id limit lim offset off) r;
  end if;$old$,
$new$order by place limit lim offset off) r;
  end if;$new$),
    -- The transfers and the invoices.
    ('public.stock_transfer_page(uuid, text, integer)',
$old$ warehouse uuid := public.my_warehouse_id();
begin
  if not admin and (captain is null or warehouse is null) then raise exception 'غير مسموح'; end if;$old$,
$new$ warehouse uuid := public.my_warehouse_id();
  col text; down boolean := current_setting('naturecare.list_sort', true) like '%desc';
begin
  if not admin and (captain is null or warehouse is null) then raise exception 'غير مسموح'; end if;
  col := naturecare_private.list_column(current_setting('naturecare.list_sort', true),
    array['number', 'source', 'destination', 'captain', 'status', 'remaining', 'differences', 'updated']);$new$),
    ('public.stock_transfer_page(uuid, text, integer)',
$old$    select * from matching order by updated_at desc,id desc offset$old$,
$new$    select m.*, row_number() over (order by KEYS, m.updated_at desc, m.id desc) place
    from matching m cross join lateral (select case col when 'number' then m.transfer_no
          when 'status' then array_position(array['draft', 'ready', 'in_transit', 'partial', 'completed', 'cancelled'], m.status)
          when 'remaining' then (select coalesce(sum(i.remaining), 0) from public.stock_transfer_items i where i.transfer_id = m.id)
          when 'differences' then (select coalesce(sum(i.damaged::bigint + i.missing + i.excess), 0) from public.stock_transfer_items i where i.transfer_id = m.id)
          when 'updated' then extract(epoch from m.updated_at) end amount,
        case col when 'source' then m.source_name when 'destination' then m.destination_name when 'captain' then m.captain_name end word) k
    order by place offset$new$),
    ('public.stock_transfer_page(uuid, text, integer)',
$old$jsonb_agg(to_jsonb(p) || to_jsonb(q) order by p.updated_at desc,p.id desc)$old$,
$new$jsonb_agg((to_jsonb(p) - 'place') || to_jsonb(q) order by p.place)$new$),
    ('public.inventory_invoice_page(uuid, text, text, integer)',
$old$result jsonb;
  actor uuid$old$,
$new$result jsonb;
  col text; down boolean := current_setting('naturecare.list_sort', true) like '%desc';
  actor uuid$new$),
    ('public.inventory_invoice_page(uuid, text, text, integer)',
$old$  if not admin and captain is null then raise exception 'غير مسموح'; end if;$old$,
$new$  if not admin and captain is null then raise exception 'غير مسموح'; end if;
  col := naturecare_private.list_column(current_setting('naturecare.list_sort', true),
    array['number', 'warehouse', 'sender', 'received', 'lines', 'status', 'created']);$new$),
    ('public.inventory_invoice_page(uuid, text, text, integer)',
$old$jsonb_agg(to_jsonb(pg) order by pg.created_at desc,pg.id desc) from (
      select * from filtered order by created_at desc,id desc offset$old$,
$new$jsonb_agg(to_jsonb(pg) - 'place' order by pg.place) from (
      select f.*, row_number() over (order by KEYS, f.created_at desc, f.id desc) place
      from filtered f cross join lateral (select case col when 'number' then f.invoice_no when 'lines' then f.lines
            when 'status' then array_position(array['pending', 'approved', 'rejected'], f.status)
            when 'received' then extract(epoch from f.received_on) when 'created' then extract(epoch from f.created_at) end amount,
          case col when 'warehouse' then f.warehouse_name when 'sender' then f.submitter_name end word) k
      order by place offset$new$)
    ) v) x(target, old, new, n) order by x.target, x.n loop
    if r.first then src := pg_get_functiondef(r.target::regprocedure); end if;
    if length(src) - length(replace(src, r.old, '')) <> length(r.old) then raise exception 'unexpected definition of %: %', r.target, r.old; end if;
    src := replace(src, r.old, r.new);
    if r.last then execute src; end if;
  end loop;
end $migration$;

-- The lists that take their words one by one, with a sort. The one they call checks who asks.
create function public.admin_user_directory(p_role text, p_search text, p_limit integer, p_offset integer, p_sort text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare answer jsonb;
begin
  perform set_config('naturecare.list_sort', coalesce(p_sort, ''), true);
  answer := public.admin_user_directory(p_role, p_search, p_limit, p_offset);
  perform set_config('naturecare.list_sort', '', true);
  return answer;
end $$;

create function public.stock_transfer_page(p_warehouse uuid, p_status text, p_offset integer, p_sort text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare answer jsonb;
begin
  perform set_config('naturecare.list_sort', coalesce(p_sort, ''), true);
  answer := public.stock_transfer_page(p_warehouse, p_status, p_offset);
  perform set_config('naturecare.list_sort', '', true);
  return answer;
end $$;

create function public.inventory_invoice_page(p_warehouse uuid, p_search text, p_status text, p_offset integer, p_sort text)
returns jsonb language plpgsql stable set search_path = '' as $$
declare answer jsonb;
begin
  perform set_config('naturecare.list_sort', coalesce(p_sort, ''), true);
  answer := public.inventory_invoice_page(p_warehouse, p_search, p_status, p_offset);
  perform set_config('naturecare.list_sort', '', true);
  return answer;
end $$;

revoke all on function public.admin_user_directory(text, text, integer, integer, text), public.stock_transfer_page(uuid, text, integer, text),
  public.inventory_invoice_page(uuid, text, text, integer, text) from public, anon;
grant execute on function public.admin_user_directory(text, text, integer, integer, text), public.stock_transfer_page(uuid, text, integer, text),
  public.inventory_invoice_page(uuid, text, text, integer, text) to authenticated;

notify pgrst, 'reload schema';
