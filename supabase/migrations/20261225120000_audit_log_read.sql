-- The console's activity log opens again (docs/handoff, 25 December 2026).
--
-- admin_audit asked who is calling once for every line of the log, and twice: once for the page and once for the list of
-- kinds. At 26,700 lines that is some 53,000 checks of the same person, so on 24 December 8 of 11 reads on production
-- passed the 8 seconds a request may take, and the page did not open. It also worked out the name of the record and of the
-- actor for every line to show 50 of them.
--
-- Now the caller is checked once, and each kind of record once. The lines are counted and ordered by id and time only, and
-- names and changed fields are worked out for the page being shown. A search reads the names of all the records, as it must,
-- but works out each person's name once. The answer is the same, line for line: tests/audit-log-read.test.cjs compares it
-- with the definition this file replaces (20261206060002). Owner, grants and settings stay (create or replace).
-- Rollback: docs/verification/20261225120000-rollback.sql.
create or replace function public.admin_audit(p_filters jsonb default '{}'::jsonb, p_limit integer default 50, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'::jsonb); pat text := naturecare_private.like_pattern(f ->> 'search');
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 100); off integer := greatest(coalesce(p_offset, 0), 0); total bigint; rows jsonb;
  scoped boolean; kinds text[]; who uuid[];
  k_kind text := nullif(f ->> 'kind', ''); k_action text := nullif(f ->> 'action', ''); d_from date; d_to date;
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if nullif(f ->> 'from', '') is not null and f ->> 'from' !~ '^\d{4}-\d{2}-\d{2}$' or nullif(f ->> 'to', '') is not null and f ->> 'to' !~ '^\d{4}-\d{2}-\d{2}$' then raise exception 'تاريخ غير صالح'; end if;
  d_from := nullif(f ->> 'from', '')::date; d_to := nullif(f ->> 'to', '')::date;

  -- Who is calling, once. A section's administrator sees the kinds of the sections granted to them.
  scoped := naturecare_private.console_scoped();
  -- materialized: otherwise the planner asks console_can_access for every line before it takes the distinct kinds.
  with x as materialized (select distinct a.entity_kind k from public.commerce_audit_log a)
  select coalesce(array_agg(x.k order by x.k), '{}') into kinds from x
    where not scoped or public.console_can_access(naturecare_private.console_audit_section(x.k));

  -- The people a search names, each once. A line without a person is the system's.
  if pat is not null then
    with x as materialized (select distinct a.actor_id id from public.commerce_audit_log a where a.actor_id is not null)
    select coalesce(array_agg(x.id), '{}') into who from x
      where lower(coalesce((select coalesce(nullif(ad.name, ''), ad.email) from public.admins ad where ad.auth_user_id = x.id), naturecare_private.person_name(x.id))) like pat;
  end if;

  with matched as materialized (
    select a.id, a.created_at from public.commerce_audit_log a
    where (not scoped or a.entity_kind = any(kinds))
      and (k_kind is null or a.entity_kind = k_kind)
      and (k_action is null or a.action = k_action)
      and (d_from is null or (a.created_at at time zone 'Asia/Damascus')::date >= d_from)
      and (d_to is null or (a.created_at at time zone 'Asia/Damascus')::date <= d_to)
      and (pat is null or a.actor_id = any(who) or (a.actor_id is null and 'النظام' like pat)
        or lower(coalesce(a.after_data ->> 'name', a.before_data ->> 'name', a.after_data ->> 'customer_name', '')) like pat)),
  page as (select m.id from matched m order by m.created_at desc, m.id desc limit lim offset off)
  select (select count(*) from matched),
    coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'kind', a.entity_kind, 'action', a.action, 'at', a.created_at,
      'name', coalesce(a.after_data ->> 'name', a.before_data ->> 'name', a.after_data ->> 'customer_name', ''),
      'actor', coalesce((select coalesce(nullif(ad.name, ''), ad.email) from public.admins ad where ad.auth_user_id = a.actor_id),
        case when a.actor_id is null then 'النظام' else naturecare_private.person_name(a.actor_id) end),
      'fields', case when a.action = 'UPDATE' then (select coalesce(jsonb_agg(k order by k), '[]'::jsonb) from jsonb_object_keys(a.after_data) k
        where k not in ('updated_at', 'status_at') and a.before_data -> k is distinct from a.after_data -> k) else '[]'::jsonb end) order by a.created_at desc, a.id desc)
      from page p join public.commerce_audit_log a on a.id = p.id), '[]'::jsonb)
  into total, rows;
  return jsonb_build_object('total', total, 'offset', off, 'limit', lim, 'rows', rows, 'kinds', to_jsonb(kinds));
end $$;
