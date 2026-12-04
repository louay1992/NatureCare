-- «أهدافي»: the personal goal of a sales account (marketer, supervisor, manager or deputy).
--
-- A goal stores what its owner wrote (name, private reason, target, period) and nothing about money. Progress is
-- derived on every read from records that already exist: the earnings ledger for a profit goal, delivered orders for
-- an orders goal. Nothing is reserved, saved or invested, so a goal can never change a balance.
--   confirmed  profit the ledger credited in the period, order by order, minus what a return took back from that order
--   expected   the owner's share of orders not yet credited. It is shown apart and is never inside the percentage
-- Withdrawals, rewards, deductions and holds are not earned profit and never move a goal.
-- The whole section is off until the administration turns it on (`goal_settings.personal_goals_enabled`).
begin;
set local lock_timeout = '5s';

-- ───────────── settings: one row, read and written through RPCs only ─────────────
-- The three policy columns of the team challenge stay null until the administration decides them; a challenge cannot
-- hold money while one of them is undecided (see the team challenge migration).
create table naturecare_private.goal_settings (
  id boolean primary key default true check (id),
  personal_goals_enabled boolean not null default false,
  team_challenges_enabled boolean not null default false,
  challenge_funding_enabled boolean not null default false,
  challenge_close_policy text check (challenge_close_policy in ('at_target', 'at_end')),
  challenge_value_basis text check (challenge_value_basis in ('company_price', 'marketer_price', 'customer_invoice')),
  challenge_settle_hours integer check (challenge_settle_hours between 0 and 720),
  challenge_max_days integer not null default 31 check (challenge_max_days between 1 and 92),
  challenge_max_prize numeric(12, 0) check (challenge_max_prize > 0),
  updated_at timestamptz not null default now(),
  check (not challenge_funding_enabled or (team_challenges_enabled and challenge_close_policy is not null
    and challenge_value_basis is not null and challenge_settle_hours is not null))
);
insert into naturecare_private.goal_settings default values;

create table naturecare_private.personal_goals (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null check (length(btrim(title)) between 1 and 80),
  reason text check (reason is null or length(reason) between 1 and 140),
  icon text not null default 'target' check (icon ~ '^[a-z][a-z0-9-]{0,23}$'),
  metric text not null check (metric in ('profit', 'orders')),
  target numeric(12, 2) not null check (target > 0 and target <= 1000000000),
  starts_on date not null,
  ends_on date not null,
  state text not null default 'active' check (state in ('active', 'paused', 'archived')),
  is_primary boolean not null default false,
  reached_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (ends_on >= starts_on and ends_on - starts_on <= 366),
  check (metric <> 'orders' or target = trunc(target))
);
create index personal_goals_user on naturecare_private.personal_goals(user_id, state, created_at);
create unique index personal_goals_primary on naturecare_private.personal_goals(user_id) where is_primary and state <> 'archived';

-- The moment a milestone was first seen crossed. A later return lowers the result but never deletes the moment.
create table naturecare_private.personal_goal_events (
  goal_id uuid not null references naturecare_private.personal_goals(id) on delete cascade,
  kind text not null check (kind in ('quarter', 'half', 'three_quarters', 'reached')),
  at timestamptz not null default now(),
  value numeric(12, 2) not null,
  target numeric(12, 2) not null,
  seen_at timestamptz,
  primary key (goal_id, kind)
);
create table naturecare_private.personal_goal_changes (
  id bigint generated always as identity primary key,
  goal_id uuid not null references naturecare_private.personal_goals(id) on delete cascade,
  at timestamptz not null default now(),
  before jsonb not null,
  after jsonb not null
);
create index personal_goal_changes_goal on naturecare_private.personal_goal_changes(goal_id, id);

create table naturecare_private.goal_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  path text check (path in ('start', 'returning', 'growth')),
  rhythm smallint[] not null default '{}',
  updated_at timestamptz not null default now()
);
create table naturecare_private.goal_plans (
  user_id uuid not null references auth.users(id) on delete cascade,
  rule text not null check (rule in ('followup_due', 'postpone_day', 'stock_wait')),
  enabled boolean not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, rule)
);
create table naturecare_private.goal_plan_log (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  rule text not null,
  enabled boolean not null,
  at timestamptz not null default now()
);
create index goal_plan_log_user on naturecare_private.goal_plan_log(user_id, id);

-- A marketer asks her supervisor for help. The request never carries the goal's name, reason or amounts; when she
-- chooses to share, it carries a percentage and the days left, copied at that moment.
create table naturecare_private.goal_support_requests (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  member_id uuid not null references public.marketer_memberships(id) on delete cascade,
  team_id uuid not null references public.sales_teams(id),
  reason text not null check (reason in ('stock', 'delivery', 'customers', 'pricing', 'plan', 'other')),
  note text not null default '' check (length(note) <= 300),
  shared jsonb,
  created_at timestamptz not null default now(),
  closed_at timestamptz,
  closed_by uuid
);
create index goal_support_team on naturecare_private.goal_support_requests(team_id, created_at desc);
create index goal_support_user on naturecare_private.goal_support_requests(user_id, created_at desc);

