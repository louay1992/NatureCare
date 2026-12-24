-- Rollback of 20261224042000_closed_still_open.sql: the same patches reversed, newest edit first in each function, so
-- order_status_matches, order_status_sql, nature_ai_owner_rows and nature_ai_order_review read «closed» as ended again,
-- exactly as before it (tests/closed-still-open-rollback.test.cjs). Each text must appear exactly once, so a second run
-- or a changed definition stops with nothing changed. Run in one transaction, after undoing any later migration that
-- patches these four functions.

do $rollback$
declare
  patches constant jsonb := jsonb_build_array(
    jsonb_build_object('fn', 'naturecare_private.order_status_matches(public.orders,jsonb)', 'edits', jsonb_build_array(
      jsonb_build_array($$(st = 'ended' and o.status in ('cancelled', 'returned'))$$,
                        $$(st = 'ended' and o.status in ('cancelled', 'returned', 'closed'))$$),
      jsonb_build_array($$o.status in ('new', 'assigned', 'in_delivery', 'no_answer', 'other', 'closed')$$,
                        $$o.status in ('new', 'assigned', 'in_delivery', 'no_answer', 'other')$$))),
    jsonb_build_object('fn', 'naturecare_private.order_status_sql(jsonb)', 'edits', jsonb_build_array(
      jsonb_build_array($$''no_answer'', ''other'', ''closed'')$$, $$''no_answer'', ''other'')$$),
      jsonb_build_array($$array['new', 'assigned', 'in_delivery', 'no_answer', 'other', 'closed']$$,
                        $$array['new', 'assigned', 'in_delivery', 'no_answer', 'other']$$),
      jsonb_build_array($$array['cancelled', 'returned']$$, $$array['cancelled', 'returned', 'closed']$$))),
    jsonb_build_object('fn', 'naturecare_private.nature_ai_owner_rows(text)', 'edits', jsonb_build_array(
      jsonb_build_array($$o.status in ('no_answer','closed'))$$, $$o.status='no_answer')$$),
      jsonb_build_array($$o.status not in ('delivered','cancelled','returned','rejected')$$,
                        $$o.status not in ('delivered','cancelled','returned','rejected','closed')$$))),
    jsonb_build_object('fn', 'public.nature_ai_order_review(jsonb,jsonb)', 'edits', jsonb_build_array(
      jsonb_build_array($$when status in ('no_answer','closed') then 'contact'$$, $$when status='no_answer' then 'contact'$$),
      jsonb_build_array($$when status in ('cancelled','delivered','returned','rejected','ended') then null$$,
                        $$when status in ('cancelled','delivered','returned','rejected','closed','ended') then null$$))));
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
        raise exception 'closed rollback: % holds % times, not once, in %',
          anchor, (length(src) - length(replace(src, anchor, ''))) / length(anchor), fn;
      end if;
      src := replace(src, anchor, e ->> 1);
    end loop;
    execute src;
  end loop;
end $rollback$;
