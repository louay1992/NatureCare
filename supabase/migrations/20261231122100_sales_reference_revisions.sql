-- Piggyback on the sales workspace's existing profile check. The profile returns no
-- cards, audience, draft or price. A changed token asks for the original authorized RPC.
-- The two home tables and the immutable studio versions already contain their own
-- revision material. Geography is shared and potentially large: advance it on writes.
-- A single counter shared by writers can deadlock: an area edit can hold it
-- while waiting for a warehouse whose owner is about to advance that counter.
-- Publish one transaction-visible marker per writer. Reclaim only markers
-- available *without waiting*. A subsequent write compacts concurrent markers.
create table naturecare_private.reward_places_revision (
  revision bigint generated always as identity primary key
);
revoke all on sequence naturecare_private.reward_places_revision_revision_seq from public, anon, authenticated;
insert into naturecare_private.reward_places_revision default values;
alter table naturecare_private.reward_places_revision enable row level security;
revoke all on naturecare_private.reward_places_revision from public, anon, authenticated;

create function naturecare_private.advance_reward_places() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  delete from naturecare_private.reward_places_revision
   where revision in (select revision from naturecare_private.reward_places_revision for update skip locked);
  insert into naturecare_private.reward_places_revision default values;
  return null;
end $$;
revoke all on function naturecare_private.advance_reward_places() from public, anon, authenticated;

-- Same joins as marketer_reward_delivery_context and supervisor_reward_delivery_context.
-- A fee or an unrelated change to a captain does not invalidate names.
create trigger reward_places after insert or delete or truncate or update of id,name,active on public.delivery_provinces
  for each statement execute function naturecare_private.advance_reward_places();
create trigger reward_places after insert or delete or truncate or update of id,name,active,province_id,captain_id,fulfillment_mode on public.delivery_areas
  for each statement execute function naturecare_private.advance_reward_places();
create trigger reward_places after insert or delete or truncate or update of id,active,warehouse_id on public.captains
  for each statement execute function naturecare_private.advance_reward_places();
create trigger reward_places after insert or delete or truncate or update of id on public.warehouses
  for each statement execute function naturecare_private.advance_reward_places();

-- Share the existing studio's audience rule between its header, list and quote. Future
-- windows are private. Only the next transition of the caller's audience leaves SQL.
create function naturecare_private.design_windows(p_supervisor boolean, p_campaign uuid default null)
returns table(campaign uuid, revision integer, opens timestamptz, closes timestamptz)
language sql stable security definer set search_path='' as $$
 with viewer as materialized (
   select case when not p_supervisor then naturecare_private.member_id() end as member,
     case when p_supervisor then naturecare_private.supervisor_storefront_enabled(naturecare_private.sales_actor()) end as supervisor
 )
 select c.id,v.revision,
   greatest((v.spec->>'start')::timestamptz,o.starts_at,'-infinity'::timestamptz),
   least((v.spec->>'end')::timestamptz,o.ends_at,'infinity'::timestamptz)
 from naturecare_private.design_campaigns c join naturecare_private.design_versions v on v.campaign=c.id and v.revision=c.live
 left join public.product_offers o on o.id=(v.spec->>'offer')::uuid and o.active and o.starts_at is not null
 cross join viewer u
 where (p_campaign is null or c.id=p_campaign) and (
   (u.supervisor and v.spec->>'scope' in ('supervisors','all'))
   or (u.member is not null and exists (select 1 from public.marketer_memberships m
      where m.id=u.member and m.auth_user_id=naturecare_private.sales_actor())
     and (v.spec->>'scope' in ('marketers','all') or (coalesce(v.spec->>'scope','pilot')='pilot' and u.member=any(v.audience))))
 )
 and ((v.spec->>'offer') is null or o.id is not null)
$$;
revoke all on function naturecare_private.design_windows(boolean,uuid) from public,anon,authenticated;

create or replace function naturecare_private.design_list(p_supervisor boolean,p_campaign uuid default null) returns jsonb
language sql stable security definer set search_path='' as $$
 select coalesce(jsonb_agg(jsonb_build_object('id',w.campaign,'revision',w.revision,'spec',v.spec - 'scope')
   || case when isfinite(w.closes) then jsonb_build_object('until',w.closes) else '{}'::jsonb end
   order by v.created_at desc,w.campaign),'[]'::jsonb)
 from naturecare_private.design_windows(p_supervisor,p_campaign) w
 join naturecare_private.design_versions v using(campaign,revision)
 where w.opens<=now() and w.closes>now()
$$;

