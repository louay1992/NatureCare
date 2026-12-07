-- The marketer web (https://web.nature-care.net) reports its installation like the Android app, so the console's
-- «آخر بلاغ لكل جهاز» tells a web marketer apart from a phone that stopped reporting, and shows the web build she runs.
-- Each installation keeps its platform ('android' or 'web') and, for the web, the source commit of its deploy.
alter table naturecare_private.marketer_installations
  add column platform text not null default 'android' check (platform in ('android','web')),
  add column source_commit text check (source_commit ~ '^[0-9a-f]{7,40}$');

-- The same checks as before (a version and its derived build), plus the platform and an optional commit. A report
-- with anything else is ignored silently, as a wrong build already was.
create function public.marketer_report_installation(p_installation uuid,p_version text,p_build integer,p_platform text,p_commit text)
returns void language plpgsql security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();
begin
 if member is null or p_installation is null or p_version !~ '^[1-9][0-9]{0,3}\.[0-9]{1,2}\.[0-9]{1,2}$'
   or p_build is null or p_build<>split_part(p_version,'.',1)::int*10000+split_part(p_version,'.',2)::int*100+split_part(p_version,'.',3)::int
   or p_platform is null or p_platform not in ('android','web')
   or (p_commit is not null and p_commit !~ '^[0-9a-f]{7,40}$') then return; end if;
 insert into naturecare_private.marketer_installations(member_id,installation,version,build,platform,source_commit)
 values(member,p_installation,p_version,p_build,p_platform,p_commit) on conflict (member_id,installation)
 do update set version=excluded.version,build=excluded.build,platform=excluded.platform,source_commit=excluded.source_commit,seen_at=now();
end $$;

-- Released Android apps keep calling the three-argument form.
create or replace function public.marketer_report_installation(p_installation uuid,p_version text,p_build integer) returns void
language sql security definer set search_path='' as $$
 select public.marketer_report_installation(p_installation,p_version,p_build,'android',null)
$$;

-- The base of admin_marketer_programme() (renamed in 20261201001000_naturecare_club.sql; the later wrappers add the club,
-- vouchers and admin controls on top of it). Unchanged except that each device carries its platform and commit.
create or replace function public.admin_marketer_programme_before_club() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 return jsonb_build_object(
 'claims',coalesce((select jsonb_agg(to_jsonb(x) order by x.created_at desc) from (
  select c.*,m.name as marketer,r.product_id,p.name as product from naturecare_private.marketer_reward_claims c
   join public.marketer_memberships m on m.id=c.member_id join public.marketer_rewards r on r.id=c.reward_id
   left join public.products p on p.id=r.product_id order by c.created_at desc limit 200) x),'[]'::jsonb),
 'cards',coalesce((select jsonb_agg(to_jsonb(x)) from (
   select card_id,count(*) filter(where kind='open') as opens,count(*) filter(where kind='click') as clicks
   from naturecare_private.marketer_card_events group by card_id) x),'[]'::jsonb),
 'devices',coalesce((select jsonb_agg(to_jsonb(x) order by x.marketer,x.seen_at desc nulls last) from (
   select m.id,m.name as marketer,d.installation,d.version,d.build,d.platform,d.source_commit,d.seen_at
   from public.marketer_memberships m left join naturecare_private.marketer_installations d on d.member_id=m.id
   where m.status='approved' limit 1000) x),'[]'::jsonb));
end $$;

revoke all on function public.admin_marketer_programme_before_club() from public,anon,authenticated;
revoke all on function public.marketer_report_installation(uuid,text,integer,text,text),public.marketer_report_installation(uuid,text,integer) from public,anon;
grant execute on function public.marketer_report_installation(uuid,text,integer,text,text),public.marketer_report_installation(uuid,text,integer) to authenticated;
