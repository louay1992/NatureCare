-- Passive owner snapshot. Never execute jobs, probe providers or return their payloads.
-- The migration runner owns the transaction and its lock timeout.

-- Only interpret the schedules used here. Calendar slots are in the scheduler's timezone.
-- Wait a complete minute before declaring a missed slot. Seconds schedules have no
-- persisted anchor in pg_cron, so judge only gaps and leave the forecast unknown.
create function owner_private.health_schedule(expr text, checked timestamptz, last_start timestamptz)
returns table(next_run timestamptz, late boolean)
language plpgsql stable set search_path='' as $$
declare
  parts text[];
  lo int:=0;
  hi int:=59;
  step int:=1;
  hr int;
  zone text:=coalesce(nullif(current_setting('cron.timezone',true),''),'GMT');
  due timestamptz;
begin
  parts:=regexp_match(expr,'^([1-9]|[1-5][0-9]) seconds?$');
  if parts is not null then
    late:=last_start < checked - make_interval(secs=>2*parts[1]::int);
    return next; return;
  end if;
  parts:=regexp_match(expr,'^([*]|[*]/[1-9][0-9]?|[0-9]{1,2}(-[0-9]{1,2})?) ([*]|[0-9]{1,2}) [*] [*] [*]$');
  if parts is null then return next; return; end if;
  hr:=nullif(parts[3],'*')::int;
  if parts[1] like '*/%' then step:=substr(parts[1],3)::int;
  elsif parts[1]<>'*' then
    lo:=split_part(parts[1],'-',1)::int;
    hi:=coalesce(nullif(split_part(parts[1],'-',2),'')::int,lo);
  end if;
  if lo>hi or hi>59 or hr>23 or step>59 then return next; return; end if;
  -- Three adjacent days for a fixed hour, or three adjacent hours for an hourly rule.
  with slots as (
    select (case when hr is null then date_trunc('hour',checked at time zone zone)+d*interval '1 hour'
                 else date_trunc('day',checked at time zone zone)+d*interval '1 day'+hr*interval '1 hour'
            end + m*interval '1 minute') at time zone zone as ts
    from generate_series(-1,1) d cross join generate_series(lo,hi,step) m
  )
  select min(ts) filter(where ts>checked), max(ts) filter(where ts<=checked-interval '1 minute')
    into next_run,due from slots;
  late:=last_start<due;
  return next;
end $$;
revoke all on function owner_private.health_schedule(text,timestamptz,timestamptz)
  from public,anon,authenticated,service_role;

create function public.owner_system_health() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  checked timestamptz:=statement_timestamp();
  recent timestamptz:=checked-interval '24 hours';
  database_info jsonb;
  slow jsonb;
  jobs jsonb;
  services jsonb;
  diagnostics jsonb;
  truncated_events boolean;
  truncated_runs boolean;
