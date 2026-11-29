-- In-app logos managed from the console, per app ('marketer', 'captain', and any later app by its slug).
-- The launcher icon is part of the signed APK and still changes only with a release; this replaces the logo
-- drawn inside the app (header, sign-in) without one. A logo with a start and/or end time is an occasion logo
-- and wins over the permanent logo while its window is open; the app falls back to its bundled logo when none
-- is live.
create table public.app_brand_logos (
  id uuid primary key default gen_random_uuid(),
  app text not null check (app ~ '^[a-z][a-z0-9-]{1,31}$'),
  name text not null check (char_length(btrim(name)) between 1 and 72),
  image_url text not null check (
    char_length(image_url) <= 2048 and
    image_url ~ '^https://[A-Za-z0-9.-]+(:[0-9]{1,5})?([/?#][^[:space:][:cntrl:]]*)?$'
  ),
  starts_at timestamptz,
  ends_at timestamptz,
  published boolean not null default false,
  created_at timestamptz not null default now(),
  constraint app_brand_logo_window check (starts_at is null or ends_at is null or ends_at > starts_at)
);
alter table public.app_brand_logos enable row level security;
revoke all on table public.app_brand_logos from public, anon, authenticated;
grant select, insert, update on table public.app_brand_logos to authenticated;

create policy app_brand_logos_admin on public.app_brand_logos
  for all to authenticated
  using ((select public.is_admin()))
  with check ((select public.is_admin()));

create policy subscription_required on public.app_brand_logos
  as restrictive for all to authenticated
  using ((select public.subscription_is_current()))
  with check ((select public.subscription_is_current()));

create policy owner_runtime_required on public.app_brand_logos
  as restrictive for all to authenticated
  using ((select public.owner_runtime_available()))
  with check ((select public.owner_runtime_available()));

create index app_brand_logos_live on public.app_brand_logos(app, starts_at desc) where published;
create trigger commerce_audit after insert or update on public.app_brand_logos
  for each row execute function naturecare_private.audit_commerce_change();

-- The sign-in screen shows the logo before there is a session, so anon may ask for the one live logo of an app.
-- It returns only what the app draws: no drafts, no other apps, no schedule of future occasions. The owner's
-- runtime guard is left out on purpose: it compares the caller's session age, and anon has no session.
create function public.app_brand_logo(p_app text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', l.id, 'image_url', l.image_url, 'ends_at', l.ends_at)
  from public.app_brand_logos l
  where l.app = p_app and l.published
    and (l.starts_at is null or l.starts_at <= now())
    and (l.ends_at is null or l.ends_at > now())
    and public.subscription_is_current()
  order by (l.starts_at is null and l.ends_at is null), l.starts_at desc nulls last, l.created_at desc, l.id
  limit 1
$$;
revoke all on function public.app_brand_logo(text) from public;
grant execute on function public.app_brand_logo(text) to anon, authenticated;
