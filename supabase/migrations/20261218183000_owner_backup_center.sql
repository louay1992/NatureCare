begin;
set local lock_timeout='5s';

-- Only the existing serialized workers can claim a timed run. Never give a browser B2 credentials.
alter table owner_private.backup_jobs
  drop constraint backup_jobs_action_check, drop constraint backup_jobs_status_check,
  add constraint backup_jobs_action_check check(action in ('catalog','create','download','restore','cleanup','verify','schedule')),
  add constraint backup_jobs_status_check check(status in ('queued','running','succeeded','failed','recovery_required','cancelled')),
  add column origin text not null default 'owner' check(origin in ('owner','schedule','workflow','deployment'));
create index backup_job_history on owner_private.backup_jobs(created_at desc,id desc);
create index backup_file_history on owner_private.backup_catalog(created_at desc,object_key desc);
create table owner_private.backup_plan(
  id boolean primary key default true check(id),
  every_hours integer not null default 24 check(every_hours in (6,12,24)),
  at_minute integer not null default 300 check(at_minute between 0 and 1439),
  paused_until timestamptz, next_due timestamptz not null,
  worker_ready boolean not null default false,
  revision integer not null default 0
);
alter table owner_private.backup_plan enable row level security;
revoke all on owner_private.backup_plan from public,anon,authenticated;

create function owner_private.next_backup(t timestamptz,h integer,m integer)
returns timestamptz language sql stable set search_path='' as $$
  select min(slot at time zone 'Asia/Damascus')
  from generate_series((t at time zone 'Asia/Damascus')::date + make_interval(mins=>m % (60*h)),
    (t at time zone 'Asia/Damascus')::date + interval '2 days',make_interval(hours=>h)) slots(slot)
  where (slot at time zone 'Asia/Damascus') > t
$$;
revoke all on function owner_private.next_backup(timestamptz,integer,integer) from public,anon,authenticated;
-- Pick up today's missed run if nothing was verified since the last 05:00 slot.
insert into owner_private.backup_plan(next_due)
select owner_private.next_backup(coalesce(max(created_at),now()-interval '24 hours'),24,300)
from owner_private.backup_catalog where verified;

create function owner_private.begin_backup_run(p_origin text) returns uuid
language plpgsql set search_path='' as $$
declare plan owner_private.backup_plan; op uuid;
begin
  if p_origin is null or p_origin not in ('schedule','workflow','deployment') then raise exception 'invalid origin'; end if;
  perform pg_advisory_xact_lock(hashtextextended('owner-backup-queue',0));
  select * into strict plan from owner_private.backup_plan where id for update;
  if p_origin='schedule' and (plan.next_due>now() or plan.paused_until>now()) then return null; end if;
  if exists(select from owner_private.runtime_state where maintenance)
    or exists(select from owner_private.backup_jobs where action in ('create','restore') and status in ('queued','running','recovery_required'))
    then return null; end if;
  insert into owner_private.backup_jobs(action,origin,status,stage,started_at,heartbeat_at)
    values('create',p_origin,'running','exporting',now(),now()) returning id into op;
  if p_origin='schedule' then
    update owner_private.backup_plan set next_due=owner_private.next_backup(now(),every_hours,at_minute) where id;
  end if;
  return op;
end $$;
revoke all on function owner_private.begin_backup_run(text) from public,anon,authenticated;

create function public.owner_backup_control(p_action text, p_key text default null,
  p_revision integer default null,p_hours integer default null,p_minute integer default null,p_pause integer default 0)
