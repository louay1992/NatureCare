-- Rollback of 20261208160000_captain_monthly_incentives on the PREVIEW database only (hhlxiiflagorbnodmhed).
begin;
set local lock_timeout = '5s';
drop trigger if exists nc_incentive_order on public.orders;
do $rb$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where (n.nspname = 'public' and (p.proname like 'captain_incentive%' or p.proname like 'admin_incentive%'))
       or (n.nspname = 'naturecare_private' and (p.proname like 'incentive%' or p.proname in ('trg_incentive_order','trg_incentive_ledger_immutable')))
  loop execute 'drop function ' || f || ' cascade'; end loop;
end $rb$;
drop table if exists naturecare_private.captain_incentive_ledger, naturecare_private.captain_incentive_statements,
  naturecare_private.captain_incentive_celebrations, naturecare_private.captain_incentive_objections,
  naturecare_private.captain_incentive_reviews, naturecare_private.captain_incentive_setting_log,
  naturecare_private.captain_incentive_settings, naturecare_private.incentive_config cascade;
-- console_sections() as it was on the preview before the migration:
CREATE OR REPLACE FUNCTION naturecare_private.console_sections()
 RETURNS text[]
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $function$
   select array[
    'home','orders','catalogue','teams','coverage','stock','invoices','transfers','shipping','peer-stock',
    'finance','captain-requests','peer-cash','pickups','followups','decisions','rounds','versions','rewards','profitability',
    'goals','my-goals','points','investments','ad-funding','diagnostics','activity','settings','staff','training'
   ]
  $function$
;
delete from supabase_migrations.schema_migrations where version = '20261208160000';
commit;
