-- The map saves the area, its route and its collection bands together. Keep the older RPCs callable.
begin;

create function public.admin_area_coverage_options() returns jsonb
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

create function public.admin_save_area_coverage(p_areas jsonb) returns integer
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

revoke all on function public.admin_area_coverage_options(), public.admin_save_area_coverage(jsonb) from public, anon, service_role;
grant execute on function public.admin_area_coverage_options(), public.admin_save_area_coverage(jsonb) to authenticated;

-- This legacy editor still handles local delivery areas. Shipping assignments are saved with their other terms.
create or replace function public.save_captain_areas(p_captain uuid, p_add uuid[], p_remove uuid[]) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  perform pg_advisory_xact_lock(61372, 1);
  perform 1 from public.captains where id = p_captain for update;
  if not found then raise exception 'تعذر العثور على الكابتن'; end if;
  if cardinality(p_add) > 0 and not exists (select from public.captains c join public.warehouses w on w.id = c.warehouse_id
      where c.id = p_captain and c.active) then raise exception 'يحتاج الإسناد إلى كابتن فعّال مرتبط بمستودع'; end if;
  if p_add && p_remove then raise exception 'اختيار المناطق متعارض'; end if;
  perform 1 from public.delivery_areas where id = any(p_add) or id = any(p_remove) order by id for update;
  if exists (select from public.delivery_areas a where (a.id = any(p_add) or a.id = any(p_remove)) and a.fulfillment_mode = 'shipping') then
    raise exception 'يُعدّل مسؤول الشحن مع إعدادات المنطقة في خريطة التوصيل';
  end if;
  if exists (select from unnest(p_add) selected(id) left join public.delivery_areas a on a.id = selected.id
      where a.id is null or (a.captain_id is not null and a.captain_id <> p_captain)) then
    raise exception 'تغيّر إسناد إحدى المناطق. حدّث القائمة وأعد الاختيار';
  end if;
  update public.delivery_areas set captain_id = null where id = any(p_remove) and captain_id = p_captain;
  update public.delivery_areas set captain_id = p_captain where id = any(p_add) and captain_id is null;
end $$;

