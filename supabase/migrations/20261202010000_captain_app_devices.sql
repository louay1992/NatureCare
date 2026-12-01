-- The captain app version on each device (owner batch, 2 December 2026). The app reports its version when it opens
-- and returns to the foreground; management sees every captain's devices, which build each runs and when it was last
-- open, to know who still needs an update before a change that depends on it. One row per app installation: a phone
-- handed to another captain moves with its next report. Only what identifies the build is kept: no location, no
-- phone number, no hardware identifier (the device id is a random id the app made for itself).
begin;
set local lock_timeout='5s';

create table naturecare_private.captain_app_devices (
  device_id uuid primary key,
  captain_id uuid not null references public.captains(id) on delete cascade,
  app_version text not null check (app_version ~ '^[0-9A-Za-z.+-]{1,32}$'),
  version_code integer not null check (version_code between 1 and 2100000000),
  channel text not null check (channel in ('production','preview','acceptance')),
  platform text not null check (platform in ('android','ios','web')),
  os_version text check (char_length(os_version) <= 32),
  model text check (char_length(model) <= 64),
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
alter table naturecare_private.captain_app_devices enable row level security;
revoke all on naturecare_private.captain_app_devices from public, anon, authenticated;
create index captain_app_devices_captain on naturecare_private.captain_app_devices(captain_id, last_seen_at desc);

create function public.captain_report_app(p_device uuid, p_version text, p_code integer, p_channel text, p_platform text,
  p_os text default null, p_model text default null) returns void
language plpgsql security definer set search_path='' as $$
declare me uuid := public.my_captain_id();
  clean_os text := nullif(left(btrim(regexp_replace(coalesce(p_os,''),'[[:cntrl:]]','','g')),32),'');
  clean_model text := nullif(left(btrim(regexp_replace(coalesce(p_model,''),'[[:cntrl:]]','','g')),64),'');
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if p_device is null then raise exception 'معرّف الجهاز مطلوب'; end if;
  insert into naturecare_private.captain_app_devices(device_id,captain_id,app_version,version_code,channel,platform,os_version,model)
    values(p_device,me,p_version,p_code,p_channel,p_platform,clean_os,clean_model)
  on conflict (device_id) do update set captain_id=excluded.captain_id, app_version=excluded.app_version,
    version_code=excluded.version_code, channel=excluded.channel, platform=excluded.platform,
    os_version=excluded.os_version, model=excluded.model, last_seen_at=now()
  -- A report that changes nothing within ten minutes is not written again.
  where (captain_app_devices.captain_id, captain_app_devices.app_version, captain_app_devices.version_code,
         captain_app_devices.channel, captain_app_devices.platform, captain_app_devices.os_version, captain_app_devices.model)
        is distinct from (excluded.captain_id, excluded.app_version, excluded.version_code, excluded.channel,
         excluded.platform, excluded.os_version, excluded.model)
     or captain_app_devices.last_seen_at < now() - interval '10 minutes';
end $$;

-- Every captain with their devices, newest first; captains who never reported are listed with no devices so the
-- console can show who has not opened a reporting build yet. p_captain narrows to one captain.
create function public.admin_captain_app_versions(p_captain uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('captain_id',c.id,'name',c.name,'active',c.active,
      'devices',coalesce((select jsonb_agg(jsonb_build_object('device_id',d.device_id,'app_version',d.app_version,
          'version_code',d.version_code,'channel',d.channel,'platform',d.platform,'os_version',d.os_version,'model',d.model,
          'first_seen_at',d.first_seen_at,'last_seen_at',d.last_seen_at) order by d.last_seen_at desc)
        from naturecare_private.captain_app_devices d where d.captain_id=c.id),'[]'::jsonb))
      order by c.active desc, c.name, c.id)
    from public.captains c where p_captain is null or c.id=p_captain),'[]'::jsonb);
end $$;

revoke all on function public.captain_report_app(uuid,text,integer,text,text,text,text),
  public.admin_captain_app_versions(uuid) from public, anon;
grant execute on function public.captain_report_app(uuid,text,integer,text,text,text,text),
  public.admin_captain_app_versions(uuid) to authenticated;
notify pgrst,'reload schema';
commit;
