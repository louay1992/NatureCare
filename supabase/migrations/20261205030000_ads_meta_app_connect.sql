begin;

-- Connecting a Facebook Page and its linked Instagram professional account through the official Facebook app (app
-- switch). The Edge Function opens the attempt for the member, bound to her own draft when she started from the campaign
-- wizard. The app returns a user token that only the Edge Function verifies with Meta; the database never sees it.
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
    select 1 from naturecare_private.ads_campaigns where id = p_draft and owner_id = p_owner and status = 'draft'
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

revoke all on function public.ads_meta_app_begin(uuid,text,uuid), public.ads_meta_app_claim(uuid,uuid)
  from public, anon, authenticated;
grant execute on function public.ads_meta_app_begin(uuid,text,uuid), public.ads_meta_app_claim(uuid,uuid) to service_role;

commit;
