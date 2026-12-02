-- Payment methods per kind of order, and shipping payments (owner, 2 December 2026).
--
-- * The administration chooses which payment methods the apps offer, separately for delivery orders (cash on delivery,
--   Sham Cash on delivery, Sham Cash prepaid) and for shipping orders (cash to the shipping company on collection, Sham
--   Cash prepaid). Each kind keeps at least one method, so a single method (prepaid only, or cash only) is possible.
--   commerce_settings.shamcash_enabled stays as the summary of the delivery list for older readers.
-- * Shipping orders are never «Sham Cash on delivery»: the company, not a captain, meets the customer. Prepaid shipping
--   orders are paid to one Sham Cash code that the administration sets, and the administration confirms the payment;
--   the parcel is handed to the company only once it is paid, and the company then collects nothing.
-- * Cash to the company carries the company's collection fee, charged to the customer on top of the shipping fee. The fee
--   is read from the company's amount bands (shipping_fee_for, 20261202110000) on the products' full price with the
--   marketer's profit plus the shipping fee (100,000 + 30,000 → the band of 130,000). It is stored on the order
--   (collection_fee), is part of its total, of the amount the officer confirms with the customer and of what the company
--   collects, and it is the fee the company keeps at settlement. Before the hand-off the fee follows the products, the
--   shipping fee and the method; afterwards it stays as handed over. When the company has no bands yet the fee stays
--   unknown (null) and the settlement falls back to the bands in force at the hand-off, as before.
begin;
set local lock_timeout = '5s';

-- 1) Settings ---------------------------------------------------------------------------------------------------------
alter table public.commerce_settings
  add column delivery_payment_methods text[] not null default array['cash'],
  add column shipping_payment_methods text[] not null default array['cash','shamcash_prepaid'],
  add column shipping_shamcash_code text check (shipping_shamcash_code is null or shipping_shamcash_code ~ '^[A-Za-z0-9][A-Za-z0-9 _.:/+-]{2,159}$'),
  add column shipping_shamcash_name text check (shipping_shamcash_name is null or length(btrim(shipping_shamcash_name)) between 1 and 120),
  add constraint commerce_settings_delivery_methods check (cardinality(delivery_payment_methods) between 1 and 3
    and delivery_payment_methods <@ array['cash','shamcash_cod','shamcash_prepaid']),
  add constraint commerce_settings_shipping_methods check (cardinality(shipping_payment_methods) between 1 and 2
    and shipping_payment_methods <@ array['cash','shamcash_prepaid']);
-- Delivery starts as cash only, like Sham Cash off by default; today's switch decides the list of an existing row.
update public.commerce_settings set delivery_payment_methods = case when shamcash_enabled then array['cash','shamcash_cod','shamcash_prepaid'] else array['cash'] end
  where id;

alter table public.orders add column collection_fee numeric(12,2) check (collection_fee is null or collection_fee >= 0);

-- The methods of an area's kind of order, and whether prepaid can be paid there now.
create function naturecare_private.checkout_methods(p_area uuid) returns text[]
language sql stable security definer set search_path = '' as $$
  select coalesce((select case when a.fulfillment_mode = 'shipping' then s.shipping_payment_methods else s.delivery_payment_methods end
    from public.commerce_settings s left join public.delivery_areas a on a.id = p_area where s.id), array['cash'])
$$;