returns jsonb language plpgsql security definer set search_path='' as $$
declare op uuid; plan owner_private.backup_plan; was owner_private.backup_plan; until_at timestamptz;
begin
  perform owner_private.require_owner_mfa();
  perform pg_advisory_xact_lock(hashtextextended('owner-backup-queue',0));
  if p_action='cancel' then
    update owner_private.backup_jobs set status='cancelled',stage='cancelled',finished_at=now(),
      encrypted_identity=null,transport_key_id=null
      where id=p_key::uuid and actor_id=auth.uid() and status='queued' and not storage_dirty returning id into op;
    if not found then raise exception 'لا يمكن إلغاء هذا الطلب. حدّث السجل.'; end if;
    return jsonb_build_object('id',op,'status','cancelled');
  end if;
  if not (select worker_ready from owner_private.backup_plan where id) then
    raise exception 'بانتظار اتصال منفّذ النسخ المحدّث';
  end if;
  if p_action='previous' then
    if not exists(select from owner_private.backup_catalog where object_key=p_key and not verified
       and metadata->>'present'='false' and (metadata->>'previous_count')::int>0 and sha256 ~ '^[0-9a-f]{64}$')
      then raise exception 'الإصدار السابق غير متاح'; end if;
    select id into op from owner_private.backup_jobs where action='download' and object_key=p_key and status in ('queued','running');
    if found then return jsonb_build_object('id',op,'existing',true); end if;
  elsif p_action='verify' then
    if not exists(select from owner_private.backup_catalog where object_key=p_key and verified and sha256 ~ '^[0-9a-f]{64}$')
      then raise exception 'اختر نسخة موثقة'; end if;
    select id into op from owner_private.backup_jobs where action='verify' and object_key=p_key and status in ('queued','running');
    if found then return jsonb_build_object('id',op,'existing',true); end if;
  end if;
  if (select count(*) from owner_private.backup_jobs where actor_id=auth.uid() and created_at>now()-interval '1 minute')>=5
    then raise exception 'انتظر دقيقة قبل إرسال طلب جديد'; end if;
  if p_action='previous' then
    insert into owner_private.backup_jobs(actor_id,action,object_key,result)
      values(auth.uid(),'download',p_key,'{"previous":true}') returning id into op;
  elsif p_action='verify' then
    insert into owner_private.backup_jobs(actor_id,action,object_key) values(auth.uid(),'verify',p_key) returning id into op;
  elsif p_action='schedule' then
    select * into strict was from owner_private.backup_plan where id for update;
    if p_revision is distinct from was.revision then raise exception 'تغيّر الجدول. حدّث الصفحة.'; end if;
    if p_pause is null or p_pause not in (0,1,6,24) or p_hours is null or p_hours not in (6,12,24)
      or p_minute is null or p_minute not between 0 and 1439 or mod(p_minute,5)<>0 then raise exception 'موعد غير صالح'; end if;
    until_at:=case when p_pause>0 then now()+make_interval(hours=>p_pause) end;
    update owner_private.backup_plan set every_hours=p_hours,at_minute=p_minute,revision=revision+1,paused_until=until_at,
      next_due=case when p_pause>0 then greatest(until_at,owner_private.next_backup(now(),p_hours,p_minute))
        when was.paused_until>now() then now()
        when was.at_minute=p_minute and was.every_hours=p_hours then was.next_due
        else owner_private.next_backup(now(),p_hours,p_minute) end where id returning * into plan;
    insert into owner_private.backup_jobs(actor_id,action,status,stage,started_at,finished_at,result)
      values(auth.uid(),'schedule','succeeded','done',now(),now(),jsonb_build_object('before',to_jsonb(was),'after',to_jsonb(plan))) returning id into op;
  else raise exception 'عملية غير صالحة'; end if;
  return jsonb_build_object('id',op);
end $$;
revoke all on function public.owner_backup_control(text,text,integer,integer,integer,integer) from public,anon;
grant execute on function public.owner_backup_control(text,text,integer,integer,integer,integer) to authenticated;

-- One snapshot for global totals and filtered pages. Return an explicit allow-list, never raw job payloads.
create function public.owner_backup_dashboard(p_tab text default 'files',p_page integer default 0,
  p_filter text default '',p_query text default '',p_file text default null)
returns jsonb language plpgsql stable security definer set search_path='' as $$
declare strong boolean; payload jsonb; q text:=left(lower(btrim(coalesce(p_query,''))),100);
  page_no integer:=greatest(0,least(p_page,100000)); page_size constant integer:=20;
