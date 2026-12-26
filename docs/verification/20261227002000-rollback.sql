-- Rollback of 20261227002000_team_pricing_library.sql. Run only on the owner's decision, through the normal md5-guarded path, newest
-- migration first (20261227003000, 002000, 001000, 000000). Tested by tests/pricing-showcase-rollback.test.cjs.
-- The team library stays exactly as the installed apps know it; only the versions, the last use and the last applied rates leave.
begin;
set local lock_timeout = '5s';

drop trigger supervisor_template_version on naturecare_private.supervisor_pricing_templates;

drop function naturecare_private.supervisor_template_version();
drop function naturecare_private.supervisor_library(uuid);
drop function naturecare_private.supervisor_template_write(uuid,jsonb,uuid,jsonb);
drop function naturecare_private.supervisor_rate_limits(jsonb,jsonb);
drop function naturecare_private.supervisor_settled_rule(jsonb,jsonb);
drop function naturecare_private.supervisor_write_rates(uuid,jsonb,jsonb);
drop function public.supervisor_pricing_desk(uuid);
drop function public.supervisor_pricing_template(uuid,jsonb);
drop function public.supervisor_apply_rates(uuid,jsonb);
drop table naturecare_private.supervisor_applied_rates;
alter table naturecare_private.supervisor_pricing_templates drop column version, drop column created_at, drop column updated_at, drop column last_used_at;
do $$ begin
  if to_regclass('supabase_migrations.schema_migrations') is not null then
    delete from supabase_migrations.schema_migrations where version = '20261227002000';
  end if;
end $$;
notify pgrst, 'reload schema';
commit;
