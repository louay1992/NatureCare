begin;

-- Only the Edge Function exchanges Meta credentials. Postgres keeps a short-lived,
-- owner-scoped selection of public asset metadata and a one-use OAuth state hash.
create table naturecare_private.ads_meta_attempts (
  id uuid primary key default gen_random_uuid(),
  owner_id uuid not null references auth.users(id) on delete cascade,
  state_hash text not null unique check (state_hash ~ '^[0-9a-f]{64}$'),
  surface text not null check (surface in ('native','web')),
  status text not null default 'pending' check (status in ('pending','exchanging','ready','cancelled','failed')),
  assets jsonb not null default '[]' check (jsonb_typeof(assets) = 'array'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null default (now() + interval '15 minutes'),
  unique (owner_id)
);
create index ads_meta_attempts_expiry on naturecare_private.ads_meta_attempts(expires_at);
alter table naturecare_private.ads_meta_attempts enable row level security;
revoke all on naturecare_private.ads_meta_attempts from public, anon, authenticated, service_role;

-- Distinct from the verified advertising identity. An operator can still verify
-- a manual request without claiming that an OAuth connection was made.
alter table naturecare_private.ads_pages
  add column meta_discovered_id text check (meta_discovered_id ~ '^[0-9]{5,30}$');

create function public.ads_meta_eligible(p_owner uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_owner is not null and coalesce(naturecare_private.ads_is_enabled(), false)
    and naturecare_private.ads_member_role(p_owner) is not null
$$;

create function naturecare_private.ads_meta_purge() returns bigint
language sql security definer set search_path = '' as $$
  with expired as (
    delete from naturecare_private.ads_meta_attempts where id in (
      select id from naturecare_private.ads_meta_attempts
      where expires_at <= now() order by expires_at, id limit 250 for update skip locked
    ) returning id
  )
  select count(*) from expired
$$;

create function public.ads_meta_begin(p_owner uuid, p_state_hash text, p_surface text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare attempt uuid;
begin
  if p_state_hash is null or p_state_hash !~ '^[0-9a-f]{64}$'
    or p_surface is null or p_surface not in ('native','web') then
    raise exception 'بيانات الربط غير صالحة';
  end if;
  if not public.ads_meta_eligible(p_owner) then raise exception 'ربط الصفحات غير متاح'; end if;
  perform pg_advisory_xact_lock(61372, hashtext(p_owner::text));
  perform 1 from naturecare_private.ads_settings where id for share;
  if not public.ads_meta_eligible(p_owner) then raise exception 'ربط الصفحات غير متاح'; end if;
  delete from naturecare_private.ads_meta_attempts where owner_id = p_owner;
  perform naturecare_private.ads_meta_purge();
  insert into naturecare_private.ads_meta_attempts(owner_id, state_hash, surface)
    values (p_owner, p_state_hash, p_surface) returning id into attempt;
  return jsonb_build_object('attemptId', attempt);
end $$;

create function public.ads_meta_claim(p_state_hash text) returns jsonb
language sql security definer set search_path = '' as $$
  update naturecare_private.ads_meta_attempts
  set status = 'exchanging'
  where state_hash = p_state_hash and status = 'pending' and expires_at > now()
    and public.ads_meta_eligible(owner_id)
  returning jsonb_build_object('attemptId', id, 'surface', surface)
$$;

create function public.ads_meta_finish(p_attempt uuid, p_outcome text, p_assets jsonb) returns boolean
language plpgsql security definer set search_path = '' as $$
declare attempt naturecare_private.ads_meta_attempts; clean_assets jsonb := '[]'::jsonb;
begin
  if p_outcome is null or p_outcome not in ('ready','cancelled','failed') then
    raise exception 'نتيجة الربط غير صالحة';
  end if;
  select * into attempt from naturecare_private.ads_meta_attempts
    where id = p_attempt and status = 'exchanging' and expires_at > now() for update;
  if not found or not public.ads_meta_eligible(attempt.owner_id) then return false; end if;
  if p_outcome = 'ready' then
    if jsonb_typeof(p_assets) is distinct from 'array' or octet_length(p_assets::text) > 400000 then
      raise exception 'قائمة الصفحات غير صالحة';
    end if;
    if jsonb_array_length(p_assets) > 100 then raise exception 'قائمة الصفحات طويلة جداً'; end if;
    select coalesce(jsonb_agg(clean order by position), '[]'::jsonb) into clean_assets
    from (
      select distinct on (asset->>'key') position, jsonb_strip_nulls(jsonb_build_object(
        'key', asset->>'key', 'platform', asset->>'platform', 'name', btrim(asset->>'name'),
        'metaId', asset->>'metaId', 'url', asset->>'url',
        'pictureUrl', case when length(asset->>'pictureUrl') <= 1024
          and naturecare_private.ads_https(asset->>'pictureUrl')
          and asset->>'pictureUrl' ~ '^https://([A-Za-z0-9-]+[.])*(fbcdn[.]net|cdninstagram[.]com|fbsbx[.]com)/'
          and asset->>'pictureUrl' !~* '[?&](access_token|appsecret_proof|code|client_secret)='
          then asset->>'pictureUrl' end
      )) as clean
      from jsonb_array_elements(p_assets) with ordinality as entry(asset, position)
      where jsonb_typeof(asset) = 'object'
        and asset->>'platform' in ('facebook','instagram')
        and asset->>'metaId' ~ '^[0-9]{5,30}$'
        and asset->>'key' = (asset->>'platform') || ':' || (asset->>'metaId')
        and length(btrim(asset->>'name')) between 2 and 120 and asset->>'name' !~ '[[:cntrl:]]'
        and naturecare_private.ads_platform_url(asset->>'url', asset->>'platform')
        and asset->>'url' !~* '[?&](access_token|appsecret_proof|code|client_secret)='
      order by asset->>'key', position
    ) valid;
  end if;
  update naturecare_private.ads_meta_attempts set status = p_outcome, assets = clean_assets where id = p_attempt;
  return true;
end $$;

create function public.ads_meta_status(p_owner uuid, p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare attempt naturecare_private.ads_meta_attempts; visible_assets jsonb := '[]'::jsonb;
begin
  select * into attempt from naturecare_private.ads_meta_attempts where id = p_attempt and owner_id = p_owner;
  if not found or attempt.expires_at <= now() or not public.ads_meta_eligible(p_owner) then
    delete from naturecare_private.ads_meta_attempts
      where id = p_attempt and owner_id = p_owner and expires_at <= now();
    return jsonb_build_object('status', 'expired', 'assets', visible_assets);
  end if;
  if attempt.status = 'ready' then
    select coalesce(jsonb_agg(asset - 'metaId' - 'url' order by position), '[]'::jsonb)
      into visible_assets from jsonb_array_elements(attempt.assets) with ordinality as entry(asset, position);
  end if;
  return jsonb_build_object('status', case when attempt.status = 'exchanging' then 'pending' else attempt.status end,
    'assets', visible_assets);
end $$;

create function public.ads_meta_cancel(p_owner uuid, p_attempt uuid) returns boolean
language plpgsql security definer set search_path = '' as $$
begin
  update naturecare_private.ads_meta_attempts set status = 'cancelled', assets = '[]'::jsonb
    where id = p_attempt and owner_id = p_owner and expires_at > now()
      and status in ('pending','exchanging','ready');
  return found;
end $$;

create function public.ads_meta_candidate(p_owner uuid, p_attempt uuid, p_asset_key text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select asset
  from naturecare_private.ads_meta_attempts
  cross join lateral jsonb_array_elements(assets) as entries(asset)
  where id = p_attempt and owner_id = p_owner and status = 'ready' and expires_at > now()
    and asset->>'key' = p_asset_key and public.ads_meta_eligible(p_owner)
$$;

create function naturecare_private.ads_meta_url_key(p_url text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(lower(rtrim(split_part(p_url, '#', 1),'/')),
    '^https://(www|m|web|business)[.]((facebook|instagram)[.]com/)', 'https://\2')
$$;

create function public.ads_meta_recheck_target(p_owner uuid, p_page uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('platform', platform, 'metaId', meta_discovered_id, 'status', status)
  from naturecare_private.ads_pages
  where id = p_page and owner_id = p_owner and meta_discovered_id is not null
    and (meta_page_id is null or meta_page_id = meta_discovered_id)
    and status in ('pending','awaiting_meta','verification','verified') and public.ads_meta_eligible(p_owner)
$$;

create function public.ads_meta_apply_verification(p_owner uuid, p_page uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare page naturecare_private.ads_pages;
begin
  if not public.ads_meta_eligible(p_owner) then raise exception 'ربط الصفحات غير متاح'; end if;
  perform pg_advisory_xact_lock(61372, hashtext(p_owner::text));
  perform 1 from naturecare_private.ads_settings where id for share;
  if not public.ads_meta_eligible(p_owner) then raise exception 'ربط الصفحات غير متاح'; end if;
  select * into page from naturecare_private.ads_pages
    where id = p_page and owner_id = p_owner and meta_discovered_id is not null
      and (meta_page_id is null or meta_page_id = meta_discovered_id)
      and status in ('pending','awaiting_meta','verification','verified') for update;
  if not found then raise exception 'الصفحة غير متاحة للتحقق'; end if;
  if page.status <> 'verified' then
    begin
      update naturecare_private.ads_pages set status = 'verified', meta_page_id = page.meta_discovered_id,
        approval_url = null, note = 'تم التحقق من صلاحية الإعلان في حساب NatureCare.',
        verified_at = now(), updated_at = now() where id = page.id returning * into page;
    exception when unique_violation then
      raise exception 'هذه الصفحة مرتبطة مسبقاً بحساب آخر';
    end;
    insert into naturecare_private.ads_page_events(page_id, kind, note, actor_id)
      values (page.id, 'meta_verified', page.note, p_owner);
  end if;
  return jsonb_build_object('pageId', page.id, 'status', page.status);
end $$;

create function public.ads_meta_attach(p_owner uuid, p_attempt uuid, p_asset_key text, p_company_verified boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare attempt naturecare_private.ads_meta_attempts; candidate jsonb; page naturecare_private.ads_pages;
  provider_id text; provider_platform text; provider_url text;
begin
  if not public.ads_meta_eligible(p_owner) then raise exception 'ربط الصفحات غير متاح'; end if;
  perform pg_advisory_xact_lock(61372, hashtext(p_owner::text));
  perform 1 from naturecare_private.ads_settings where id for share;
  if not public.ads_meta_eligible(p_owner) then raise exception 'ربط الصفحات غير متاح'; end if;
  select * into attempt from naturecare_private.ads_meta_attempts
    where id = p_attempt and owner_id = p_owner and status = 'ready' and expires_at > now() for update;
  if not found then raise exception 'انتهت جلسة الربط. أعيدي ربط فيسبوك'; end if;
  select asset into candidate from jsonb_array_elements(attempt.assets) as entries(asset)
    where asset->>'key' = p_asset_key;
  if not found then raise exception 'الصفحة المختارة غير متاحة'; end if;
  provider_id := candidate->>'metaId';
  provider_platform := candidate->>'platform';
  provider_url := candidate->>'url';
  -- A delayed retry of an old picker must not reverse a later disconnect or rejection.
  if exists (
    select 1 from naturecare_private.ads_pages p
    where p.owner_id = p_owner and p.platform = provider_platform and p.status in ('rejected','revoked')
      and p.updated_at >= attempt.created_at
      and (p.meta_discovered_id = provider_id or p.meta_page_id = provider_id
        or naturecare_private.ads_meta_url_key(p.url) = naturecare_private.ads_meta_url_key(provider_url))
  ) then raise exception 'أُغلق التفويض بعد بدء الربط. أعيدي ربط فيسبوك'; end if;
  select * into page from naturecare_private.ads_pages p
    where p.owner_id = p_owner and p.platform = provider_platform
      and p.status in ('pending','awaiting_meta','verification','verified')
      and (p.meta_discovered_id = provider_id or p.meta_page_id = provider_id
        or naturecare_private.ads_meta_url_key(p.url) = naturecare_private.ads_meta_url_key(provider_url))
    order by (p.meta_page_id = provider_id or p.meta_discovered_id = provider_id) desc nulls last,
      (p.status = 'verified') desc, p.created_at, p.id
    limit 1 for update;
  if not found then
    insert into naturecare_private.ads_pages(owner_id, platform, url, label, meta_discovered_id)
      values (p_owner, provider_platform, provider_url, candidate->>'name', provider_id) returning * into page;
    insert into naturecare_private.ads_page_events(page_id, kind, actor_id) values (page.id, 'meta_connected', p_owner);
  elsif (page.meta_page_id is not null and page.meta_page_id <> provider_id)
    or (page.meta_discovered_id is not null and page.meta_discovered_id <> provider_id) then
    raise exception 'تختلف هوية Meta عن الصفحة المسجّلة. راجعي التفويض مع الدعم';
  elsif page.meta_discovered_id is null then
    update naturecare_private.ads_pages set meta_discovered_id = provider_id, updated_at = now()
      where id = page.id returning * into page;
    insert into naturecare_private.ads_page_events(page_id, kind, actor_id) values (page.id, 'meta_connected', p_owner);
  end if;
  if p_company_verified is true then return public.ads_meta_apply_verification(p_owner, page.id); end if;
  return jsonb_build_object('pageId', page.id, 'status', page.status);
end $$;

revoke all on function naturecare_private.ads_meta_url_key(text), naturecare_private.ads_meta_purge()
  from public, anon, authenticated, service_role;
revoke all on function public.ads_meta_eligible(uuid), public.ads_meta_begin(uuid,text,text),
  public.ads_meta_claim(text), public.ads_meta_finish(uuid,text,jsonb), public.ads_meta_status(uuid,uuid),
  public.ads_meta_cancel(uuid,uuid), public.ads_meta_candidate(uuid,uuid,text),
  public.ads_meta_recheck_target(uuid,uuid), public.ads_meta_apply_verification(uuid,uuid),
  public.ads_meta_attach(uuid,uuid,text,boolean) from public, anon, authenticated;
grant execute on function public.ads_meta_eligible(uuid), public.ads_meta_begin(uuid,text,text),
  public.ads_meta_claim(text), public.ads_meta_finish(uuid,text,jsonb), public.ads_meta_status(uuid,uuid),
  public.ads_meta_cancel(uuid,uuid), public.ads_meta_candidate(uuid,uuid,text),
  public.ads_meta_recheck_target(uuid,uuid), public.ads_meta_apply_verification(uuid,uuid),
  public.ads_meta_attach(uuid,uuid,text,boolean) to service_role;

do $$
begin
  if to_regprocedure('cron.schedule(text,text,text)') is not null then
    perform cron.schedule('naturecare-ads-meta-expired-attempts', '*/5 * * * *',
      'select naturecare_private.ads_meta_purge()');
  end if;
exception when insufficient_privilege then
  raise notice 'Ads Meta attempt cleanup will run on connection requests';
end $$;

notify pgrst, 'reload schema';
commit;
