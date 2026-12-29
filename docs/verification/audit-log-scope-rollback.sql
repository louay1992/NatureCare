-- The way back from supabase/migrations/20261231100000_audit_log_scope.sql: admin_audit asks as it did before.
set local lock_timeout = '800ms';

do $rollback$
declare src text := pg_get_functiondef('public.admin_audit(jsonb,integer,integer)'::regprocedure);
  old text[] := array[$q$scoped := naturecare_private.console_full_admin() is not true;$q$];
  new text[] := array[$q$scoped := naturecare_private.console_scoped();$q$];
begin
  for i in 1 .. cardinality(old) loop
    if length(src) - length(replace(src, old[i], '')) <> length(old[i]) then raise exception 'unexpected definition (%)', i; end if;
    src := replace(src, old[i], new[i]);
  end loop;
  execute src;
end $rollback$;
