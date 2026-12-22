-- Rollback of 20261222140000_safeupdate_three_functions.sql: puts the three writes back as they were, and only them, so
-- a later change to another line of the same functions is kept. Grants, owners and settings stay. It changes no data. After
-- it, the API refuses those three calls again (pg-safeupdate). It runs once, as one statement: if a definition is not the
-- one the migration left, nothing changes. tests/safeupdate-three.test.cjs runs it and compares every definition.
do $migration$
declare
 target regprocedure; definition text; old_text text; new_text text;
begin
 target:='public.express_admin(text,jsonb)'; definition:=pg_get_functiondef(target);
 old_text:=$old$   else delete from naturecare_private.express_pause where paused; end if;$old$;
 new_text:=$new$   else delete from naturecare_private.express_pause; end if;$new$;
 if array_length(string_to_array(definition,old_text),1) is distinct from 2 then
  raise exception 'unexpected definition of %',target;
 end if;
 execute replace(definition,old_text,new_text);

 target:='public.nature_ai_control(text,jsonb,jsonb)'; definition:=pg_get_functiondef(target);
 old_text:=$old$    facts=s.facts, comparison=s.comparison, paused=s.paused, fallback=s.fallback
    where singleton=s.singleton returning singleton into strict s.singleton;$old$;
 new_text:=$new$    facts=s.facts, comparison=s.comparison, paused=s.paused, fallback=s.fallback;$new$;
 if array_length(string_to_array(definition,old_text),1) is distinct from 2 then
  raise exception 'unexpected definition of %',target;
 end if;
 execute replace(definition,old_text,new_text);

 target:='naturecare_private.rebuild_custody_before_invest()'; definition:=pg_get_functiondef(target);
 old_text:=$old$declare n integer; last_seq bigint;
begin
  lock table naturecare_private.custody_entries in share row exclusive mode;
  select max(seq) into last_seq from naturecare_private.custody_entries;
  delete from naturecare_private.custody_entries where seq<=last_seq;$old$;
 new_text:=$new$declare n integer;
begin
  delete from naturecare_private.custody_entries;$new$;
 if array_length(string_to_array(definition,old_text),1) is distinct from 2 then
  raise exception 'unexpected definition of %',target;
 end if;
 execute replace(definition,old_text,new_text);
end;
$migration$;
