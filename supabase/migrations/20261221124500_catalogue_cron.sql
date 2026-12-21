-- Change-only catalogue sync, the night jobs (catalogue-delta spec §5.8, §9.5; owner decision e of 19 December 2026:
-- jobs run at night, staggered, and are not enabled in production before the owner has reviewed the results).
--
-- Three jobs by default (the night in two sessions side by side, review finding night-perf-1: one session reconciles 400
-- audiences in about 28 minutes at 5,200 SKUs, over the owner's 25-minute budget), nothing in the day:
--   naturecare-catalogue-nightly    30 0 * * *  (03:30 Damascus)  call naturecare_private.catalogue_nightly(2)
--   naturecare-catalogue-nightly-1  31 0 * * *  (03:31 Damascus)  call naturecare_private.catalogue_reconcile(null, 1, 2)
--   naturecare-catalogue-prune      20 1 * * *  (04:20 Damascus)  select naturecare_private.catalogue_prune()
-- catalogue_jobs_schedule(N) runs the night in N sessions (jobs nightly-1 to nightly-(N-1)) on a bigger catalogue.
-- Recommended stagger for the other approved night jobs (other pull requests): the Plus sweep at 50 1 * * * and the
-- store backstop at 20 2 * * *.
--
-- THIS MIGRATION SCHEDULES NOTHING unless the database carries the owner's opt-in when it runs:
--   alter database postgres set naturecare.catalogue_jobs = 'on';   -- then apply this migration
-- Without it (the default, and the case on production and preview until the owner decides), the two functions below
-- are only created. After the review the owner (or the handoff, on the owner's word) schedules the jobs with
--   select naturecare_private.catalogue_jobs_schedule();      -- or catalogue_jobs_schedule(N) for N sessions
-- and can remove them at any time with
--   select naturecare_private.catalogue_jobs_unschedule();
-- Both are idempotent and touch no other job (unschedule removes every shard's job, whatever N was). Without the jobs the system stays correct: the ranks keep the last
-- snapshot (a product published in the day is still «new» at once, §20.2), and the change log grows until pruned.

create or replace function naturecare_private.catalogue_jobs_unschedule() returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare v integer := 0; j record;
begin
  if pg_catalog.to_regclass('cron.job') is null or pg_catalog.to_regprocedure('cron.unschedule(bigint)') is null then return 0; end if;
  -- The shards' jobs too (naturecare-catalogue-nightly-1 ...), whatever number was scheduled (review finding night-perf-4).
  for j in select c.jobid from cron.job c
    where c.jobname in ('naturecare-catalogue-nightly', 'naturecare-catalogue-prune') or c.jobname like 'naturecare-catalogue-nightly-%' loop
    perform cron.unschedule(j.jobid);
    v := v + 1;
  end loop;
  return v;
end $$;

-- The night runs in p_shards sessions side by side (review finding night-perf-1: one session reconciles 400 audiences
-- in about 28 minutes at 5,200 SKUs, over the owner's 25-minute budget; two take about 14). Session 0 is the nightly job
-- (the ranks, its shard, then the end of the night once the others are done); session i is its own job a minute later,
-- after the ranks, so that every shard reads the night's ranks. Shard 0 waits for them, started or not yet (within
-- naturecare.catalogue_shard_grace, 5 minutes), so a small fleet that ends shard 0 first reports no shard missing.
create or replace function naturecare_private.catalogue_jobs_schedule(p_shards integer default 2) returns integer
language plpgsql volatile security definer set search_path = '' as $$
begin
  if pg_catalog.to_regprocedure('cron.schedule(text,text,text)') is null then
    raise exception 'pg_cron is not available' using errcode = '55000';
  end if;
  if p_shards is null or p_shards < 1 or p_shards > 16 then raise exception 'shards: % (1 to 16)', p_shards; end if;
  perform naturecare_private.catalogue_jobs_unschedule();
  perform cron.schedule('naturecare-catalogue-nightly', '30 0 * * *',
    'call naturecare_private.catalogue_nightly(' || p_shards::text || ')');
  for i in 1 .. p_shards - 1 loop
    perform cron.schedule('naturecare-catalogue-nightly-' || i::text, '31 0 * * *',
      'call naturecare_private.catalogue_reconcile(null, ' || i::text || ', ' || p_shards::text || ')');
  end loop;
  perform cron.schedule('naturecare-catalogue-prune', '20 1 * * *', 'select naturecare_private.catalogue_prune()');
  return p_shards + 1;
end $$;

revoke all on function naturecare_private.catalogue_jobs_schedule(integer), naturecare_private.catalogue_jobs_unschedule()
  from public, anon, authenticated;

do $$
begin
  if pg_catalog.current_setting('naturecare.catalogue_jobs', true) = 'on'
    and pg_catalog.to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform naturecare_private.catalogue_jobs_schedule();
  end if;
end $$;
