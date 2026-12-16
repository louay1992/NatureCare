-- The customer app, phase 3 (docs/customer-app-plan.ar.md §5.1; acceptance A15): where her order can go.
--
-- customer_places(code) lists, for the customer linked to that store, every active province and area: the area's fee
-- (with the shipping wage where a shipping company carries it), whether the door option exists there and its fee, how the
-- order travels (delivery or shipping, and the company), and whether the area is served now (an active captain with a
-- warehouse, or a shipping company). Nothing about captains or stock.
--
-- A customer quote for an area that is not served now is refused with the area's name, before anything is priced, so the
-- customer never confirms an order that cannot be delivered.

create function naturecare_private.area_served(p_area uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.delivery_areas a
    left join public.captains c on c.id = a.captain_id and c.active
    left join public.warehouses w on w.id = c.warehouse_id
    where a.id = p_area and a.active
      and ((a.fulfillment_mode = 'shipping' and a.shipping_company_id is not null) or w.id is not null))
$$;

create function public.customer_places(p_code text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  me uuid := naturecare_private.customer_required();
  target uuid := naturecare_private.store_by_code(p_code);
  s public.commerce_settings;
begin
  if target is null or target is distinct from naturecare_private.customer_link_store(me) then
    raise exception 'NOT_LINKED' using errcode = '42501', detail = 'هذا المعرض غير معرضك.';
  end if;
  select * into s from public.commerce_settings where id;
  return pg_catalog.jsonb_build_object('door_fee', coalesce(s.door_delivery_fee, 0),
    'provinces', coalesce((select pg_catalog.jsonb_agg(pg_catalog.jsonb_build_object('id', p.id, 'name', p.name, 'areas', areas) order by p.name)
      from public.delivery_provinces p
      cross join lateral (select pg_catalog.jsonb_agg(pg_catalog.jsonb_strip_nulls(pg_catalog.jsonb_build_object('id', a.id, 'name', a.name,
          'fee', naturecare_private.area_customer_fee(a),
          'fulfillment', coalesce(a.fulfillment_mode, 'delivery'),
          'shipping_company', case when a.fulfillment_mode = 'shipping' then (select k.name from public.shipping_companies k where k.id = a.shipping_company_id) end,
          'door', coalesce(a.fulfillment_mode, 'delivery') <> 'shipping' and coalesce(s.door_delivery_enabled, false),
          'served', naturecare_private.area_served(a.id))) order by a.name) areas
        from public.delivery_areas a where a.province_id = p.id and a.active) x
      where p.active and areas is not null), '[]'::jsonb));
end $$;

-- An area nobody serves now refuses a customer quote, by name.
create function naturecare_private.customer_area_check(p_area uuid) returns void
language plpgsql stable security definer set search_path = '' as $$
begin
  if not naturecare_private.area_served(p_area) then
    raise exception 'AREA_UNSERVED' using errcode = '55000',
      detail = 'لا يصل التوصيل إلى ' || coalesce((select name from public.delivery_areas where id = p_area), 'هذه المنطقة') || ' الآن. اختر منطقة أخرى.';
  end if;
end $$;

do $$
declare
  def text := pg_catalog.pg_get_functiondef('public.customer_quote_order(text,uuid,uuid,jsonb,jsonb)'::regprocedure);
  needle text := $a$  seller := naturecare_private.customer_seller_begin(target);
$a$;
begin
  if (pg_catalog.length(def) - pg_catalog.length(pg_catalog.replace(def, needle, ''))) / pg_catalog.length(needle) <> 1 then
    raise exception 'customer places: the text to patch in customer_quote_order was not found exactly once';
  end if;
  execute pg_catalog.replace(def, needle, $a$  perform naturecare_private.customer_area_check(p_area);
$a$ || needle);
end $$;

revoke all on function naturecare_private.area_served(uuid), naturecare_private.customer_area_check(uuid) from public, anon, authenticated;
revoke all on function public.customer_places(text) from public, anon;
grant execute on function public.customer_places(text) to authenticated, service_role;
