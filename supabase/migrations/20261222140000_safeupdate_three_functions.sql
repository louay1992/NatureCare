-- Supabase loads pg-safeupdate for the role every API request connects with: an UPDATE or a DELETE without a WHERE is
-- refused there, also inside a security definer function. Three older functions wrote that way, so resuming Express from
-- the console and every change to the NatureCare AI lab (its stop included) fail through the API, and the custody rebuild
-- would. Each write now names its rows. Nothing else changes: the rest of each body is kept as the database has it, with
-- its grants, owner and settings (create or replace keeps them), and a definition that is not the expected one stops the
-- whole migration before it changes anything. Rollback: docs/verification/safeupdate-three-rollback.sql.
do $migration$
declare
 target regprocedure; definition text; old_text text; new_text text;
begin
 -- Resuming Express removes the pause record, named by its key. Already resumed: no record, and the answer is the same.
 target:='public.express_admin(text,jsonb)'; definition:=pg_get_functiondef(target);
 old_text:=$old$   else delete from naturecare_private.express_pause; end if;$old$;
 new_text:=$new$   else delete from naturecare_private.express_pause where paused; end if;$new$;
 if array_length(string_to_array(definition,old_text),1) is distinct from 2 then
  raise exception 'unexpected definition of %',target;
 end if;
 execute replace(definition,old_text,new_text);

 -- The lab record this call has just locked and read. STRICT: anything but one row written is an error, not a revision.
 target:='public.nature_ai_control(text,jsonb,jsonb)'; definition:=pg_get_functiondef(target);
 old_text:=$old$    facts=s.facts, comparison=s.comparison, paused=s.paused, fallback=s.fallback;$old$;
 new_text:=$new$    facts=s.facts, comparison=s.comparison, paused=s.paused, fallback=s.fallback
    where singleton=s.singleton returning singleton into strict s.singleton;$new$;
 if array_length(string_to_array(definition,old_text),1) is distinct from 2 then
  raise exception 'unexpected definition of %',target;
 end if;
 execute replace(definition,old_text,new_text);

 -- Every entry the ledger held when the rebuild began: the orders, payments and receipts that follow write it again.
 -- The lock makes a second rebuild and a new posting wait (reading goes on); without it two rebuilds left two copies.
 target:='naturecare_private.rebuild_custody_before_invest()'; definition:=pg_get_functiondef(target);
 old_text:=$old$declare n integer;
begin
  delete from naturecare_private.custody_entries;$old$;
 new_text:=$new$declare n integer; last_seq bigint;
begin
  lock table naturecare_private.custody_entries in share row exclusive mode;
  select max(seq) into last_seq from naturecare_private.custody_entries;
  delete from naturecare_private.custody_entries where seq<=last_seq;$new$;
 if array_length(string_to_array(definition,old_text),1) is distinct from 2 then
  raise exception 'unexpected definition of %',target;
 end if;
 execute replace(definition,old_text,new_text);
end;
$migration$;
