-- Only before business use. Never discard an imported route or a subsequent edit.
begin;
set local lock_timeout = '2s';
lock table public.delivery_provinces, public.delivery_areas, naturecare_private.shipping_only_provinces in access exclusive mode;
do $$ begin
  if exists (select from public.delivery_areas where legacy_area_id is not null or legacy_parent_id is not null
      or coverage_city is not null or coverage_route is not null or city_only or delivery_note is not null
      or delivery_days is not null or delivery_partner_id is not null)
    or exists (select from naturecare_private.shipping_only_provinces) then
    raise exception 'Route data in use. Preserve it and roll forward.';
  end if;
end $$;
create or replace function public.admin_area_coverage_options() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object(
    'areas', coalesce((select jsonb_agg(to_jsonb(a) || jsonb_build_object('revision', md5(to_jsonb(a)::text)) order by a.name)
      from public.delivery_areas a), '[]'::jsonb),
    'companies', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'active', c.active,
      'remit_days', c.remit_days) order by c.name) from public.shipping_companies c), '[]'::jsonb),
    'schedules', coalesce((select jsonb_agg(jsonb_build_object('area_id', f.area_id, 'captain_id', f.captain_id,
      'company_id', f.company_id, 'tiers', f.tiers)) from naturecare_private.shipping_fee_schedules f), '[]'::jsonb),
    'deadlines', coalesce((select jsonb_agg(jsonb_build_object('area_id', d.area_id, 'captain_id', d.captain_id,
      'pickup_days', d.pickup_days, 'return_days', d.return_days)) from naturecare_private.shipping_area_settings d), '[]'::jsonb),
    'cash_enabled', coalesce((select 'cash' = any(s.shipping_payment_methods) from public.commerce_settings s where s.id), true)
  );
end $$;