-- Both administrative order paths use the same area terms and bind the routing to the displayed quote.
create function naturecare_private.admin_area_quote(q jsonb, p_area uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare a public.delivery_areas; company text; captain record; band_rule jsonb; fee numeric; method text;
begin
  select * into a from public.delivery_areas where id = p_area;
  select c.id, c.name, w.id warehouse_id into captain from public.captains c
    join public.warehouses w on w.id = c.warehouse_id where c.id = a.captain_id and c.active;
  q := q || jsonb_build_object('fulfillment', a.fulfillment_mode, 'captain_id', captain.id,
    'captain_name', captain.name, 'warehouse_id', captain.warehouse_id);
  if a.fulfillment_mode = 'shipping' then
    select c.name into company from public.shipping_companies c where c.id = a.shipping_company_id and c.active;
    if company is null then raise exception 'شركة الشحن لهذه المنطقة غير متاحة'; end if;
    band_rule := naturecare_private.shipping_fee_rule(a.captain_id, a.shipping_company_id, a.id) - 'at';
    method := case when 'cash' = any(naturecare_private.checkout_methods(a.id)) then 'cash' else 'shamcash_prepaid' end;
    fee := case when method = 'cash' then naturecare_private.shipping_fee_for(band_rule->'tiers', (q->>'total')::numeric) else 0 end;
    q := q || jsonb_build_object('shipping_company', company, 'shipping_company_id', a.shipping_company_id,
      'collection_fee', fee, 'payment_method', method, 'shipping_terms_revision', md5(jsonb_build_array(a.officer_fee, band_rule)::text),
      'total', (q->>'total')::numeric + coalesce(fee, 0));
  end if;
  return q;
end $$;

revoke all on function naturecare_private.admin_area_quote(jsonb, uuid) from public, anon, authenticated, service_role;

create or replace function public.commerce_admin_quote_order(p_member uuid,p_province uuid,p_area uuid,p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 if not exists(select 1 from public.marketer_memberships m join public.marketers k on k.id=m.marketer_id and k.active
  join public.sales_teams t on t.id=m.team_id and t.active where m.id=p_member and m.status='approved') then raise exception 'العضوية غير مفعلة'; end if;
 return naturecare_private.present_quote(naturecare_private.admin_area_quote(
   naturecare_private.quote_order(p_member,p_province,p_area,p_items),p_area));
end $$;

create or replace function public.commerce_admin_quote_direct_order(p_province uuid,p_area uuid,p_items jsonb) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare q jsonb;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 q:=naturecare_private.admin_area_quote(naturecare_private.quote_direct_order(p_province,p_area,p_items),p_area);
 return q||jsonb_build_object('revision',md5(q::text));
end $$;

create or replace function naturecare_private.create_admin_area_order(p_request uuid,p_revision text,p_member uuid,p_province uuid,p_area uuid,p_customer jsonb,p_items jsonb) returns uuid
language plpgsql security definer set search_path='' as $$
declare v_actor uuid:=public.current_business_auth_id(); q jsonb; previous public.order_submissions; oid uuid; cap uuid; reason text; it jsonb; line uuid; payload bytea;
 area public.delivery_areas;
 kind text:=case when p_member is null then 'admin_direct' else 'admin_marketer_app' end;
begin
 if not public.is_admin() then raise exception 'غير مسموح'; end if;
 if p_request is null then raise exception 'معرف الطلب مطلوب'; end if;
 payload:=sha256(convert_to(jsonb_build_object('kind',kind,'member',p_member,'province',p_province,'area',p_area,'customer',p_customer,'items',p_items,'revision',p_revision)::text,'UTF8'));
 perform pg_advisory_xact_lock(hashtextextended('admin-submit:'||v_actor::text||':'||p_request::text,0));
 select s.* into previous from public.order_submissions s where s.actor_id=v_actor and s.request_id=p_request;
 if previous.request_id is not null then
  if previous.fingerprint<>payload then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;
  if previous.order_id is null then raise exception 'لم يعد الطلب السابق متاحًا بعد الاستعادة؛ راجع الطلبات'; end if;
  return previous.order_id;
 end if;
 insert into public.order_submissions(actor_id,request_id,fingerprint) values(v_actor,p_request,payload);
 if coalesce(length(btrim(p_customer->>'name')),0) not between 1 and 120
 or coalesce(length(btrim(p_customer->>'phone')),0) not between 7 and 24
 or coalesce(length(btrim(p_customer->>'address')),0) not between 3 and 1000 then raise exception 'أكمل اسم الزبون ورقمه وعنوانه'; end if;
 perform pg_advisory_xact_lock(61371,1); perform pg_advisory_xact_lock(61372,1);
 select * into area from public.delivery_areas a where a.id = p_area;
 if area.fulfillment_mode = 'shipping' and area.captain_id is not null then
  perform pg_advisory_xact_lock(hashtextextended('shipping-fees:' || area.captain_id::text || ':' || area.shipping_company_id::text, 0));
 end if;
 if p_member is null then
  q:=naturecare_private.admin_area_quote(naturecare_private.quote_direct_order(p_province,p_area,p_items),p_area);
  if p_revision is distinct from md5(q::text) then raise exception 'تغيّر السعر أو إعداد المنطقة؛ راجع الملخص وأكد مجددًا'; end if;
 else
  if not exists(select 1 from public.marketer_memberships m join public.marketers k on k.id=m.marketer_id and k.active
   join public.sales_teams t on t.id=m.team_id and t.active where m.id=p_member and m.status='approved') then raise exception 'العضوية غير مفعلة'; end if;
  q:=naturecare_private.admin_area_quote(naturecare_private.quote_order(p_member,p_province,p_area,p_items),p_area);
  if p_revision is distinct from (naturecare_private.present_quote(q)->>'revision') then raise exception 'تغيّر السعر أو إعداد المنطقة؛ راجع الملخص وأكد مجددًا'; end if;
 end if;
 select c.id into cap from public.delivery_areas a join public.captains c on c.id=a.captain_id and c.active
 join public.warehouses w on w.id=c.warehouse_id where a.id=p_area for share of a,c;
 reason:=case when cap is null then 'بانتظار ربط كابتن فعال ومستودع للمنطقة' else null end;
 insert into public.orders(customer_name,customer_phone,customer_address,note,marketer_id,governorate,captain_id,status,delivery_fee,
  order_source,membership_id,province_id,area_id,assignment_reason,payment_method,payment_status)
 select btrim(p_customer->>'name'),btrim(p_customer->>'phone'),btrim(p_customer->>'address'),nullif(btrim(p_customer->>'note'),''),
  m.marketer_id,p.name,cap,case when cap is null then 'new' else 'assigned' end,(q->>'delivery_fee')::numeric,
  case when p_member is null then 'operations' else 'marketer_app' end,p_member,p_province,p_area,reason,
  coalesce(q->>'payment_method','cash'),case when q->>'payment_method'='shamcash_prepaid' then 'awaiting' else 'due' end
 from public.delivery_provinces p left join public.marketer_memberships m on m.id=p_member where p.id=p_province returning id into oid;
 for it in select value from jsonb_array_elements(q->'items') loop
  insert into public.order_items(order_id,product_id,qty,unit_price,list_price) values(oid,(it->>'product_id')::uuid,(it->>'qty')::int,(it->>'unit_price')::numeric,(it->>'unit_price')::numeric) returning id into line;
  if p_member is not null then perform naturecare_private.fix_line(line,p_member,it); end if;
 end loop;
 update public.orders set items_total=(q->>'items_total')::numeric,list_total=(q->>'items_total')::numeric,
  collection_fee=(q->>'collection_fee')::numeric,total=(q->>'total')::numeric where id=oid;
 insert into public.order_events(order_id,status,note) values(oid,case when cap is null then 'new' else 'assigned' end,
  case when p_member is null then 'أنشأ الإداري الطلب مباشرة' else 'أنشأ الإداري الطلب باسم المسوّقة' end||'. '||coalesce(reason,'أُسند حسب المنطقة'));
 update public.order_submissions set order_id=oid where actor_id=v_actor and request_id=p_request;
 return oid;
end $$;

-- Include routing in the mobile quote revision without exposing internal captain or warehouse identifiers.
create or replace function naturecare_private.quote_order_v2(p_member uuid, p_province uuid, p_area uuid, p_items jsonb, p_options jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q jsonb; s public.commerce_settings; choice jsonb := naturecare_private.checkout_choice(p_options); door numeric := 0; fee numeric;
  a public.delivery_areas; ship boolean; method text := choice ->> 'payment_method'; methods text[]; company text; collection numeric;
  extra jsonb := '{}'::jsonb;
begin
  select * into s from public.commerce_settings where id;
  select * into a from public.delivery_areas where id = p_area;
  ship := coalesce(a.fulfillment_mode = 'shipping', false);
  methods := naturecare_private.checkout_methods(p_area);
  if ship then
    -- The shipping company carries the parcel to its branch and meets the customer there: no door, no Sham Cash on delivery.
    if choice ->> 'delivery_mode' = 'door' then raise exception 'طلب الشحن تحمله شركة الشحن إلى فرعها، فلا توصيل لباب المنزل'; end if;
    if method = 'shamcash_cod' then
      raise exception 'طلب الشحن لا يُدفع بشام كاش عند الاستلام؛ اختاري الدفع نقداً لشركة الشحن أو شام كاش مسبقاً'; end if;
  elsif choice ->> 'delivery_mode' = 'door' then
    if not coalesce(s.door_delivery_enabled, false) then raise exception 'التوصيل لباب المنزل غير متاح حالياً'; end if;
    door := coalesce(s.door_delivery_fee, 0);
  end if;
  if not (method = any(methods)) then
    if method <> 'cash' and not (methods && array['shamcash_cod','shamcash_prepaid']) then raise exception 'الدفع بشام كاش غير متاح حالياً'; end if;
    raise exception '% غير متاح حالياً؛ اختاري طريقة دفع أخرى', naturecare_private.method_label(method, ship);
  end if;
  q := naturecare_private.quote_order(p_member, p_province, p_area, p_items);
  if method = 'shamcash_prepaid' and not coalesce(naturecare_private.prepaid_ready_for(p_area), false) then
    if ship then raise exception 'الدفع المسبق بشام كاش غير متاح لطلبات الشحن الآن؛ اختاري الدفع نقداً لشركة الشحن'; end if;
    raise exception 'الدفع المسبق بشام كاش غير متاح لهذه المنطقة الآن؛ اختاري الدفع عند الاستلام';
  end if;
  fee := (q ->> 'delivery_fee')::numeric;
  if ship then
    select c.name into company from public.shipping_companies c where c.id = a.shipping_company_id;
    -- The same bands the order is stamped with (trg_order_fulfillment), on the products and the shipping fee together.
    collection := case when method = 'cash' then naturecare_private.shipping_fee_for(
      naturecare_private.shipping_fee_rule(a.captain_id, a.shipping_company_id, a.id) -> 'tiers', (q ->> 'items_total')::numeric + fee) else 0 end;
    extra := jsonb_build_object('fulfillment', 'shipping', 'shipping_company', company, 'collection_fee', collection);
  end if;
  return q || jsonb_build_object('area_fee', fee, 'door_fee', door, 'delivery_fee', fee + door,
    'total', (q ->> 'items_total')::numeric + fee + door + coalesce(collection, 0), 'delivery_mode', choice ->> 'delivery_mode',
    'payment_method', method, 'payment_status', case when method = 'shamcash_prepaid' then 'awaiting' else 'due' end,
    'coverage_revision', md5(jsonb_build_array(a.fulfillment_mode, a.shipping_company_id, a.captain_id, a.officer_fee,
      (select c.warehouse_id from public.captains c where c.id = a.captain_id and c.active))::text)) || extra;
end $$;

-- Direct shipping orders that have a recorded collection amount share the same repricing path as app orders.
create or replace trigger nc_shipping_collection_fee before update of items_total, delivery_fee, payment_method, total on public.orders
  for each row when (new.fulfillment_type = 'shipping' and
    (new.order_source = 'marketer_app' or (new.order_source = 'operations' and new.collection_fee is not null)))
  execute function naturecare_private.trg_shipping_collection_fee();

create or replace function public.captain_payment_method_quote(p_order uuid, p_method text) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); o public.orders; ship boolean; follows boolean; after numeric; total_after numeric;
begin
  if me is null and not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_method is null or p_method not in ('cash','shamcash_cod','shamcash_prepaid') then raise exception 'طريقة الدفع غير معروفة'; end if;
  select * into o from public.orders where id = p_order;
  if o.id is null then raise exception 'الطلب غير موجود'; end if;
  if not (public.is_admin() or o.captain_id is not distinct from me) then raise exception 'الطلب ليس معك'; end if;
  ship := o.fulfillment_type = 'shipping';
  if ship and p_method = 'shamcash_cod' then
    raise exception 'طلب الشحن لا يُدفع بشام كاش عند الاستلام؛ نقداً لشركة الشحن أو شام كاش مسبقاً'; end if;
  follows := ship and (o.order_source = 'marketer_app' or (o.order_source = 'operations' and o.collection_fee is not null))
    and o.shipping_stage in ('awaiting_confirmation','awaiting_handoff');
  after := case when follows then naturecare_private.shipping_collection_for(o, p_method) else o.collection_fee end;
  total_after := case when follows then o.items_total + o.delivery_fee + coalesce(after, 0) else o.total end;
  return jsonb_build_object('order_id', o.id, 'method', p_method, 'method_label', naturecare_private.method_label(p_method, ship),
    'current_method', o.payment_method, 'shipping', ship, 'collection_before', o.collection_fee, 'collection_after', after,
    'total_before', o.total, 'total_after', total_after,
    'reconfirm', ship and o.shipping_stage = 'awaiting_handoff' and total_after is distinct from o.shipping_confirmed_total);
end $$;

create or replace function public.captain_change_payment_method(p_order uuid, p_method text, p_note text default null, p_request uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); actor uuid := public.current_business_auth_id(); o public.orders; a public.orders; outcome jsonb;
  n text := nullif(btrim(coalesce(p_note, '')), ''); next_status text; who text; line text; ship boolean; methods text[];
  fee text; again boolean := false; detail text;
begin
  if (me is null and not public.is_admin()) or actor is null then raise exception 'غير مسموح'; end if;
  if p_method not in ('cash','shamcash_cod','shamcash_prepaid') or p_method is null then raise exception 'طريقة الدفع غير معروفة'; end if;
  if length(coalesce(n, '')) > 500 then raise exception 'الملاحظة أطول من 500 حرف'; end if;
  if p_request is not null then
    outcome := naturecare_private.payment_request(actor, p_request, p_order, 'method', jsonb_build_object('order', p_order, 'method', p_method, 'note', n));
    if outcome is not null then return outcome; end if;
  end if;
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'الطلب غير موجود'; end if;
  if not (public.is_admin() or o.captain_id is not distinct from me) then raise exception 'الطلب ليس معك'; end if;
  if o.status in ('delivered','cancelled','returned') then raise exception 'الطلب مغلق؛ لا يمكن تغيير طريقة الدفع'; end if;
  if o.order_source in ('personal_wallet','captain_sale') then raise exception 'طريقة دفع هذا الطلب ثابتة'; end if;
  ship := o.fulfillment_type = 'shipping';
  if ship and p_method = 'shamcash_cod' then
    raise exception 'طلب الشحن لا يُدفع بشام كاش عند الاستلام؛ نقداً لشركة الشحن أو شام كاش مسبقاً'; end if;
  if ship and p_method <> o.payment_method and o.shipping_stage not in ('awaiting_confirmation','awaiting_handoff') then
    raise exception 'سُلّمت الشحنة لشركة الشحن بمبلغها؛ لا يمكن تغيير طريقة الدفع بعد التسليم'; end if;
  if o.payment_status = 'paid' and o.payment_method <> p_method then raise exception 'الطلب مدفوع مسبقاً؛ لا يمكن تغيير طريقة الدفع بعد تأكيده'; end if;
  select coalesce((select case when ship then s.shipping_payment_methods else s.delivery_payment_methods end
    from public.commerce_settings s where s.id), array['cash']) into methods;
  if p_method <> o.payment_method and not (p_method = any(methods)) then
    if p_method <> 'cash' and not (methods && array['shamcash_cod','shamcash_prepaid']) then raise exception 'الدفع بشام كاش غير متاح حالياً'; end if;
    raise exception '% غير متاح حالياً', naturecare_private.method_label(p_method, ship);
  end if;
  if p_method = 'shamcash_prepaid' and o.payment_method <> 'shamcash_prepaid' then
    if ship and not exists (select 1 from public.commerce_settings s where s.id and s.shipping_shamcash_code is not null) then
      raise exception 'لا يوجد رمز شام كاش لطلبات الشحن بعد؛ تضيفه الإدارة'; end if;
    if not ship and not exists (select 1 from naturecare_private.captain_payment_accounts where captain_id = o.captain_id) then
      raise exception 'لا يوجد حساب شام كاش لكابتن الطلب؛ تطلبه من الإدارة'; end if;
  end if;
  if o.payment_method <> p_method then
    next_status := case when p_method = 'shamcash_prepaid' then 'awaiting' else 'due' end;
    who := case when me is not null and o.captain_id = me then (case when ship then 'مسؤول الشحن ' else 'الكابتن ' end) || coalesce((select name from public.captains where id = me), '') else 'الإدارة' end;
    perform naturecare_private.set_order_payment(o.id, p_method, next_status, null);
    select * into a from public.orders where id = o.id;
    fee := case when ship then naturecare_private.collection_change_text(o.collection_fee, a.collection_fee, a.total) end;
    -- The customer agreed to the old total: a confirmed order whose total changed is confirmed again before the hand-off.
    if ship and o.shipping_stage = 'awaiting_handoff' and a.total is distinct from o.shipping_confirmed_total then
      update public.orders set shipping_stage = 'awaiting_confirmation', shipping_confirmed_at = null, shipping_confirmed_total = null where id = o.id;
      again := true;
    end if;
    line := naturecare_private.method_label(o.payment_method, ship) || ' ← ' || naturecare_private.method_label(p_method, ship);
    detail := line || coalesce(' — ' || n, '') || coalesce(' ' || fee, '');
    insert into public.order_events(order_id, status, note) values (o.id, o.status, 'غيّر ' || who || ' طريقة الدفع: ' || detail
      || case when again then ' أكّد الإجمالي الجديد مع الزبون قبل تسليم الشحنة.' else '' end);
    perform public.notify('admin', null, 'payment_method', 'warning', 'تغيّرت طريقة دفع الطلب #' || o.order_no, who || ': ' || detail, o.id);
    perform naturecare_private.tell_marketer_payment(o, 'تغيّرت طريقة الدفع: ' || line || '.' || coalesce(' ' || fee, ''));
  end if;
  outcome := naturecare_private.order_payment_json(o.id) || jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'changed', o.payment_method <> p_method);
  if p_request is not null then update naturecare_private.payment_requests set result = outcome where actor_id = actor and request_id = p_request; end if;
  return outcome;
end $$;

notify pgrst, 'reload schema';
commit;
