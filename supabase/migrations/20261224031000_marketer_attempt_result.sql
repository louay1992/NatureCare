-- Phase 4.2b: the seller reads what the captain's attempt came to. Her order list (marketer_order_history, and so
-- marketer_order_window) and her live «متابعة طلبك» card (marketer_tracking_snapshot) gain 'attempt_result'
-- (no_answer, phone_off or address_closed; null on any other status), so her app says «العنوان مغلق» apart from «لم يردّ
-- الزبون», and reads closed as the customer's phone. Nothing else in either answer changes; older apps ignore the key.
--
-- To undo: create public.marketer_order_history(timestamptz,uuid) and
-- naturecare_private.marketer_tracking_snapshot(uuid,uuid) again as the chain leaves them before this migration (their
-- bodies from pg_get_functiondef without the 'attempt_result' key). No begin/commit: the chain test
-- (catalogue-sync-compat) runs every migration after 20261222100000 in one transaction, and the apply wraps each in one.

do $patch$
declare
  history regprocedure := 'public.marketer_order_history(timestamptz,uuid)'::regprocedure;
  tracking regprocedure := 'naturecare_private.marketer_tracking_snapshot(uuid,uuid)'::regprocedure;
  src text;
begin
  src := pg_get_functiondef(history);
  if strpos(src, 'select o.created_at,o.id,o.order_no,o.status,') = 0 or strpos(src, $$'order_no',q.order_no,'status',q.status,$$) = 0 then
    raise exception 'Missing attempt-result anchor in %', history;
  end if;
  src := replace(src, 'select o.created_at,o.id,o.order_no,o.status,', 'select o.created_at,o.id,o.order_no,o.status,o.attempt_result,');
  execute replace(src, $$'order_no',q.order_no,'status',q.status,$$, $$'order_no',q.order_no,'status',q.status,'attempt_result',q.attempt_result,$$);

  src := pg_get_functiondef(tracking);
  if strpos(src, $$'order_no', o.order_no, 'status', o.status,$$) = 0 then
    raise exception 'Missing attempt-result anchor in %', tracking;
  end if;
  execute replace(src, $$'order_no', o.order_no, 'status', o.status,$$,
    $$'order_no', o.order_no, 'status', o.status, 'attempt_result', o.attempt_result,$$);
end $patch$;
