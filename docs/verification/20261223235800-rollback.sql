-- Rollback of 20261223235800_express_settle_fixes.sql. Run only on the owner's decision, through the normal md5-guarded
-- path, and before the rollback of 20261223233000 (docs/verification/20261223233000-rollback.sql) if both are undone.
-- It takes the two text patches back out of the bodies as the chain leaves them, so nothing else in them changes:
--   - delivery_facts labels a delivered order with a pending required confirmation 'unconfirmed' again (it leaves the
--     captain's same-day cohort, fees and ratio, as before the fix);
--   - a corrected phone no longer lifts «ليس لي»: the order stays 'unknown' until the administration acts;
--   - the supervisor's order detail no longer carries the objection's amounts and items.
-- Orders already returned to 'pending' by a phone correction stay 'pending'; their 'recipient' events stay in
-- express_events (the apps show them as «تصحيح رقم المستلم», or skip them where that label is missing).
-- The captains' notices already sent («تصحّح رقم المستلم للطلب #…») stay in notifications.
begin;
do $rollback$
declare
  facts regprocedure := 'naturecare_private.delivery_facts(date,date,uuid)'::regprocedure;
  transition regprocedure := 'naturecare_private.express_transition()'::regprocedure;
  detail regprocedure := 'public.supervisor_order_detail(uuid,uuid)'::regprocedure;
  objection text := $$jsonb_build_object('revision',x.revision,'issue',r->>'issue','can_settle',r->'can_settle',
      'shown',x.dispute->'shown','agreed',x.dispute->'agreed','difference',x.dispute->'difference',
      'items',coalesce((select jsonb_agg(jsonb_build_object('name',i->'name','qty',i->'qty','reason',i->'reason'))
        from jsonb_array_elements(x.dispute->'issues') i),'[]'::jsonb))$$;
  src text;
  patched text := $$when x.required and x.approval='pending' and x.decision_at is null and o.status<>'delivered' then 'unconfirmed'$$;
  block text := $$   -- A new recipient decides for themselves: «ليس لي» was the old number's answer (20261223235800). Lifted before the
   -- 'price' message below is queued, so the new number gets the new link; the captain told to stop hears it can go on.
   if x.approval='unknown' and public.norm_phone(new.customer_phone) is distinct from public.norm_phone(old.customer_phone) then
     update naturecare_private.express_contract set approval='pending',dispute=null,decision_at=null where id=x.id;
     perform naturecare_private.express_log(x.id,'recipient',jsonb_build_object('previous','unknown'));
     if old.captain_id is not null then
       perform public.notify('captain',old.captain_id,'status','info','تصحّح رقم المستلم للطلب #'||new.order_no,
         'تصحّح رقم المستلم. يمكن متابعة الطلب.',new.id);
     end if;
   end if;
$$;
begin
  src := pg_get_functiondef(facts);
  if strpos(src, patched) = 0 then raise exception 'delivery_facts is not as 20261223235800 left it'; end if;
  execute replace(src, patched, $$when x.required and x.approval='pending' and x.decision_at is null then 'unconfirmed'$$);
  src := pg_get_functiondef(transition);
  if strpos(src, block) = 0 then raise exception 'express_transition is not as 20261223235800 left it'; end if;
  execute replace(src, block, '');
  src := pg_get_functiondef(detail);
  if strpos(src, objection) = 0 then raise exception 'supervisor_order_detail is not as 20261223235800 left it'; end if;
  execute replace(src, objection, $$jsonb_build_object('revision',x.revision,'issue',r->>'issue','can_settle',r->'can_settle')$$);
end $rollback$;
do $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261223235800';
  end if;
end $$;

notify pgrst, 'reload schema';
commit;
