-- Captain 3.4: one custody ledger with balance before and after every entry, the captain's financial centre and
-- statements, pickup requests in every state, call reminders and postponement, an order edit log with revisions that
-- guard delivery, administration decisions, round closing statements and the captain's server-side settings.
--
-- Rules kept:
-- * Custody = collected from delivered orders − what was handed to the administration − pickup payouts. A pickup
--   payout takes its full amount (net to the marketer + the captain's fee) once. Delivery fees and pickup fees are the
--   captain's wages and are not custody.
-- * Postponement and reminders never change prices, profits, fees, reservations or custody; they are not a new order
--   status (installed apps keep working); the order keeps its real status.
-- * Closing a round records a statement only: it never moves cash or stock.
begin;

-- ───────────────────────── 1. Custody ledger ─────────────────────────
create table naturecare_private.custody_entries (
  seq bigserial primary key,
  captain_id uuid not null references public.captains(id),
  at timestamptz not null,
  kind text not null check (kind in ('collection','collection_reversal','collection_adjust','admin_payment',
    'pickup_payout','payment_reversal')),
  amount numeric(14,2) not null check (amount <> 0),
  currency text not null,
  order_id uuid,
  payment_id uuid,
  withdrawal_id uuid,
  note text,
  source text not null default 'live' check (source in ('live','backfill')),
  created_at timestamptz not null default clock_timestamp()
);
create index custody_entries_captain_time on naturecare_private.custody_entries(captain_id, at, seq);
create index custody_entries_order on naturecare_private.custody_entries(order_id) where order_id is not null;
alter table naturecare_private.custody_entries enable row level security;
revoke all on naturecare_private.custody_entries from public, anon, authenticated;

create function naturecare_private.currency_label() returns text
language sql stable security definer set search_path = '' as $$
  select coalesce(nullif((select value from public.settings where key = 'currency'), ''), 'ل.س')
$$;

-- What a delivered order adds to custody: the amount fixed at delivery.
create function naturecare_private.order_custody_value(p_owed numeric, p_items numeric) returns numeric
language sql immutable set search_path = '' as $$ select coalesce(p_owed, p_items, 0) $$;

-- History as it stands: every delivered order at its delivery time, every payment at its time. The sum equals the
-- balance the system has shown so far; earlier returns and corrections are already reflected in the current values.
insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, order_id, note, source)
select o.captain_id, coalesce(o.delivered_at, o.status_at, o.created_at), 'collection',
  naturecare_private.order_custody_value(o.owed_amount, o.items_total), naturecare_private.currency_label(), o.id,
  'تحصيل الطلب #' || o.order_no, 'backfill'
from public.orders o
where o.status = 'delivered' and o.captain_id is not null
  and naturecare_private.order_custody_value(o.owed_amount, o.items_total) <> 0;

insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, payment_id, withdrawal_id, note, source)
select p.captain_id, p.created_at, case when p.kind = 'withdrawal' then 'pickup_payout' else 'admin_payment' end,
  -p.amount, naturecare_private.currency_label(), p.id, p.withdrawal_id, p.note, 'backfill'
from public.captain_payments p;

create function naturecare_private.trg_custody_order() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  old_c uuid; new_c uuid; old_v numeric := 0; new_v numeric := 0; cur text := naturecare_private.currency_label();
  ref text := '#' || new.order_no;
begin
  if tg_op = 'UPDATE' and old.status = 'delivered' then
    old_c := old.captain_id; old_v := naturecare_private.order_custody_value(old.owed_amount, old.items_total);
  end if;
  if new.status = 'delivered' then
    new_c := new.captain_id; new_v := naturecare_private.order_custody_value(new.owed_amount, new.items_total);
  end if;
  if old_c is not distinct from new_c and old_v = new_v then return null; end if;
  if old_c is not null and old_c is distinct from new_c then
    if old_v <> 0 then
      insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, order_id, note)
      values (old_c, clock_timestamp(), 'collection_reversal', -old_v, cur, new.id,
        case when new.status = 'returned' then 'إرجاع الطلب ' when new.status = 'cancelled' then 'إلغاء الطلب '
          else 'عكس تحصيل الطلب ' end || ref);
    end if;
    old_c := null; old_v := 0;
  end if;
  if new_c is not null and new_v - old_v <> 0 then
    insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, order_id, note)
    values (new_c, clock_timestamp(), case when old_c is null then 'collection' else 'collection_adjust' end,
      new_v - old_v, cur, new.id, case when old_c is null then 'تحصيل الطلب ' else 'تصحيح تحصيل الطلب ' end || ref);
  end if;
  return null;
end $$;
create trigger nc_custody_order after insert or update of status, owed_amount, items_total, captain_id on public.orders
  for each row execute function naturecare_private.trg_custody_order();

create function naturecare_private.trg_custody_payment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cur text := naturecare_private.currency_label();
begin
  if tg_op in ('UPDATE','DELETE') then
    insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, payment_id, withdrawal_id, note)
    values (old.captain_id, clock_timestamp(), 'payment_reversal', old.amount, cur, old.id, old.withdrawal_id,
      'إلغاء دفعة مسجلة');
  end if;
  if tg_op in ('INSERT','UPDATE') then
    insert into naturecare_private.custody_entries(captain_id, at, kind, amount, currency, payment_id, withdrawal_id, note)
    values (new.captain_id, clock_timestamp(), case when new.kind = 'withdrawal' then 'pickup_payout' else 'admin_payment' end,
      -new.amount, cur, new.id, new.withdrawal_id, new.note);
  end if;
  return null;
end $$;
create trigger nc_custody_payment after insert or delete or update of amount, captain_id on public.captain_payments
  for each row execute function naturecare_private.trg_custody_payment();

-- The ledger of one captain with the balance after each entry (time, then sequence).
create function naturecare_private.custody_rows(p_captain uuid)
returns table(seq bigint, at timestamptz, kind text, amount numeric, currency text, order_id uuid, payment_id uuid,
  withdrawal_id uuid, note text, source text, balance_after numeric)
language sql stable security definer set search_path = '' as $$
  select e.seq, e.at, e.kind, e.amount, e.currency, e.order_id, e.payment_id, e.withdrawal_id, e.note, e.source,
    sum(e.amount) over (partition by e.currency order by e.at, e.seq rows unbounded preceding)
  from naturecare_private.custody_entries e where e.captain_id = p_captain
$$;

create function naturecare_private.custody_balance(p_captain uuid, p_until timestamptz default null) returns numeric
language sql stable security definer set search_path = '' as $$
  select coalesce(sum(amount), 0) from naturecare_private.custody_entries
  where captain_id = p_captain and (p_until is null or at < p_until)
$$;

create function naturecare_private.custody_title(p_kind text) returns text
language sql immutable set search_path = '' as $$
  select case p_kind
    when 'collection' then 'تحصيل طلب'
    when 'collection_reversal' then 'عكس تحصيل'
    when 'collection_adjust' then 'تصحيح تحصيل'
    when 'admin_payment' then 'تسديد للإدارة'
    when 'pickup_payout' then 'صرف طلب قبض'
    when 'payment_reversal' then 'إلغاء دفعة'
    else p_kind end
$$;

create function naturecare_private.day_start(p_day date) returns timestamptz
language sql immutable set search_path = '' as $$ select (p_day::timestamp at time zone 'Asia/Damascus') $$;

create function naturecare_private.today() returns date
language sql stable set search_path = '' as $$ select (now() at time zone 'Asia/Damascus')::date $$;

-- One ledger row as the apps read it (balance before and after, references, party).
create function naturecare_private.custody_row_json(p_seq bigint, p_at timestamptz, p_kind text, p_amount numeric,
  p_currency text, p_order uuid, p_payment uuid, p_withdrawal uuid, p_note text, p_source text, p_after numeric)
returns jsonb language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('seq', p_seq, 'at', p_at, 'kind', p_kind, 'title', naturecare_private.custody_title(p_kind),
    'amount', p_amount, 'currency', p_currency, 'direction', case when p_amount > 0 then 'in' else 'out' end,
    'before', p_after - p_amount, 'after', p_after, 'note', p_note, 'source', p_source, 'status', 'posted',
    'order_id', p_order, 'order_no', (select order_no from public.orders where id = p_order),
    'party', coalesce((select customer_name from public.orders where id = p_order),
      (select coalesce(w.recipient_name, naturecare_private.person_name(w.user_id)) from naturecare_private.withdrawals w where w.id = p_withdrawal),
      case when p_kind in ('admin_payment','payment_reversal') then 'الإدارة' end),
    'withdrawal_id', p_withdrawal,
    'request_no', (select request_no from naturecare_private.withdrawals where id = p_withdrawal),
    'fee', (select fee from naturecare_private.withdrawals where id = p_withdrawal),
    'net', (select amount - fee from naturecare_private.withdrawals where id = p_withdrawal),
    'payment_id', p_payment)
$$;