do $$ declare t text; begin
  foreach t in array array['goal_settings', 'personal_goals', 'personal_goal_events', 'personal_goal_changes',
    'goal_profiles', 'goal_plans', 'goal_plan_log', 'goal_support_requests'] loop
    execute format('alter table naturecare_private.%I enable row level security', t);
    execute format('revoke all on naturecare_private.%I from public, anon, authenticated', t);
  end loop;
end $$;
revoke all on sequence naturecare_private.personal_goal_changes_id_seq, naturecare_private.goal_plan_log_id_seq from public, anon, authenticated;
create trigger commerce_audit after insert or update on naturecare_private.goal_settings
  for each row execute function naturecare_private.audit_commerce_change();

-- ───────────── administration ─────────────
create function naturecare_private.goal_settings_json() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('personal_goals_enabled', s.personal_goals_enabled,
    'team_challenges_enabled', s.team_challenges_enabled, 'challenge_funding_enabled', s.challenge_funding_enabled,
    'challenge_close_policy', s.challenge_close_policy, 'challenge_value_basis', s.challenge_value_basis,
    'challenge_settle_hours', s.challenge_settle_hours, 'challenge_max_days', s.challenge_max_days,
    'challenge_max_prize', s.challenge_max_prize, 'updated_at', s.updated_at)
  from naturecare_private.goal_settings s where s.id
$$;

-- Counts only: the administration never reads a personal goal.
create function naturecare_private.goal_usage_json() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'goals', (select count(*) from naturecare_private.personal_goals where state <> 'archived'),
    'owners', (select count(distinct user_id) from naturecare_private.personal_goals where state <> 'archived'),
    'support_open', (select count(*) from naturecare_private.goal_support_requests where closed_at is null))
$$;

create function public.admin_goal_settings() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_doc jsonb;
begin
  if not public.is_admin() then raise exception 'هذا الإجراء للإدارة فقط'; end if;
  v_doc := naturecare_private.goal_settings_json();
  v_doc := v_doc || jsonb_build_object('usage', naturecare_private.goal_usage_json());
  return v_doc;
end $$;

