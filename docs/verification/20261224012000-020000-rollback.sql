-- Rollback of 20261224012000 to 20261224020000. Each part stands alone. Run only on the owner's decision.
-- The apps fall back by themselves when personal_order_access is gone, and catalogue-companion asks the model each time.
begin;
-- 20261224020000_ai_answer_cache.sql
drop function if exists public.ai_answer_read(text), public.ai_answer_keep(text, jsonb);
drop table if exists naturecare_private.ai_answers;
-- 20261224015000_service_health.sql (the status page then does not know the state of the scheduled jobs)
drop function if exists public.service_health();
-- 20261224014000_job_log_cleanup.sql (unschedule first, if it was scheduled)
--   select cron.unschedule('naturecare-job-log-cleanup');
drop function if exists naturecare_private.job_log_cleanup_schedule(), naturecare_private.job_log_cleanup(integer);
-- 20261224013000_scale_indexes.sql
CREATE INDEX IF NOT EXISTS idx_captain_payments_captain_id ON public.captain_payments USING btree (captain_id);
CREATE INDEX IF NOT EXISTS price_requests_pending_order ON public.price_requests USING btree (order_id) WHERE (status = 'pending'::text);
drop index if exists naturecare_private.marketer_point_lots_order_ref,
  naturecare_private.marketer_point_lots_adjustment,
  naturecare_private.pickup_events_withdrawal,
  naturecare_private.withdrawals_delivered_by,
  naturecare_private.withdrawals_handoff_from,
  naturecare_private.order_decisions_order,
  naturecare_private.order_decisions_captain,
  naturecare_private.order_followups_order,
  naturecare_private.order_followups_open_due,
  public.price_requests_order,
  naturecare_private.marketer_notices_order,
  naturecare_private.marketer_notices_product,
  naturecare_private.reward_delivery_payments_captain,
  naturecare_private.captain_incentive_ledger_captain,
  public.captain_payments_created,
  public.notifications_audience_created;
-- 20261224012000_personal_order_access.sql
drop function if exists public.personal_order_access(boolean);
commit;
