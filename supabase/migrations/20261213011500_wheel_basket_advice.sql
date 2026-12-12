-- A hint, never a reservation. Only the existing quote/submit path can redeem a voucher.
-- The catalogue price includes team margins, so thresholds must be checked using private quote lines.
create function public.marketer_reward_advice(
  p_channel text, p_items jsonb, p_area uuid default null, p_province uuid default null,
  p_team uuid default null, p_selected uuid default null
) returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  m uuid := naturecare_private.reward_wheel_staff();
  area public.delivery_areas;
  voucher naturecare_private.reward_vouchers;
  q jsonb;
  basis numeric;
  needed numeric;
  near_hint jsonb;
  hint jsonb;
  wh uuid;
  unavailable jsonb := case when p_selected is not null then '{"status":"unavailable"}'::jsonb end;
begin
  if p_channel is null or p_channel not in ('customer','personal') or jsonb_typeof(p_items) is distinct from 'array'
    or jsonb_array_length(p_items) not between 1 and 101
    or exists (select from jsonb_array_elements(p_items) e where e ? 'reward_voucher') then
    raise exception 'راجعي بنود الطلب ونوعه';
  end if;

  -- Most baskets have no matching coupons. Do not price those again.
  if not exists (select from naturecare_private.reward_vouchers v
      where v.member_id=m and v.used_at is null and v.expires_at>clock_timestamp()
        and v.terms->'channels' ? p_channel and v.kind <> 'product_delivery'
        and (p_selected is null or v.id=p_selected)) then return unavailable; end if;

  -- Before the address step the pricing functions still need a valid area. Use it solely to obtain
  -- product pricing. Never promise stock, delivery or a final total from that provisional quote.
  select a.* into area from public.delivery_areas a
    join public.delivery_provinces d on d.id=a.province_id and d.active
    where a.active and (p_area is null or a.id=p_area) and (p_province is null or a.province_id=p_province)
    order by (a.fulfillment_mode='shipping'), a.captain_id is null, a.id limit 1;
  if area.id is null then return unavailable; end if;
  if p_channel='personal' then
    if not coalesce((select personal_orders_enabled from public.commerce_settings where id),false) then return unavailable; end if;
    q:=naturecare_private.personal_quote(coalesce(p_team,(select team_id from public.marketer_memberships where id=m)),area.id,p_items);
  else
    q:=naturecare_private.quote_order(m,area.province_id,area.id,p_items);
  end if;
  if coalesce((q->>'discount')::numeric,0)>0 or coalesce((q->>'delivery_discount')::numeric,0)>0
    or exists (select from jsonb_array_elements(q->'items') e where jsonb_typeof(e->'offer')='object')
    then return '{"status":"offer"}'::jsonb; end if;
  select sum((e->>'admin_price')::numeric*(e->>'qty')::numeric) into basis
    from jsonb_array_elements(q->'items') e where (e->>'unit_price')::numeric>0;
  if coalesce(basis,0)<=0 then return unavailable; end if;

  if p_area is not null then
    select warehouse_id into wh from public.captains where id=area.captain_id and active;
    if wh is null then return unavailable; end if;
  end if;

  -- Prefer an immediately usable coupon nearing expiry, then the closest threshold. Never replace
  -- the user's explicit selection. Product awards with their own claim/sale actions are separate.
  for voucher in select v.* from naturecare_private.reward_vouchers v
    where v.member_id=m and v.used_at is null and v.expires_at>clock_timestamp()
      and v.terms->'channels' ? p_channel and v.kind <> 'product_delivery'
      and (p_selected is null or v.id=p_selected)
    order by greatest(0, (v.terms->>'min_products')::numeric-basis), v.expires_at, v.id
  loop
    if voucher.kind='delivery_min' and (
      (p_area is not null and naturecare_private.area_ships(p_area)) or
      ((p_area is not null or p_province is not null) and not (voucher.terms->'provinces' ? area.province_id::text))
    ) then
      if p_selected is not null then return '{"status":"coverage"}'::jsonb; end if;
      continue;
    end if;
    if voucher.kind='invoice_percent' and basis>(voucher.terms->>'max_invoice')::numeric then
      if p_selected is not null then return '{"status":"over"}'::jsonb; end if;
      continue;
    end if;
    if voucher.kind in ('product_amount','product_credit') and not exists (
      select from jsonb_array_elements(q->'items') e
      where (e->>'unit_price')::numeric>0 and (e->>'admin_price')::numeric>=coalesce((voucher.terms->>'min_unit')::numeric,0)
      and (not (voucher.terms ? 'products') or voucher.terms->'products'='[]'::jsonb or voucher.terms->'products' ? (e->>'product_id'))
    ) then
      if p_selected is not null then return '{"status":"product"}'::jsonb; end if;
      continue;
    end if;
    needed:=greatest(0,(voucher.terms->>'min_products')::numeric-basis);
    if needed>0 and p_selected is null and needed>basis/3 then continue; end if;
    if voucher.kind='gift_min' and not exists (
      select from public.products g where g.id=(voucher.terms->>'product_id')::uuid and g.active and g.archived_at is null
        and (wh is null or coalesce((select qty from public.stock where warehouse_id=wh and product_id=g.id),0)
          -coalesce((select sum(qty) from public.stock_reservations where warehouse_id=wh and product_id=g.id),0)
          >=(voucher.terms->>'units')::integer+coalesce((select sum((e->>'qty')::integer)
            from jsonb_array_elements(q->'items') e where e->>'product_id'=g.id::text),0))
    ) then continue; end if;
    hint:=jsonb_build_object('voucher',naturecare_private.reward_voucher_json(voucher),'missing',needed);
    if needed>0 then
      near_hint:=hint||'{"status":"near"}'::jsonb;
      exit;
    end if;
    if p_area is null then return hint||'{"status":"provisional"}'::jsonb; end if;
    begin
      -- Run the actual, read-only validator against the chosen address, including shared stock
      -- between an identically named gift and a paid line. Never expose internal lines or costs.
      perform naturecare_private.reward_apply(q,voucher.id,p_channel);
    exception when raise_exception then
      continue;
    end;
    return hint||'{"status":"ready"}'::jsonb;
  end loop;
  return coalesce(near_hint,unavailable);
end $$;
revoke all on function public.marketer_reward_advice(text,jsonb,uuid,uuid,uuid,uuid) from public,anon,service_role;
grant execute on function public.marketer_reward_advice(text,jsonb,uuid,uuid,uuid,uuid) to authenticated;
