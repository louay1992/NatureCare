-- Automatic diagnostics, separate from business transactions. Edge ingestion alone writes events.
create table naturecare_private.diagnostics_issues (
 id uuid primary key default gen_random_uuid(), fingerprint text not null unique,
 app text not null, environment text not null, error_type text not null, error_code text not null,
 operation text not null, severity text not null, state text not null default 'new' check(state in ('new','reviewing','fixing','resolved')),
 first_at timestamptz not null default now(), last_at timestamptz not null default now(), occurrences bigint not null default 0,
 fixed_build bigint, latest_build bigint not null default 0, latest_version text not null, latest_event uuid
);
create table naturecare_private.diagnostics_events (
 id uuid primary key, issue_id uuid not null references naturecare_private.diagnostics_issues on delete cascade,
 app text not null, installation uuid not null, actor uuid, received_at timestamptz not null default now(),
 occurred_at timestamptz not null, build bigint not null, payload jsonb not null check(octet_length(payload::text)<=20000)
);
create index diagnostics_events_issue on naturecare_private.diagnostics_events(issue_id,received_at desc);
create index diagnostics_events_retention on naturecare_private.diagnostics_events(received_at);
create index diagnostics_issues_last on naturecare_private.diagnostics_issues(last_at desc,id);
create table naturecare_private.diagnostics_access(user_id uuid primary key references auth.users on delete cascade, can_write boolean not null default false);
create table naturecare_private.diagnostics_history(id bigint generated always as identity primary key,issue_id uuid not null references naturecare_private.diagnostics_issues on delete cascade,actor uuid,at timestamptz not null default now(),old_state text,new_state text, fixed_build bigint);
create table naturecare_private.diagnostics_rate(key text primary key,window_at timestamptz not null,amount integer not null);
alter table naturecare_private.diagnostics_issues enable row level security;
alter table naturecare_private.diagnostics_events enable row level security;
alter table naturecare_private.diagnostics_access enable row level security;
alter table naturecare_private.diagnostics_history enable row level security;
alter table naturecare_private.diagnostics_rate enable row level security;
revoke all on naturecare_private.diagnostics_issues,naturecare_private.diagnostics_events,naturecare_private.diagnostics_access,naturecare_private.diagnostics_history,naturecare_private.diagnostics_rate from public,anon,authenticated;

create function public.diagnostics_permission(p_write boolean default false) returns boolean language sql stable security definer set search_path='' as $$
 select public.owner_has_strong_session() or (public.is_admin() and exists(select 1 from naturecare_private.diagnostics_access a where a.user_id=public.current_business_auth_id() and (not p_write or a.can_write)))
$$;
revoke all on function public.diagnostics_permission(boolean) from public,anon;
grant execute on function public.diagnostics_permission(boolean) to authenticated;

