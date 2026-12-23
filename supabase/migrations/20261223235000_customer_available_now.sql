-- Phase 4.2 of the customer store (docs/customer-app-plan.ar.md lines 58, 148 and 378-379; acceptance A16): what the
-- captain's attempt came to, «العنوان مغلق» apart from «الهاتف مغلق», a note the customer may read, and «أنا متاح الآن».
--
-- 1) orders.attempt_result ('no_answer' | 'phone_off' | 'address_closed') and orders.attempt_at say what the latest
--    attempt came to and when. order_events.attempt_result keeps it on each event, for the customer's timeline.
--    - set_order_status takes it as a fourth argument, p_attempt_result, defaulting to null. The function is replaced
--      in place (dropped and created again with the same name, grants and search_path): an overload would leave
--      PostgREST unable to choose for the captain apps already built, which call it with three named arguments.
--    - Without it the result follows the status, as those apps mean it: no_answer reads no_answer and closed (their
--      «الهاتف مغلق») reads phone_off. address_closed is only an attempt with the status no_answer.
--    - Any other status clears both, whoever writes it (an older app, the console, a shipping step).
--
-- To undo: drop public.set_order_status(uuid,text,text,text) and create it again from 20261126163501 with its grants,
-- drop the trigger nc_order_attempt and its function, then the columns. No begin/commit: the chain test
-- (catalogue-sync-compat) runs every migration after 20261222100000 in one transaction, and the apply wraps each in one.

-- 1) The attempt and what it came to ------------------------------------------------------------------------------
alter table public.orders
  add column attempt_result text constraint orders_attempt_result_check
    check (attempt_result in ('no_answer', 'phone_off', 'address_closed')),
  add column attempt_at timestamptz;
alter table public.order_events
  add column attempt_result text constraint order_events_attempt_result_check
    check (attempt_result in ('no_answer', 'phone_off', 'address_closed'));

-- Whoever writes the status: an attempt status keeps (or takes) what it came to, any other status clears it.
create function naturecare_private.trg_order_attempt() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status in ('no_answer', 'closed') then
    if new.status is distinct from old.status and new.attempt_result is not distinct from old.attempt_result then
      new.attempt_result := case new.status when 'closed' then 'phone_off' else 'no_answer' end;
      new.attempt_at := now();
    end if;
    if new.status = 'closed' and new.attempt_result is distinct from 'phone_off' then
      raise exception 'العنوان المغلق محاولة حالتها «لم يتم الرد»' using errcode = '22023';
    end if;
  elsif new.attempt_result is not null or new.attempt_at is not null then
    new.attempt_result := null; new.attempt_at := null;
  end if;
  return new;
end $$;
revoke all on function naturecare_private.trg_order_attempt() from public, anon, authenticated;
create trigger nc_order_attempt before update of status, attempt_result, attempt_at on public.orders
  for each row execute function naturecare_private.trg_order_attempt();

drop function public.set_order_status(uuid, text, text);
create function public.set_order_status(p_order uuid, p_status text, p_note text default null::text,
  p_attempt_result text default null::text)
 returns void language plpgsql security definer set search_path to 'public' as $function$
declare o orders; n text := nullif(trim(coalesce(p_note, '')), ''); result text;
begin
  select * into o from orders where id = p_order for update;
  if not found then raise exception 'الطلب غير موجود'; end if;
  if not (is_admin() or coalesce(o.captain_id = my_captain_id(), false)) then raise exception 'غير مسموح'; end if;
  if o.status not in ('assigned','in_delivery','no_answer','closed','other') then raise exception 'لا يمكن تغيير حالة هذا الطلب'; end if;
  if p_status not in ('in_delivery','no_answer','closed','other') then raise exception 'حالة غير صالحة'; end if;
  if p_status = 'other' and n is null then raise exception 'اكتب الملاحظة'; end if;
  result := case p_status
    when 'no_answer' then coalesce(p_attempt_result, 'no_answer')
    when 'closed' then coalesce(p_attempt_result, 'phone_off') end;
  if p_attempt_result is not null and (p_status not in ('no_answer', 'closed')
      or p_attempt_result not in ('no_answer', 'phone_off', 'address_closed')
      or (p_status = 'closed') <> (p_attempt_result = 'phone_off')) then
    raise exception 'نتيجة المحاولة لا تطابق الحالة' using errcode = '22023';
  end if;
  update orders set status = p_status, captain_note = n, attempt_result = result,
    attempt_at = case when result is not null then now() end where id = p_order;
  insert into order_events(order_id, status, note, attempt_result) values (p_order, p_status, n, result);
