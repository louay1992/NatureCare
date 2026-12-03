-- Checkout in a shipping area (owner, 2 December 2026). A shipping area's parcel goes through the shipping company to its
-- branch, where the customer collects it and pays the company in cash. The checkout options of such an area say so
-- (fulfillment 'shipping' and the company) and offer neither door delivery nor Sham Cash; the v2 quote refuses both and
-- names the company; the v2 submit needs no street address there (a delivery area still does). Bodies are those of
-- 20261202150000_door_delivery_payments with only these changes; the older v1 paths are untouched.

create or replace function public.commerce_checkout_options(p_area uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.commerce_settings; a public.delivery_areas; company text;
begin
  if naturecare_private.member_id() is null and not public.is_admin() then raise exception 'يتطلب عضوية فعالة'; end if;
  select * into s from public.commerce_settings where id;
  if p_area is not null then select * into a from public.delivery_areas where id = p_area; end if;
  if a.fulfillment_mode = 'shipping' then
    -- The shipping company carries the parcel to its branch and collects the cash there: no door, no Sham Cash.
    select c.name into company from public.shipping_companies c where c.id = a.shipping_company_id;
    return jsonb_build_object('door_enabled', false, 'door_fee', 0, 'shamcash_enabled', false, 'prepaid_ready', false,
      'fulfillment', 'shipping', 'shipping_company', company);
  end if;
  return jsonb_build_object('door_enabled', coalesce(s.door_delivery_enabled, false), 'door_fee', coalesce(s.door_delivery_fee, 0),
    'shamcash_enabled', coalesce(s.shamcash_enabled, false),
    'prepaid_ready', case when p_area is null then null else coalesce(s.shamcash_enabled, false) and naturecare_private.area_prepaid_ready(p_area) end);
end $$;

create or replace function naturecare_private.quote_order_v2(p_member uuid, p_province uuid, p_area uuid, p_items jsonb, p_options jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q jsonb; s public.commerce_settings; choice jsonb := naturecare_private.checkout_choice(p_options); door numeric := 0; fee numeric;
  a public.delivery_areas; company text; ship jsonb := '{}'::jsonb;
begin
  select * into s from public.commerce_settings where id;
  select * into a from public.delivery_areas where id = p_area;
  if a.fulfillment_mode = 'shipping' then
    if choice ->> 'delivery_mode' = 'door' then raise exception 'طلب الشحن تحمله شركة الشحن إلى فرعها، فلا توصيل لباب المنزل'; end if;
    if choice ->> 'payment_method' <> 'cash' then raise exception 'طلب الشحن يدفعه الزبون نقداً لشركة الشحن عند الاستلام'; end if;
    select c.name into company from public.shipping_companies c where c.id = a.shipping_company_id;
    ship := jsonb_build_object('fulfillment', 'shipping', 'shipping_company', company);
  end if;
  if choice ->> 'delivery_mode' = 'door' then
    if not coalesce(s.door_delivery_enabled, false) then raise exception 'التوصيل لباب المنزل غير متاح حالياً'; end if;
    door := coalesce(s.door_delivery_fee, 0);
  end if;
  if choice ->> 'payment_method' <> 'cash' and not coalesce(s.shamcash_enabled, false) then raise exception 'الدفع بشام كاش غير متاح حالياً'; end if;
  q := naturecare_private.quote_order(p_member, p_province, p_area, p_items);
  if choice ->> 'payment_method' = 'shamcash_prepaid' and not naturecare_private.area_prepaid_ready(p_area) then
    raise exception 'الدفع المسبق بشام كاش غير متاح لهذه المنطقة الآن؛ اختاري الدفع عند الاستلام'; end if;
  fee := (q ->> 'delivery_fee')::numeric;
  return q || jsonb_build_object('area_fee', fee, 'door_fee', door, 'delivery_fee', fee + door,
    'total', (q ->> 'items_total')::numeric + fee + door, 'delivery_mode', choice ->> 'delivery_mode',
    'payment_method', choice ->> 'payment_method',
    'payment_status', case when choice ->> 'payment_method' = 'shamcash_prepaid' then 'awaiting' else 'due' end) || ship;
end $$;

create or replace function public.commerce_submit_order_v2(p_request uuid, p_revision text, p_province uuid, p_area uuid, p_customer jsonb,
  p_items jsonb, p_options jsonb default '{}'::jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); v_actor uuid := public.current_business_auth_id(); q jsonb; previous public.order_submissions;
  oid uuid; cap uuid; reason text; it jsonb; line uuid; payload bytea; choice jsonb; extra text := '';
  shipping boolean := exists (select 1 from public.delivery_areas a where a.id = p_area and a.fulfillment_mode = 'shipping');
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  if p_request is null then raise exception 'معرف الطلب مطلوب'; end if;
  payload := sha256(convert_to(jsonb_build_object('kind', 'marketer_app_v2', 'province', p_province, 'area', p_area, 'customer', p_customer,
    'items', p_items, 'revision', p_revision, 'options', coalesce(p_options, '{}'::jsonb))::text, 'UTF8'));
  perform pg_advisory_xact_lock(hashtextextended('marketer-submit:' || v_actor::text || ':' || p_request::text, 0));
  select s.* into previous from public.order_submissions s where s.actor_id = v_actor and s.request_id = p_request;
  if previous.request_id is not null then
    if previous.fingerprint <> payload then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;
    if previous.order_id is null then raise exception 'لم يعد الطلب السابق متاحًا بعد الاستعادة؛ راجع الإدارة'; end if;
    return previous.order_id;
  end if;
  insert into public.order_submissions(actor_id, request_id, fingerprint) values (v_actor, p_request, payload);
  if coalesce(length(btrim(p_customer ->> 'name')), 0) not between 1 and 120
  or coalesce(length(btrim(p_customer ->> 'phone')), 0) not between 7 and 24
  or (not shipping and coalesce(length(btrim(p_customer ->> 'address')), 0) not between 3 and 1000)
  or coalesce(length(btrim(p_customer ->> 'address')), 0) > 1000 then raise exception 'أكمل اسم الزبون ورقمه وعنوانه'; end if;
  choice := naturecare_private.checkout_choice(p_options);
  perform pg_advisory_xact_lock(61371, 1); perform pg_advisory_xact_lock(61372, 1);
  q := naturecare_private.quote_order_v2(member, p_province, p_area, p_items, p_options);
  if p_revision is distinct from (naturecare_private.present_quote(q) ->> 'revision') then
    raise exception 'تغيّر السعر أو أجرة التوصيل؛ راجع الملخص وأكد مجددًا'; end if;
  select c.id into cap from public.delivery_areas a join public.captains c on c.id = a.captain_id and c.active
    join public.warehouses w on w.id = c.warehouse_id where a.id = p_area for share of a, c;
  reason := case when cap is null then 'بانتظار ربط كابتن فعال ومستودع للمنطقة' else null end;
  insert into public.orders(customer_name, customer_phone, customer_address, note, marketer_id, governorate, captain_id, status, delivery_fee,
    order_source, membership_id, province_id, area_id, assignment_reason, delivery_mode, door_fee, door_address, payment_method, payment_status)
  select btrim(p_customer ->> 'name'), btrim(p_customer ->> 'phone'), coalesce(btrim(p_customer ->> 'address'), ''), nullif(p_customer ->> 'note', ''),
    m.marketer_id, p.name, cap, case when cap is null then 'new' else 'assigned' end, (q ->> 'delivery_fee')::numeric,
    'marketer_app', member, p_province, p_area, reason, q ->> 'delivery_mode', (q ->> 'door_fee')::numeric, nullif(choice -> 'door_address', 'null'::jsonb),
    q ->> 'payment_method', q ->> 'payment_status'
  from public.marketer_memberships m join public.delivery_provinces p on p.id = p_province where m.id = member returning id into oid;
  for it in select value from jsonb_array_elements(q -> 'items') loop
    insert into public.order_items(order_id, product_id, qty, unit_price, list_price)
      values (oid, (it ->> 'product_id')::uuid, (it ->> 'qty')::int, (it ->> 'unit_price')::numeric, (it ->> 'unit_price')::numeric) returning id into line;
    perform naturecare_private.fix_line(line, member, it);
  end loop;
  update public.orders set items_total = (q ->> 'items_total')::numeric, list_total = (q ->> 'items_total')::numeric, total = (q ->> 'total')::numeric where id = oid;
  if q ->> 'delivery_mode' = 'door' then extra := extra || '؛ توصيل لباب المنزل (+' || (q ->> 'door_fee') || ')'; end if;
  if q ->> 'payment_method' <> 'cash' then extra := extra || '؛ الدفع: ' || naturecare_private.payment_label(q ->> 'payment_method'); end if;
  insert into public.order_events(order_id, status, note) values (oid, case when cap is null then 'new' else 'assigned' end,
    coalesce(reason, 'اعتماد تلقائي وإسناد حسب المنطقة') || extra);
  update public.order_submissions set order_id = oid where actor_id = v_actor and request_id = p_request;
  return oid;
end $$;
