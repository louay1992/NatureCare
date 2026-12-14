-- A revision has its own audience, read receipts and one generic bell row per recipient.
-- The message itself never goes into push, the shared bell or a client's writeable table.
create table naturecare_private.team_announcements (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.sales_teams(id) on delete cascade,
  author uuid not null references auth.users(id) on delete cascade,
  request_key uuid not null,
  replaces uuid unique references naturecare_private.team_announcements(id) on delete cascade,
  title text not null check (length(title) between 1 and 90),
  body text not null check (length(body) between 1 and 1500),
  published_at timestamptz not null default clock_timestamp(),
  retired_at timestamptz,
  superseded boolean not null default false,
  unique(author, request_key)
);
create index team_announcements_page on naturecare_private.team_announcements(team_id,author,published_at desc,id desc)
  where not superseded;
create table naturecare_private.announcement_audience (
  revision uuid not null references naturecare_private.team_announcements(id) on delete cascade,
  member_id uuid not null references public.marketer_memberships(id) on delete cascade,
  period_id bigint not null references naturecare_private.membership_periods(id) on delete cascade,
  recipient uuid not null references auth.users(id) on delete cascade,
  read_at timestamptz,
  primary key(revision,member_id)
);
create index announcement_audience_member on naturecare_private.announcement_audience(member_id,period_id,revision);
alter table naturecare_private.team_announcements enable row level security;
alter table naturecare_private.announcement_audience enable row level security;
revoke all on naturecare_private.team_announcements, naturecare_private.announcement_audience from public,anon,authenticated;

alter table naturecare_private.marketer_notices add column team_announcement uuid
  references naturecare_private.team_announcements(id) on delete cascade;
create unique index announcement_single_notice on naturecare_private.marketer_notices(team_announcement,member_id)
  where team_announcement is not null;

create function public.supervisor_post_announcement(p_team uuid,p_request uuid,p_title text,p_body text,p_replaces uuid default null)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.supervisor_storefront_user();
  t public.sales_teams := naturecare_private.my_team(p_team);
  heading text := btrim(p_title,E' \r\n\t'); content text := btrim(p_body,E' \r\n\t');
  prior naturecare_private.team_announcements;
  posted naturecare_private.team_announcements;
  audience integer;
begin
  if me is null or me<>t.supervisor_auth_id then raise exception 'الفريق غير متاح'; end if;
  if p_request is null or heading is null or content is null or length(heading)>90 or length(content)>1500
    or heading !~ '[^[:space:]]' or content !~ '[^[:space:]]' or heading ~ '[[:cntrl:]]'
    then raise exception 'أدخلي عنواناً من سطر واحد ونصّ الإعلان'; end if;
  perform pg_advisory_xact_lock(61522,hashtext(me::text));
  perform 1 from public.sales_teams where id=t.id and supervisor_auth_id=me and active for share;
  if not found then raise exception 'الفريق غير متاح'; end if;
  select * into posted from naturecare_private.team_announcements where author=me and request_key=p_request;
  if found then
    if posted.team_id<>p_team or posted.title<>heading or posted.body<>content or posted.replaces is distinct from p_replaces
      then raise exception 'مفتاح نشر مستخدم'; end if;
  else
    if (select count(*) from naturecare_private.team_announcements where team_id=t.id and author=me
        and published_at>clock_timestamp()-interval '1 minute')>=5 then raise exception 'تمهّلي دقيقة قبل نشر إعلان آخر'; end if;
    if p_replaces is not null then
      select * into prior from naturecare_private.team_announcements
        where id=p_replaces and team_id=t.id and author=me and retired_at is null for update;
      if not found then raise exception 'تغيّر الإعلان، حدّثي اللوحة'; end if;
      if prior.title=heading and prior.body=content then raise exception 'لم يتغيّر الإعلان'; end if;
      update naturecare_private.team_announcements set retired_at=clock_timestamp(),superseded=true where id=p_replaces;
      delete from naturecare_private.marketer_notices where team_announcement=p_replaces;
    end if;
    insert into naturecare_private.team_announcements(team_id,author,request_key,title,body,replaces)
      values(t.id,me,p_request,heading,content,p_replaces) returning * into posted;
    insert into naturecare_private.announcement_audience(revision,member_id,period_id,recipient)
      select posted.id,m.id,mp.id,m.auth_user_id from public.marketer_memberships m
      join public.marketers mk on mk.id=m.marketer_id and mk.active
      join naturecare_private.membership_periods mp on mp.member_id=m.id and mp.team_id=t.id and mp.ended_at is null
      where m.team_id=t.id and m.status='approved' and m.auth_user_id is not null
      order by m.id for share of m,mp,mk;
    if not found then raise exception 'لا توجد مسوّقات مفعّلات لتلقّي الإعلان'; end if;
    insert into naturecare_private.marketer_notices(member_id,kind,title,body,team_announcement)
      select member_id,'system','إعلان من مشرفة الفريق','افتحي الإعلان للاطّلاع على التفاصيل.',posted.id
      from naturecare_private.announcement_audience where revision=posted.id;
  end if;
  select count(*) into audience from naturecare_private.announcement_audience where revision=posted.id;
  return jsonb_build_object('id',posted.id,'audience',audience,'retired',posted.retired_at is not null);