-- Service-only: p_actor and p_source must come from verified credentials / hashed edge IP, never the body.
create function public.diagnostics_ingest(p_event jsonb,p_actor uuid,p_source text) returns jsonb language plpgsql security definer set search_path='' as $$
declare i naturecare_private.diagnostics_issues; e uuid; fp text; n integer; bucket text; old text;
begin
 if octet_length(p_event::text)>20000 or p_event->>'schema'<>'1' or p_event->>'app' not in ('marketer','captain','console','owner','staff','diagnostics','server') then raise exception 'INVALID_DIAGNOSTIC';end if;
 e:=(p_event->>'event_id')::uuid;
 if exists(select 1 from naturecare_private.diagnostics_events where id=e) then return jsonb_build_object('accepted',true,'duplicate',true);end if;
 -- A global ceiling bounds anonymous abuse even when installation IDs or source IPs rotate.
 foreach bucket in array array['global', 'source:'||p_source, 'installation:'||(p_event->>'installation')] loop
  insert into naturecare_private.diagnostics_rate as r(key,window_at,amount) values(bucket,date_trunc('minute',clock_timestamp()),1)
  on conflict(key) do update set amount=case when r.window_at=date_trunc('minute',clock_timestamp()) then r.amount+1 else 1 end,window_at=date_trunc('minute',clock_timestamp()) returning amount into n;
  if n>(case when bucket='global' then 2000 when bucket like 'source:%' then 120 else 30 end) then return jsonb_build_object('accepted',false,'limited',true);end if;
 end loop;
 fp:=md5(concat_ws('|',p_event->>'app',p_event->>'environment',p_event->>'category',p_event->>'error_type',p_event->>'error_code',p_event->>'operation',split_part(p_event->>'stack',chr(10),1)));
 insert into naturecare_private.diagnostics_issues(fingerprint,app,environment,error_type,error_code,operation,severity,latest_build,latest_version)
 values(fp,p_event->>'app',p_event->>'environment',p_event->>'error_type',p_event->>'error_code',p_event->>'operation',p_event->>'severity',(p_event->>'build')::bigint,p_event->>'version') on conflict(fingerprint) do nothing;
 select * into i from naturecare_private.diagnostics_issues where fingerprint=fp for update;
 insert into naturecare_private.diagnostics_events(id,issue_id,app,installation,actor,occurred_at,build,payload)
 values(e,i.id,i.app,(p_event->>'installation')::uuid,p_actor,(p_event->>'occurred_at')::timestamptz,(p_event->>'build')::bigint,p_event) on conflict(id) do nothing;
 if not found then return jsonb_build_object('accepted',true,'duplicate',true);end if;
 old:=i.state;
 if i.state='resolved' and (p_event->>'build')::bigint>=i.fixed_build then
  i.state:='new';insert into naturecare_private.diagnostics_history(issue_id,old_state,new_state,fixed_build) values(i.id,old,'new',i.fixed_build);
 end if;
 update naturecare_private.diagnostics_issues set state=i.state,last_at=now(),occurrences=occurrences+1,
 severity=case when p_event->>'severity'='fatal' then 'fatal' else severity end,
 latest_build=greatest(latest_build,(p_event->>'build')::bigint),latest_version=case when (p_event->>'build')::bigint>=latest_build then p_event->>'version' else latest_version end,latest_event=e where id=i.id;
 return jsonb_build_object('accepted',true);
end $$;
revoke all on function public.diagnostics_ingest(jsonb,uuid,text) from public,anon,authenticated;
grant execute on function public.diagnostics_ingest(jsonb,uuid,text) to service_role;

