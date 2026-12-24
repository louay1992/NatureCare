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
-- Each patch replaces a text that must appear exactly once in the function's current definition, or nothing changes.
-- To undo: docs/verification/20261224042000-rollback.sql, the same patches reversed, with the same check.
-- No begin/commit: the chain test (catalogue-sync-compat) runs every migration after 20261222100000 in one
-- transaction, and the apply wraps each in one.

do $patch$
declare
  patches constant jsonb := jsonb_build_array(
    jsonb_build_object('fn', 'naturecare_private.order_status_matches(public.orders,jsonb)', 'edits', jsonb_build_array(
      jsonb_build_array($$o.status in ('new', 'assigned', 'in_delivery', 'no_answer', 'other')$$,
                        $$o.status in ('new', 'assigned', 'in_delivery', 'no_answer', 'other', 'closed')$$),
      jsonb_build_array($$(st = 'ended' and o.status in ('cancelled', 'returned', 'closed'))$$,
                        $$(st = 'ended' and o.status in ('cancelled', 'returned'))$$))),
    jsonb_build_object('fn', 'naturecare_private.order_status_sql(jsonb)', 'edits', jsonb_build_array(
      jsonb_build_array($$array['cancelled', 'returned', 'closed']$$, $$array['cancelled', 'returned']$$),
      jsonb_build_array($$array['new', 'assigned', 'in_delivery', 'no_answer', 'other']$$,
                        $$array['new', 'assigned', 'in_delivery', 'no_answer', 'other', 'closed']$$),
      jsonb_build_array($$''no_answer'', ''other'')$$, $$''no_answer'', ''other'', ''closed'')$$))),
    jsonb_build_object('fn', 'naturecare_private.nature_ai_owner_rows(text)', 'edits', jsonb_build_array(
      jsonb_build_array($$o.status not in ('delivered','cancelled','returned','rejected','closed')$$,
                        $$o.status not in ('delivered','cancelled','returned','rejected')$$),
      jsonb_build_array($$o.status='no_answer')$$, $$o.status in ('no_answer','closed'))$$))),
    jsonb_build_object('fn', 'public.nature_ai_order_review(jsonb,jsonb)', 'edits', jsonb_build_array(
      jsonb_build_array($$when status in ('cancelled','delivered','returned','rejected','closed','ended') then null$$,
                        $$when status in ('cancelled','delivered','returned','rejected','ended') then null$$),
      jsonb_build_array($$when status='no_answer' then 'contact'$$, $$when status in ('no_answer','closed') then 'contact'$$))));
  p jsonb;
  e jsonb;
  fn regprocedure;
  src text;
  anchor text;
begin
  for p in select * from jsonb_array_elements(patches) loop
    fn := (p ->> 'fn')::regprocedure;
    src := pg_get_functiondef(fn);
    for e in select * from jsonb_array_elements(p -> 'edits') loop
      anchor := e ->> 0;
      if length(src) - length(replace(src, anchor, '')) <> length(anchor) then
        raise exception 'closed patch: % holds % times, not once, in %',
          anchor, (length(src) - length(replace(src, anchor, ''))) / length(anchor), fn;
      end if;
      src := replace(src, anchor, e ->> 1);
    end loop;
    execute src;
  end loop;
end $patch$;
