-- The shipping officer's wage is paid by the customer (owner, 5 December 2026).
--
-- * «أجر مسؤول الشحن يضاف على الزبون وعلى قيمة الطلب. الإدارة لا تتحمل الأجور.» The wage of a shipping area
--   (delivery_areas.officer_fee) is added to the area's shipping fee in every price the customer is quoted: the
--   marketer's quote (both versions), the administration's member and direct quotes and personal orders. It is part of
--   the order's delivery_fee and total from then on, so the collection bands, the company's amount (cod_amount) and every
--   edit that re-totals the order (items_total + delivery_fee) carry it without further change. The order still keeps
--   the wage itself in orders.officer_fee (trg_order_fulfillment), and a quote names it in «officer_fee».
-- * A personal-order offer that waives the delivery fee waives the area's fee only, never the wage.
-- * The captain keeps the shipping fee and the wage from what the company pays him for the order (he owes NatureCare
--   the products' price only, shipping_deliver), so the administration pays nothing for a cash order. A prepaid order's
--   price, shipping fee and wage included, reached NatureCare; once the company delivers it, the administration hands
--   the officer the order's whole shipping fee (delivery_fee: the area's fee and his wage; owner, 5 December 2026).
--   admin_shipping_overview.officer_fees lists those orders alone with that amount, admin_pay_officer_fees records the
--   hand-over (officer_fee_paid_at) and refuses a cash order.
-- * The catalogues the apps estimate with show the customer's fee (area fee and wage), so an estimate matches its quote.
begin;
set local lock_timeout = '5s';

-- 1) The wage of an area and the fee its customer pays ----------------------------------------------------------------
create function naturecare_private.area_officer_fee(a public.delivery_areas) returns numeric
language sql stable set search_path = '' as $$
  select case when a.fulfillment_mode = 'shipping' then coalesce(a.officer_fee, 0) else 0 end
$$;
create function naturecare_private.area_customer_fee(a public.delivery_areas) returns numeric
language sql stable set search_path = '' as $$
  select a.delivery_fee + naturecare_private.area_officer_fee(a)
$$;
-- A quote built on the area's fee, with the wage added to its shipping fee and its total.
create function naturecare_private.with_officer_fee(q jsonb, p_area uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare w numeric;
begin
  select naturecare_private.area_officer_fee(a) into w from public.delivery_areas a where a.id = p_area;
  if coalesce(w, 0) = 0 then return q; end if;
  return q || jsonb_build_object('delivery_fee', (q->>'delivery_fee')::numeric + w, 'total', (q->>'total')::numeric + w,
    'officer_fee', w);
end $$;
revoke all on function naturecare_private.area_officer_fee(public.delivery_areas), naturecare_private.area_customer_fee(public.delivery_areas),
  naturecare_private.with_officer_fee(jsonb, uuid) from public, anon, authenticated;

-- 2) The three quote builders every order price starts from -------------------------------------------------------
alter function naturecare_private.quote_order(uuid, uuid, uuid, jsonb) rename to quote_order_before_officer_fee;
create function naturecare_private.quote_order(p_member uuid, p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.with_officer_fee(naturecare_private.quote_order_before_officer_fee(p_member, p_province, p_area, p_items), p_area)
$$;

alter function naturecare_private.quote_direct_order(uuid, uuid, jsonb) rename to quote_direct_order_before_officer_fee;
create function naturecare_private.quote_direct_order(p_province uuid, p_area uuid, p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.with_officer_fee(naturecare_private.quote_direct_order_before_officer_fee(p_province, p_area, p_items), p_area)
$$;

alter function naturecare_private.personal_quote(uuid, uuid, jsonb) rename to personal_quote_before_officer_fee;
create function naturecare_private.personal_quote(p_team uuid, p_area uuid, p_items jsonb) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.with_officer_fee(naturecare_private.personal_quote_before_officer_fee(p_team, p_area, p_items), p_area)
$$;

revoke all on function naturecare_private.quote_order(uuid, uuid, uuid, jsonb), naturecare_private.quote_order_before_officer_fee(uuid, uuid, uuid, jsonb),
  naturecare_private.quote_direct_order(uuid, uuid, jsonb), naturecare_private.quote_direct_order_before_officer_fee(uuid, uuid, jsonb),
  naturecare_private.personal_quote(uuid, uuid, jsonb), naturecare_private.personal_quote_before_officer_fee(uuid, uuid, jsonb)
  from public, anon, authenticated;

-- 3) The catalogues the apps estimate with: the customer's fee of each area ------------------------------------------
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.commerce_catalog_before_club()'::regprocedure);
  n := replace(d, '''delivery_fee'',a.delivery_fee)', '''delivery_fee'',naturecare_private.area_customer_fee(a))');
  if n = d then raise exception 'commerce_catalog_before_club: area fee not found'; end if;
  execute n;
  d := pg_get_functiondef('public.personal_order_context(uuid)'::regprocedure);
  n := replace(d, '''delivery_fee'',d.delivery_fee)', '''delivery_fee'',naturecare_private.area_customer_fee(d))');
  if n = d then raise exception 'personal_order_context: area fee not found'; end if;
  execute n;
end $$;

-- 4) The administration hands over the shipping fee of a prepaid order only ---------------------------------------------------
create or replace function public.admin_pay_officer_fees(p_orders uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer; cash bigint;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  select o.order_no into cash from public.orders o where o.id = any(p_orders) and o.fulfillment_type = 'shipping'
    and coalesce(o.payment_method, 'cash') <> 'shamcash_prepaid' and coalesce(o.delivery_fee, 0) > 0 and o.officer_fee_paid_at is null
  order by o.order_no limit 1;
  if cash is not null then
    raise exception 'أجرة الشحن في الطلب % (ومعها أجر المسؤول) يدفعه الزبون ضمن قيمة الطلب ويبقى مع الكابتن؛ الإدارة لا تدفعه', cash; end if;
  update public.orders set officer_fee_paid_at = now()
  where id = any(p_orders) and fulfillment_type = 'shipping' and shipping_stage = 'delivered_by_carrier'
    and payment_method = 'shamcash_prepaid' and coalesce(delivery_fee, 0) > 0 and officer_fee_paid_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.admin_shipping_overview()'::regprocedure);
  n := replace(d, 'count(*) orders, sum(o.officer_fee) total,
        jsonb_agg(o.id) order_ids from public.orders o join public.captains cp on cp.id = o.captain_id
        where o.fulfillment_type = ''shipping'' and o.shipping_stage = ''delivered_by_carrier'' and coalesce(o.officer_fee, 0) > 0
          and o.officer_fee_paid_at is null group by',
    'count(*) orders, sum(o.delivery_fee) total,
        jsonb_agg(o.id) order_ids from public.orders o join public.captains cp on cp.id = o.captain_id
        where o.fulfillment_type = ''shipping'' and o.shipping_stage = ''delivered_by_carrier'' and coalesce(o.delivery_fee, 0) > 0
          and o.officer_fee_paid_at is null and o.payment_method = ''shamcash_prepaid'' group by');
  if n = d then raise exception 'admin_shipping_overview: officer fees not found'; end if;
  execute n;
end $$;

commit;