-- ───────────────────────── 2. Financial centre ─────────────────────────
create function public.captain_account_overview(p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.my_captain_id(); d1 date := coalesce(p_from, naturecare_private.today());
  d2 date := coalesce(p_to, p_from, naturecare_private.today()); t1 timestamptz; t2 timestamptz; result jsonb;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if d2 < d1 or d2 - d1 > 400 then raise exception 'اختر فترة صحيحة لا تتجاوز سنة'; end if;
  t1 := naturecare_private.day_start(d1); t2 := naturecare_private.day_start(d2 + 1);
  with r as (select * from naturecare_private.custody_rows(me)),
  p as (select * from r where at >= t1 and at < t2)
  select jsonb_build_object(
    'currency', naturecare_private.currency_label(),
    'balance', naturecare_private.custody_balance(me),
    'as_of', now(), 'from', d1, 'to', d2,
    'opening', naturecare_private.custody_balance(me, t1),
    'closing', naturecare_private.custody_balance(me, t2),
    'flow', jsonb_build_object('count', (select count(*) from p),
      'in', coalesce((select sum(amount) from p where amount > 0), 0),
      'out', coalesce((select -sum(amount) from p where amount < 0), 0),
      'net', coalesce((select sum(amount) from p), 0)),
    'orders', (select jsonb_build_object('count', count(*), 'value', coalesce(sum(o.total), 0),
        'collected', coalesce(sum(naturecare_private.order_custody_value(o.owed_amount, o.items_total)), 0))
      from public.orders o where o.captain_id = me and o.status = 'delivered' and o.delivered_at >= t1 and o.delivered_at < t2),
    'pickups', (select jsonb_build_object('count', count(*), 'deducted', coalesce(sum(w.amount), 0),
        'net', coalesce(sum(w.amount - w.fee), 0), 'fees', coalesce(sum(w.fee), 0))
      from naturecare_private.withdrawals w where w.delivered_by_captain = me and w.status = 'paid'
        and w.decided_at >= t1 and w.decided_at < t2),
    'payments', (select jsonb_build_object('count', count(*), 'total', coalesce(-sum(amount), 0)) from p where kind = 'admin_payment'),
    'wages', jsonb_build_object(
      'delivery', (select coalesce(sum(o.delivery_fee), 0) from public.orders o where o.captain_id = me and o.status = 'delivered'
        and o.delivered_at >= t1 and o.delivered_at < t2),
      'pickup', (select coalesce(sum(w.fee), 0) from naturecare_private.withdrawals w where w.delivered_by_captain = me
        and w.status = 'paid' and w.decided_at >= t1 and w.decided_at < t2),
      'paid', null),
    'adjustments', (select jsonb_build_object('count', count(*), 'total', coalesce(sum(amount), 0)) from p
      where kind in ('collection_reversal','collection_adjust','payment_reversal')),
    'days', (select coalesce(jsonb_agg(jsonb_build_object('day', g::date,
        'delivered', (select count(*) from public.orders o where o.captain_id = me and o.status = 'delivered'
          and o.delivered_at >= naturecare_private.day_start(g::date) and o.delivered_at < naturecare_private.day_start(g::date + 1)))
        order by g), '[]'::jsonb) from generate_series(greatest(d1, d2 - 6), d2, interval '1 day') g),
    'recent', (select coalesce(jsonb_agg(naturecare_private.custody_row_json(seq, at, kind, amount, currency, order_id, payment_id,
        withdrawal_id, note, source, balance_after) order by at desc, seq desc), '[]'::jsonb)
      from (select * from r order by at desc, seq desc limit 5) x),
    'backfilled_until', (select max(at) from r where source = 'backfill')
  ) into result;
  return result;
end $$;

-- The ledger for a day or a period: opening, totals of the whole period, the filtered page with balances before and
-- after taken from the full ledger, and the totals of the filtered rows.
create function public.captain_custody_log(p_from date default null, p_to date default null, p_kind text default null,
  p_direction text default null, p_search text default '', p_desc boolean default false, p_offset integer default 0,
  p_limit integer default 50) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := public.my_captain_id(); d1 date := coalesce(p_from, naturecare_private.today());
  d2 date := coalesce(p_to, p_from, naturecare_private.today()); t1 timestamptz; t2 timestamptz;
  q text := lower(btrim(coalesce(p_search, ''))); lim integer := least(greatest(coalesce(p_limit, 50), 1), 500);
  result jsonb;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if d2 < d1 or d2 - d1 > 400 then raise exception 'اختر فترة صحيحة لا تتجاوز سنة'; end if;
  if p_direction is not null and p_direction not in ('in','out') then raise exception 'اتجاه غير صالح'; end if;
  t1 := naturecare_private.day_start(d1); t2 := naturecare_private.day_start(d2 + 1);
  with r as (select * from naturecare_private.custody_rows(me) where at >= t1 and at < t2),
  f as (select r.* from r left join public.orders o on o.id = r.order_id
    left join naturecare_private.withdrawals w on w.id = r.withdrawal_id
    where (p_kind is null or r.kind = p_kind or (p_kind = 'adjustment' and r.kind in ('collection_reversal','collection_adjust','payment_reversal')))
      and (p_direction is null or (p_direction = 'in' and r.amount > 0) or (p_direction = 'out' and r.amount < 0))
      and (q = '' or r.seq::text = ltrim(q, '#') or o.order_no::text = ltrim(q, '#') or w.request_no::text = ltrim(q, '#')
        or strpos(lower(coalesce(o.customer_name, '')), q) > 0 or strpos(lower(coalesce(r.note, '')), q) > 0
        or strpos(lower(coalesce(w.recipient_name, naturecare_private.person_name(w.user_id), '')), q) > 0))
  select jsonb_build_object(
    'currency', naturecare_private.currency_label(), 'from', d1, 'to', d2, 'as_of', now(),
    'current', d2 >= naturecare_private.today(),
    'opening', naturecare_private.custody_balance(me, t1),
    'closing', naturecare_private.custody_balance(me, t2),
    'day', jsonb_build_object('count', (select count(*) from r), 'in', coalesce((select sum(amount) from r where amount > 0), 0),
      'out', coalesce((select -sum(amount) from r where amount < 0), 0), 'net', coalesce((select sum(amount) from r), 0)),
    'filtered', jsonb_build_object('count', (select count(*) from f), 'in', coalesce((select sum(amount) from f where amount > 0), 0),
      'out', coalesce((select -sum(amount) from f where amount < 0), 0), 'net', coalesce((select sum(amount) from f), 0)),
    'rows', coalesce((select jsonb_agg(naturecare_private.custody_row_json(x.seq, x.at, x.kind, x.amount, x.currency, x.order_id,
        x.payment_id, x.withdrawal_id, x.note, x.source, x.balance_after) order by x.rn)
      from (select f.*, row_number() over (order by case when p_desc then f.at end desc, case when p_desc then f.seq end desc,
          f.at, f.seq) rn from f) x
      where x.rn > greatest(coalesce(p_offset, 0), 0) and x.rn <= greatest(coalesce(p_offset, 0), 0) + lim), '[]'::jsonb)
  ) into result;
  return result;
end $$;

create function public.captain_custody_entry(p_seq bigint) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); e record; j jsonb; why text;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  select * into e from naturecare_private.custody_rows(me) r where r.seq = p_seq;
  if not found then raise exception 'الحركة غير موجودة'; end if;
  j := naturecare_private.custody_row_json(e.seq, e.at, e.kind, e.amount, e.currency, e.order_id, e.payment_id,
    e.withdrawal_id, e.note, e.source, e.balance_after);
  why := case
    when e.kind = 'pickup_payout' then format('انخفضت عهدتك %s %s بعد تسليم طلب القبض رقم %s: صافي %s للمسوّقة وأجرة %s لك.',
      to_char(-e.amount, 'FM999,999,999,990.##'), e.currency, j->>'request_no',
      to_char((j->>'net')::numeric, 'FM999,999,999,990.##'), to_char((j->>'fee')::numeric, 'FM999,999,999,990.##'))
    when e.kind = 'collection' then format('زادت عهدتك %s %s بعد تسليم الطلب #%s وتحصيل مبلغه.',
      to_char(e.amount, 'FM999,999,999,990.##'), e.currency, j->>'order_no')
    when e.kind = 'admin_payment' then format('انخفضت عهدتك %s %s بعد تسليم المبلغ للإدارة واعتماده.',
      to_char(-e.amount, 'FM999,999,999,990.##'), e.currency)
    when e.kind = 'collection_reversal' then format('انخفضت عهدتك %s %s لأن الطلب #%s لم يعد مسلّماً (%s).',
      to_char(-e.amount, 'FM999,999,999,990.##'), e.currency, j->>'order_no', coalesce(e.note, ''))
    when e.kind = 'collection_adjust' then format('تغيّرت عهدتك %s %s بعد تصحيح مبلغ الطلب #%s.',
      to_char(e.amount, 'FMS999,999,999,990.##'), e.currency, j->>'order_no')
    else format('تغيّرت عهدتك %s %s: %s.', to_char(e.amount, 'FMS999,999,999,990.##'), e.currency, coalesce(e.note, ''))
  end;
  return j || jsonb_build_object('why', why,
    'reference', 'NC-C-' || e.seq,
    'backfilled', e.source = 'backfill');
end $$;

