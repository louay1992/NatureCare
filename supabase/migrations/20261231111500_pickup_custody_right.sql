-- The list of pickups gives the captain's custody before and after a delivery to the accounts that may open the finance
-- section only; for the others both fields are null, which the console shows as no field at all. The rest of the row stays.
-- Way back: docs/verification/pickup-custody-right-rollback.sql.
set local lock_timeout = '800ms';

do $migration$
declare src text := pg_get_functiondef('public.earnings_admin_pickups(uuid,uuid,text)'::regprocedure);
  old text[] := array[$q$declare st text:=nullif(btrim(coalesce(p_status,'')),'');$q$,
    $q$'custody_before',w.custody_before,'custody_after',w.custody_after,$q$];
  new text[] := array[$q$declare st text:=nullif(btrim(coalesce(p_status,'')),''); money boolean:=public.console_can_access('finance',false);$q$,
    $q$'custody_before',case when money then w.custody_before end,'custody_after',case when money then w.custody_after end,$q$];
begin
  for i in 1 .. cardinality(old) loop
    if length(src) - length(replace(src, old[i], '')) <> length(old[i]) then raise exception 'unexpected definition of earnings_admin_pickups (%)', i; end if;
    src := replace(src, old[i], new[i]);
  end loop;
  execute src;
end $migration$;
