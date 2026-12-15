-- «أرباحي من الفريق» (brief §6, tests/supervisor-earnings.test.cjs): the supervision on her teams' orders, split into the
-- team deputy's share and the supervisor's net, each as
--   expected  what is still awaited now, whatever the period: open orders, and shipping orders the carrier delivered but
--             whose money the company has not received (they are credited on settlement, 20261202050000);
--   credited  profit entries (order and exchange) written in the period;
--   reversed  return entries written in the period, as a positive amount;
-- by team, by marketer and by order. Gross is the deputy's share plus her net on every figure, never her full supervision
-- with the deputy taken out a second time. Each figure equals the sum of the order rows it opens.
-- The supervisor's own sale has no supervision (seller_role 'supervisor') and stays in «مبيعاتي».
-- Also: supervisor_home, supervisor_team_earnings and marketer_deputy_space counted only orders not yet delivered as expected,
-- which lost the shipping orders between carrier delivery and settlement; they now share the same rule, and home adds the
-- deputy's expected share and what is held from her balance.

create index if not exists order_price_snapshots_supervisor on public.order_price_snapshots(supervisor_auth_id);

-- An order whose shares are not credited yet and still can be.
create or replace function naturecare_private.order_awaits_credit(o public.orders) returns boolean
language sql immutable set search_path = '' as $$
  select o.status not in ('delivered', 'cancelled', 'returned')
    or (o.status = 'delivered' and o.fulfillment_type = 'shipping' and o.cod_state in ('not_due', 'due_from_carrier'))
$$;

-- The teams a call covers: one of her active teams, or every team she has supervised orders on plus her active teams.
create or replace function naturecare_private.supervisor_scope(p_team uuid) returns table(me uuid, team_id uuid)
language plpgsql stable security definer set search_path = '' as $$
declare actor uuid := naturecare_private.sales_actor(); t public.sales_teams;
begin
  if p_team is not null then
    t := naturecare_private.my_team(p_team);
    return query select t.supervisor_auth_id, t.id;
    return;
  end if;
  if actor is null or not public.subscription_is_current() or not public.owner_runtime_available()
    or not exists (select 1 from public.sales_teams x where x.supervisor_auth_id = actor and x.active) then
    raise exception 'غير مسموح';
  end if;
  return query select actor, x.id from public.sales_teams x where x.supervisor_auth_id = actor and x.active
    union
    select actor, o.origin_team_id from public.order_price_snapshots s join public.order_items i on i.id = s.item_id
      join public.orders o on o.id = i.order_id where s.supervisor_auth_id = actor and o.origin_team_id is not null;
end $$;

-- One row per order of her supervision that is awaited now or moved money in the period.
create or replace function naturecare_private.supervision_orders(p_me uuid, p_teams uuid[], p_since timestamptz)
returns table(order_id uuid, order_no bigint, team_id uuid, member_id uuid, status text, state text, created_at timestamptz,
  at timestamptz, gross_expected numeric, gross_credited numeric, gross_reversed numeric, deputy_expected numeric,
  deputy_credited numeric, deputy_reversed numeric, net_expected numeric, net_credited numeric, net_reversed numeric)