create function naturecare_private.sales_reference_revisions(p_user uuid,p_member uuid,p_team uuid,p_supervisor boolean)
returns jsonb language sql stable security definer set search_path='' as $$
 with headers as (
   select md5(coalesce(string_agg(w.campaign::text||':'||w.revision::text||':'||w.closes::text, ',' order by w.campaign)
             filter(where w.opens<=now()),'')) as studio,
          min(case when w.opens>now() then w.opens else w.closes end) as boundary
   from naturecare_private.design_windows(p_supervisor) w
   where w.closes>now() and w.opens<w.closes
 )
 select jsonb_build_object('studio',studio,'team',p_team,
   'boundary',case when isfinite(boundary) then ceil(extract(epoch from boundary)*1000) end,
   -- Include every visible marker, not max(): an earlier allocation may commit last.
   'places',(select string_agg(revision::text,',' order by revision) from naturecare_private.reward_places_revision),
   'home',coalesce(case when p_member is not null then
      (select md5(row(cards,monthly_deliveries,smart_order)::text) from naturecare_private.marketer_home_preferences where membership_id=p_member)
    else
      (select md5(row(cards,monthly_deliveries,smart_order)::text) from naturecare_private.supervisor_home_preferences where user_id=p_user)
    end,'default'),
   'photos',case when p_supervisor then (
      select md5(coalesce(string_agg(m.auth_user_id::text,',' order by m.auth_user_id),''))
      from public.marketer_memberships m join public.sales_teams t on t.id=m.team_id and t.active
      where t.supervisor_auth_id=p_user and m.status in ('approved','suspended')) end)
 from headers
$$;
revoke all on function naturecare_private.sales_reference_revisions(uuid,uuid,uuid,boolean) from public,anon,authenticated;

-- Keep the role, password and app gates of 20261218010000. Pending users get the
-- exact old profile. The additions are optional for clients rolling back to that schema.
create or replace function public.staff_my_profile() returns jsonb language sql stable security definer set search_path='' as $$
 with identified as materialized (
   select a.user_id,m.id member_id,t.id team_id,
     jsonb_build_object('role',case when sp.user_id is not null and naturecare_private.supervisor_storefront_enabled(a.user_id)
       then 'supervisor' else a.role end,'sales_title',case when sp.user_id is null then null when sp.general_id is null then 'general' else 'team' end,'name',a.name,'province',p.name,'team',t.name,'membership',m.status,
       'must_change_password',naturecare_private.must_change_password(a.user_id),
       'teams',coalesce((select jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'margin',s.default_margin) order by s.name)
       from public.sales_teams s where s.supervisor_auth_id=a.user_id and s.active),'[]'::jsonb)) as profile
   from naturecare_private.staff_accounts a left join naturecare_private.sales_profiles sp on sp.user_id=a.user_id left join public.delivery_provinces p on p.id=a.province_id
   left join public.marketer_memberships m on m.auth_user_id=a.user_id left join public.sales_teams t on t.id=m.team_id
   where a.user_id=public.current_business_auth_id() and public.subscription_is_current() and public.owner_runtime_available()
 )
 select profile || case when not (profile->>'must_change_password')::boolean and (
     (profile->>'role'='marketer' and member_id=naturecare_private.member_id())
     or (profile->>'role'='supervisor' and user_id=naturecare_private.supervisor_storefront_user()))
   then jsonb_build_object('refs',naturecare_private.sales_reference_revisions(user_id,
     case when profile->>'role'='marketer' then member_id end,team_id,profile->>'role'='supervisor'))
   else '{}'::jsonb end
 from identified
$$;

-- The occasion within the next ten-minute refresh window may be the first logo.
-- Send only the time to check again. No upcoming image, name, or draft is exposed.
create or replace function public.app_brand_logo(p_app text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with live as (
    select l.* from public.app_brand_logos l
    where l.app = p_app and l.published
      and (l.starts_at is null or l.starts_at <= now())
      and (l.ends_at is null or l.ends_at > now())
      and public.subscription_is_current()
  ), upcoming as (
    select min(l.starts_at) as next_at from public.app_brand_logos l
    where l.app=p_app and l.published and l.starts_at>now() and l.starts_at<=now()+interval '10 minutes'
      and public.subscription_is_current()
  )
  select case when logo.id is null and icon.id is null and upcoming.next_at is null then null else jsonb_build_object(
    'id', logo.id, 'image_url', logo.image_url, 'ends_at', logo.ends_at,
    'icon', icon.launcher_icon, 'icon_ends_at', icon.ends_at) ||
    case when upcoming.next_at is null then '{}'::jsonb else jsonb_build_object('next_at',upcoming.next_at) end end
  from upcoming
  left join lateral (
    select * from live where image_url is not null
    order by (starts_at is null and ends_at is null), starts_at desc nulls last, created_at desc, id limit 1
  ) logo on true
  left join lateral (
    select * from live where launcher_icon is not null
    order by (starts_at is null and ends_at is null), starts_at desc nulls last, created_at desc, id limit 1
  ) icon on true
$$;
