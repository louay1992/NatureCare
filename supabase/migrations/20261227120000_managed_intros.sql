-- Only assets are shared. Each application has independent, initially empty slots.
create table naturecare_private.intro_assets (
 digest text primary key check (digest ~ '^[0-9a-f]{64}$'),
 title text not null check(length(btrim(title)) between 1 and 90),
 bytes integer not null check(bytes between 1024 and 41943040),
 duration_ms integer not null check(duration_ms between 200 and 60000),
 uploaded_at timestamptz not null default now()
);
create table naturecare_private.intro_slots (
 app text not null check(app in ('marketer','supervisor','captain')),
 slot text not null check(slot in ('base','season','trial')),
 digest text not null references naturecare_private.intro_assets,
 frequency text not null check(frequency in ('always','daily','film','install')),
 sound boolean not null, skippable boolean not null,
 starts_at timestamptz, ends_at timestamptz, tester uuid,
 primary key(app,slot),
 check(case slot when 'season' then starts_at is not null and ends_at is not null and ends_at>starts_at and tester is null
   when 'trial' then tester is not null and ends_at is not null and starts_at is null
   else starts_at is null and ends_at is null and tester is null end)
);
create table naturecare_private.intro_changes (
 revision bigint generated always as identity primary key, actor uuid not null,
 changed_at timestamptz not null default now(), targets text[] not null, action text not null, previous jsonb not null
);
-- Anonymous installation UUIDs are generated locally. Never collect phone numbers or advertising identifiers.
create table naturecare_private.intro_metrics (
 app text not null, digest text references naturecare_private.intro_assets, device uuid not null,
 day date not null default (now() at time zone 'Asia/Damascus')::date,
 kind text not null check(kind in ('download','download_failed','completed','skipped','play_failed')),
 total int not null default 1, primary key(app,digest,day,kind,device)
);
revoke all on naturecare_private.intro_assets,naturecare_private.intro_slots,naturecare_private.intro_changes,naturecare_private.intro_metrics
 from public,anon,authenticated;
alter table naturecare_private.intro_assets enable row level security;
alter table naturecare_private.intro_slots enable row level security;
alter table naturecare_private.intro_changes enable row level security;
alter table naturecare_private.intro_metrics enable row level security;

create function public.intro_manifest(p_app text) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce((select jsonb_build_object('digest',s.digest,'bytes',a.bytes,'duration',a.duration_ms,
  'frequency',s.frequency,'sound',s.sound,'skippable',s.skippable,'trial',s.slot='trial',
  'until',extract(epoch from coalesce(s.ends_at,
    (select min(f.starts_at) from naturecare_private.intro_slots f where f.app=s.app and f.starts_at>now()),
    now()+interval '7 days'))*1000)
 from naturecare_private.intro_slots s join naturecare_private.intro_assets a using(digest)
 where s.app=p_app and (s.starts_at is null or s.starts_at<=now()) and (s.ends_at is null or s.ends_at>now())
 and (s.slot<>'trial' or s.tester=auth.uid())
 order by case s.slot when 'trial' then 1 when 'season' then 2 else 3 end limit 1),'{}'::jsonb)
$$;
create function public.intro_readable(p_name text) returns boolean
language sql stable security definer set search_path='' as $$
 select p_name ~ '^[a-f0-9]{64}\.mp4$' and (public.owner_has_strong_session() is true or exists(
  select from unnest(array['marketer','supervisor','captain']) as a(app)
  where (public.intro_manifest(app)->>'digest')||'.mp4'=p_name))
$$;
revoke all on function public.intro_manifest(text),public.intro_readable(text) from public;
grant execute on function public.intro_manifest(text),public.intro_readable(text) to anon,authenticated;

do $$begin
 if to_regclass('storage.objects') is null or to_regclass('storage.buckets') is null then return; end if;
 insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('app-intros','app-intros',false,41943040,array['video/mp4']);
 create policy intro_fetch on storage.objects for select to authenticated,anon
  using(bucket_id='app-intros' and public.intro_readable(name));
 create policy intro_fetch_guard on storage.objects as restrictive for select to authenticated,anon
  using(bucket_id<>'app-intros' or public.intro_readable(name));
 create policy intro_write on storage.objects for insert to authenticated
  with check(bucket_id='app-intros' and public.owner_has_strong_session() and name ~ '^[a-f0-9]{64}\.mp4$');
 create policy intro_write_guard on storage.objects as restrictive for insert to authenticated
  with check(bucket_id<>'app-intros' or (public.owner_has_strong_session() and name ~ '^[a-f0-9]{64}\.mp4$'));
 create policy intro_no_anon_upload on storage.objects as restrictive for insert to anon with check(bucket_id<>'app-intros');
 create policy intro_no_edit on storage.objects as restrictive for update to authenticated,anon
  using(bucket_id<>'app-intros') with check(bucket_id<>'app-intros');
 create policy intro_no_remove on storage.objects as restrictive for delete to authenticated,anon using(bucket_id<>'app-intros');
end$$;

