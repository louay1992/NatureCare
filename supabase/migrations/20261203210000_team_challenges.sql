-- «تحدّي الفريق»: a challenge a team's supervisor opens for her marketers and pays for from her own balance.
--
-- Money never leaves the earnings ledger and is never created or lost:
--   publish        one `challenge_hold` entry takes the whole prize from the supervisor's available balance, in the
--                  same transaction that opens the challenge. Without enough balance nothing is published.
--   success        `challenge_share` entries pay each marketer her part. The supervisor is not debited again.
--   failure/cancel one `challenge_release` entry gives the whole prize back. 75% of the target is not 75% of the prize.
--   always         prize = still held + paid + released.
-- A marketer's part is prize × her contribution ÷ the real total of contributions, in whole pounds; the pounds left
-- by rounding go to the largest remainders, ties to whoever joined first.
--
-- Nothing here runs inside a delivery: progress is computed from delivered orders when the challenge is read or
-- ticked, so a challenge can never block a captain.
--
-- Off until the administration turns it on, and no prize can be held until it has decided the three policies in
-- `goal_settings` (when a challenge closes, how a sales value is measured, how long before shares are final).
-- Rules that are still the owner's to decide have a conservative default written next to the code that applies it.
begin;
set local lock_timeout = '5s';

alter table naturecare_private.ledger_entries drop constraint ledger_entries_kind_check;
alter table naturecare_private.ledger_entries add constraint ledger_entries_kind_check check (kind in
  ('order_profit', 'order_return', 'admin_deduction', 'admin_reward', 'team_reward_out', 'team_reward_in', 'withdrawal',
   'withdrawal_release', 'personal_order_hold', 'personal_order_release', 'personal_order_refund',
   'challenge_hold', 'challenge_release', 'challenge_share'));

create table naturecare_private.team_challenges (
  id uuid primary key,
  sponsor_id uuid not null references auth.users(id),
  team_id uuid not null references public.sales_teams(id),
  title text not null check (length(btrim(title)) between 1 and 80),
  metric text not null check (metric in ('orders', 'sales_value', 'product_orders', 'product_units')),
  target numeric(12, 2) not null check (target > 0),
  product_id uuid references public.products(id),
  min_qty integer not null default 1 check (min_qty between 1 and 100),
  prize numeric(12, 0) not null check (prize > 0),
  join_closes_at timestamptz not null,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  state text not null default 'draft' check (state in ('draft', 'open', 'reached', 'settled', 'failed', 'cancelled')),
  -- What was announced, copied at publication and never edited afterwards.
  terms jsonb,
  published_at timestamptz,
  reached_at timestamptz,
  settle_due_at timestamptz,
  closed_at timestamptz,
  close_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (join_closes_at <= starts_at and starts_at < ends_at),
  check ((metric in ('product_orders', 'product_units')) = (product_id is not null)),
  check (metric = 'sales_value' or target = trunc(target))
);
create index team_challenges_team on naturecare_private.team_challenges(team_id, created_at desc);
create index team_challenges_sponsor on naturecare_private.team_challenges(sponsor_id, created_at desc);
-- One announced challenge per team at a time, so an order is never counted in two of them.
create unique index team_challenges_live on naturecare_private.team_challenges(team_id) where state in ('open', 'reached');

create table naturecare_private.team_challenge_members (
  challenge_id uuid not null references naturecare_private.team_challenges(id) on delete cascade,
  member_id uuid not null references public.marketer_memberships(id) on delete cascade,
  user_id uuid not null,
  joined_at timestamptz not null default now(),
  primary key (challenge_id, member_id)
);
-- The result of a settled challenge: what each marketer added and what she received.
create table naturecare_private.team_challenge_shares (
  challenge_id uuid not null references naturecare_private.team_challenges(id) on delete cascade,
  member_id uuid not null references public.marketer_memberships(id) on delete cascade,
  user_id uuid not null,
  n integer not null,
  contribution numeric(14, 2) not null check (contribution >= 0),
  share numeric(12, 0) not null check (share >= 0),
  state text not null check (state in ('none', 'paid', 'held', 'released')),
  resolved_at timestamptz,
  resolved_by uuid,
  note text,
  primary key (challenge_id, member_id)
);
-- The orders a settlement counted, kept so a later return can be seen against it.
create table naturecare_private.team_challenge_orders (
  challenge_id uuid not null references naturecare_private.team_challenges(id) on delete cascade,
  order_id uuid not null references public.orders(id) on delete cascade,
  member_id uuid not null,
  amount numeric(14, 2) not null,
  delivered_at timestamptz not null,
  primary key (challenge_id, order_id)
);
create table naturecare_private.team_challenge_events (
  id bigint generated always as identity primary key,
  challenge_id uuid not null references naturecare_private.team_challenges(id) on delete cascade,
  kind text not null,
  at timestamptz not null default now(),
  actor uuid,
  data jsonb
);
create index team_challenge_events_challenge on naturecare_private.team_challenge_events(challenge_id, id);

do $$ declare t text; begin
  foreach t in array array['team_challenges', 'team_challenge_members', 'team_challenge_shares', 'team_challenge_orders',
    'team_challenge_events'] loop
    execute format('alter table naturecare_private.%I enable row level security', t);
    execute format('revoke all on naturecare_private.%I from public, anon, authenticated', t);
  end loop;
end $$;
revoke all on sequence naturecare_private.team_challenge_events_id_seq from public, anon, authenticated;

-- ───────────── who is asking ─────────────
create function naturecare_private.challenge_actor() returns naturecare_private.staff_accounts
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.personal_actor();
begin
  if not coalesce((select team_challenges_enabled from naturecare_private.goal_settings where id), false) then
    raise exception 'تحدّي الفريق غير مفعّل بعد'; end if;
  return a;
end $$;

-- ───────────── sharing the prize ─────────────
-- Whole pounds by the largest remainder. p_parts is in the order that breaks ties (who joined first).
create function naturecare_private.challenge_split(p_prize numeric, p_parts numeric[]) returns numeric[]
language sql immutable set search_path = '' as $$
  with p as (select n, v, sum(v) over () total from unnest(p_parts) with ordinality x(v, n)),
  b as (select n, floor(p_prize * v / total) base, p_prize * v - floor(p_prize * v / total) * total rest from p where total > 0),
  r as (select n, base, row_number() over (order by rest desc, n) place, p_prize - sum(base) over () spare from b)
  select coalesce(array_agg(base + case when place <= spare then 1 else 0 end order by n), '{}'::numeric[]) from r
