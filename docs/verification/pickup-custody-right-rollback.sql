-- The way back from supabase/migrations/20261231100500_pickup_custody_right.sql: both amounts for every reader of the list again.
set local lock_timeout = '800ms';

do $rollback$
declare src text := pg_get_functiondef('public.earnings_admin_pickups(uuid,uuid,text)'::regprocedure);
  old text[] := array[$q$ money boolean:=public.console_can_access('finance',false);$q$,
    $q$'custody_before',case when money then w.custody_before end,'custody_after',case when money then w.custody_after end,$q$];
  new text[] := array[$q$$q$,
    $q$'custody_before',w.custody_before,'custody_after',w.custody_after,$q$];
begin
  for i in 1 .. cardinality(old) loop
    if length(src) - length(replace(src, old[i], '')) <> length(old[i]) then raise exception 'unexpected definition (%)', i; end if;
    src := replace(src, old[i], new[i]);
  end loop;
  execute src;
end $rollback$;