create table naturecare_private.captain_statements (
  id uuid primary key default gen_random_uuid(),
  statement_no bigserial unique,
  captain_id uuid not null references public.captains(id),
  kind text not null check (kind in ('all','pickups','payments','wages')),
  period_from date not null, period_to date not null,
  filters jsonb not null default '{}',
  opening numeric(14,2), closing numeric(14,2), total_in numeric(14,2), total_out numeric(14,2), row_count integer,
  issued_at timestamptz not null default now()
);
alter table naturecare_private.captain_statements enable row level security;
revoke all on naturecare_private.captain_statements from public, anon, authenticated;

-- Issues a traceable statement and returns every row of the period (no paging) for the PDF and Excel files.
create function public.captain_issue_statement(p_from date, p_to date, p_kind text default 'all') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := public.my_captain_id(); t1 timestamptz; t2 timestamptz; lines jsonb; head naturecare_private.captain_statements;
  cap public.captains; opening numeric := 0; closing numeric := 0; tin numeric := 0; tout numeric := 0;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 400 then raise exception 'اختر فترة صحيحة لا تتجاوز سنة'; end if;
  if p_kind not in ('all','pickups','payments','wages') then raise exception 'نوع كشف غير صالح'; end if;
  t1 := naturecare_private.day_start(p_from); t2 := naturecare_private.day_start(p_to + 1);
  select * into cap from public.captains where id = me;
  if p_kind = 'wages' then
    select coalesce(jsonb_agg(x order by x->>'at'), '[]'::jsonb) into lines from (
      select jsonb_build_object('at', o.delivered_at, 'kind', 'delivery_fee', 'title', 'أجرة توصيل', 'order_no', o.order_no,
        'party', o.customer_name, 'amount', o.delivery_fee) x
      from public.orders o where o.captain_id = me and o.status = 'delivered' and o.delivered_at >= t1 and o.delivered_at < t2
        and coalesce(o.delivery_fee, 0) <> 0
      union all
      select jsonb_build_object('at', w.decided_at, 'kind', 'pickup_fee', 'title', 'أجرة قبض', 'request_no', w.request_no,
        'party', coalesce(w.recipient_name, naturecare_private.person_name(w.user_id)), 'amount', w.fee)
      from naturecare_private.withdrawals w where w.delivered_by_captain = me and w.status = 'paid' and w.decided_at >= t1
        and w.decided_at < t2 and w.fee <> 0) s;
    select coalesce(sum((x->>'amount')::numeric), 0) into tin from jsonb_array_elements(lines) x;
  else
    with r as (select * from naturecare_private.custody_rows(me) where at >= t1 and at < t2
      and (p_kind = 'all' or (p_kind = 'pickups' and kind = 'pickup_payout') or (p_kind = 'payments' and kind = 'admin_payment')))
    select coalesce(jsonb_agg(naturecare_private.custody_row_json(seq, at, kind, amount, currency, order_id, payment_id,
        withdrawal_id, note, source, balance_after) order by at, seq), '[]'::jsonb),
      coalesce(sum(amount) filter (where amount > 0), 0), coalesce(-sum(amount) filter (where amount < 0), 0)
    into lines, tin, tout from r;
    opening := naturecare_private.custody_balance(me, t1); closing := naturecare_private.custody_balance(me, t2);
  end if;
  insert into naturecare_private.captain_statements(captain_id, kind, period_from, period_to, opening, closing, total_in,
    total_out, row_count) values (me, p_kind, p_from, p_to, opening, closing, tin, tout, jsonb_array_length(lines))
  returning * into head;
  return jsonb_build_object('reference', 'NC-ST-' || head.statement_no, 'statement_no', head.statement_no, 'kind', p_kind,
    'captain', cap.name, 'captain_code', left(cap.id::text, 8), 'phone', cap.phone, 'from', p_from, 'to', p_to,
    'currency', naturecare_private.currency_label(), 'issued_at', head.issued_at, 'opening', opening, 'closing', closing,
    'total_in', tin, 'total_out', tout, 'rows', lines);
end $$;

-- ───────────────────────── 3. Pickup requests in every state ─────────────────────────
create function naturecare_private.pickup_state(p_status text, p_stage text) returns text
language sql immutable set search_path = '' as $$
  select case when p_status = 'paid' then 'delivered' when p_status = 'rejected' then 'cancelled'
    else coalesce(p_stage, 'new') end
$$;

create function public.captain_pickups(p_state text default 'all', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); result jsonb;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  with mine as (
    select w.*, naturecare_private.pickup_state(w.status, w.stage) state from naturecare_private.withdrawals w
    where (w.status = 'paid' and w.delivered_by_captain = me) or (w.status <> 'paid' and w.captain_id = me))
  select jsonb_build_object(
    'custody', naturecare_private.custody_balance(me), 'currency', naturecare_private.currency_label(),
    'counts', (select coalesce(jsonb_object_agg(state, n), '{}'::jsonb) from (select state, count(*) n from mine group by state) c),
    'total', (select count(*) from mine where p_state = 'all' or state = p_state),
    'rows', coalesce((select jsonb_agg(jsonb_build_object('id', w.id, 'request_no', w.request_no, 'state', w.state, 'revision', w.revision,
        'name', coalesce(w.recipient_name, naturecare_private.person_name(w.user_id)),
        'phone', case when w.status = 'pending' then (select phone from naturecare_private.staff_accounts where user_id = w.user_id) end,
        'area', a.name, 'amount', w.amount, 'fee', w.fee, 'net', w.amount - w.fee, 'stage', w.stage, 'stage_note', w.stage_note,
        'requested_at', w.requested_at, 'assigned_at', w.assigned_at, 'decided_at', w.decided_at,
        'custody_before', w.custody_before, 'custody_after', w.custody_after) order by
        case when w.status = 'pending' then 0 else 1 end, coalesce(w.decided_at, w.requested_at) desc)
      from (select * from mine where p_state = 'all' or state = p_state
        order by case when status = 'pending' then 0 else 1 end, coalesce(decided_at, requested_at) desc
        offset greatest(coalesce(p_offset, 0), 0) limit 50) w
      left join public.delivery_areas a on a.id = w.area_id), '[]'::jsonb)) into result;
  return result;
end $$;

-- ───────────────────────── 4. Captain settings (per account) ─────────────────────────
create table naturecare_private.captain_settings (
  captain_id uuid primary key references public.captains(id) on delete cascade,
  data jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
alter table naturecare_private.captain_settings enable row level security;
revoke all on naturecare_private.captain_settings from public, anon, authenticated;

create function public.captain_get_settings() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce((select data from naturecare_private.captain_settings where captain_id = public.my_captain_id()), '{}'::jsonb)
$$;

create function public.captain_save_settings(p_data jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); clean jsonb := '{}'; k text;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if jsonb_typeof(p_data) is distinct from 'object' then raise exception 'إعدادات غير صالحة'; end if;
  for k in select jsonb_object_keys(p_data) loop
    if k in ('wa_no_answer','wa_phone_off') then
      if jsonb_typeof(p_data->k) <> 'string' or length(p_data->>k) not between 1 and 1000 then raise exception 'نص الرسالة غير صالح'; end if;
      clean := clean || jsonb_build_object(k, p_data->>k);
    elsif k = 'followup_mode' then
      if p_data->>k not in ('quiet','balanced','intense') then raise exception 'نمط متابعة غير صالح'; end if;
      clean := clean || jsonb_build_object(k, p_data->>k);
    elsif k in ('work_start','work_end','summary_time') then
      if p_data->>k !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' then raise exception 'وقت غير صالح'; end if;
      clean := clean || jsonb_build_object(k, p_data->>k);
    elsif k in ('default_reminder') then
      if p_data->>k not in ('hour_before','day_before','custom') then raise exception 'تذكير افتراضي غير صالح'; end if;
      clean := clean || jsonb_build_object(k, p_data->>k);
    elsif k in ('sound','vibrate') then
      if jsonb_typeof(p_data->k) <> 'boolean' then raise exception 'قيمة غير صالحة'; end if;
      clean := clean || jsonb_build_object(k, p_data->k);
    elsif k in ('wa_no_answer_default','wa_phone_off_default') then
      clean := clean - replace(k, '_default', '');
    end if;
  end loop;
  insert into naturecare_private.captain_settings(captain_id, data) values (me, clean)
  on conflict (captain_id) do update set data = (naturecare_private.captain_settings.data || excluded.data)
    - (select coalesce(array_agg(replace(x, '_default', '')), '{}') from jsonb_object_keys(p_data) x where x like '%_default'),
    updated_at = now();
  return public.captain_get_settings();
end $$;

-- ───────────────────────── 5. Follow-ups: call reminders and postponement ─────────────────────────
create table naturecare_private.order_followups (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  captain_id uuid not null references public.captains(id),
  kind text not null check (kind in ('call','postpone')),
  status text not null default 'open' check (status in ('open','done','cancelled')),
  due_at timestamptz not null,
  deliver_from timestamptz, deliver_to timestamptz,
  confirmed boolean,
  reason text check (reason is null or reason in ('customer_request','not_available','no_answer','unreachable','other')),
  note text check (note is null or length(note) <= 500),
  shared_note text check (shared_note is null or length(shared_note) <= 500),
  attempt_event uuid,
  first_due_at timestamptz,
  postpone_count integer not null default 0,
  notified_at timestamptz, notify_count integer not null default 0,
  escalated_at timestamptz,
  outcome text,
  closed_at timestamptz, close_reason text,
  created_by uuid, created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
  version integer not null default 1,
  request_id uuid unique,
  check (kind <> 'postpone' or (deliver_from is not null and deliver_to is not null and deliver_to >= deliver_from
    and due_at <= deliver_from))
);
create unique index order_followups_open on naturecare_private.order_followups(order_id, kind) where status = 'open';
create index order_followups_due on naturecare_private.order_followups(captain_id, due_at) where status = 'open';
alter table naturecare_private.order_followups enable row level security;
revoke all on naturecare_private.order_followups from public, anon, authenticated;

create table naturecare_private.order_followup_events (
  id bigserial primary key,
  followup_id uuid not null references naturecare_private.order_followups(id) on delete cascade,
  order_id uuid not null,
  kind text not null,
  data jsonb not null default '{}',
  actor uuid, actor_kind text, at timestamptz not null default now()
);
create index order_followup_events_order on naturecare_private.order_followup_events(order_id, at);
alter table naturecare_private.order_followup_events enable row level security;
revoke all on naturecare_private.order_followup_events from public, anon, authenticated;

create function naturecare_private.actor_kind() returns text
language sql stable security definer set search_path = '' as $$
  select case when public.is_admin() then 'admin' when public.my_captain_id() is not null then 'captain'
    when naturecare_private.member_id() is not null then 'marketer' when auth.uid() is null then 'system' else 'other' end
$$;

create function naturecare_private.followup_event(p_followup uuid, p_order uuid, p_kind text, p_data jsonb default '{}')
returns void language sql security definer set search_path = '' as $$
  insert into naturecare_private.order_followup_events(followup_id, order_id, kind, data, actor, actor_kind)
  values (p_followup, p_order, p_kind, coalesce(p_data, '{}'), public.current_business_auth_id(), naturecare_private.actor_kind())
$$;

create function naturecare_private.followup_json(f naturecare_private.order_followups) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'order_id', f.order_id, 'kind', f.kind, 'status', f.status, 'due_at', f.due_at,
    'deliver_from', f.deliver_from, 'deliver_to', f.deliver_to, 'confirmed', f.confirmed, 'reason', f.reason, 'note', f.note,
    'shared_note', f.shared_note, 'postpone_count', f.postpone_count, 'first_due_at', f.first_due_at,
    'escalated', f.escalated_at is not null, 'outcome', f.outcome, 'version', f.version, 'updated_at', f.updated_at,
    'due', f.status = 'open' and f.due_at <= now(),
    'delivery_due', f.kind = 'postpone' and f.status = 'open' and f.deliver_from <= now())