$$;

-- ───────────── counting ─────────────
-- What each delivered order of a marketer who joined adds, oldest delivery first, with the running total.
-- Defaults that wait for the owner's decision:
--   * only customer orders made through the marketer app count; a marketer's own wallet purchases do not;
--   * only orders created after the challenge started count, so orders already on their way are not held back for it;
--   * an order counts while it is delivered: a returned order adds nothing. Customer orders have no partial return;
--   * an order sent with a shipping company counts once the company has paid for it, as its profit does.
create function naturecare_private.challenge_rows(c naturecare_private.team_challenges)
returns table(member_id uuid, order_id uuid, amount numeric, delivered_at timestamptz, running numeric)
language sql stable security definer set search_path = '' as $$
  with eligible as (
    select o.membership_id member_id, o.id order_id, o.delivered_at,
      (case c.metric
        when 'orders' then 1
        when 'sales_value' then (select sum(i.qty * case c.terms->>'value_basis' when 'customer_invoice' then s.marketer_price + s.marketer_profit
            when 'marketer_price' then s.marketer_price else s.admin_price end)
          from public.order_items i join public.order_price_snapshots s on s.item_id = i.id where i.order_id = o.id)
        when 'product_orders' then case when (select coalesce(sum(i.qty), 0) from public.order_items i
          where i.order_id = o.id and i.product_id = c.product_id) >= c.min_qty then 1 else 0 end
        else (select coalesce(sum(i.qty), 0) from public.order_items i where i.order_id = o.id and i.product_id = c.product_id)
      end)::numeric amount
    from public.orders o
      join naturecare_private.team_challenge_members m on m.challenge_id = c.id and m.member_id = o.membership_id
    where o.order_source = 'marketer_app' and o.status = 'delivered' and o.cod_state in ('not_due', 'settled') and o.created_at >= c.starts_at
      and o.delivered_at >= c.starts_at and o.delivered_at < c.ends_at
      and not exists(select 1 from public.order_items i join public.order_price_snapshots s on s.item_id = i.id
        where i.order_id = o.id and s.team_id is distinct from c.team_id))
  select e.member_id, e.order_id, e.amount, e.delivered_at, sum(e.amount) over (order by e.delivered_at, e.order_id)
  from eligible e where coalesce(e.amount, 0) > 0
$$;

