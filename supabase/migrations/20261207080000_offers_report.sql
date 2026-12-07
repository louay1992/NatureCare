-- The console's cost report of offers and gifts (docs/offers-variants-plan.ar.md, phase 7; docs/offers-report.ar.md).
--
-- The administration bears every offer: the discount it gives off its console price, and the pieces it gives away
-- (1+1 and 2+1, a gift with a product, the basket gift). The report reads the order lines' own offer stamps, so an offer
-- edited or ended later still reports what it gave:
--   * discount: (regular_admin_price - admin_price) on the lines sold with a discount;
--   * free pieces: their console price (the stamp's regular_admin_price) and their cost (order_item_capital.cost, the
--     product's cost when the order was placed);
--   * sold pieces and sales: the offer's other lines (paid, trigger, discount, counted in a basket) at the unit price
--     the customer paid.
-- Every amount counts net pieces (after the wallet returns), never a cancelled or returned order. The period reads the
-- order's date ([from, to), either end open); delivered_only keeps the delivered orders alone.
begin;
set local lock_timeout = '5s';

create function public.admin_offer_report(p jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_from timestamptz; v_to timestamptz; v_done boolean; result jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح: تقرير العروض للإدارة'; end if;
  if p is null or jsonb_typeof(p) <> 'object' then p := '{}'::jsonb; end if;
  begin
    v_from := nullif(p ->> 'from', '')::timestamptz;
    v_to := nullif(p ->> 'to', '')::timestamptz;
  exception when invalid_datetime_format or datetime_field_overflow or invalid_parameter_value then
    raise exception 'تاريخ غير صالح في فترة التقرير';
  end;
  if v_from is not null and v_to is not null and v_from >= v_to then raise exception 'بداية الفترة بعد نهايتها'; end if;
  v_done := coalesce(p -> 'delivered_only' = 'true'::jsonb, false);

  with l as (
    select i.offer ->> 'id' offer_id, i.order_id, coalesce(i.offer ->> 'role', '') = 'free' free,
      i.qty - i.wallet_returned_qty n, i.unit_price, i.offer, coalesce(c.cost, 0) unit_cost,
      coalesce(f.kind, i.offer ->> 'kind', 'discount') kind, coalesce(f.title, i.offer ->> 'title', '') title,
      case when f.id is null then 'ended' else naturecare_private.offer_status(f) end status
    from public.order_items i
      join public.orders o on o.id = i.order_id
      left join public.order_item_capital c on c.item_id = i.id
      left join public.product_offers f on f.id::text = i.offer ->> 'id'
    where i.offer ? 'id' and i.qty > i.wallet_returned_qty and o.status not in ('cancelled', 'returned')
      and (not v_done or o.status = 'delivered')
      and (v_from is null or o.created_at >= v_from) and (v_to is null or o.created_at < v_to)
  ), m as (
    select l.offer_id, l.order_id, l.kind, l.title, l.status,
      case when l.free then 0 else l.n end sold,
      case when l.free then 0 else l.unit_price * l.n end sales,
      case when coalesce(l.offer ->> 'role', '') = 'discount' then greatest(coalesce((l.offer ->> 'regular_admin_price')::numeric, 0)
        - coalesce((l.offer ->> 'admin_price')::numeric, 0), 0) * l.n else 0 end discount,
      case when l.free then l.n else 0 end free_units,
      case when l.free then coalesce((l.offer ->> 'regular_admin_price')::numeric, 0) * l.n else 0 end free_value,
      case when l.free then l.unit_cost * l.n else 0 end free_cost
    from l
  )
  select jsonb_build_object('from', v_from, 'to', v_to, 'delivered_only', v_done,
    'totals', (select jsonb_build_object('orders', count(distinct m.order_id), 'sold_units', coalesce(sum(m.sold), 0),
        'sales', coalesce(sum(m.sales), 0), 'discount', coalesce(sum(m.discount), 0), 'free_units', coalesce(sum(m.free_units), 0),
        'free_value', coalesce(sum(m.free_value), 0), 'free_cost', coalesce(sum(m.free_cost), 0)) from m),
    'kinds', (select coalesce(jsonb_agg(to_jsonb(k) order by array_position(array['discount', 'bundle', 'gift', 'basket'], k.kind), k.kind), '[]'::jsonb)
      from (select m.kind, count(distinct m.offer_id) offers, count(distinct m.order_id) orders, sum(m.sold) sold_units, sum(m.sales) sales,
          sum(m.discount) discount, sum(m.free_units) free_units, sum(m.free_value) free_value, sum(m.free_cost) free_cost
        from m group by m.kind) k),
    'offers', (select coalesce(jsonb_agg(to_jsonb(x) order by x.discount + x.free_value desc, x.title, x.id), '[]'::jsonb)
      from (select m.offer_id id, m.kind, m.title, m.status, count(distinct m.order_id) orders, sum(m.sold) sold_units,
          sum(m.sales) sales, sum(m.discount) discount, sum(m.free_units) free_units, sum(m.free_value) free_value,
          sum(m.free_cost) free_cost
        from m group by m.offer_id, m.kind, m.title, m.status) x))
  into result;
  return result;
end $$;

revoke all on function public.admin_offer_report(jsonb) from public, anon;
grant execute on function public.admin_offer_report(jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