$$;

create function naturecare_private.my_open_order(p_order uuid) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'الطلب غير موجود'; end if;
  if o.captain_id is distinct from public.my_captain_id() then raise exception 'الطلب ليس معك'; end if;
  if o.status not in ('assigned','in_delivery','no_answer','closed','other') then raise exception 'حالة الطلب لا تسمح بهذا الإجراء'; end if;
  return o;
end $$;

-- «ذكّرني أتصل»: a call time for an order that did not answer (or whose phone was off). It never changes the status.
create function public.captain_set_call_reminder(p_order uuid, p_due timestamptz, p_request uuid,
  p_expected_version integer default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders; f naturecare_private.order_followups; me uuid := public.my_captain_id();
begin
  if me is null then raise exception 'غير مسموح'; end if;
  select * into f from naturecare_private.order_followups where request_id = p_request;
  if found then return naturecare_private.followup_json(f); end if; -- the same request again (lost reply)
  o := naturecare_private.my_open_order(p_order);
  if o.status not in ('no_answer','closed') then raise exception 'التذكير متاح للطلبات التي لم يُرد عليها أو هاتفها مغلق'; end if;
  if p_due is null or p_due < now() + interval '30 seconds' then raise exception 'اختر وقتاً لاحقاً'; end if;
  if p_due > now() + interval '30 days' then raise exception 'اختر موعداً خلال 30 يوماً'; end if;
  select * into f from naturecare_private.order_followups where order_id = p_order and kind = 'call' and status = 'open' for update;
  if found then
    if p_expected_version is not null and p_expected_version <> f.version then raise exception 'تغيّر التذكير على جهاز آخر؛ حدّث الطلب'; end if;
    update naturecare_private.order_followups set due_at = p_due, notified_at = null, notify_count = 0, updated_at = now(),
      version = version + 1, request_id = p_request where id = f.id returning * into f;
    perform naturecare_private.followup_event(f.id, p_order, 'changed', jsonb_build_object('due_at', p_due));
  else
    insert into naturecare_private.order_followups(order_id, captain_id, kind, due_at, first_due_at, attempt_event, created_by, request_id)
    values (p_order, me, 'call', p_due, p_due, (select id from public.order_events where order_id = p_order and status in ('no_answer','closed')
      order by created_at desc limit 1), public.current_business_auth_id(), p_request) returning * into f;
    perform naturecare_private.followup_event(f.id, p_order, 'created', jsonb_build_object('due_at', p_due));
  end if;
  return naturecare_private.followup_json(f);
end $$;

create function public.captain_cancel_followup(p_id uuid, p_expected_version integer default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f naturecare_private.order_followups;
begin
  select * into f from naturecare_private.order_followups where id = p_id for update;
  if f.id is null or f.captain_id is distinct from public.my_captain_id() then raise exception 'التذكير غير موجود'; end if;
  if f.status <> 'open' then return naturecare_private.followup_json(f); end if;
  if p_expected_version is not null and p_expected_version <> f.version then raise exception 'تغيّر التذكير على جهاز آخر؛ حدّث الطلب'; end if;
  if f.kind = 'postpone' then raise exception 'لإنهاء التأجيل استأنف الطلب'; end if;
  update naturecare_private.order_followups set status = 'cancelled', closed_at = now(), close_reason = 'captain',
    version = version + 1, updated_at = now() where id = p_id returning * into f;
  perform naturecare_private.followup_event(f.id, f.order_id, 'cancelled');
  return naturecare_private.followup_json(f);
end $$;

-- From a notification or the order: remind again after some minutes. Delivery time does not move.
create function public.captain_snooze_followup(p_id uuid, p_minutes integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f naturecare_private.order_followups; nxt timestamptz;
begin
  if p_minutes not between 5 and 240 then raise exception 'مدة غير صالحة'; end if;
  select * into f from naturecare_private.order_followups where id = p_id for update;
  if f.id is null or f.captain_id is distinct from public.my_captain_id() or f.status <> 'open' then raise exception 'التذكير غير متاح'; end if;
  nxt := now() + make_interval(mins => p_minutes);
  if f.kind = 'postpone' and nxt > f.deliver_from and f.deliver_from > now() then nxt := f.deliver_from; end if;
  update naturecare_private.order_followups set due_at = nxt, notified_at = null, notify_count = 0, version = version + 1,
    updated_at = now() where id = p_id returning * into f;
  perform naturecare_private.followup_event(f.id, f.order_id, 'snoozed', jsonb_build_object('minutes', p_minutes, 'due_at', nxt));
  return naturecare_private.followup_json(f);
end $$;

-- «أجّل لوقت متفق عليه»: a new delivery window and an independent reminder to contact the customer.
create function public.captain_postpone_order(p_order uuid, p_reason text, p_note text, p_shared_note text,
  p_deliver_from timestamptz, p_deliver_to timestamptz, p_remind_at timestamptz, p_confirmed boolean, p_request uuid,
  p_expected_version integer default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders; f naturecare_private.order_followups; me uuid := public.my_captain_id(); n text := nullif(btrim(p_note), '');
  limit_count integer := coalesce(nullif((select value from public.settings where key = 'followup_escalate_count'), '')::integer, 3);
begin
  if me is null then raise exception 'غير مسموح'; end if;
  select * into f from naturecare_private.order_followups where request_id = p_request;
  if found then return naturecare_private.followup_json(f); end if;
  o := naturecare_private.my_open_order(p_order);
  if p_reason is null or p_reason not in ('customer_request','not_available','no_answer','unreachable','other') then raise exception 'اختر سبب التأجيل'; end if;
  if p_reason = 'other' and n is null then raise exception 'اكتب سبب التأجيل'; end if;
  if p_deliver_from is null or p_deliver_from <= now() then raise exception 'اختر موعد توصيل لاحقاً'; end if;
  if p_deliver_to is null or p_deliver_to < p_deliver_from then raise exception 'نهاية فترة التوصيل قبل بدايتها'; end if;
  if p_deliver_from > now() + interval '60 days' then raise exception 'اختر موعداً خلال 60 يوماً'; end if;
  if p_remind_at is null or p_remind_at <= now() then raise exception 'اختر موعد تذكير لاحقاً'; end if;
  if p_remind_at > p_deliver_from then raise exception 'التذكير يجب أن يسبق بداية فترة التوصيل'; end if;
  select * into f from naturecare_private.order_followups where order_id = p_order and kind = 'postpone' and status = 'open' for update;
  if found then
    if p_expected_version is not null and p_expected_version <> f.version then raise exception 'تغيّر التأجيل على جهاز آخر؛ حدّث الطلب'; end if;
    update naturecare_private.order_followups set due_at = p_remind_at, deliver_from = p_deliver_from, deliver_to = p_deliver_to,
      confirmed = coalesce(p_confirmed, false), reason = p_reason, note = n, shared_note = nullif(btrim(p_shared_note), ''),
      postpone_count = postpone_count + 1, notified_at = null, notify_count = 0, updated_at = now(), version = version + 1,
      request_id = p_request where id = f.id returning * into f;
    perform naturecare_private.followup_event(f.id, p_order, 'changed', jsonb_build_object('deliver_from', p_deliver_from,
      'deliver_to', p_deliver_to, 'remind_at', p_remind_at, 'confirmed', coalesce(p_confirmed, false), 'reason', p_reason));
  else
    insert into naturecare_private.order_followups(order_id, captain_id, kind, due_at, deliver_from, deliver_to, confirmed, reason,
      note, shared_note, first_due_at, postpone_count, created_by, request_id)
    values (p_order, me, 'postpone', p_remind_at, p_deliver_from, p_deliver_to, coalesce(p_confirmed, false), p_reason, n,
      nullif(btrim(p_shared_note), ''), p_deliver_from, 1, public.current_business_auth_id(), p_request) returning * into f;
    perform naturecare_private.followup_event(f.id, p_order, 'created', jsonb_build_object('deliver_from', p_deliver_from,
      'deliver_to', p_deliver_to, 'remind_at', p_remind_at, 'confirmed', coalesce(p_confirmed, false), 'reason', p_reason));
    -- The call reminder of the same attempt is folded into the postponement: one follow-up, not two.
    update naturecare_private.order_followups set status = 'done', closed_at = now(), close_reason = 'postponed',
      version = version + 1, updated_at = now() where order_id = p_order and kind = 'call' and status = 'open';
  end if;
  if f.postpone_count >= limit_count and f.escalated_at is null then
    update naturecare_private.order_followups set escalated_at = now() where id = f.id returning * into f;
    perform public.notify('admin', null, 'followup_escalated', 'warning', 'طلب متكرر التأجيل',
      format('الطلب #%s أُجّل %s مرات ويحتاج مراجعة الإدارة.', o.order_no, f.postpone_count), o.id);
  end if;
  return naturecare_private.followup_json(f);
end $$;

create function public.captain_resume_order(p_order uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f naturecare_private.order_followups;
begin
  perform naturecare_private.my_open_order(p_order);
  update naturecare_private.order_followups set status = 'done', closed_at = now(), close_reason = 'resumed', version = version + 1,
    updated_at = now() where order_id = p_order and kind = 'postpone' and status = 'open' returning * into f;
  if f.id is null then raise exception 'الطلب غير مؤجل'; end if;
  perform naturecare_private.followup_event(f.id, p_order, 'resumed');
  return naturecare_private.followup_json(f);
end $$;

-- An explicit result of a follow-up. A postponed order keeps a future action or stays due: it cannot disappear.
create function public.captain_followup_outcome(p_id uuid, p_outcome text, p_note text default null,
  p_next_due timestamptz default null, p_expected_version integer default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare f naturecare_private.order_followups;
begin
  select * into f from naturecare_private.order_followups where id = p_id for update;
  if f.id is null or f.captain_id is distinct from public.my_captain_id() or f.status <> 'open' then raise exception 'المتابعة غير متاحة'; end if;
  if p_expected_version is not null and p_expected_version <> f.version then raise exception 'تغيّرت المتابعة على جهاز آخر؛ حدّث الطلب'; end if;
  if p_outcome not in ('agreed','no_answer','call_again','cancel_requested') then raise exception 'اختر نتيجة المتابعة'; end if;
  if p_outcome in ('no_answer','call_again') and (p_next_due is null or p_next_due <= now()) then raise exception 'حدد موعد الاتصال التالي'; end if;
  if f.kind = 'postpone' and p_next_due is not null and p_next_due > f.deliver_from and f.deliver_from > now() then
    raise exception 'موعد الاتصال يجب أن يسبق بداية فترة التوصيل'; end if;
  update naturecare_private.order_followups set outcome = p_outcome,
    confirmed = case when p_outcome = 'agreed' then true else confirmed end,
    due_at = case when p_next_due is not null then p_next_due when f.kind = 'postpone' and p_outcome = 'agreed' then deliver_from
      else due_at end,
    status = case when f.kind = 'call' and p_outcome = 'agreed' then 'done' else status end,
    closed_at = case when f.kind = 'call' and p_outcome = 'agreed' then now() end,
    close_reason = case when f.kind = 'call' and p_outcome = 'agreed' then 'agreed' end,
    notified_at = null, notify_count = 0, version = version + 1, updated_at = now()
  where id = p_id returning * into f;
  perform naturecare_private.followup_event(f.id, f.order_id, 'outcome', jsonb_build_object('outcome', p_outcome,
    'note', nullif(btrim(p_note), ''), 'next_due', p_next_due));
  if p_outcome = 'cancel_requested' then
    perform public.notify('admin', null, 'followup_cancel_request', 'warning', 'طلب إلغاء من الزبون',
      format('الكابتن سجّل أن زبون الطلب #%s يطلب الإلغاء.', (select order_no from public.orders where id = f.order_id)), f.order_id);
  end if;
  return naturecare_private.followup_json(f);
end $$;

-- The order's own life closes or moves its follow-ups: retry closes the call reminder, the end of the order cancels
-- everything, an accepted reassignment moves responsibility to the new captain.
create function naturecare_private.trg_followups_order() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('delivered','cancelled','returned') and old.status is distinct from new.status then
    update naturecare_private.order_followups set status = case when new.status = 'delivered' then 'done' else 'cancelled' end,
      closed_at = now(), close_reason = 'order_' || new.status, version = version + 1, updated_at = now()
    where order_id = new.id and status = 'open';
  elsif new.status = 'in_delivery' and old.status in ('no_answer','closed') then
    update naturecare_private.order_followups set status = 'done', closed_at = now(), close_reason = 'retried',
      version = version + 1, updated_at = now() where order_id = new.id and kind = 'call' and status = 'open';
  end if;
  if new.captain_id is distinct from old.captain_id and new.captain_id is not null then
    insert into naturecare_private.order_followup_events(followup_id, order_id, kind, data, actor, actor_kind)
    select id, order_id, 'transferred', jsonb_build_object('from', old.captain_id, 'to', new.captain_id),
      public.current_business_auth_id(), naturecare_private.actor_kind()
    from naturecare_private.order_followups where order_id = new.id and status = 'open';
    update naturecare_private.order_followups set captain_id = new.captain_id, notified_at = null, notify_count = 0,
      version = version + 1, updated_at = now() where order_id = new.id and status = 'open';
  elsif new.captain_id is null and old.captain_id is not null then
    update naturecare_private.order_followups set status = 'cancelled', closed_at = now(), close_reason = 'unassigned',
      version = version + 1, updated_at = now() where order_id = new.id and status = 'open';
  end if;
  return null;
end $$;
create trigger nc_followups_order after update of status, captain_id on public.orders
  for each row execute function naturecare_private.trg_followups_order();

-- Sends what fell due. Run every minute by pg_cron where available; the apps also show due items on open.
create function naturecare_private.followups_tick() returns integer
language plpgsql security definer set search_path = '' as $$
declare f record; n integer := 0; mode text; hours integer :=
  coalesce(nullif((select value from public.settings where key = 'followup_escalate_hours'), '')::integer, 24);
begin
  for f in select x.*, o.order_no from naturecare_private.order_followups x join public.orders o on o.id = x.order_id
    where x.status = 'open' and x.due_at <= now() for update of x skip locked loop
    mode := coalesce((select data->>'followup_mode' from naturecare_private.captain_settings where captain_id = f.captain_id), 'balanced');
    if f.notify_count = 0 or (f.notify_count = 1 and mode in ('balanced','intense') and f.notified_at <= now() - interval '30 minutes') then
      -- A notice in the app's list that opens the order; the lock screen sees the order number only.
      perform public.notify('captain', f.captain_id, 'followup_due', 'warning',
        case when f.kind = 'call' then 'حان الاتصال' else 'متابعة طلب مؤجل' end,
        'الطلب #' || f.order_no || ' يحتاج إجراءك', f.order_id);
      update naturecare_private.order_followups set notified_at = now(), notify_count = notify_count + 1 where id = f.id;
      n := n + 1;
    end if;
  end loop;
  -- The start of a postponed delivery window (intense mode), and escalation of untreated ones.
  for f in select x.*, o.order_no from naturecare_private.order_followups x join public.orders o on o.id = x.order_id
    where x.status = 'open' and x.kind = 'postpone' and x.deliver_from <= now() and x.escalated_at is null
      and x.deliver_from <= now() - make_interval(hours => hours) for update of x skip locked loop
    update naturecare_private.order_followups set escalated_at = now() where id = f.id;
    perform public.notify('admin', null, 'followup_escalated', 'warning', 'طلب مؤجل فات موعده',
      format('الطلب #%s تجاوز موعد توصيله بأكثر من %s ساعة دون معالجة.', f.order_no, hours), f.order_id);
  end loop;
  return n;
end $$;
revoke all on function naturecare_private.followups_tick() from public, anon, authenticated;

do $$ begin
  if exists (select 1 from pg_available_extensions where name = 'pg_cron') then
    create extension if not exists pg_cron;
    perform cron.schedule('naturecare-followups', '* * * * *', 'select naturecare_private.followups_tick()');
  end if;
exception when others then raise notice 'pg_cron unavailable: follow-ups are shown by the apps only';
end $$;

-- ───────────────────────── 6. Order revisions after dispatch ─────────────────────────
alter table public.orders add column content_revision integer not null default 1;

create table naturecare_private.order_revisions (
  id bigserial primary key,
  order_id uuid not null references public.orders(id) on delete cascade,
  revision integer not null,
  actor uuid, actor_kind text, actor_name text,
  reason text,
  changes jsonb,
  snapshot jsonb not null,
  created_at timestamptz not null default now(),
  unique (order_id, revision)
);
alter table naturecare_private.order_revisions enable row level security;
revoke all on naturecare_private.order_revisions from public, anon, authenticated;

create table naturecare_private.order_revision_acks (
  order_id uuid not null references public.orders(id) on delete cascade,
  captain_id uuid not null,
  revision integer not null,
  at timestamptz not null default now(),
  primary key (order_id, captain_id)
);
alter table naturecare_private.order_revision_acks enable row level security;
revoke all on naturecare_private.order_revision_acks from public, anon, authenticated;

create function naturecare_private.order_snapshot(p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('address', o.customer_address, 'map_url', o.map_url, 'governorate', o.governorate,
    'province_id', o.province_id, 'province', (select name from public.delivery_provinces where id = o.province_id),
    'area_id', o.area_id, 'area', (select name from public.delivery_areas where id = o.area_id),
    'total', o.total, 'items_total', o.items_total, 'delivery_fee', o.delivery_fee,
    'items', coalesce((select jsonb_agg(jsonb_build_object('product_id', i.product_id, 'name', p.name, 'qty', i.qty,
      'unit_price', i.unit_price) order by p.name, i.product_id) from public.order_items i
      left join public.products p on p.id = i.product_id where i.order_id = o.id), '[]'::jsonb))
  from public.orders o where o.id = p_order
$$;

create function naturecare_private.snapshot_changes(p_before jsonb, p_after jsonb) returns jsonb
language sql immutable set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('field', k, 'before', p_before->k, 'after', p_after->k)), '[]'::jsonb)
  from unnest(array['address','map_url','governorate','province','area','total','items_total','delivery_fee','items']) k
  where (p_before->k) is distinct from (p_after->k)
$$;

-- Runs at commit for every change to an order or its lines. After dispatch, a material change becomes a numbered
-- revision with the values before and after, who made it and why (when the editing path gave a reason).
create function naturecare_private.trg_order_revision() returns trigger
language plpgsql security definer set search_path = '' as $$
declare oid uuid; o public.orders; last naturecare_private.order_revisions; snap jsonb;
  diff jsonb; actor uuid := public.current_business_auth_id(); who text; kind text;
begin
  if tg_table_name = 'orders' then oid := new.id;
  elsif tg_op = 'DELETE' then oid := old.order_id;
  else oid := new.order_id; end if;
  select * into o from public.orders where id = oid;
  if o.id is null or o.status not in ('in_delivery','no_answer','closed','other') then return null; end if;
  snap := naturecare_private.order_snapshot(oid);
  select * into last from naturecare_private.order_revisions where order_id = oid order by revision desc limit 1;
  if last.id is null then
    insert into naturecare_private.order_revisions(order_id, revision, actor_kind, snapshot) values (oid, o.content_revision, 'baseline', snap);
    return null;
  end if;
  diff := naturecare_private.snapshot_changes(last.snapshot, snap);
  if jsonb_array_length(diff) = 0 then return null; end if;
  kind := naturecare_private.actor_kind();
  who := case kind when 'admin' then (select coalesce(nullif(name, ''), email) from public.admins where auth_user_id = actor limit 1)
    when 'captain' then (select name from public.captains where id = public.my_captain_id())
    when 'marketer' then naturecare_private.person_name(auth.uid()) else 'النظام' end;
  insert into naturecare_private.order_revisions(order_id, revision, actor, actor_kind, actor_name, reason, changes, snapshot)
  values (oid, last.revision + 1, actor, kind, coalesce(who, 'الإدارة'), nullif(current_setting('naturecare.change_reason', true), ''), diff, snap);
  update public.orders set content_revision = last.revision + 1 where id = oid;
  if o.captain_id is not null and kind <> 'captain' then
    perform public.notify('captain', o.captain_id, 'order_revision', 'warning', 'تعديل على طلب قيد التوصيل',
      'الطلب #' || o.order_no || ' تغيّر؛ راجع التعديل قبل التسليم', oid);
  end if;
  return null;
end $$;
create constraint trigger nc_order_revision_orders after update on public.orders
  deferrable initially deferred for each row execute function naturecare_private.trg_order_revision();
create constraint trigger nc_order_revision_items after insert or update or delete on public.order_items
  deferrable initially deferred for each row execute function naturecare_private.trg_order_revision();

-- Baselines for orders already out for delivery.
insert into naturecare_private.order_revisions(order_id, revision, actor_kind, snapshot)
select o.id, o.content_revision, 'baseline', naturecare_private.order_snapshot(o.id) from public.orders o
where o.status in ('in_delivery','no_answer','closed','other');

create function naturecare_private.revisions_json(p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('revision', r.revision, 'actor_kind', r.actor_kind, 'actor_name', r.actor_name,
    'reason', r.reason, 'changes', r.changes, 'at', r.created_at) order by r.revision desc), '[]'::jsonb)
  from naturecare_private.order_revisions r where r.order_id = p_order and r.changes is not null
$$;

create function public.captain_order_revisions(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not exists (select 1 from public.orders where id = p_order and captain_id = public.my_captain_id()) then raise exception 'الطلب ليس معك'; end if;
  return jsonb_build_object('revision', (select content_revision from public.orders where id = p_order),
    'seen', (select revision from naturecare_private.order_revision_acks where order_id = p_order and captain_id = public.my_captain_id()),
    'revisions', naturecare_private.revisions_json(p_order));
end $$;

create function public.admin_order_revisions(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('revision', (select content_revision from public.orders where id = p_order),
    'revisions', naturecare_private.revisions_json(p_order));
end $$;

-- For the marketer app (ChatGPT): the edit log of an order that belongs to the signed-in membership.
create function public.marketer_order_revisions(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null or not exists (select 1 from public.orders where id = p_order and membership_id = member) then
    raise exception 'الطلب غير متاح'; end if;
  return jsonb_build_object('revision', (select content_revision from public.orders where id = p_order),
    'revisions', naturecare_private.revisions_json(p_order));
end $$;

create function public.captain_ack_revision(p_order uuid, p_revision integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id();
begin
  if not exists (select 1 from public.orders where id = p_order and captain_id = me) then raise exception 'الطلب ليس معك'; end if;
  if p_revision > (select content_revision from public.orders where id = p_order) then raise exception 'مراجعة غير صالحة'; end if;
  insert into naturecare_private.order_revision_acks(order_id, captain_id, revision) values (p_order, me, p_revision)
  on conflict (order_id, captain_id) do update set revision = greatest(naturecare_private.order_revision_acks.revision, excluded.revision), at = now();
  return public.captain_order_revisions(p_order);
end $$;

-- Delivery that checks, in the same locked step, that the captain confirmed the latest revision of the order.
create function public.captain_deliver_order(p_order uuid, p_expected_revision integer, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null or o.captain_id is distinct from public.my_captain_id() then raise exception 'الطلب ليس معك'; end if;
  if o.status = 'delivered' then return jsonb_build_object('status', 'delivered', 'revision', o.content_revision, 'owed', o.owed_amount); end if;
  if o.content_revision is distinct from p_expected_revision then
    raise exception using message = 'تغيّر الطلب أثناء التأكيد؛ راجع البيانات الجديدة ثم أكّد التسليم',
      detail = jsonb_build_object('code', 'revision_changed', 'revision', o.content_revision, 'total', o.total)::text;
  end if;
  perform public.deliver_order(p_order, p_note);
  select * into o from public.orders where id = p_order;
  return jsonb_build_object('status', o.status, 'revision', o.content_revision, 'owed', o.owed_amount);
end $$;

-- ───────────────────────── 7. Administration decisions ─────────────────────────
create table naturecare_private.order_decisions (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  captain_id uuid not null references public.captains(id),
  reason text not null check (reason in ('price','address','products','refused','damaged','other')),
  note text check (note is null or length(note) <= 500),
  status text not null default 'open' check (status in ('open','answered','closed')),
  answer text check (answer is null or length(answer) <= 1000),
  answered_by uuid, answered_by_name text, answered_at timestamptz,
  captain_seen_at timestamptz,
  created_at timestamptz not null default now(),
  request_id uuid unique
);
create unique index order_decisions_open on naturecare_private.order_decisions(order_id, reason) where status = 'open';
alter table naturecare_private.order_decisions enable row level security;
revoke all on naturecare_private.order_decisions from public, anon, authenticated;

create function naturecare_private.decision_json(d naturecare_private.order_decisions) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', d.id, 'order_id', d.order_id, 'order_no', (select order_no from public.orders where id = d.order_id),
    'reason', d.reason, 'note', d.note, 'status', d.status, 'answer', d.answer, 'answered_by', d.answered_by_name,
    'answered_at', d.answered_at, 'seen', d.captain_seen_at is not null and (d.answered_at is null or d.captain_seen_at >= d.answered_at),
    'created_at', d.created_at)
$$;

create function public.captain_request_decision(p_order uuid, p_reason text, p_note text, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare o public.orders; d naturecare_private.order_decisions; n text := nullif(btrim(p_note), '');
begin
  select * into d from naturecare_private.order_decisions where request_id = p_request;
  if found then return naturecare_private.decision_json(d); end if;
  o := naturecare_private.my_open_order(p_order);
  if p_reason not in ('price','address','products','refused','damaged','other') then raise exception 'اختر سبب الطلب'; end if;
  if n is null then raise exception 'اكتب ملاحظة توضح ما تحتاجه'; end if;
  if exists (select 1 from naturecare_private.order_decisions where order_id = p_order and reason = p_reason and status = 'open') then
    raise exception 'لديك طلب مفتوح بالسبب نفسه لهذا الطلب؛ انتظر رد الإدارة'; end if;
  insert into naturecare_private.order_decisions(order_id, captain_id, reason, note, request_id)
  values (p_order, o.captain_id, p_reason, n, p_request) returning * into d;
  perform public.notify('admin', null, 'decision_request', 'warning', 'طلب قرار من الكابتن',
    format('الطلب #%s يحتاج قرار الإدارة: %s', o.order_no, left(n, 140)), o.id);
  return naturecare_private.decision_json(d);
end $$;

create function public.captain_seen_decision(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d naturecare_private.order_decisions;
begin
  update naturecare_private.order_decisions set captain_seen_at = now() where id = p_id and captain_id = public.my_captain_id()
  returning * into d;
  if d.id is null then raise exception 'الطلب غير موجود'; end if;
  return naturecare_private.decision_json(d);
end $$;

create function public.admin_decisions(p_status text default 'open', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object(
    'counts', (select coalesce(jsonb_object_agg(status, n), '{}'::jsonb) from (select status, count(*) n from naturecare_private.order_decisions group by status) c),
    'rows', coalesce((select jsonb_agg(naturecare_private.decision_json(d) || jsonb_build_object('captain', c.name,
        'customer', o.customer_name, 'total', o.total, 'order_status', o.status) order by d.created_at desc)
      from (select * from naturecare_private.order_decisions where p_status = 'all' or status = p_status
        order by created_at desc offset greatest(coalesce(p_offset, 0), 0) limit 50) d
      join public.captains c on c.id = d.captain_id join public.orders o on o.id = d.order_id), '[]'::jsonb));
end $$;

create function public.admin_answer_decision(p_id uuid, p_answer text, p_close boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare d naturecare_private.order_decisions; a text := nullif(btrim(p_answer), ''); actor uuid := public.current_business_auth_id();
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if a is null then raise exception 'اكتب الرد'; end if;
  update naturecare_private.order_decisions set answer = a, status = case when p_close then 'closed' else 'answered' end,
    answered_by = actor, answered_at = now(),
    answered_by_name = (select coalesce(nullif(name, ''), email) from public.admins where auth_user_id = actor limit 1)
  where id = p_id returning * into d;
  if d.id is null then raise exception 'الطلب غير موجود'; end if;
  perform public.notify('captain', d.captain_id, 'decision_answer', 'info', 'رد الإدارة',
    format('الطلب #%s: %s', (select order_no from public.orders where id = d.order_id), left(a, 160)), d.order_id);
  return naturecare_private.decision_json(d);
end $$;

-- ───────────────────────── 8. Everything the captain's order list needs in one read ─────────────────────────
create function public.captain_operations() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id();
begin
  if me is null then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('now', now(),
    'followups', coalesce((select jsonb_agg(naturecare_private.followup_json(f) order by f.due_at)
      from naturecare_private.order_followups f where f.captain_id = me and f.status = 'open'), '[]'::jsonb),
    'revisions', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'revision', o.content_revision,
        'seen', a.revision, 'latest', (select jsonb_build_object('actor_kind', r.actor_kind, 'actor_name', r.actor_name,
          'reason', r.reason, 'changes', r.changes, 'at', r.created_at) from naturecare_private.order_revisions r
          where r.order_id = o.id and r.changes is not null order by r.revision desc limit 1),
        'changes', naturecare_private.snapshot_changes(
          (select r.snapshot from naturecare_private.order_revisions r where r.order_id = o.id
            and r.revision <= coalesce(a.revision, (select min(revision) from naturecare_private.order_revisions where order_id = o.id))
            order by r.revision desc limit 1),
          (select r.snapshot from naturecare_private.order_revisions r where r.order_id = o.id order by r.revision desc limit 1))))
      from public.orders o left join naturecare_private.order_revision_acks a on a.order_id = o.id and a.captain_id = me
      where o.captain_id = me and o.status in ('in_delivery','no_answer','closed','other')
        and exists (select 1 from naturecare_private.order_revisions r where r.order_id = o.id and r.changes is not null)), '[]'::jsonb),
    'decisions', coalesce((select jsonb_agg(naturecare_private.decision_json(d) order by d.created_at desc)
      from naturecare_private.order_decisions d where d.captain_id = me and (d.status = 'open' or d.created_at > now() - interval '7 days')), '[]'::jsonb),
    'settings', public.captain_get_settings(),
    -- Names for grouping by area: the areas and provinces of the captain's open orders.
    'areas', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'province_id', p.id, 'province', p.name)
        order by p.name, a.name) from public.delivery_areas a left join public.delivery_provinces p on p.id = a.province_id
      where a.id in (select area_id from public.orders where captain_id = me and status in ('assigned','in_delivery','no_answer','closed','other'))), '[]'::jsonb),
    'provinces', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name) order by p.name) from public.delivery_provinces p
      where p.id in (select province_id from public.orders where captain_id = me and status in ('assigned','in_delivery','no_answer','closed','other'))), '[]'::jsonb));