-- Only the keys present in p_data change; a policy key sent as null goes back to «undecided».
create function public.admin_goal_settings_save(p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s naturecare_private.goal_settings;
begin
  if not public.is_admin() then raise exception 'هذا الإجراء للإدارة فقط'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'بيانات غير صالحة'; end if;
  select * into s from naturecare_private.goal_settings where id for update;
  if p_data ? 'personal_goals_enabled' then s.personal_goals_enabled := coalesce((p_data->>'personal_goals_enabled')::boolean, false); end if;
  if p_data ? 'team_challenges_enabled' then s.team_challenges_enabled := coalesce((p_data->>'team_challenges_enabled')::boolean, false); end if;
  if p_data ? 'challenge_funding_enabled' then s.challenge_funding_enabled := coalesce((p_data->>'challenge_funding_enabled')::boolean, false); end if;
  if p_data ? 'challenge_close_policy' then s.challenge_close_policy := nullif(p_data->>'challenge_close_policy', ''); end if;
  if p_data ? 'challenge_value_basis' then s.challenge_value_basis := nullif(p_data->>'challenge_value_basis', ''); end if;
  if p_data ? 'challenge_settle_hours' then s.challenge_settle_hours := (nullif(p_data->>'challenge_settle_hours', ''))::integer; end if;
  if p_data ? 'challenge_max_days' then s.challenge_max_days := coalesce((nullif(p_data->>'challenge_max_days', ''))::integer, 31); end if;
  if p_data ? 'challenge_max_prize' then s.challenge_max_prize := (nullif(p_data->>'challenge_max_prize', ''))::numeric; end if;
  if s.challenge_close_policy is not null and s.challenge_close_policy not in ('at_target', 'at_end') then raise exception 'سياسة إغلاق التحدّي غير معروفة'; end if;
  if s.challenge_value_basis is not null and s.challenge_value_basis not in ('company_price', 'marketer_price', 'customer_invoice') then raise exception 'أساس قيمة المبيعات غير معروف'; end if;
  if s.challenge_settle_hours is not null and s.challenge_settle_hours not between 0 and 720 then raise exception 'مهلة التسوية بين 0 و720 ساعة'; end if;
  if s.challenge_max_days not between 1 and 92 then raise exception 'أقصى مدة للتحدّي بين يوم و92 يوماً'; end if;
  if s.challenge_max_prize is not null and (s.challenge_max_prize <= 0 or s.challenge_max_prize <> trunc(s.challenge_max_prize)) then raise exception 'سقف الجائزة رقم صحيح أكبر من صفر'; end if;
  if s.challenge_funding_enabled and not (s.team_challenges_enabled and s.challenge_close_policy is not null
    and s.challenge_value_basis is not null and s.challenge_settle_hours is not null) then
    raise exception 'لا يُفعَّل حجز الجوائز قبل تفعيل تحدّي الفريق واعتماد سياسة الإغلاق وأساس القيمة ومهلة التسوية';
  end if;
  update naturecare_private.goal_settings set personal_goals_enabled = s.personal_goals_enabled,
    team_challenges_enabled = s.team_challenges_enabled, challenge_funding_enabled = s.challenge_funding_enabled,
    challenge_close_policy = s.challenge_close_policy, challenge_value_basis = s.challenge_value_basis,
    challenge_settle_hours = s.challenge_settle_hours, challenge_max_days = s.challenge_max_days,
    challenge_max_prize = s.challenge_max_prize, updated_at = now() where id;
  return naturecare_private.goal_settings_json();
end $$;

-- ───────────── measurement ─────────────
-- Orders in which the person has a share: her own as a marketer, her team's as a supervisor, manager or deputy.
create function naturecare_private.goal_person_orders(p_user uuid) returns setof uuid
language sql stable security definer set search_path = '' as $$
  select distinct i.order_id from public.order_items i join public.order_price_snapshots s on s.item_id = i.id
    left join public.marketer_memberships m on m.id = s.membership_id
  where m.auth_user_id = p_user or s.supervisor_auth_id = p_user or s.manager_auth_id = p_user or s.deputy_auth_id = p_user
$$;

-- Customer orders of the person that have not been credited to her yet: still on their way, or a shipment whose
-- money has not come back from the carrier.
create function naturecare_private.goal_waiting(p_user uuid)
returns table(order_id uuid, order_no bigint, status text, created_at timestamptz, amount numeric)
language sql stable security definer set search_path = '' as $$
  select o.id, o.order_no, o.status, o.created_at, sh.amount
  from public.orders o
    join lateral (select sum(x.amount) amount from naturecare_private.order_shares(o.id) x where x.user_id = p_user) sh on true
  where o.id in (select naturecare_private.goal_person_orders(p_user))
    and o.order_source = 'marketer_app' and o.status not in ('cancelled', 'returned')
    and (o.status <> 'delivered' or (o.fulfillment_type = 'shipping' and o.cod_state in ('not_due', 'due_from_carrier')))
    and not exists(select 1 from naturecare_private.ledger_entries e
      where e.order_id = o.id and e.user_id = p_user and e.kind = 'order_profit')
$$;

-- What each order added to a profit goal: the profit credited inside the period and what a return took back from
-- that same order, whenever the return happened.
create function naturecare_private.goal_profit_rows(p_user uuid, p_from timestamptz, p_to timestamptz)
returns table(order_id uuid, credited numeric, credited_at timestamptz, reversed numeric, reversed_at timestamptz, reversal_reason text)
language sql stable security definer set search_path = '' as $$
  select c.order_id, c.credited, c.credited_at, coalesce(r.reversed, 0), r.reversed_at, r.reason
  from (select e.order_id, sum(e.amount) credited, min(e.created_at) credited_at
        from naturecare_private.ledger_entries e
        where e.user_id = p_user and e.kind = 'order_profit' and e.order_id is not null
          and e.created_at >= p_from and e.created_at < p_to group by e.order_id) c
    left join lateral (select sum(e.amount) reversed, max(e.created_at) reversed_at,
        (array_agg(e.reason order by e.created_at desc, e.id desc))[1] reason
      from naturecare_private.ledger_entries e
      where e.user_id = p_user and e.kind = 'order_return' and e.order_id = c.order_id) r on true
$$;

create function naturecare_private.goal_progress(g naturecare_private.personal_goals) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_from timestamptz := naturecare_private.day_start(g.starts_on);
  v_to timestamptz := naturecare_private.day_start(g.ends_on + 1); v_today date := naturecare_private.today();
  v_confirmed numeric := 0; v_orders integer := 0; v_expected numeric := 0; v_expected_orders integer := 0; v_running boolean;
begin
  v_running := v_today between g.starts_on and g.ends_on;
  if g.metric = 'profit' then
    select coalesce(sum(r.credited + r.reversed), 0), count(*) filter (where r.credited + r.reversed > 0)
      into v_confirmed, v_orders from naturecare_private.goal_profit_rows(g.user_id, v_from, v_to) r;
    if v_running then
      select coalesce(sum(w.amount), 0), count(*) into v_expected, v_expected_orders
        from naturecare_private.goal_waiting(g.user_id) w where coalesce(w.amount, 0) > 0;
    end if;
  end if;
  if g.metric = 'orders' then
    select count(*) into v_orders from public.orders o
      where o.id in (select naturecare_private.goal_person_orders(g.user_id)) and o.order_source = 'marketer_app'
        and o.status = 'delivered' and o.delivered_at >= v_from and o.delivered_at < v_to;
    v_confirmed := v_orders;
    if v_running then
      select count(*) into v_expected_orders from public.orders o
        where o.id in (select naturecare_private.goal_person_orders(g.user_id)) and o.order_source = 'marketer_app'
          and o.status not in ('delivered', 'cancelled', 'returned');
      v_expected := v_expected_orders;
    end if;
  end if;
  v_confirmed := greatest(v_confirmed, 0);
  return jsonb_build_object('confirmed', v_confirmed, 'orders', v_orders, 'expected', v_expected,
    'expected_orders', v_expected_orders, 'remaining', greatest(g.target - v_confirmed, 0),
    -- Rounded down, so 99.6% never reads as reached.
    'percent', least(100, floor(v_confirmed * 100 / g.target))::integer);
end $$;

-- Records each milestone the first time it is seen crossed. Paused and archived goals record nothing.
create function naturecare_private.goal_sync_events(g naturecare_private.personal_goals, p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare v_confirmed numeric := (p->>'confirmed')::numeric; k record;
begin
  if g.state <> 'active' or v_confirmed <= 0 then return; end if;
  for k in select * from (values ('quarter', 0.25), ('half', 0.5), ('three_quarters', 0.75), ('reached', 1)) v(kind, part) loop
    if v_confirmed >= g.target * k.part then
      insert into naturecare_private.personal_goal_events(goal_id, kind, value, target)
        values (g.id, k.kind, v_confirmed, g.target) on conflict do nothing;
    end if;
  end loop;
  if v_confirmed >= g.target and g.reached_at is null then
    update naturecare_private.personal_goals set reached_at = now() where id = g.id and reached_at is null;
  end if;
end $$;

create function naturecare_private.goal_json(g naturecare_private.personal_goals) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare p jsonb := naturecare_private.goal_progress(g); v_today date := naturecare_private.today(); v_doc jsonb;
begin
  v_doc := jsonb_build_object('id', g.id, 'title', g.title, 'reason', g.reason, 'icon', g.icon, 'metric', g.metric,
    'target', g.target, 'currency', case when g.metric = 'profit' then 'SYP' end,
    'starts_on', g.starts_on, 'ends_on', g.ends_on, 'state', g.state, 'is_primary', g.is_primary,
    'phase', case when v_today < g.starts_on then 'upcoming' when v_today > g.ends_on then 'ended' else 'running' end,
    'days_total', g.ends_on - g.starts_on + 1,
    'days_left', case when v_today > g.ends_on then 0 else g.ends_on - greatest(v_today, g.starts_on) + 1 end,
    'created_at', g.created_at, 'updated_at', g.updated_at) || p;
  perform naturecare_private.goal_sync_events(g, p);
  v_doc := v_doc || jsonb_build_object(
    'reached_at', (select reached_at from naturecare_private.personal_goals where id = g.id),
    'events', coalesce((select jsonb_agg(jsonb_build_object('kind', e.kind, 'at', e.at, 'value', e.value,
        'target', e.target, 'seen', e.seen_at is not null)
        order by array_position(array['quarter', 'half', 'three_quarters', 'reached'], e.kind))
      from naturecare_private.personal_goal_events e where e.goal_id = g.id), '[]'::jsonb));
  return v_doc;
end $$;

-- The person's last thirty days and the thirty before them: the only base an estimate may use.
create function naturecare_private.goal_baseline(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  with span as (select now() - interval '30 days' recent, now() - interval '60 days' older),
  net as (select r.credited_at, r.credited + r.reversed amount
    from span, naturecare_private.goal_profit_rows(p_user, span.older, now()) r where r.credited + r.reversed > 0)
  select jsonb_build_object('days', 30,
    'orders', count(*) filter (where n.credited_at >= span.recent),
    'profit', coalesce(sum(n.amount) filter (where n.credited_at >= span.recent), 0),
    'mean_profit', round(sum(n.amount) filter (where n.credited_at >= span.recent)
      / nullif(count(*) filter (where n.credited_at >= span.recent), 0), 2),
    'previous', jsonb_build_object('orders', count(*) filter (where n.credited_at < span.recent),
      'profit', coalesce(sum(n.amount) filter (where n.credited_at < span.recent), 0)))
  from span left join net n on true group by span.recent
$$;

-- Where each open order of a marketer waits. Every order is in one place only, the first that applies:
--   stock     a product it needs is short            yours     the customer did not answer and she has not followed up
--   customer  the customer asked for a later time     admin     no captain has it yet
--   delivery  it is with the captain
create function naturecare_private.goal_open_orders(p_member uuid)
returns table(order_id uuid, order_no bigint, control text, source text, source_id uuid, at timestamptz)
language sql stable security definer set search_path = '' as $$
  select o.id, o.order_no,
    case when h.at is not null then 'stock' when f.id is not null then 'yours' when pf.id is not null then 'customer'
      when o.captain_id is null then 'admin' else 'delivery' end,
    case when h.at is not null then 'stock_hold' when f.id is not null then 'order_followup'
      when pf.id is not null then 'postponement' else 'order' end,
    case when h.at is not null then null when f.id is not null then f.id when pf.id is not null then pf.id end,
    case when h.at is not null then h.at when f.id is not null then f.opened_at when pf.id is not null then pf.due_at
      else coalesce(o.status_at, o.created_at) end
  from public.orders o
    left join lateral (select min(x.eta) at from public.order_stock_holds x where x.order_id = o.id and x.resolved_at is null) h on true
    left join lateral (select x.id, x.opened_at from naturecare_private.marketer_followups x
      where x.order_id = o.id and x.closed_at is null and o.status = 'no_answer' limit 1) f on true
    left join lateral (select x.id, coalesce(x.deliver_from, x.due_at) due_at from naturecare_private.order_followups x
      where x.order_id = o.id and x.kind = 'postpone' and x.status = 'open' order by x.due_at limit 1) pf on true
  where p_member is not null and o.membership_id = p_member and o.order_source = 'marketer_app'
    and o.status not in ('delivered', 'cancelled', 'returned')
$$;

-- ───────────── the page ─────────────
create function naturecare_private.goals_home_json(a naturecare_private.staff_accounts) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v_member uuid := case when a.role = 'marketer' then naturecare_private.member_id() end;
  s naturecare_private.goal_settings; v_doc jsonb; v_today date := naturecare_private.today();
  g naturecare_private.personal_goals; v_goals jsonb := '[]';
  v_balance jsonb;
begin
  select * into s from naturecare_private.goal_settings where id;
  v_doc := jsonb_build_object('enabled', s.personal_goals_enabled, 'challenges_enabled', s.team_challenges_enabled, 'role', a.role);
  if not s.personal_goals_enabled then return v_doc; end if;
  v_doc := v_doc || jsonb_build_object('today', v_today);
  for g in select * from naturecare_private.personal_goals where user_id = a.user_id and state <> 'archived'
      order by is_primary desc, created_at, id loop
    v_goals := v_goals || naturecare_private.goal_json(g);
  end loop;
  for g in select * from naturecare_private.personal_goals where user_id = a.user_id and state = 'archived'
      order by updated_at desc, id limit 20 loop
    v_goals := v_goals || naturecare_private.goal_json(g);
  end loop;
  v_doc := v_doc || jsonb_build_object('goals', v_goals, 'limit', 5);
  -- A step is offered only where a record says there is something she can do: nothing is invented.
  select jsonb_build_object('yours', count(*) filter (where x.control = 'yours'),
      'customer', count(*) filter (where x.control = 'customer'), 'delivery', count(*) filter (where x.control = 'delivery'),
      'stock', count(*) filter (where x.control = 'stock'), 'admin', count(*) filter (where x.control = 'admin'))
    into v_balance from naturecare_private.goal_open_orders(v_member) x;
  v_doc := v_doc || jsonb_build_object('balance', v_balance, 'actions',
    coalesce((select jsonb_agg(jsonb_build_object('id', x.source || ':' || coalesce(x.source_id, x.order_id)::text,
        'kind', case x.control when 'yours' then 'decision' else 'stock' end, 'control', x.control,
        'order_id', x.order_id, 'order_no', x.order_no, 'source', x.source, 'at', x.at) order by x.at, x.order_no)
      from naturecare_private.goal_open_orders(v_member) x where x.control in ('yours', 'stock')), '[]'::jsonb));
  v_doc := v_doc || jsonb_build_object('baseline', naturecare_private.goal_baseline(a.user_id));
  v_doc := v_doc || jsonb_build_object('profile', coalesce((select jsonb_build_object('path', p.path, 'rhythm', to_jsonb(p.rhythm))
    from naturecare_private.goal_profiles p where p.user_id = a.user_id), jsonb_build_object('path', null, 'rhythm', '[]'::jsonb)));
  -- An «if … then …» plan is her own commitment. `due` counts the records that meet its «if» now; it is never work done.
  v_doc := v_doc || jsonb_build_object('plans', (select jsonb_agg(jsonb_build_object('rule', r.rule,
      'enabled', coalesce(p.enabled, false), 'since', p.updated_at,
      'due', case r.rule when 'followup_due' then (v_balance->>'yours')::integer when 'stock_wait' then (v_balance->>'stock')::integer
        else (select count(*) from naturecare_private.goal_open_orders(v_member) x
          where x.control = 'customer' and (x.at at time zone 'Asia/Damascus')::date <= v_today) end) order by r.n)
    from (values (1, 'followup_due'), (2, 'postpone_day'), (3, 'stock_wait')) r(n, rule)
      left join naturecare_private.goal_plans p on p.user_id = a.user_id and p.rule = r.rule));
  v_doc := v_doc || jsonb_build_object(
    'support', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'reason', r.reason, 'note', r.note,
        'shared', r.shared is not null, 'created_at', r.created_at, 'closed_at', r.closed_at) order by r.created_at desc, r.id)
      from (select * from naturecare_private.goal_support_requests where user_id = a.user_id
        order by created_at desc, id limit 10) r), '[]'::jsonb),
    'support_inbox_open', (select count(*) from naturecare_private.goal_support_requests r
      join public.sales_teams t on t.id = r.team_id and t.supervisor_auth_id = a.user_id where r.closed_at is null));
  return v_doc;
