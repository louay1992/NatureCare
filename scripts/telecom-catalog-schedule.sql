-- Run on the primary project only. Each ticket can refresh the catalog once.
-- This job cannot invoke the financial worker or access private credentials.
select cron.schedule('naturecare-telecom-catalog-v1','* * * * *',$job$
 with ticket as (
  insert into naturecare_private.telecom_ticks(expires_at)
   select now()+interval '45 seconds' where public.telecom_channels()<>'[]'::jsonb
  on conflict(singleton) do update set nonce=gen_random_uuid(),expires_at=excluded.expires_at returning nonce
 )
 select net.http_post(url:='https://kppfaheorfkpifihjcpw.supabase.co/functions/v1/telecom-worker',
  headers:=jsonb_build_object('Content-Type','application/json'),
  body:=jsonb_build_object('action','catalog_tick','nonce',nonce),timeout_milliseconds:=30000) from ticket;
$job$);
