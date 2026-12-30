-- admin_audit decides whose lines an account reads by the rule admin_audit_changes already has (20261231083000): every line for
-- a full administrator, the lines of its own sections for every other account. Rights, arguments and the answer's
-- form stay. Way back: docs/verification/audit-log-scope-rollback.sql.
set local lock_timeout = '800ms';

do $migration$
declare src text := pg_get_functiondef('public.admin_audit(jsonb,integer,integer)'::regprocedure);
  old text := 'scoped := naturecare_private.console_scoped();';
begin
  if length(src) - length(replace(src, old, '')) <> length(old) then raise exception 'unexpected definition of admin_audit'; end if;
  execute replace(src, old, 'scoped := naturecare_private.console_full_admin() is not true;');
end $migration$;
