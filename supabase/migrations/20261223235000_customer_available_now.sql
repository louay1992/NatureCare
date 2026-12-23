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
