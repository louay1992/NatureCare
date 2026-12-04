begin;

-- Keep the compose upload private. The member's ID is the first component; the
-- app generates a new UUID for every attempted upload and never overwrites it.
create function public.ads_creative_storage_access(p_name text, p_write boolean)
returns boolean language sql stable security definer
set search_path = ''
as $$
  select case
    when public.current_business_auth_id() is null or p_name is null or p_name !~
      '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(jpg|jpeg|png|webp|mp4|mov)$'
      then false
    when p_write then
      naturecare_private.ads_is_enabled()
      and naturecare_private.ads_member_role(public.current_business_auth_id()) is not null
      and split_part(p_name, '/', 1) = public.current_business_auth_id()::text
    when split_part(p_name, '/', 1) = public.current_business_auth_id()::text then
      naturecare_private.ads_member_role(public.current_business_auth_id()) is not null
    else naturecare_private.ads_can_operate() and exists (
      select 1
      from naturecare_private.ads_campaigns c
      where c.creative_url = 'ads-creatives/' || p_name
        and c.submitted_at is not null
    )
  end
$$;

revoke all on function public.ads_creative_storage_access(text, boolean) from public, anon;
grant execute on function public.ads_creative_storage_access(text, boolean) to authenticated;

do $$
begin
  if to_regclass('storage.buckets') is null or to_regclass('storage.objects') is null then
    return;
  end if;

  insert into storage.buckets(id, name, public, file_size_limit, allowed_mime_types)
  values ('ads-creatives', 'ads-creatives', false, 26214400,
          array['image/jpeg','image/png','image/webp','video/mp4','video/quicktime'])
  on conflict (id) do update set public = false,
    file_size_limit = excluded.file_size_limit, allowed_mime_types = excluded.allowed_mime_types;

  execute $policy$create policy nc_ads_creative_read on storage.objects for select to authenticated
    using (bucket_id = 'ads-creatives' and public.ads_creative_storage_access(name, false))$policy$;
  execute $policy$create policy nc_ads_creative_insert on storage.objects for insert to authenticated
    with check (bucket_id = 'ads-creatives' and public.ads_creative_storage_access(name, true))$policy$;
  execute $policy$create policy nc_ads_creative_read_guard on storage.objects as restrictive for select to authenticated
    using (bucket_id <> 'ads-creatives' or public.ads_creative_storage_access(name, false))$policy$;
  execute $policy$create policy nc_ads_creative_insert_guard on storage.objects as restrictive for insert to authenticated
    with check (bucket_id <> 'ads-creatives' or public.ads_creative_storage_access(name, true))$policy$;
  execute $policy$create policy nc_ads_creative_update_guard on storage.objects as restrictive for update to authenticated
    using (bucket_id <> 'ads-creatives') with check (bucket_id <> 'ads-creatives')$policy$;
  execute $policy$create policy nc_ads_creative_delete_guard on storage.objects as restrictive for delete to authenticated
    using (bucket_id <> 'ads-creatives')$policy$;
  execute $policy$create policy nc_ads_creative_anon_guard on storage.objects as restrictive for all to anon
    using (bucket_id <> 'ads-creatives') with check (bucket_id <> 'ads-creatives')$policy$;
end
$$;

notify pgrst, 'reload schema';
commit;