language sql stable security definer set search_path = '' as $$
  with lines as (
    select i.order_id,
      sum(coalesce(s.supervisor_net_share, s.marketer_price - s.admin_price) * (i.qty - i.wallet_returned_qty)) net,
      sum(coalesce(s.team_deputy_share, 0) * (i.qty - i.wallet_returned_qty)) deputy
    from public.order_price_snapshots s join public.order_items i on i.id = s.item_id
    where s.supervisor_auth_id = p_me group by i.order_id
  ), mine as (
    select o.*, l.net, l.deputy, naturecare_private.order_awaits_credit(o) awaits
    from lines l join public.orders o on o.id = l.order_id
    where o.seller_role = 'marketer' and o.origin_team_id = any(p_teams)
  ), money as (
    select e.order_id,
      coalesce(sum(e.amount) filter (where e.role = 'supervisor' and e.user_id = p_me and e.kind in ('order_profit', 'exchange_profit')), 0) net_c,
      coalesce(-sum(e.amount) filter (where e.role = 'supervisor' and e.user_id = p_me and e.kind = 'order_return'), 0) net_r,
      coalesce(sum(e.amount) filter (where e.role = 'team_deputy' and e.kind in ('order_profit', 'exchange_profit')), 0) dep_c,
      coalesce(-sum(e.amount) filter (where e.role = 'team_deputy' and e.kind = 'order_return'), 0) dep_r,
      max(e.created_at) last_at
    from naturecare_private.ledger_entries e join mine m on m.id = e.order_id
    where e.created_at >= p_since and e.role in ('supervisor', 'team_deputy')
      and e.kind in ('order_profit', 'exchange_profit', 'order_return')
    group by e.order_id
  )
  select m.id, m.order_no, m.origin_team_id, m.membership_id, m.status,
    case when m.awaits and m.status = 'delivered' then 'awaiting_carrier'
      when m.awaits then 'open'
      when x.net_c + x.dep_c > 0 and x.net_r + x.dep_r >= x.net_c + x.dep_c then 'reversed'
      when x.net_r + x.dep_r > 0 then 'partly_reversed'
      else 'credited' end,
    m.created_at, greatest(m.created_at, x.last_at),
    case when m.awaits then m.net + m.deputy else 0 end, coalesce(x.net_c + x.dep_c, 0), coalesce(x.net_r + x.dep_r, 0),
    case when m.awaits then m.deputy else 0 end, coalesce(x.dep_c, 0), coalesce(x.dep_r, 0),
    case when m.awaits then m.net else 0 end, coalesce(x.net_c, 0), coalesce(x.net_r, 0)
  from mine m left join money x on x.order_id = m.id
  where m.awaits or x.order_id is not null
$$;

create or replace function naturecare_private.supervision_split(p_gross_e numeric, p_gross_c numeric, p_gross_r numeric,
  p_dep_e numeric, p_dep_c numeric, p_dep_r numeric, p_net_e numeric, p_net_c numeric, p_net_r numeric) returns jsonb
language sql immutable set search_path = '' as $$
  select jsonb_build_object(
    'gross', jsonb_build_object('expected', coalesce(p_gross_e, 0), 'credited', coalesce(p_gross_c, 0), 'reversed', coalesce(p_gross_r, 0)),
    'deputy', jsonb_build_object('expected', coalesce(p_dep_e, 0), 'credited', coalesce(p_dep_c, 0), 'reversed', coalesce(p_dep_r, 0)),
    'net', jsonb_build_object('expected', coalesce(p_net_e, 0), 'credited', coalesce(p_net_c, 0), 'reversed', coalesce(p_net_r, 0)))
$$;

