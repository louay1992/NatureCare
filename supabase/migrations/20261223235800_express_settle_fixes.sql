-- Two faults of 20261223233000 (owner's decision, 23 December 2026: merge #552, then fix them before its migrations are
-- applied). 20261223233000 itself is not edited.
--
-- 1) A delivered order is never «unconfirmed». The customer's page is optional, so an order may be delivered while a
--    legacy required=true confirmation is still pending. delivery_facts (20261216200000) labelled it 'unconfirmed', so
--    it fell out of the captain's same-day cohort, fees and ratio (day_scores, express_report). Now that branch applies
--    only to an order not yet delivered; a delivered one goes on to the later branches (late, success…).
--
-- 2) «ليس لي» belongs to the number that said it. express_reset_view (20261223233000) keeps 'unknown' and 'dispute'
--    over every new revision, so an order denied because of a wrong number stayed undeliverable after the phone was
--    corrected. Now, when the order's phone really changes (compared with public.norm_phone, so the same number written
--    another way lifts nothing), an 'unknown' order returns to 'pending' with its decision cleared, so the new recipient
--    decides for themselves. The change already makes a new revision and a new token (express_transition), so the old
--    link does not open for the new number; the denial stays in express_events. A new price, items or address lifts
--    nothing, and a 'dispute' stays on every revision, as 20261223233000 intends. This is a second update of the
--    contract that leaves its revision alone, so express_reset_view (which fires on revision) does not undo it. It runs
--    before the change's 'price' message is queued (express_log queues nothing for an 'unknown' order), so where the
--    area sends messages the new number gets the new link; the captain who was told to stop is told it can go on.
--
-- 3) The supervisor settles a dispute knowing what it is about: supervisor_order_detail's objection gains the amounts
--    of the objection (shown, agreed, difference) and the disputed items (name, quantity, reason). Still no customer
--    phone, note or link: contact goes through the marketer or the captain.
--
-- To undo: docs/verification/20261223235800-rollback.sql. No begin/commit: the chain test (catalogue-sync-compat) runs
-- every migration after 20261222100000 in one transaction, and the apply wraps each in one.

do $patch$
declare
  facts regprocedure := 'naturecare_private.delivery_facts(date,date,uuid)'::regprocedure;
  transition regprocedure := 'naturecare_private.express_transition()'::regprocedure;
  detail regprocedure := 'public.supervisor_order_detail(uuid,uuid)'::regprocedure;
  objection text := $$jsonb_build_object('revision',x.revision,'issue',r->>'issue','can_settle',r->'can_settle')$$;
  src text;
  unconfirmed text := $$when x.required and x.approval='pending' and x.decision_at is null then 'unconfirmed'$$;
  price_log text := $$perform naturecare_private.express_log(x.id,'price',jsonb_build_object('before',old.total,'after',new.total));$$;
begin
  src := pg_get_functiondef(facts);
  if strpos(src, unconfirmed) = 0 then raise exception 'Missing settle-fix anchor in %', facts; end if;
  execute replace(src, unconfirmed,
    $$when x.required and x.approval='pending' and x.decision_at is null and o.status<>'delivered' then 'unconfirmed'$$);

  src := pg_get_functiondef(transition);
  if strpos(src, price_log) = 0 then raise exception 'Missing settle-fix anchor in %', transition; end if;
  execute replace(src, price_log, $$   -- A new recipient decides for themselves: «ليس لي» was the old number's answer (20261223235800). Lifted before the
   -- 'price' message below is queued, so the new number gets the new link; the captain told to stop hears it can go on.
   if x.approval='unknown' and public.norm_phone(new.customer_phone) is distinct from public.norm_phone(old.customer_phone) then
     update naturecare_private.express_contract set approval='pending',dispute=null,decision_at=null where id=x.id;
     perform naturecare_private.express_log(x.id,'recipient',jsonb_build_object('previous','unknown'));
     if old.captain_id is not null then
       perform public.notify('captain',old.captain_id,'status','info','تصحّح رقم المستلم للطلب #'||new.order_no,
         'تصحّح رقم المستلم. يمكن متابعة الطلب.',new.id);
     end if;
   end if;
$$ || price_log);

  src := pg_get_functiondef(detail);
  if strpos(src, objection) = 0 then raise exception 'Missing settle-fix anchor in %', detail; end if;
  execute replace(src, objection, $$jsonb_build_object('revision',x.revision,'issue',r->>'issue','can_settle',r->'can_settle',
      'shown',x.dispute->'shown','agreed',x.dispute->'agreed','difference',x.dispute->'difference',
      'items',coalesce((select jsonb_agg(jsonb_build_object('name',i->'name','qty',i->'qty','reason',i->'reason'))
        from jsonb_array_elements(x.dispute->'issues') i),'[]'::jsonb))$$);
end $patch$;
