-- A customer who ordered before is known by her phone, while she is on the line.
--
-- Why: a new order in the console started from nothing. The employee asked a returning customer for her name, her area
-- and her address again, and could not see that she already had an order on its way.
--
-- What: admin_customer_by_phone(phone), a read for the accounts that may create orders and for no other. For a number
-- that ordered before it returns the name of her newest order; the province, the area, the address and the note of her
-- newest order that has an area (all four from that one order, so they belong together); how many orders are open and
-- how many ended; and her last five orders in short. Any other number, also one still being typed, answers
-- {known: false} and is not an error.
--
-- The number may be written in any form: public.norm_phone, which the orders' index orders_customer_phone_norm_idx is
-- built on, gives +963, 00963, Arabic digits, spaces and dashes one form. No new index, no new table, nothing written.
--
-- To go back: drop function public.admin_customer_by_phone(text);
create function public.admin_customer_by_phone(p_phone text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_phone text := public.norm_phone(p_phone); answer jsonb;
begin
  if not public.console_can_access('orders', true) then raise sqlstate 'PT403' using message = 'غير مسموح'; end if;
  if v_phone !~ '^0[0-9]{8,9}$' then return jsonb_build_object('known', false, 'phone', v_phone); end if;
  with hers as materialized (
    select o.id, o.order_no, o.status, o.created_at, o.total, o.customer_name, o.province_id, o.area_id, o.customer_address, o.note
    from public.orders o where public.norm_phone(o.customer_phone) = v_phone
  ), place as (
    select h.* from hers h order by (h.area_id is not null) desc, h.created_at desc, h.id desc limit 1
  ), latest as (
    select h.* from hers h order by h.created_at desc, h.id desc limit 5
  )
  select jsonb_build_object('known', true, 'phone', v_phone,
      'name', (select l.customer_name from latest l order by l.created_at desc, l.id desc limit 1),
      'province_id', p.province_id, 'province', (select v.name from public.delivery_provinces v where v.id = p.province_id),
      'area_id', p.area_id, 'area', (select a.name from public.delivery_areas a where a.id = p.area_id),
      'address', p.customer_address, 'note', p.note,
      'first_order_at', (select min(h.created_at) from hers h), 'last_order_at', (select max(h.created_at) from hers h),
      'open', (select count(*) from hers h where h.status not in ('delivered', 'returned', 'cancelled')),
      'past', (select jsonb_build_object('delivered', count(*) filter (where h.status = 'delivered'),
          'returned', count(*) filter (where h.status = 'returned'), 'cancelled', count(*) filter (where h.status = 'cancelled')) from hers h),
      'orders', (select jsonb_agg(jsonb_build_object('id', l.id, 'order_no', l.order_no, 'status', l.status, 'created_at', l.created_at,
          'total', l.total, 'products', coalesce((select jsonb_agg(jsonb_build_object('name', coalesce(s.product_name, g.name, 'منتج'), 'qty', i.qty)
              order by coalesce(s.product_name, g.name)) from public.order_items i
            left join public.order_price_snapshots s on s.item_id = i.id left join public.products g on g.id = i.product_id
            where i.order_id = l.id), '[]'::jsonb)) order by l.created_at desc, l.id desc) from latest l))
    into answer from place p;
  return coalesce(answer, jsonb_build_object('known', false, 'phone', v_phone));
end $$;
revoke all on function public.admin_customer_by_phone(text) from public, anon;
grant execute on function public.admin_customer_by_phone(text) to authenticated;

notify pgrst, 'reload schema';
