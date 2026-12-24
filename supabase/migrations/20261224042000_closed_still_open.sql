-- «closed» is the customer's phone off (owner, 23 December 2026): the order is still in the captain's hand and needs a
-- call, as with «no_answer». Four readers took it for an ended order; this moves it to the open side in each, and touches
-- no other status.
--   naturecare_private.order_status_matches(public.orders,jsonb) and naturecare_private.order_status_sql(jsonb): the
--     console's home bar (admin_home_trends split) and the orders list it opens counted closed as «أُغلق دون تسليم»
--     (ended) and never as moving or postponed. ended is now cancelled and returned; moving and postponed include closed.
--     The followup filter already held closed and is unchanged.
--   naturecare_private.nature_ai_owner_rows(text), tool «shift»: left closed out of the captain's open orders. It now
--     counts it, and keeps it like no_answer when no follow-up is open.
--   public.nature_ai_order_review(jsonb,jsonb): read closed as ended (no reason). It now gives it no_answer's «contact».
-- Answers keep their shape; only which part a closed order falls in changes.
--
-- To undo, the exact reverse of the patches below, each on pg_get_functiondef and executed:
--   order_status_matches: ('new', 'assigned', 'in_delivery', 'no_answer', 'other', 'closed') -> the same without
--     , 'closed'; (st = 'ended' and o.status in ('cancelled', 'returned')) -> ('cancelled', 'returned', 'closed').
--   order_status_sql: array['cancelled', 'returned'] -> array['cancelled', 'returned', 'closed'];
--     array['new', 'assigned', 'in_delivery', 'no_answer', 'other', 'closed'] -> without , 'closed'; and in the
--     format text ''no_answer'', ''other'', ''closed'') -> ''no_answer'', ''other'').
--   nature_ai_owner_rows: ('delivered','cancelled','returned','rejected') -> ('delivered','cancelled','returned',
--     'rejected','closed'); o.status in ('no_answer','closed')) -> o.status='no_answer').
--   nature_ai_order_review: ('cancelled','delivered','returned','rejected','ended') -> ('cancelled','delivered',
--     'returned','rejected','closed','ended'); status in ('no_answer','closed') then -> status='no_answer' then.
-- No begin/commit: the chain test (catalogue-sync-compat) runs every migration after 20261222100000 in one
-- transaction, and the apply wraps each in one.

do $patch$
declare
  matches regprocedure := 'naturecare_private.order_status_matches(public.orders,jsonb)'::regprocedure;
  status_sql regprocedure := 'naturecare_private.order_status_sql(jsonb)'::regprocedure;
  shift regprocedure := 'naturecare_private.nature_ai_owner_rows(text)'::regprocedure;
  review regprocedure := 'public.nature_ai_order_review(jsonb,jsonb)'::regprocedure;
  src text;
begin
  src := pg_get_functiondef(matches);
  if strpos(src, $$o.status in ('new', 'assigned', 'in_delivery', 'no_answer', 'other')$$) = 0
    or strpos(src, $$(st = 'ended' and o.status in ('cancelled', 'returned', 'closed'))$$) = 0 then
    raise exception 'Missing closed anchor in %', matches;
  end if;
  src := replace(src, $$o.status in ('new', 'assigned', 'in_delivery', 'no_answer', 'other')$$,
    $$o.status in ('new', 'assigned', 'in_delivery', 'no_answer', 'other', 'closed')$$);
  execute replace(src, $$(st = 'ended' and o.status in ('cancelled', 'returned', 'closed'))$$,
    $$(st = 'ended' and o.status in ('cancelled', 'returned'))$$);

  src := pg_get_functiondef(status_sql);
  if strpos(src, $$array['cancelled', 'returned', 'closed']$$) = 0
    or strpos(src, $$array['new', 'assigned', 'in_delivery', 'no_answer', 'other']$$) = 0
    or strpos(src, $$''no_answer'', ''other'')$$) = 0 then
    raise exception 'Missing closed anchor in %', status_sql;
  end if;
  src := replace(src, $$array['cancelled', 'returned', 'closed']$$, $$array['cancelled', 'returned']$$);
  src := replace(src, $$array['new', 'assigned', 'in_delivery', 'no_answer', 'other']$$,
    $$array['new', 'assigned', 'in_delivery', 'no_answer', 'other', 'closed']$$);
  execute replace(src, $$''no_answer'', ''other'')$$, $$''no_answer'', ''other'', ''closed'')$$);

  src := pg_get_functiondef(shift);
  if strpos(src, $$o.status not in ('delivered','cancelled','returned','rejected','closed')$$) = 0
    or strpos(src, $$o.status='no_answer')$$) = 0 then
    raise exception 'Missing closed anchor in %', shift;
  end if;
  src := replace(src, $$o.status not in ('delivered','cancelled','returned','rejected','closed')$$,
    $$o.status not in ('delivered','cancelled','returned','rejected')$$);
  execute replace(src, $$o.status='no_answer')$$, $$o.status in ('no_answer','closed'))$$);

  src := pg_get_functiondef(review);
  if strpos(src, $$when status in ('cancelled','delivered','returned','rejected','closed','ended') then null$$) = 0
    or strpos(src, $$when status='no_answer' then 'contact'$$) = 0 then
    raise exception 'Missing closed anchor in %', review;
  end if;
  src := replace(src, $$when status in ('cancelled','delivered','returned','rejected','closed','ended') then null$$,
    $$when status in ('cancelled','delivered','returned','rejected','ended') then null$$);
  execute replace(src, $$when status='no_answer' then 'contact'$$, $$when status in ('no_answer','closed') then 'contact'$$);
end $patch$;
