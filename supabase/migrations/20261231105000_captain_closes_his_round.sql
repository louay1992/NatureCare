-- The captain closes his round himself (owner, 29 December 2026): he sees its statement at once, counts his cash against it, and
-- waits for nobody. The administration reads the statements, and neither reviews nor approves them.
--
-- What changes: a closed round is complete (those that waited for a review are closed too; those that were reviewed keep it). Its
-- statement says which cash must be with him, what he earned and what moved. His count is kept with it and stays his own. The
-- notice to the console is news, and nothing in it waits.
-- What does not: closing moves no cash, no stock and no balance, and an app that closes without a count still can.
-- Order: before or after the console and the app. A console that was open before is told that there is nothing to review.
-- The way back: docs/verification/captain-closes-his-round-rollback.sql.
set local lock_timeout = '800ms';

-- 1) A round is closed when its captain closes it -------------------------------------------------------------------------
alter table naturecare_private.captain_rounds drop constraint captain_rounds_status_check;
do $$ begin
  -- Only when there is one: every update of a status, also of no row, tells the open consoles that the rounds changed.
  if exists (select 1 from naturecare_private.captain_rounds where status = 'submitted') then
    update naturecare_private.captain_rounds set status = 'closed' where status = 'submitted';
  end if;
end $$;
alter table naturecare_private.captain_rounds alter column status set default 'closed',
  add constraint captain_rounds_status_check check (status in ('closed','acknowledged')),
  add column cash_count jsonb;

-- The review is over. The function stays for a console that was open before this, and says so.
create or replace function public.admin_ack_round(p_id uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  raise exception 'إغلاق الجولة إجراء يخص الكابتن ولا يحتاج مراجعة. حدّث الصفحة';
end $$;

-- 2) The statement ---------------------------------------------------------------------------------------------------------
-- How the customer's money came: in the captain's hand, into his own Sham Cash account, to the administration itself, out of a
-- balance, or through the shipping company.
create function naturecare_private.round_method(o public.orders) returns text
language sql immutable set search_path = '' as $$
  select case when o.fulfillment_type = 'shipping' then 'shipping' when o.order_source = 'personal_wallet' then 'wallet'
    when o.tsa_managed then 'admin' when o.payment_method = 'cash' then 'cash' else 'sham' end
$$;

-- The cash that must be with him. What he owes (custody) is not all with him: the shipping company's money stands apart; what he
-- declared to the administration waits for its confirmation, and what he handed to a colleague waits for the colleague's.
-- Of the rest, the money of customers who paid into his own Sham Cash account is there and not among the notes.
-- His own money in the same drawer: what he earned (his wages, and his profit on what he sold himself), and what the
-- administration owed him when the round began (he keeps it out of what he collects).
create function naturecare_private.round_cash(p_captain uuid, p_from timestamptz, p_to timestamptz, p_opening numeric, p_custody numeric,
  p_earned numeric) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_shipping numeric; v_handed numeric; v_shipping_handed numeric; v_given numeric; v_held numeric; v_sham numeric;
begin
  select x.shipping into v_shipping from naturecare_private.custody_scope_split(p_captain) x;
  select coalesce(sum(r.amount) filter (where r.scope = 'delivery'), 0), coalesce(sum(r.amount) filter (where r.scope = 'shipping'), 0)
    into v_handed, v_shipping_handed
    from naturecare_private.captain_payment_requests r where r.captain_id = p_captain and r.status = 'pending';
  select coalesce(sum(t.amount), 0) into v_given from naturecare_private.peer_transfers t
    where t.sender_id = p_captain and t.kind = 'cash' and t.status in ('pending','disputed') and t.handed_over;
  v_held := p_custody - v_shipping - v_handed - v_given;
  -- His Sham Cash account: what he found in it when he closed the round before (less the wages counted with it), or else what that
  -- statement left in it; and what customers paid into it since. A transfer to the administration leaves it once, when he declares
  -- it, and comes back if it is refused later.
  select greatest(coalesce((r.cash_count->>'sham')::numeric - case when (r.cash_count->>'own')::boolean then (r.snapshot->'wages'->>'sham')::numeric else 0 end,
      (r.snapshot->'cash'->>'sham')::numeric), 0) into v_sham
    from naturecare_private.captain_rounds r where r.captain_id = p_captain and r.period_to <= p_from order by r.period_to desc limit 1;
  v_sham := coalesce(v_sham, 0) + (select coalesce(sum(naturecare_private.order_custody_value(o.owed_amount, o.items_total)), 0)
      from public.orders o where o.captain_id = p_captain and o.status = 'delivered' and o.delivered_at >= p_from and o.delivered_at < p_to
        and naturecare_private.round_method(o) = 'sham')
    - (select coalesce(sum(case when r.created_at >= p_from then r.amount else -r.amount end), 0)
      from naturecare_private.captain_payment_requests r where r.captain_id = p_captain and r.method = 'shamcash' and r.scope = 'delivery'
        and (r.created_at >= p_from and r.created_at < p_to and r.status in ('pending','approved')
          or r.created_at < p_from and r.decided_at >= p_from and r.decided_at < p_to and r.status in ('rejected','cancelled')));
  v_sham := least(greatest(v_sham, 0), greatest(v_held, 0));
  return jsonb_build_object('custody', p_custody, 'handed', v_handed, 'given', v_given, 'held', v_held,
    'sham', v_sham, 'pocket', greatest(v_held, 0) - v_sham, 'own', p_earned + greatest(-p_opening, 0),
    'shipping', v_shipping, 'shipping_held', v_shipping - v_shipping_handed);
