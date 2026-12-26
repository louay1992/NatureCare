-- In a transaction after the compatible worker and migration are verified.
-- Pin the reviewed project and wallet with the same LOCAL keys as tsa-schedule.sql.
-- Never create a job, enable a disabled installation or change its wallet/limit.
do $$
declare expected text:=current_setting('naturecare.tsa_project_url',true);
 destination text:=current_setting('naturecare.tsa_wallet',true); actual text;
 job bigint; cadence text; target text;
begin
 if coalesce(expected,'') !~ '^https://[a-z0-9]{20}[.]supabase[.]co$' or
    coalesce(destination,'') !~ '^[A-Za-z0-9_-]{16,128}$' then raise exception 'missing explicit project and wallet'; end if;
 select decrypted_secret into strict actual from vault.decrypted_secrets where name='tsa_project_url';
 if actual is distinct from expected then raise exception 'unexpected project'; end if;
 if not exists(select from naturecare_private.tsa_settings where id and enabled and wallet=destination
    and gap_since is null and last_error is null and last_ok>now()-interval '3 minutes')
   or to_regprocedure('naturecare_private.tsa_direct_result(naturecare_private.tsa_settings,jsonb)') is null
   then raise exception 'check collector health and version'; end if;
 select jobid,schedule,command into strict job,cadence,target from cron.job
    where jobname='naturecare-tsa-incoming' and active and database=current_database();
 if cadence is distinct from '30 seconds' or target is distinct from 'select naturecare_private.tsa_tick()'
    then raise exception 'unexpected collector job'; end if;
 -- This wakes a local SQL gate only. tsa_take enforces the wallet cooldown.
 perform cron.alter_job(job,schedule:='2 seconds');
end $$;
-- To revert just the local gate, restore '30 seconds' on the same inspected job.
