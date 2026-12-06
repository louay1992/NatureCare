begin;

-- Connecting a Facebook Page and its linked Instagram professional account through the official Facebook app (app
-- switch). The Edge Function opens the attempt for the member, bound to her own draft when she started from the campaign
-- wizard (a draft, or a campaign returned to her for changes, the two states the wizard edits). The app returns a user token that only the Edge Function verifies with Meta; the database never sees it.
alter table naturecare_private.ads_meta_attempts drop constraint ads_meta_attempts_surface_check;
alter table naturecare_private.ads_meta_attempts
  add constraint ads_meta_attempts_surface_check check (surface in ('native','web','meta_app')),
  add column draft_id uuid references naturecare_private.ads_campaigns(id) on delete set null;

create function public.ads_meta_app_begin(p_owner uuid, p_state_hash text, p_draft uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare attempt uuid;
begin
  if p_state_hash is null or p_state_hash !~ '^[0-9a-f]{64}$' then raise exception 'بيانات الربط غير صالحة'; end if;
  if not public.ads_meta_eligible(p_owner) then raise exception 'ربط الصفحات غير متاح'; end if;
  perform pg_advisory_xact_lock(61372, hashtext(p_owner::text));
  perform 1 from naturecare_private.ads_settings where id for share;
  if not public.ads_meta_eligible(p_owner) then raise exception 'ربط الصفحات غير متاح'; end if;
  if p_draft is not null and not exists (
    select 1 from naturecare_private.ads_campaigns where id = p_draft and owner_id = p_owner and status in ('draft','changes_needed')
  ) then raise exception 'المسودة غير متاحة'; end if;
  delete from naturecare_private.ads_meta_attempts where owner_id = p_owner;
  perform naturecare_private.ads_meta_purge();
  insert into naturecare_private.ads_meta_attempts(owner_id, state_hash, surface, draft_id)
    values (p_owner, p_state_hash, 'meta_app', p_draft) returning id into attempt;
  return jsonb_build_object('attemptId', attempt, 'draftId', p_draft);
end $$;

-- The browser callback claims by state, never an app-switch attempt.
create or replace function public.ads_meta_claim(p_state_hash text) returns jsonb
language sql security definer set search_path = '' as $$
  update naturecare_private.ads_meta_attempts
  set status = 'exchanging'
  where state_hash = p_state_hash and status = 'pending' and expires_at > now() and surface <> 'meta_app'
    and public.ads_meta_eligible(owner_id)
  returning jsonb_build_object('attemptId', id, 'surface', surface)
$$;

-- The Edge Function claims an app-switch attempt for the member who opened it before it verifies her token, so two
-- deliveries of the same result never verify twice. A later delivery learns the stored state instead.
create function public.ads_meta_app_claim(p_owner uuid, p_attempt uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare attempt naturecare_private.ads_meta_attempts;
begin
  select * into attempt from naturecare_private.ads_meta_attempts
    where id = p_attempt and owner_id = p_owner and surface = 'meta_app' for update;
  if not found or attempt.expires_at <= now() or not public.ads_meta_eligible(p_owner) then
    return jsonb_build_object('claimed', false, 'status', 'expired');
  end if;
  if attempt.status <> 'pending' then
    return jsonb_build_object('claimed', false,
      'status', case when attempt.status = 'exchanging' then 'pending' else attempt.status end);
  end if;
  update naturecare_private.ads_meta_attempts set status = 'exchanging' where id = p_attempt;
  return jsonb_build_object('claimed', true, 'status', 'pending');
end $$;

-- Same validation as before; an Instagram account now keeps the key of the Page it is linked to when that Page is in
-- the same result, so one confirmation can save both.
create or replace function public.ads_meta_finish(p_attempt uuid, p_outcome text, p_assets jsonb) returns boolean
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
          then asset->>'pictureUrl' end,
        'pageKey', case when asset->>'platform' = 'instagram' and asset->>'pageKey' ~ '^facebook:[0-9]{5,30}$'
          and exists (select 1 from jsonb_array_elements(p_assets) as other(item)
            where jsonb_typeof(item) = 'object' and item->>'platform' = 'facebook' and item->>'key' = asset->>'pageKey')
          then asset->>'pageKey' end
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

revoke all on function public.ads_meta_app_begin(uuid,text,uuid), public.ads_meta_app_claim(uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.ads_meta_app_begin(uuid,text,uuid), public.ads_meta_app_claim(uuid,uuid) to service_role;

commit;
