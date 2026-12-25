-- The guest's places (owner's assignment of 25 December 2026, "Customer store v2"): a guest of an open store picks her
-- area before she gives a phone number. public.customer_store_places(code), for anon and authenticated, answers what
-- public.customer_places answers a linked customer (door_fee, provinces, areas with fee, fulfillment, shipping company,
-- door, served), with no link and no account. A store that is not open (paused, closed, never published, or no such
-- code) is refused with 55000, as the cart save refuses it. customer_places itself is unchanged.
--
-- The fee is naturecare_private.area_customer_fee: the area's delivery_fee plus a shipping area's officer wage. Neither
-- can be missing in the data (both columns are not null, the wage defaults to 0), so an area never comes back without
-- a fee; a 0 is a fee the administration saved. Rollback: docs/verification/customer-chat-rollback.sql.

create function naturecare_private.store_places() returns jsonb
language sql stable security definer set search_path = '' as $$
  select pg_catalog.jsonb_build_object('door_fee', coalesce(s.door_delivery_fee, 0),
    'provinces', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', p.id, 'name', p.name, 'areas', areas) order by p.name)
      from public.delivery_provinces p
      cross join lateral (select pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('id', a.id, 'name', a.name,
          'fee', naturecare_private.area_customer_fee(a),
          'fulfillment', coalesce(a.fulfillment_mode, 'delivery'),
          'shipping_company', case when a.fulfillment_mode = 'shipping' then (select k.name from public.shipping_companies k where k.id = a.shipping_company_id) end,
          'door', coalesce(a.fulfillment_mode, 'delivery') <> 'shipping' and coalesce(s.door_delivery_enabled, false),
          'served', naturecare_private.area_served(a.id))) order by a.name) areas
        from public.delivery_areas a where a.province_id = p.id and a.active) x
      where p.active and areas is not null), '[]'::jsonb))
  from (select 1) one left join public.commerce_settings s on s.id
$$;

create function public.customer_store_places(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare target uuid := naturecare_private.store_by_code(p_code);
begin
  if target is null or naturecare_private.store_public(target) ->> 'status' is distinct from 'open' then
    raise exception 'STORE_CLOSED' using errcode = '55000', detail = 'المعرض لا يستقبل طلبات الآن.';
  end if;
  return naturecare_private.store_places();
end $$;

revoke all on function naturecare_private.store_places() from public, anon, authenticated;
revoke all on function public.customer_store_places(text) from public;
grant execute on function public.customer_store_places(text) to anon, authenticated, service_role;

notify pgrst, 'reload schema';
