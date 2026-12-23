-- The database's part of /api/health (netlify/health.mjs) and health.html: does it answer, are the scheduled jobs running,
-- are the connections running out, is the project in maintenance. Words only, so it can be asked without an account: an uptime
-- service has none. It reads one row of settings, the statistics view and the last rows of the job log by primary key, and
-- the site keeps its answer for 15 seconds, so it costs nothing to ask often.
-- An added read; rollback: drop function public.service_health().
begin;
create or replace function public.service_health() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  last timestamptz;
  scheduler text := 'unknown';
  used integer;
begin
  if pg_catalog.to_regclass('cron.job_run_details') is not null then
    -- The jobs that matter run every minute; pg_cron writes their rows in order.
    select max(x.start_time) into last from (select d.start_time from cron.job_run_details d order by d.runid desc limit 200) x;
    scheduler := case when last > now() - interval '15 minutes' then 'ok' else 'late' end;
  end if;
  select count(*) into used from pg_catalog.pg_stat_activity a where a.backend_type = 'client backend';
  return jsonb_build_object('ok', true,
    'maintenance', coalesce((select r.maintenance from owner_private.runtime_state r where r.id), false),
    'scheduler', scheduler,
    'connections', case when used >= 0.85 * pg_catalog.current_setting('max_connections')::integer then 'high' else 'ok' end);
end $$;
revoke all on function public.service_health() from public;
grant execute on function public.service_health() to anon, authenticated;
commit;
