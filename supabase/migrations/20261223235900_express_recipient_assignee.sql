-- 20261223235800 used the previous captain to tell the driver the delivery can continue.
-- A single correction can also change assignment. Only the resulting assignee can act on it.
-- No assignee means no notice. Existing events, orders, links and grants are unchanged.
-- To undo before 235800, see docs/verification/20261223235900-rollback.sql.
do $patch$
declare
  target regprocedure := 'naturecare_private.express_transition()'::regprocedure;
  src text := pg_get_functiondef(target);
  expected text := $before$     if old.captain_id is not null then
       perform public.notify('captain',old.captain_id,'status','info','تصحّح رقم المستلم للطلب #'||new.order_no,
         'تصحّح رقم المستلم. يمكن متابعة الطلب.',new.id);
     end if;$before$;
  replacement text := $after$     if new.captain_id is not null then
       perform public.notify('captain',new.captain_id,'status','info','تصحّح رقم المستلم للطلب #'||new.order_no,
         'تصحّح رقم المستلم. يمكن متابعة الطلب.',new.id);
     end if;$after$;
begin
  if length(src) - length(replace(src,expected,'')) <> length(expected) or strpos(src,replacement) <> 0 then
    raise exception 'Unexpected recipient notice in %', target;
  end if;
  execute replace(src,expected,replacement);
end $patch$;
