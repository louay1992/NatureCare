-- Rollback of 20261225120000_audit_log_read.sql: admin_audit as it was (20261206060002). Same answers, slower: it does not
-- open on a long log. Run only on the owner's decision.
begin;
create or replace function public.admin_audit(p_filters jsonb default '{}'::jsonb, p_limit integer default 50, p_offset integer default 0) returns jsonb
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
    where (not naturecare_private.console_scoped() or
      public.console_can_access(naturecare_private.console_audit_section(a.entity_kind)))
      and (nullif(f ->> 'kind', '') is null or a.entity_kind = f ->> 'kind')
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
    'kinds', coalesce((select jsonb_agg(k order by k) from (select distinct entity_kind k from public.commerce_audit_log a where
      not naturecare_private.console_scoped() or public.console_can_access(naturecare_private.console_audit_section(a.entity_kind))) x), '[]'::jsonb));
end $$;
commit;
