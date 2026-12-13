-- Supervisor app, «لماذا تغيّر ربحي؟» (owner's brief, indicators and reports): her net profit in the chosen period
-- against the period of the same length before it, on the ledger's time («الربح بوقت القيد»), split into what the data
-- proves: the pieces credited, the supervision per piece, the team deputy's share, returns and exchange differences.
-- The reasons add up exactly to the change, and her net in each period is what the ledger credited her as supervisor
-- on the orders of the teams in scope. A reason the data does not prove (a zero change) is not shown.

create or replace function naturecare_private.supervisor_profit_window(p_me uuid, p_teams uuid[], p_from timestamptz,
  p_to timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  with entries as (
    select e.order_id, e.kind, e.amount from naturecare_private.ledger_entries e join public.orders o on o.id = e.order_id
    where e.user_id = p_me and e.role = 'supervisor' and e.kind in ('order_profit', 'exchange_profit', 'order_return')
      and e.created_at >= p_from and e.created_at < p_to and o.seller_role = 'marketer' and o.origin_team_id = any(p_teams)
  ), credited as (
    select distinct order_id from entries where kind = 'order_profit'
  ), lines as (
    select coalesce(sum(i.qty), 0) pieces, coalesce(sum(i.qty * coalesce(s.team_deputy_share, 0)), 0) deputy
    from credited c join public.order_items i on i.order_id = c.order_id
    join public.order_price_snapshots s on s.item_id = i.id and s.supervisor_auth_id = p_me
  ), money as (
    select coalesce(sum(amount) filter (where kind = 'order_profit'), 0) net_credit,
      coalesce(-sum(amount) filter (where kind = 'order_return'), 0) returns,
      coalesce(sum(amount) filter (where kind = 'exchange_profit'), 0) exchanges,
      count(distinct order_id) filter (where kind = 'order_return') returned_orders
    from entries
  )
  select jsonb_build_object('pieces', l.pieces, 'gross', m.net_credit + l.deputy, 'deputy', l.deputy, 'returns', m.returns,
    'exchanges', m.exchanges, 'net', m.net_credit - m.returns + m.exchanges, 'orders', (select count(*) from credited),
    'returned_orders', m.returned_orders)
  from lines l cross join money m
$$;

create or replace function public.supervisor_profit_change(p_team uuid default null, p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid; teams uuid[]; d integer := least(greatest(coalesce(p_days, 30), 1), 366);
  now_at timestamptz := clock_timestamp(); since timestamptz; before timestamptz;
  cur jsonb; prev jsonb; q0 numeric; q1 numeric; g0 numeric; g1 numeric; m0 numeric; m1 numeric;
  pieces numeric; margin numeric; reasons jsonb := '[]'::jsonb; terms jsonb;
begin
  select min(s.me::text)::uuid, array_agg(s.team_id) into me, teams from naturecare_private.supervisor_scope(p_team) s;
  since := now_at - make_interval(days => d); before := now_at - make_interval(days => 2 * d);
  cur := naturecare_private.supervisor_profit_window(me, teams, since, now_at);
  prev := naturecare_private.supervisor_profit_window(me, teams, before, since);
  q0 := (prev ->> 'pieces')::numeric; q1 := (cur ->> 'pieces')::numeric;
  g0 := (prev ->> 'gross')::numeric; g1 := (cur ->> 'gross')::numeric;
  m0 := case when q0 > 0 then round(g0 / q0, 2) end; m1 := case when q1 > 0 then round(g1 / q1, 2) end;
  -- With pieces on both sides the change in gross is the pieces at the old rate plus the new rate's difference on the
  -- pieces now; with none on one side it is all pieces.
  if q0 > 0 and q1 > 0 then pieces := round((q1 - q0) * m0, 2); margin := (g1 - g0) - pieces;
  else pieces := g1 - g0; margin := 0; end if;
  select coalesce(jsonb_agg(jsonb_build_object('team', s.name, 'kind', t.kind, 'rate', t.rate, 'effective_at', t.effective_at,
      'ended_at', t.ended_at, 'close_reason', t.close_reason) order by coalesce(t.ended_at, t.effective_at)), '[]'::jsonb) into terms
  from naturecare_private.team_deputy_terms t join public.sales_teams s on s.id = t.team_id
  where t.team_id = any(teams) and t.cancelled_at is null
    and (t.effective_at between before and now_at or t.ended_at between before and now_at);
  if pieces <> 0 then reasons := reasons || jsonb_build_object('kind', 'pieces', 'amount', pieces, 'before', q0, 'now', q1); end if;
  if margin <> 0 then reasons := reasons || jsonb_build_object('kind', 'margin', 'amount', margin, 'before', m0, 'now', m1); end if;
  if (cur ->> 'deputy')::numeric <> (prev ->> 'deputy')::numeric then
    reasons := reasons || jsonb_build_object('kind', 'deputy', 'amount', (prev ->> 'deputy')::numeric - (cur ->> 'deputy')::numeric,
      'before', prev -> 'deputy', 'now', cur -> 'deputy', 'terms', terms);
  end if;
  if (cur ->> 'returns')::numeric <> (prev ->> 'returns')::numeric then
    reasons := reasons || jsonb_build_object('kind', 'returns', 'amount', (prev ->> 'returns')::numeric - (cur ->> 'returns')::numeric,
      'before', prev -> 'returns', 'now', cur -> 'returns', 'orders_before', prev -> 'returned_orders', 'orders_now', cur -> 'returned_orders');
  end if;
  if (cur ->> 'exchanges')::numeric <> (prev ->> 'exchanges')::numeric then
    reasons := reasons || jsonb_build_object('kind', 'exchanges', 'amount', (cur ->> 'exchanges')::numeric - (prev ->> 'exchanges')::numeric,
      'before', prev -> 'exchanges', 'now', cur -> 'exchanges');
  end if;
  return jsonb_build_object('days', d, 'since', since, 'previous_since', before, 'team_id', p_team,
    'current', cur - 'orders' - 'returned_orders', 'previous', prev - 'orders' - 'returned_orders',
    'orders', jsonb_build_object('now', cur -> 'orders', 'before', prev -> 'orders'),
    'change', (cur ->> 'net')::numeric - (prev ->> 'net')::numeric, 'reasons', reasons);
end $$;

revoke all on function naturecare_private.supervisor_profit_window(uuid, uuid[], timestamptz, timestamptz) from public, anon, authenticated;
revoke all on function public.supervisor_profit_change(uuid, integer) from public, anon;
grant execute on function public.supervisor_profit_change(uuid, integer) to authenticated;
