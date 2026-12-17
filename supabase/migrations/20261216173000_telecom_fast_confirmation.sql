-- A committed reservation wakes the existing private worker. Only the durable
-- dispatch row can authorize a send. No client data is forwarded to pg_net.
set local lock_timeout='5s';
alter table naturecare_private.telecom_dispatch add column refresh_at timestamptz;

create function naturecare_private.telecom_wake() returns boolean
language plpgsql security definer set search_path='' as $$
declare endpoint text; worker_key text;
begin
 if to_regclass('vault.decrypted_secrets') is null or
    to_regprocedure('net.http_post(text,jsonb,jsonb,jsonb,integer)') is null then return false; end if;
 execute 'select decrypted_secret from vault.decrypted_secrets where name=$1' into strict endpoint using 'telecom_project_url';
 execute 'select decrypted_secret from vault.decrypted_secrets where name=$1' into strict worker_key using 'telecom_worker_secret';
 if coalesce(endpoint,'') !~ '^https://[a-z0-9]{20}[.]supabase[.]co$' or
    coalesce(worker_key,'') !~ '^[a-f0-9]{64}$' then return false; end if;
 -- pg_net only starts the HTTP request after commit. Cron recovers a missed wake.
 perform net.http_post(url:=endpoint||'/functions/v1/telecom-worker',
   headers:=jsonb_build_object('Content-Type','application/json','x-telecom-key',worker_key),
   body:='{}'::jsonb,timeout_milliseconds:=35000);
 return true;
exception when others then return false;
end $$;

create function naturecare_private.telecom_dispatch_inserted() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 perform naturecare_private.telecom_wake();
 return null;
end $$;
revoke all on function naturecare_private.telecom_wake(),naturecare_private.telecom_dispatch_inserted()
 from public,anon,authenticated,service_role;
create trigger telecom_dispatch_inserted after insert on naturecare_private.telecom_dispatch
 for each statement execute function naturecare_private.telecom_dispatch_inserted();

-- Persist the upstream order before the first status query, keeping the lease.
create function public.telecom_record_order(p_id uuid,p_lease uuid,p_order text) returns boolean
language plpgsql security definer set search_path='' as $$
declare pid uuid;
begin
 if p_order is null or p_order !~ '^[a-zA-Z0-9_.:/-]{1,120}$' then return false; end if;
 select t.provider_id into pid from naturecare_private.telecom_dispatch d
  join naturecare_private.telecom_transfers t using(id)
  where d.id=p_id and d.lease=p_lease and d.started_at is not null and d.next_at>clock_timestamp()
   and t.status='wait' and (t.provider_order_id is null or t.provider_order_id=p_order)
  for update of d,t;
 if not found then return false; end if;
 perform public.telecom_settle(p_id,pid,'wait',p_order,null);
 return true;
end $$;
revoke all on function public.telecom_record_order(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.telecom_record_order(uuid,uuid,text) to service_role;

-- Explicit refresh is scoped to an existing, already dispatched order owned by
-- the caller. Never take a lease away, never revive a closed job, coalesce taps.
create function public.telecom_refresh_status(p_request uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare a naturecare_private.staff_accounts:=naturecare_private.telecom_actor(); target uuid;
begin
 select d.id into target from naturecare_private.telecom_dispatch d
  join naturecare_private.telecom_transfers t using(id)
  where t.user_id=a.user_id and t.request_id=p_request and t.status='wait'
    and d.started_at is not null and d.next_at is not null and d.lease is null
    and (d.refresh_at is null or d.refresh_at<=clock_timestamp()-interval '5 seconds')
  for update of d skip locked;
 if found then
   update naturecare_private.telecom_dispatch set next_at=clock_timestamp(),refresh_at=clock_timestamp() where id=target;
   perform naturecare_private.telecom_wake();
 end if;
 return public.telecom_status(p_request);
end $$;
revoke all on function public.telecom_refresh_status(uuid) from public,anon,authenticated,service_role;
grant execute on function public.telecom_refresh_status(uuid) to authenticated;

-- Keep recovery quick while an order is recent, then slow down for sustained outages.
create or replace function public.telecom_complete(p_id uuid,p_lease uuid,p_event text,p_order text default null,p_ref text default null)
returns void language plpgsql security definer set search_path='' as $$
declare job naturecare_private.telecom_dispatch; t naturecare_private.telecom_transfers; finished boolean;
 reason text:=case p_event when 'reject_line' then 'line' when 'reject_amount' then 'amount'
   when 'reject_unavailable' then 'unavailable' when 'unsent' then 'unsent'
   when 'mismatch' then 'verification' end;
begin
 select * into strict job from naturecare_private.telecom_dispatch where id=p_id and lease=p_lease for update;
 select * into strict t from naturecare_private.telecom_transfers where id=p_id for update;
 if p_event in ('reject_line','reject_amount','reject_unavailable') then p_event:='reject'; end if;
 if p_event is null or p_event not in ('unsent','reject','accept','wait','uncertain','mismatch')
  or ((job.started_at is null) is distinct from (p_event='unsent'))
  or (p_event='accept' and p_order is null)
 then raise exception 'تعذّرت مطابقة الطلب'; end if;
 finished:=p_event in ('unsent','accept','reject');
 if p_event in ('unsent','accept','reject','wait') then
  perform public.telecom_settle(p_id,t.provider_id,case when p_event='unsent' then 'reject' else p_event end,p_order,p_ref);
 end if;
 update naturecare_private.telecom_dispatch set lease=null,last_event=p_event,issue=reason,
  next_at=case when not finished then clock_timestamp()+case
   when job.started_at>clock_timestamp()-interval '2 minutes' then interval '3 seconds'
   when job.started_at>clock_timestamp()-interval '15 minutes' then interval '15 seconds'
   when job.started_at>clock_timestamp()-interval '1 hour' then interval '60 seconds'
   else interval '15 minutes' end end
 where id=p_id;
end $$;
notify pgrst,'reload schema';
