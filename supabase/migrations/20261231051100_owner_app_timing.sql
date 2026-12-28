-- Client-reported (untrusted) durations only. No URLs, user IDs, tokens, order data or device IDs.
-- Keep counters by reception minute and duration, separate from the owner's server measurements.
-- The migration runner owns the transaction and its lock timeout.

create table naturecare_private.app_timing_bins (
  bucket timestamptz not null,
  app text not null,
  platform text not null,
  version text not null,
  operation text not null,
  ms integer not null,
  samples integer not null,
  failures integer not null,
  last_at timestamptz not null,
  primary key(bucket,app,platform,version,operation,ms)
);
-- One short-lived, daily rotating rate key per account. No key is attached to the counters.
create table naturecare_private.app_timing_rate (
  rate_key bigint primary key,
  accepted_at timestamptz not null
);
create index app_timing_rate_cleanup on naturecare_private.app_timing_rate(accepted_at);
alter table naturecare_private.app_timing_bins enable row level security;
alter table naturecare_private.app_timing_rate enable row level security;
revoke all on naturecare_private.app_timing_bins,naturecare_private.app_timing_rate from public,anon,authenticated;

create function naturecare_private.collect_app_timings(p_app text,p_platform text,p_version text,p_samples jsonb)
returns boolean language plpgsql set search_path='' as $$
declare
  received timestamptz:=statement_timestamp();
  minute_at timestamptz:=date_trunc('minute',received);
  sample jsonb;
begin
  if p_app is null or p_platform is null or p_platform not in ('web','ios','android')
     or (p_app='console' and p_platform<>'web')
     or p_version is null or p_version !~ '^(unknown|[0-9]{1,3}[.][0-9]{1,3}[.][0-9]{1,4})$'
     or jsonb_typeof(p_samples) is distinct from 'array' then return false; end if;
  if jsonb_array_length(p_samples) not between 1 and 12 or octet_length(p_samples::text)>2048 then return false; end if;
  for sample in select value from jsonb_array_elements(p_samples) loop
    if jsonb_typeof(sample)<>'object' then return false; end if;
    if sample - array['operation','ms','failed'] <> '{}'::jsonb
       or coalesce(sample->>'operation','') not in ('open','catalogue','submit')
       or jsonb_typeof(sample->'ms') is distinct from 'number'
       or (sample->>'ms') !~ '^[0-9]{1,6}$'
       or jsonb_typeof(sample->'failed') is distinct from 'boolean' then return false; end if;
    if (sample->>'ms')::integer>120000 then return false; end if;
  end loop;
  if not exists(select 1 from auth.users where id=auth.uid() and coalesce(banned_until<=received,true))
    then return false; end if;

  -- Single atomic admission, including concurrent tabs. No per-request event or source IP is logged.
  insert into naturecare_private.app_timing_rate as previous(rate_key,accepted_at)
  values(hashtextextended(auth.uid()::text,floor(extract(epoch from received)/86400)::bigint),received)
  on conflict(rate_key) do update set accepted_at=excluded.accepted_at
    where previous.accepted_at<=received-interval '1 minute';
  if not found then return false; end if;

  insert into naturecare_private.app_timing_bins as b(bucket,app,platform,version,operation,ms,samples,failures,last_at)
  select minute_at,p_app,p_platform,p_version,operation,ms,count(*),count(*) filter(where failed),received
  from jsonb_to_recordset(p_samples) s(operation text,ms integer,failed boolean)
  group by operation,ms order by operation,ms
  on conflict(bucket,app,platform,version,operation,ms) do update
    set samples=b.samples+excluded.samples,failures=b.failures+excluded.failures,last_at=greatest(b.last_at,excluded.last_at);

  -- Bounded, indexed cleanup on accepted batches. No scheduled task or client poll.
  delete from naturecare_private.app_timing_bins where ctid in (
    select ctid from naturecare_private.app_timing_bins where bucket<minute_at-interval '24 hours'
    order by bucket limit 48 for update skip locked);
  delete from naturecare_private.app_timing_rate where ctid in (
    select ctid from naturecare_private.app_timing_rate where accepted_at<received-interval '5 minutes'
    order by accepted_at limit 8 for update skip locked);
  return true;
end $$;
revoke all on function naturecare_private.collect_app_timings(text,text,text,jsonb) from public,anon,authenticated;

create function public.record_app_timings(p_surface text,p_platform text,p_version text,p_samples jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
declare app text;
begin
  if public.current_business_auth_id() is null then return false; end if;
  if p_surface='sales' then
    if naturecare_private.supervisor_storefront_user() is not null then app:='supervisor';
    elsif naturecare_private.member_id() is not null then app:='marketer'; end if;
  elsif p_surface='captain' and public.my_captain_id() is not null then app:='captain';
  elsif p_surface='console' and public.my_access()->>'role' in ('full','staff') then app:='console';
  end if;
  return naturecare_private.collect_app_timings(app,p_platform,p_version,p_samples);
end $$;

-- Keep the store's existing customer_* boundary. The customer cannot supply a role or app.
create function public.customer_record_app_timings(p_platform text,p_version text,p_samples jsonb)
returns boolean language plpgsql security definer set search_path='' as $$
begin
  if naturecare_private.customer_actor() is null then return false; end if;
  return naturecare_private.collect_app_timings('customer',p_platform,p_version,p_samples);
end $$;

create function public.owner_app_timings() returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare
  checked timestamptz:=statement_timestamp();
  since_at timestamptz:=date_trunc('minute',checked)-interval '24 hours';
  results jsonb;
begin
  perform owner_private.require_owner_mfa();
  -- Weighted percentile across all matching observations, including repeats within a minute.
  with bins as (
    select app,platform,version,operation,ms,sum(samples) n,sum(failures) failed,max(last_at) last_at
    from naturecare_private.app_timing_bins where bucket>=since_at
    group by app,platform,version,operation,ms
  ), weighted as (
    select *,sum(n) over(partition by app,platform,version,operation order by ms) cumulative,
      sum(n) over(partition by app,platform,version,operation) total from bins
  ), report as (
    select app,platform,version,operation,sum(n) samples,sum(failed) failures,
      min(ms) filter(where cumulative*100>=total*95) "p95Ms",round(sum(ms*n)/sum(n)) "avgMs",max(last_at) "lastAt"
    from weighted group by app,platform,version,operation
    order by max(last_at) desc,app,platform,version,operation limit 120
  )
  select coalesce(jsonb_agg(r order by r."lastAt" desc,r.app,r.platform,r.version,r.operation),'[]'::jsonb)
    into results from report r;
  return jsonb_build_object('checkedAt',checked,'since',since_at,'rows',results);
end $$;

revoke all on function public.record_app_timings(text,text,text,jsonb),public.customer_record_app_timings(text,text,jsonb),
  public.owner_app_timings() from public,anon,authenticated;
grant execute on function public.record_app_timings(text,text,text,jsonb),public.customer_record_app_timings(text,text,jsonb),
  public.owner_app_timings() to authenticated;

notify pgrst, 'reload schema';
