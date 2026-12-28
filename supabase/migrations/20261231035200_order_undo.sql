-- «تراجع»: a step of the orders list is taken back (console finding 32, the behaviour the owner approved in the prototype).
--
-- Why: a captain or a status chosen by mistake could only be answered with another change. The order lost its place, its
-- stock and its appointment, the counters counted twice, and its history told of steps that never were.
--
-- What:
-- 1. admin_orders_status(orders, status, request, note): the status menu of a row, for up to 50 orders. The work is
--    set_order_status, so the statuses are its four (in_delivery, no_answer, closed, other) and its rules are the same.
--    Delivery, cancellation and return are not here: they keep their own actions, their question, and have no «تراجع».
-- 2. admin_orders_undo(request): takes back what this account did with that request in admin_orders_assign,
--    admin_orders_postpone or admin_orders_status, for five minutes (order_undo_window). Per order: done, or refused with
--    the reason when anything else happened to it since (order_step_mark), or when the step did what cannot be put back
--    (order_step_block: a box was opened, a supply was given up, a personal order took its stock, a fast delivery left, the
--    customer was messaged that the captain is on his way). The same call again answers the same.
--    What returns: the captain, the status and its times, the fee, the notes, the appointment and the reminders, the
--    stock held, a handoff that waited, the marketer's open follow-up, the supervisor's reminders about a late order, the
--    news the customer had not read yet. Counters that only grow (tracking_revision, the version of a follow-up) grow once
--    more, so that every open screen reads the order again.
--    An order never goes back to a captain who has stopped since or works from another warehouse now: that is refused with
--    the reason, as the assignment itself refuses him.
-- 3. The history stays honest: the line of the step says it was taken back, and carries the status the order had, so no
--    count, reward or tracking page reads it as a step of the order; a second line says who took it back and when.
--    console_only_step knows both, so the seller's list of steps and the clock of the captain's reward leave them out: a late
--    order is as late as it was.
-- 4. The captain is told when the step told him. The seller and the customer lose a notice they have not read, or a push
--    that has not left; when they have seen it, they read what is true now. The seller's push says that the step was taken back,
--    never the older status as if it had just happened (push_order_to_marketer, push_marketer_order
--    and push_supervisor_notice are silent meanwhile).
-- 5. trg_orders_push: an order that goes back to waiting told its captain it went to another one.
--    check_supply_reassignment: the availability gate asks whether the new warehouse covers the order; an order that goes
--    back to where it was is asked nothing: it has no captain again, or waits again for stock it waited for. What it held
--    is asked for by order_step_restore itself.
-- 6. One index by order, for the notices a step wrote to a supervisor who sold the order herself.
--
-- 7. A status sent again within two minutes writes nothing (captain_record_attempt): it is said to be so («already») and offers
--    no «تراجع», which would have taken back nothing and closed the way to the step that did it.
--
-- To go back: run console_only_step as 20261231035000 leaves it («create or replace»), the last five blocks with the values of
-- «old» and «new» exchanged, then
--   drop index naturecare_private.leader_notices_order;
--   delete from naturecare_private.console_rpc_access where rpc in ('admin_orders_status', 'admin_orders_undo');
--   drop function public.admin_orders_status(uuid[], text, uuid, text), public.admin_orders_undo(uuid),
--     naturecare_private.order_step_restore(naturecare_private.console_order_steps, public.orders, jsonb);
-- What was taken back stays so: the rows are ordinary ones. Their two lines stay in the history and count again as steps with
-- the status the order had: a late order still «assigned» reads as one on time from the moment it was taken back.

create index leader_notices_order on naturecare_private.leader_notices (order_id) where order_id is not null;

