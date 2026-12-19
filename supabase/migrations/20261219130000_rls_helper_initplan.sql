-- Evaluate the row-level security helpers once per statement instead of once per row.
--
-- These 32 permissive policies called public.is_admin(), public.my_captain_id() and public.my_warehouse_id() per row.
-- The helpers are STABLE SECURITY DEFINER functions with their own search_path, so the planner cannot inline them and
-- ran each one (and the session, subscription and runtime checks inside it) for every row it filtered: a captain's
-- notifications read called is_admin() about 100,000 times to return 150 rows. Wrapping each call in a scalar
-- subquery makes it an InitPlan computed once per statement, and lets an equality such as captain_id = (select …)
-- use an index.
--
-- Only the expressions change. ALTER POLICY keeps every policy's name, table, roles, command and permissive kind, and
-- each expression keeps exactly the same logic. A STABLE function returns the same value for every row of one
-- statement, so who may read or write what is unchanged; tests/rls-helper-initplan.test.cjs compares every role's
-- reads, writes, allows and denials before and after, through revoked access, maintenance and an expired subscription.
-- The restrictive owner_runtime_required and subscription_required policies, cap_products and settings_read already
-- use the wrapped form.

-- Administrators: full access policies.
alter policy admins_admin_all on public.admins
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy admin_all on public.captain_payments
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy admin_all on public.captains
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy carriers_admin on public.carriers
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy admin_all on public.marketer_payments
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy admin_all on public.marketers
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy ev_admin on public.order_events
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy admin_all on public.order_item_capital
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy admin_all on public.order_items
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy admin_all on public.orders
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy admin_all on public.products
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy admin_all on public.stock
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy admin_all on public.stock_invoice_items
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy admin_all on public.stock_invoices
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy mv_admin on public.stock_movements
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy admin_all on public.warehouses
  using ((select public.is_admin())) with check ((select public.is_admin()));
alter policy settings_admin on public.settings
  using (key <> 'usd_exchange_rate' and (select public.is_admin()))
  with check (key <> 'usd_exchange_rate' and (select public.is_admin()));

-- Administrators: read or delete only (these policies have no WITH CHECK).
alter policy cpay_admin on public.carrier_payments using ((select public.is_admin()));
alter policy cpay_admin_del on public.carrier_payments using ((select public.is_admin()));
alter policy cust_admin on public.customers using ((select public.is_admin()));
alter policy sev_admin on public.shipment_events using ((select public.is_admin()));
alter policy n_admin on public.notifications using (audience = 'admin' and (select public.is_admin()));

-- Captains: their own rows.
alter policy cap_payments on public.captain_payments using (captain_id = (select public.my_captain_id()));
alter policy cap_self on public.captains using (id = (select public.my_captain_id()));
alter policy cap_orders on public.orders using (captain_id = (select public.my_captain_id()));
alter policy n_captain on public.notifications
  using (audience = 'captain' and captain_id = (select public.my_captain_id()));
alter policy pr_select on public.price_requests
  using ((select public.is_admin()) or captain_id = (select public.my_captain_id()));
-- Lines and events of the captain's orders: the IN subquery ran my_captain_id() for every order it scanned.
alter policy cap_order_items on public.order_items
  using (order_id in (select orders.id from public.orders where orders.captain_id = (select public.my_captain_id())));
alter policy ev_captain on public.order_events
  using (order_id in (select orders.id from public.orders where orders.captain_id = (select public.my_captain_id())));

-- Captains: their warehouse.
alter policy cap_stock on public.stock using (warehouse_id = (select public.my_warehouse_id()));
alter policy mv_captain on public.stock_movements using (warehouse_id = (select public.my_warehouse_id()));
alter policy cap_wh on public.warehouses using (id = (select public.my_warehouse_id()));