end $$;

-- His own part of the fee: the whole of it, except on a shipping order, whose officer the company pays apart.
create function naturecare_private.round_wage(o public.orders) returns numeric
language sql immutable set search_path = '' as $$
  select case when o.fulfillment_type = 'shipping' then 0 else coalesce(o.delivery_fee, 0) end
$$;

-- His own profit on what he sold himself: the customer's price less what he owes for it. A sale that came back took it along.
create function naturecare_private.round_sale_profit(o public.orders) returns numeric
language sql immutable set search_path = '' as $$
  select case when o.order_source = 'captain_sale' and o.status = 'delivered'
    then o.items_total - naturecare_private.order_custody_value(o.owed_amount, o.items_total) else 0 end
$$;

-- What he earned in the round. An order that came back after he delivered it was delivered: its wage stays. The profit on his own
-- sales stands beside the wages and is no part of their total.
create function naturecare_private.round_wages(p_captain uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  with o as (select naturecare_private.round_wage(x) wage, naturecare_private.round_sale_profit(x) profit, naturecare_private.round_method(x) method
      from public.orders x
      where x.captain_id = p_captain and x.status in ('delivered','returned') and x.delivered_at >= p_from and x.delivered_at < p_to),
    e as (select x.kind, x.amount, x.withdrawal_id from naturecare_private.custody_entries x
      where x.captain_id = p_captain and x.at >= p_from and x.at < p_to),
    w as (select (select coalesce(sum(wage), 0) from o) orders, (select coalesce(sum(wage) filter (where method = 'sham'), 0) from o) sham,
      (select coalesce(sum(profit), 0) from o) sales,
      (select coalesce(sum(case e.kind when 'pickup_payout' then p.fee else -p.fee end), 0) from e
        join naturecare_private.withdrawals p on p.id = e.withdrawal_id where e.kind in ('pickup_payout','payment_reversal')) pickups,
      (select coalesce(-sum(amount) filter (where kind = 'reward_delivery_fee'), 0) from e) gifts,
      (select coalesce(-sum(amount) filter (where kind = 'exchange_fee'), 0) from e) exchanges,
      (select coalesce(-sum(amount) filter (where kind = 'incentive_offset'), 0) from e) incentives)
  select to_jsonb(w) || jsonb_build_object('total', orders + pickups + gifts + exchanges + incentives) from w
$$;

-- The movements of the round, the newest first, each with what he owed after it: the last 300, and how many there were.
create function naturecare_private.round_operations(p_captain uuid, p_from timestamptz, p_to timestamptz, p_opening numeric) returns jsonb
language sql stable security definer set search_path = '' as $$
  with e as (select x.*, p_opening + sum(x.amount) over (order by x.at, x.seq rows unbounded preceding) balance
      from naturecare_private.custody_entries x where x.captain_id = p_captain and x.at >= p_from and x.at < p_to)
  select jsonb_build_object('operations_count', (select count(*) from e), 'operations', coalesce((select jsonb_agg(
      jsonb_strip_nulls(naturecare_private.custody_row_json(e.seq, e.at, e.kind, e.amount, e.currency, e.order_id, e.payment_id,
        e.withdrawal_id, e.note, e.source, e.balance)) - array['currency','source','status','direction','before'] order by e.at desc, e.seq desc)
    from (select * from e order by at desc, seq desc limit 300) e), '[]'::jsonb))
$$;

alter function naturecare_private.round_summary(uuid,timestamptz,timestamptz) rename to round_summary_before_count;
create function naturecare_private.round_summary(p_captain uuid, p_from timestamptz, p_to timestamptz) returns jsonb
language sql stable security definer set search_path = '' as $$
  -- Once each: without this the planner calls them again at every place that reads them.
  with x as materialized (select naturecare_private.round_summary_before_count(p_captain, p_from, p_to) s,
    naturecare_private.round_wages(p_captain, p_from, p_to) w)
  select s || naturecare_private.round_operations(p_captain, p_from, p_to, (s->'money'->>'opening')::numeric) || jsonb_build_object(
    -- The monthly incentive paid out of what he owes: the one movement that had no line.
    'money', (s->'money') || jsonb_build_object('incentives', w->'incentives'),
    'delivered', coalesce((select jsonb_agg(d || jsonb_build_object('method', naturecare_private.round_method(o),
        'fee', naturecare_private.round_wage(o)) order by o.delivered_at, o.id)
      from jsonb_array_elements(s->'delivered') d join public.orders o on o.id = (d->>'order_id')::uuid), '[]'::jsonb),
    'pendingPayments', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'request_no', r.request_no, 'amount', r.amount, 'scope', r.scope,
        'label', naturecare_private.captain_request_label(r.kind, r.method), 'at', r.created_at) order by r.created_at)
      from naturecare_private.captain_payment_requests r where r.captain_id = p_captain and r.status = 'pending'), '[]'::jsonb),
    'pendingPeer', coalesce((select jsonb_agg(p || jsonb_build_object('handed_over', t.handed_over) order by t.created_at, t.id)
      from jsonb_array_elements(s->'pendingPeer') p join naturecare_private.peer_transfers t on t.id = (p->>'id')::uuid), '[]'::jsonb),
    'wages', w,
    'cash', naturecare_private.round_cash(p_captain, p_from, p_to, (s->'money'->>'opening')::numeric, (s->'money'->>'closing')::numeric,
      (w->>'total')::numeric + (w->>'sales')::numeric))
  from x