create function public.admin_orders_status(p_orders uuid[], p_status text, p_request uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s naturecare_private.console_order_steps; results jsonb[] := '{}'; r record; o public.orders; photo jsonb; state text; why text;
  block text; said text := nullif(btrim(p_note), '');
begin
  if not public.is_admin() then raise sqlstate 'PT403' using message = 'غير مسموح'; end if;
  s := naturecare_private.order_step_begin('status', p_request, p_orders, jsonb_build_object('orders', p_orders, 'status', p_status, 'note', said));
  if s.answer is not null then return s.answer; end if;
  perform naturecare_private.order_step_weight(p_orders, null, 4);
  perform naturecare_private.order_step_lock(p_orders, null, true);

  for r in select x.id, x.n from unnest(p_orders) with ordinality x(id, n) order by x.id loop
    state := 'refused'; why := null; block := null;
    select * into o from public.orders where id = r.id;
    if o.id is null then why := 'الطلب غير موجود';
    elsif p_status is null or p_status not in ('in_delivery', 'no_answer', 'closed', 'other') then why := 'حالة غير صالحة';
    -- Another «لم يتم الرد» is another attempt; an order that is on its way has nothing to start.
    elsif o.status = 'in_delivery' and p_status = 'in_delivery' then state := 'already';
    else
      begin
        photo := naturecare_private.order_step_photo(o);
        perform public.set_order_status(o.id, p_status, said);
        if o.status = p_status and not exists (select 1 from public.order_events e where e.order_id = o.id and e.created_at = now()) then
          state := 'already';
        else
          block := naturecare_private.order_step_keep(s, o, photo);
          state := 'done';
        end if;
      exception when others then
        if sqlstate ~ '^(40|53|55|57)' then raise; end if;
        why := naturecare_private.order_step_refusal(sqlstate, sqlerrm);
      end;
    end if;
    results[r.n] := naturecare_private.order_step_result(r.id, state, why, block);
  end loop;
  return naturecare_private.order_step_end(s, results);
end $$;

-- Puts one order back as its photo shows it: o is the order now, locked, with nothing else done to it since the step.
create function naturecare_private.order_step_restore(s naturecare_private.console_order_steps, o public.orders, p_before jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare began timestamptz := clock_timestamp(); was public.orders := jsonb_populate_record(o, p_before -> 'order'); held jsonb := p_before -> 'reservations';
  open_ids uuid[] := array(select (x ->> 'id')::uuid from jsonb_array_elements(p_before -> 'followups') x);
  call_ids uuid[] := array(select x::uuid from jsonb_array_elements_text(p_before -> 'calls') x);
  agreed boolean := s.action = 'postpone' and exists (select 1 from naturecare_private.order_followup_events e where e.order_id = o.id
    and e.at = s.created_at and e.kind = 'outcome'); -- the step confirmed the appointment the order had, and moved nothing
  what text; seller_read boolean; customer_read boolean; pushed boolean; captain_told boolean; f naturecare_private.order_followups; r record;
  his public.captains;
begin
  if was.captain_id is distinct from o.captain_id and was.captain_id is not null then
    select * into his from public.captains where id = was.captain_id;
    if not his.active then raise exception 'الكابتن % لم يعد فعالًا؛ يمكن إسناد الطلب إلى كابتن آخر', his.name; end if;
    if his.warehouse_id is distinct from (p_before ->> 'warehouse')::uuid then
      raise exception 'تغيّر مستودع الكابتن % بعد هذا الإجراء؛ لا يمكن التراجع عنه', his.name; end if;
  end if;
  what := case s.action when 'assign' then 'إسناد الطلب إلى ' || (select c.name from public.captains c where c.id = o.captain_id) || '، وعاد كما كان'
    when 'postpone' then case when agreed then 'تأكيد الموعد، وعاد كما كان' else 'تأجيل التوصيل، وعاد الطلب كما كان' end else 'الحالة «' || public.status_ar(o.status) || '»، وعاد الطلب كما كان' end;

  -- What the step told, and who has seen it. The notices and pushes nobody has seen go with it.
  captain_told := exists (select 1 from public.notifications n where n.audience = 'captain' and n.captain_id = o.captain_id
    and n.order_id = o.id and n.created_at = s.created_at);
  seller_read := exists (select 1 from naturecare_private.marketer_notices n where n.order_id = o.id and n.created_at = s.created_at and n.read_at is not null)
    or exists (select 1 from naturecare_private.leader_notices n where n.order_id = o.id and n.kind = 'order' and n.created_at >= s.created_at and n.read_at is not null);
  customer_read := exists (select 1 from naturecare_private.customer_notices n where n.order_id = o.id and n.created_at >= s.created_at and n.read_at is not null);
  pushed := exists (select 1 from naturecare_private.customer_push_outbox p where p.order_id = o.id and p.created_at = s.created_at
    and (p.sent_at is not null or p.claimed_at is not null));
  delete from naturecare_private.marketer_notices where order_id = o.id and created_at = s.created_at and read_at is null;
  delete from naturecare_private.leader_notices where order_id = o.id and kind = 'order' and created_at >= s.created_at and read_at is null;
  delete from naturecare_private.customer_notices where order_id = o.id and created_at >= s.created_at and read_at is null;
  update naturecare_private.customer_push_outbox set dropped = 'moved_on' where order_id = o.id and created_at = s.created_at
    and sent_at is null and claimed_at is null and dropped is null;

  if s.action <> 'postpone' then
    -- The stock it held: still free, or held by the order itself. Taking it back never opens a box.
    -- What a prize of the order holds (reward_order_id) was never let go, and is no part of what must be free.
    for r in select x.warehouse_id, x.product_id, x.qty from jsonb_populate_recordset(null::public.stock_reservations, held) x where x.order_id = o.id loop
      if naturecare_private.free_units(r.warehouse_id, r.product_id, o.id) < r.qty then
        raise exception 'المخزون الذي كان محجوزًا للطلب لم يعد متاحًا'; end if;
    end loop;
    if (was.captain_id, was.status) is distinct from (o.captain_id, o.status) and held is distinct from (naturecare_private.order_step_photo(o) -> 'reservations') then
      delete from public.stock_reservations where order_id = o.id;
    end if;
    -- The override is the reassignment's: the order may leave the captain of its area and lose the warehouse it had taken.
    -- order_undo is for the availability gate, shipping_op for a parcel: outside the shipping path it changes no status.
    perform set_config('naturecare.order_override', 'reassign:' || o.id::text, true);
    perform set_config('naturecare.order_undo', o.id::text, true);
    perform set_config('naturecare.shipping_op', 'on', true);
    update public.orders set captain_id = was.captain_id, status = was.status, delivery_fee = was.delivery_fee, total = was.total,
      assignment_reason = was.assignment_reason, fulfillment_warehouse_id = was.fulfillment_warehouse_id where id = o.id;
    perform set_config('naturecare.order_override', '', true);
    perform set_config('naturecare.order_undo', '', true);
    perform set_config('naturecare.shipping_op', '', true);
    insert into public.stock_reservations select x.* from jsonb_populate_recordset(null::public.stock_reservations, held) x
      where not exists (select 1 from public.stock_reservations v where v.product_id = x.product_id and (v.order_id = x.order_id or v.reward_order_id = x.reward_order_id))
      on conflict do nothing;
    if exists (select x.warehouse_id, x.product_id, x.qty from jsonb_populate_recordset(null::public.stock_reservations, held) x
        except select v.warehouse_id, v.product_id, v.qty from public.stock_reservations v where v.order_id = o.id or v.reward_order_id = o.id) then
      raise exception 'المخزون الذي كان محجوزًا للطلب لم يعد متاحًا'; end if;
    -- The times and the notes after it: the triggers of a new status write their own.
    update public.orders set status_at = was.status_at, captain_note = was.captain_note, captain_note_at = was.captain_note_at, captain_eta = was.captain_eta,
      attempt_result = was.attempt_result, attempt_at = was.attempt_at, public_note = was.public_note, public_note_at = was.public_note_at where id = o.id;
    update public.orders set captain_note_at = was.captain_note_at where id = o.id and captain_note_at is distinct from was.captain_note_at;
    update naturecare_private.express_contract set departed = (p_before #>> '{express,departed}')::timestamptz,
        share_token = (p_before #>> '{express,share_token}')::uuid, ready_seen = (p_before #>> '{express,ready_seen}')::timestamptz,
        eta = (p_before #>> '{express,eta}')::timestamptz, eta_sent = (p_before #>> '{express,eta_sent}')::timestamptz where id = o.id;
    update naturecare_private.order_handoffs set status = 'pending', decided_at = null where order_id = o.id and status = 'expired'
      and id in (select x::uuid from jsonb_array_elements_text(p_before -> 'handoffs') x);
    delete from naturecare_private.marketer_followups where order_id = o.id and opened_at >= s.created_at and id <> all(call_ids);
    update naturecare_private.marketer_followups set closed_at = null where id = any(call_ids) and closed_at is not null;
    -- The supervisor's reminders the step ended run again, unless she planned another meanwhile.
    update naturecare_private.supervisor_follow_ups x set cancelled_at = null, cancel_reason = null
      where x.id in (select y::uuid from jsonb_array_elements_text(p_before -> 'plans') y) and x.cancel_reason = 'resolved'
        and not exists (select 1 from naturecare_private.supervisor_follow_ups z where z.supervisor_auth_id = x.supervisor_auth_id
          and z.kind = x.kind and z.ref_id = x.ref_id and z.cancelled_at is null);
    update naturecare_private.marketer_notices set read_at = null
      where id in (select y::uuid from jsonb_array_elements_text(p_before -> 'reminders') y);
  end if;

  -- The follow-ups: what the step opened is closed and counts for nothing, what it moved or closed is as it was.
  update naturecare_private.order_followups set status = 'cancelled', closed_at = now(), close_reason = 'undone', reason = null, outcome = null,
      confirmed = null, version = version + 1, updated_at = now() where order_id = o.id and status = 'open' and id <> all(open_ids);
  for f in select * from jsonb_populate_recordset(null::naturecare_private.order_followups, p_before -> 'followups') loop
    update naturecare_private.order_followups set captain_id = f.captain_id, status = f.status, due_at = f.due_at, deliver_from = f.deliver_from,
        deliver_to = f.deliver_to, confirmed = f.confirmed, reason = f.reason, note = f.note, shared_note = f.shared_note,
        first_due_at = f.first_due_at, postpone_count = f.postpone_count, notified_at = f.notified_at, notify_count = f.notify_count,
        escalated_at = f.escalated_at, outcome = f.outcome, closed_at = f.closed_at, close_reason = f.close_reason, request_id = f.request_id,
        suits_from = f.suits_from, suits_to = f.suits_to, version = version + 1, updated_at = now()
      where id = f.id and version <> f.version;
  end loop;
  -- In their own story it is one line that says it was taken back; the customer reads her appointment's time from the others.
  update naturecare_private.order_followup_events set kind = 'undone' where order_id = o.id and at in (s.created_at, now())
    and kind in ('created', 'changed', 'outcome', 'transferred');

  update public.order_events set status = was.status, attempt_result = was.attempt_result, note = 'خطوة تراجعت عنها الإدارة: '
      || case when s.action = 'status' then public.status_ar(status) || coalesce(' · ' || note, '') else coalesce(note, '') end
    where order_id = o.id and created_at = s.created_at;
  insert into public.order_events(order_id, status, attempt_result, note) values (o.id, was.status, was.attempt_result, 'تراجعت الإدارة عن ' || what);
  if s.action = 'assign' then
    insert into public.commerce_audit_log(actor_id, entity_kind, entity_id, action, before_data, after_data)
    values (public.current_business_auth_id(), 'order_captain', o.id::text, 'UPDATE', jsonb_build_object('captain_id', o.captain_id, 'status', o.status),
      jsonb_build_object('captain_id', was.captain_id, 'status', was.status, 'reason', 'تراجع عن الإسناد'));
  end if;

  -- The seller heard of the step at once, by a push: one word says that it was taken back. What the triggers wrote of the status
  -- the order has again is no news («محاولة توصيل جديدة» for an attempt that never was). An agreement taken back told nobody.
  delete from naturecare_private.marketer_notices where order_id = o.id and created_at = now() and read_at is null;
  delete from naturecare_private.leader_notices where order_id = o.id and kind = 'order' and created_at >= began;
  if s.action <> 'postpone' or not agreed then
    if seller_read and o.membership_id is not null then
      insert into naturecare_private.marketer_notices(member_id, kind, order_id, title, body)
        values (o.membership_id, 'order', o.id, 'طلب ' || o.order_no, 'تراجعت الإدارة عن ' || what);
    end if;
    perform naturecare_private.seller_order_update(o.id, 'تراجعت الإدارة عن ' || what);
  end if;
  if not customer_read then delete from naturecare_private.customer_notices where order_id = o.id and created_at >= began; end if;
  -- What she had not read yet when the step took its place is there again, when nothing newer of its kind is.
  insert into naturecare_private.customer_notices select x.* from jsonb_populate_recordset(null::naturecare_private.customer_notices, p_before -> 'news') x
    where not exists (select 1 from naturecare_private.customer_notices n where n.order_id = o.id and n.event = x.event and n.read_at is null)
    on conflict do nothing;
  if not pushed then
    update naturecare_private.customer_push_outbox set dropped = 'moved_on' where order_id = o.id and created_at = now()
      and sent_at is null and claimed_at is null and dropped is null;
    update naturecare_private.customer_push_outbox set dropped = null where dropped = 'superseded'
      and id in (select y::bigint from jsonb_array_elements_text(p_before -> 'pushes') y);
  end if;
  if captain_told and not exists (select 1 from public.notifications n where n.audience = 'captain' and n.captain_id = o.captain_id
      and n.order_id = o.id and n.created_at = now()) then
    if s.action = 'postpone' then
      select * into f from naturecare_private.order_followups x where x.order_id = o.id and x.kind = 'postpone' and x.status = 'open';
      perform public.notify('captain', o.captain_id, 'order', 'info', case when agreed then 'تراجعت الإدارة عن تأكيد موعد الطلب #'
          else 'تراجعت الإدارة عن تأجيل الطلب #' end || o.order_no,
        case when f.id is null then 'الطلب غير مؤجل. يمكن متابعة التوصيل.'
          when agreed then 'الموعد غير مؤكد مع الزبون: ' || naturecare_private.followup_window_text(f.deliver_from, f.deliver_to) || '.'
          else 'موعده كما كان: ' || naturecare_private.followup_window_text(f.deliver_from, f.deliver_to) || '.' end, o.id);
    else
      perform public.notify('captain', o.captain_id, case when was.captain_id is distinct from o.captain_id then 'order_removed' else 'status' end, 'warn',
        'تراجعت الإدارة عن آخر تغيير في الطلب #' || o.order_no, case when was.captain_id is distinct from o.captain_id then 'أعادت الإدارة الطلب إلى الانتظار.'
          else 'الحالة الآن: ' || public.status_ar(was.status) || '.' end, o.id);
    end if;
  end if;
end $$;

create function public.admin_orders_undo(p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare s naturecare_private.console_order_steps; results jsonb[] := '{}'; r record; o public.orders; state text; why text; result jsonb;
  ids uuid[]; captains uuid[];
begin
  if not public.is_admin() then raise sqlstate 'PT403' using message = 'غير مسموح'; end if;
  select * into s from naturecare_private.console_order_steps where actor = public.current_business_auth_id() and request_id = p_request for update;
  if s.id is null then raise sqlstate 'PT404' using message = 'الإجراء غير موجود أو نفّذه حساب آخر'; end if;
  if s.undone is not null then return s.undone; end if;
  if s.created_at < now() - naturecare_private.order_undo_window() then
    raise sqlstate 'PT409' using message = 'انتهت مهلة التراجع (5 دقائق)'; end if;
  select array_agg(p.order_id order by p.order_id), array_agg((p.before #>> '{order,captain_id}')::uuid order by p.order_id) into ids, captains
    from naturecare_private.console_order_photos p where p.step_id = s.id;
  perform naturecare_private.order_step_lock(ids, captains, s.action <> 'postpone', s.id);

  for r in select p.*, (select x.n from jsonb_array_elements(s.answer -> 'results') with ordinality x(line, n) where (x.line ->> 'order_id')::uuid = p.order_id) n
      from naturecare_private.console_order_photos p where p.step_id = s.id order by p.order_id loop
    state := 'refused'; why := null;
    select * into o from public.orders where id = r.order_id;
    if o.id is null then why := 'الطلب غير موجود';
    elsif r.blocked is not null then why := 'لا يمكن التراجع: ' || r.blocked;
    elsif r.mark is distinct from naturecare_private.order_step_mark(o.id) then why := 'تغيّر الطلب بعد هذا الإجراء؛ لا يمكن التراجع عنه';
    else
      begin
        perform naturecare_private.order_step_restore(s, o, r.before);
        set constraints all immediate;
        set constraints all deferred;
        state := 'done';
      exception when others then
        if sqlstate ~ '^(40|53|55|57)' then raise; end if;
        why := naturecare_private.order_step_refusal(sqlstate, sqlerrm);
      end;
    end if;
    results[r.n] := naturecare_private.order_step_result(r.order_id, state, why, null) - array['undo', 'undo_reason'];
  end loop;
  select jsonb_build_object('request', s.request_id, 'action', 'undo', 'undone', s.action, 'done', count(*) filter (where x ->> 'state' = 'done'),
      'refused', count(*) filter (where x ->> 'state' = 'refused'), 'results', coalesce(jsonb_agg(x order by n), '[]'::jsonb))
    into result from unnest(results) with ordinality y(x, n) where x is not null;
  update naturecare_private.console_order_steps set undone = result where id = s.id;
  return result;
end $$;

revoke all on function naturecare_private.order_step_restore(naturecare_private.console_order_steps, public.orders, jsonb) from public, anon, authenticated;
revoke all on function public.admin_orders_status(uuid[], text, uuid, text), public.admin_orders_undo(uuid) from public, anon;
grant execute on function public.admin_orders_status(uuid[], text, uuid, text), public.admin_orders_undo(uuid) to authenticated;
insert into naturecare_private.console_rpc_access(rpc, section, write_required) values ('admin_orders_status', 'orders', true), ('admin_orders_undo', 'orders', true);

create or replace function naturecare_private.console_only_step(p_note text, p_by text) returns boolean
language sql stable security definer set search_path = '' as $$
  select (coalesce(p_note, '') like 'اتصال من الإدارة:%' or coalesce(p_note, '') like 'أجّلت الإدارة التوصيل%'
      or coalesce(p_note, '') like 'خطوة تراجعت عنها الإدارة:%' or coalesce(p_note, '') like 'تراجعت الإدارة عن %')
    and naturecare_private.console_wrote(p_by)
$$;

do $migration$
declare src text := pg_get_functiondef('public.trg_orders_push()'::regprocedure);
  old text := $q$'تم نقل الطلب إلى كابتن آخر.'||$q$;
  new text := $q$case when new.captain_id is null then 'أعادت الإدارة الطلب إلى الانتظار.' else 'تم نقل الطلب إلى كابتن آخر.' end||$q$;
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of trg_orders_push'; end if;
  execute replace(src, old, new);
end $migration$;

do $migration$
declare src text := pg_get_functiondef('naturecare_private.check_supply_reassignment()'::regprocedure);
  old text := $q$ select warehouse_id into wh from public.captains where id=new.captain_id;$q$;
  new text := $q$ if coalesce(current_setting('naturecare.order_undo',true),'')=old.id::text then return new; end if;
 select warehouse_id into wh from public.captains where id=new.captain_id;$q$;
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of check_supply_reassignment'; end if;
  execute replace(src, old, new);
end $migration$;

-- An order that goes back is told of once, by order_step_restore itself: these three are silent while its status is written.
do $migration$
declare src text := pg_get_functiondef('naturecare_private.push_order_to_marketer()'::regprocedure);
  old text := $q$ or new.status is not distinct from old.status then return new; end if;$q$;
  new text := $q$ or new.status is not distinct from old.status
    or coalesce(current_setting('naturecare.order_undo',true),'')=new.id::text then return new; end if;$q$;
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of push_order_to_marketer'; end if;
  execute replace(src, old, new);
end $migration$;

do $migration$
declare src text := pg_get_functiondef('naturecare_private.push_marketer_order(uuid,text)'::regprocedure);
  old text := $q$ if o.membership_id is null then return; end if;$q$;
  new text := $q$ if o.membership_id is null or coalesce(current_setting('naturecare.order_undo',true),'')=o.id::text then return; end if;$q$;
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of push_marketer_order'; end if;
  execute replace(src, old, new);
end $migration$;

do $migration$
declare src text := pg_get_functiondef('naturecare_private.push_supervisor_notice()'::regprocedure);
  old text := $q$  if (not exists (select from public.supervisor_tracking_push_targets(new.user_id))$q$;
  new text := $q$  if coalesce(current_setting('naturecare.order_undo',true),'')=new.order_id::text then return null; end if;
  if (not exists (select from public.supervisor_tracking_push_targets(new.user_id))$q$;
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of push_supervisor_notice'; end if;
  execute replace(src, old, new);
end $migration$;

notify pgrst, 'reload schema';