end $$;

-- ───────────────────────── 9. Round closing ─────────────────────────
create table naturecare_private.captain_rounds (
  id uuid primary key default gen_random_uuid(),
  round_no bigserial unique,
  captain_id uuid not null references public.captains(id),
  period_from timestamptz not null,
  period_to timestamptz not null,
  last_seq bigint,
  snapshot jsonb not null,
  status text not null default 'submitted' check (status in ('submitted','acknowledged')),
  admin_note text, acknowledged_by uuid, acknowledged_at timestamptz,
  created_at timestamptz not null default now(),
  request_id uuid unique,
  check (period_to > period_from)
);
create index captain_rounds_captain on naturecare_private.captain_rounds(captain_id, period_to desc);
alter table naturecare_private.captain_rounds enable row level security;
revoke all on naturecare_private.captain_rounds from public, anon, authenticated;

create function naturecare_private.round_summary(p_captain uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  with e as (select * from naturecare_private.custody_entries where captain_id = p_captain and at >= p_from and at < p_to)
  select jsonb_build_object('captain', (select name from public.captains where id = p_captain), 'from', p_from, 'to', p_to,
    'currency', naturecare_private.currency_label(),
    'last_seq', (select max(seq) from naturecare_private.custody_entries where captain_id = p_captain and at < p_to),
    'delivered', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'customer', o.customer_name,
        'amount', naturecare_private.order_custody_value(o.owed_amount, o.items_total), 'at', o.delivered_at) order by o.delivered_at)
      from public.orders o where o.captain_id = p_captain and o.status = 'delivered' and o.delivered_at >= p_from and o.delivered_at < p_to), '[]'::jsonb),
    'postponed', coalesce((select jsonb_agg(jsonb_build_object('order_id', f.order_id, 'order_no', o.order_no, 'customer', o.customer_name,
        'deliver_from', f.deliver_from, 'deliver_to', f.deliver_to, 'confirmed', f.confirmed) order by f.deliver_from)
      from naturecare_private.order_followups f join public.orders o on o.id = f.order_id
      where f.captain_id = p_captain and f.kind = 'postpone' and f.status = 'open'), '[]'::jsonb),
    -- Parcels to hand back: orders that went out with this captain and were cancelled or returned in the period.
    'returns', coalesce((select jsonb_agg(jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'customer', o.customer_name,
        'status', o.status, 'at', o.status_at, 'pieces', (select coalesce(sum(qty), 0) from public.order_items where order_id = o.id))
        order by o.status_at)
      from public.orders o where o.captain_id = p_captain and o.status in ('cancelled','returned') and o.status_at >= p_from
        and o.status_at < p_to and exists (select 1 from public.order_events v where v.order_id = o.id and v.status = 'in_delivery')), '[]'::jsonb),
    'money', jsonb_build_object(
      'opening', naturecare_private.custody_balance(p_captain, p_from),
      'collections', coalesce((select sum(amount) from e where kind = 'collection'), 0),
      'pickups', coalesce((select -sum(amount) from e where kind = 'pickup_payout'), 0),
      'payments', coalesce((select -sum(amount) from e where kind = 'admin_payment'), 0),
      'adjustments', coalesce((select sum(amount) from e where kind in ('collection_reversal','collection_adjust','payment_reversal')), 0),
      'closing', naturecare_private.custody_balance(p_captain, p_to)))
