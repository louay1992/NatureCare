-- A real guest opening a supervisor's store (https://shop.nature-care.net/s/<code>) got «غير مسموح»: customer_store
-- reads her catalogue as her through naturecare_private.store_views (20261216080000), and member_id() and
-- supervisor_storefront_user() honour that row, but the catalogue also asks naturecare_private.supervisor_sale_team(),
-- which still took the seller only from the caller's session. A guest has none, so the read raised. Marketers' stores
-- were not affected. The tests passed because their guest kept the claims of the supervisor who had called last.
--
-- supervisor_sale_team() now takes the supervisor named in store_views for the current transaction first, as the two
-- others do, and the caller's session otherwise. Nothing else changes: the same checks (subscription, owner runtime,
-- her primary team, her storefront switched on) apply to whichever supervisor it is.

create or replace function naturecare_private.supervisor_sale_team() returns public.sales_teams
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := coalesce(
    (select v.supervisor from naturecare_private.store_views v
      where v.xact = pg_catalog.pg_current_xact_id_if_assigned() and v.supervisor is not null),
    naturecare_private.sales_actor());
  t public.sales_teams;
begin
  if me is null or not public.subscription_is_current() or not public.owner_runtime_available() then
    raise exception 'غير مسموح';
  end if;
  t := naturecare_private.my_primary_team(me);
  if t.id is null then raise exception 'تحتاجين فريقاً معتمداً لتبيعي باسمكِ'; end if;
  if not naturecare_private.supervisor_storefront_enabled(me) then raise exception 'غير مسموح'; end if;
  return t;
end $$;