create function public.diagnostics_directory(p_filters jsonb default '{}',p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
declare result jsonb;begin
 if not public.diagnostics_permission() then raise exception 'غير مسموح: يلزم تفويض التشخيص التقني من المالك';end if;
 if p_offset<0 or p_offset>100000 then raise exception 'INVALID_OFFSET';end if;
 with matches as (select i.* from naturecare_private.diagnostics_issues i where
 (nullif(p_filters->>'app','') is null or i.app=p_filters->>'app') and
 (nullif(p_filters->>'state','') is null or i.state=p_filters->>'state') and
 (nullif(p_filters->>'severity','') is null or i.severity=p_filters->>'severity') and
 (nullif(p_filters->>'environment','') is null or i.environment=p_filters->>'environment') and
 i.last_at>=now()-make_interval(days=>least(90,greatest(1,coalesce((p_filters->>'days')::integer,30)))) and
 (nullif(p_filters->>'search','') is null or lower(i.error_type||' '||i.error_code||' '||i.operation||' '||i.latest_version) like naturecare_private.like_pattern(lower(left(p_filters->>'search',120)))))
 select jsonb_build_object('total',(select count(*) from matches),'summary',jsonb_build_object('issues',(select count(*) from matches),'critical',(select count(*) from matches where severity='fatal' and state<>'resolved'),'new',(select count(*) from matches where state='new'),'events',(select coalesce(sum(occurrences),0) from matches)),
 'rows',coalesce((select jsonb_agg(x) from (select m.* from matches m order by last_at desc,id limit 30 offset p_offset)x),'[]'::jsonb),'at',now(),'can_write',public.diagnostics_permission(true)) into result;
 return result;
end $$;
create function public.diagnostics_details(p_issue uuid,p_offset integer default 0) returns jsonb language plpgsql stable security definer set search_path='' as $$
begin
 if not public.diagnostics_permission() then raise exception 'غير مسموح';end if;
 return jsonb_build_object('issue',(select to_jsonb(i) from naturecare_private.diagnostics_issues i where id=p_issue),
 'devices',(select count(distinct installation) from naturecare_private.diagnostics_events where issue_id=p_issue),'accounts',(select count(distinct actor) from naturecare_private.diagnostics_events where issue_id=p_issue),
 'events',coalesce((select jsonb_agg(x) from(select id,actor,received_at,occurred_at,payload from naturecare_private.diagnostics_events where issue_id=p_issue order by received_at desc,id limit 20 offset least(100000,greatest(0,p_offset)))x),'[]'::jsonb),
 'history',coalesce((select jsonb_agg(x) from(select actor,at,old_state,new_state,fixed_build from naturecare_private.diagnostics_history where issue_id=p_issue order by id desc limit 50)x),'[]'::jsonb));
end $$;
create function public.diagnostics_update(p_issue uuid,p_state text,p_fixed_build bigint default null) returns void language plpgsql security definer set search_path='' as $$
declare old text;begin
 if not public.diagnostics_permission(true) then raise exception 'غير مسموح';end if;
 if p_state not in ('new','reviewing','fixing','resolved') or (p_state='resolved' and (p_fixed_build is null or p_fixed_build<=0)) then raise exception 'حدد إصدار الإصلاح الصحيح';end if;
 select state into old from naturecare_private.diagnostics_issues where id=p_issue for update;if not found then raise exception 'المشكلة غير موجودة';end if;
 update naturecare_private.diagnostics_issues set state=p_state,fixed_build=case when p_state='resolved' then p_fixed_build else null end where id=p_issue;
 insert into naturecare_private.diagnostics_history(issue_id,actor,old_state,new_state,fixed_build) values(p_issue,public.current_business_auth_id(),old,p_state,p_fixed_build);
end $$;
create function public.diagnostics_grant(p_user uuid,p_write boolean default false,p_revoke boolean default false) returns void language plpgsql security definer set search_path='' as $$
begin perform owner_private.require_owner_mfa();
 if p_revoke then delete from naturecare_private.diagnostics_access where user_id=p_user;
 else insert into naturecare_private.diagnostics_access(user_id,can_write) values(p_user,p_write) on conflict(user_id) do update set can_write=p_write;end if;
end $$;
revoke all on function public.diagnostics_directory(jsonb,integer),public.diagnostics_details(uuid,integer),public.diagnostics_update(uuid,text,bigint),public.diagnostics_grant(uuid,boolean,boolean) from public,anon;
grant execute on function public.diagnostics_directory(jsonb,integer),public.diagnostics_details(uuid,integer),public.diagnostics_update(uuid,text,bigint),public.diagnostics_grant(uuid,boolean,boolean) to authenticated;
-- Retention is independently callable by the operations worker, no pg_cron extension required.
create function public.diagnostics_cleanup() returns void language plpgsql security definer set search_path='' as $$
begin
 delete from naturecare_private.diagnostics_events where received_at<now()-interval '30 days';
 delete from naturecare_private.diagnostics_issues where last_at<now()-interval '90 days';
 delete from naturecare_private.diagnostics_rate where window_at<now()-interval '1 day';
end $$;
revoke all on function public.diagnostics_cleanup() from public,anon,authenticated;
grant execute on function public.diagnostics_cleanup() to service_role;
