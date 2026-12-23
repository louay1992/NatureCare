-- Indexes for the columns production searches without one (pg_stat_user_tables and the foreign keys, read on 23 December
-- 2026), and two copies removed. tests/scale-indexes.test.cjs keeps the list.
--
-- Only what is searched: the advisor names 268 foreign keys without an index, but most belong to small lists or to columns
-- nothing filters by, and each index slows every write and takes memory from the few that matter.
--
-- A plain CREATE INDEX: these tables hold at most a few thousand rows today, so each takes milliseconds. On a project whose
-- tables are large, create them first by hand with CONCURRENTLY; the file then finds them.

-- The unique price_requests_one_pending is the same index on the same rows; captain_payments_recent starts with captain_id.
-- They go first: a drop takes a stronger lock than a new index, and taking it later could meet a write half way.
drop index if exists public.price_requests_pending_order;
drop index if exists public.idx_captain_payments_captain_id;

-- Points: a returned order, or a correction, looks for its lot.
create index if not exists marketer_point_lots_order_ref on naturecare_private.marketer_point_lots (order_ref) where order_ref is not null;
create index if not exists marketer_point_lots_adjustment on naturecare_private.marketer_point_lots (adjustment_ref) where adjustment_ref is not null;
-- The history of one pickup, and the captain a pickup was delivered by or handed from.
create index if not exists pickup_events_withdrawal on naturecare_private.pickup_events (withdrawal_id, created_at);
create index if not exists withdrawals_delivered_by on naturecare_private.withdrawals (delivered_by_captain) where delivered_by_captain is not null;
create index if not exists withdrawals_handoff_from on naturecare_private.withdrawals (handoff_from) where handoff_from is not null;
-- Decisions and follow-ups of an order. followups_tick asks every few minutes for the open ones that are due, whoever the
-- captain is; the existing order_followups_due starts with the captain.
create index if not exists order_decisions_order on naturecare_private.order_decisions (order_id);
create index if not exists order_decisions_captain on naturecare_private.order_decisions (captain_id);
create index if not exists order_followups_order on naturecare_private.order_followups (order_id);
create index if not exists order_followups_open_due on naturecare_private.order_followups (due_at) where status = 'open';
-- Price requests of an order, decided ones included.
create index if not exists price_requests_order on public.price_requests (order_id);
-- Notices that name an order or a product.
create index if not exists marketer_notices_order on naturecare_private.marketer_notices (order_id) where order_id is not null;
create index if not exists marketer_notices_product on naturecare_private.marketer_notices (product_id) where product_id is not null;
-- A captain's balance adds up his reward deliveries and his incentive entries.
create index if not exists reward_delivery_payments_captain on naturecare_private.reward_delivery_payments (captain_id, created_at);
create index if not exists captain_incentive_ledger_captain on naturecare_private.captain_incentive_ledger (captain_id);
-- The console opens with the last 100 payments and the last 100 admin notices. The existing indexes start with a captain.
create index if not exists captain_payments_created on public.captain_payments (created_at desc);
create index if not exists notifications_audience_created on public.notifications (audience, created_at desc);
