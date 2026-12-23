-- An order of the customer's store whose answer was lost (owner's acceptance request of 22 December 2026, section 2).
--
-- customer_submit_order gives back the order an attempt already placed, but it places one when the attempt never
-- arrived: asking «did my order arrive?» through it could order days later, at terms she had not looked at again.
--
-- customer_order_answer(request) only answers, for her own attempts alone: 'placed' with the order, 'none' when nothing
-- arrived, 'gone' when the order was removed since. It waits for a send of the same attempt that is still running, so
-- «none» is never said of an order about to be saved, and it writes nothing.
--
-- With close = true an attempt that never arrived is closed as well: a send still on its way finds it closed and is
-- answered 'conflict' by customer_submit_order (its content is not this one's), so what she orders next cannot become a
-- second order. An attempt that did arrive is answered as above and stays as it is. Each closing keeps one small row, so
-- one customer closes twenty attempts in a day at most ('TOO_MANY'); asking and ordering have no such limit.
--
-- Nothing that exists changes: no table, policy, function or grant. Rollback: docs/verification/order-reconfirm-rollback.sql.
create function public.customer_order_answer(p_request uuid, p_close boolean default false) returns jsonb
language plpgsql volatile security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.customer_required();
  attempt public.customer_order_submissions; o public.orders;
begin
  if p_request is null then raise exception 'REQUEST' using errcode = '22023', detail = 'معرّف الإرسال مطلوب.'; end if;
  -- The lock customer_submit_order takes for this attempt.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('customer-submit:' || me::text || ':' || p_request::text, 0));
  select * into attempt from public.customer_order_submissions where customer_id = me and request_id = p_request;
  if attempt.request_id is null then
    if coalesce(p_close, false) then
      -- One closing of hers at a time from here, so two at once cannot both be the twentieth.
      perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('customer-close:' || me::text, 0));
      if (select count(*) from public.customer_order_submissions where customer_id = me and fingerprint = ''::bytea
        and created_at > pg_catalog.now() - interval '24 hours') >= 20 then
        raise exception 'TOO_MANY' using errcode = 'P0001', detail = 'بدأت من جديد مرات كثيرة خلال يوم. أعد المحاولة لاحقاً.';
      end if;
      insert into public.customer_order_submissions(customer_id, request_id, fingerprint) values (me, p_request, ''::bytea);
      return '{"status":"closed"}'::jsonb;
    end if;
    return '{"status":"none"}'::jsonb;
  end if;
  if attempt.fingerprint = ''::bytea then return '{"status":"closed"}'::jsonb; end if;
  select * into o from public.orders where id = attempt.order_id and customer_account_id = me;
  if o.id is null then return '{"status":"gone"}'::jsonb; end if;
  return pg_catalog.jsonb_build_object('status', 'placed',
    'order', pg_catalog.jsonb_build_object('id', o.id, 'order_no', o.order_no, 'total', o.total));
end $$;

revoke all on function public.customer_order_answer(uuid, boolean) from public, anon;
grant execute on function public.customer_order_answer(uuid, boolean) to authenticated, service_role;
