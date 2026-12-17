-- Run separately, after the worker is deployed and both secrets are in Vault.
-- The function ignores request bodies. The project ref is constrained before building its URL.
do $$
begin
  if (select count(*) from vault.decrypted_secrets where
    (name='campaign_project_ref' and decrypted_secret ~ '^[a-z]{20}$') or
    (name='campaign_worker_key' and length(decrypted_secret)>=32))<>2 then raise exception 'Worker secrets missing'; end if;
  perform cron.schedule('naturecare-campaigns','* * * * *',$schedule$
    select net.http_post(url:='https://'||p.decrypted_secret||'.supabase.co/functions/v1/campaign-worker',
      headers:=jsonb_build_object('Content-Type','application/json','x-campaign-worker',k.decrypted_secret),
      body:='{}'::jsonb,timeout_milliseconds:=120000)
    from vault.decrypted_secrets p cross join vault.decrypted_secrets k
    where p.name='campaign_project_ref' and p.decrypted_secret ~ '^[a-z]{20}$' and k.name='campaign_worker_key'
      and exists(select 1 from naturecare_private.campaign_runs where phase in ('queued','building','monitor') and next_at<=now())
  $schedule$);
end $$;
