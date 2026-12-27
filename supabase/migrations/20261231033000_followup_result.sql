-- The follow-up of a postponed order is a call, and the console can now make it and write its result.
--
-- Why: the deferred section told the story of a postponement and stopped there. It gave no phone, so the employee opened
-- the order to call, and nothing recorded what the customer said: only the captain could (captain_followup_outcome,
-- captain_postpone_order, captain_snooze_followup).
--
-- What:
-- 1. admin_followups: each row keeps its fields and gains customer_phone, for the accounts that may read orders, who see
--    that phone there already; null for an account that holds the deferred section alone.
-- 2. admin_followup_result: one call, one of three results, an optional note.
--      confirmed    the appointment stands: confirmed. The captain keeps the reminder he chose; one he has had already
--                   comes again when the window opens. A call reminder has nothing left to do and closes. An appointment
--                   whose window has ended cannot be confirmed.
--      rescheduled  a new appointment agreed on the phone: confirmed, counted as a postponement with its escalation, the
--                   reminder an hour before unless one is chosen. A call reminder becomes a postponement and closes.
--      no_answer    the next call in an hour unless a time is chosen: never earlier than it was, never after the window
--                   opens. Once the window is open the follow-up simply stays due.
--    The checks, their words and what moves are the captain's own (20261201000000). Different on purpose: the version is
--    required, a request id sent twice changes nothing, what the captain himself chose is kept (his reminder still ahead, his
--    reason for the postponement, his internal note), and cancelling the order is not a result here (the console has its
--    own action for it).
--    It writes one line in the order's history, with the status the order has, one event in the follow-up's own story,
--    and tells the captain once in his app: the order number, the appointment and the note, never a name or a phone.
--    The triggers they already have tell the marketer a new appointment, and the customer a new or a newly confirmed one.
-- 3. customer_window_set_at: an appointment confirmed after a newer failed attempt is the one the customer reads on her
--    order, whoever confirmed it. She was told so already, and her order still said the attempt had failed.
-- 4. The line in the history is no step of the order, and console_call_line knows it by its words and by who wrote it: a
--    captain who types the same words writes an attempt. It is left out where a line counts for something: the seller's
--    steps (commerce_my_order_events) and the customer's (customer_order_view), where a call would read as one more failed
--    attempt; the captain's own attempt sent twice after a lost reply (captain_record_attempt), which stays one with a call
--    in between; and the clock of his reward (incentive_classify), which starts again with every line «assigned», so a call
--    would have made a late order one on time.
-- 5. incentive_saved_reason: «طلب أنقذته» is for an order the captain followed up himself (the owner's rule, 13 December).
--    A result the administration wrote, and a call reminder it closed, give him nothing; what he did on it still does.
--
-- Locks: the order, then its follow-ups, as captain_postpone_order takes them. The order's lock lets a row that names the
-- order be written: captain_followup_outcome and followups_tick hold the follow-up and then write a notice, and waiting
-- for each other both ways was a deadlock (tests/followup-result-concurrency.cjs).
--
-- To go back: run admin_followups again as 20261201000000 leaves it and customer_window_set_at as 20261222195000 leaves
-- it, run the last two blocks below with the values of «old» and «new» exchanged, the last first, then
--   delete from naturecare_private.console_rpc_access where rpc = 'admin_followup_result';
--   drop function public.admin_followup_result(uuid, text, text, timestamptz, timestamptz, timestamptz, integer, uuid);
--   drop function naturecare_private.followup_admin_row(naturecare_private.order_followups, boolean);
--   drop function naturecare_private.followup_window_text(timestamptz, timestamptz);
--   drop function naturecare_private.console_call_line(text, text), naturecare_private.console_wrote(text);
-- The results already written stay valid: they are the same rows and events the captain's functions write. Their lines in
-- the history stay too, and count again as in 4: a late order still «assigned» reads as one on time from its last call.

-- «الأحد 28 كانون الأول من 14:00 إلى 17:00», the second day named when it is another one.
create function naturecare_private.followup_window_text(p_from timestamptz, p_to timestamptz) returns text
language sql immutable set search_path = '' as $$
  select naturecare_private.damascus_when(p_from) || ' من ' || to_char(p_from at time zone 'Asia/Damascus', 'HH24:MI') || ' إلى '
    || case when (p_from at time zone 'Asia/Damascus')::date = (p_to at time zone 'Asia/Damascus')::date then ''
      else naturecare_private.damascus_when(p_to) || ' ' end || to_char(p_to at time zone 'Asia/Damascus', 'HH24:MI')
$$;
revoke all on function naturecare_private.followup_window_text(timestamptz, timestamptz) from public, anon, authenticated;

-- One row of the deferred section: what admin_followups lists and admin_followup_result answers with.
create function naturecare_private.followup_admin_row(f naturecare_private.order_followups, p_phone boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.followup_json(f) || jsonb_build_object('order_no', o.order_no,
      'customer', o.customer_name, 'customer_phone', case when p_phone then o.customer_phone end,
      'captain', c.name, 'area', a.name, 'province', p.name, 'order_status', o.status,
      'events', (select coalesce(jsonb_agg(jsonb_build_object('kind', v.kind, 'data', v.data, 'actor_kind', v.actor_kind, 'at', v.at)
        order by v.at desc), '[]'::jsonb) from naturecare_private.order_followup_events v where v.followup_id = f.id))
  from public.orders o join public.captains c on c.id = f.captain_id
    left join public.delivery_areas a on a.id = o.area_id left join public.delivery_provinces p on p.id = o.province_id
  where o.id = f.order_id
$$;
revoke all on function naturecare_private.followup_admin_row(naturecare_private.order_followups, boolean) from public, anon, authenticated;

create or replace function public.admin_followups(p_filter text default 'postponed', p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare phone boolean;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  phone := public.console_can_access('orders', false);
  return jsonb_build_object(
    'counts', jsonb_build_object(
      'postponed', (select count(*) from naturecare_private.order_followups where status = 'open' and kind = 'postpone'),
      'due', (select count(*) from naturecare_private.order_followups where status = 'open' and due_at <= now()),
      'overdue', (select count(*) from naturecare_private.order_followups where status = 'open' and kind = 'postpone' and deliver_from < now()),
      'repeated', (select count(*) from naturecare_private.order_followups where status = 'open' and kind = 'postpone' and postpone_count >= 2),
      'calls', (select count(*) from naturecare_private.order_followups where status = 'open' and kind = 'call')),
    'rows', coalesce((select jsonb_agg(naturecare_private.followup_admin_row(f, phone) order by f.due_at)
      from (select * from naturecare_private.order_followups where status = 'open' and (
          (p_filter = 'postponed' and kind = 'postpone') or (p_filter = 'due' and due_at <= now())
          or (p_filter = 'overdue' and kind = 'postpone' and deliver_from < now())
          or (p_filter = 'repeated' and kind = 'postpone' and postpone_count >= 2) or (p_filter = 'calls' and kind = 'call'))
        order by due_at offset greatest(coalesce(p_offset, 0), 0) limit 50) f), '[]'::jsonb));
end $$;
revoke all on function public.admin_followups(text, integer) from public, anon;
grant execute on function public.admin_followups(text, integer) to authenticated;

create function public.admin_followup_result(p_id uuid, p_result text, p_note text default null,
  p_deliver_from timestamptz default null, p_deliver_to timestamptz default null, p_remind_at timestamptz default null,
  p_expected_version integer default null, p_request uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  o public.orders; f naturecare_private.order_followups; p naturecare_private.order_followups;
  n text := nullif(btrim(p_note), ''); phone boolean; remind timestamptz; story jsonb; line text; title text; body text;
  limit_count integer := coalesce(nullif((select value from public.settings where key = 'followup_escalate_count'), '')::integer, 3);
begin
  if not public.is_admin() then raise sqlstate 'PT403' using message = 'غير مسموح'; end if;
  if p_request is null then raise sqlstate 'PT400' using message = 'معرف العملية مطلوب'; end if;
  phone := public.console_can_access('orders', false);
  select * into o from public.orders where id = (select x.order_id from naturecare_private.order_followups x where x.id = p_id)
    for no key update;
  if o.id is null then raise sqlstate 'PT404' using message = 'المتابعة غير موجودة'; end if;
  -- The same request again, after a lost reply: what it did is there already.
  select x.* into f from naturecare_private.order_followup_events v join naturecare_private.order_followups x on x.id = v.followup_id
    where v.order_id = o.id and v.data ->> 'request' = p_request::text;
  if found then return naturecare_private.followup_admin_row(f, phone); end if;

  select * into f from naturecare_private.order_followups where id = p_id for update;
  if f.status <> 'open' then raise sqlstate 'PT409' using message = 'أُغلقت هذه المتابعة؛ حدّث الصفحة'; end if;
  if p_expected_version is distinct from f.version then
    raise sqlstate 'PT409' using message = 'تغيّرت المتابعة على جهاز آخر؛ حدّث الصفحة';
  end if;
  if o.status not in ('assigned', 'in_delivery', 'no_answer', 'closed', 'other') or o.captain_id is distinct from f.captain_id then
    raise sqlstate 'PT409' using message = 'حالة الطلب لا تسمح بهذا الإجراء';
  end if;
  if p_result is null or p_result not in ('confirmed', 'rescheduled', 'no_answer') then
    raise sqlstate 'PT400' using message = 'اختر نتيجة المتابعة';
  end if;
  if length(n) > 500 then raise sqlstate 'PT400' using message = 'الملاحظة أطول من 500 حرف'; end if;
  story := jsonb_strip_nulls(jsonb_build_object('note', n, 'request', p_request));

  if p_result = 'confirmed' then
    if f.kind = 'postpone' and f.deliver_to <= now() then
      raise sqlstate 'PT400' using message = 'انتهت فترة التوصيل؛ حدد موعدًا جديدًا';
    end if;
    -- A reminder still ahead is the captain's own choice and stays; one he has had is replaced by the start of the window.
    remind := case when f.kind = 'postpone' and f.due_at <= now() and f.deliver_from > now() then f.deliver_from else f.due_at end;
    update naturecare_private.order_followups set outcome = 'agreed', confirmed = true, due_at = remind,
        status = case when kind = 'call' then 'done' else status end,
        closed_at = case when kind = 'call' then now() end, close_reason = case when kind = 'call' then 'agreed' end,
        notified_at = case when remind > now() then null else notified_at end,
        notify_count = case when remind > now() then 0 else notify_count end,
        version = version + 1, updated_at = now()
      where id = f.id returning * into f;
    perform naturecare_private.followup_event(f.id, o.id, 'outcome', story || jsonb_build_object('outcome', 'agreed'));
    if f.kind = 'call' then
      line := 'أكّد الزبون الطلب'; title := 'أكّد الزبون الطلب #'; body := 'اتصلت الإدارة بالزبون وتم الاتفاق على التوصيل.';
    else
      line := 'تأكد الموعد ' || naturecare_private.followup_window_text(f.deliver_from, f.deliver_to);
      title := 'تأكد موعد الطلب #';
      body := 'اتصلت الإدارة بالزبون وتأكد الموعد: ' || naturecare_private.followup_window_text(f.deliver_from, f.deliver_to) || '.';
    end if;

  elsif p_result = 'rescheduled' then
    if p_deliver_from is null or p_deliver_from <= now() then
      raise sqlstate 'PT400' using message = 'اختر موعد توصيل لاحقاً'; end if;
    if p_deliver_to is null or p_deliver_to < p_deliver_from then
      raise sqlstate 'PT400' using message = 'نهاية فترة التوصيل قبل بدايتها'; end if;
    if p_deliver_from > now() + interval '60 days' then
      raise sqlstate 'PT400' using message = 'اختر موعداً خلال 60 يوماً'; end if;
    if p_remind_at <= now() then raise sqlstate 'PT400' using message = 'اختر موعد تذكير لاحقاً'; end if;
    if p_remind_at > p_deliver_from then
      raise sqlstate 'PT400' using message = 'التذكير يجب أن يسبق بداية فترة التوصيل'; end if;
    remind := coalesce(p_remind_at, case when p_deliver_from - interval '1 hour' > now() then p_deliver_from - interval '1 hour'
      else p_deliver_from end);
    story := story || jsonb_build_object('deliver_from', p_deliver_from, 'deliver_to', p_deliver_to, 'remind_at', remind,
      'confirmed', true, 'reason', 'customer_request');
    select * into p from naturecare_private.order_followups where order_id = o.id and kind = 'postpone' and status = 'open' for update;
    if found then
      -- Why he postponed it stays: an order he then delivers is counted as saved by that reason (incentive_saved_reason).
      update naturecare_private.order_followups set due_at = remind, deliver_from = p_deliver_from, deliver_to = p_deliver_to,
          confirmed = true, outcome = 'agreed', shared_note = null, postpone_count = postpone_count + 1,
          notified_at = null, notify_count = 0, updated_at = now(), version = version + 1
        where id = p.id returning * into p;
      perform naturecare_private.followup_event(p.id, o.id, 'changed', story);
    else
      insert into naturecare_private.order_followups(order_id, captain_id, kind, due_at, deliver_from, deliver_to, confirmed, outcome,
          reason, first_due_at, postpone_count, created_by)
        values (o.id, o.captain_id, 'postpone', remind, p_deliver_from, p_deliver_to, true, 'agreed', 'customer_request',
          p_deliver_from, 1, public.current_business_auth_id()) returning * into p;
      perform naturecare_private.followup_event(p.id, o.id, 'created', story);
    end if;
    -- The call reminder is folded into the postponement: one follow-up, not two.
    if f.kind = 'call' then
      update naturecare_private.order_followups set status = 'done', closed_at = now(), close_reason = 'postponed',
        version = version + 1, updated_at = now() where id = f.id;
    end if;
    f := p;
    if f.postpone_count >= limit_count and f.escalated_at is null then
      update naturecare_private.order_followups set escalated_at = now() where id = f.id returning * into f;
      perform public.notify('admin', null, 'followup_escalated', 'warning', 'طلب متكرر التأجيل',
        format('الطلب #%s أُجّل %s مرات ويحتاج مراجعة الإدارة.', o.order_no, f.postpone_count), o.id);
    end if;
    line := 'موعد جديد ' || naturecare_private.followup_window_text(f.deliver_from, f.deliver_to);
    title := 'موعد جديد للطلب #';
    body := 'اتفقت الإدارة مع الزبون على موعد جديد: ' || naturecare_private.followup_window_text(f.deliver_from, f.deliver_to) || '.';

  else
    if p_remind_at <= now() then raise sqlstate 'PT400' using message = 'حدد موعد الاتصال التالي'; end if;
    if f.kind = 'call' then
      if p_remind_at > now() + interval '30 days' then
        raise sqlstate 'PT400' using message = 'اختر موعداً خلال 30 يوماً'; end if;
      remind := coalesce(p_remind_at, greatest(f.due_at, now() + interval '1 hour'));
    elsif f.deliver_from <= now() then
      -- Its reminder cannot come after the window opened, so it stays due until a result or a new appointment ends it.
      if p_remind_at is not null then
        raise sqlstate 'PT400' using message = 'بدأت فترة التوصيل؛ سجّل النتيجة دون موعد اتصال، أو حدد موعدًا جديدًا'; end if;
      remind := f.due_at;
    else
      if p_remind_at > f.deliver_from then
        raise sqlstate 'PT400' using message = 'موعد الاتصال يجب أن يسبق بداية فترة التوصيل'; end if;
      remind := coalesce(p_remind_at, least(f.deliver_from, greatest(f.due_at, now() + interval '1 hour')));
    end if;
    update naturecare_private.order_followups set outcome = 'no_answer', due_at = remind,
        notified_at = case when remind > now() then null else notified_at end,
        notify_count = case when remind > now() then 0 else notify_count end,
        version = version + 1, updated_at = now()
      where id = f.id returning * into f;
    perform naturecare_private.followup_event(f.id, o.id, 'outcome', story || jsonb_strip_nulls(jsonb_build_object('outcome', 'no_answer',
      'next_due', case when remind > now() then remind end)));
    line := 'لم يرد الزبون'; title := 'لم يرد زبون الطلب #'; body := 'اتصلت الإدارة بالزبون ولم يرد.';
  end if;

  -- With what the last attempt found: the customer reads her order's steps from it, and this is not another attempt.
  insert into public.order_events(order_id, status, attempt_result, note)
    values (o.id, o.status, o.attempt_result, 'اتصال من الإدارة: ' || line || coalesce(' · ' || n, ''));
  perform public.notify('captain', o.captain_id, 'order', 'info', title || o.order_no, body || coalesce(' ' || left(n, 160), ''), o.id);
  return naturecare_private.followup_admin_row(f, phone);
end $$;
revoke all on function public.admin_followup_result(uuid, text, text, timestamptz, timestamptz, timestamptz, integer, uuid) from public, anon;
grant execute on function public.admin_followup_result(uuid, text, text, timestamptz, timestamptz, timestamptz, integer, uuid) to authenticated;
insert into naturecare_private.console_rpc_access(rpc, section, write_required) values ('admin_followup_result', 'followups', true);

-- Her order shows the newer of the last attempt and the appointment. An agreement by phone, the administration's or the
-- captain's, sets the appointment again while its window has not ended; a snooze or another outcome still sets nothing.
create or replace function naturecare_private.customer_window_set_at(f naturecare_private.order_followups) returns timestamptz
language sql stable security definer set search_path = '' as $$
  select max(e.at) from naturecare_private.order_followup_events e
  where e.order_id = f.order_id and e.followup_id = f.id and (e.kind in ('created','changed','transferred')
    or (e.kind = 'outcome' and e.data ->> 'outcome' = 'agreed' and e.at < f.deliver_to))
$$;
revoke all on function naturecare_private.customer_window_set_at(naturecare_private.order_followups) from public, anon, authenticated;

-- A line of an order's history that is the administration's call and no step of the order: its words, and not a captain's
-- hand, because his note is written as he typed it. An account that is both writes for the administration.
create function naturecare_private.console_wrote(p_by text) returns boolean
language sql stable security definer set search_path = '' as $$
  select not exists (select 1 from public.captains c where lower(c.email) = lower(p_by))
    or exists (select 1 from public.admins a where lower(a.email) = lower(p_by))
$$;
create function naturecare_private.console_call_line(p_note text, p_by text) returns boolean
language sql stable security definer set search_path = '' as $$
  select coalesce(p_note, '') like 'اتصال من الإدارة:%' and naturecare_private.console_wrote(p_by)
$$;
revoke all on function naturecare_private.console_wrote(text), naturecare_private.console_call_line(text, text) from public, anon, authenticated;

do $migration$
declare src text;
  place text[] := array['public.commerce_my_order_events(uuid)', 'public.customer_order_view(uuid)',
    'public.captain_record_attempt(uuid,text,text,text)', 'naturecare_private.incentive_classify(uuid,timestamptz)'];
  old text[] := array[
    $q$from public.order_events x where x.order_id = p_order) e)$q$,
    $q$from public.order_events e where e.order_id = o.id and e.created_at > o.created_at$q$,
    $q$where ev.order_id = p_order order by ev.created_at desc limit 1) last$q$,
    $q$where ev.order_id = x.id and ev.status = 'assigned' and ev.created_at < x.t)$q$];
  new text[] := array[
    $q$from public.order_events x where x.order_id = p_order) e where not naturecare_private.console_call_line(e.note, e.by_email))$q$,
    $q$from public.order_events e where e.order_id = o.id and e.created_at > o.created_at
      and not naturecare_private.console_call_line(e.note, e.by_email)$q$,
    $q$where ev.order_id = p_order and not naturecare_private.console_call_line(ev.note, ev.by_email)
        order by ev.created_at desc limit 1) last$q$,
    $q$where ev.order_id = x.id and ev.status = 'assigned' and ev.created_at < x.t
        and not naturecare_private.console_call_line(ev.note, ev.by_email))$q$];
