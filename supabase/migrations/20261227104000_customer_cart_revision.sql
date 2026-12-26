-- A cart saved from another device since (CART_REVISION) was refused with 40001, serialization_failure. PostgREST takes that
-- code for a conflict of its own and runs the call again, with no limit: the same refusal, hundreds of times a second,
-- even after the browser has gone (seen on PostgREST 14.1 in scripts/customer-lab). The refusal is the application's own:
-- it now carries P0001, which PostgREST answers at once. The name CART_REVISION, which the app reads, stays.
-- Only the errcode differs from 20261216120000; grants stay as they are. Rollback: run that file's function again.
create or replace function public.customer_cart_save(p_code text, p_items jsonb, p_revision integer) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.customer_required();
  target uuid := naturecare_private.store_by_code(p_code);
  items jsonb := naturecare_private.customer_cart_items(p_items);
  saved integer;
begin
  if target is null or target is distinct from naturecare_private.customer_link_store(me) then
    raise exception 'NOT_LINKED' using errcode = '42501', detail = 'هذه السلة لمعرض غير معرضك.';
  end if;
  if naturecare_private.store_public(target) ->> 'status' <> 'open' then
    raise exception 'STORE_CLOSED' using errcode = '55000', detail = 'المعرض لا يستقبل طلبات الآن.';
  end if;
  if items is null then raise exception 'CART_ITEMS' using errcode = '22023', detail = 'السلة غير صالحة.'; end if;
  insert into public.customer_carts as c(customer_id, store_id, items, revision)
  values (me, target, items, 1)
  on conflict (customer_id, store_id) do update set items = excluded.items, revision = c.revision + 1, updated_at = pg_catalog.now()
    where c.revision = coalesce(p_revision, -1)
  returning revision into saved;
  if saved is null or (saved = 1 and coalesce(p_revision, -1) <> 0) then
    raise exception 'CART_REVISION' using errcode = 'P0001', detail = 'تغيّرت السلة من جهاز آخر. حدّث الصفحة.';
  end if;
  return pg_catalog.jsonb_build_object('items', items, 'revision', saved);
end $$;