create function naturecare_private.prepaid_ready_for(p_area uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select case when a.fulfillment_mode = 'shipping'
    then exists (select 1 from public.commerce_settings s where s.id and s.shipping_shamcash_code is not null)
    else naturecare_private.area_prepaid_ready(p_area) end
  from public.delivery_areas a where a.id = p_area
$$;

create function naturecare_private.method_label(p_method text, p_shipping boolean) returns text language sql immutable set search_path = '' as $$
  select case when p_shipping and p_method = 'cash' then 'نقداً لشركة الشحن عند الاستلام' else naturecare_private.payment_label(p_method) end
$$;

-- What the checkout reads. A shipping area names its company and offers no door; the code is never part of it.
create or replace function public.commerce_checkout_options(p_area uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.commerce_settings; a public.delivery_areas; ship boolean; methods text[]; company text;
begin
  if naturecare_private.member_id() is null and not public.is_admin() then raise exception 'يتطلب عضوية فعالة'; end if;
  select * into s from public.commerce_settings where id;
  if p_area is not null then select * into a from public.delivery_areas where id = p_area; end if;
  ship := coalesce(a.fulfillment_mode = 'shipping', false);
  methods := naturecare_private.checkout_methods(p_area);
  if ship then select c.name into company from public.shipping_companies c where c.id = a.shipping_company_id; end if;
  return jsonb_build_object('door_enabled', not ship and coalesce(s.door_delivery_enabled, false),
    'door_fee', case when ship then 0 else coalesce(s.door_delivery_fee, 0) end,
    'methods', to_jsonb(methods),
    'shamcash_enabled', methods && array['shamcash_cod','shamcash_prepaid'],
    'prepaid_ready', case when p_area is null then null when not ('shamcash_prepaid' = any(methods)) then false
      else coalesce(naturecare_private.prepaid_ready_for(p_area), false) end)
    || case when ship then jsonb_build_object('fulfillment', 'shipping', 'shipping_company', company) else '{}'::jsonb end;
end $$;

-- The administration's payment settings. Each kind keeps at least one method; the lists keep a fixed order.
create function naturecare_private.payment_settings_json() returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('delivery_methods', to_jsonb(s.delivery_payment_methods), 'shipping_methods', to_jsonb(s.shipping_payment_methods),
    'shipping_code', s.shipping_shamcash_code, 'shipping_account_name', s.shipping_shamcash_name, 'updated_at', s.updated_at)
  from public.commerce_settings s where s.id
$$;

create function public.admin_save_payment_settings(p_delivery text[], p_shipping text[], p_shipping_code text default null,
  p_shipping_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare delivery text[]; shipping text[]; code text := nullif(btrim(coalesce(p_shipping_code, '')), '');
  label text := nullif(btrim(coalesce(p_shipping_name, '')), '');
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if exists (select 1 from unnest(coalesce(p_delivery, '{}')) m where m is null or m not in ('cash','shamcash_cod','shamcash_prepaid')) then
    raise exception 'طريقة دفع غير معروفة لطلبات التوصيل'; end if;
  if exists (select 1 from unnest(coalesce(p_shipping, '{}')) m where m is null or m not in ('cash','shamcash_prepaid')) then
    raise exception 'طلبات الشحن تُدفع نقداً لشركة الشحن أو بشام كاش مسبقاً فقط'; end if;
  delivery := array(select m from unnest(array['cash','shamcash_cod','shamcash_prepaid']) with ordinality x(m, n) where m = any(p_delivery) order by n);
  shipping := array(select m from unnest(array['cash','shamcash_prepaid']) with ordinality x(m, n) where m = any(p_shipping) order by n);
  if cardinality(delivery) = 0 or cardinality(shipping) = 0 then raise exception 'أبقِ طريقة دفع واحدة على الأقل لكل نوع من الطلبات'; end if;
  if code is not null and code !~ '^[A-Za-z0-9][A-Za-z0-9 _.:/+-]{2,159}$' then raise exception 'رمز شام كاش غير صالح: أحرف لاتينية وأرقام من 3 إلى 160'; end if;
  if length(coalesce(label, '')) > 120 then raise exception 'اسم الحساب أطول من 120 حرفاً'; end if;
  if shipping = array['shamcash_prepaid'] and code is null then
    raise exception 'أضف رمز شام كاش لطلبات الشحن قبل جعل الدفع المسبق طريقتها الوحيدة'; end if;
  update public.commerce_settings set delivery_payment_methods = delivery, shipping_payment_methods = shipping,
    shamcash_enabled = delivery && array['shamcash_cod','shamcash_prepaid'], shipping_shamcash_code = code,
    shipping_shamcash_name = case when code is null then null else label end, updated_at = now() where id;
  return naturecare_private.payment_settings_json();
end $$;

-- The door settings. p_shamcash_enabled null leaves the methods as they are; true or false is the older switch for delivery.
create or replace function public.admin_save_checkout_settings(p_door_enabled boolean, p_door_fee numeric, p_shamcash_enabled boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if p_door_fee is null or p_door_fee < 0 or p_door_fee > 9999999999.99 or p_door_fee <> round(p_door_fee, 2) then raise exception 'أجرة التوصيل لباب المنزل غير صالحة'; end if;
  if coalesce(p_door_enabled, false) and p_door_fee = 0 then raise exception 'حدّد أجرة التوصيل لباب المنزل قبل تفعيله'; end if;
  update public.commerce_settings set door_delivery_enabled = coalesce(p_door_enabled, false), door_delivery_fee = p_door_fee,
    shamcash_enabled = coalesce(p_shamcash_enabled, shamcash_enabled),
    delivery_payment_methods = case when p_shamcash_enabled is null then delivery_payment_methods
      when p_shamcash_enabled then case when delivery_payment_methods && array['shamcash_cod','shamcash_prepaid'] then delivery_payment_methods
        else array['cash','shamcash_cod','shamcash_prepaid'] end
      else array['cash'] end,
    updated_at = now() where id;
  return public.commerce_checkout_options(null);
end $$;

-- 2) Quote: the methods of the area's kind, the door only for delivery, the collection fee for cash shipping ---------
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
    'payment_method', method, 'payment_status', case when method = 'shamcash_prepaid' then 'awaiting' else 'due' end) || extra;
end $$;

-- 3) The order keeps its collection fee inside its total ----------------------------------------------------------
create function naturecare_private.trg_shipping_collection_fee() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.shipping_stage in ('awaiting_confirmation','awaiting_handoff') then
    new.collection_fee := case when new.payment_method = 'cash'
      then naturecare_private.shipping_fee_for(new.carrier_fee_rule -> 'tiers', new.items_total + new.delivery_fee) else 0 end;
  end if;
  new.total := new.items_total + new.delivery_fee + coalesce(new.collection_fee, 0);
  return new;
end $$;
create trigger nc_shipping_collection_fee before update of items_total, delivery_fee, payment_method, total on public.orders
  for each row when (new.fulfillment_type = 'shipping' and new.order_source = 'marketer_app')
  execute function naturecare_private.trg_shipping_collection_fee();

-- The fee the company keeps: the one the customer paid, else (no bands at creation) the bands of the order as before.
create or replace function naturecare_private.shipping_expected_fee(p_order uuid) returns numeric
language plpgsql stable set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or o.fulfillment_type <> 'shipping' then return null; end if;
  return coalesce(o.collection_fee, naturecare_private.shipping_fee_for(
    coalesce(o.carrier_fee_rule, naturecare_private.shipping_fee_rule(o.captain_id, o.shipping_company_id, o.area_id))->'tiers',
    o.items_total + o.delivery_fee));
end $$;

-- 4) The shipping path reads the order's total; prepaid is paid before the hand-off and collects nothing ------------
do $$
declare d text; n text;
  pairs text[][] := array[
    ['public.shipping_contact(uuid,text,text,boolean,boolean)', 'shipping_confirmed_total = items_total + delivery_fee,', 'shipping_confirmed_total = total,'],
    ['public.shipping_contact(uuid,text,text,boolean,boolean)', '(o.items_total + o.delivery_fee)', 'o.total'],
    ['public.shipping_handoff(uuid,text,uuid,text)', 'if o.shipping_confirmed_total is distinct from o.items_total + o.delivery_fee then',
      'if o.payment_method = ''shamcash_prepaid'' and o.payment_status <> ''paid'' then
    raise exception ''لم يُؤكَّد الدفع المسبق بشام كاش بعد؛ تؤكده الإدارة قبل تسليم الشحنة للشركة''; end if;
  if o.shipping_confirmed_total is distinct from o.total then'],
    ['public.shipping_deliver(uuid,text)', 'cod_amount = items_total + delivery_fee,',
      'cod_amount = case when payment_method = ''shamcash_prepaid'' then 0 else total end,'],
    ['public.shipping_deliver(uuid,text)', 'cod_state = ''due_from_carrier'',',
      'cod_state = case when payment_method = ''shamcash_prepaid'' then ''settled'' else ''due_from_carrier'' end,'],
    ['public.shipping_reassign(uuid,uuid,text)', 'if b.shipping_confirmed_total is distinct from b.items_total + b.delivery_fee then',
      'if b.payment_method = ''shamcash_prepaid'' and b.payment_status <> ''paid'' then
    raise exception ''لم يُؤكَّد الدفع المسبق بشام كاش للطلب الجديد بعد؛ تؤكده الإدارة أولاً''; end if;
  if b.shipping_confirmed_total is distinct from b.total then'],
    ['public.shipping_reassign(uuid,uuid,text)', 'a.items_total + a.delivery_fee, n)', 'a.total, n)'],
    ['public.admin_shipping_orders(jsonb)', 'o.cod_state, o.cod_amount, o.items_total, o.delivery_fee,',
      'o.cod_state, o.cod_amount, o.items_total, o.delivery_fee, o.collection_fee, o.total, o.payment_method, o.payment_status, o.paid_at,'],
    ['public.captain_confirm_payment(uuid,uuid)', 'if o.payment_method <> ''shamcash_prepaid'' then raise exception ''هذا الطلب لا يُدفع مسبقاً بشام كاش''; end if;',
      'if o.payment_method <> ''shamcash_prepaid'' then raise exception ''هذا الطلب لا يُدفع مسبقاً بشام كاش''; end if;
  if o.fulfillment_type = ''shipping'' and not public.is_admin() then raise exception ''دفع طلب الشحن المسبق يصل إلى رمز الإدارة، فتؤكده الإدارة''; end if;'],
    ['public.captain_confirm_payment(uuid,uuid)', '''تم الدفع بشام كاش، لا تحصيل عند الباب''',
      'case when o.fulfillment_type = ''shipping'' then ''تم الدفع بشام كاش، تُشحن الطلبية دون تحصيل'' else ''تم الدفع بشام كاش، لا تحصيل عند الباب'' end']];
  i int;
begin
  for i in 1 .. array_length(pairs, 1) loop
    d := pg_get_functiondef(pairs[i][1]::regprocedure);
    n := replace(d, pairs[i][2], pairs[i][3]);
    if n = d then raise exception 'no anchor in %: %', pairs[i][1], pairs[i][2]; end if;
    execute n;
  end loop;
end $$;

-- 5) Payment facts on every read, the marketer's prepaid code, and the captain's change of method -----------------
create or replace function naturecare_private.order_payment_json(p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('delivery_mode', o.delivery_mode, 'door_fee', o.door_fee, 'area_fee', o.delivery_fee - o.door_fee,
    'door_address', o.door_address, 'method', o.payment_method,
    'method_label', naturecare_private.method_label(o.payment_method, o.fulfillment_type = 'shipping'),
    'status', o.payment_status, 'paid_at', o.paid_at, 'changed_at', o.payment_changed_at)
    || case when o.fulfillment_type = 'shipping' then jsonb_build_object('fulfillment', 'shipping', 'collection_fee', o.collection_fee) else '{}'::jsonb end
  from public.orders o where o.id = p_order
$$;

create or replace function public.commerce_order_payment_code(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); o public.orders; code text; label text; is_open boolean;
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  select * into o from public.orders where id = p_order and membership_id = member;
  if o.id is null then raise exception 'الطلب غير موجود'; end if;
  if o.payment_method <> 'shamcash_prepaid' then raise exception 'هذا الطلب لا يُدفع مسبقاً بشام كاش'; end if;
  -- A shipping order is paid to the administration's code; a delivery order to its captain's.
  if o.fulfillment_type = 'shipping' then
    select s.shipping_shamcash_code, s.shipping_shamcash_name into code, label from public.commerce_settings s where s.id;
  else
    select p.shamcash_code, p.account_name into code, label from naturecare_private.captain_payment_accounts p where p.captain_id = o.captain_id;
  end if;
  is_open := o.payment_status = 'awaiting' and o.status not in ('delivered','cancelled','returned');
  return jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'total', o.total, 'customer_name', o.customer_name,
    'customer_phone', o.customer_phone, 'status', o.payment_status, 'paid_at', o.paid_at, 'order_status', o.status,
    'available', is_open and code is not null, 'payee', case when o.fulfillment_type = 'shipping' then 'administration' else 'captain' end,
    'code', case when is_open then code end, 'account_name', case when is_open then label end);
end $$;

create or replace function public.captain_change_payment_method(p_order uuid, p_method text, p_note text default null, p_request uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); actor uuid := public.current_business_auth_id(); o public.orders; outcome jsonb;
  n text := nullif(btrim(coalesce(p_note, '')), ''); next_status text; who text; line text; ship boolean; methods text[];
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
  methods := naturecare_private.checkout_methods(o.area_id);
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
    line := naturecare_private.method_label(o.payment_method, ship) || ' ← ' || naturecare_private.method_label(p_method, ship);
    insert into public.order_events(order_id, status, note) values (o.id, o.status, 'غيّر ' || who || ' طريقة الدفع: ' || line || coalesce(' — ' || n, ''));
    perform public.notify('admin', null, 'payment_method', 'warning', 'تغيّرت طريقة دفع الطلب #' || o.order_no,
      who || ': ' || line || coalesce(' — ' || n, ''), o.id);
    perform naturecare_private.tell_marketer_payment(o, 'تغيّرت طريقة الدفع: ' || line);
  end if;
  outcome := naturecare_private.order_payment_json(o.id) || jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'changed', o.payment_method <> p_method);
  if p_request is not null then update naturecare_private.payment_requests set result = outcome where actor_id = actor and request_id = p_request; end if;
  return outcome;
end $$;

revoke all on function naturecare_private.checkout_methods(uuid), naturecare_private.prepaid_ready_for(uuid), naturecare_private.method_label(text, boolean),
  naturecare_private.payment_settings_json(), naturecare_private.trg_shipping_collection_fee() from public, anon, authenticated;
revoke all on function public.admin_save_payment_settings(text[], text[], text, text) from public, anon;
grant execute on function public.admin_save_payment_settings(text[], text[], text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
