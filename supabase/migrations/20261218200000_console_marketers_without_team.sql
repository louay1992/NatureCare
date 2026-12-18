-- A filtered staff directory. Keep the same definition of no_team as admin_user_directory:
-- a pending, suspended or rejected membership is still a membership. Do not fetch the
-- entire directory into the browser or determine membership by phone number.
begin;

create function public.admin_marketers_without_team(
  p_search text default null, p_limit integer default 50, p_offset integer default 0
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  lim integer := least(greatest(coalesce(p_limit, 50), 1), 100);
  off integer := greatest(coalesce(p_offset, 0), 0);
  pat text := naturecare_private.like_pattern(p_search);
  result jsonb;
begin
  -- Scoped access applies only to this request. Do not grant the general is_admin()
  -- predicate or borrow the grant of a different RPC running in the same context.
  if not public.console_can_access('staff', false) or (
    not coalesce(naturecare_private.console_full_admin(), false) and (
      current_setting('request.path', true) is distinct from '/rpc/admin_marketers_without_team'
      or coalesce(current_setting('request.method', true), '') not in ('GET', 'POST')
    )
  ) then
    raise sqlstate 'PT403' using message = 'تحتاج إلى صلاحية قراءة المستخدمين';
  end if;

  with directory as materialized (
    select * from naturecare_private.marketer_rows()
  ), matched as materialized (
    select id, user_id, name, phone, status, requested_at, team_id, province_id
    from directory
    where status = 'no_team' and (pat is null or lower(name) like pat or phone like pat)
  ), page as (
    select * from matched order by name, id limit lim offset off
  ), enriched as (
    select m.id, m.user_id, m.name, m.phone, m.status, m.requested_at, m.team_id,
      null::text as team, null::text as team_code, null::text as supervisor, p.name as province,
      naturecare_private.ledger_balance(m.user_id) as balance,
      naturecare_private.held_amount(m.user_id) as held
    from page m left join public.delivery_provinces p on p.id = m.province_id
  )
  select jsonb_build_object(
    'role', 'marketer', 'total', (select count(*) from matched), 'offset', off, 'limit', lim,
    'rows', coalesce((select jsonb_agg(e order by e.name, e.id) from enriched e), '[]'::jsonb),
    'counts', jsonb_build_object(
      'captain', (select count(*) from public.captains),
      'marketer', (select count(*) from directory),
      'supervisor', (select count(*) from naturecare_private.leader_ids('supervisor')),
      'manager', (select count(*) from naturecare_private.leader_ids('manager')),
      'deputy', (select count(*) from naturecare_private.leader_ids('deputy'))
    )
  ) into result;
  return result;
end $$;

revoke all on function public.admin_marketers_without_team(text,integer,integer) from public, anon, authenticated;
grant execute on function public.admin_marketers_without_team(text,integer,integer) to authenticated;
notify pgrst, 'reload schema';
commit;
