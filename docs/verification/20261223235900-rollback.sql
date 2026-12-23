-- Only with owner approval. Undo this patch before 235800. Existing notices remain.
-- The old code can notify a former assignee on a combined phone and captain change.
begin;
do $patch$
declare
  target regprocedure := 'naturecare_private.express_transition()'::regprocedure;
  src text := pg_get_functiondef(target);
  expected text := $before$     if new.captain_id is not null then
       perform public.notify('captain',new.captain_id,'status','info','تصحّح رقم المستلم للطلب #'||new.order_no,
         'تصحّح رقم المستلم. يمكن متابعة الطلب.',new.id);
     end if;$before$;
  replacement text := $after$     if old.captain_id is not null then
       perform public.notify('captain',old.captain_id,'status','info','تصحّح رقم المستلم للطلب #'||new.order_no,
         'تصحّح رقم المستلم. يمكن متابعة الطلب.',new.id);
     end if;$after$;
begin
  if length(src) - length(replace(src,expected,'')) <> length(expected) or strpos(src,replacement) <> 0 then
    raise exception 'Unexpected recipient notice in %', target;
  end if;
  execute replace(src,expected,replacement);
end $patch$;
do $$
begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261223235900';
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
