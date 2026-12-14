-- A version report is separate from permission to receive push. Use the
-- existing random per-installation identifier, never the push token, phone,
-- device fingerprint, or a team membership. No change to marketer statistics.
create table naturecare_private.supervisor_installations (
  user_id uuid not null references auth.users(id) on delete cascade,
  installation uuid not null,
  version text not null,
  build integer not null check (build>0),
  seen_at timestamptz not null default now(),
  primary key(user_id,installation)
);
alter table naturecare_private.supervisor_installations enable row level security;
revoke all on naturecare_private.supervisor_installations from public, anon, authenticated;

-- The three-argument Android report already calls this overload. The same
-- server-side version/build check applies before selecting the account store.
create or replace function public.marketer_report_installation(p_installation uuid,p_version text,p_build integer,
  p_platform text,p_commit text) returns void language plpgsql security definer set search_path = '' as $$
declare member uuid:=naturecare_private.member_id(); me uuid;
begin
  if p_installation is null or p_version is null or p_version !~ '^[1-9][0-9]{0,3}\.[0-9]{1,2}\.[0-9]{1,2}$'
    or p_build is null or p_build<>split_part(p_version,'.',1)::int*10000+split_part(p_version,'.',2)::int*100+split_part(p_version,'.',3)::int
    or p_platform is null or p_platform not in ('android','web')
    or (p_commit is not null and p_commit !~ '^[0-9a-f]{7,40}$') then return; end if;
  if member is null then
    me:=naturecare_private.supervisor_storefront_user();
    if me is null or p_platform<>'android' then return; end if;
    insert into naturecare_private.supervisor_installations(user_id,installation,version,build)
    values(me,p_installation,p_version,p_build)
    on conflict(user_id,installation) do update set version=excluded.version,build=excluded.build,seen_at=now();
    return;
  end if;
  insert into naturecare_private.marketer_installations(member_id,installation,version,build,platform,source_commit)
  values(member,p_installation,p_version,p_build,p_platform,p_commit) on conflict (member_id,installation)
  do update set version=excluded.version,build=excluded.build,platform=excluded.platform,source_commit=excluded.source_commit,seen_at=now();
end $$;
