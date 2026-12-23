-- pg_cron writes one row for every run and deletes none. Production starts about 11,900 runs a day (the telecom queue alone
-- every 15 seconds), so by 23 December 2026 the log held 139,389 rows and 104 MB: a third of the whole database, growing by
-- about 9 MB a day and copied into nothing useful.
--
-- job_log_cleanup keeps a week of good runs and a month of the others, and deletes at most p_rows a call, oldest first by
-- primary key, so a call stays short. The other temporary records already clean themselves: notifications (90 days), codes and
-- registration attempts (2 days), diagnostics (30 and 90 days) and the catalogue change log (nightly).
--
-- Nothing runs because of this file. The owner starts it, once:   select naturecare_private.job_log_cleanup_schedule();
-- and stops it with:   select cron.unschedule('naturecare-job-log-cleanup');
-- The deleted space is reused by new rows; the file itself shrinks only with   vacuum full cron.job_run_details   (seconds,
-- run once by hand after the first night, if wanted).
begin;
create or replace function naturecare_private.job_log_cleanup(p_rows integer default 20000) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer := 0;
begin
  if pg_catalog.to_regclass('cron.job_run_details') is null then return 0; end if;
  delete from cron.job_run_details d where d.runid in (
    select x.runid from cron.job_run_details x
    where x.start_time < now() - interval '7 days' and (x.status = 'succeeded' or x.start_time < now() - interval '30 days')
    order by x.runid limit greatest(coalesce(p_rows, 0), 0));
  get diagnostics n = row_count;
  return n;
end $$;

-- Ten short runs a night, 04:40 to 04:49 in Damascus (winter), after the catalogue's night work.
create or replace function naturecare_private.job_log_cleanup_schedule() returns void
language plpgsql security definer set search_path = '' as $$
begin
  if pg_catalog.to_regprocedure('cron.schedule(text,text,text)') is null then
    raise exception 'pg_cron is not available' using errcode = '55000';
  end if;
  perform cron.schedule('naturecare-job-log-cleanup', '40-49 1 * * *', 'select naturecare_private.job_log_cleanup()');
end $$;
revoke all on function naturecare_private.job_log_cleanup(integer), naturecare_private.job_log_cleanup_schedule() from public, anon, authenticated;
commit;
