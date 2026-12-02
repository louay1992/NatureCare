-- The officer's shipping areas carry their terms (owner, 2 December 2026): the company, the shipping fee the customer pays
-- and the officer's wage per delivered parcel, both set by the administration. The app shows each area as «المحافظة ·
-- المنطقة», since a province may mix delivery and shipping areas. Days and saving are unchanged.
begin;

create or replace function public.captain_shipping_settings(p_save jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); it jsonb; p integer; r integer;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if p_save is not null then
    if jsonb_typeof(p_save->'areas') is distinct from 'array' then raise exception 'بيانات غير صالحة'; end if;
    for it in select value from jsonb_array_elements(p_save->'areas') loop
      p := (it->>'pickup_days')::int; r := (it->>'return_days')::int;
      if p is null or r is null or p < 1 or r <= p or r > 120 then raise exception 'أيام الاستلام يجب أن تسبق أيام الاسترجاع (من 1 إلى 120)'; end if;
      if not exists(select 1 from public.delivery_areas a where a.id = (it->>'area_id')::uuid and a.captain_id = me and a.fulfillment_mode = 'shipping') then
        raise exception 'منطقة غير تابعة لك'; end if;
      insert into naturecare_private.shipping_area_settings(captain_id, area_id, pickup_days, return_days) values (me, (it->>'area_id')::uuid, p, r)
      on conflict (captain_id, area_id) do update set pickup_days = excluded.pickup_days, return_days = excluded.return_days, updated_at = now();
    end loop;
  end if;
  return jsonb_build_object('defaults', jsonb_build_object('pickup_days', 7, 'return_days', 14),
    'areas', coalesce((select jsonb_agg(jsonb_build_object('area_id', a.id, 'name', a.name, 'province', pr.name,
        'pickup_days', coalesce(s.pickup_days, 7), 'return_days', coalesce(s.return_days, 14), 'is_default', s.area_id is null,
        'company_id', a.shipping_company_id, 'company', c.name, 'delivery_fee', a.delivery_fee, 'officer_fee', a.officer_fee) order by pr.name, a.name)
      from public.delivery_areas a join public.delivery_provinces pr on pr.id = a.province_id
      left join public.shipping_companies c on c.id = a.shipping_company_id
      left join naturecare_private.shipping_area_settings s on s.captain_id = me and s.area_id = a.id
      where a.captain_id = me and a.fulfillment_mode = 'shipping'), '[]'::jsonb));
end $$;

notify pgrst, 'reload schema';
commit;
