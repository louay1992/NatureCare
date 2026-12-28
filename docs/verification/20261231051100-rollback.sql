-- Revert 20261231051100_owner_app_timing.sql after reverting its clients.
-- Drops only the disposable timing bins and throttle keys, never operational records.
begin;
set local lock_timeout='5s';
drop function public.owner_app_timings();
drop function public.customer_record_app_timings(text,text,jsonb);
drop function public.record_app_timings(text,text,text,jsonb);
drop function naturecare_private.collect_app_timings(text,text,text,jsonb);
drop table naturecare_private.app_timing_bins,naturecare_private.app_timing_rate;
commit;