-- The orders that count. When the challenge closes at its target, counting stops with the order that reached it;
-- deliveries are ordered by their time and then their id, so two captains delivering together give one answer.
create function naturecare_private.challenge_counted(c naturecare_private.team_challenges)
returns table(member_id uuid, order_id uuid, amount numeric, delivered_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select r.member_id, r.order_id, r.amount, r.delivered_at from naturecare_private.challenge_rows(c) r
  where c.terms->>'close_policy' is distinct from 'at_target' or r.running - r.amount < c.target
$$;

-- Everyone who joined, in joining order, with what she added. While the challenge runs `estimate` is what she would
-- receive if it closed now with the target reached; after settlement `share` is what she did receive.
create function naturecare_private.challenge_people(c naturecare_private.team_challenges)
returns table(n integer, member_id uuid, user_id uuid, name text, contribution numeric, estimate numeric, share numeric, share_state text)
language plpgsql stable security definer set search_path = '' as $$
declare v_parts numeric[]; v_split numeric[];
begin
  if c.state = 'settled' then
    return query select s.n, s.member_id, s.user_id, mm.name, s.contribution, null::numeric, s.share, s.state
      from naturecare_private.team_challenge_shares s join public.marketer_memberships mm on mm.id = s.member_id
      where s.challenge_id = c.id order by s.n;
    return;
  end if;
  select array_agg(x.contribution order by x.joined_at, x.member_id) into v_parts from (
    select m.member_id, m.joined_at, coalesce((select sum(r.amount) from naturecare_private.challenge_counted(c) r
      where r.member_id = m.member_id), 0) contribution
    from naturecare_private.team_challenge_members m where m.challenge_id = c.id) x;
  if c.state in ('open', 'reached') then v_split := naturecare_private.challenge_split(c.prize, v_parts); end if;
  return query select x.n::integer, x.member_id, x.user_id, mm.name, v_parts[x.n::integer], v_split[x.n::integer], null::numeric, null::text
    from (select m.member_id, m.user_id, row_number() over (order by m.joined_at, m.member_id) n
      from naturecare_private.team_challenge_members m where m.challenge_id = c.id) x
      join public.marketer_memberships mm on mm.id = x.member_id order by x.n;
end $$;

-- ───────────── before publishing ─────────────
-- Is there enough of the product for the target? A check at this moment, never a reservation or a guarantee.
-- The stock is what is free in the warehouses of the provinces the team's marketers sell in. Unknown is not enough.
create function naturecare_private.challenge_stock(c naturecare_private.team_challenges) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_need numeric; v_free numeric; v_houses integer;
begin
  if c.product_id is null then return jsonb_build_object('state', 'not_needed'); end if;
  v_need := c.target * case when c.metric = 'product_orders' then c.min_qty else 1 end;
  select count(*), coalesce(sum((naturecare_private.product_availability(w.id, c.product_id, 1)->>'free')::numeric), 0)
    into v_houses, v_free from public.warehouses w
    where w.province_id in (select m.province_id from public.marketer_memberships m where m.team_id = c.team_id and m.status = 'approved');
  return jsonb_build_object('state', case when v_houses = 0 then 'unknown' when v_free >= v_need then 'ok' else 'short' end,
    'required', v_need, 'free', case when v_houses > 0 then v_free end, 'warehouses', v_houses, 'checked_at', now());
end $$;

-- Everything that stops this draft from being published now, each with the words shown to the supervisor.
create function naturecare_private.challenge_blockers(c naturecare_private.team_challenges) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s naturecare_private.goal_settings; v_out jsonb := '[]'; v_stock jsonb := naturecare_private.challenge_stock(c);
  v_add text[];
begin
  select * into s from naturecare_private.goal_settings where id;
  for v_add in select array[x.code, x.message] from (values
    (1, not s.challenge_funding_enabled, 'funding_off', 'لم تفعّل الإدارة حجز جوائز التحدّيات بعد'),
    (2, s.challenge_close_policy is null, 'policy_close', 'لم تعتمد الإدارة بعد متى يُغلق التحدّي'),
    (3, s.challenge_settle_hours is null, 'policy_settle', 'لم تعتمد الإدارة بعد مهلة تثبيت الجائزة'),
    (4, c.metric = 'sales_value' and s.challenge_value_basis is null, 'policy_value', 'لم تعتمد الإدارة بعد كيف تُحسب قيمة المبيعات'),
    (5, not exists(select 1 from public.sales_teams t where t.id = c.team_id and t.active and t.supervisor_auth_id = c.sponsor_id),
      'not_supervisor', 'التحدّي تفتحه مشرفة الفريق لفريقها'),
    (6, not exists(select 1 from public.marketer_memberships m where m.team_id = c.team_id and m.status = 'approved'),
      'no_marketers', 'لا توجد مسوّقات معتمدات في الفريق'),
    (7, exists(select 1 from naturecare_private.team_challenges o where o.team_id = c.team_id and o.state in ('open', 'reached') and o.id <> c.id),
      'live_exists', 'للفريق تحدٍّ معلن الآن. انتظري انتهاءه'),
    (8, c.join_closes_at <= now(), 'join_past', 'موعد إغلاق الانضمام مضى. اختاري موعداً قادماً'),
    (9, c.ends_at - c.starts_at > make_interval(days => s.challenge_max_days), 'too_long',
      'أقصى مدة للتحدّي ' || s.challenge_max_days || ' يوماً'),
    (10, s.challenge_max_prize is not null and c.prize > s.challenge_max_prize, 'prize_cap',
      'أعلى جائزة مسموحة ' || to_char(s.challenge_max_prize, 'FM999,999,999,999') || ' ل.س'),
    (11, v_stock->>'state' = 'short', 'stock_short', 'المتاح من المنتج لا يغطي هدف التحدّي. خفّضي الهدف أو اختاري منتجاً آخر'),
    (12, v_stock->>'state' = 'unknown', 'stock_unknown', 'تعذّر التحقق من توفر المنتج لفريقك'),
    (13, naturecare_private.ledger_balance(c.sponsor_id) < c.prize, 'balance', 'رصيدك المتاح لا يكفي لحجز الجائزة')
  ) x(n, hit, code, message) where x.hit order by x.n loop
    v_out := v_out || jsonb_build_object('code', v_add[1], 'message', v_add[2]);
  end loop;
  return v_out;
end $$;

-- ───────────── what each person sees ─────────────
-- The supervisor who opened it sees every marketer's contribution and where the prize is. A marketer sees the team's
-- total, the names of who joined, and her own contribution: never another marketer's.
create function naturecare_private.challenge_json(c naturecare_private.team_challenges, p_user uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_mine boolean := c.sponsor_id = p_user; v_now timestamptz := now(); v_doc jsonb;
  v_joined boolean;
  v_rows jsonb; v_total numeric;
begin
  v_doc := jsonb_build_object('id', c.id, 'title', c.title, 'team_id', c.team_id,
    'team', (select t.name from public.sales_teams t where t.id = c.team_id),
    'sponsor', naturecare_private.person_name(c.sponsor_id), 'mine', v_mine,
    'metric', c.metric, 'target', c.target, 'min_qty', c.min_qty,
    'product', (select jsonb_build_object('id', p.id, 'name', p.name) from public.products p where p.id = c.product_id),
    'prize', c.prize, 'currency', 'SYP', 'join_closes_at', c.join_closes_at, 'starts_at', c.starts_at, 'ends_at', c.ends_at,
    'state', c.state, 'close_reason', c.close_reason, 'published_at', c.published_at, 'reached_at', c.reached_at,
    'settle_due_at', c.settle_due_at, 'closed_at', c.closed_at,
    'phase', case when c.state = 'draft' then 'draft' when c.state = 'reached' then 'settling'
      when c.state <> 'open' then 'done' when v_now < c.join_closes_at then 'joining'
      when v_now < c.starts_at then 'waiting' when v_now < c.ends_at then 'running' else 'closing' end);
  v_doc := v_doc || jsonb_build_object('terms', c.terms - 'stock');
  if v_mine then
    v_doc := v_doc || jsonb_build_object('stock', c.terms->'stock', 'hold', (select jsonb_build_object(
        'held', coalesce(-sum(e.amount) filter (where e.kind = 'challenge_hold'), 0),
        'released', coalesce(sum(e.amount) filter (where e.kind = 'challenge_release'), 0),
        'paid', coalesce(sum(e.amount) filter (where e.kind = 'challenge_share'), 0))
      from naturecare_private.ledger_entries e where e.ref_id = c.id and e.kind in ('challenge_hold', 'challenge_release', 'challenge_share')));
  end if;
  v_joined := exists(select 1 from naturecare_private.team_challenge_members m where m.challenge_id = c.id and m.user_id = p_user);
  v_doc := v_doc || jsonb_build_object('joined', v_joined,
    'can_join', not v_joined and not v_mine and c.state = 'open' and v_now < c.join_closes_at,
    'can_leave', v_joined and c.state = 'open' and v_now < c.join_closes_at,
    'members', coalesce((select jsonb_agg(jsonb_build_object('name', mm.name, 'me', m.user_id = p_user) order by m.joined_at, m.member_id)
      from naturecare_private.team_challenge_members m join public.marketer_memberships mm on mm.id = m.member_id
      where m.challenge_id = c.id), '[]'::jsonb));
  if c.state <> 'draft' then
    select coalesce(jsonb_agg(jsonb_build_object('member_id', r.member_id, 'name', r.name, 'me', r.user_id = p_user,
        'contribution', r.contribution, 'estimated_share', r.estimate, 'share', r.share, 'share_state', r.share_state) order by r.n), '[]'::jsonb),
      coalesce(sum(r.contribution), 0) into v_rows, v_total from naturecare_private.challenge_people(c) r;
    v_doc := v_doc || jsonb_build_object('total', v_total, 'percent', least(100, floor(v_total * 100 / c.target))::integer,
      'my', (select x - 'member_id' - 'name' - 'me' from jsonb_array_elements(v_rows) x where (x->>'me')::boolean));
    if v_mine then v_doc := v_doc || jsonb_build_object('rows', v_rows); end if;
  end if;
  return v_doc;
end $$;

create function naturecare_private.challenge_event(p_challenge uuid, p_kind text, p_actor uuid, p_data jsonb) returns void
language sql security definer set search_path = '' as $$
  insert into naturecare_private.team_challenge_events(challenge_id, kind, actor, data) values (p_challenge, p_kind, p_actor, p_data)
$$;

-- ───────────── closing ─────────────
-- Gives the whole prize back to the supervisor, once, and closes the challenge as failed or cancelled.
create function naturecare_private.challenge_release(c naturecare_private.team_challenges, p_state text, p_reason text, p_actor uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform naturecare_private.ledger_add(c.sponsor_id,
    (select a.role from naturecare_private.staff_accounts a where a.user_id = c.sponsor_id), 'challenge_release', c.prize, null, c.id,
    'تحرير جائزة تحدّي: ' || c.title, p_actor, 'challenge:release:' || c.id);
  update naturecare_private.team_challenges set state = p_state, close_reason = p_reason, closed_at = now(), updated_at = now() where id = c.id;
  perform naturecare_private.challenge_event(c.id, p_state, p_actor, jsonb_build_object('reason', p_reason, 'released', c.prize));
  insert into naturecare_private.marketer_notices(member_id, kind, title, body)
    select m.member_id, 'system', 'انتهى تحدّي الفريق',
      '«' || c.title || '»: ' || case when p_state = 'cancelled' then 'أُلغي التحدّي' else 'لم يكتمل الهدف' end || '. لا جائزة تُصرف، وطلباتك وأرباحك كما هي.'
    from naturecare_private.team_challenge_members m where m.challenge_id = c.id;
end $$;

-- Pays the shares. A share that cannot be paid (the marketer's account is not active) stays held for the
-- administration to decide; it is never spread over the others.
-- Storing the counted orders waits for any return of one of them that is still in flight, and afterwards no counted
-- order can be returned before this transaction ends. So the stored set is looked at once more: when it is no longer
-- what the orders say, or it is under the target, nothing is paid and the answer is false. The shares come from the
-- stored set alone, and they add up to the prize or nothing is written.
create function naturecare_private.challenge_settle(c naturecare_private.team_challenges) returns boolean
language plpgsql security definer set search_path = '' as $$
declare r record; v_state text; v_parts numeric[]; v_split numeric[]; v_share numeric;
begin
  insert into naturecare_private.team_challenge_orders(challenge_id, order_id, member_id, amount, delivered_at)
    select c.id, x.order_id, x.member_id, x.amount, x.delivered_at from naturecare_private.challenge_counted(c) x;
  if exists(select 1 from (select o.order_id, o.amount from naturecare_private.team_challenge_orders o where o.challenge_id = c.id) kept
        full join (select x.order_id, x.amount from naturecare_private.challenge_counted(c) x) seen using (order_id)
      where kept.amount is distinct from seen.amount)
    or (select coalesce(sum(o.amount), 0) from naturecare_private.team_challenge_orders o where o.challenge_id = c.id) < c.target then
    delete from naturecare_private.team_challenge_orders where challenge_id = c.id;
    return false;
  end if;
  select array_agg(x.contribution order by x.joined_at, x.member_id) into v_parts from (
    select m.member_id, m.joined_at, coalesce((select sum(o.amount) from naturecare_private.team_challenge_orders o
      where o.challenge_id = c.id and o.member_id = m.member_id), 0) contribution
    from naturecare_private.team_challenge_members m where m.challenge_id = c.id) x;
  v_split := naturecare_private.challenge_split(c.prize, v_parts);
  for r in select x.n::integer n, x.member_id, x.user_id, mm.status, mm.auth_user_id
      from (select m.member_id, m.user_id, row_number() over (order by m.joined_at, m.member_id) n
        from naturecare_private.team_challenge_members m where m.challenge_id = c.id) x
      join public.marketer_memberships mm on mm.id = x.member_id order by x.n loop
    v_share := coalesce(v_split[r.n], 0);
    v_state := case when v_share = 0 then 'none'
      when r.status <> 'approved' or r.auth_user_id is null then 'held'
      else 'paid' end;
    insert into naturecare_private.team_challenge_shares(challenge_id, member_id, user_id, n, contribution, share, state)
      values (c.id, r.member_id, r.user_id, r.n, v_parts[r.n], v_share, v_state);
    if v_state = 'paid' then
      perform naturecare_private.ledger_add(r.user_id, 'marketer', 'challenge_share', v_share, null, c.id,
        'حصتك من جائزة تحدّي: ' || c.title, null, 'challenge:share:' || c.id || ':' || r.member_id);
      insert into naturecare_private.marketer_notices(member_id, kind, title, body)
        values (r.member_id, 'system', 'اكتمل تحدّي الفريق', '«' || c.title || '»: أُضيفت حصتك '
          || to_char(v_share, 'FM999,999,999,999') || ' ل.س إلى رصيدك.');
    end if;
  end loop;
  if (select coalesce(sum(share), 0) from naturecare_private.team_challenge_shares where challenge_id = c.id) <> c.prize then
    raise exception 'تعذّر توزيع جائزة التحدّي كاملة، فلم يُصرف شيء. أعيدي المحاولة.' using errcode = 'P0001';
  end if;
  update naturecare_private.team_challenges set state = 'settled', closed_at = now(), updated_at = now() where id = c.id;
  perform naturecare_private.challenge_event(c.id, 'settled', null, jsonb_build_object(
    'total', (select sum(contribution) from naturecare_private.team_challenge_shares where challenge_id = c.id)));
  return true;
end $$;

-- Moves one challenge to where the delivered orders and the clock put it. It can be called any number of times.
create function naturecare_private.challenge_advance(p_id uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare c naturecare_private.team_challenges; v_now timestamptz := now(); v_total numeric; v_reached timestamptz; v_grace interval;
begin
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  select * into c from naturecare_private.team_challenges where id = p_id for update;
  if c.id is null or c.state not in ('open', 'reached') then return; end if;
  v_grace := make_interval(hours => coalesce((c.terms->>'settle_hours')::integer, 0));
  if v_now >= c.join_closes_at and not exists(select 1 from naturecare_private.team_challenge_members where challenge_id = c.id) then
    perform naturecare_private.challenge_release(c, 'failed', 'no_members', null); return;
  end if;
  select coalesce(sum(r.amount), 0) into v_total from naturecare_private.challenge_counted(c) r;
  if v_total < c.target and v_now >= c.ends_at then
    perform naturecare_private.challenge_release(c, 'failed', 'not_reached', null); return;
  end if;
  -- Terms without a known closing rule close at the end, so a prize is never left waiting for a rule.
  if c.terms->>'close_policy' is distinct from 'at_target' then
    if v_now < c.ends_at then return; end if;
    v_reached := c.ends_at;
  end if;
  if c.terms->>'close_policy' = 'at_target' then
    if v_total < c.target then
      -- A return during the waiting time took it back under the target, and there is still time to reach it again.
      if c.state = 'reached' then
        update naturecare_private.team_challenges set state = 'open', reached_at = null, settle_due_at = null, updated_at = now() where id = c.id;
        perform naturecare_private.challenge_event(c.id, 'reopened', null, jsonb_build_object('total', v_total));
      end if;
      return;
    end if;
    select max(r.delivered_at) into v_reached from naturecare_private.challenge_counted(c) r;
  end if;
  if c.state = 'open' or c.reached_at is distinct from v_reached then
    update naturecare_private.team_challenges set state = 'reached', reached_at = v_reached, settle_due_at = v_reached + v_grace,
      updated_at = now() where id = c.id;
    if c.state = 'open' then perform naturecare_private.challenge_event(c.id, 'reached', null, jsonb_build_object('total', v_total)); end if;
  end if;
  if v_now >= v_reached + v_grace then
    c.state := 'reached';
    -- The orders changed while it was being settled: decide again from what is true now.
    if not naturecare_private.challenge_settle(c) then perform naturecare_private.challenge_advance(p_id); end if;
  end if;
end $$;

-- ───────────── the page ─────────────
create function public.team_challenges() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.personal_actor(); s naturecare_private.goal_settings;
  v_doc jsonb; v_member uuid := case when a.role = 'marketer' then naturecare_private.member_id() end; v_team uuid;
  c naturecare_private.team_challenges; v_list jsonb := '[]';
  v_id uuid;
begin
  select * into s from naturecare_private.goal_settings where id;
  v_doc := jsonb_build_object('enabled', s.team_challenges_enabled);
  if not s.team_challenges_enabled then return v_doc; end if;
  select team_id into v_team from public.marketer_memberships where id = v_member;
  for v_id in select x.id from naturecare_private.team_challenges x where x.state in ('open', 'reached')
      and (x.sponsor_id = a.user_id or x.team_id = v_team) order by x.id loop
    perform naturecare_private.challenge_advance(v_id);
  end loop;
  for c in select * from naturecare_private.team_challenges x
      where (x.sponsor_id = a.user_id and x.close_reason is distinct from 'draft_discarded')
        or (x.team_id = v_team and x.published_at is not null)
      order by (x.state in ('open', 'reached')) desc, x.created_at desc, x.id limit 30 loop
    v_list := v_list || naturecare_private.challenge_json(c, a.user_id);
  end loop;
  v_doc := v_doc || jsonb_build_object('funding_enabled', s.challenge_funding_enabled, 'now', now(),
    'role', case when exists(select 1 from public.sales_teams t where t.active and t.supervisor_auth_id = a.user_id) then 'sponsor'
      when v_team is not null then 'member' else 'none' end,
    'teams', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'name', t.name,
        'marketers', (select count(*) from public.marketer_memberships m where m.team_id = t.id and m.status = 'approved')) order by t.name, t.id)
      from public.sales_teams t where t.active and t.supervisor_auth_id = a.user_id), '[]'::jsonb),
    'policies', jsonb_build_object('close_policy', s.challenge_close_policy, 'value_basis', s.challenge_value_basis,
      'settle_hours', s.challenge_settle_hours, 'max_days', s.challenge_max_days, 'max_prize', s.challenge_max_prize));
  v_doc := v_doc || jsonb_build_object('challenges', v_list);
  return v_doc;
end $$;

-- ───────────── the supervisor ─────────────
-- A draft holds no money and is seen by nobody else. Once published, its terms never change.
create function public.team_challenge_save(p_id uuid, p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); c naturecare_private.team_challenges;
  v_title text := btrim(coalesce(p_data->>'title', '')); v_metric text := p_data->>'metric'; v_team uuid; v_product uuid;
  v_target numeric; v_min integer; v_prize numeric; v_join timestamptz; v_start timestamptz; v_end timestamptz;
begin
  if p_id is null then raise exception 'معرّف التحدّي مطلوب'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'بيانات غير صالحة'; end if;
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  select * into c from naturecare_private.team_challenges where id = p_id for update;
  if c.id is not null and c.sponsor_id <> a.user_id then raise exception 'التحدّي غير موجود'; end if;
  if c.id is not null and c.state <> 'draft' then raise exception 'شروط التحدّي لا تتغير بعد إعلانه'; end if;
  begin
    v_team := coalesce((nullif(p_data->>'team_id', ''))::uuid, (select t.id from public.sales_teams t
      where t.active and t.supervisor_auth_id = a.user_id order by t.name, t.id limit 1));
    v_product := (nullif(p_data->>'product_id', ''))::uuid; v_target := (p_data->>'target')::numeric;
    v_min := coalesce((nullif(p_data->>'min_qty', ''))::integer, 1); v_prize := (p_data->>'prize')::numeric;
    v_join := (p_data->>'join_closes_at')::timestamptz; v_start := (p_data->>'starts_at')::timestamptz; v_end := (p_data->>'ends_at')::timestamptz;
  exception when others then raise exception 'تحققي من الأرقام والمواعيد'; end;
  if not exists(select 1 from public.sales_teams t where t.id = v_team and t.active and t.supervisor_auth_id = a.user_id) then
    raise exception 'التحدّي تفتحه مشرفة الفريق لفريقها'; end if;
  if length(v_title) not between 1 and 80 then raise exception 'اكتبي اسماً قصيراً للتحدّي (حتى 80 حرفاً)'; end if;
  if v_metric is null or v_metric not in ('orders', 'sales_value', 'product_orders', 'product_units') then raise exception 'المقياس غير معروف'; end if;
  if v_target is null or v_target <= 0 or v_target > 1000000000 or (v_metric <> 'sales_value' and v_target <> trunc(v_target)) then
    raise exception 'اكتبي هدف التحدّي برقم صحيح أكبر من صفر'; end if;
  if v_metric in ('product_orders', 'product_units') then
    if not exists(select 1 from public.products p where p.id = v_product and p.active) then raise exception 'اختاري منتج التحدّي'; end if;
    if v_min not between 1 and 100 then raise exception 'أقل كمية في الطلب بين 1 و100'; end if;
  else
    v_product := null; v_min := 1;
  end if;
  if v_prize is null or v_prize <= 0 or v_prize <> trunc(v_prize) or v_prize > 1000000000 then
    raise exception 'اكتبي الجائزة بالليرة رقماً صحيحاً أكبر من صفر'; end if;
  if v_join is null or v_start is null or v_end is null or v_join > v_start or v_start >= v_end then
    raise exception 'المواعيد غير صحيحة: يُغلق الانضمام قبل البداية، والنهاية بعد البداية'; end if;
  if c.id is null and (select count(*) from naturecare_private.team_challenges where sponsor_id = a.user_id and state = 'draft') >= 5 then
    raise exception 'لديك خمس مسودات. احذفي واحدة أو أعلنيها أولاً'; end if;
  insert into naturecare_private.team_challenges(id, sponsor_id, team_id, title, metric, target, product_id, min_qty, prize,
      join_closes_at, starts_at, ends_at)
    values (p_id, a.user_id, v_team, v_title, v_metric, v_target, v_product, v_min, v_prize, v_join, v_start, v_end)
    on conflict (id) do update set team_id = excluded.team_id, title = excluded.title, metric = excluded.metric,
      target = excluded.target, product_id = excluded.product_id, min_qty = excluded.min_qty, prize = excluded.prize,
      join_closes_at = excluded.join_closes_at, starts_at = excluded.starts_at, ends_at = excluded.ends_at, updated_at = now()
    returning * into c;
  return naturecare_private.challenge_json(c, a.user_id);
end $$;

-- What publishing would do, before it is done: the balance before and after the hold, the stock, and what blocks it.
create function public.team_challenge_check(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); c naturecare_private.team_challenges;
  v_balance numeric; v_blockers jsonb; v_marketers integer;
begin
  select * into c from naturecare_private.team_challenges where id = p_id and sponsor_id = a.user_id;
  if c.id is null then raise exception 'التحدّي غير موجود'; end if;
  v_balance := naturecare_private.ledger_balance(a.user_id);
  v_blockers := case when c.state = 'draft' then naturecare_private.challenge_blockers(c) else '[]'::jsonb end;
  select count(*) into v_marketers from public.marketer_memberships m where m.team_id = c.team_id and m.status = 'approved';
  return jsonb_build_object('challenge', naturecare_private.challenge_json(c, a.user_id),
    'balance', jsonb_build_object('available', v_balance, 'prize', c.prize, 'after', v_balance - c.prize, 'enough', v_balance >= c.prize),
    'stock', naturecare_private.challenge_stock(c),
    -- How the prize would be shared in the two extreme cases, so the supervisor knows the rule before she announces.
    'sharing', jsonb_build_object('marketers', v_marketers, 'rule', 'by_contribution',
      'if_equal', case when v_marketers > 0 then (naturecare_private.challenge_split(c.prize, array_fill(1::numeric, array[v_marketers])))[1] end,
      'if_one', c.prize),
    'blockers', v_blockers, 'can_publish', c.state = 'draft' and v_blockers = '[]'::jsonb);
end $$;

-- Announces the challenge and holds its prize in one transaction. Sending it again changes nothing.
create function public.team_challenge_publish(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); c naturecare_private.team_challenges;
  s naturecare_private.goal_settings; v_blockers jsonb;
begin
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  select * into c from naturecare_private.team_challenges where id = p_id and sponsor_id = a.user_id for update;
  if c.id is null then raise exception 'التحدّي غير موجود'; end if;
  if c.state in ('open', 'reached') then return naturecare_private.challenge_json(c, a.user_id); end if;
  if c.state <> 'draft' then raise exception 'انتهى هذا التحدّي'; end if;
  -- The balance is read under the ledger's own lock, so a withdrawal or a purchase cannot spend the prize meanwhile.
  perform pg_advisory_xact_lock(61372, hashtext(a.user_id::text));
  v_blockers := naturecare_private.challenge_blockers(c);
  if v_blockers <> '[]'::jsonb then raise exception '%', v_blockers->0->>'message'; end if;
  select * into s from naturecare_private.goal_settings where id;
  update naturecare_private.team_challenges set state = 'open', published_at = now(), updated_at = now(),
    terms = jsonb_build_object('version', 1, 'metric', c.metric, 'target', c.target, 'product_id', c.product_id, 'min_qty', c.min_qty,
      'prize', c.prize, 'join_closes_at', c.join_closes_at, 'starts_at', c.starts_at, 'ends_at', c.ends_at,
      'close_policy', s.challenge_close_policy, 'value_basis', s.challenge_value_basis, 'settle_hours', s.challenge_settle_hours,
      'counts', jsonb_build_object('source', 'customer_orders', 'new_orders_only', true, 'returned', 'not_counted'),
      'sharing', 'by_contribution', 'stock', naturecare_private.challenge_stock(c))
    where id = c.id returning * into c;
  if not naturecare_private.ledger_add(a.user_id, a.role, 'challenge_hold', -c.prize, null, c.id,
    'حجز جائزة تحدّي: ' || c.title, a.user_id, 'challenge:hold:' || c.id) then raise exception 'تعذّر حجز الجائزة'; end if;
  perform naturecare_private.challenge_event(c.id, 'published', a.user_id, jsonb_build_object('held', c.prize));
  insert into naturecare_private.marketer_notices(member_id, kind, title, body)
    select m.id, 'system', 'تحدٍّ جديد من مشرفتك', '«' || c.title || '»: جائزة ' || to_char(c.prize, 'FM999,999,999,999')
      || ' ل.س تُوزَّع بحسب مساهمة كل مسوّقة. الانضمام اختياري من «أهدافي».'
    from public.marketer_memberships m where m.team_id = c.team_id and m.status = 'approved';
  return naturecare_private.challenge_json(c, a.user_id);
end $$;

-- The supervisor takes back a draft, or a challenge nobody has joined while joining is still open.
create function public.team_challenge_cancel(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); c naturecare_private.team_challenges;
begin
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  select * into c from naturecare_private.team_challenges where id = p_id and sponsor_id = a.user_id for update;
  if c.id is null then raise exception 'التحدّي غير موجود'; end if;
  if c.state = 'draft' then
    update naturecare_private.team_challenges set state = 'cancelled', close_reason = 'draft_discarded', closed_at = now(), updated_at = now()
      where id = c.id returning * into c;
  elsif c.state = 'open' and now() < c.join_closes_at
    and not exists(select 1 from naturecare_private.team_challenge_members where challenge_id = c.id) then
    perform naturecare_private.challenge_release(c, 'cancelled', 'sponsor_before_join', a.user_id);
    select * into c from naturecare_private.team_challenges where id = p_id;
  elsif c.state in ('open', 'reached') then
    raise exception 'انضمّت مسوّقات إلى التحدّي أو أُغلق الانضمام. الإلغاء الآن من الإدارة فقط';
  end if;
  return naturecare_private.challenge_json(c, a.user_id);
end $$;

-- ───────────── the marketer ─────────────
-- Joining is her choice, costs nothing, and is open until the announced time on the server's clock.
create function public.team_challenge_join(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); v_member uuid := naturecare_private.member_id();
  c naturecare_private.team_challenges;
begin
  if a.role <> 'marketer' or v_member is null then raise exception 'الانضمام للمسوّقات المعتمدات في الفريق'; end if;
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  select x.* into c from naturecare_private.team_challenges x join public.marketer_memberships m on m.team_id = x.team_id
    where x.id = p_id and m.id = v_member and x.published_at is not null for update of x;
  if c.id is null then raise exception 'التحدّي غير موجود'; end if;
  if c.sponsor_id = a.user_id then raise exception 'لا تنضمّين إلى تحدٍّ تموّلينه أنتِ'; end if;
  if not exists(select 1 from naturecare_private.team_challenge_members where challenge_id = c.id and member_id = v_member) then
    if c.state <> 'open' or now() >= c.join_closes_at then raise exception 'انتهى وقت الانضمام إلى هذا التحدّي'; end if;
    insert into naturecare_private.team_challenge_members(challenge_id, member_id, user_id) values (c.id, v_member, a.user_id);
    perform naturecare_private.challenge_event(c.id, 'joined', a.user_id, null);
  end if;
  return naturecare_private.challenge_json(c, a.user_id);
end $$;

create function public.team_challenge_leave(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare a naturecare_private.staff_accounts := naturecare_private.challenge_actor(); v_member uuid := naturecare_private.member_id();
  c naturecare_private.team_challenges;
begin
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  select x.* into c from naturecare_private.team_challenges x join public.marketer_memberships m on m.team_id = x.team_id
    where x.id = p_id and m.id = v_member and x.published_at is not null for update of x;
  if c.id is null then raise exception 'التحدّي غير موجود'; end if;
  if exists(select 1 from naturecare_private.team_challenge_members where challenge_id = c.id and member_id = v_member) then
    if c.state <> 'open' or now() >= c.join_closes_at then raise exception 'أُغلق الانضمام، وقائمة المشاركات ثابتة الآن'; end if;
    delete from naturecare_private.team_challenge_members where challenge_id = c.id and member_id = v_member;
    perform naturecare_private.challenge_event(c.id, 'left', a.user_id, null);
  end if;
  return naturecare_private.challenge_json(c, a.user_id);
end $$;

-- ───────────── administration ─────────────
-- Every challenge with where its prize is, and signals for a person to look at. A signal is evidence, not a verdict:
-- nothing here blocks, takes money back or punishes.
create function public.admin_team_challenges() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare c naturecare_private.team_challenges; v_list jsonb := '[]'; v_id uuid; v_doc jsonb; v_signals jsonb;
begin
  if not public.is_admin() then raise exception 'هذا الإجراء للإدارة فقط'; end if;
  for v_id in select id from naturecare_private.team_challenges where state in ('open', 'reached') order by id loop
    perform naturecare_private.challenge_advance(v_id);
  end loop;
  for c in select * from naturecare_private.team_challenges where published_at is not null
      order by (state in ('open', 'reached')) desc, created_at desc, id limit 200 loop
    v_doc := naturecare_private.challenge_json(c, c.sponsor_id);
    select coalesce(jsonb_agg(x.signal), '[]'::jsonb) into v_signals from (
      select jsonb_build_object('code', 'returned_after_settlement', 'count', count(*)) signal
        from naturecare_private.team_challenge_orders o join public.orders r on r.id = o.order_id and r.status = 'returned'
        where o.challenge_id = c.id having count(*) > 0
      union all select jsonb_build_object('code', 'one_marketer_most', 'share', max(s.share))
        from naturecare_private.team_challenge_shares s where s.challenge_id = c.id having count(*) > 1 and max(s.share) >= c.prize * 0.8
      union all select jsonb_build_object('code', 'share_held', 'count', count(*))
        from naturecare_private.team_challenge_shares s where s.challenge_id = c.id and s.state = 'held' having count(*) > 0) x;
    v_list := v_list || (v_doc || jsonb_build_object('signals', v_signals, 'events', coalesce((select jsonb_agg(jsonb_build_object(
        'kind', e.kind, 'at', e.at, 'actor', case when e.actor is not null then naturecare_private.person_name(e.actor) end, 'data', e.data) order by e.id)
      from naturecare_private.team_challenge_events e where e.challenge_id = c.id and e.kind not in ('joined', 'left')), '[]'::jsonb)));
  end loop;
  return jsonb_build_object('settings', naturecare_private.goal_settings_json(), 'challenges', v_list,
    'held_total', (select coalesce(-sum(e.amount), 0) from naturecare_private.ledger_entries e
      where e.kind in ('challenge_hold', 'challenge_release', 'challenge_share')));
end $$;

-- The administration stops an announced challenge for a written reason. The whole prize goes back to the supervisor.
create function public.admin_team_challenge_cancel(p_id uuid, p_reason text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare c naturecare_private.team_challenges; v_reason text := btrim(coalesce(p_reason, ''));
begin
  if not public.is_admin() then raise exception 'هذا الإجراء للإدارة فقط'; end if;
  if length(v_reason) not between 5 and 300 then raise exception 'اكتب سبب الإلغاء (من 5 إلى 300 حرف)'; end if;
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  select * into c from naturecare_private.team_challenges where id = p_id for update;
  if c.id is null or c.state = 'draft' then raise exception 'التحدّي غير موجود'; end if;
  if c.state not in ('open', 'reached') then return false; end if;
  perform naturecare_private.challenge_release(c, 'cancelled', v_reason, public.current_business_auth_id());
  return true;
end $$;

-- A share that could not be paid: the administration pays it to the marketer or gives it back to the supervisor.
create function public.admin_team_challenge_share(p_id uuid, p_member uuid, p_action text, p_reason text) returns boolean
language plpgsql security definer set search_path = '' as $$
declare c naturecare_private.team_challenges; s naturecare_private.team_challenge_shares; v_reason text := btrim(coalesce(p_reason, ''));
  v_actor uuid := public.current_business_auth_id();
begin
  if not public.is_admin() then raise exception 'هذا الإجراء للإدارة فقط'; end if;
  if p_action is null or p_action not in ('pay', 'release') then raise exception 'إجراء غير معروف'; end if;
  if length(v_reason) not between 5 and 300 then raise exception 'اكتب السبب (من 5 إلى 300 حرف)'; end if;
  perform pg_advisory_xact_lock(61377, hashtext(p_id::text));
  select * into c from naturecare_private.team_challenges where id = p_id;
  select * into s from naturecare_private.team_challenge_shares where challenge_id = p_id and member_id = p_member for update;
  if c.id is null or s.member_id is null then raise exception 'الحصة غير موجودة'; end if;
  if s.state <> 'held' then return false; end if;
  if p_action = 'pay' then
    perform naturecare_private.ledger_add(s.user_id, 'marketer', 'challenge_share', s.share, null, c.id,
      'حصتك من جائزة تحدّي: ' || c.title, v_actor, 'challenge:share:' || c.id || ':' || s.member_id);
  else
    perform naturecare_private.ledger_add(c.sponsor_id, (select a.role from naturecare_private.staff_accounts a where a.user_id = c.sponsor_id),
      'challenge_release', s.share, null, c.id, 'تحرير حصة غير مصروفة من تحدّي: ' || c.title, v_actor,
      'challenge:release:' || c.id || ':' || s.member_id);
  end if;
  update naturecare_private.team_challenge_shares set state = case p_action when 'pay' then 'paid' else 'released' end,
    resolved_at = now(), resolved_by = v_actor, note = v_reason where challenge_id = p_id and member_id = p_member;
  perform naturecare_private.challenge_event(c.id, 'share_' || p_action, v_actor, jsonb_build_object('member_id', p_member, 'share', s.share, 'reason', v_reason));
  return true;
end $$;

-- For the scheduler: moves every announced challenge. Reading a challenge does the same for the ones it shows.
create function public.team_challenges_tick() returns integer
language plpgsql security definer set search_path = '' as $$
declare v_id uuid; v_n integer := 0;
begin
  -- Always in the same order, so two runs never wait for each other. A challenge that cannot be moved is undone alone
  -- and recorded once for the administration; the others still move.
  for v_id in select id from naturecare_private.team_challenges where state in ('open', 'reached') order by id loop
    begin
      perform naturecare_private.challenge_advance(v_id); v_n := v_n + 1;
    exception when others then
      if not exists(select 1 from naturecare_private.team_challenge_events where challenge_id = v_id and kind = 'stuck') then
        perform naturecare_private.challenge_event(v_id, 'stuck', null, jsonb_build_object('error', sqlerrm));
      end if;
    end;
  end loop;
  return v_n;
end $$;

-- ───────────── the statement shows what is held for challenges ─────────────
alter function naturecare_private.statement_json(uuid) rename to statement_json_before_challenges;
create function naturecare_private.statement_json(p_user uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.statement_json_before_challenges(p_user) || jsonb_build_object('challenge_held',
    coalesce((select -sum(e.amount) from naturecare_private.ledger_entries e
      where e.kind in ('challenge_hold', 'challenge_release', 'challenge_share')
        and e.ref_id in (select id from naturecare_private.team_challenges where sponsor_id = p_user)), 0))
$$;

do $$ declare f text; begin
  foreach f in array array['challenge_actor()', 'challenge_split(numeric,numeric[])', 'challenge_rows(naturecare_private.team_challenges)',
    'challenge_counted(naturecare_private.team_challenges)', 'challenge_people(naturecare_private.team_challenges)',
    'challenge_stock(naturecare_private.team_challenges)', 'challenge_blockers(naturecare_private.team_challenges)',
    'challenge_json(naturecare_private.team_challenges,uuid)', 'challenge_event(uuid,text,uuid,jsonb)',
    'challenge_release(naturecare_private.team_challenges,text,text,uuid)', 'challenge_settle(naturecare_private.team_challenges)',
    'challenge_advance(uuid)', 'statement_json(uuid)', 'statement_json_before_challenges(uuid)'] loop
    execute format('revoke all on function naturecare_private.%s from public, anon, authenticated', f);
  end loop;
  foreach f in array array['team_challenges()', 'team_challenge_save(uuid,jsonb)', 'team_challenge_check(uuid)',
    'team_challenge_publish(uuid)', 'team_challenge_cancel(uuid)', 'team_challenge_join(uuid)', 'team_challenge_leave(uuid)',
    'admin_team_challenges()', 'admin_team_challenge_cancel(uuid,text)', 'admin_team_challenge_share(uuid,uuid,text,text)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
revoke all on function public.team_challenges_tick() from public, anon, authenticated;
grant execute on function public.team_challenges_tick() to service_role;

-- Every ten minutes, so a prize is shared or returned on time even when nobody opens the page. With no announced
-- challenge the run reads one empty index and stops.
do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('naturecare-team-challenges', '*/10 * * * *', 'select public.team_challenges_tick()');
  end if;
exception when others then raise notice 'pg_cron unavailable: challenges move when their page or the console list is read';
end $$;

notify pgrst, 'reload schema';
commit;