end $$;

create function public.goals_home() returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  return naturecare_private.goals_home_json(naturecare_private.personal_actor());
end $$;

-- The owner of a live section, or an error. Every write and every detail read starts here.
create function naturecare_private.goal_actor() returns naturecare_private.staff_accounts
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.personal_actor();
begin
  if not coalesce((select personal_goals_enabled from naturecare_private.goal_settings where id), false) then
    raise exception 'قسم «أهدافي» غير مفعّل بعد'; end if;
  return a;
end $$;

-- Creates a goal or edits one. The client chooses the id, so sending the same save again changes nothing.
-- The measure and the start never change after creation: a different measure or start is a different goal.
create function public.goal_save(p_id uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.goal_actor();
  g naturecare_private.personal_goals; v_today date := naturecare_private.today();
  v_title text := btrim(coalesce(p_data->>'title', '')); v_reason text := nullif(btrim(coalesce(p_data->>'reason', '')), '');
  v_icon text := coalesce(nullif(p_data->>'icon', ''), 'target'); v_metric text := p_data->>'metric';
  v_target numeric; v_start date; v_end date; v_before jsonb; v_after jsonb;
begin
  if p_id is null then raise exception 'معرّف الهدف مطلوب'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'بيانات غير صالحة'; end if;
  perform pg_advisory_xact_lock(61378, hashtext(a.user_id::text));
  select * into g from naturecare_private.personal_goals where id = p_id for update;
  if g.id is not null and (g.user_id <> a.user_id or g.state = 'archived') then raise exception 'الهدف غير موجود'; end if;
  if length(v_title) not between 1 and 80 then raise exception 'اكتبي اسماً قصيراً لهدفك (حتى 80 حرفاً)'; end if;
  if v_reason is not null and length(v_reason) > 140 then raise exception 'سبب الهدف حتى 140 حرفاً'; end if;
  if v_icon !~ '^[a-z][a-z0-9-]{0,23}$' then raise exception 'الرمز غير معروف'; end if;
  if v_metric is null or v_metric not in ('profit', 'orders') then raise exception 'المقياس غير معروف'; end if;
  begin
    v_target := (p_data->>'target')::numeric; v_start := (p_data->>'starts_on')::date; v_end := (p_data->>'ends_on')::date;
  exception when others then raise exception 'تحققي من قيمة الهدف وتاريخي الفترة'; end;
  if v_target is null or v_target <= 0 or v_target > 1000000000 or (v_metric = 'orders' and v_target <> trunc(v_target)) then
    raise exception 'اكتبي قيمة الهدف برقم أكبر من صفر'; end if;
  if v_start is null or v_end is null or v_end < v_start or v_end - v_start > 366 then
    raise exception 'الفترة غير صحيحة: من يوم إلى سنة، والنهاية بعد البداية'; end if;
  if g.id is null and (v_end < v_today or v_start < v_today - 31 or v_start > v_today + 62) then
    raise exception 'الفترة غير صحيحة: تبدأ قريباً من اليوم وتنتهي اليوم أو بعده'; end if;
  if g.id is null and (select count(*) from naturecare_private.personal_goals where user_id = a.user_id and state <> 'archived') >= 5 then
    raise exception 'تتابعين خمسة أهداف كحد أقصى. أرشفي هدفاً لتضيفي غيره'; end if;
  if g.id is null then
    insert into naturecare_private.personal_goals(id, user_id, title, reason, icon, metric, target, starts_on, ends_on, is_primary)
      values (p_id, a.user_id, v_title, v_reason, v_icon, v_metric, round(v_target, 2), v_start, v_end,
        not exists(select 1 from naturecare_private.personal_goals where user_id = a.user_id and is_primary and state <> 'archived'));
  end if;
  if g.id is not null then
    if v_metric <> g.metric or v_start <> g.starts_on then raise exception 'المقياس وتاريخ البداية لا يتغيران بعد إنشاء الهدف'; end if;
    v_before := jsonb_build_object('title', g.title, 'reason', g.reason, 'icon', g.icon, 'target', g.target, 'ends_on', g.ends_on);
    v_after := jsonb_build_object('title', v_title, 'reason', v_reason, 'icon', v_icon, 'target', round(v_target, 2), 'ends_on', v_end);
    if v_before <> v_after then
      update naturecare_private.personal_goals set title = v_title, reason = v_reason, icon = v_icon, target = round(v_target, 2),
        ends_on = v_end, updated_at = now() where id = p_id;
      insert into naturecare_private.personal_goal_changes(goal_id, before, after) values (p_id, v_before, v_after);
    end if;
  end if;
  return naturecare_private.goals_home_json(a);
end $$;

create function public.goal_action(p_id uuid, p_action text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.goal_actor(); g naturecare_private.personal_goals;
begin
  perform pg_advisory_xact_lock(61378, hashtext(a.user_id::text));
  select * into g from naturecare_private.personal_goals where id = p_id and user_id = a.user_id for update;
  if g.id is null then raise exception 'الهدف غير موجود'; end if;
  if p_action is null or p_action not in ('pause', 'resume', 'archive', 'primary') then raise exception 'إجراء غير معروف'; end if;
  if g.state = 'archived' and p_action <> 'archive' then raise exception 'الهدف في الأرشيف'; end if;
  if p_action = 'primary' then
    update naturecare_private.personal_goals set is_primary = false where user_id = a.user_id and is_primary and id <> p_id;
    update naturecare_private.personal_goals set is_primary = true, updated_at = now() where id = p_id and not is_primary;
  end if;
  if p_action = 'pause' then
    update naturecare_private.personal_goals set state = 'paused', updated_at = now() where id = p_id and state = 'active';
  end if;
  if p_action = 'resume' then
    update naturecare_private.personal_goals set state = 'active', updated_at = now() where id = p_id and state = 'paused';
  end if;
  if p_action = 'archive' and g.state <> 'archived' then
    update naturecare_private.personal_goals set state = 'archived', is_primary = false, updated_at = now() where id = p_id;
    -- The page always has one goal in front while any goal is live.
    if g.is_primary then
      update naturecare_private.personal_goals set is_primary = true where id = (
        select id from naturecare_private.personal_goals where user_id = a.user_id and state <> 'archived'
        order by (state = 'active') desc, created_at, id limit 1);
    end if;
  end if;
  return naturecare_private.goals_home_json(a);
end $$;

-- She saw the celebration of these milestones; it is never played twice.
create function public.goal_seen(p_id uuid, p_kinds text[]) returns boolean
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.goal_actor();
begin
  if not exists(select 1 from naturecare_private.personal_goals where id = p_id and user_id = a.user_id) then
    raise exception 'الهدف غير موجود'; end if;
  update naturecare_private.personal_goal_events set seen_at = now()
    where goal_id = p_id and seen_at is null and kind = any(coalesce(p_kinds, '{}'));
  return true;
end $$;

create function public.goal_details(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.goal_actor(); g naturecare_private.personal_goals;
  v_from timestamptz; v_to timestamptz; v_rows jsonb := '[]'; v_waiting jsonb := '[]'; v_doc jsonb; v_running boolean;
begin
  select * into g from naturecare_private.personal_goals where id = p_id and user_id = a.user_id;
  if g.id is null then raise exception 'الهدف غير موجود'; end if;
  v_from := naturecare_private.day_start(g.starts_on); v_to := naturecare_private.day_start(g.ends_on + 1);
  v_running := naturecare_private.today() between g.starts_on and g.ends_on;
  if g.metric = 'profit' then
    select coalesce(jsonb_agg(jsonb_build_object('order_id', r.order_id, 'order_no', o.order_no, 'status', o.status,
        'amount', r.credited, 'at', r.credited_at,
        'state', case when r.reversed = 0 then 'confirmed' when r.credited + r.reversed > 0 then 'partly_reversed' else 'reversed' end,
        'reversal', case when r.reversed <> 0 then jsonb_build_object('amount', r.reversed, 'at', r.reversed_at, 'reason', r.reversal_reason) end)
        order by r.credited_at desc, o.order_no desc), '[]'::jsonb) into v_rows
      from (select * from naturecare_private.goal_profit_rows(a.user_id, v_from, v_to) order by credited_at desc limit 200) r
        join public.orders o on o.id = r.order_id;
    if v_running then
      select coalesce(jsonb_agg(jsonb_build_object('order_id', w.order_id, 'order_no', w.order_no, 'status', w.status,
          'amount', w.amount, 'at', w.created_at) order by w.created_at desc), '[]'::jsonb) into v_waiting
        from naturecare_private.goal_waiting(a.user_id) w where coalesce(w.amount, 0) > 0;
    end if;
  end if;
  -- An order counts while it is delivered; one that was delivered in the period and came back shows as reversed.
  if g.metric = 'orders' then
    select coalesce(jsonb_agg(jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'status', o.status, 'amount', 1,
        'at', o.delivered_at, 'state', case when o.status = 'delivered' then 'confirmed' else 'reversed' end,
        'reversal', case when o.status = 'returned' then jsonb_build_object('amount', -1, 'at', coalesce(o.status_at, o.delivered_at),
          'reason', 'مرتجع طلب رقم ' || o.order_no) end) order by o.delivered_at desc, o.order_no desc), '[]'::jsonb) into v_rows
      from (select o.* from public.orders o where o.id in (select naturecare_private.goal_person_orders(a.user_id))
          and o.order_source = 'marketer_app' and o.status in ('delivered', 'returned')
          and o.delivered_at >= v_from and o.delivered_at < v_to order by o.delivered_at desc limit 200) o;
    if v_running then
      select coalesce(jsonb_agg(jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'status', o.status, 'amount', 1,
          'at', o.created_at) order by o.created_at desc), '[]'::jsonb) into v_waiting
        from public.orders o where o.id in (select naturecare_private.goal_person_orders(a.user_id))
          and o.order_source = 'marketer_app' and o.status not in ('delivered', 'cancelled', 'returned');
    end if;
  end if;
  v_doc := jsonb_build_object('goal', naturecare_private.goal_json(g), 'rows', v_rows, 'waiting', v_waiting);
  v_doc := v_doc || jsonb_build_object('changes', coalesce((select jsonb_agg(jsonb_build_object('at', c.at,
      'before', c.before - 'reason', 'after', c.after - 'reason') order by c.id desc)
    from naturecare_private.personal_goal_changes c where c.goal_id = g.id), '[]'::jsonb));
  return v_doc;
end $$;

-- ───────────── preference: path, weekly rhythm, «if … then …» plans ─────────────
create function public.goal_profile_save(p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.goal_actor(); v_path text; v_days smallint[];
begin
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'بيانات غير صالحة'; end if;
  select path, rhythm into v_path, v_days from naturecare_private.goal_profiles where user_id = a.user_id;
  if p_data ? 'path' then
    v_path := nullif(p_data->>'path', '');
    if v_path is not null and v_path not in ('start', 'returning', 'growth') then raise exception 'المسار غير معروف'; end if;
  end if;
  if p_data ? 'rhythm' then
    if jsonb_typeof(p_data->'rhythm') <> 'array' or jsonb_array_length(p_data->'rhythm') > 7
      or exists(select 1 from jsonb_array_elements(p_data->'rhythm') d
        where jsonb_typeof(d) <> 'number' or d::text !~ '^[0-6]$')
      or (select count(distinct d::text) from jsonb_array_elements(p_data->'rhythm') d) <> jsonb_array_length(p_data->'rhythm')
    then raise exception 'الأيام غير صحيحة'; end if;
    select coalesce(array_agg(d::text::smallint order by d::text::smallint), '{}') into v_days from jsonb_array_elements(p_data->'rhythm') d;
  end if;
  insert into naturecare_private.goal_profiles(user_id, path, rhythm) values (a.user_id, v_path, coalesce(v_days, '{}'))
    on conflict (user_id) do update set path = excluded.path, rhythm = excluded.rhythm, updated_at = now();
  return naturecare_private.goals_home_json(a);
end $$;

create function public.goal_plan_set(p_rule text, p_enabled boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.goal_actor(); v_on boolean := coalesce(p_enabled, false);
begin
  if p_rule is null or p_rule not in ('followup_due', 'postpone_day', 'stock_wait') then raise exception 'خطة غير معروفة'; end if;
  perform pg_advisory_xact_lock(61378, hashtext(a.user_id::text));
  if v_on is distinct from coalesce((select enabled from naturecare_private.goal_plans where user_id = a.user_id and rule = p_rule), false) then
    insert into naturecare_private.goal_plans(user_id, rule, enabled) values (a.user_id, p_rule, v_on)
      on conflict (user_id, rule) do update set enabled = excluded.enabled, updated_at = now();
    insert into naturecare_private.goal_plan_log(user_id, rule, enabled) values (a.user_id, p_rule, v_on);
  end if;
  return naturecare_private.goals_home_json(a);
end $$;

-- ───────────── asking the supervisor for help ─────────────
create function public.goal_support_request(p_id uuid, p_reason text, p_note text, p_share boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.goal_actor(); v_member uuid := naturecare_private.member_id();
  v_team uuid; g naturecare_private.personal_goals; v_shared jsonb; p jsonb; r naturecare_private.goal_support_requests;
  v_note text := btrim(coalesce(p_note, ''));
begin
  if p_id is null then raise exception 'معرّف الطلب مطلوب'; end if;
  if a.role <> 'marketer' or v_member is null then raise exception 'طلب الدعم متاح للمسوّقة من مشرفة فريقها'; end if;
  if p_reason is null or p_reason not in ('stock', 'delivery', 'customers', 'pricing', 'plan', 'other') then raise exception 'السبب غير معروف'; end if;
  if length(v_note) > 300 then raise exception 'الملاحظة حتى 300 حرف'; end if;
  perform pg_advisory_xact_lock(61378, hashtext(a.user_id::text));
  select * into r from naturecare_private.goal_support_requests where id = p_id;
  if r.id is not null then
    if r.user_id <> a.user_id then raise exception 'الطلب غير موجود'; end if;
    return naturecare_private.goals_home_json(a);
  end if;
  if (select count(*) from naturecare_private.goal_support_requests where user_id = a.user_id and closed_at is null) >= 3 then
    raise exception 'لديك ثلاثة طلبات دعم مفتوحة. انتظري ردّ مشرفتك عليها أولاً'; end if;
  select team_id into v_team from public.marketer_memberships where id = v_member;
  if coalesce(p_share, false) then
    select * into g from naturecare_private.personal_goals where user_id = a.user_id and is_primary and state <> 'archived';
    if g.id is not null then
      p := naturecare_private.goal_json(g);
      v_shared := jsonb_build_object('percent', p->'percent', 'remaining_days', p->'days_left');
    end if;
  end if;
  insert into naturecare_private.goal_support_requests(id, user_id, member_id, team_id, reason, note, shared)
    values (p_id, a.user_id, v_member, v_team, p_reason, v_note, v_shared);
  return naturecare_private.goals_home_json(a);
end $$;

-- The supervisor of the marketer's team reads what was asked: a name, a reason, a note, and the share she allowed.
create function public.goal_support_inbox() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.goal_actor();
begin
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'member_id', r.member_id, 'name', m.name, 'team', t.name,
      'reason', r.reason, 'note', r.note, 'shared', r.shared, 'created_at', r.created_at, 'closed_at', r.closed_at)
      order by (r.closed_at is not null), r.created_at desc, r.id)
    from (select x.* from naturecare_private.goal_support_requests x join public.sales_teams t on t.id = x.team_id
        where t.supervisor_auth_id = a.user_id order by (x.closed_at is not null), x.created_at desc, x.id limit 100) r
      join public.sales_teams t on t.id = r.team_id join public.marketer_memberships m on m.id = r.member_id), '[]'::jsonb);