$$;

create function public.captain_round_preview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); t1 timestamptz;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  t1 := coalesce((select max(period_to) from naturecare_private.captain_rounds where captain_id = me),
    naturecare_private.day_start(naturecare_private.today()));
  return naturecare_private.round_summary(me, t1, now()) || jsonb_build_object('previous',
    (select jsonb_build_object('round_no', round_no, 'at', created_at, 'status', status) from naturecare_private.captain_rounds
      where captain_id = me order by period_to desc limit 1));
end $$;

create function public.captain_close_round(p_request uuid, p_expected_last_seq bigint) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); r naturecare_private.captain_rounds; t1 timestamptz; t2 timestamptz := now(); s jsonb;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  select * into r from naturecare_private.captain_rounds where request_id = p_request;
  if found then return to_jsonb(r) - 'request_id'; end if;
  perform 1 from public.captains where id = me for update;
  t1 := coalesce((select max(period_to) from naturecare_private.captain_rounds where captain_id = me),
    naturecare_private.day_start(naturecare_private.today()));
  s := naturecare_private.round_summary(me, t1, t2);
  if (s->>'last_seq')::bigint is distinct from p_expected_last_seq then
    raise exception using message = 'تغيّرت الحركات منذ فتح المراجعة؛ راجع الملخص المحدّث ثم أقفل',
      detail = jsonb_build_object('code', 'round_changed')::text;
  end if;
  insert into naturecare_private.captain_rounds(captain_id, period_from, period_to, last_seq, snapshot, request_id)
  values (me, t1, t2, (s->>'last_seq')::bigint, s, p_request) returning * into r;
  perform public.notify('admin', null, 'round_closed', 'info', 'إقفال جولة كابتن',
    format('%s أقفل جولته رقم %s للمراجعة.', s->>'captain', r.round_no), null);
  return to_jsonb(r) - 'request_id';