begin
  for i in 1 .. cardinality(place) loop
    src := pg_get_functiondef(place[i]::regprocedure);
    if length(src) - length(replace(src, old[i], '')) <> length(old[i]) then
      raise exception 'unexpected definition of %', place[i]; end if;
    execute replace(src, old[i], new[i]);
  end loop;
end $migration$;

-- What makes a follow-up his: he wrote a result, agreed on the appointment, or ended by his own work one he had opened. One
-- the administration never wrote on counts as before.
do $migration$
declare src text := pg_get_functiondef('naturecare_private.incentive_saved_reason(uuid,uuid,timestamptz)'::regprocedure);
  old text := $q$        or (f.status = 'done' and coalesce(f.close_reason, '') not like 'order%')))$q$;
  new text := $q$        or (f.status = 'done' and coalesce(f.close_reason, '') not like 'order%'))
      and (not exists (select 1 from naturecare_private.order_followup_events e where e.order_id = f.order_id and e.actor_kind = 'admin'
          and not exists (select 1 from public.captains c where c.auth_user_id = e.actor)
          and e.kind in ('created', 'changed', 'outcome') and (e.followup_id = f.id or (f.close_reason = 'postponed' and e.at = f.closed_at)))
        or exists (select 1 from naturecare_private.order_followup_events e where e.followup_id = f.id and e.actor_kind = 'captain'
          and (e.kind = 'outcome' or (e.kind in ('created', 'changed') and e.data ->> 'confirmed' = 'true')
            or (e.kind = 'created' and f.close_reason in ('resumed', 'retried'))))))$q$;
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then
    raise exception 'unexpected definition of incentive_saved_reason'; end if;
  execute replace(src, old, new);
end $migration$;

notify pgrst, 'reload schema';