end $$;

create function public.goal_support_close(p_id uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.goal_actor();
begin
  if not exists(select 1 from naturecare_private.goal_support_requests r join public.sales_teams t on t.id = r.team_id
    where r.id = p_id and t.supervisor_auth_id = a.user_id) then raise exception 'الطلب غير موجود'; end if;
  update naturecare_private.goal_support_requests set closed_at = now(), closed_by = a.user_id where id = p_id and closed_at is null;
  return true;
end $$;

do $$ declare f text; begin
  foreach f in array array['goal_settings_json()', 'goal_usage_json()', 'goal_person_orders(uuid)', 'goal_waiting(uuid)',
    'goal_profit_rows(uuid,timestamptz,timestamptz)', 'goal_progress(naturecare_private.personal_goals)',
    'goal_sync_events(naturecare_private.personal_goals,jsonb)', 'goal_json(naturecare_private.personal_goals)',
    'goal_baseline(uuid)', 'goal_open_orders(uuid)', 'goals_home_json(naturecare_private.staff_accounts)', 'goal_actor()'] loop
    execute format('revoke all on function naturecare_private.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['admin_goal_settings()', 'admin_goal_settings_save(jsonb)', 'goals_home()', 'goal_save(uuid,jsonb)',
    'goal_action(uuid,text)', 'goal_seen(uuid,text[])', 'goal_details(uuid)', 'goal_profile_save(jsonb)',
    'goal_plan_set(text,boolean)', 'goal_support_request(uuid,text,text,boolean)', 'goal_support_inbox()',
    'goal_support_close(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