create or replace function public.admin_save_area_coverage(p_areas jsonb) returns integer
language plpgsql security definer set search_path = '' as $$
declare
  entry jsonb; target_id uuid; province uuid; captain uuid; company uuid; area_name text; mode text; enabled boolean;
  customer_fee numeric; officer_wage numeric; before_area public.delivery_areas;
  current_tiers jsonb; submitted_tiers jsonb; effective_tiers jsonb; old_rule jsonb;
  cash_enabled boolean; saved integer := 0;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if jsonb_typeof(p_areas) is distinct from 'array' then raise exception 'اختر منطقة واحدة على الأقل'; end if;
  if jsonb_array_length(p_areas) = 0 or
     (select count(distinct value->>'id') from jsonb_array_elements(p_areas)) <> jsonb_array_length(p_areas) then
    raise exception 'اختر مناطق بمعرفات مختلفة';
  end if;
  perform pg_advisory_xact_lock(61372, 1);
  select 'cash' = any(s.shipping_payment_methods) into cash_enabled from public.commerce_settings s where s.id;

  for entry in select value from jsonb_array_elements(p_areas) order by value->>'id' loop
    target_id := (entry->>'id')::uuid;
    province := (entry->>'province_id')::uuid;
    captain := (entry->>'captain_id')::uuid;
    area_name := btrim(entry->>'name');
    mode := entry->>'fulfillment_mode';
    enabled := (entry->>'active')::boolean;
    customer_fee := (entry->>'delivery_fee')::numeric;
    if mode is null or mode not in ('delivery', 'shipping') then raise exception 'اختر نوع التنفيذ للمنطقة'; end if;
    if coalesce(length(area_name), 0) not between 1 and 60 then raise exception 'اكتب اسماً صالحاً للمنطقة'; end if;
    if enabled is null then raise exception 'حدّد حالة تفعيل المنطقة'; end if;
    if not exists (select 1 from public.delivery_provinces p where p.id = province and (p.active or not enabled)) then
      raise exception 'اختر محافظة فعّالة للمنطقة';
    end if;
    if not exists (select 1 from public.captains c join public.warehouses w on w.id = c.warehouse_id
      where c.id = captain and c.active for share of c, w) then
      raise exception 'اختر كابتناً فعّالاً مرتبطاً بمستودع';
    end if;
    if customer_fee is null or not (customer_fee between 0 and 9999999999.99)
      or customer_fee <> round(customer_fee, 2) then raise exception 'اكتب أجرة صالحة للزبون'; end if;

    select * into before_area from public.delivery_areas a where a.id = target_id for update;
    company := null;
    officer_wage := 0;
    current_tiers := null;
    submitted_tiers := null;
    if mode = 'shipping' then
      company := (entry->>'shipping_company_id')::uuid;
      officer_wage := (entry->>'officer_fee')::numeric;
      if not exists (select 1 from public.shipping_companies c where c.id = company and c.active for share) then
        raise exception 'اختر شركة شحن فعّالة';
      end if;
      if officer_wage is null or not (officer_wage between 0 and 9999999999.99)
        or officer_wage <> round(officer_wage, 2) then raise exception 'اكتب أجراً صالحاً لمسؤول الشحن'; end if;
      perform pg_advisory_xact_lock(hashtextextended('shipping-fees:' || captain::text || ':' || company::text, 0));
      select f.tiers into current_tiers from naturecare_private.shipping_fee_schedules f
        where f.captain_id = captain and f.company_id = company and f.area_id = target_id;

      if entry ? 'tiers' then
        submitted_tiers := naturecare_private.shipping_fee_tiers(entry->'tiers');
        if coalesce(current_tiers, '[]'::jsonb) is distinct from submitted_tiers and
          coalesce(current_tiers, '[]'::jsonb) is distinct from entry->'previous_tiers' then
          raise exception 'تغيّرت شرائح التحصيل منذ فتح النموذج. أعد فتح المنطقة للمراجعة';
        end if;
      end if;

      effective_tiers := nullif(coalesce(submitted_tiers, current_tiers), '[]'::jsonb);
      if effective_tiers is null then
        select f.tiers into effective_tiers from naturecare_private.shipping_fee_schedules f
          where f.captain_id = captain and f.company_id = company and f.area_id is null;
        if entry ? 'inherited_tiers' and coalesce(effective_tiers, '[]'::jsonb) is distinct from entry->'inherited_tiers' then
          raise exception 'تغيّرت شرائح الشركة منذ فتح النموذج. أعد فتح المنطقة للمراجعة';
        end if;
      end if;
      if enabled and coalesce(cash_enabled, true) and (effective_tiers is null or (effective_tiers -> -1) ->> 'to' is not null) then
        raise exception 'تحتاج المنطقة إلى شرائح تحصيل تغطي كل المبالغ النقدية، أو شريحة صفرية صريحة';
      end if;
    end if;

    -- Retrying a completed save acknowledges the same result, including a new area with the same client UUID.
    if before_area.id is not null and
      row(before_area.name, before_area.province_id, before_area.captain_id, before_area.fulfillment_mode,
          before_area.shipping_company_id, before_area.delivery_fee, before_area.officer_fee, before_area.active)
      is not distinct from row(area_name, province, captain, mode, company, customer_fee, officer_wage, enabled)
      and (submitted_tiers is null or coalesce(current_tiers, '[]'::jsonb) = submitted_tiers) then
      saved := saved + 1;
      continue;
    end if;
    if entry->>'revision' is distinct from
      (case when before_area.id is not null then md5(to_jsonb(before_area)::text) end) then
      raise exception 'تغيّرت المنطقة منذ فتح النموذج. أعد فتحها للمراجعة';
    end if;

    insert into public.delivery_areas(id, name, province_id, captain_id, fulfillment_mode, shipping_company_id, delivery_fee, officer_fee, active)
    values (target_id, area_name, province, captain, mode, company, customer_fee, officer_wage, enabled)
    on conflict (id) do update set name = excluded.name, province_id = excluded.province_id,
      captain_id = excluded.captain_id, fulfillment_mode = excluded.fulfillment_mode,
      shipping_company_id = excluded.shipping_company_id, delivery_fee = excluded.delivery_fee,
      officer_fee = excluded.officer_fee, active = excluded.active;

    if submitted_tiers is not null and coalesce(current_tiers, '[]'::jsonb) <> submitted_tiers then
      -- A legacy order may still consult live rates at handoff. Preserve its former basis before replacing the bands.
      old_rule := coalesce(naturecare_private.shipping_fee_rule(captain, company, target_id),
        jsonb_build_object('source', 'none', 'tiers', '[]'::jsonb, 'at', now()));
      update public.orders o set carrier_fee_rule = old_rule
        where o.area_id = target_id and o.captain_id = captain and o.shipping_company_id = company
          and o.fulfillment_type = 'shipping' and o.carrier_fee_rule is null;
      perform naturecare_private.shipping_fee_save(captain, company, target_id, submitted_tiers, true);
      insert into public.commerce_audit_log(actor_id, entity_kind, entity_id, action, before_data, after_data)
        values (public.current_business_auth_id(), 'delivery_areas', target_id::text, 'UPDATE',
          jsonb_build_object('name', area_name, 'collection_tiers', current_tiers),
          jsonb_build_object('name', area_name, 'collection_tiers', submitted_tiers));
    end if;
    saved := saved + 1;
  end loop;
  return saved;
end $$;

drop trigger check_area_route on public.delivery_areas;
drop function naturecare_private.check_area_route();
alter table public.delivery_areas drop column legacy_area_id, drop column legacy_parent_id,
  drop column coverage_city, drop column coverage_route, drop column city_only, drop column delivery_note,
  drop column delivery_days, drop column delivery_partner_id;
drop table naturecare_private.shipping_only_provinces;
notify pgrst, 'reload schema';
commit;