create function public.intro_count(p_app text,p_digest text,p_device uuid,p_kind text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if auth.uid() is null or (public.intro_manifest(p_app)->>'digest') is distinct from p_digest or p_digest is null then return; end if;
 insert into naturecare_private.intro_metrics as m(app,digest,device,kind) values(p_app,p_digest,p_device,p_kind)
 on conflict (app,digest,day,kind,device) do update set total=m.total+1 where m.total<200;
end$$;

create function public.owner_intros(p_action text default 'read',p_input jsonb default '{}') returns jsonb
language plpgsql security definer set search_path='' as $$
<<owner_scope>>
declare
 rev bigint; targets text[]; which text:=p_input->>'slot'; h text:=p_input->>'digest';
 old_rows jsonb; person uuid; file_bytes int; target text;
begin
 perform owner_private.require_owner_mfa();
 if p_action is distinct from 'read' then
  perform pg_advisory_xact_lock(608012341);
  select coalesce(max(revision),0) into rev from naturecare_private.intro_changes;
  if (p_input->>'revision')::bigint is distinct from rev then raise sqlstate 'PT409' using message='intro_conflict'; end if;
  if p_action='register' then
   select (metadata->>'size')::integer into file_bytes from storage.objects
    where bucket_id='app-intros' and name=h||'.mp4' and metadata->>'mimetype'='video/mp4';
   if file_bytes is null or file_bytes is distinct from (p_input->>'bytes')::integer then raise exception 'intro_missing'; end if;
   insert into naturecare_private.intro_assets(digest,title,bytes,duration_ms)
    values(h,btrim(p_input->>'title'),file_bytes,(p_input->>'duration')::integer) on conflict do nothing;
  elsif p_action in ('set','clear','off','undo') then
   select array_agg(distinct val) into targets from jsonb_array_elements_text(p_input->'apps') x(val);
   if not coalesce(cardinality(targets) between 1 and 3 and targets<@array['marketer','supervisor','captain'],false)
    or coalesce(which,'') not in ('base','season','trial') then raise exception 'intro_invalid_target'; end if;
   select coalesce(jsonb_agg(to_jsonb(s)),'[]') into old_rows from naturecare_private.intro_slots s where app=any(targets);
   if p_action='undo' then
    if cardinality(targets)<>1 or not exists(select from naturecare_private.intro_changes c where owner_scope.targets[1]=any(c.targets)) then
      raise exception 'intro_no_previous';
    end if;
    delete from naturecare_private.intro_slots where app=targets[1];
    insert into naturecare_private.intro_slots
      select s.* from jsonb_populate_recordset(null::naturecare_private.intro_slots,
        (select c.previous from naturecare_private.intro_changes c where owner_scope.targets[1]=any(c.targets) order by c.revision desc limit 1)) s
      where s.app=targets[1];
   elsif p_action='off' then delete from naturecare_private.intro_slots where app=any(targets);
   elsif p_action='clear' then delete from naturecare_private.intro_slots where app=any(targets) and slot=which;
   else
    if which='trial' then
     if cardinality(targets)<>1 then raise exception 'intro_one_test_account'; end if;
     select user_id into strict person from naturecare_private.staff_accounts
      where public.canonical_syrian_mobile(phone,true,true)=public.canonical_syrian_mobile(p_input->>'phone',true,true)
       and role::text=targets[1];
    end if;
    foreach target in array targets loop
     insert into naturecare_private.intro_slots values(target,which,h,p_input->>'frequency',
       (p_input->>'sound')::boolean,(p_input->>'skippable')::boolean,
       case when which='season' then (p_input->>'start')::timestamp at time zone 'Asia/Damascus' end,
       case when which='season' then (p_input->>'end')::timestamp at time zone 'Asia/Damascus'
            when which='trial' then now()+interval '24 hours' end,person)
      on conflict (app,slot) do update set digest=excluded.digest,frequency=excluded.frequency,sound=excluded.sound,
      skippable=excluded.skippable,starts_at=excluded.starts_at,ends_at=excluded.ends_at,tester=excluded.tester;
    end loop;
   end if;
   insert into naturecare_private.intro_changes(actor,targets,action,previous) values(auth.uid(),targets,p_action,old_rows);
  else raise exception 'intro_invalid_action';end if;
 end if;
 return jsonb_build_object(
 'undo',array(select distinct unnest(c.targets) from naturecare_private.intro_changes c),
 'revision',(select coalesce(max(revision),0) from naturecare_private.intro_changes),
 'library',coalesce((select jsonb_agg(to_jsonb(a) order by uploaded_at desc) from naturecare_private.intro_assets a),'[]'),
 'slots',coalesce((select jsonb_agg(to_jsonb(s)-'tester') from naturecare_private.intro_slots s),'[]'),
 'metrics',coalesce((select jsonb_agg(to_jsonb(q)) from (
    select m.app,m.digest,count(distinct device) filter(where kind='download') devices,
     coalesce(sum(total)filter(where kind='download'),0) downloads,
     coalesce(sum(total)filter(where kind='download_failed'),0) failures,
     coalesce(sum(total)filter(where kind='completed'),0) completed,
     coalesce(sum(total)filter(where kind='skipped'),0) skipped,
     coalesce(sum(total)filter(where kind='play_failed'),0) errors
    from naturecare_private.intro_metrics m group by app,digest) q),'[]'));
end$$;
revoke all on function public.owner_intros(text,jsonb), public.intro_count(text,text,uuid,text) from public,anon;
grant execute on function public.owner_intros(text,jsonb), public.intro_count(text,text,uuid,text) to authenticated;
