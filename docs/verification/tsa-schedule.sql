-- Operator action on a separately approved isolated server only. Never run as a migration.
-- Pin the reviewed project and wallet via transaction-local settings, then run in that transaction.
do $$
declare expected text:=current_setting('naturecare.tsa_project_url',true);
 destination text:=current_setting('naturecare.tsa_wallet',true); actual text;
begin
 if coalesce(expected,'') !~ '^https://[a-z0-9]{20}[.]supabase[.]co$' or
    coalesce(destination,'') !~ '^[A-Za-z0-9_-]{16,128}$' then raise exception 'missing explicit project and wallet'; end if;
 if to_regnamespace('cron') is null or to_regnamespace('net') is null then raise exception 'Missing scheduler extensions'; end if;
 select decrypted_secret into strict actual from vault.decrypted_secrets where name='tsa_project_url';
 if actual is distinct from expected then raise exception 'unexpected project'; end if;
 update naturecare_private.tsa_settings set wallet=destination where id and not enabled
   and (wallet is null or wallet=destination) and not exists(
     select from naturecare_private.tsa_intents where status in ('pending','review'));
 if not found then raise exception 'cannot provision a running or different wallet'; end if;
 perform cron.schedule('naturecare-tsa-incoming','30 seconds','select naturecare_private.tsa_tick()');
end $$;
