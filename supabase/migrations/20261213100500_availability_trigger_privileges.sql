-- The product availability triggers (20261213100000) were left executable by PUBLIC, and so by anon and authenticated.
-- A trigger function cannot be called directly and firing a trigger does not check EXECUTE, so, like the project's
-- other private trigger functions (20261212010000_advisor_hardening.sql), only their owner keeps it.
-- Non-destructive: no table, row or trigger changes.
begin;

revoke all on function naturecare_private.availability_on_stock() from public, anon, authenticated;
revoke all on function naturecare_private.close_supply_claims_on_order() from public, anon, authenticated;
revoke all on function naturecare_private.supply_claim_on_hold() from public, anon, authenticated;
revoke all on function naturecare_private.close_ready_balance_claims() from public, anon, authenticated;

commit;
