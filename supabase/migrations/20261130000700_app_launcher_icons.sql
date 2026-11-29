-- Occasion launcher icons. Android shows a launcher icon only from the signed APK, so each app ships its
-- occasion icons (the marketer app: ramadan, eid, mothers, newyear) and the console schedules which one is shown.
-- An entry may set the in-app logo, the launcher icon, or both; each is chosen on its own, so a permanent in-app
-- logo can stay while an occasion only changes the phone icon.
alter table public.app_brand_logos
  alter column image_url drop not null,
  add column launcher_icon text check (launcher_icon ~ '^[a-z][a-z0-9_]{0,31}$'),
  add constraint app_brand_logo_content check (image_url is not null or launcher_icon is not null);

create or replace function public.app_brand_logo(p_app text) returns jsonb
language sql stable security definer set search_path = '' as $$
  with live as (
    select l.* from public.app_brand_logos l
    where l.app = p_app and l.published
      and (l.starts_at is null or l.starts_at <= now())
      and (l.ends_at is null or l.ends_at > now())
      and public.subscription_is_current()
  )
  select case when logo.id is null and icon.id is null then null else jsonb_build_object(
    'id', logo.id, 'image_url', logo.image_url, 'ends_at', logo.ends_at,
    'icon', icon.launcher_icon, 'icon_ends_at', icon.ends_at) end
  from (select 1) one
  left join lateral (
    select * from live where image_url is not null
    order by (starts_at is null and ends_at is null), starts_at desc nulls last, created_at desc, id limit 1
  ) logo on true
  left join lateral (
    select * from live where launcher_icon is not null
    order by (starts_at is null and ends_at is null), starts_at desc nulls last, created_at desc, id limit 1
  ) icon on true
$$;