-- What is held from her balance now and not spent yet, by what holds it.
create or replace function naturecare_private.supervisor_holds(p_me uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select x || jsonb_build_object('total', (x ->> 'vouchers')::numeric + (x ->> 'challenges')::numeric + (x ->> 'purchases')::numeric
    + (x ->> 'withdrawals')::numeric + (x ->> 'ads')::numeric)
  from (select jsonb_build_object(
    'vouchers', (select coalesce(sum(v.remaining), 0) from naturecare_private.supervisor_vouchers v
      where v.supervisor_auth_id = p_me and v.released_at is null),
    'challenges', (select coalesce(-sum(e.amount), 0) from naturecare_private.ledger_entries e
      join naturecare_private.team_challenges c on c.id = e.ref_id
      where e.user_id = p_me and e.kind in ('challenge_hold', 'challenge_release') and c.state in ('open', 'reached')),
    'purchases', (select coalesce(sum(p.amount), 0) from naturecare_private.personal_orders p where p.buyer_id = p_me and p.state = 'held'),
    'withdrawals', (select coalesce(sum(w.amount), 0) from naturecare_private.withdrawals w where w.user_id = p_me and w.status = 'pending'),
    'ads', (select coalesce(-sum(e.amount), 0) from naturecare_private.ledger_entries e
      where e.user_id = p_me and e.kind in ('ad_campaign_hold', 'ad_campaign_release'))) x) h
$$;

create or replace function public.supervisor_earnings(p_team uuid default null, p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid; teams uuid[]; since timestamptz := naturecare_private.team_period(p_days);
begin
  select min(s.me::text)::uuid, array_agg(s.team_id) into me, teams from naturecare_private.supervisor_scope(p_team) s;
  return (with r as (select * from naturecare_private.supervision_orders(me, teams, since))
    select jsonb_build_object('since', since, 'days', least(greatest(coalesce(p_days, 30), 1), 366), 'team_id', p_team,
      'teams', coalesce((select jsonb_agg(jsonb_build_object('team_id', t.id, 'name', t.name, 'active', t.active) order by t.active desc, t.name)
        from public.sales_teams t where t.id = any(teams)), '[]'::jsonb),
      'totals', (select naturecare_private.supervision_split(sum(gross_expected), sum(gross_credited), sum(gross_reversed),
        sum(deputy_expected), sum(deputy_credited), sum(deputy_reversed), sum(net_expected), sum(net_credited), sum(net_reversed)) from r),
      'by_team', coalesce((select jsonb_agg(jsonb_build_object('team_id', g.team_id, 'name', t.name, 'orders', g.orders) || g.split
          order by t.name)
        from (select team_id, count(*) orders, naturecare_private.supervision_split(sum(gross_expected), sum(gross_credited), sum(gross_reversed),
          sum(deputy_expected), sum(deputy_credited), sum(deputy_reversed), sum(net_expected), sum(net_credited), sum(net_reversed)) split
          from r group by team_id) g join public.sales_teams t on t.id = g.team_id), '[]'::jsonb),
      'by_marketer', coalesce((select jsonb_agg(jsonb_build_object('member_id', g.member_id, 'name', m.name, 'team_id', m.team_id,
          'orders', g.orders) || g.split order by g.credited desc, g.expected desc, m.name)
        from (select member_id, count(*) orders, sum(gross_credited) credited, sum(gross_expected) expected,
          naturecare_private.supervision_split(sum(gross_expected), sum(gross_credited), sum(gross_reversed),
          sum(deputy_expected), sum(deputy_credited), sum(deputy_reversed), sum(net_expected), sum(net_credited), sum(net_reversed)) split
          from r where member_id is not null group by member_id) g join public.marketer_memberships m on m.id = g.member_id), '[]'::jsonb)));
end $$;

-- The order rows behind any figure above, newest movement first, paged.
create or replace function public.supervisor_earnings_orders(p_team uuid default null, p_member uuid default null,
  p_days integer default 30, p_state text default 'all', p_limit integer default 30, p_offset integer default 0)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare me uuid; teams uuid[]; since timestamptz := naturecare_private.team_period(p_days); st text := coalesce(nullif(p_state, ''), 'all');
begin
  if st not in ('all', 'expected', 'credited', 'reversed') then raise exception 'الحالة غير معروفة'; end if;
  select min(s.me::text)::uuid, array_agg(s.team_id) into me, teams from naturecare_private.supervisor_scope(p_team) s;
  return (with r as (select * from naturecare_private.supervision_orders(me, teams, since) x
      where (p_member is null or x.member_id = p_member)
        and case st when 'expected' then x.gross_expected <> 0 when 'credited' then x.gross_credited <> 0
          when 'reversed' then x.gross_reversed <> 0 else true end)
    select jsonb_build_object('since', since, 'state', st, 'total', (select count(*) from r),
      'rows', coalesce((select jsonb_agg(jsonb_build_object('order_id', p.order_id, 'order_no', p.order_no, 'team_id', p.team_id,
          'team', t.name, 'member_id', p.member_id, 'member_name', m.name, 'status', p.status, 'state', p.state,
          'created_at', p.created_at, 'at', p.at) || naturecare_private.supervision_split(p.gross_expected, p.gross_credited,
          p.gross_reversed, p.deputy_expected, p.deputy_credited, p.deputy_reversed, p.net_expected, p.net_credited, p.net_reversed)
          order by p.at desc, p.order_no desc)
        from (select * from r order by r.at desc, r.order_no desc
          limit least(greatest(coalesce(p_limit, 30), 1), 100) offset greatest(coalesce(p_offset, 0), 0)) p
        join public.sales_teams t on t.id = p.team_id left join public.marketer_memberships m on m.id = p.member_id), '[]'::jsonb)));
end $$;

-- Home: the same expected rule, the deputy's expected share, and what is held from her balance.
alter function public.supervisor_home(uuid, integer) rename to supervisor_home_figures_v1;
alter function public.supervisor_home_figures_v1(uuid, integer) set schema naturecare_private;
revoke all on function naturecare_private.supervisor_home_figures_v1(uuid, integer) from public, anon, authenticated;
create or replace function public.supervisor_home(p_team uuid, p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare base jsonb := naturecare_private.supervisor_home_figures_v1(p_team, p_days);
  t public.sales_teams := naturecare_private.my_team(p_team); me uuid := t.supervisor_auth_id; e jsonb;
begin
  select naturecare_private.supervision_split(sum(gross_expected), 0, 0, sum(deputy_expected), 0, 0, sum(net_expected), 0, 0) into e
  from naturecare_private.supervision_orders(me, array[t.id], clock_timestamp()) where gross_expected <> 0;
  return jsonb_set(base, '{figures}', (base -> 'figures') || jsonb_build_object(
    'expected', (e -> 'net' ->> 'expected')::numeric, 'deputy_expected', (e -> 'deputy' ->> 'expected')::numeric,
    'held', naturecare_private.supervisor_holds(me)));
end $$;

-- The older per-team earnings answer keeps its shape with the same expected rule.
alter function public.supervisor_team_earnings(uuid, integer) rename to supervisor_team_earnings_v1;
alter function public.supervisor_team_earnings_v1(uuid, integer) set schema naturecare_private;
revoke all on function naturecare_private.supervisor_team_earnings_v1(uuid, integer) from public, anon, authenticated;
create or replace function public.supervisor_team_earnings(p_team uuid, p_days integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare base jsonb := naturecare_private.supervisor_team_earnings_v1(p_team, p_days);
  t public.sales_teams := naturecare_private.my_team(p_team);
begin
  return base || jsonb_build_object('expected', (select coalesce(sum(net_expected), 0)
    from naturecare_private.supervision_orders(t.supervisor_auth_id, array[t.id], clock_timestamp())));
end $$;

-- The deputy waits for her share of the carrier orders too.
alter function public.marketer_deputy_space() rename to marketer_deputy_space_v1;
alter function public.marketer_deputy_space_v1() set schema naturecare_private;
revoke all on function naturecare_private.marketer_deputy_space_v1() from public, anon, authenticated;
create or replace function public.marketer_deputy_space()
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare base jsonb := naturecare_private.marketer_deputy_space_v1(); me uuid := naturecare_private.sales_actor();
begin
  return base || jsonb_build_object('waiting', (select coalesce(sum(s.team_deputy_share * (i.qty - i.wallet_returned_qty)), 0)
    from public.order_price_snapshots s join public.order_items i on i.id = s.item_id join public.orders o on o.id = i.order_id
    where s.team_deputy_auth_id = me and naturecare_private.order_awaits_credit(o)));
end $$;

revoke all on function naturecare_private.order_awaits_credit(public.orders), naturecare_private.supervisor_scope(uuid),
  naturecare_private.supervision_orders(uuid, uuid[], timestamptz), naturecare_private.supervisor_holds(uuid),
  naturecare_private.supervision_split(numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric, numeric)
  from public, anon, authenticated;
revoke all on function public.supervisor_earnings(uuid, integer), public.supervisor_earnings_orders(uuid, uuid, integer, text, integer, integer),
  public.supervisor_home(uuid, integer), public.supervisor_team_earnings(uuid, integer), public.marketer_deputy_space() from public, anon;
grant execute on function public.supervisor_earnings(uuid, integer), public.supervisor_earnings_orders(uuid, uuid, integer, text, integer, integer),
  public.supervisor_home(uuid, integer), public.supervisor_team_earnings(uuid, integer), public.marketer_deputy_space() to authenticated;
notify pgrst, 'reload schema';
