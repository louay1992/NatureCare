-- The regular, trusted customer in the console (owner, 6 December 2026, after 20261206110000):
-- «عرض سريع «زبائن دائمون» في قائمة الطلبات باللوحة» and «عدد الطلبات المسلَّمة للزبون في تلميح الوسم، يظهر للإدارة وحدها».
--
-- * naturecare_private.order_delivered_count: how many of the customer's other orders (the same phone) were delivered.
--   order_trusted is now "two or more" of that count, so the mark and the number never disagree.
-- * The console's rows and the order in full (order_row, behind admin_order_directory, admin_order_details and
--   admin_order_export, which only the administration may call) carry «delivered_count». The captain's and the
--   marketer's lists keep the mark alone.
-- * The console list filter «trusted»: true keeps only the orders whose customer is regular and trusted.
begin;
set local lock_timeout = '5s';

-- No access check: callers check who may see the order.
create function naturecare_private.order_delivered_count(p_order uuid) returns integer
language sql stable security definer set search_path = '' as $$
  select count(*)::integer
  from public.orders me
  join public.orders x on public.norm_phone(x.customer_phone) = public.norm_phone(me.customer_phone) and x.id <> me.id
  where me.id = p_order and public.norm_phone(me.customer_phone) <> '' and x.status = 'delivered'
$$;

create or replace function naturecare_private.order_trusted(p_order uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select naturecare_private.order_delivered_count(p_order) >= 2
$$;

-- The console: the count is worked out once for the mark and the number.
create or replace function naturecare_private.order_row(o public.orders) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.order_row_before_duplicates(o) || jsonb_build_object(
    'duplicates', naturecare_private.order_duplicate_json(o.id, true),
    'trusted_customer', c.n >= 2,
    'delivered_count', c.n)
  from (select naturecare_private.order_delivered_count(o.id) n) c
$$;

-- The console list filters «duplicate» (20261206100000) and «trusted».
create or replace function naturecare_private.order_matches(o public.orders, f jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select naturecare_private.order_matches_before_duplicates(o, f - 'duplicate' - 'trusted')
    and (coalesce(f ->> 'duplicate', '') <> 'true' or exists (select 1 from naturecare_private.order_duplicates(array[o.id])))
    and (coalesce(f ->> 'trusted', '') <> 'true' or naturecare_private.order_trusted(o.id))
$$;

revoke all on function naturecare_private.order_delivered_count(uuid), naturecare_private.order_trusted(uuid),
  naturecare_private.order_row(public.orders), naturecare_private.order_matches(public.orders, jsonb)
  from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