$$;
revoke all on function naturecare_private.round_method(public.orders), naturecare_private.round_wage(public.orders),
  naturecare_private.round_sale_profit(public.orders),
  naturecare_private.round_wages(uuid,timestamptz,timestamptz), naturecare_private.round_operations(uuid,timestamptz,timestamptz,numeric),
  naturecare_private.round_cash(uuid,timestamptz,timestamptz,numeric,numeric,numeric), naturecare_private.round_summary(uuid,timestamptz,timestamptz)
  from public, anon, authenticated;

-- 3) His count of the cash, and closing -----------------------------------------------------------------------------------
-- Notes of each value or one sum, what he finds in his Sham Cash account (`sham_seen` is false when he did not look, and the sum of
-- the records stands there), and whether his own money is counted with it. The difference is taken from all that must be with him,
-- so the split between notes and account is only a help while counting.
create function naturecare_private.round_count(p_count jsonb, p_cash jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare v_notes jsonb := p_count->'notes'; v_cash numeric; v_sham numeric; v_own boolean; v_expected numeric; v_ok boolean;
begin
  if p_count is null or jsonb_typeof(p_count) = 'null' then return null; end if;
  -- The kinds of the values first, then the values: a text or a list among them must not end in an error of the database.
  v_ok := jsonb_typeof(p_count) = 'object' and jsonb_typeof(p_count->'expected') = 'number'
    and coalesce(jsonb_typeof(p_count->'sham'), 'number') = 'number' and coalesce(jsonb_typeof(p_count->'own'), 'boolean') = 'boolean'
    and coalesce(jsonb_typeof(p_count->'sham_seen'), 'boolean') = 'boolean'
    and concat(jsonb_typeof(v_notes), jsonb_typeof(p_count->'cash')) in ('object','number');
  if v_ok is not true then raise exception 'راجع عدّ النقد ثم أغلق الجولة'; end if;
  if v_notes is not null then
    select count(*) <= 20 and coalesce(bool_and(x.key ~ '^[1-9][0-9]{0,5}$' and jsonb_typeof(x.value) = 'number'), true) into v_ok
      from jsonb_each(v_notes) x;
    if not v_ok then raise exception 'راجع عدّ النقد ثم أغلق الجولة'; end if;
    select coalesce(bool_and(x.value::numeric between 0 and 100000 and x.value::numeric = trunc(x.value::numeric)), true) into v_ok
      from jsonb_each_text(v_notes) x;
    if not v_ok then raise exception 'راجع عدّ النقد ثم أغلق الجولة'; end if;
    select coalesce(sum(x.key::numeric * x.value::numeric), 0),
        coalesce(jsonb_object_agg(x.key, x.value::numeric) filter (where x.value::numeric > 0), '{}'::jsonb)
      into v_cash, v_notes from jsonb_each_text(v_notes) x;
  else
    v_cash := (p_count->>'cash')::numeric;
  end if;
  v_sham := coalesce((p_count->>'sham')::numeric, 0);
  if not (v_cash between 0 and 9999999999.99 and v_sham between 0 and 9999999999.99 and v_cash = round(v_cash, 2) and v_sham = round(v_sham, 2)) then
    raise exception 'راجع عدّ النقد ثم أغلق الجولة'; end if;
  v_own := coalesce((p_count->>'own')::boolean, false);
  v_expected := (p_cash->>'held')::numeric + case when v_own then (p_cash->>'own')::numeric else 0 end;
  return jsonb_strip_nulls(jsonb_build_object('notes', v_notes, 'cash', v_cash, 'sham', v_sham, 'sham_seen', p_count->'sham_seen',
    'own', v_own, 'expected', v_expected, 'total', v_cash + v_sham, 'gap', v_cash + v_sham - greatest(v_expected, 0)));
end $$;

-- What he saw is what he closes: the round that began then (p_from), its movements, and, when he counted, the sum he counted
-- against. An app of before this sends the first two arguments only.
drop function public.captain_close_round(uuid,bigint);
create function public.captain_close_round(p_request uuid, p_expected_last_seq bigint, p_count jsonb default null, p_from timestamptz default null)
returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); r naturecare_private.captain_rounds; t1 timestamptz; t2 timestamptz := now(); s jsonb; v_count jsonb;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if p_request is null then raise exception 'معرّف محاولة الإغلاق مطلوب'; end if;
  perform pg_advisory_xact_lock(hashtextextended('captain-close-round:'||p_request::text,0));
  select * into r from naturecare_private.captain_rounds where request_id = p_request;
  if found then
    if r.captain_id is distinct from me or r.last_seq is distinct from p_expected_last_seq
      then raise exception 'محاولة إغلاق مختلفة. افتح كشف الجولة من جديد'; end if;
    return to_jsonb(r) - 'request_id';
  end if;
  perform 1 from public.captains where id = me for update;
  t1 := coalesce((select max(period_to) from naturecare_private.captain_rounds where captain_id = me),
    naturecare_private.day_start(naturecare_private.today()));
  s := naturecare_private.round_summary(me, t1, t2);
  v_count := naturecare_private.round_count(p_count, s->'cash');
  -- Closed meanwhile on his other phone, a new movement, or a sum that changed without one (a payment he declared, or its answer).
  -- A movement whose writer began after this and was served before it stands past the end of the statement: it is told as new too,
  -- so an approved payment is never missing from both the payments and the cash, and an order never parts from its money.
  if p_from is distinct from t1 and p_from is not null or (s->>'last_seq')::bigint is distinct from p_expected_last_seq
    or exists (select 1 from naturecare_private.custody_entries e where e.captain_id = me and e.at >= t2)
    or v_count is not null and (v_count->>'expected')::numeric is distinct from round((p_count->>'expected')::numeric, 2) then
    raise exception using message = 'تغيّرت حركات الجولة بعد أن فتحت كشفها. راجع الكشف المحدّث ثم أغلقها',
      detail = jsonb_build_object('code', 'round_changed')::text;
  end if;
  insert into naturecare_private.captain_rounds(captain_id, period_from, period_to, last_seq, snapshot, request_id, cash_count)
  values (me, t1, t2, (s->>'last_seq')::bigint, s, p_request, v_count) returning * into r;
  perform public.notify('admin', null, 'round_closed', 'info', 'كابتن أغلق جولته', format('%s أغلق جولته رقم %s. الطلبات المسلّمة: %s.',
    s->>'captain', r.round_no, jsonb_array_length(s->'delivered')), null);
  return to_jsonb(r) - 'request_id';
