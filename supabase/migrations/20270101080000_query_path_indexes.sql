-- Execute as one migration in the transactional runner. Restore the caller's lock
-- budget on success. A busy table aborts the transaction instead of waiting.
do $indexes$
declare prev text := current_setting('lock_timeout');
begin
perform set_config('lock_timeout', '750ms', true);
-- FK probes on operational tables. The address, transfer and historical import
-- tables are not part of this migration. Sparse links do not index null rows.
create index membership_events_team_at on naturecare_private.membership_events(team_id, at desc, id desc);
create index membership_events_from_team on naturecare_private.membership_events(from_team_id) where from_team_id is not null;
create index staff_accounts_by_province on naturecare_private.staff_accounts(province_id);
create index marketer_notices_by_pickup on naturecare_private.marketer_notices(pickup_id) where pickup_id is not null;
create index marketer_notices_by_campaign on naturecare_private.marketer_notices(ads_campaign_id) where ads_campaign_id is not null;
create index marketer_notices_by_quote on naturecare_private.marketer_notices(ads_quote_id) where ads_quote_id is not null;
create index marketer_notices_by_province on naturecare_private.marketer_notices(province_id) where province_id is not null;
create index leader_notices_by_team on naturecare_private.leader_notices(team_id) where team_id is not null;
-- Exact precedence shared by captain_stock, captain_sale_cards and basket_tiers.
create index product_media_image_first on public.product_media(product_id, (role='card') desc, position, id) where kind='image';

-- A decision may repeat even on the same revision. A synthetic identity keeps
-- identical audit events distinct. Appends also support the legacy 5-value insert.
alter table naturecare_private.design_decisions add column decision_id bigint generated always as identity primary key;
perform set_config('lock_timeout',prev,true);
end $indexes$;
