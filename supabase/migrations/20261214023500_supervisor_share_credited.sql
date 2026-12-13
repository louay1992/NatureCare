-- NC355-14 (review of PR #355 at 306c2c61, tests/supervisor-share-credited.test.cjs): each order row the supervisor
-- reads carries `credited`, what the ledger credited her for that order, beside `my_share`, the estimate from the
-- price snapshots. An open order shows the estimate as expected, a delivered one what was credited, and a cancelled or
-- fully returned one nothing owed. The profile total of a member is the sum of the credited rows, as before.
-- Both reads keep their answer and add the field; the earlier bodies move to naturecare_private unchanged.

alter function public.supervisor_member_profile(uuid) rename to supervisor_member_profile_before_credit;
alter function public.supervisor_member_profile_before_credit(uuid) set schema naturecare_private;
revoke all on function naturecare_private.supervisor_member_profile_before_credit(uuid) from public, anon, authenticated;

alter function public.supervisor_team_orders(uuid, text, integer, timestamptz, timestamptz, uuid, integer)
  rename to supervisor_team_orders_before_credit;
alter function public.supervisor_team_orders_before_credit(uuid, text, integer, timestamptz, timestamptz, uuid, integer)
  set schema naturecare_private;
revoke all on function naturecare_private.supervisor_team_orders_before_credit(uuid, text, integer, timestamptz, timestamptz, uuid, integer)
  from public, anon, authenticated;

-- What the ledger credited this supervisor for one order: her supervision entries, net of reversals and returns.
create function naturecare_private.supervisor_order_credited(p_order uuid, p_supervisor uuid)
returns numeric language sql stable security definer set search_path = '' as $$
  select coalesce(sum(e.amount), 0) from naturecare_private.ledger_entries e
  where e.order_id = p_order and e.user_id = p_supervisor and e.role = 'supervisor'
$$;
revoke all on function naturecare_private.supervisor_order_credited(uuid, uuid) from public, anon, authenticated;

-- Adds `credited` to each order of a list read for the supervisor `me`.
create function naturecare_private.supervisor_rows_with_credit(p_rows jsonb, p_supervisor uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(r || jsonb_build_object('credited',
      naturecare_private.supervisor_order_credited((r->>'id')::uuid, p_supervisor)) order by n), '[]'::jsonb)
  from jsonb_array_elements(coalesce(p_rows, '[]'::jsonb)) with ordinality as x(r, n)
$$;
revoke all on function naturecare_private.supervisor_rows_with_credit(jsonb, uuid) from public, anon, authenticated;

create function public.supervisor_member_profile(p_member uuid)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare p jsonb := naturecare_private.supervisor_member_profile_before_credit(p_member);
  me uuid := (select t.supervisor_auth_id from public.sales_teams t where t.id = (p->>'team_id')::uuid);
begin
  return p || jsonb_build_object('orders', naturecare_private.supervisor_rows_with_credit(p->'orders', me));
end $$;

create function public.supervisor_team_orders(p_team uuid, p_state text default 'all', p_days integer default 30,
  p_since timestamptz default null, p_before timestamptz default null, p_before_id uuid default null, p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare r jsonb := naturecare_private.supervisor_team_orders_before_credit(p_team, p_state, p_days, p_since, p_before, p_before_id, p_limit);
  me uuid := (select t.supervisor_auth_id from public.sales_teams t where t.id = p_team);
begin
  return r || jsonb_build_object('rows', naturecare_private.supervisor_rows_with_credit(r->'rows', me));
end $$;

revoke all on function public.supervisor_member_profile(uuid),
  public.supervisor_team_orders(uuid, text, integer, timestamptz, timestamptz, uuid, integer) from public, anon;
grant execute on function public.supervisor_member_profile(uuid),
  public.supervisor_team_orders(uuid, text, integer, timestamptz, timestamptz, uuid, integer) to authenticated;
notify pgrst, 'reload schema';
