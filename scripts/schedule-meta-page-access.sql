-- Optional deployment step, never run by a migration or a preview build.
-- Supply the local project ref and META_ADS_ACCESS_WORKER_KEY via Vault.
-- The cron definition contains neither secret. The worker only reads Meta.
begin;
create or replace function naturecare_private.ads_page_access_tick() returns void
language plpgsql security invoker set search_path = '' as $$
declare project_ref text; worker_key text;
begin
  if not exists (
    select 1 from naturecare_private.ads_page_access a
    join naturecare_private.ads_pages p on p.id=a.page_id and p.owner_id=a.owner_id
    join naturecare_private.ads_settings s on s.id and s.enabled and not s.simulation
      and s.execution_partner_account is null and s.primary_ad_account_id=a.ad_account
      and s.execution_version=a.execution_version
    where a.due<=now() and p.status in ('pending','verification','awaiting_meta')
      and not p.simulated and p.meta_discovered_id=a.meta_id and public.ads_meta_eligible(a.owner_id)
  ) then return; end if;
  select decrypted_secret into project_ref from vault.decrypted_secrets where name='ads_access_project_ref';
  select decrypted_secret into worker_key from vault.decrypted_secrets where name='ads_access_worker_key';
  if project_ref is null or project_ref !~ '^[a-z0-9]{20}$' or worker_key is null or length(worker_key)<32 then
    raise exception 'Missing Page access worker configuration';
  end if;
  perform net.http_post(
    url := 'https://'||project_ref||'.supabase.co/functions/v1/ads-meta-connect',
    headers := jsonb_build_object('Content-Type','application/json','x-access-worker',worker_key),
    body := '{}'::jsonb, timeout_milliseconds := 50000);
end $$;
revoke all on function naturecare_private.ads_page_access_tick() from public, anon, authenticated, service_role;
select cron.schedule('naturecare-meta-page-access', '20 seconds', 'select naturecare_private.ads_page_access_tick()');
commit;
-- Disable by unscheduling naturecare-meta-page-access and switching off META_ADS_AUTO_REQUEST.