begin
  if not public.is_subscription_owner() then raise exception 'غير مسموح'; end if;
  strong:=public.owner_has_strong_session();
  with catalog as (
    select object_key,created_at,size_bytes,verified,sha256,last_seen_at,
      metadata->'previous_count' as previous_count,metadata->'previous_bytes' as previous_bytes,
      metadata->'versions_at' as versions_at,metadata->'files' as files,metadata->'buckets' as buckets,metadata->'checked_at' as checked_at,
      case when metadata->>'present'='false' then 'missing' when verified then 'verified' else 'unverified' end as state,
      case when exists(select from owner_private.backup_jobs j where j.safety_backup_key=c.object_key) then 'safety'
        else coalesce((select j.origin from owner_private.backup_jobs j where j.action='create' and j.result->>'object_key'=c.object_key
          order by j.created_at desc limit 1),'historical') end as origin
    from owner_private.backup_catalog c
  ), matches as (
    select * from catalog where p_tab='files' and (p_filter='' or state=p_filter or origin=p_filter)
      and (q='' or strpos(lower(object_key||' '||coalesce(sha256,'')||' '||to_char(created_at at time zone 'Asia/Damascus','YYYY-MM-DD HH24:MI')),q)>0)
  ), jobs as (
    select j.id,j.action,j.status,j.stage,j.created_at,j.started_at,j.finished_at,j.heartbeat_at,j.error_code,j.origin,
      coalesce(j.object_key,j.result->>'object_key') as object_key,j.safety_backup_key,
      (j.actor_id=auth.uid() and j.status='queued' and not j.storage_dirty) is true as cancellable,
      (j.storage_dirty and j.status='recovery_required' and j.stage='recovery_waiting' and r.maintenance and r.current_job=j.id) is true as recoverable,
      j.result->'previous' as previous,
      case when j.action='schedule' then j.result->'before' end as previous_plan,
      case when j.action='schedule' then j.result->'after' end as plan,
      case when j.action='catalog' then j.result->'files' end as count,
      case when j.action='download' and strong and j.actor_id=auth.uid() and j.status='succeeded'
        and (j.result->>'expires_at')::timestamptz>now()
        then jsonb_build_object('url',j.result->>'url','expires_at',j.result->>'expires_at') end as download
    from owner_private.backup_jobs j cross join owner_private.runtime_state r
    where r.id and p_tab='jobs' and (p_filter='' or j.status=p_filter or j.action=p_filter)
      and (p_file is null or p_file=j.object_key or p_file=j.result->>'object_key' or p_file=j.safety_backup_key)
      and (q='' or strpos(lower(concat_ws(' ',j.id,j.object_key,j.result->>'object_key',j.error_code,
        to_char(j.created_at at time zone 'Asia/Damascus','YYYY-MM-DD HH24:MI'))),q)>0)
  )
  select jsonb_build_object(
    'checked_at',now(),'page_size',page_size,
    'summary',(select jsonb_build_object('verified',count(*) filter(where state='verified'),
      'missing',count(*) filter(where state='missing'),'unverified',count(*) filter(where state='unverified'),
      'bytes',sum(size_bytes) filter(where state='verified'),
      'previous_bytes',sum((previous_bytes)::bigint) filter(where state='missing'),'latest',max(created_at) filter(where state='verified'),
      'last_scan',max(last_seen_at)) from catalog),
    'plan',(select to_jsonb(p) from owner_private.backup_plan p where id),
    'worker',(select jsonb_build_object('last_seen_at',worker_seen_at,'last_success_at',worker_last_success_at,
      'error_code',worker_error_code,'maintenance',maintenance) from owner_private.runtime_state where id),
    'pending',(select count(*) from owner_private.backup_jobs where status in ('queued','running') or stage='recovery_queued'),
    'attention',(select count(*) from owner_private.backup_jobs where status='recovery_required'),
    'transport_key',(select jsonb_build_object('id',id,'jwk',public_jwk) from owner_private.backup_keys order by created_at desc limit 1),
    'total',case when p_tab='jobs' then (select count(*) from jobs) else (select count(*) from matches) end,
    'rows',case when p_tab='jobs' then
      (select coalesce(jsonb_agg(to_jsonb(x) order by created_at desc,id desc),'[]'::jsonb) from
        (select * from jobs order by created_at desc,id desc limit page_size offset page_no*page_size)x)
      else (select coalesce(jsonb_agg(to_jsonb(x) order by created_at desc,object_key desc),'[]'::jsonb) from
        (select * from matches order by created_at desc,object_key desc limit page_size offset page_no*page_size)x) end
  ) into payload;
  return payload;
end $$;
revoke all on function public.owner_backup_dashboard(text,integer,text,text,text) from public,anon;
grant execute on function public.owner_backup_dashboard(text,integer,text,text,text) to authenticated;
commit;