end $$;
revoke all on function naturecare_private.round_count(jsonb,jsonb), public.captain_close_round(uuid,bigint,jsonb,timestamptz)
  from public, anon, authenticated;
grant execute on function public.captain_close_round(uuid,bigint,jsonb,timestamptz) to authenticated;

-- 4) Reading the statements ------------------------------------------------------------------------------------------------
-- The console, the newest first. His count of the cash is his own check and stays with him, and with it the split between his hand
-- and his Sham Cash account, which goes on from what he found there; the movements stand in his account.
create or replace function public.admin_rounds(p_captain uuid default null, p_status text default 'all', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('rows', coalesce((select jsonb_agg((to_jsonb(r) - array['request_id','cash_count']) || jsonb_build_object(
      'snapshot', r.snapshot - 'operations' #- '{cash,sham}' #- '{cash,pocket}', 'captain', c.name,
      'paid_since', (select coalesce(-sum(e.amount), 0) from naturecare_private.custody_entries e where e.captain_id = r.captain_id
        and e.kind = 'admin_payment' and e.at >= r.period_to),
      'custody_now', naturecare_private.custody_balance(r.captain_id)) order by r.created_at desc, r.id)
    from (select * from naturecare_private.captain_rounds x where (p_captain is null or x.captain_id = p_captain)
      and (p_status = 'all' or x.status = p_status) order by x.created_at desc, x.id offset greatest(coalesce(p_offset, 0), 0) limit 50) r
    join public.captains c on c.id = r.captain_id), '[]'::jsonb),
    -- Read by a console that was open before this: no list of rounds that wait, and none waiting.
    'oldest_first', false, 'open', 0);
end $$;

-- The captain, his own only. The open round names the one before it: a difference he left there is still with him, and explains
-- the same difference today.
create or replace function public.captain_round_preview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); t1 timestamptz;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  t1 := coalesce((select max(period_to) from naturecare_private.captain_rounds where captain_id = me),
    naturecare_private.day_start(naturecare_private.today()));
  return naturecare_private.round_summary(me, t1, now()) || jsonb_build_object('previous',
    (select jsonb_build_object('id', id, 'round_no', round_no, 'at', created_at, 'status', status, 'gap', cash_count->'gap')
      from naturecare_private.captain_rounds where captain_id = me order by period_to desc limit 1));
