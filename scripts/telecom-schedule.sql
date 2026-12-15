-- Run once per reviewed environment after deploying telecom-worker.
-- Does not enable orders: the owner starts charging from the console.
-- Configure both names in Vault. The key is 32 random bytes (64 lowercase hex);
-- the worker checks it through telecom_worker_key, so an Edge copy is optional.
do $schedule$
declare base_url text; tick_key text;
begin
  select decrypted_secret into strict base_url from vault.decrypted_secrets where name='telecom_project_url';
  select decrypted_secret into strict tick_key from vault.decrypted_secrets where name='telecom_worker_secret';
  if base_url !~ '^https://[a-z0-9]{20}[.]supabase[.]co$' or tick_key !~ '^[0-9a-f]{64}$'
  then raise exception 'Check the project URL and worker secret'; end if;
  perform cron.schedule('naturecare-telecom-v1','15 seconds',$tick$
    select net.http_post(
      url:=(select decrypted_secret from vault.decrypted_secrets where name='telecom_project_url'
             and decrypted_secret ~ '^https://[a-z0-9]{20}[.]supabase[.]co$') || '/functions/v1/telecom-worker',
      headers:=jsonb_build_object('Content-Type','application/json','x-telecom-key',
        (select decrypted_secret from vault.decrypted_secrets where name='telecom_worker_secret')),
      body:='{}'::jsonb, timeout_milliseconds:=35000
    ) where exists(select 1 from naturecare_private.telecom_dispatch where next_at<=now())
       or exists(select 1 from naturecare_private.telecom_connectors where live
                 and (checked_at is null or checked_at<now()-interval '90 seconds'));
  $tick$);
end $schedule$;