end $function$;
revoke execute on function public.set_order_status(uuid, text, text, text) from public, anon, authenticated, service_role;
grant execute on function public.set_order_status(uuid, text, text, text) to authenticated;

-- 2) What the customer reads of it ------------------------------------------------------------------------------
-- An attempt at a closed address is its own stage, in the order and in its steps. The newest event rules: a window set
-- after the latest attempt (even one with the same status) or that attempt.
create or replace function naturecare_private.customer_stage_label(p_stage text)
returns text language sql immutable set search_path = '' as $$
  select case p_stage
    when 'placed' then 'استلمنا طلبك'
    when 'awaiting_captain' then 'بانتظار تعيين كابتن التوصيل'
    when 'preparing' then 'جاري التحضير. انتظر مكالمة من كابتن التوصيل لتحديد الموعد'
    when 'scheduled' then 'تمت جدولة طلبك'
    when 'postponed' then 'تأجّل التوصيل'
    when 'on_the_way' then 'طلبك قيد التوصيل'
    when 'missed_call' then 'تعذّر على الكابتن التواصل معك لتحديد موعد'
    when 'phone_off' then 'كان هاتفك مغلقاً حين حاول الكابتن الاتصال بك'
    when 'address_closed' then 'تعذّر الوصول إلى العنوان'
    when 'ship_waiting' then 'بانتظار تسليمها للشركة'
    when 'ship_moving' then 'مع شركة الشحن'
    when 'ship_branch' then 'وصلت إلى الفرع'
    when 'ship_failed' then 'تعذّر الاستلام'
    when 'delivered' then 'تم التوصيل'
    when 'returning' then 'طلبك في طريق العودة'
    when 'returned' then 'أُعيد الطلب كاملاً'
    when 'cancelled' then 'أُلغي الطلب'
    else 'نتابع طلبك' end
$$;

create function naturecare_private.an_patch(fn regprocedure, needle text, replacement text) returns void
language plpgsql set search_path = '' as $$
declare src text := pg_get_functiondef(fn);
begin
 if strpos(src, needle) = 0 then raise exception 'Missing available-now anchor %: %', fn, needle; end if;
 execute replace(src, needle, replacement);
end $$;

-- 3) A note the customer may read --------------------------------------------------------------------------------
-- Apart from the captain's internal note (captain_note, which set_order_status rewrites on every change and the customer
-- never reads): written only by the order's current captain or the administration, at most 200 characters, never copied
-- from the internal note. Empty clears it.
alter table public.orders
  add column public_note text constraint orders_public_note_check check (char_length(public_note) <= 200),
  add column public_note_at timestamptz;

create function public.captain_set_public_note(p_order uuid, p_note text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare o public.orders; n text := nullif(pg_catalog.btrim(coalesce(p_note, '')), '');
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'ORDER' using errcode = '22023', detail = 'الطلب غير موجود.'; end if;
  if not (public.is_admin() or coalesce(o.captain_id = public.my_captain_id(), false)) then
    raise exception 'غير مسموح' using errcode = '42501';
  end if;
  if o.status in ('delivered', 'cancelled', 'returned') then
    raise exception 'ORDER' using errcode = '22023', detail = 'انتهى الطلب، فلا تُكتب له ملاحظة للزبون.';
  end if;
  if char_length(n) > 200 then
    raise exception 'ملاحظة الزبون 200 حرف على الأكثر' using errcode = '22023';
  end if;
  update public.orders set public_note = n, public_note_at = case when n is null then null else now() end where id = o.id;
  return pg_catalog.jsonb_build_object('public_note', n);
end $$;
revoke all on function public.captain_set_public_note(uuid, text) from public, anon, authenticated;
grant execute on function public.captain_set_public_note(uuid, text) to authenticated;

-- 4) «أنا متاح الآن» ---------------------------------------------------------------------------------------------
-- After a missed attempt (the stage missed_call, phone_off or address_closed) the customer tells the order's current
-- captain she can answer now. One request per recorded attempt (keyed on attempt_at): a repeated tap or a retry returns
-- the same request and tells nobody again; a newer attempt allows a new one. It is a follow-up call marked as hers, due
-- now, held by the current captain (the existing trigger moves it to a new captain and closes it with the order). If
-- the captain already has a call reminder open, it is moved to now and the earlier time is logged. It never changes the
-- status, the window or a promised hour. She may add a time that suits her: the captain and the seller read it as
-- «يناسبها», it never becomes the order's window until the captain sets one.
alter table naturecare_private.order_followups
  add column requested_by text not null default 'captain' constraint order_followups_requested_by_check
    check (requested_by in ('captain', 'customer')),
  add column requested_at timestamptz,
  add column attempt_key timestamptz,
  add column suits_from timestamptz,
  add column suits_to timestamptz,
  add constraint order_followups_suits_check check ((suits_from is null) = (suits_to is null) and suits_to >= suits_from);

