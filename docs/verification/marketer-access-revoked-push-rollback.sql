-- Rollback of 20261219190000_marketer_access_revoked_push.sql (the silent access_revoked push).
-- The migration is additive only: no existing function, policy or grant changed, so the way back is to drop what it
-- added. Safe to run twice. Run it on preview first, then production, only with the owner's go-ahead.
--
-- After it: suspensions, team moves, stopped teams or sales records and access recoveries work exactly as before and
-- queue no signal. A new marketer app calls marketer_enable_access_signal after binding and ignores its PGRST202 (the
-- call is fire-and-forget in tracking.ts); it learns of a revocation at its next sync, as before the migration.
-- send-push answers an access_revoked request with NATIVE_MIGRATION_REQUIRED (marketer_access_signal_targets is gone),
-- and nothing calls it any more once the triggers are dropped.

drop trigger if exists nc_membership_access_revoked on public.marketer_memberships;
drop trigger if exists nc_team_access_revoked on public.sales_teams;
drop trigger if exists nc_marketer_record_access_revoked on public.marketers;
drop trigger if exists nc_recovery_access_revoked on naturecare_private.access_recoveries;
drop trigger if exists nc_reset_access_signal on public.native_push_devices;

drop function if exists naturecare_private.membership_access_revoked();
drop function if exists naturecare_private.team_access_revoked();
drop function if exists naturecare_private.marketer_record_access_revoked();
drop function if exists naturecare_private.recovery_access_revoked();
drop function if exists naturecare_private.push_access_revoked(uuid);
drop function if exists naturecare_private.reset_access_signal();
drop function if exists public.marketer_access_signal_targets(uuid);
drop function if exists public.marketer_enable_access_signal(uuid, uuid);

alter table public.native_push_devices drop column if exists access_signal;

notify pgrst, 'reload schema';
