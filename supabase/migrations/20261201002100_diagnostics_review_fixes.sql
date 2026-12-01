-- Diagnostics review fixes (2026-12-01).
-- 1. Anonymous ingestion can no longer fill the database: stored events are capped per issue per hour and per
--    anonymous hour, and new anonymous issues are capped per hour. Beyond a cap only the counters move.
-- 2. Server reports and signed-in staff have their own ceilings, so an anonymous flood cannot blind them.
-- 3. Only trusted events (verified actor or the service-side edge wrapper) reopen a resolved issue, escalate its
--    severity or move latest_build/latest_version. app='server' is accepted only from the edge wrapper.
-- 4. Server issues reopen when they recur after being resolved (the edge build number is a constant).
begin;

alter table naturecare_private.diagnostics_issues
  add column if not exists resolved_at timestamptz,
  add column if not exists latest_trusted boolean not null default false;

-- Existing resolved issues: the time of their last move to 'resolved'.
update naturecare_private.diagnostics_issues i set resolved_at=h.at
from (select issue_id,max(at) at from naturecare_private.diagnostics_history where new_state='resolved' group by issue_id) h
where h.issue_id=i.id and i.state='resolved' and i.resolved_at is null;
update naturecare_private.diagnostics_issues set resolved_at=last_at where state='resolved' and resolved_at is null;

-- One counter per key and window. Minute and hour windows use distinct key prefixes.
create or replace function naturecare_private.diagnostics_allow(p_key text,p_window text,p_limit integer) returns boolean
language plpgsql security definer set search_path='' as $$
declare w timestamptz:=date_trunc(p_window,clock_timestamp()); n integer;
begin
 insert into naturecare_private.diagnostics_rate as r(key,window_at,amount) values(p_key,w,1)
 on conflict(key) do update set amount=case when r.window_at=w then r.amount+1 else 1 end,window_at=w
 returning amount into n;
 return n<=p_limit;
end $$;
revoke all on function naturecare_private.diagnostics_allow(text,text,integer) from public,anon,authenticated;