create function naturecare_private.customer_available_answer(f naturecare_private.order_followups) returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('status', 'ok', 'requested_at', f.requested_at,
    'suits', case when f.suits_from is not null then pg_catalog.jsonb_build_object('from', f.suits_from, 'to', f.suits_to) end)
$$;

create function public.customer_available_now(p_order uuid, p_suits jsonb default null)
returns jsonb language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.customer_required();
  o public.orders; f naturecare_private.order_followups; stage text; s_from timestamptz; s_to timestamptz; earlier timestamptz;
begin
  if p_order is null then raise exception 'ORDER' using errcode = '22023', detail = 'رقم الطلب مطلوب.'; end if;
  select * into o from public.orders where id = p_order and customer_account_id = me and entry_channel = 'customer' for update;
  if o.id is null then return pg_catalog.jsonb_build_object('status', 'not_found'); end if;
  stage := naturecare_private.customer_order_stage(o);
  if stage not in ('missed_call', 'phone_off', 'address_closed') or o.attempt_at is null or o.captain_id is null then
    return pg_catalog.jsonb_build_object('status', 'not_now', 'stage', stage);
  end if;
  -- One request per attempt: the same answer again, nobody told twice.
  select * into f from naturecare_private.order_followups
    where order_id = o.id and requested_by = 'customer' and attempt_key = o.attempt_at
    order by requested_at desc limit 1;
  if f.id is not null then return naturecare_private.customer_available_answer(f); end if;
  -- A time that suits her: soon, short, at sane hours (Damascus).
  if p_suits is not null and p_suits <> 'null'::jsonb then
    begin
      s_from := (p_suits ->> 'from')::timestamptz; s_to := (p_suits ->> 'to')::timestamptz;
    exception when others then
      raise exception 'SUITS' using errcode = '22023', detail = 'اختر وقتاً صحيحاً يناسبك.';
    end;
    if s_from is null or s_to is null or s_from < now() - interval '5 minutes' or s_to <= s_from
      or s_to - s_from > interval '4 hours' or s_from > now() + interval '2 days'
      or (s_from at time zone 'Asia/Damascus')::time < time '08:00'
      or (s_to at time zone 'Asia/Damascus')::time > time '22:00'
      or (s_to at time zone 'Asia/Damascus')::date <> (s_from at time zone 'Asia/Damascus')::date then
      raise exception 'SUITS' using errcode = '22023',
        detail = 'اختر وقتاً خلال يومين، بين الثامنة صباحاً والعاشرة مساءً، ولا يزيد على أربع ساعات.';
    end if;
  end if;
  select * into f from naturecare_private.order_followups where order_id = o.id and kind = 'call' and status = 'open' for update;
  if f.id is not null then
    earlier := f.due_at;
    update naturecare_private.order_followups set due_at = now(), requested_by = 'customer', requested_at = now(),
        attempt_key = o.attempt_at, suits_from = s_from, suits_to = s_to, notified_at = now(),
        notify_count = notify_count + 1, updated_at = now(), version = version + 1
      where id = f.id returning * into f;
    perform naturecare_private.followup_event(f.id, o.id, 'changed',
      pg_catalog.jsonb_build_object('by', 'customer', 'earlier_due_at', earlier, 'suits_from', s_from, 'suits_to', s_to));
  else
    insert into naturecare_private.order_followups(order_id, captain_id, kind, due_at, reason, requested_by, requested_at,
        attempt_key, suits_from, suits_to, first_due_at, notified_at, notify_count, created_by)
      values (o.id, o.captain_id, 'call', now(), 'customer_request', 'customer', now(), o.attempt_at, s_from, s_to, now(), now(), 1, auth.uid())
      returning * into f;
    perform naturecare_private.followup_event(f.id, o.id, 'created',
      pg_catalog.jsonb_build_object('by', 'customer', 'suits_from', s_from, 'suits_to', s_to));
  end if;
  -- Told once: the captain in his app, the seller in hers. The lock screen sees the order number only.
  perform public.notify('captain', o.captain_id, 'customer_available', 'warning', 'الزبون متاح الآن',
    'الطلب #' || o.order_no || ' ينتظر اتصالك', o.id);
  if o.membership_id is not null then
    insert into naturecare_private.marketer_notices(member_id, kind, order_id, title, body)
      values (o.membership_id, 'order', o.id, 'طلب ' || o.order_no, 'الزبون متاح الآن ليتصل به الكابتن.');
    perform naturecare_private.push_marketer_order(o.id, 'الزبون متاح الآن للطلب #' || o.order_no);
  end if;
  return naturecare_private.customer_available_answer(f);