end $$;

create function public.supervisor_archive_announcement(p_team uuid,p_revision uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.my_team(p_team);
begin
  perform 1 from public.sales_teams where id=t.id and active and supervisor_auth_id=naturecare_private.supervisor_storefront_user() for share;
  if not found then raise exception 'الفريق غير متاح'; end if;
  update naturecare_private.team_announcements set retired_at=coalesce(retired_at,clock_timestamp())
    where id=p_revision and team_id=t.id and author=t.supervisor_auth_id and not superseded;
  if not found then raise exception 'تغيّر الإعلان، حدّثي اللوحة'; end if;
  delete from naturecare_private.marketer_notices where team_announcement=p_revision;
end $$;

-- Snapshot checks include the membership period and linked account. Even a transfer back cannot revive an old post.
create function naturecare_private.visible_announcements()
returns setof naturecare_private.team_announcements language sql stable set search_path = '' as $$
  select b.* from naturecare_private.team_announcements b
  join naturecare_private.announcement_audience a on a.revision=b.id
  join naturecare_private.membership_periods mp on mp.id=a.period_id and mp.ended_at is null and mp.team_id=b.team_id and mp.member_id=a.member_id
  join public.sales_teams t on t.id=b.team_id and t.active and t.supervisor_auth_id=b.author
  where a.member_id=(select naturecare_private.member_id()) and a.recipient=(select naturecare_private.sales_actor())
    and b.retired_at is null and naturecare_private.supervisor_storefront_enabled(b.author)
$$;
revoke all on function naturecare_private.visible_announcements() from public,anon,authenticated;

create function public.team_announcement_page(p_team uuid default null,p_archived boolean default false,
  p_before uuid default null,p_revision uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare t public.sales_teams; me uuid; member uuid; cursor_at timestamptz; result jsonb;
begin
  if p_team is not null then
    t := naturecare_private.my_team(p_team);
    me := naturecare_private.supervisor_storefront_user();
    if me is null or me<>t.supervisor_auth_id then raise exception 'الفريق غير متاح'; end if;
  else
    member := naturecare_private.member_id();
    if member is null or p_archived then raise exception 'الإعلانات غير متاحة'; end if;
  end if;
  if p_before is not null then
    if me is not null then
      select published_at into cursor_at from naturecare_private.team_announcements
        where id=p_before and author=me and team_id=t.id;
    else
      select published_at into cursor_at from naturecare_private.visible_announcements() where id=p_before;
    end if;
    if cursor_at is null then raise exception 'حدّثي لوحة الإعلانات'; end if;
  end if;
  with eligible as (
    select b.* from naturecare_private.team_announcements b
    where me is not null and b.team_id=t.id and b.author=me and not b.superseded and (b.retired_at is not null)=p_archived
    union all
    select b.* from naturecare_private.visible_announcements() b where member is not null
  ), page as (
    select * from eligible where (cursor_at is null or (published_at,id)<(cursor_at,p_before)) and (p_revision is null or id=p_revision)
      order by published_at desc,id desc limit 15
  )
  select coalesce(jsonb_agg(jsonb_strip_nulls(jsonb_build_object(
    'id',b.id,'title',b.title,'body',case when me is not null or p_revision is not null then b.body end,
    'updated',b.replaces is not null,'published',b.published_at,'archived',b.retired_at,
    'audience',case when me is not null then a.total end,'readers',case when me is not null then a.readers end,
    'seen',case when member is not null then a.seen end
  )) order by b.published_at desc,b.id desc),'[]'::jsonb) into result from page b
  cross join lateral (select count(*) total,count(r.read_at) readers,
    bool_or(r.member_id=member and r.read_at is not null) seen from naturecare_private.announcement_audience r where r.revision=b.id) a;
  return result;
end $$;

create function public.team_announcement_read(p_revision uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  perform 1 from naturecare_private.team_announcements b where b.id=p_revision and b.retired_at is null
    and b.id in (select id from naturecare_private.visible_announcements()) for share;
  if not found then raise exception 'لم يعد الإعلان متاحاً'; end if;
  update naturecare_private.announcement_audience set read_at=coalesce(read_at,clock_timestamp())
    where revision=p_revision and member_id=member;
  update naturecare_private.marketer_notices set read_at=coalesce(read_at,clock_timestamp())
    where team_announcement=p_revision and member_id=member;
end $$;

revoke all on function public.supervisor_post_announcement(uuid,uuid,text,text,uuid),
  public.supervisor_archive_announcement(uuid,uuid),public.team_announcement_page(uuid,boolean,uuid,uuid),
  public.team_announcement_read(uuid) from public,anon;
grant execute on function public.supervisor_post_announcement(uuid,uuid,text,text,uuid),
  public.supervisor_archive_announcement(uuid,uuid),public.team_announcement_page(uuid,boolean,uuid,uuid),
  public.team_announcement_read(uuid) to authenticated;
