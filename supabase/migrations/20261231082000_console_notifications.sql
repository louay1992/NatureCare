-- The console's notification centre (finding 42). It listed 100 messages that opened nothing, with no unread number.
-- The table already holds the kind, the order and who read each notice; what was missing is the way from a notice to its
-- record, the number for the bell, what still waits first, and reading for an account with some sections only.
--
-- admin_notifications(filter, offset, limit) lists the notices of the sections the account may open: each with a target
-- (the route, the record's id, and a page or a search text where the route needs one) and needs_action, true while the
-- record itself still waits, so a handled request leaves the top by itself. admin_notifications_read(ids, until) marks
-- them read for this account only. mark_notifications_read, which the captain app calls, is not touched.
--
-- Most notices carry no record id, so the record is found by what the sending function writes: the request number in the
-- title, or the time of the same transaction. A kind that is not in notice_kinds() is shown to full administrators only,
-- without a link (an unknown kind with an order opens the order).
--
-- To go back (no other function and no data changes):
--   drop function public.admin_notifications_read(uuid[], timestamptz), public.admin_notifications(text, integer, integer),
--     naturecare_private.notice_json(public.notifications, text, text[], text[]), naturecare_private.notice_record(public.notifications),
--     naturecare_private.notices_to_check(), naturecare_private.express_waits(naturecare_private.express_contract),
--     naturecare_private.exchange_step(naturecare_private.exchanges), naturecare_private.notice_kinds();
--   drop index public.notifications_admin_kind;

-- One line for each kind sent to the administration: the section that owns it, the page of that section, whether its
-- record can wait for a decision, and a second section that reads and decides the same records (finance and the captains'
-- payment requests, captain_requests_access). peer_transfer has two sections (cash and stock), decided by the transfer itself.
create function naturecare_private.notice_kinds()
returns table(kind text, section text, page text, waits boolean, also text)
language sql immutable set search_path = '' as $$
  select v.*, case v.kind when 'payment_request' then 'finance' end from (values ('status', 'orders', null::text, true), ('staff_order', 'orders', null, true), ('new_order', 'orders', null, true),
    ('order_edit', 'orders', null, true), ('order_return', 'orders', null, false), ('captain_note', 'orders', null, false),
    ('payment_method', 'orders', null, false), ('price_request', 'orders', 'pricing', true), ('order_exchange', 'orders', 'exchanges', true),
    ('decision_request', 'decisions', null, true), ('followup_escalated', 'followups', null, true), ('followup_cancel_request', 'followups', null, true),
    ('payment_request', 'captain-requests', null, true), ('withdrawal', 'pickups', null, true), ('round_closed', 'rounds', null, true),
    ('supply_request', 'stock', 'supply', true), ('supervisor_application', 'leadership', null, true), ('supervisor_escalation', 'leadership', null, true),
    ('team_request', 'teams', null, true), ('invest_deposit', 'investments', null, true), ('peer_transfer', null, null, true),
    ('availability_inquiry', 'catalogue', 'availability', true), ('availability_suggestion', 'catalogue', 'availability', false),
    ('negative_balance', 'rewards', null, false), ('info', 'points', 'rewards', false)) v(kind, section, page, waits)
$$;

-- What an exchange waits for from the administration: a review or a step (the desk's pending and action modes, without
-- the cases that wait for the seller's answer).
create function naturecare_private.exchange_step(x naturecare_private.exchanges)
returns boolean language sql immutable set search_path = '' as $$
  select x.status in ('review', 'ready', 'failed', 'returning', 'completed') or (x.status = 'assigned' and x.shipping)
$$;

-- What a fast delivery waits for from the administration, as the monitor's open queue counts it (admin_waiting_work): an objection
-- or a review while the order is open, or a report about the delivery, which comes when it has ended.
create function naturecare_private.express_waits(x naturecare_private.express_contract)
returns boolean language sql immutable set search_path = '' as $$
  select (x.phase not in ('completed', 'cancelled', 'returned') and (x.approval in ('dispute', 'unknown') or x.phase = 'review'))
    or (x.receipt in ('missing', 'different') and x.reviewed is null)
$$;

-- The record behind a notice and whether it still waits. No row when there is none, or it is gone.
create function naturecare_private.notice_record(n public.notifications)
returns table(record_id uuid, waiting boolean) language plpgsql stable security definer set search_path = '' as $$
declare no text := substring(n.title from '#([0-9]{1,18})');
begin
  case n.kind
  when 'status' then
    -- Only the Express cases the monitor lists: an objection or a review of an order that is still open, or a delivery report
    -- nobody reviewed. The order's own news has the same kind and level («الزبون لم يرد»), so the Express notices are told by
    -- the words they begin with; a test reads them from the functions that send them.
    return query select x.id, coalesce(naturecare_private.express_waits(x), false)
      from naturecare_private.express_contract x where x.id = n.order_id and n.level = 'warn'
        and n.title ~ '^(اعتراض زبون|تصعيد اعتراض|تحقق من التسليم|مراجعة التسليم|مراجعة Express|متابعة تأكيد المنتجات والمبلغ|متابعة رسالة طلب)';
  when 'staff_order', 'new_order' then
    return query select o.id, o.status = 'new' and o.captain_id is null from public.orders o where o.id = n.order_id;
  when 'order_edit' then
    return query select r.id, r.status = 'pending' from naturecare_private.order_edit_requests r
      where r.order_id = n.order_id and r.created_at <= n.created_at order by r.created_at desc limit 1;
  when 'price_request' then
    return query select r.id, r.status = 'pending' from public.price_requests r
      where r.order_id = n.order_id and r.created_at <= n.created_at order by r.created_at desc limit 1;
  when 'decision_request' then
    return query select d.id, d.status = 'open' from naturecare_private.order_decisions d
      where d.order_id = n.order_id and d.created_at <= n.created_at order by d.created_at desc limit 1;
  when 'followup_escalated', 'followup_cancel_request' then
    return query select f.id, f.status = 'open' from naturecare_private.order_followups f
      where f.order_id = n.order_id and f.created_at <= n.created_at order by f.created_at desc limit 1;
  when 'supervisor_escalation' then
    return query select e.id, e.closed_at is null from naturecare_private.supervisor_escalations e
      where e.order_id = n.order_id and e.created_at between n.created_at - interval '10 seconds' and n.created_at + interval '10 seconds' order by e.created_at limit 1;
  when 'order_exchange' then
    return query select x.id, naturecare_private.exchange_step(x) from naturecare_private.exchanges x where x.request_no = no::bigint;
  when 'withdrawal' then
    -- The captain gave it back: it waits until another captain has it or it is decided.
    return query select w.id, w.status = 'pending' and w.captain_id is null from naturecare_private.withdrawals w where w.request_no = no::bigint;
  when 'supply_request' then
    return query select s.id, s.status in ('open', 'seen') from public.supply_requests s where s.request_no = no::bigint;
  when 'invest_deposit' then
    return query select d.id, d.status = 'pending_review' from naturecare_private.invest_deposits d
      where d.deposit_no = substring(n.body from 'NC-DEP-([0-9]{1,18})')::bigint;
  when 'round_closed' then
    return query select r.id, r.status = 'submitted' from naturecare_private.captain_rounds r where r.created_at = n.created_at limit 1;
  when 'payment_request' then
    -- Written in the same transaction with the clock of the moment, after the notice's own time.
    return query select r.id, r.status = 'pending' from naturecare_private.captain_payment_requests r
      left join public.captains c on c.id = r.captain_id
      where r.created_at >= n.created_at and r.created_at < n.created_at + interval '10 seconds' and right(n.title, length(c.name)) = c.name
      order by r.created_at limit 1;
  when 'supervisor_application' then
    return query select a.id, a.status = 'pending' from naturecare_private.supervisor_applications a
      where a.created_at >= n.created_at and a.created_at < n.created_at + interval '10 seconds' and right(n.title, length(a.name)) = a.name
      order by a.created_at limit 1;
  when 'team_request' then
    return query select r.id, r.status = 'pending' from naturecare_private.team_requests r
      where r.created_at >= n.created_at and r.created_at < n.created_at + interval '10 seconds' and right(n.title, length(r.name)) = r.name
      order by r.created_at limit 1;
  when 'availability_inquiry' then
    return query select i.id, i.status = 'open' from public.availability_inquiries i join public.products p on p.id = i.product_id
      where i.created_at between n.created_at and n.created_at + interval '10 seconds' and left(n.body, length(p.name)) = p.name order by i.created_at limit 1;
  when 'peer_transfer' then
    return query select t.id, t.status in ('pending', 'disputed') from naturecare_private.peer_transfers t where t.id = n.peer_transfer_id;
  else return;
  end case;
end $$;

-- The notices whose record may still wait, reached from the records that wait and not from the newest notices, so an old
-- request stays on top however many notices came after it. This only narrows the search, by the order, the time or the
-- number notice_record finds each record by; notice_record decides, and a test holds the two together. The kinds are
-- written out beside each join, so that the index below leaves the thousands of order notices out of it.
create function naturecare_private.notices_to_check()
returns setof uuid language sql stable security definer set search_path = '' as $$
  select n.id from (
      select r.order_id from public.price_requests r where r.status = 'pending'
      union select r.order_id from naturecare_private.order_edit_requests r where r.status = 'pending'
      union select d.order_id from naturecare_private.order_decisions d where d.status = 'open'
      union select f.order_id from naturecare_private.order_followups f where f.status = 'open'
      union select e.order_id from naturecare_private.supervisor_escalations e where e.closed_at is null
      union select o.id from public.orders o where o.status = 'new' and o.captain_id is null
      union select x.id from naturecare_private.express_contract x where naturecare_private.express_waits(x)) w
    join public.notifications n on n.order_id = w.order_id where n.audience = 'admin'
  union all
  select n.id from (
      select 'round_closed' kind, r.created_at from naturecare_private.captain_rounds r where r.status = 'submitted'
      union all select 'payment_request', r.created_at from naturecare_private.captain_payment_requests r where r.status = 'pending'
      union all select 'supervisor_application', a.created_at from naturecare_private.supervisor_applications a where a.status = 'pending'
      union all select 'team_request', r.created_at from naturecare_private.team_requests r where r.status = 'pending'
      union all select 'availability_inquiry', i.created_at from public.availability_inquiries i where i.status = 'open') w
    join public.notifications n on n.kind = w.kind and n.created_at between w.created_at - interval '10 seconds' and w.created_at
    where n.audience = 'admin' and n.kind in ('round_closed', 'payment_request', 'supervisor_application', 'team_request', 'availability_inquiry')
  union all
  select n.id from (
      select 'order_exchange' kind, x.request_no no from naturecare_private.exchanges x where naturecare_private.exchange_step(x)
      union all select 'withdrawal', w.request_no from naturecare_private.withdrawals w where w.status = 'pending' and w.captain_id is null
      union all select 'supply_request', s.request_no from public.supply_requests s where s.status in ('open', 'seen')
      union all select 'invest_deposit', d.deposit_no from naturecare_private.invest_deposits d where d.status = 'pending_review') w
    join public.notifications n on n.kind = w.kind and w.no = case n.kind when 'invest_deposit' then substring(n.body from 'NC-DEP-([0-9]{1,18})')
      else substring(n.title from '#([0-9]{1,18})') end::bigint
    where n.audience = 'admin' and n.kind in ('order_exchange', 'withdrawal', 'supply_request', 'invest_deposit')
  union all
  select n.id from naturecare_private.peer_transfers t join public.notifications n on n.peer_transfer_id = t.id
    where t.status in ('pending', 'disputed') and n.audience = 'admin' and n.kind = 'peer_transfer'
$$;

create index notifications_admin_kind on public.notifications (kind, created_at desc) where audience = 'admin';

-- A notice as the console draws it. The target is given only for a section the account may open; p_waits: the kinds that can
-- wait for this account.
create function naturecare_private.notice_json(n public.notifications, p_reader text, p_sections text[], p_waits text[])
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare k record; r record; place text; look text;
begin
  select * into k from naturecare_private.notice_kinds() x where x.kind = n.kind;
  select * into r from naturecare_private.notice_record(n) limit 1;
  place := case when n.kind = 'peer_transfer' then (select 'peer-' || t.kind from naturecare_private.peer_transfers t where t.id = n.peer_transfer_id)
    when k.kind is null and n.order_id is not null then 'orders'
    when k.section = any(p_sections) then k.section else coalesce(k.also, k.section) end;
  look := case n.kind when 'withdrawal' then substring(n.title from '#([0-9]{1,18})') when 'negative_balance' then substring(n.title from '^رصيد سالب: (.+)$')
    when 'availability_inquiry' then split_part(n.body, ' · ', 1) when 'availability_suggestion' then split_part(n.body, ': تغيّرت', 1) end;
  return jsonb_build_object('id', n.id, 'kind', n.kind, 'level', case when n.level = 'warning' then 'warn' else n.level end, 'title', n.title, 'body', n.body,
    'created_at', n.created_at, 'read', p_reader = any(n.read_by), 'needs_action', coalesce(r.waiting, false) and n.kind = any(p_waits),
    'target', case when place = any(p_sections) then jsonb_strip_nulls(jsonb_build_object('route', place, 'page', k.page,
      'id', case when place = 'orders' and n.kind <> 'order_exchange' then n.order_id else r.record_id end,
      'record', case when place = 'orders' and n.kind <> 'order_exchange' and r.record_id <> n.order_id then r.record_id end,
      'order_id', case when n.kind = 'order_exchange' then (select x.order_id from naturecare_private.exchanges x where x.id = r.record_id) else n.order_id end,
      'search', nullif(look, ''))) end);
end $$;

create function public.admin_notifications(p_filter text default 'all', p_offset integer default 0, p_limit integer default 30)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare full_admin boolean := coalesce(naturecare_private.console_full_admin(), false); em text := lower(auth.jwt() ->> 'email');
  mine text[]; kinds text[]; can_wait text[]; page_size integer := least(100, greatest(0, coalesce(p_limit, 30))); skip integer := greatest(0, coalesce(p_offset, 0)); result jsonb;
begin
  if em is null or (full_admin or naturecare_private.console_scoped()) is not true then raise sqlstate 'PT403' using message = 'يلزم حساب إدارة'; end if;
  if p_filter is null or p_filter not in ('all', 'unread', 'action') then raise sqlstate 'PT400' using message = 'تصنيف الإشعارات غير معروف'; end if;
  mine := array(select s from unnest(naturecare_private.console_sections()) s where public.console_can_access(s, false));
  kinds := array(select k.kind from naturecare_private.notice_kinds() k where k.section = any(mine) or k.also = any(mine));
  -- «status» waits when it is about a fast delivery, which only a full administrator can settle: news for everybody else.
  can_wait := array(select k.kind from naturecare_private.notice_kinds() k where k.waits and (full_admin or k.kind <> 'status'));
  with visible as not materialized (
    select n.* from public.notifications n where n.audience = 'admin' and (full_admin or n.kind = any(kinds)
      or (n.kind = 'peer_transfer' and exists (select from naturecare_private.peer_transfers t where t.id = n.peer_transfer_id and 'peer-' || t.kind = any(mine))))
  ), waiting as materialized (
    -- The newest notice of each record that still waits.
    select distinct on (r.record_id) c.id, c.created_at from (
        select v.id, v.created_at from visible v where v.kind = any(can_wait) and v.id in (select naturecare_private.notices_to_check())) c
      join public.notifications n on n.id = c.id cross join lateral naturecare_private.notice_record(n) r where r.waiting order by r.record_id, c.created_at desc, c.id
  ), listed as (
    select v.id, v.created_at from visible v where p_filter = 'all' or (p_filter = 'unread' and not em = any(v.read_by))
    union all select w.id, w.created_at from waiting w where p_filter = 'action'
  )
  select jsonb_build_object('at', now(), 'filter', p_filter, 'total', (select count(*) from listed),
    'unread', (select count(*) from visible v where not em = any(v.read_by)),
    'action_count', (select count(*) from waiting),
    'action', case when p_filter = 'all' and skip = 0 and page_size > 0 then coalesce((select jsonb_agg(naturecare_private.notice_json(n, em, mine, can_wait) order by g.created_at desc, g.id)
      from (select * from waiting order by created_at desc, id limit 20) g join public.notifications n on n.id = g.id), '[]'::jsonb) else '[]'::jsonb end,
    'rows', coalesce((select jsonb_agg(naturecare_private.notice_json(n, em, mine, can_wait) order by g.created_at desc, g.id)
      from (select * from listed order by created_at desc, id offset skip limit page_size) g join public.notifications n on n.id = g.id), '[]'::jsonb)) into result;
  return result;
end $$;

-- Marks notices read for this account: the ones named, or all of them (up to the moment the list was read, when given).
-- Only the account's own sections, and only what it has not read yet, so repeating it changes nothing.
create function public.admin_notifications_read(p_ids uuid[] default null, p_until timestamptz default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare full_admin boolean := coalesce(naturecare_private.console_full_admin(), false); em text := lower(auth.jwt() ->> 'email');
  mine text[]; kinds text[]; marked integer;
begin
  if em is null or (full_admin or naturecare_private.console_scoped()) is not true then raise sqlstate 'PT403' using message = 'يلزم حساب إدارة'; end if;
  mine := array(select s from unnest(naturecare_private.console_sections()) s where public.console_can_access(s, false));
  kinds := array(select k.kind from naturecare_private.notice_kinds() k where k.section = any(mine) or k.also = any(mine));
  -- Two administrators marking everything at once take the rows in the same order.
  with visible as not materialized (
    select n.* from public.notifications n where n.audience = 'admin' and (full_admin or n.kind = any(kinds)
      or (n.kind = 'peer_transfer' and exists (select from naturecare_private.peer_transfers t where t.id = n.peer_transfer_id and 'peer-' || t.kind = any(mine))))
  ), picked as materialized (
    select n.id from public.notifications n where n.id in (select v.id from visible v where not em = any(v.read_by)
      and (p_ids is null or v.id = any(p_ids)) and (p_until is null or v.created_at <= p_until)) order by n.id for no key update
  )
  update public.notifications n set read_by = array_append(n.read_by, em) from picked p where n.id = p.id and not em = any(n.read_by);
  get diagnostics marked = row_count;
  return jsonb_build_object('marked', marked, 'unread', (public.admin_notifications('unread', 0, 0) ->> 'unread')::int);
end $$;

revoke all on function naturecare_private.notice_kinds(), naturecare_private.exchange_step(naturecare_private.exchanges),
  naturecare_private.express_waits(naturecare_private.express_contract), naturecare_private.notice_record(public.notifications),
  naturecare_private.notices_to_check(), naturecare_private.notice_json(public.notifications, text, text[], text[])
  from public, anon, authenticated;
revoke all on function public.admin_notifications(text, integer, integer), public.admin_notifications_read(uuid[], timestamptz) from public, anon;
grant execute on function public.admin_notifications(text, integer, integer), public.admin_notifications_read(uuid[], timestamptz) to authenticated;
-- Both check each section themselves, so neither is registered under one.
