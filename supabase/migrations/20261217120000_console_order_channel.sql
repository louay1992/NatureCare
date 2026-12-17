-- The console's orders show and filter where an order came from (docs/customer-app-plan.ar.md, §5.6 and phase 3:
-- «فلتر قناة الإدخال»). An order the customer confirmed herself from the NatureCare store carries
-- orders.entry_channel = 'customer' and her account (20261216140000); every other order is 'seller'.
--
-- * order_row (behind admin_order_directory, admin_order_details and the export) adds entry_channel and, for a customer
--   order, the account that confirmed it: {id, name, phone}. The order's own customer_name/phone stay the recipient's.
-- * order_matches takes a new filter key 'channel': '' or absent for all, 'customer' or 'seller'. Anything else is refused
--   with CHANNEL, so a typo never silently shows every order.
--
-- Both are wrapped the way earlier features wrapped them (rename, then a new function that calls the previous one).

alter function naturecare_private.order_row(public.orders) rename to order_row_before_channel;
create function naturecare_private.order_row(o public.orders) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.order_row_before_channel(o) || jsonb_build_object(
    'entry_channel', o.entry_channel,
    'customer_account', (select jsonb_build_object('id', a.id, 'name', a.name, 'phone', a.phone)
      from public.customer_accounts a where a.id = o.customer_account_id))
$$;

alter function naturecare_private.order_matches(public.orders, jsonb) rename to order_matches_before_channel;
create function naturecare_private.order_matches(o public.orders, f jsonb) returns boolean
language plpgsql stable security definer set search_path = '' as $$
declare channel text := nullif(pg_catalog.btrim(coalesce(f ->> 'channel', '')), '');
begin
  if channel is not null and channel not in ('customer', 'seller') then
    raise exception 'CHANNEL: unknown order channel %', channel using errcode = '22023';
  end if;
  if channel is not null and o.entry_channel is distinct from channel then return false; end if;
  return naturecare_private.order_matches_before_channel(o, f - 'channel');
end $$;

revoke all on function naturecare_private.order_row(public.orders), naturecare_private.order_row_before_channel(public.orders),
  naturecare_private.order_matches(public.orders, jsonb), naturecare_private.order_matches_before_channel(public.orders, jsonb)
  from public, anon, authenticated;

notify pgrst, 'reload schema';
