-- Rollback of 20261224050000_customer_push.sql: removes the customer web push and nothing else
-- (tests/customer-push-rollback.test.cjs). The staff push (push_subscriptions, push_config, send-push) is untouched.
-- Turn the minute job off first if it was turned on; the block below does it when pg_cron is there.
-- Also undeploy the customer-push edge function if it was deployed.

do $off$
begin
  if pg_catalog.to_regclass('cron.job') is not null then
    execute $q$select cron.unschedule(jobid) from cron.job where jobname = 'naturecare-customer-push'$q$;
  end if;
end $off$;

drop trigger if exists customer_push_order on public.orders;
drop trigger if exists customer_push_followup_insert on naturecare_private.order_followups;
drop trigger if exists customer_push_followup_update on naturecare_private.order_followups;
drop function if exists naturecare_private.trg_customer_push_order();
drop function if exists naturecare_private.trg_customer_push_followup();
drop function if exists naturecare_private.customer_push_schedule(boolean);
drop function if exists naturecare_private.customer_push_tick();
drop function if exists public.customer_push_settle(jsonb);
drop function if exists public.customer_push_claim(integer);
drop function if exists naturecare_private.customer_push_queue(uuid, uuid, text, text);
drop function if exists naturecare_private.customer_push_due(text, timestamptz);
drop function if exists public.customer_push_status(text);
drop function if exists public.customer_remove_push_subscription(text);
drop function if exists public.customer_save_push_subscription(text, text, text, text);
drop table if exists naturecare_private.customer_push_errors;
drop table if exists naturecare_private.customer_push_outbox;
drop table if exists naturecare_private.customer_push_subscriptions;
drop table if exists naturecare_private.customer_push_settings;