end $$;
-- The list is light: the orders and the movements stay in the statement he opens.
create or replace function public.captain_rounds(p_offset integer default 0) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg((to_jsonb(r) - 'request_id') || jsonb_build_object(
      'snapshot', r.snapshot - array['delivered','postponed','returns','pendingPeer','pendingPayments','operations'],
      'counts', (select jsonb_object_agg(k, jsonb_array_length(r.snapshot->k)) from unnest(array['delivered','postponed','returns']) k))
    order by r.period_to desc), '[]'::jsonb)
  from (select * from naturecare_private.captain_rounds where captain_id = public.my_captain_id()
    order by period_to desc offset greatest(coalesce(p_offset, 0), 0) limit 30) r
$$;
create function public.captain_round(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare r naturecare_private.captain_rounds;
begin
  select * into r from naturecare_private.captain_rounds where id = p_id and captain_id = public.my_captain_id();
  if not found then raise exception 'الكشف غير موجود'; end if;
  return to_jsonb(r) - 'request_id';
end $$;
revoke all on function public.captain_round(uuid) from public, anon, authenticated;
grant execute on function public.captain_round(uuid) to authenticated;

-- 5) Its notice is news: no record waits behind it, in the console's centre and on the phones of those who chose this line ----
do $migration$
declare p text[]; src text;
begin
  foreach p slice 1 in array array[
    array['naturecare_private.notice_kinds()', $q$('round_closed', 'rounds', null, true)$q$, $q$('round_closed', 'rounds', null, false)$q$],
    array['naturecare_private.notice_record(public.notifications)', $q$select r.id, r.status = 'submitted' from naturecare_private.captain_rounds$q$,
      $q$select r.id, false from naturecare_private.captain_rounds$q$],
    array['naturecare_private.notices_to_check()', $q$      select 'round_closed' kind, r.created_at from naturecare_private.captain_rounds r where r.status = 'submitted'
      union all select 'payment_request', r.created_at$q$, $q$      select 'payment_request' kind, r.created_at$q$],
    array['naturecare_private.notices_to_check()', $q$n.kind in ('round_closed', 'payment_request',$q$, $q$n.kind in ('payment_request',$q$],
    array['naturecare_private.console_push_kinds()', $q$('round_closed', 'round', false)$q$, $q$('round_closed', 'round', true)$q$]] loop
    src := pg_get_functiondef(p[1]::regprocedure);
    if length(src) - length(replace(src, p[2], '')) <> length(p[2]) then raise exception 'unexpected definition of %', p[1]; end if;
    execute replace(src, p[2], p[3]);
  end loop;
end $migration$;

notify pgrst, 'reload schema';
