-- NC355-14, NC355-116, NC355-119 and NC355-125 (review of PR #355 at 306c2c61, 702fd92e, 47759a31 and 8d4395b9,
-- tests/supervisor-share-credited.test.cjs): each order row the supervisor reads carries, beside `my_share` (the estimate from the price snapshots):
--   credited         what the ledger credited her for that order, net of returns;
--   deputy_credited  what it credited the team deputy for it, net of returns;
--   share_owner      me when she is the supervisor on the order snapshot, other when the team changed supervisor since
--                    (the shares stay with the snapshot, NC355-119), none when the order has no supervision;
--   share_state      open, awaiting_carrier, cancelled, credited, partly_returned or returned, by the same rule as
--                    «أرباحي من الفريق» (20261214021300), over the whole supervision of the order: an order still awaited
--                    is open, or awaiting_carrier once the carrier delivered it unpaid; a return is named from the order
--                    status and the returned quantities (order_items.wallet_returned_qty), never from the ledger, so a
--                    share the deputy took in full stays credited and a unit with a zero share still counts (NC355-125).
--                    The ledger gives the amounts only.
-- The profile total of a member is the sum of the credited rows, as before.
-- Both reads keep their answer and add the fields; the earlier bodies move to naturecare_private unchanged.

alter function public.supervisor_member_profile(uuid) rename to supervisor_member_profile_before_credit;
alter function public.supervisor_member_profile_before_credit(uuid) set schema naturecare_private;
revoke all on function naturecare_private.supervisor_member_profile_before_credit(uuid) from public, anon, authenticated;

alter function public.supervisor_team_orders(uuid, text, integer, timestamptz, timestamptz, uuid, integer)
  rename to supervisor_team_orders_before_credit;
alter function public.supervisor_team_orders_before_credit(uuid, text, integer, timestamptz, timestamptz, uuid, integer)
  set schema naturecare_private;
revoke all on function naturecare_private.supervisor_team_orders_before_credit(uuid, text, integer, timestamptz, timestamptz, uuid, integer)
  from public, anon, authenticated;

-- The share of one order for the supervisor who reads it. Her own amount is kept apart from the order: the state comes
-- from the whole supervision of the order (every supervisor and deputy entry), and `share_owner` says whether the
-- supervisor on the order snapshot is her (me), another one (other: the team changed supervisor, and the shares stay
-- with the snapshot, docs/supervisor-app-plan.ar.md 4.9) or none.
create function naturecare_private.supervisor_order_share(p_order uuid, p_supervisor uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  with m as (
    select
      coalesce(sum(e.amount) filter (where e.role = 'supervisor' and e.user_id = p_supervisor), 0) mine,
      coalesce(sum(e.amount) filter (where e.role = 'team_deputy'), 0) deputy
    from naturecare_private.ledger_entries e
    where e.order_id = p_order and e.role in ('supervisor', 'team_deputy')
  ), snap as (
    select bool_or(s.supervisor_auth_id = p_supervisor) me, bool_or(s.supervisor_auth_id is not null) any_owner
    from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = p_order
  ), back as (
    select bool_or(i.wallet_returned_qty > 0) any_unit from public.order_items i where i.order_id = p_order
  )
  select jsonb_build_object('credited', m.mine, 'deputy_credited', m.deputy,
    'share_owner', case when coalesce(snap.me, false) then 'me' when coalesce(snap.any_owner, false) then 'other' else 'none' end,
    'share_state',
    case when naturecare_private.order_awaits_credit(o) and o.status = 'delivered' then 'awaiting_carrier'
      when naturecare_private.order_awaits_credit(o) then 'open'
      when o.status = 'returned' then 'returned'
      when o.status = 'cancelled' then 'cancelled'
      when coalesce(back.any_unit, false) then 'partly_returned'
      else 'credited' end)
  from public.orders o cross join m cross join snap cross join back where o.id = p_order
$$;
revoke all on function naturecare_private.supervisor_order_share(uuid, uuid) from public, anon, authenticated;

-- Adds the share fields to each order of a list read for the supervisor `me`.
create function naturecare_private.supervisor_rows_with_credit(p_rows jsonb, p_supervisor uuid)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(r || coalesce(naturecare_private.supervisor_order_share((r->>'id')::uuid, p_supervisor), '{}'::jsonb)
      order by n), '[]'::jsonb)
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
