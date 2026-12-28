-- Several orders in one step: given to a captain, or postponed (console finding 32).
--
-- Why: the console gave each order its captain in a sheet of its own, and could not postpone an order at all: only the
-- captain could (captain_postpone_order), or a follow-up he had opened already could be moved (admin_followup_result).
--
-- What:
-- 1. admin_orders_assign(items, request, reason): up to 50 orders, each to the captain named for it, or to the captain of
--    its area when none is named. The work is assign_order and admin_order_reassign, called and not copied, so rules, stock,
--    history and notices are those of the single action.
-- 2. admin_orders_postpone(orders, from, to, request, …): the same appointment for up to 50 orders. The rules of
--    captain_postpone_order move to naturecare_private.postpone_order as they are, and both call it; the captain's function
--    keeps its name, arguments, answer and errors.
-- 3. Each order is its own subtransaction. The answer says per order: done, already so, or refused with the reason; a
--    refused order leaves no trace and never stops the others. The triggers that wait for the commit (stock holds,
--    availability, revisions) run inside it, so their refusal is that order's too.
-- 4. console_order_steps keeps the answer under the account and the request id it sent: the same call again reads it and
--    does nothing. console_order_photos keeps each order as it was before, for «تراجع» (20261231035200): the way back is
--    decided here, when it is known what the step did. Both are private. A step deletes those older than two days before it
--    begins, so the last ones stay until somebody makes the next step.
-- 5. The administration's postponement is a line of the order's history with the status the order has, as its calls are
--    (20261231033000), and no step of the order: console_only_step knows both, and takes the place of console_call_line
--    wherever that one was asked: the seller's and the customer's steps (they are told by a notice), the captain's attempt sent
--    twice, and the clock of his reward, where a line «assigned» read as a new assignment and a late order became one on time.
-- 6. Three indexes by order, for what a step reads of each order. Without them a step reads the whole tables, once per order.
--
-- 7. The captain's application makes a new request id after an error, and sends no version when it knows of no postponement: his
--    second press moved an appointment the administration had set in between, which he had not seen. That is refused now with
--    the words he gets for an old version. His own request, once written, is known as his after the administration moved the
--    appointment, so sending it again changes nothing.
--
-- Locks: order_step_lock takes what a step needs before its first change: the orders, what hangs on them and a step changes
-- (follow-ups, a pending handoff, the supervisors' reminders, the fast delivery), the captains they have and go to, and the
-- stock they touch, each by id. The rest of the system takes these in more than one order (a captain's sale: himself, then
-- the stock, or the stock first when the availability gate is on; the reminders' jobs, a withdrawn handoff and the fast
-- deliveries' job: their own row, then its order), and a step holds up to 50 orders, so no order of its own is safe with all of
-- them. It never waits long with something in its hands: after a fifth of a second it lets go of all it took and starts again. So
-- none of these is stopped by a deadlock because of a step (tests/order-batches-concurrency.cjs).
--
-- Time: every order that takes or leaves stock makes the system look again at all the orders waiting for the same products
-- (refresh_stock_holds), and the step holds that stock until it ends: a captain who starts a delivery of the same product
-- waits as long. order_step_weight counts this work first, and a step of more than about two seconds is refused before it
-- does anything, with the number of orders that can go at once.
--
-- To go back:
-- 1. captain_postpone_order: run its definition of 20261201000000 (line 553) as «create or replace», then the block of
--    20261223235500, which adds the check of a receipt that is asked for again. That block also wants captain_set_call_reminder
--    as it was before it, so leave only the row of captain_postpone_order in its list.
-- 2. Run the last block of this file with the values of «old» and «new» exchanged.
-- 3. Then
--   delete from naturecare_private.console_rpc_access where rpc in ('admin_orders_assign', 'admin_orders_postpone');
--   drop function public.admin_orders_assign(jsonb, uuid, text),
--     public.admin_orders_postpone(uuid[], timestamptz, timestamptz, uuid, text, text, timestamptz, boolean),
--     naturecare_private.postpone_order(public.orders, text, text, text, timestamptz, timestamptz, timestamptz, boolean, uuid, integer),
--     naturecare_private.order_step_begin(text, uuid, uuid[], jsonb), naturecare_private.order_step_lock(uuid[], uuid[], boolean, uuid),
--     naturecare_private.order_step_keep(naturecare_private.console_order_steps, public.orders, jsonb),
--     naturecare_private.order_step_end(naturecare_private.console_order_steps, jsonb[]),
--     naturecare_private.order_step_result(uuid, text, text, text), naturecare_private.order_step_refusal(text, text),
--     naturecare_private.order_step_photo(public.orders), naturecare_private.order_step_mark(uuid),
--     naturecare_private.order_step_block(public.orders, jsonb), naturecare_private.order_undo_window(),
--     naturecare_private.order_step_weight(uuid[], uuid[], integer), naturecare_private.console_only_step(text, text);
--   drop table naturecare_private.console_order_photos, naturecare_private.console_order_steps;
--   drop index naturecare_private.marketer_followups_order, naturecare_private.order_handoffs_order, naturecare_private.order_edit_requests_order;
-- The orders keep what was done: it is what the single actions write. Their lines of 5 stay in the history and count again: a
-- late order still «assigned» reads as one on time from its last line, and the seller and the customer see one more step.

create table naturecare_private.console_order_steps (
  id uuid primary key default gen_random_uuid(),
  actor uuid not null,
  request_id uuid not null,
  action text not null check (action in ('assign', 'postpone', 'status')),
  asked jsonb not null,
  answer jsonb,
  undone jsonb,
  created_at timestamptz not null default now(),
  unique (actor, request_id)
);
create table naturecare_private.console_order_photos (
  step_id uuid not null references naturecare_private.console_order_steps(id) on delete cascade,
  order_id uuid not null,
  before jsonb not null,
  mark text not null,
  blocked text,
  primary key (step_id, order_id)
);
alter table naturecare_private.console_order_steps enable row level security;
alter table naturecare_private.console_order_photos enable row level security;
revoke all on naturecare_private.console_order_steps, naturecare_private.console_order_photos from public, anon, authenticated;

-- These three had an index for their open rows only; a step asks for all the rows of an order.
create index marketer_followups_order on naturecare_private.marketer_followups (order_id);
create index order_handoffs_order on naturecare_private.order_handoffs (order_id);
create index order_edit_requests_order on naturecare_private.order_edit_requests (order_id);

-- How long the person who did it can take it back. The console offers it for 7 seconds; the rest is for a slow line.
create function naturecare_private.order_undo_window() returns interval language sql immutable set search_path = '' as $$
  select interval '5 minutes'
$$;

-- Opens a step. Its answer is there already when this account sent this request before.
create function naturecare_private.order_step_begin(p_action text, p_request uuid, p_orders uuid[], p_asked jsonb)
returns naturecare_private.console_order_steps language plpgsql security definer set search_path = '' as $$
declare s naturecare_private.console_order_steps; me uuid := public.current_business_auth_id();
begin
  if p_request is null then raise sqlstate 'PT400' using message = 'معرف العملية مطلوب'; end if;
  if coalesce(cardinality(p_orders), 0) = 0 then raise sqlstate 'PT400' using message = 'لم يُحدَّد أي طلب'; end if;
  if cardinality(p_orders) > 50 then raise sqlstate 'PT400' using message = 'الحد 50 طلبًا في المرة الواحدة'; end if;
  if array_position(p_orders, null) is not null then raise sqlstate 'PT400' using message = 'قائمة الطلبات غير صالحة'; end if;
  if (select count(distinct x) from unnest(p_orders) x) < cardinality(p_orders) then
    raise sqlstate 'PT400' using message = 'تكرّر طلب في القائمة'; end if;
  delete from naturecare_private.console_order_steps where id in (select x.id from naturecare_private.console_order_steps x
    where x.created_at < now() - interval '2 days' for update skip locked);
  -- The same request twice at once: the second waits here for the first to end.
  insert into naturecare_private.console_order_steps(actor, request_id, action, asked) values (me, p_request, p_action, p_asked)
    on conflict (actor, request_id) do nothing returning * into s;
  if s.id is null then
    select * into s from naturecare_private.console_order_steps where actor = me and request_id = p_request;
    if s.action is distinct from p_action or s.asked is distinct from p_asked then
      raise sqlstate 'PT409' using message = 'معرف العملية استُخدم لبيانات مختلفة'; end if;
  end if;
  return s;
end $$;

-- Every lock of a step, before it reads or changes anything: the orders, their follow-ups, the handoff that waits, the
-- supervisors' reminders about them, the notices nobody has read (their people may be reading them now), their fast delivery, the captains they have or go to
-- (p_captains: the captain each order goes to, in the same place of the list), and with p_stock the stock they hold, left or
-- go to; with p_back, the step that is taken back, also the stock its orders held before it, wherever that was. Whoever waits a fifth of a second lets go of everything and starts again, so a step is never one side of a deadlock:
-- the server looks for one after a second, and stops a captain's sale or the reminders' job as readily as the step.
create function naturecare_private.order_step_lock(p_orders uuid[], p_captains uuid[], p_stock boolean, p_back uuid default null) returns void
language plpgsql security definer set search_path = '' as $$
declare r record; patience text := current_setting('lock_timeout'); give_up timestamptz := clock_timestamp() + interval '5 seconds';
begin
  loop
    begin
      perform set_config('lock_timeout', '200ms', true);
      perform 1 from public.orders where id = any(p_orders) order by id for update;
      perform 1 from naturecare_private.order_followups where order_id = any(p_orders) order by id for update;
      perform 1 from naturecare_private.order_handoffs where order_id = any(p_orders) and status = 'pending' order by id for update;
      perform 1 from naturecare_private.supervisor_follow_ups where kind = 'late_order' and ref_id = any(p_orders) and cancelled_at is null
        order by id for update;
      perform 1 from naturecare_private.marketer_notices where read_at is null and (order_id = any(p_orders) or id in (select x.notice_id
        from naturecare_private.supervisor_reminders x where x.kind = 'late_order' and x.ref_id = any(p_orders))) order by id for update;
      perform 1 from naturecare_private.leader_notices where order_id = any(p_orders) and read_at is null order by id for update;
      perform 1 from naturecare_private.customer_notices where order_id = any(p_orders) and read_at is null order by id for update;
      perform 1 from naturecare_private.express_contract where id = any(p_orders) order by id for update;
      perform 1 from public.captains where id = any(p_captains) or id in (select o.captain_id from public.orders o where o.id = any(p_orders))
        order by id for share;
      if p_stock then
        for r in select w.id warehouse, array_agg(distinct i.product_id) products
          from unnest(p_orders, p_captains) x(order_id, captain_id) join public.orders o on o.id = x.order_id
            join public.order_items i on i.order_id = o.id
            cross join lateral (select o.fulfillment_warehouse_id id union select s.warehouse_id from public.stock_reservations s
              where s.order_id = o.id or s.reward_order_id = o.id
              union select c.warehouse_id from public.captains c where c.id in (o.captain_id, x.captain_id)
              union select (v.line ->> 'warehouse_id')::uuid from naturecare_private.console_order_photos p
                cross join lateral jsonb_array_elements(p.before -> 'reservations') v(line) where p.step_id = p_back and p.order_id = o.id) w
          where w.id is not null group by w.id order by w.id loop
          perform public.lock_stock(array[r.warehouse], r.products);
        end loop;
      end if;
      perform set_config('lock_timeout', patience, true);
      return;
    exception when lock_not_available or deadlock_detected then
      if clock_timestamp() > give_up then
        raise sqlstate 'PT409' using message = 'أحد هذه الطلبات قيد التعديل الآن؛ إعادة المحاولة بعد لحظات'; end if;
    end;
    perform pg_sleep(0.02 + 0.03 * random());
  end loop;
end $$;

-- What a step makes the system look at again: for each of its orders and each of their products, in the warehouse it leaves and
-- the one it goes to, the orders that wait for that product there (refresh_stock_holds), when it is short or will be. Looking at
-- them takes about a microsecond for each pair of them, once for an order that is given and four times (p_times) for one whose
-- status changes, as its stock is reserved too. 1.5 million are about two seconds; the server stops a call after eight.
create function naturecare_private.order_step_weight(p_orders uuid[], p_captains uuid[], p_times integer) returns void
language plpgsql stable security definer set search_path = '' as $$
declare steps integer := cardinality(p_orders); weight numeric;
begin
  if steps = 1 then return; end if;
  with lines as (
    select w.id warehouse, i.product_id product, count(*) orders, count(*) filter (where was.warehouse_id is distinct from w.id) comes, sum(i.qty) units
    from unnest(p_orders, p_captains) x(order_id, captain_id) join public.orders o on o.id = x.order_id join public.order_items i on i.order_id = o.id
      left join public.captains was on was.id = o.captain_id left join public.captains goes on goes.id = x.captain_id
      cross join lateral (select was.warehouse_id id union select goes.warehouse_id) w
    where w.id is not null and o.status not in ('delivered', 'cancelled', 'returned')
      and (goes.id is null or goes.id is distinct from was.id or o.status = 'new') group by 1, 2
  )
  select coalesce(sum(p_times * l.orders * (l.comes + (z.at ->> 'pending_orders')::numeric) ^ 2), 0) into weight
  from lines l cross join lateral (select naturecare_private.stock_position(l.warehouse, l.product) at) z
  where exists (select 1 from public.order_stock_holds h where h.product_id = l.product and h.resolved_at is null)
    or l.units + (z.at ->> 'pending')::bigint > (z.at ->> 'on_hand')::bigint - (z.at ->> 'reserved')::bigint;
  if weight > 1500000 then
    raise sqlstate 'PT409' using message = format('طلبات كثيرة تنتظر المنتجات نفسها؛ الحد الآن في المرة الواحدة: %s', greatest(1, floor(steps * 1500000 / weight)));
  end if;
end $$;

-- An order as it stands, with what hangs on it and a step can move or push aside: a new notice or push to the customer takes
-- the place of the one that still waits for her.
create function naturecare_private.order_step_photo(o public.orders) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'order', jsonb_build_object('captain_id', o.captain_id, 'status', o.status, 'status_at', o.status_at, 'delivery_fee', o.delivery_fee,
      'total', o.total, 'captain_note', o.captain_note, 'captain_note_at', o.captain_note_at, 'captain_eta', o.captain_eta,
      'assignment_reason', o.assignment_reason, 'fulfillment_warehouse_id', o.fulfillment_warehouse_id, 'attempt_result', o.attempt_result,
      'attempt_at', o.attempt_at, 'public_note', o.public_note, 'public_note_at', o.public_note_at),
    'warehouse', (select c.warehouse_id from public.captains c where c.id = o.captain_id),
    'reservations', (select coalesce(jsonb_agg(to_jsonb(s) order by s.product_id), '[]'::jsonb) from public.stock_reservations s
      where s.order_id = o.id or s.reward_order_id = o.id),
    'followups', (select coalesce(jsonb_agg(to_jsonb(f)), '[]'::jsonb) from naturecare_private.order_followups f
      where f.order_id = o.id and f.status = 'open'),
    'handoffs', (select coalesce(jsonb_agg(h.id), '[]'::jsonb) from naturecare_private.order_handoffs h where h.order_id = o.id and h.status = 'pending'),
    'calls', (select coalesce(jsonb_agg(m.id), '[]'::jsonb) from naturecare_private.marketer_followups m where m.order_id = o.id and m.closed_at is null),
    'claims', (select count(*) from public.order_supply_claims c where c.order_id = o.id and c.status = 'open'),
    'news', (select coalesce(jsonb_agg(to_jsonb(n)), '[]'::jsonb) from naturecare_private.customer_notices n where n.order_id = o.id and n.read_at is null),
    'pushes', (select coalesce(jsonb_agg(p.id), '[]'::jsonb) from naturecare_private.customer_push_outbox p where p.order_id = o.id
      and p.sent_at is null and p.claimed_at is null and p.dropped is null),
    'express', (select jsonb_build_object('payer', x.payer, 'departed', x.departed, 'share_token', x.share_token, 'ready_seen', x.ready_seen,
      'eta', x.eta, 'eta_sent', x.eta_sent, 'door', x.at_door is not null or x.pin is not null)
      from naturecare_private.express_contract x where x.id = o.id))
$$;

-- A short text that changes with anything that happens to the order: its row, its history, its follow-ups, its stock, the
-- requests about it.
create function naturecare_private.order_step_mark(p_order uuid) returns text
language sql stable security definer set search_path = '' as $$
  select md5(concat_ws('|', (select o.tracking_revision from public.orders o where o.id = p_order),
    (select count(*) from public.order_events e where e.order_id = p_order),
    (select string_agg(f.id || ':' || f.version, ',' order by f.id) from naturecare_private.order_followups f where f.order_id = p_order),
    (select string_agg(s.warehouse_id || ':' || s.product_id || ':' || s.qty, ',' order by s.product_id) from public.stock_reservations s
      where s.order_id = p_order or s.reward_order_id = p_order),
    (select string_agg(h.id || ':' || h.status, ',' order by h.id) from naturecare_private.order_handoffs h where h.order_id = p_order),
    (select string_agg(r.id || ':' || r.status, ',' order by r.id) from naturecare_private.order_edit_requests r where r.order_id = p_order),
    (select string_agg(d.id || ':' || d.status, ',' order by d.id) from naturecare_private.order_decisions d where d.order_id = p_order),
    (select string_agg(m.id || ':' || (m.closed_at is null) || (m.confirmed_at is null), ',' order by m.id)
      from naturecare_private.marketer_followups m where m.order_id = p_order),
    (select concat_ws(':', x.revision, x.phase, x.approval, x.departed, x.at_door, x.eta) from naturecare_private.express_contract x where x.id = p_order)))
$$;

-- Why a step that has just been done cannot be taken back, or null. It is read in the step's own transaction.
create function naturecare_private.order_step_block(o public.orders, p_before jsonb) returns text
language sql stable security definer set search_path = '' as $$
  select case
    when exists (select 1 from public.stock_movements m where m.order_id = o.id and m.created_at = now())
      then 'فُتحت علبة من المستودع لهذا الطلب'
    when (p_before ->> 'claims')::bigint > (select count(*) from public.order_supply_claims c where c.order_id = o.id and c.status = 'open')
      then 'أُلغي توريد كان محجوزًا للطلب'
    when o.order_source = 'personal_wallet' and p_before #>> '{order,fulfillment_warehouse_id}' is null and o.fulfillment_warehouse_id is not null
      then 'حُجز مخزون الطلب الشخصي من مستودع كابتنه'
    when (x.departed is distinct from (p_before #>> '{express,departed}')::timestamptz or o.captain_id is distinct from (p_before #>> '{order,captain_id}')::uuid)
      and (x.payer <> 'regular' or (p_before #>> '{express,door}')::boolean) then 'بدأ تنفيذ طلب التوصيل السريع'
    when exists (select 1 from naturecare_private.express_outbox e where e.sale = o.id and e.event = 'departed' and e.created >= now())
      then 'أُبلغ الزبون بانطلاق الكابتن'
  end
  from (select o.id) z left join naturecare_private.express_contract x on x.id = z.id
$$;

-- A refusal is shown as it was said when it was said for people; anything else is a fault, for the server's log.
create function naturecare_private.order_step_refusal(p_state text, p_message text) returns text
language plpgsql volatile set search_path = '' as $$
begin
  if p_message ~ '[ء-ي]' then return p_message; end if;
  raise warning 'console order step refused: % %', p_state, p_message;
  return 'تعذّر تنفيذ الإجراء على هذا الطلب';
end $$;

-- What one order answers: p_block is why it cannot be taken back (null when it can), read only for a step that was done.
create function naturecare_private.order_step_result(p_order uuid, p_state text, p_reason text, p_block text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('order_id', p_order, 'order_no', o.order_no, 'state', p_state, 'reason', p_reason, 'captain_id', o.captain_id,
    'captain', (select c.name from public.captains c where c.id = o.captain_id), 'status', o.status,
    'undo', p_state = 'done' and p_block is null, 'undo_reason', case when p_state = 'done' then p_block end)
  from (select p_order id) z left join public.orders o on o.id = z.id
$$;

-- Ends one order of a step, inside its subtransaction: runs what waits for the commit, then keeps the way back, with the
-- supervisor's reminders about a late order that the step ended (supervisor_reminders_resolve).
create function naturecare_private.order_step_keep(s naturecare_private.console_order_steps, o public.orders, p_before jsonb) returns text
language plpgsql security definer set search_path = '' as $$
declare block text; now_is public.orders;
begin
  set constraints all immediate;
  set constraints all deferred;
  select * into now_is from public.orders where id = o.id;
  block := naturecare_private.order_step_block(now_is, p_before);
  insert into naturecare_private.console_order_photos(step_id, order_id, before, mark, blocked)
    values (s.id, o.id, p_before || jsonb_build_object(
      'plans', (select coalesce(jsonb_agg(x.id), '[]'::jsonb) from naturecare_private.supervisor_follow_ups x where x.kind = 'late_order'
        and x.ref_id = o.id and x.order_id = o.id and x.cancel_reason = 'resolved' and x.cancelled_at >= now()),
      'reminders', (select coalesce(jsonb_agg(n.id), '[]'::jsonb) from naturecare_private.supervisor_reminders x join naturecare_private.marketer_notices n
        on n.id = x.notice_id where x.kind = 'late_order' and x.ref_id = o.id and n.read_at >= now())),
      naturecare_private.order_step_mark(o.id), block);
  return block;
end $$;

create function naturecare_private.order_step_end(s naturecare_private.console_order_steps, p_results jsonb[]) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare result jsonb;
begin
  select jsonb_build_object('request', s.request_id, 'action', s.action, 'done', count(*) filter (where r ->> 'state' = 'done'),
      'already', count(*) filter (where r ->> 'state' = 'already'), 'refused', count(*) filter (where r ->> 'state' = 'refused'),
      'undo_until', case when bool_or((r ->> 'undo')::boolean) then s.created_at + naturecare_private.order_undo_window() end,
      'results', to_jsonb(p_results))
    into result from unnest(p_results) r;
  update naturecare_private.console_order_steps set answer = result where id = s.id;
  return result;
end $$;

create function public.admin_orders_assign(p_items jsonb, p_request uuid, p_reason text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s naturecare_private.console_order_steps; ids uuid[]; wanted uuid[]; goes uuid[]; results jsonb[] := '{}'; r record;
  o public.orders; photo jsonb; state text; why text; block text; ask boolean; local boolean;
  note text := nullif(regexp_replace(btrim(coalesce(p_reason, '')), '\s+', ' ', 'g'), '');
begin
  if not public.is_admin() then raise sqlstate 'PT403' using message = 'غير مسموح'; end if;
  begin
    select array_agg((x.item ->> 'order_id')::uuid order by x.n), array_agg((x.item ->> 'captain_id')::uuid order by x.n) into ids, wanted
      from jsonb_array_elements(coalesce(p_items, '[]'::jsonb)) with ordinality x(item, n);
  exception when invalid_text_representation or invalid_parameter_value then
    raise sqlstate 'PT400' using message = 'قائمة الطلبات غير صالحة';
  end;
  s := naturecare_private.order_step_begin('assign', p_request, ids, jsonb_build_object('items', p_items, 'reason', note));
  if s.answer is not null then return s.answer; end if;

  -- Whom each order goes to, before the locks: the stock of his warehouse is one of them.
  select array_agg(coalesce(x.captain, (select c.id from public.orders q join public.delivery_areas a on a.id = q.area_id
      join public.captains c on c.id = a.captain_id and c.active and c.warehouse_id is not null where q.id = x.id)) order by x.n)
    into goes from unnest(ids, wanted) with ordinality x(id, captain, n);
  perform naturecare_private.order_step_weight(ids, goes, 1);
  perform naturecare_private.order_step_lock(ids, goes, true);

  for r in select x.id, x.captain, x.goes, x.n from unnest(ids, wanted, goes) with ordinality x(id, captain, goes, n) order by x.id loop
    state := 'refused'; why := null; block := null; ask := false;
    select * into o from public.orders where id = r.id;
    if o.id is null then why := 'الطلب غير موجود';
    elsif o.status in ('delivered', 'cancelled', 'returned') then why := 'لا يمكن إسناد هذا الطلب';
    elsif r.goes is null then why := 'لا كابتن فعال لمنطقة الطلب؛ يلزم اختيار كابتن';
    elsif o.captain_id = r.goes and o.status <> 'new' then state := 'already';
    elsif not exists (select 1 from public.captains c where c.id = r.goes and c.active and c.warehouse_id is not null) then
      why := 'اختر كابتناً فعالاً مرتبطاً بمستودع';
    else
      -- An order with no captain goes to the one of its area as it always did; any other choice is a reassignment.
      local := (o.captain_id is null or o.captain_id = r.goes) and (o.order_source not in ('marketer_app', 'personal_wallet')
        or exists (select 1 from public.delivery_areas a where a.id = o.area_id and a.captain_id = r.goes));
      if not local and note is null then
        ask := true;
        why := case when o.captain_id is null then 'الكابتن المختار ليس كابتن المنطقة؛ يلزم سبب'
          else 'الطلب مع الكابتن ' || (select c.name from public.captains c where c.id = o.captain_id) || '؛ يلزم سبب لنقله' end;
      else
        begin
          photo := naturecare_private.order_step_photo(o);
          if local then perform public.assign_order(o.id, r.goes);
          else perform public.admin_order_reassign(o.id, r.goes, note); end if;
          block := naturecare_private.order_step_keep(s, o, photo);
          state := 'done';
        exception when others then
          -- A deadlock, a full disk or a server going down is nobody's refusal: the whole step fails and can be sent again.
          if sqlstate ~ '^(40|53|55|57)' then raise; end if;
          why := naturecare_private.order_step_refusal(sqlstate, sqlerrm);
        end;
      end if;
    end if;
    results[r.n] := naturecare_private.order_step_result(r.id, state, why, block) || jsonb_build_object('needs_reason', ask);
  end loop;
  return naturecare_private.order_step_end(s, results);
end $$;

-- The rules of a postponement, from captain_postpone_order (20261201000000), for whoever postpones: the order is locked and
-- open, and its captain has it.
create function naturecare_private.postpone_order(o public.orders, p_reason text, p_note text, p_shared_note text, p_deliver_from timestamptz,
  p_deliver_to timestamptz, p_remind_at timestamptz, p_confirmed boolean, p_request uuid, p_expected_version integer)
returns naturecare_private.order_followups language plpgsql security definer set search_path = '' as $$
declare f naturecare_private.order_followups; n text := nullif(btrim(p_note), '');
  limit_count integer := coalesce(nullif((select value from public.settings where key = 'followup_escalate_count'), '')::integer, 3);
begin
  if p_reason is null or p_reason not in ('customer_request','not_available','no_answer','unreachable','other') then raise exception 'اختر سبب التأجيل'; end if;
  if p_reason = 'other' and n is null then raise exception 'اكتب سبب التأجيل'; end if;
  if p_deliver_from is null or p_deliver_from <= now() then raise exception 'اختر موعد توصيل لاحقاً'; end if;
  if p_deliver_to is null or p_deliver_to < p_deliver_from then raise exception 'نهاية فترة التوصيل قبل بدايتها'; end if;
  if p_deliver_from > now() + interval '60 days' then raise exception 'اختر موعداً خلال 60 يوماً'; end if;
  if p_remind_at is null or p_remind_at <= now() then raise exception 'اختر موعد تذكير لاحقاً'; end if;
  if p_remind_at > p_deliver_from then raise exception 'التذكير يجب أن يسبق بداية فترة التوصيل'; end if;
  select * into f from naturecare_private.order_followups where order_id = o.id and kind = 'postpone' and status = 'open' for update;
  if found then
    if p_expected_version is not null and p_expected_version <> f.version then raise exception 'تغيّر التأجيل على جهاز آخر؛ حدّث الطلب'; end if;
    update naturecare_private.order_followups set due_at = p_remind_at, deliver_from = p_deliver_from, deliver_to = p_deliver_to,
      confirmed = coalesce(p_confirmed, false), reason = p_reason, note = n, shared_note = nullif(btrim(p_shared_note), ''),
      -- What the customer said was about the appointment before: nobody has agreed on this one yet.
      outcome = case when p_confirmed then outcome end,
      postpone_count = postpone_count + 1, notified_at = null, notify_count = 0, updated_at = now(), version = version + 1,
      request_id = coalesce(p_request, request_id) where id = f.id returning * into f;
    perform naturecare_private.followup_event(f.id, o.id, 'changed', jsonb_build_object('deliver_from', p_deliver_from,
      'deliver_to', p_deliver_to, 'remind_at', p_remind_at, 'confirmed', coalesce(p_confirmed, false), 'reason', p_reason));
  else
    insert into naturecare_private.order_followups(order_id, captain_id, kind, due_at, deliver_from, deliver_to, confirmed, reason,
      note, shared_note, first_due_at, postpone_count, created_by, request_id)
    values (o.id, o.captain_id, 'postpone', p_remind_at, p_deliver_from, p_deliver_to, coalesce(p_confirmed, false), p_reason, n,
      nullif(btrim(p_shared_note), ''), p_deliver_from, 1, public.current_business_auth_id(), p_request) returning * into f;
    perform naturecare_private.followup_event(f.id, o.id, 'created', jsonb_build_object('deliver_from', p_deliver_from,
      'deliver_to', p_deliver_to, 'remind_at', p_remind_at, 'confirmed', coalesce(p_confirmed, false), 'reason', p_reason));
    -- The call reminder of the same attempt is folded into the postponement: one follow-up, not two.
    update naturecare_private.order_followups set status = 'done', closed_at = now(), close_reason = 'postponed',
      version = version + 1, updated_at = now() where order_id = o.id and kind = 'call' and status = 'open';
  end if;
  if f.postpone_count >= limit_count and f.escalated_at is null then
    update naturecare_private.order_followups set escalated_at = now() where id = f.id returning * into f;
    perform public.notify('admin', null, 'followup_escalated', 'warning', 'طلب متكرر التأجيل',
      format('الطلب #%s أُجّل %s مرات ويحتاج مراجعة الإدارة.', o.order_no, f.postpone_count), o.id);
  end if;
  return f;
end $$;

create or replace function public.captain_postpone_order(p_order uuid, p_reason text, p_note text, p_shared_note text, p_deliver_from timestamptz,
  p_deliver_to timestamptz, p_remind_at timestamptz, p_confirmed boolean, p_request uuid, p_expected_version integer default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orders; f naturecare_private.order_followups; me uuid := public.my_captain_id();
begin
  if me is null then raise exception 'غير مسموح'; end if;
  select * into f from naturecare_private.order_followups where request_id = p_request;
  if found then
    if f.captain_id is distinct from me or f.order_id is distinct from p_order
       or f.kind is distinct from 'postpone' then
      raise exception 'غير مسموح' using errcode = '42501';
    end if;
    -- The follow-up can have been closed before reassignment. Its captain
    -- alone is not proof of the order's current holder.
    perform 1 from public.orders where id = p_order and captain_id = me for share;
    if not found then raise exception 'غير مسموح' using errcode = '42501'; end if;
    return naturecare_private.followup_json(f);
  end if;
  o := naturecare_private.my_open_order(p_order);
  -- He knows of no postponement, and the administration has set one, moved his or agreed on it with the customer.
  if p_expected_version is null and (select e.actor_kind from naturecare_private.order_followups x join naturecare_private.order_followup_events e
      on e.followup_id = x.id and e.kind in ('created', 'changed', 'outcome') where x.order_id = p_order and x.kind = 'postpone' and x.status = 'open'
      order by e.id desc limit 1) = 'admin' then raise exception 'تغيّر التأجيل على جهاز آخر؛ حدّث الطلب'; end if;
  return naturecare_private.followup_json(naturecare_private.postpone_order(o, p_reason, p_note, p_shared_note, p_deliver_from, p_deliver_to,
    p_remind_at, p_confirmed, p_request, p_expected_version));
end $$;

create function public.admin_orders_postpone(p_orders uuid[], p_deliver_from timestamptz, p_deliver_to timestamptz, p_request uuid,
  p_reason text default 'other', p_note text default null, p_remind_at timestamptz default null, p_confirmed boolean default false)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare s naturecare_private.console_order_steps; f naturecare_private.order_followups; results jsonb[] := '{}'; r record;
  o public.orders; photo jsonb; state text; why text; block text; same boolean; line text; said text := nullif(btrim(p_note), '');
  -- The captain is reminded an hour before, or at the start of an appointment nearer than that, as for one agreed by phone.
  remind timestamptz := coalesce(p_remind_at, case when p_deliver_from - interval '1 hour' > now() then p_deliver_from - interval '1 hour' else p_deliver_from end);
begin
  if not public.is_admin() then raise sqlstate 'PT403' using message = 'غير مسموح'; end if;
  if length(said) > 500 then raise sqlstate 'PT400' using message = 'الملاحظة أطول من 500 حرف'; end if;
  s := naturecare_private.order_step_begin('postpone', p_request, p_orders, jsonb_build_object('orders', p_orders, 'from', p_deliver_from,
    'to', p_deliver_to, 'reason', p_reason, 'note', said, 'remind_at', p_remind_at, 'confirmed', p_confirmed));
  if s.answer is not null then return s.answer; end if;
  perform naturecare_private.order_step_lock(p_orders, null, false);

  for r in select x.id, x.n from unnest(p_orders) with ordinality x(id, n) order by x.id loop
    state := 'refused'; why := null; block := null;
    select * into o from public.orders where id = r.id;
    if o.id is null then why := 'الطلب غير موجود';
    elsif o.status = 'new' or (o.captain_id is null and o.status not in ('delivered', 'cancelled', 'returned')) then
      why := 'الطلب بلا كابتن؛ يلزم إسناده قبل التأجيل';
    elsif o.status not in ('assigned', 'in_delivery', 'no_answer', 'closed', 'other') then why := 'حالة الطلب لا تسمح بهذا الإجراء';
    else
      select * into f from naturecare_private.order_followups x where x.order_id = o.id and x.kind = 'postpone' and x.status = 'open'
        and x.deliver_from = p_deliver_from and x.deliver_to = p_deliver_to;
      same := f.id is not null;
      if same and (f.confirmed is true or p_confirmed is not true) then
        state := 'already';
        if said is not null or p_remind_at is not null then why := 'الطلب مؤجل إلى الموعد نفسه؛ لم تُسجَّل الملاحظة أو موعد التذكير'; end if;
      else begin
        photo := naturecare_private.order_step_photo(o);
        if same then
          -- The same appointment, and the customer has agreed on it now: it is confirmed as by a call (20261231033000), and is no
          -- second postponement.
          if f.deliver_to <= now() then raise exception 'انتهت فترة التوصيل؛ حدد موعدًا جديدًا'; end if;
          if p_remind_at <= now() then raise exception 'اختر موعد تذكير لاحقاً'; end if;
          if p_remind_at > f.deliver_from then raise exception 'التذكير يجب أن يسبق بداية فترة التوصيل'; end if;
          update naturecare_private.order_followups set outcome = 'agreed', confirmed = true, notified_at = null, notify_count = 0,
              due_at = coalesce(p_remind_at, case when f.due_at <= now() and f.deliver_from > now() then f.deliver_from else f.due_at end),
              version = version + 1, updated_at = now() where id = f.id returning * into f;
          perform naturecare_private.followup_event(f.id, o.id, 'outcome', jsonb_strip_nulls(jsonb_build_object('outcome', 'agreed', 'note', said)));
          line := naturecare_private.followup_window_text(f.deliver_from, f.deliver_to);
          insert into public.order_events(order_id, status, attempt_result, note) values (o.id, o.status, o.attempt_result,
            'اتصال من الإدارة: تأكد الموعد ' || line || coalesce(' · ' || said, ''));
          perform public.notify('captain', o.captain_id, 'order', 'info', 'تأكد موعد الطلب #' || o.order_no,
            'اتفقت الإدارة مع الزبون على الموعد: ' || line || '.' || coalesce(' ' || left(said, 160), ''), o.id);
        else
          f := naturecare_private.postpone_order(o, p_reason, case when p_reason = 'other' then coalesce(said, 'تأجيل من الإدارة') else said end, null,
            p_deliver_from, p_deliver_to, remind, p_confirmed, null, null);
          -- With what the last attempt found, as for a call (20261231033000): this is no new attempt.
          insert into public.order_events(order_id, status, attempt_result, note) values (o.id, o.status, o.attempt_result,
            'أجّلت الإدارة التوصيل إلى ' || naturecare_private.followup_window_text(f.deliver_from, f.deliver_to) || coalesce(' · ' || f.note, ''));
          perform public.notify('captain', o.captain_id, 'order', 'info', 'أجّلت الإدارة الطلب #' || o.order_no,
            'موعد التوصيل: ' || naturecare_private.followup_window_text(f.deliver_from, f.deliver_to) || '.' || coalesce(' ' || left(said, 160), ''), o.id);
        end if;
        block := naturecare_private.order_step_keep(s, o, photo);
        state := 'done';
      exception when others then
        if sqlstate ~ '^(40|53|55|57)' then raise; end if;
        why := naturecare_private.order_step_refusal(sqlstate, sqlerrm);
      end; end if;
    end if;
    results[r.n] := naturecare_private.order_step_result(r.id, state, why, block);
  end loop;
  return naturecare_private.order_step_end(s, results);
end $$;

revoke all on function naturecare_private.order_undo_window(), naturecare_private.order_step_begin(text, uuid, uuid[], jsonb),
  naturecare_private.order_step_lock(uuid[], uuid[], boolean, uuid), naturecare_private.order_step_weight(uuid[], uuid[], integer),
  naturecare_private.order_step_photo(public.orders), naturecare_private.order_step_mark(uuid),
  naturecare_private.order_step_block(public.orders, jsonb), naturecare_private.order_step_refusal(text, text),
  naturecare_private.order_step_result(uuid, text, text, text),
  naturecare_private.order_step_keep(naturecare_private.console_order_steps, public.orders, jsonb),
  naturecare_private.order_step_end(naturecare_private.console_order_steps, jsonb[]),
  naturecare_private.postpone_order(public.orders, text, text, text, timestamptz, timestamptz, timestamptz, boolean, uuid, integer)
  from public, anon, authenticated;
revoke all on function public.admin_orders_assign(jsonb, uuid, text),
  public.admin_orders_postpone(uuid[], timestamptz, timestamptz, uuid, text, text, timestamptz, boolean) from public, anon;
grant execute on function public.admin_orders_assign(jsonb, uuid, text),
  public.admin_orders_postpone(uuid[], timestamptz, timestamptz, uuid, text, text, timestamptz, boolean) to authenticated;
insert into naturecare_private.console_rpc_access(rpc, section, write_required)
  values ('admin_orders_assign', 'orders', true), ('admin_orders_postpone', 'orders', true);

-- The lines of an order's history that are the administration's own notes and no step of the order.
create function naturecare_private.console_only_step(p_note text, p_by text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (coalesce(p_note, '') like 'اتصال من الإدارة:%' or coalesce(p_note, '') like 'أجّلت الإدارة التوصيل%')
    and naturecare_private.console_wrote(p_by)
$$;
revoke all on function naturecare_private.console_only_step(text, text) from public, anon, authenticated;

do $migration$
declare src text; place text;
  old text := 'naturecare_private.console_call_line(';
  new text := 'naturecare_private.console_only_step(';
begin
  foreach place in array array['public.commerce_my_order_events(uuid)', 'public.customer_order_view(uuid)',
      'public.captain_record_attempt(uuid,text,text,text)', 'naturecare_private.incentive_classify(uuid,timestamptz)'] loop
    src := pg_get_functiondef(place::regprocedure);
    if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of %', place; end if;
    execute replace(src, old, new);
  end loop;
end $migration$;

notify pgrst, 'reload schema';
