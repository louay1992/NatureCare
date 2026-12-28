-- Revert the owner health UI first. This removes only the read-only snapshot and
-- its private calendar helper. No schedules, extensions, business data or grants
-- on existing objects are changed. Reapply the matching migration to restore.
begin;
drop function if exists public.owner_system_health();
drop function if exists owner_private.health_schedule(text,timestamptz,timestamptz);
commit;