begin
  perform owner_private.require_owner_mfa();

  select jsonb_build_object(
    'connections',count(*),'maxConnections',current_setting('max_connections')::int,
    'active',count(*) filter(where state='active'),
    'waiting',count(*) filter(where state='active' and wait_event_type is not null and wait_event_type<>'Client'),
    'blocked',count(*) filter(where wait_event_type='Lock'),
    'sizeBytes',pg_database_size(current_database()))
  into database_info from pg_catalog.pg_stat_activity where backend_type='client backend';

  -- Optional hosted extensions are absent in local/test databases. A missing source
  -- is distinct from a working source with no observations. Never read SQL text.
  if to_regclass('extensions.pg_stat_statements') is not null then
    begin
      select coalesce(jsonb_agg(jsonb_build_object('id',s.queryid::text,'calls',s.calls,
        'meanMs',round(s.mean_exec_time::numeric,2),'maxMs',round(s.max_exec_time::numeric,2))
        order by s.mean_exec_time desc),'[]'::jsonb)
      into slow from (
        select queryid,sum(calls) as calls,sum(mean_exec_time*calls)/sum(calls) as mean_exec_time,
          max(max_exec_time) as max_exec_time from extensions.pg_stat_statements
        where dbid=(select oid from pg_catalog.pg_database where datname=current_database())
          and queryid is not null and calls>0
        group by queryid order by mean_exec_time desc limit 8
      ) s;
    exception when insufficient_privilege or undefined_table or undefined_column or object_not_in_prerequisite_state then
      slow:=null;
    end;
  end if;

  if to_regclass('cron.job') is not null and to_regclass('cron.job_run_details') is not null then
    begin
      -- One backwards PK scan shared between jobs. Classify the last failure by a
      -- closed vocabulary. Neither free text nor the cron command leaves Postgres.
      with sample as materialized (
        select runid,jobid,status,start_time,end_time from cron.job_run_details
        order by runid desc limit 25001
      ), runs as materialized (
        select * from sample order by runid desc limit 25000
      ), history as (
        select jobid,max(runid) as latest,
          max(runid) filter(where status='failed') as failure_id,
          max(runid) filter(where status='succeeded') as success_id,
          max(coalesce(end_time,start_time)) filter(where status='succeeded') as success_at,
          max(coalesce(end_time,start_time)) filter(where status='failed') as failure_at
        from runs group by jobid
      ), streak as (
        select r.jobid,count(*) as failures from runs r join history h using(jobid)
        where r.status='failed' and (h.success_id is null or r.runid>h.success_id)
        group by r.jobid
      )
      select coalesce(jsonb_agg(jsonb_build_object(
        'id',j.jobid::text,'name',case when j.jobname ~ '^naturecare-[a-z0-9-]{1,64}$' then j.jobname::text else 'job-'||j.jobid end,
        'schedule',case when j.schedule ~ '^[0-9*/ ,.-]{1,60}$|^[0-9]{1,2} seconds?$' then j.schedule end,
        'enabled',j.active,'lastRun',r.start_time,'lastSuccess',h.success_at,'lastFailure',h.failure_at,
        'lastStatus',case when r.status in ('succeeded','failed','starting','running','connecting','sending') then r.status end,
        'durationMs',case when r.end_time>=r.start_time then round(extract(epoch from r.end_time-r.start_time)*1000) end,
        'consecutiveFailures',case when h.latest is not null then coalesce(streak.failures,0) end,
        'errorCode',case when h.failure_id is null then null
          when f.return_message ilike '%timeout%' then 'timeout'
          when f.return_message ilike '%deadlock%' then 'deadlock'
          when f.return_message ilike '%permission denied%' then 'permission'
          when f.return_message ilike '%connection%' then 'connection' else 'failed' end,
        'late',plan.late,'nextRun',plan.next_run) order by j.jobid),'[]'::jsonb),
        (select count(*)>25000 from sample)
      into jobs,truncated_runs
      from cron.job j
      left join history h using(jobid)
      left join streak using(jobid)
      left join runs r on r.runid=h.latest
      left join cron.job_run_details f on f.runid=h.failure_id
      left join lateral owner_private.health_schedule(case when j.active then j.schedule end,checked,r.start_time) plan on true
      where j.database=current_database();
    exception when insufficient_privilege or undefined_table or undefined_column or invalid_parameter_value then
      jobs:=null;
    end;
  end if;

  -- Status is evidence from the existing workflows, never a new live probe. In
  -- particular, a pending payment or an unverified code is not a provider error.
  with funds as (
    select count(*) as configured,max(f.checked_at) as last_ok,
      max(f.attempted_at) filter(where not f.valid) as last_error,
      bool_and(f.valid and coalesce(f.checked_at>checked-interval '2 minutes',false)) as fresh
    from naturecare_private.telecom_connectors c
      left join naturecare_private.telecom_funds f on f.provider_id=c.provider_id where c.live
  ), transfers as (
    select count(*) as pending,min(created_at) as oldest
    from naturecare_private.telecom_transfers where status='wait'
  ), intents as (
    select count(*) as pending,min(created_at) as oldest
    from naturecare_private.tsa_intents where status='pending'
  ), delivery as (
    select coalesce((select provider<>'fixed' from naturecare_private.otp_settings where id),false) as live
  ), codes as (
    select max(verified_at) as last_ok,
      count(*) filter(where verified_at is null and expires_at>checked) as pending,
      min(created_at) filter(where verified_at is null and expires_at>checked) as oldest
    from naturecare_private.otp_challenges
    where (select live from delivery) and test_window is null and created_at>=recent
  ), push_due as (
    select count(*) as pending,min(due_at) as oldest
    from naturecare_private.customer_push_outbox
    where sent_at is null and dropped is null and due_at<=checked
  ), push_recent as (
    select max(sent_at) as last_ok,count(*) filter(where dropped='failed') as failures
    from naturecare_private.customer_push_outbox where created_at>=recent
  ), push_errors as (
    select max(at) as last_error,count(*) as failures from naturecare_private.customer_push_errors where at>=recent
  ), ai_due as (
    select count(*) as pending,min(reserved_at) as oldest,
      bool_or(state='unknown' or expires_at<=checked) as needs_review
    from naturecare_private.nature_ai_operations
    where environment='lab' and provider='openai' and state in ('reserved','dispatched','unknown')
  ), ai_attempts as (
    -- Simulation, revoked access and an uncertain dispatch are not failed probes.
    select state,finished_at,
      state='expired' or (state='released' and result_code<>'access_changed') as failed
    from naturecare_private.nature_ai_operations
    where environment='lab' and provider='openai'
      and budget_day>=(recent at time zone 'Asia/Damascus')::date and reserved_at>=recent
  ), ai_recent as (
    select max(finished_at) filter(where state='succeeded') as last_ok,
      max(finished_at) filter(where failed) as last_error,count(*) filter(where failed) as failures
    from ai_attempts
  ), signals(seq,id,state,last_ok,last_error,pending,oldest,failures) as (
    select 1,'telecom',case when configured=0 then 'unknown' when fresh then 'ok' else 'warn' end,
      last_ok,last_error,pending,oldest,null::bigint from funds cross join transfers
    union all
    select 2,'tsa',case when not coalesce((select enabled from naturecare_private.tsa_settings where id),false)
      then 'unknown' when naturecare_private.tsa_enabled() then 'ok' else 'warn' end,
      (select last_ok from naturecare_private.tsa_settings where id),null,pending,oldest,null from intents
    union all
    select 3,'otp',case when last_ok is not null then 'ok' else 'unknown' end,
      last_ok,null,case when live then pending end,oldest,null from codes cross join delivery
    union all
    select 4,'push',case when not coalesce((select enabled from naturecare_private.customer_push_settings),false)
      then 'unknown' when e.failures+p.failures>0 then 'warn'
      when last_ok is not null then 'ok' else 'unknown' end,
      last_ok,last_error,pending,oldest,e.failures+p.failures
    from push_due cross join push_recent p cross join push_errors e
    union all
    select 5,'ai',case when needs_review or failures>0 then 'warn'
      when last_ok is not null then 'ok' else 'unknown' end,
      last_ok,last_error,pending,oldest,failures
    from ai_due cross join ai_recent
  )
  select jsonb_agg(jsonb_build_object('id',id,'state',state,'lastOk',last_ok,'lastError',last_error,
    'pending',pending,'oldestPendingAt',oldest,'failures',failures) order by seq)
  into services from signals;

  -- Treat even normalized diagnostic fields as untrusted. Never return identifiers,
  -- fingerprints, messages, traces or free-form versions/platforms.
  with sample as materialized (
    select issue_id,app,received_at,payload from naturecare_private.diagnostics_events
    where received_at>=recent order by received_at desc limit 5001
  ), safe as (
    select case when e.app in ('marketer','owner','staff','captain','console','diagnostics','server')
                then e.app else 'unknown' end as app,
      case when e.payload->>'version' ~ '^[0-9]{1,4}[.][0-9]{1,4}[.][0-9]{1,4}$'
           then e.payload->>'version' else 'unknown' end as version,
      case when e.payload->>'platform' in ('android','ios','web','server','edge','windows','macos','linux')
           then e.payload->>'platform' else 'unknown' end as platform,
      e.payload->>'severity'='fatal' as fatal,e.received_at
    from (select * from sample order by received_at desc limit 5000) e
    join naturecare_private.diagnostics_issues i on i.id=e.issue_id where i.environment='production'
  ), groups as (
    select app,version,platform,count(*) as errors,count(*) filter(where fatal) as fatal,max(received_at) as last_at
    from safe group by app,version,platform
  )
  select coalesce(jsonb_agg(jsonb_build_object('app',app,'version',version,'platform',platform,
    'errors',errors,'fatal',fatal,'lastAt',last_at) order by fatal desc,errors desc,last_at desc),'[]'::jsonb),
    (select count(*)>5000 from sample) or (select count(*)>40 from groups)
  into diagnostics,truncated_events
  from (select * from groups order by fatal desc,errors desc,last_at desc limit 40) top_groups;

  return jsonb_build_object('checkedAt',checked,'database',database_info||jsonb_build_object('slowQueries',slow),
    'jobs',jobs,'jobsTruncated',truncated_runs,'services',services,
    'diagnostics',diagnostics,'diagnosticsTruncated',truncated_events);
end $$;
revoke all on function public.owner_system_health() from public,anon,authenticated,service_role;
grant execute on function public.owner_system_health() to authenticated;

notify pgrst, 'reload schema';
