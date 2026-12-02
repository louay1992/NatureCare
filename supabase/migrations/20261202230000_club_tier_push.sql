begin;
-- Club tier push (owner's request of 2 December 2026): when a marketer's level points cross into a new club tier, she
-- gets one push notification that opens «أهدافي» and the celebration of that tier in the marketer app.
--
--  * A crossing is computed for her at the moment points are written: the tier her level points reach after the write
--    (naturecare_private.club_level_points: delivered sales and admin adjustments in the level window) against the tier
--    they reached just before it (the same value minus this write's contribution). Points that left the level window
--    are already out of both values, so a tier she fell back below by time, a deduction or a return is a new crossing
--    when she regains it. A tier down never pushes.
--  * Writers: delivered order lots (insert, or an update of earned, earned_at or reversed_at) and admin adjustments
--    (insert). Adjustment lots (source 'adjustment') never count in level points, so an addition counts once.
--  * One push per crossing: the check takes the marketer lock every points writer takes (61374), so two concurrent
--    writers of one marketer are serialised and the second reads the first one's committed points. A leap over several
--    tiers is one crossing, for the highest tier. A tier is never pushed twice in one transaction.
--  * Lock-screen safe copy, no amounts. The payload url is /marketer.html?club=goals&celebrate=<tier id> (send-push
--    keeps the marketer path and adds notification=1). The crossing is also a notice in her notification centre, and
--    the latest crossing is in her programme as `tier_up` ({id, tier_id, at}), so the app celebrates it once even when
--    the push was never opened or she has no bound device. A failing push never blocks the points write.

create table naturecare_private.marketer_club_tier_ups(
 id bigint generated always as identity primary key,
 member_id uuid not null references public.marketer_memberships(id) on delete cascade,
 tier_id int not null,
 tier_title text not null,
 points_before bigint not null,
 points_after bigint not null,
 created_at timestamptz not null default now()
);
create index marketer_club_tier_ups_member on naturecare_private.marketer_club_tier_ups(member_id,id desc);
revoke all on table naturecare_private.marketer_club_tier_ups from public,anon,authenticated;

-- The crossing check for one write that raised her level points by p_delta. Returns the tier crossed, or null.
create function naturecare_private.club_tier_crossing(p_member uuid,p_delta bigint) returns int
language plpgsql security definer set search_path='' as $$
declare after_n bigint;before_n bigint;reached public.marketer_club_tiers;owner uuid;u text;sec text;begin
 if p_member is null or p_delta is null or p_delta<=0 then return null;end if;
 -- Serialise with every other points writer of this marketer; the statements below read with a fresh snapshot.
 perform pg_advisory_xact_lock(61374,hashtext(p_member::text));
 after_n:=naturecare_private.club_level_points(p_member);
 -- Level points never go below zero, so neither does the value before this write.
 before_n:=greatest(0,after_n-p_delta);
 select * into reached from public.marketer_club_tiers where threshold<=after_n order by threshold desc,id desc limit 1;
 if reached.id is null or reached.threshold<=before_n then return null;end if;
 if exists(select 1 from naturecare_private.marketer_club_tier_ups where member_id=p_member and tier_id=reached.id and created_at=now()) then
  return null;
 end if;
 insert into naturecare_private.marketer_club_tier_ups(member_id,tier_id,tier_title,points_before,points_after)
  values(p_member,reached.id,reached.title,before_n,after_n);
 insert into naturecare_private.marketer_notices(member_id,kind,title,body)
  values(p_member,'points','أزهر مستوى جديد','وصلتِ إلى مستوى '||reached.title||' في نادي NatureCare.');
 select m.auth_user_id into owner from public.marketer_memberships m where m.id=p_member;
 if owner is null or not exists(select 1 from public.native_push_devices d where d.enabled and d.app_scope='marketer' and d.user_id=owner) then
  return reached.id;
 end if;
 select value into u from public.push_config where key='fn_url';
 select value into sec from public.push_config where key='push_secret';
 if u is null or sec is null then return reached.id;end if;
 begin
  perform net.http_post(url:=u,
   body:=jsonb_build_object('marketer_user',owner,'tag','club-tier','title','أزهر مستوى جديد 🌸',
    'body','وصلتِ إلى مستوى '||reached.title||' في نادي NatureCare. افتحي أهدافي للاحتفال.',
    'url','/marketer.html?club=goals&celebrate='||reached.id),
   headers:=jsonb_build_object('Content-Type','application/json','x-push-secret',sec));
 exception when others then null; -- a notification must never block the points write
 end;
 return reached.id;
end $$;

-- This write's contribution to her level points (zero for adjustment lots, reversed lots and points outside the window).
create function naturecare_private.club_tier_push() returns trigger
language plpgsql security definer set search_path='' as $$
declare since timestamptz;gain bigint:=0;begin
 since:=now()-make_interval(days=>coalesce((select level_days from public.marketer_programme_settings where id),30));
 if tg_table_name='marketer_point_adjustments' then
  if new.created_at>=since then gain:=new.points;end if;
 else
  if new.source='order' and new.reversed_at is null and new.earned_at>=since then gain:=new.earned;end if;
  if tg_op='UPDATE' and old.source='order' and old.reversed_at is null and old.earned_at>=since then gain:=gain-old.earned;end if;
 end if;
 if gain>0 then perform naturecare_private.club_tier_crossing(new.member_id,gain);end if;
 return null;
end $$;
create trigger club_tier_push after insert or update of earned,earned_at,reversed_at on naturecare_private.marketer_point_lots
 for each row execute function naturecare_private.club_tier_push();
create trigger club_tier_push_adjustment after insert on naturecare_private.marketer_point_adjustments
 for each row execute function naturecare_private.club_tier_push();
revoke all on function naturecare_private.club_tier_crossing(uuid,bigint),naturecare_private.club_tier_push() from public,anon,authenticated;

-- Marketer programme: her latest crossing, for the app's once-only celebration.
alter function public.marketer_programme() rename to marketer_programme_before_tier_push;
revoke all on function public.marketer_programme_before_tier_push() from public,anon,authenticated;
create function public.marketer_programme() returns jsonb language plpgsql stable security definer set search_path='' as $$
declare member uuid:=naturecare_private.member_id();doc jsonb;begin
 doc:=public.marketer_programme_before_tier_push();
 return doc||jsonb_build_object('tier_up',(select jsonb_build_object('id',u.id,'tier_id',u.tier_id,'at',u.created_at)
  from naturecare_private.marketer_club_tier_ups u where u.member_id=member order by u.id desc limit 1));
end $$;
revoke all on function public.marketer_programme() from public,anon;
grant execute on function public.marketer_programme() to authenticated;
notify pgrst,'reload schema';
commit;
