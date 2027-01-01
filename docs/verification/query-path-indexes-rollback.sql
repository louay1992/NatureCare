-- Only roll back before anything consumes decision_id. Preserve the audit events.
do $undo$
declare prev text := current_setting('lock_timeout');
begin
perform set_config('lock_timeout','750ms',true);
alter table naturecare_private.design_decisions drop column decision_id;
drop index public.product_media_image_first;
drop index naturecare_private.leader_notices_by_team;
drop index naturecare_private.marketer_notices_by_province;
drop index naturecare_private.marketer_notices_by_quote;
drop index naturecare_private.marketer_notices_by_campaign;
drop index naturecare_private.marketer_notices_by_pickup;
drop index naturecare_private.staff_accounts_by_province;
drop index naturecare_private.membership_events_from_team;
drop index naturecare_private.membership_events_team_at;
perform set_config('lock_timeout',prev,true);
end $undo$;
