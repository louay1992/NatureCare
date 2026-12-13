-- «مشرفة NatureCare»: her own sale passes the marketer's availability gate at submit (availability_gate, 'sale'), so
-- her quote says each line's availability at the destination before she sends it. On the device (run 49065829736) she
-- reviewed a product whose only piece another order held and the submit was refused with nothing on her screen to say
-- why, or to let her wait for supply or remove the line. The lines are the marketer's public decision (no warehouse is
-- named); a line on request is sent with her consent to wait, as a marketer's is (items[].wait).

create or replace function public.supervisor_quote_sale(p_province uuid, p_area uuid, p_items jsonb, p_options jsonb default '{}'::jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare t public.sales_teams := naturecare_private.supervisor_sale_context(); q jsonb; s public.commerce_settings; lines jsonb := '[]'::jsonb;
  province uuid := p_province; it record;
begin
  q := naturecare_private.quote_order_v2(null, p_province, p_area, p_items, coalesce(p_options, '{}'::jsonb));
  if p_area is not null then select d.province_id into province from public.delivery_areas d where d.id = p_area; end if;
  select * into s from public.commerce_settings where id;
  for it in select x.product_id, sum(x.qty)::int qty from jsonb_to_recordset(p_items) x(product_id uuid, qty numeric)
    where x.product_id is not null group by x.product_id order by x.product_id loop
    lines := lines || jsonb_build_array(naturecare_private.availability_public(
      naturecare_private.availability_line(it.product_id, it.qty, province, p_area)));
  end loop;
  return naturecare_private.present_quote(q)
    || jsonb_build_object('team_id', t.id, 'team', t.name, 'revision', naturecare_private.supervisor_sale_revision(q, t.id),
      'availability', lines, 'availability_gate', coalesce(s.availability_gate, true),
      'lead_days', s.stock_lead_days, 'transit_hours', s.stock_transit_hours);
end $$;