-- Service-only: p_actor and p_source come from verified credentials / the keyed edge source hash, never the body.
create or replace function public.diagnostics_ingest(p_event jsonb,p_actor uuid,p_source text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 i naturecare_private.diagnostics_issues; e uuid; fp text; old text; b bigint;
 server boolean:=coalesce(p_source,'') like 'edge:%';
 trusted boolean:=p_actor is not null or coalesce(p_source,'') like 'edge:%';
 klass text:=case when coalesce(p_source,'') like 'edge:%' then 'server' when p_actor is not null then 'staff' else 'anonymous' end;
 store boolean:=true;
begin
 if octet_length(p_event::text)>20000 or p_event->>'schema'<>'1'
    or coalesce(p_event->>'app','') not in ('marketer','captain','console','owner','staff','diagnostics','server') then
  raise exception 'INVALID_DIAGNOSTIC';
 end if;
 -- The server identity belongs to the service-side edge wrapper only.
 if (p_event->>'app'='server') <> server then raise exception 'INVALID_DIAGNOSTIC'; end if;
 e:=(p_event->>'event_id')::uuid; b:=(p_event->>'build')::bigint;
 if exists(select 1 from naturecare_private.diagnostics_events where id=e) then
  return jsonb_build_object('accepted',true,'duplicate',true);
 end if;

 -- Per-minute ceilings, one family per class so anonymous traffic never consumes the others.
 if klass='server' then
  if not naturecare_private.diagnostics_allow('m:server','minute',1200)
     or not naturecare_private.diagnostics_allow('m:'||p_source,'minute',300) then
   return jsonb_build_object('accepted',false,'limited',true);
  end if;
 elsif klass='staff' then
  if not naturecare_private.diagnostics_allow('m:staff','minute',1500)
     or not naturecare_private.diagnostics_allow('m:actor:'||p_actor,'minute',30)
     or not naturecare_private.diagnostics_allow('m:installation:'||(p_event->>'installation'),'minute',30) then
   return jsonb_build_object('accepted',false,'limited',true);
  end if;
 else
  if not naturecare_private.diagnostics_allow('m:anonymous','minute',600)
     or not naturecare_private.diagnostics_allow('m:source:'||coalesce(p_source,'unknown'),'minute',60)
     or not naturecare_private.diagnostics_allow('m:installation:'||(p_event->>'installation'),'minute',30) then
   return jsonb_build_object('accepted',false,'limited',true);
  end if;
 end if;

 fp:=md5(concat_ws('|',p_event->>'app',p_event->>'environment',p_event->>'category',p_event->>'error_type',
   p_event->>'error_code',p_event->>'operation',split_part(p_event->>'stack',chr(10),1)));

 -- New issues are capped per hour for untrusted and staff sources (server fingerprints are a closed set).
 if not exists(select 1 from naturecare_private.diagnostics_issues where fingerprint=fp) then
  if klass='anonymous' and not naturecare_private.diagnostics_allow('h:new:anonymous','hour',30) then
   return jsonb_build_object('accepted',false,'limited',true);
  elsif klass='staff' and not naturecare_private.diagnostics_allow('h:new:staff','hour',200) then
   return jsonb_build_object('accepted',false,'limited',true);
  end if;
  insert into naturecare_private.diagnostics_issues(fingerprint,app,environment,error_type,error_code,operation,severity,latest_build,latest_version,latest_trusted)
  values(fp,p_event->>'app',p_event->>'environment',p_event->>'error_type',p_event->>'error_code',p_event->>'operation',
    p_event->>'severity',b,p_event->>'version',trusted)
  on conflict(fingerprint) do nothing;
 end if;
 select * into i from naturecare_private.diagnostics_issues where fingerprint=fp for update;

 -- Stored events are sampled: at most 50 per issue per hour, and at most 600 anonymous events per hour overall.
 if not naturecare_private.diagnostics_allow('h:issue:'||i.id,'hour',50) then
  store:=false;
 elsif klass='anonymous' and not naturecare_private.diagnostics_allow('h:stored:anonymous','hour',600) then
  store:=false;
 end if;
 if store then
  insert into naturecare_private.diagnostics_events(id,issue_id,app,installation,actor,occurred_at,build,payload)
  values(e,i.id,i.app,(p_event->>'installation')::uuid,p_actor,(p_event->>'occurred_at')::timestamptz,b,p_event)
  on conflict(id) do nothing;
  if not found then return jsonb_build_object('accepted',true,'duplicate',true); end if;
 end if;

 old:=i.state;
 if i.state='resolved' and trusted and (
      (i.app='server' and now()>coalesce(i.resolved_at,'-infinity'::timestamptz))
   or (i.app<>'server' and b>=i.fixed_build)) then
  i.state:='new';
  insert into naturecare_private.diagnostics_history(issue_id,old_state,new_state,fixed_build) values(i.id,old,'new',i.fixed_build);
 end if;

 update naturecare_private.diagnostics_issues set
  state=i.state,
  resolved_at=case when i.state='resolved' then resolved_at else null end,
  last_at=now(), occurrences=occurrences+1,
  severity=case when trusted and p_event->>'severity'='fatal' then 'fatal' else severity end,
  latest_build=case when trusted and (not latest_trusted or b>=latest_build) then b else latest_build end,
  latest_version=case when trusted and (not latest_trusted or b>=latest_build) then p_event->>'version' else latest_version end,
  latest_trusted=latest_trusted or trusted,
  latest_event=case when store then e else latest_event end
 where id=i.id;
 return jsonb_build_object('accepted',true)||case when store then '{}'::jsonb else jsonb_build_object('sampled',true) end;
end $$;
revoke all on function public.diagnostics_ingest(jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.diagnostics_ingest(jsonb,uuid,text) to service_role;

-- Resolution time is recorded so server issues can reopen on recurrence.
create or replace function public.diagnostics_update(p_issue uuid,p_state text,p_fixed_build bigint default null) returns void
language plpgsql security definer set search_path='' as $$
declare old text;begin
 if not public.diagnostics_permission(true) then raise exception 'غير مسموح';end if;
 if p_state not in ('new','reviewing','fixing','resolved') or (p_state='resolved' and (p_fixed_build is null or p_fixed_build<=0)) then raise exception 'حدد إصدار الإصلاح الصحيح';end if;
 select state into old from naturecare_private.diagnostics_issues where id=p_issue for update;if not found then raise exception 'المشكلة غير موجودة';end if;
 update naturecare_private.diagnostics_issues set state=p_state,
  fixed_build=case when p_state='resolved' then p_fixed_build else null end,
  resolved_at=case when p_state='resolved' then now() else null end
 where id=p_issue;
 insert into naturecare_private.diagnostics_history(issue_id,actor,old_state,new_state,fixed_build) values(p_issue,public.current_business_auth_id(),old,p_state,p_fixed_build);
end $$;
revoke all on function public.diagnostics_update(uuid,text,bigint) from public,anon;
grant execute on function public.diagnostics_update(uuid,text,bigint) to authenticated;

commit;
