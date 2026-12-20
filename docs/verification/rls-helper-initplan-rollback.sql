-- Safe rollback of supabase/migrations/20261219130000_rls_helper_initplan.sql.
-- Puts the 32 policies back exactly as they were before it (helpers called once per row), keeping their names,
-- roles, commands and permissive kind. It widens and narrows nothing: both forms allow and deny the same rows.
-- tests/rls-helper-initplan.test.cjs checks that it restores every policy character for character.
-- Run it only once the owner decides to undo the migration: preview first, then production, with the md5 guard.
-- 20261219230000_admin_access_guard later replaces admins_admin_all with the read-only admins_admin_read, which keeps
-- the wrapped form and allows no write; once it has run, the statement below finds no policy to restore and is skipped.
begin;
do $$
begin
  if exists (select 1 from pg_catalog.pg_policies where schemaname = 'public' and tablename = 'admins'
             and policyname = 'admins_admin_all') then
    alter policy admins_admin_all on public.admins
      using (is_admin())
      with check (is_admin());
  end if;
end $$;
alter policy admin_all on public.captain_payments
  using (is_admin())
  with check (is_admin());
alter policy admin_all on public.captains
  using (is_admin())
  with check (is_admin());
alter policy carriers_admin on public.carriers
  using (is_admin())
  with check (is_admin());
alter policy admin_all on public.marketer_payments
  using (is_admin())
  with check (is_admin());
alter policy admin_all on public.marketers
  using (is_admin())
  with check (is_admin());
alter policy ev_admin on public.order_events
  using (is_admin())
  with check (is_admin());
alter policy admin_all on public.order_item_capital
  using (is_admin())
  with check (is_admin());
alter policy admin_all on public.order_items
  using (is_admin())
  with check (is_admin());
alter policy admin_all on public.orders
  using (is_admin())
  with check (is_admin());
alter policy admin_all on public.products
  using (is_admin())
  with check (is_admin());
alter policy admin_all on public.stock
  using (is_admin())
  with check (is_admin());
alter policy admin_all on public.stock_invoice_items
  using (is_admin())
  with check (is_admin());
alter policy admin_all on public.stock_invoices
  using (is_admin())
  with check (is_admin());
alter policy mv_admin on public.stock_movements
  using (is_admin())
  with check (is_admin());
alter policy admin_all on public.warehouses
  using (is_admin())
  with check (is_admin());
alter policy settings_admin on public.settings
  using (((key <> 'usd_exchange_rate'::text) AND is_admin()))
  with check (((key <> 'usd_exchange_rate'::text) AND is_admin()));
alter policy cpay_admin on public.carrier_payments
  using (is_admin());
alter policy cpay_admin_del on public.carrier_payments
  using (is_admin());
alter policy cust_admin on public.customers
  using (is_admin());
alter policy sev_admin on public.shipment_events
  using (is_admin());
alter policy n_admin on public.notifications
  using (((audience = 'admin'::text) AND is_admin()));
alter policy cap_payments on public.captain_payments
  using ((captain_id = my_captain_id()));
alter policy cap_self on public.captains
  using ((id = my_captain_id()));
alter policy cap_orders on public.orders
  using ((captain_id = my_captain_id()));
alter policy n_captain on public.notifications
  using (((audience = 'captain'::text) AND (captain_id = my_captain_id())));
alter policy pr_select on public.price_requests
  using ((is_admin() OR (captain_id = my_captain_id())));
alter policy cap_order_items on public.order_items
  using ((order_id IN ( SELECT orders.id
   FROM orders
  WHERE (orders.captain_id = my_captain_id()))));
alter policy ev_captain on public.order_events
  using ((order_id IN ( SELECT orders.id
   FROM orders
  WHERE (orders.captain_id = my_captain_id()))));
alter policy cap_stock on public.stock
  using ((warehouse_id = my_warehouse_id()));
alter policy mv_captain on public.stock_movements
  using ((warehouse_id = my_warehouse_id()));
alter policy cap_wh on public.warehouses
  using ((id = my_warehouse_id()));
commit;