end $$;
revoke all on function naturecare_private.customer_available_answer(naturecare_private.order_followups) from public, anon, authenticated;
revoke all on function public.customer_available_now(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.customer_available_now(uuid, jsonb) to authenticated;

-- What the captain reads of a follow-up: whose request it is and the time that suits her («يناسبها»).
create or replace function naturecare_private.followup_json(f naturecare_private.order_followups) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', f.id, 'order_id', f.order_id, 'kind', f.kind, 'status', f.status, 'due_at', f.due_at,
    'deliver_from', f.deliver_from, 'deliver_to', f.deliver_to, 'confirmed', f.confirmed, 'reason', f.reason, 'note', f.note,
    'shared_note', f.shared_note, 'postpone_count', f.postpone_count, 'first_due_at', f.first_due_at,
    'escalated', f.escalated_at is not null, 'outcome', f.outcome, 'version', f.version, 'updated_at', f.updated_at,
    'due', f.status = 'open' and f.due_at <= now(),
    'delivery_due', f.kind = 'postpone' and f.status = 'open' and f.deliver_from <= now(),
    'requested_by', f.requested_by, 'requested_at', f.requested_at, 'suits_from', f.suits_from, 'suits_to', f.suits_to)
$$;

-- Who acted on a follow-up: the customer is now one of them.
create or replace function naturecare_private.actor_kind() returns text
language sql stable security definer set search_path = '' as $$
  select case when public.is_admin() then 'admin' when public.my_captain_id() is not null then 'captain'
    when naturecare_private.member_id() is not null then 'marketer'
    when naturecare_private.customer_actor() is not null then 'customer'
    when auth.uid() is null then 'system' else 'other' end
$$;

do $patch$
declare stage regprocedure := 'naturecare_private.customer_order_stage(public.orders)'::regprocedure;
  view regprocedure := 'public.customer_order_view(uuid)'::regprocedure;
begin
 perform naturecare_private.an_patch(stage, 'naturecare_private.customer_window_set_at(f) >= coalesce(o.status_at, o.created_at)',
   'naturecare_private.customer_window_set_at(f) >= greatest(coalesce(o.status_at, o.created_at), coalesce(o.attempt_at, o.created_at))');
 perform naturecare_private.an_patch(stage, $$when o.status = 'no_answer' then 'missed_call'$$,
   $$when o.status = 'no_answer' then case when o.attempt_result = 'address_closed' then 'address_closed' else 'missed_call' end$$);
 perform naturecare_private.an_patch(view, 'naturecare_private.customer_event_stage(e.status, shipping)',
   $$case when e.attempt_result = 'address_closed' then 'address_closed' else naturecare_private.customer_event_stage(e.status, shipping) end$$);
 perform naturecare_private.an_patch(view, $$'lines', lines, 'timeline', timeline, 'delivered_at', o.delivered_at));$$,
   $$'lines', lines, 'timeline', timeline, 'delivered_at', o.delivered_at,
      'public_note', case when o.status not in ('delivered', 'cancelled', 'returned') then o.public_note end));$$);
end $patch$;