end $$;

create function public.captain_rounds(p_offset integer default 0) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(to_jsonb(r) - 'request_id' order by r.period_to desc), '[]'::jsonb)
  from (select * from naturecare_private.captain_rounds where captain_id = public.my_captain_id()
    order by period_to desc offset greatest(coalesce(p_offset, 0), 0) limit 30) r
$$;

create function public.admin_rounds(p_captain uuid default null, p_status text default 'all', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('rows', coalesce((select jsonb_agg((to_jsonb(r) - 'request_id') || jsonb_build_object('captain', c.name,
      'paid_since', (select coalesce(-sum(amount), 0) from naturecare_private.custody_entries e where e.captain_id = r.captain_id
        and e.kind = 'admin_payment' and e.at >= r.period_to),
      'custody_now', naturecare_private.custody_balance(r.captain_id)) order by r.created_at desc)
    from (select * from naturecare_private.captain_rounds where (p_captain is null or captain_id = p_captain)
      and (p_status = 'all' or status = p_status) order by created_at desc offset greatest(coalesce(p_offset, 0), 0) limit 50) r
    join public.captains c on c.id = r.captain_id), '[]'::jsonb),
    'open', (select count(*) from naturecare_private.captain_rounds where status = 'submitted'));
end $$;

-- Acknowledging a round records that the administration reviewed it. Cash and parcels are received on their own paths.
create function public.admin_ack_round(p_id uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r naturecare_private.captain_rounds;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  update naturecare_private.captain_rounds set status = 'acknowledged', admin_note = nullif(btrim(p_note), ''),
    acknowledged_by = public.current_business_auth_id(), acknowledged_at = now() where id = p_id returning * into r;
  if r.id is null then raise exception 'الجولة غير موجودة'; end if;
  perform public.notify('captain', r.captain_id, 'round_reviewed', 'success', 'راجعت الإدارة جولتك',
    format('الجولة رقم %s روجعت.%s', r.round_no, coalesce(' ' || r.admin_note, '')), null);
  return to_jsonb(r) - 'request_id';
end $$;

-- Administration lists of follow-ups.
create function public.admin_followups(p_filter text default 'postponed', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object(
    'counts', jsonb_build_object(
      'postponed', (select count(*) from naturecare_private.order_followups where status = 'open' and kind = 'postpone'),
      'due', (select count(*) from naturecare_private.order_followups where status = 'open' and due_at <= now()),
      'overdue', (select count(*) from naturecare_private.order_followups where status = 'open' and kind = 'postpone' and deliver_from < now()),
      'repeated', (select count(*) from naturecare_private.order_followups where status = 'open' and kind = 'postpone' and postpone_count >= 2),
      'calls', (select count(*) from naturecare_private.order_followups where status = 'open' and kind = 'call')),
    'rows', coalesce((select jsonb_agg(naturecare_private.followup_json(f) || jsonb_build_object('order_no', o.order_no,
        'customer', o.customer_name, 'captain', c.name, 'area', a.name, 'province', p.name, 'order_status', o.status,
        'events', (select coalesce(jsonb_agg(jsonb_build_object('kind', v.kind, 'data', v.data, 'actor_kind', v.actor_kind, 'at', v.at)
          order by v.at desc), '[]'::jsonb) from naturecare_private.order_followup_events v where v.followup_id = f.id))
        order by f.due_at)
      from (select * from naturecare_private.order_followups where status = 'open' and (
          (p_filter = 'postponed' and kind = 'postpone') or (p_filter = 'due' and due_at <= now())
          or (p_filter = 'overdue' and kind = 'postpone' and deliver_from < now())
          or (p_filter = 'repeated' and kind = 'postpone' and postpone_count >= 2) or (p_filter = 'calls' and kind = 'call'))
        order by due_at offset greatest(coalesce(p_offset, 0), 0) limit 50) f
      join public.orders o on o.id = f.order_id join public.captains c on c.id = f.captain_id
      left join public.delivery_areas a on a.id = o.area_id left join public.delivery_provinces p on p.id = o.province_id), '[]'::jsonb));
end $$;

-- For the marketer app (ChatGPT): what the marketer may see of a follow-up (never the captain's internal note).
create function public.marketer_order_followup(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null or not exists (select 1 from public.orders where id = p_order and membership_id = member) then
    raise exception 'الطلب غير متاح'; end if;
  return (select jsonb_build_object('postponed', f.kind = 'postpone', 'deliver_from', f.deliver_from, 'deliver_to', f.deliver_to,
      'confirmed', f.confirmed, 'shared_note', f.shared_note, 'reason', f.reason, 'postpone_count', f.postpone_count,
      'call_at', (select due_at from naturecare_private.order_followups where order_id = p_order and kind = 'call' and status = 'open'))
    from naturecare_private.order_followups f where f.order_id = p_order and f.status = 'open'
    order by case when f.kind = 'postpone' then 0 else 1 end limit 1);
end $$;

-- Grants: every function above is either private or checks its caller.
do $$ declare f text; begin
  foreach f in array array[
    'captain_account_overview(date,date)', 'captain_custody_log(date,date,text,text,text,boolean,integer,integer)',
    'captain_custody_entry(bigint)', 'captain_issue_statement(date,date,text)', 'captain_pickups(text,integer)',
    'captain_get_settings()', 'captain_save_settings(jsonb)', 'captain_set_call_reminder(uuid,timestamptz,uuid,integer)',
    'captain_cancel_followup(uuid,integer)', 'captain_snooze_followup(uuid,integer)',
    'captain_postpone_order(uuid,text,text,text,timestamptz,timestamptz,timestamptz,boolean,uuid,integer)',
    'captain_resume_order(uuid)', 'captain_followup_outcome(uuid,text,text,timestamptz,integer)',
    'captain_order_revisions(uuid)', 'admin_order_revisions(uuid)', 'marketer_order_revisions(uuid)',
    'captain_ack_revision(uuid,integer)', 'captain_deliver_order(uuid,integer,text)',
    'captain_request_decision(uuid,text,text,uuid)', 'captain_seen_decision(uuid)', 'admin_decisions(text,integer)',
    'admin_answer_decision(uuid,text,boolean)', 'captain_operations()', 'captain_round_preview()',
    'captain_close_round(uuid,bigint)', 'captain_rounds(integer)', 'admin_rounds(uuid,text,integer)',
    'admin_ack_round(uuid,text)', 'admin_followups(text,integer)', 'marketer_order_followup(uuid)'] loop
    execute format('revoke all on function public.%s from public, anon', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
do $$ declare f record; begin
  for f in select p.oid::regprocedure sig from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'naturecare_private' and p.proname in ('currency_label','order_custody_value','trg_custody_order',
      'trg_custody_payment','custody_rows','custody_balance','custody_title','day_start','today','custody_row_json','pickup_state',
      'actor_kind','followup_event','followup_json','my_open_order','trg_followups_order','order_snapshot','snapshot_changes',
      'trg_order_revision','revisions_json','decision_json','round_summary') loop
    execute format('revoke all on function %s from public, anon, authenticated', f.sig);
  end loop;
end $$;

notify pgrst, 'reload schema';
commit;
