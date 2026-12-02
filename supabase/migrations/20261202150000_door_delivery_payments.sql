-- Door delivery and Sham Cash payments (owner batch, 2 December 2026).
--
-- Delivery: the marketer keeps choosing the province and area (the area fee is unchanged). She may also choose
-- «التوصيل لباب المنزل»: the administration sets one extra fee (and turns the option on) in commerce_settings. The
-- extra fee is stored on the order as door_fee and is part of delivery_fee, so the customer's total, the captain's
-- delivery wage (captain_balances.fees_total, the account overview, statements) and every existing report include it
-- without a second accounting path. A door order also keeps the structured home address (door_address).
--
-- Payment: cash on delivery (as before), Sham Cash on delivery, or Sham Cash prepaid. A prepaid order shows the
-- marketer the Sham Cash code of the order's captain (set per captain from the console, read only through scoped
-- functions) until the captain confirms the payment. Paid prepaid orders collect nothing at the door. The amount owed
-- to the company is unchanged for every method: the customer's money reached the captain (in cash or in his Sham
-- Cash account), so the custody ledger, rounds and balances keep exactly the same rules; statistics only add a
-- breakdown by method.
--
-- Older apps keep calling commerce_quote_order/commerce_submit_order: their orders are street delivery, cash.
begin;
set local lock_timeout = '5s';

-- 1) Settings and per-captain Sham Cash accounts --------------------------------------------------------------
alter table public.commerce_settings
  add column door_delivery_enabled boolean not null default false,
  add column door_delivery_fee numeric(12,2) not null default 0 check (door_delivery_fee between 0 and 9999999999.99),
  add column shamcash_enabled boolean not null default false;

create table naturecare_private.captain_payment_accounts (
  captain_id uuid primary key references public.captains(id) on delete cascade,
  shamcash_code text not null check (shamcash_code ~ '^[A-Za-z0-9][A-Za-z0-9 _.:/+-]{2,159}$'),
  account_name text check (account_name is null or length(btrim(account_name)) between 1 and 120),
  updated_at timestamptz not null default now(),
  updated_by text
);
alter table naturecare_private.captain_payment_accounts enable row level security;
revoke all on naturecare_private.captain_payment_accounts from public, anon, authenticated;

-- One row per captain action (confirm a payment, change the method): a resend after a lost answer returns the first
-- result and never records twice.
create table naturecare_private.payment_requests (
  actor_id uuid not null,
  request_id uuid not null,
  order_id uuid not null references public.orders(id) on delete cascade,
  action text not null check (action in ('confirm','method')),
  fingerprint bytea not null,
  result jsonb,
  created_at timestamptz not null default now(),
  primary key (actor_id, request_id)
);
alter table naturecare_private.payment_requests enable row level security;
revoke all on naturecare_private.payment_requests from public, anon, authenticated;

-- 2) Order columns ------------------------------------------------------------------------------------------------
alter table public.orders
  add column delivery_mode text not null default 'street' check (delivery_mode in ('street','door')),
  add column door_fee numeric(12,2) not null default 0 check (door_fee >= 0),
  add column door_address jsonb check (door_address is null or jsonb_typeof(door_address) = 'object'),
  add column payment_method text not null default 'cash' check (payment_method in ('cash','shamcash_cod','shamcash_prepaid')),
  add column payment_status text not null default 'due' check (payment_status in ('due','awaiting','paid')),
  add column paid_at timestamptz,
  add column paid_by text,
  add column payment_changed_at timestamptz;
create index orders_payment_method on public.orders(payment_method, payment_status) where payment_method <> 'cash';

create function naturecare_private.payment_label(p text) returns text language sql immutable set search_path = '' as $$
  select case p when 'cash' then 'نقداً عند الاستلام' when 'shamcash_cod' then 'شام كاش عند الاستلام'
    when 'shamcash_prepaid' then 'شام كاش مسبقاً' else p end
$$;

-- The payment and delivery facts of one order, as every app and the console read them.
create function naturecare_private.order_payment_json(p_order uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('delivery_mode', o.delivery_mode, 'door_fee', o.door_fee, 'area_fee', o.delivery_fee - o.door_fee,
    'door_address', o.door_address, 'method', o.payment_method, 'method_label', naturecare_private.payment_label(o.payment_method),
    'status', o.payment_status, 'paid_at', o.paid_at, 'changed_at', o.payment_changed_at)
  from public.orders o where o.id = p_order
$$;

-- Payment fields change only through the functions below; the delivery mode and door fee never change after creation.
-- Delivering a prepaid order needs the captain's confirmation first (or a change of method); an order collected at the
-- door is marked paid when it is delivered.
create function naturecare_private.order_payment_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if row(new.delivery_mode, new.door_fee, new.payment_method, new.payment_status, new.paid_at, new.paid_by, new.payment_changed_at)
     is distinct from row(old.delivery_mode, old.door_fee, old.payment_method, old.payment_status, old.paid_at, old.paid_by, old.payment_changed_at)
     and coalesce(current_setting('naturecare.payment_override', true), '') <> 'payment:' || old.id::text then
    raise exception 'طريقة التوصيل والدفع محفوظة؛ استخدم مسار الدفع المعتمد';
  end if;
  if new.delivery_mode = 'door' and new.door_address is null then raise exception 'عنوان باب المنزل مطلوب'; end if;
  if new.status = 'delivered' and old.status is distinct from 'delivered' then
    if new.payment_method = 'shamcash_prepaid' and new.payment_status <> 'paid' then
      raise exception 'لم يُؤكَّد الدفع المسبق بشام كاش؛ أكّد الدفع أو غيّر طريقة الدفع قبل التسليم';
    end if;
    if new.payment_status = 'due' then
      new.payment_status := 'paid'; new.paid_at := now(); new.paid_by := 'collected';
    end if;
  end if;
  return new;
end $$;
create trigger order_payment_guard before update on public.orders for each row execute function naturecare_private.order_payment_guard();

create function naturecare_private.set_order_payment(p_order uuid, p_method text, p_status text, p_paid_by text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  perform set_config('naturecare.payment_override', 'payment:' || p_order::text, true);
  update public.orders set payment_method = p_method, payment_status = p_status,
    paid_at = case when p_status = 'paid' then now() else null end,
    paid_by = case when p_status = 'paid' then p_paid_by else null end,
    payment_changed_at = case when payment_method is distinct from p_method then now() else payment_changed_at end
  where id = p_order;
  perform set_config('naturecare.payment_override', '', true);
end $$;

-- 3) Options the checkout reads, and the administration's settings ------------------------------------------------
create function naturecare_private.area_prepaid_ready(p_area uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.delivery_areas a join public.captains c on c.id = a.captain_id and c.active
    join public.warehouses w on w.id = c.warehouse_id
    join naturecare_private.captain_payment_accounts p on p.captain_id = c.id where a.id = p_area)
$$;

create function public.commerce_checkout_options(p_area uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare s public.commerce_settings;
begin
  if naturecare_private.member_id() is null and not public.is_admin() then raise exception 'يتطلب عضوية فعالة'; end if;
  select * into s from public.commerce_settings where id;
  return jsonb_build_object('door_enabled', coalesce(s.door_delivery_enabled, false), 'door_fee', coalesce(s.door_delivery_fee, 0),
    'shamcash_enabled', coalesce(s.shamcash_enabled, false),
    'prepaid_ready', case when p_area is null then null else coalesce(s.shamcash_enabled, false) and naturecare_private.area_prepaid_ready(p_area) end);
end $$;

create function public.admin_save_checkout_settings(p_door_enabled boolean, p_door_fee numeric, p_shamcash_enabled boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if p_door_fee is null or p_door_fee < 0 or p_door_fee > 9999999999.99 or p_door_fee <> round(p_door_fee, 2) then raise exception 'أجرة التوصيل لباب المنزل غير صالحة'; end if;
  if coalesce(p_door_enabled, false) and p_door_fee = 0 then raise exception 'حدّد أجرة التوصيل لباب المنزل قبل تفعيله'; end if;
  update public.commerce_settings set door_delivery_enabled = coalesce(p_door_enabled, false), door_delivery_fee = p_door_fee,
    shamcash_enabled = coalesce(p_shamcash_enabled, false), updated_at = now() where id;
  return public.commerce_checkout_options(null);
end $$;

-- Sham Cash codes: the captain reads his own, the administration reads and sets every captain's.
create function public.captain_payment_account() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id();
begin
  if me is null then raise exception 'غير مسموح'; end if;
  return (select jsonb_build_object('code', shamcash_code, 'account_name', account_name, 'updated_at', updated_at)
    from naturecare_private.captain_payment_accounts where captain_id = me);
end $$;

create function public.admin_captain_payment_accounts() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('captain_id', captain_id, 'code', shamcash_code, 'account_name', account_name,
    'updated_at', updated_at) order by updated_at desc) from naturecare_private.captain_payment_accounts), '[]'::jsonb);
end $$;

create function public.admin_save_captain_payment_account(p_captain uuid, p_code text, p_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare code text := nullif(btrim(coalesce(p_code, '')), ''); label text := nullif(btrim(coalesce(p_name, '')), '');
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if not exists (select 1 from public.captains where id = p_captain) then raise exception 'الكابتن غير موجود'; end if;
  if code is null then
    delete from naturecare_private.captain_payment_accounts where captain_id = p_captain;
    return null;
  end if;
  if code !~ '^[A-Za-z0-9][A-Za-z0-9 _.:/+-]{2,159}$' then raise exception 'رمز شام كاش غير صالح: أحرف لاتينية وأرقام من 3 إلى 160'; end if;
  if length(coalesce(label, '')) > 120 then raise exception 'اسم الحساب أطول من 120 حرفاً'; end if;
  insert into naturecare_private.captain_payment_accounts(captain_id, shamcash_code, account_name, updated_at, updated_by)
    values (p_captain, code, label, now(), auth.jwt() ->> 'email')
    on conflict (captain_id) do update set shamcash_code = excluded.shamcash_code, account_name = excluded.account_name,
      updated_at = now(), updated_by = excluded.updated_by;
  return jsonb_build_object('captain_id', p_captain, 'code', code, 'account_name', label, 'updated_at', now());
end $$;

-- 4) Quote and submit v2 ------------------------------------------------------------------------------------------
create function naturecare_private.checkout_choice(p_options jsonb) returns jsonb
language plpgsql immutable set search_path = '' as $$
declare mode text; method text; a jsonb; part text; clean jsonb := '{}'::jsonb;
begin
  if p_options is not null and jsonb_typeof(p_options) <> 'object' then raise exception 'خيارات التوصيل والدفع غير صالحة'; end if;
  mode := coalesce(nullif(p_options ->> 'delivery_mode', ''), 'street');
  method := coalesce(nullif(p_options ->> 'payment_method', ''), 'cash');
  if mode not in ('street','door') then raise exception 'طريقة التوصيل غير معروفة'; end if;
  if method not in ('cash','shamcash_cod','shamcash_prepaid') then raise exception 'طريقة الدفع غير معروفة'; end if;
  if mode = 'door' then
    a := p_options -> 'door_address';
    if a is null or jsonb_typeof(a) <> 'object' then raise exception 'أكملي عنوان باب المنزل: الشارع والبناء والطابق'; end if;
    foreach part in array array['street','building','floor','apartment','landmark'] loop
      if nullif(btrim(coalesce(a ->> part, '')), '') is not null then
        if length(btrim(a ->> part)) > 200 then raise exception 'تفاصيل عنوان باب المنزل أطول من المسموح'; end if;
        clean := clean || jsonb_build_object(part, btrim(a ->> part));
      end if;
    end loop;
    if coalesce(length(clean ->> 'street'), 0) < 3 or clean ->> 'building' is null or clean ->> 'floor' is null then
      raise exception 'أكملي عنوان باب المنزل: الشارع والبناء والطابق'; end if;
  end if;
  return jsonb_build_object('delivery_mode', mode, 'payment_method', method, 'door_address', case when mode = 'door' then clean end);
end $$;

create function naturecare_private.quote_order_v2(p_member uuid, p_province uuid, p_area uuid, p_items jsonb, p_options jsonb)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare q jsonb; s public.commerce_settings; choice jsonb := naturecare_private.checkout_choice(p_options); door numeric := 0; fee numeric;
begin
  select * into s from public.commerce_settings where id;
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
    'payment_status', case when choice ->> 'payment_method' = 'shamcash_prepaid' then 'awaiting' else 'due' end);
end $$;

create function public.commerce_quote_order_v2(p_province uuid, p_area uuid, p_items jsonb, p_options jsonb default '{}'::jsonb) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id();
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  return naturecare_private.present_quote(naturecare_private.quote_order_v2(member, p_province, p_area, p_items, p_options));
end $$;

-- Same contract as commerce_submit_order (idempotent per actor and request id, the revision must match a fresh quote),
-- plus the delivery and payment choice.
create function public.commerce_submit_order_v2(p_request uuid, p_revision text, p_province uuid, p_area uuid, p_customer jsonb,
  p_items jsonb, p_options jsonb default '{}'::jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); v_actor uuid := public.current_business_auth_id(); q jsonb; previous public.order_submissions;
  oid uuid; cap uuid; reason text; it jsonb; line uuid; payload bytea; choice jsonb; extra text := '';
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
  or coalesce(length(btrim(p_customer ->> 'address')), 0) not between 3 and 1000 then raise exception 'أكمل اسم الزبون ورقمه وعنوانه'; end if;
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
  select btrim(p_customer ->> 'name'), btrim(p_customer ->> 'phone'), btrim(p_customer ->> 'address'), nullif(p_customer ->> 'note', ''),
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

-- 5) The marketer's prepaid code: only for her own prepaid order, only while it waits for the payment ------------
create function public.commerce_order_payment_code(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); o public.orders; acc naturecare_private.captain_payment_accounts; is_open boolean;
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  select * into o from public.orders where id = p_order and membership_id = member;
  if o.id is null then raise exception 'الطلب غير موجود'; end if;
  if o.payment_method <> 'shamcash_prepaid' then raise exception 'هذا الطلب لا يُدفع مسبقاً بشام كاش'; end if;
  select * into acc from naturecare_private.captain_payment_accounts where captain_id = o.captain_id;
  is_open := o.payment_status = 'awaiting' and o.status not in ('delivered','cancelled','returned');
  return jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'total', o.total, 'customer_name', o.customer_name,
    'customer_phone', o.customer_phone, 'status', o.payment_status, 'paid_at', o.paid_at, 'order_status', o.status,
    'available', is_open and acc.captain_id is not null,
    'code', case when is_open then acc.shamcash_code end, 'account_name', case when is_open then acc.account_name end);
end $$;

-- 6) Captain actions ------------------------------------------------------------------------------------------------
create function naturecare_private.tell_marketer_payment(o public.orders, p_body text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if o.membership_id is null then return; end if;
  insert into naturecare_private.marketer_notices(member_id, kind, order_id, title, body) values (o.membership_id, 'order', o.id, 'طلب ' || o.order_no, p_body);
  perform naturecare_private.push_marketer_order(o.id, p_body);
end $$;

create function naturecare_private.payment_request(p_actor uuid, p_request uuid, p_order uuid, p_action text, p_payload jsonb) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare previous naturecare_private.payment_requests; print bytea := sha256(convert_to(p_payload::text, 'UTF8'));
begin
  perform pg_advisory_xact_lock(hashtextextended('payment:' || p_actor::text || ':' || p_request::text, 0));
  select * into previous from naturecare_private.payment_requests where actor_id = p_actor and request_id = p_request;
  if previous.request_id is not null then
    if previous.fingerprint <> print then raise exception 'معرف الإرسال استُخدم لبيانات مختلفة'; end if;
    return coalesce(previous.result, '{}'::jsonb);
  end if;
  insert into naturecare_private.payment_requests(actor_id, request_id, order_id, action, fingerprint) values (p_actor, p_request, p_order, p_action, print);
  return null;
end $$;

create function public.captain_confirm_payment(p_order uuid, p_request uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); actor uuid := public.current_business_auth_id(); o public.orders; outcome jsonb; who text;
begin
  if (me is null and not public.is_admin()) or actor is null then raise exception 'غير مسموح'; end if;
  if p_request is null then raise exception 'معرف الطلب مطلوب'; end if;
  outcome := naturecare_private.payment_request(actor, p_request, p_order, 'confirm', jsonb_build_object('order', p_order));
  if outcome is not null then return outcome; end if;
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'الطلب غير موجود'; end if;
  if not (public.is_admin() or o.captain_id is not distinct from me) then raise exception 'الطلب ليس معك'; end if;
  if o.payment_method <> 'shamcash_prepaid' then raise exception 'هذا الطلب لا يُدفع مسبقاً بشام كاش'; end if;
  if o.status in ('cancelled','returned') then raise exception 'الطلب مغلق؛ لا يمكن تأكيد الدفع'; end if;
  if o.payment_status <> 'paid' then
    who := case when me is not null and o.captain_id = me then 'captain:' || coalesce((select name from public.captains where id = me), '') else 'admin' end;
    perform naturecare_private.set_order_payment(o.id, 'shamcash_prepaid', 'paid', who);
    insert into public.order_events(order_id, status, note) values (o.id, o.status, 'تأكيد الدفع المسبق بشام كاش — ' || o.total);
    perform naturecare_private.tell_marketer_payment(o, 'تم الدفع بشام كاش، لا تحصيل عند الباب');
  end if;
  outcome := naturecare_private.order_payment_json(o.id) || jsonb_build_object('order_id', o.id, 'order_no', o.order_no);
  update naturecare_private.payment_requests set result = outcome where actor_id = actor and request_id = p_request;
  return outcome;
end $$;

create function public.captain_change_payment_method(p_order uuid, p_method text, p_note text default null, p_request uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); actor uuid := public.current_business_auth_id(); o public.orders; outcome jsonb;
  n text := nullif(btrim(coalesce(p_note, '')), ''); s public.commerce_settings; next_status text; who text; line text;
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
  if o.payment_status = 'paid' and o.payment_method <> p_method then raise exception 'الطلب مدفوع مسبقاً؛ لا يمكن تغيير طريقة الدفع بعد تأكيده'; end if;
  select * into s from public.commerce_settings where id;
  if p_method <> 'cash' and p_method <> o.payment_method and not coalesce(s.shamcash_enabled, false) then raise exception 'الدفع بشام كاش غير متاح حالياً'; end if;
  if p_method = 'shamcash_prepaid' and o.payment_method <> 'shamcash_prepaid'
     and not exists (select 1 from naturecare_private.captain_payment_accounts where captain_id = o.captain_id) then
    raise exception 'لا يوجد حساب شام كاش لكابتن الطلب؛ تطلبه من الإدارة'; end if;
  if o.payment_method <> p_method then
    next_status := case when p_method = 'shamcash_prepaid' then 'awaiting' else 'due' end;
    who := case when me is not null and o.captain_id = me then 'الكابتن ' || coalesce((select name from public.captains where id = me), '') else 'الإدارة' end;
    perform naturecare_private.set_order_payment(o.id, p_method, next_status, null);
    line := naturecare_private.payment_label(o.payment_method) || ' ← ' || naturecare_private.payment_label(p_method);
    insert into public.order_events(order_id, status, note) values (o.id, o.status, 'غيّر ' || who || ' طريقة الدفع: ' || line || coalesce(' — ' || n, ''));
    perform public.notify('admin', null, 'payment_method', 'warning', 'تغيّرت طريقة دفع الطلب #' || o.order_no,
      who || ': ' || line || coalesce(' — ' || n, ''), o.id);
    perform naturecare_private.tell_marketer_payment(o, 'تغيّرت طريقة الدفع: ' || line);
  end if;
  outcome := naturecare_private.order_payment_json(o.id) || jsonb_build_object('order_id', o.id, 'order_no', o.order_no, 'changed', o.payment_method <> p_method);
  if p_request is not null then update naturecare_private.payment_requests set result = outcome where actor_id = actor and request_id = p_request; end if;
  return outcome;
end $$;

-- 7) Statistics: delivered orders of a period by payment method. Company amounts and wages follow the existing rules
-- (custody value; no wage on personal-wallet or shipping orders); only the grouping is new.
create function naturecare_private.payment_breakdown(p_captain uuid, p_from date, p_to date) returns jsonb
language sql stable security definer set search_path = '' as $$
  with d as (
    select o.*, naturecare_private.order_custody_value(o.owed_amount, o.items_total) company,
      case when o.order_source = 'personal_wallet' or o.fulfillment_type = 'shipping' then 0 else o.delivery_fee end wage,
      case when o.order_source = 'personal_wallet' then 0 else o.total end paid_by_customer
    from public.orders o
    where o.status = 'delivered' and (p_captain is null or o.captain_id = p_captain)
      and o.delivered_at >= naturecare_private.day_start(p_from) and o.delivered_at < naturecare_private.day_start(p_to + 1)
  )
  select jsonb_build_object('from', p_from, 'to', p_to,
    'methods', (select jsonb_agg(jsonb_build_object('method', m.k, 'label', naturecare_private.payment_label(m.k),
        'orders', (select count(*) from d where d.payment_method = m.k),
        'company', (select coalesce(sum(company), 0) from d where d.payment_method = m.k),
        'wages', (select coalesce(sum(wage), 0) from d where d.payment_method = m.k),
        'door_fees', (select coalesce(sum(door_fee), 0) from d where d.payment_method = m.k),
        'received', (select coalesce(sum(paid_by_customer), 0) from d where d.payment_method = m.k)) order by m.n)
      from (values (1, 'cash'), (2, 'shamcash_cod'), (3, 'shamcash_prepaid')) m(n, k)),
    'totals', jsonb_build_object('orders', (select count(*) from d), 'company', (select coalesce(sum(company), 0) from d),
      'wages', (select coalesce(sum(wage), 0) from d), 'door_fees', (select coalesce(sum(door_fee), 0) from d),
      'door_orders', (select count(*) from d where delivery_mode = 'door'),
      'received', (select coalesce(sum(paid_by_customer), 0) from d),
      'cash', (select coalesce(sum(paid_by_customer), 0) from d where payment_method = 'cash'),
      'shamcash', (select coalesce(sum(paid_by_customer), 0) from d where payment_method <> 'cash')),
    'awaiting', (select count(*) from public.orders o where o.payment_method = 'shamcash_prepaid' and o.payment_status = 'awaiting'
      and o.status not in ('delivered','cancelled','returned') and (p_captain is null or o.captain_id = p_captain)))
$$;

create function public.captain_payment_breakdown(p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); d1 date := coalesce(p_from, naturecare_private.today()); d2 date := coalesce(p_to, p_from, naturecare_private.today());
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if d2 < d1 or d2 - d1 > 400 then raise exception 'اختر فترة صحيحة لا تتجاوز سنة'; end if;
  return naturecare_private.payment_breakdown(me, d1, d2) || jsonb_build_object('currency', naturecare_private.currency_label());
end $$;

create function public.admin_payment_breakdown(p_from date default null, p_to date default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare d1 date := coalesce(p_from, naturecare_private.today() - 29); d2 date := coalesce(p_to, naturecare_private.today());
begin
  if not public.is_admin() then raise exception 'يلزم حساب الإدارة الكامل'; end if;
  if d2 < d1 or d2 - d1 > 400 then raise exception 'اختر فترة صحيحة لا تتجاوز سنة'; end if;
  return naturecare_private.payment_breakdown(null, d1, d2) || jsonb_build_object('captains', coalesce((
    select jsonb_agg(naturecare_private.payment_breakdown(c.id, d1, d2) || jsonb_build_object('captain_id', c.id, 'name', c.name) order by c.name)
    from public.captains c where exists (select 1 from public.orders o where o.captain_id = c.id and o.status = 'delivered'
      and o.delivered_at >= naturecare_private.day_start(d1) and o.delivered_at < naturecare_private.day_start(d2 + 1))), '[]'::jsonb));
end $$;

-- 8) Reads: the marketer's order history and timeline, and the console's order rows and filters --------------------
alter function naturecare_private.order_row(public.orders) rename to order_row_before_payment;
create function naturecare_private.order_row(o public.orders) returns jsonb
language sql stable security definer set search_path = '' as $$
  select naturecare_private.order_row_before_payment(o) || jsonb_build_object('payment', naturecare_private.order_payment_json(o.id))
$$;
revoke all on function naturecare_private.order_row(public.orders), naturecare_private.order_row_before_payment(public.orders) from public, anon, authenticated;
alter function naturecare_private.order_matches(public.orders, jsonb) rename to order_matches_before_payment;
create function naturecare_private.order_matches(o public.orders, f jsonb) returns boolean
language sql stable security definer set search_path = '' as $$
  select (nullif(f ->> 'payment_method', '') is null or o.payment_method = f ->> 'payment_method')
    and (nullif(f ->> 'payment_status', '') is null or o.payment_status = f ->> 'payment_status')
    and (nullif(f ->> 'delivery_mode', '') is null or o.delivery_mode = f ->> 'delivery_mode')
    and naturecare_private.order_matches_before_payment(o, f - 'payment_method' - 'payment_status' - 'delivery_mode')
$$;
alter function naturecare_private.check_order_filters(jsonb) rename to check_order_filters_before_payment;
create function naturecare_private.check_order_filters(f jsonb) returns void
language plpgsql immutable set search_path = '' as $$
begin
  perform naturecare_private.check_order_filters_before_payment(f);
  if coalesce(f ->> 'payment_method', '') not in ('', 'cash', 'shamcash_cod', 'shamcash_prepaid')
    or coalesce(f ->> 'payment_status', '') not in ('', 'due', 'awaiting', 'paid')
    or coalesce(f ->> 'delivery_mode', '') not in ('', 'street', 'door') then raise exception 'فلتر غير صالح'; end if;
end $$;
revoke all on function naturecare_private.order_matches(public.orders, jsonb), naturecare_private.order_matches_before_payment(public.orders, jsonb),
  naturecare_private.check_order_filters(jsonb), naturecare_private.check_order_filters_before_payment(jsonb) from public, anon, authenticated;
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.marketer_order_history(timestamptz,uuid)'::regprocedure);
  n := replace(d, '''assignment_reason'',q.assignment_reason,', '''assignment_reason'',q.assignment_reason,''payment'',naturecare_private.order_payment_json(q.id),');
  if n = d then raise exception 'no anchor in marketer_order_history'; end if;
  execute n;
end $$;

create or replace function public.commerce_my_order_events(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); who text;
begin
  if member is null then raise exception 'يتطلب عضوية فعالة'; end if;
  select cancelled_by into who from public.orders where id = p_order and membership_id = member;
  if not found then raise exception 'الطلب غير موجود'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('status', e.status, 'at', e.created_at,
      'kind', case when e.n = 1 then 'created' when e.note like 'وافق الإداري على تعديل%' then 'price'
        when e.note like 'عدّلت المسوّقة الطلب%' then 'edit'
        when e.note like 'تأكيد الدفع المسبق%' then 'payment'
        when e.note like 'غيّر % طريقة الدفع:%' then 'payment_method'
        when e.status = 'cancelled' and who = 'admin' then 'admin_cancel'
        when e.status = 'cancelled' and who = 'marketer' then 'marketer_cancel' else 'status' end)
      || case when e.note like 'غيّر % طريقة الدفع:%' then jsonb_build_object('note', substring(e.note from 'طريقة الدفع: (.*)$')) else '{}'::jsonb end
    order by e.created_at, e.id)
    from (select x.*, row_number() over (order by x.created_at, x.id) n from public.order_events x where x.order_id = p_order) e), '[]'::jsonb);
end $$;

revoke all on function naturecare_private.payment_label(text), naturecare_private.order_payment_json(uuid), naturecare_private.order_payment_guard(),
  naturecare_private.set_order_payment(uuid, text, text, text), naturecare_private.area_prepaid_ready(uuid), naturecare_private.checkout_choice(jsonb),
  naturecare_private.quote_order_v2(uuid, uuid, uuid, jsonb, jsonb), naturecare_private.tell_marketer_payment(public.orders, text),
  naturecare_private.payment_request(uuid, uuid, uuid, text, jsonb), naturecare_private.payment_breakdown(uuid, date, date) from public, anon, authenticated;
revoke all on function public.commerce_checkout_options(uuid), public.admin_save_checkout_settings(boolean, numeric, boolean),
  public.captain_payment_account(), public.admin_captain_payment_accounts(), public.admin_save_captain_payment_account(uuid, text, text),
  public.commerce_quote_order_v2(uuid, uuid, jsonb, jsonb), public.commerce_submit_order_v2(uuid, text, uuid, uuid, jsonb, jsonb, jsonb),
  public.commerce_order_payment_code(uuid), public.captain_confirm_payment(uuid, uuid), public.captain_change_payment_method(uuid, text, text, uuid),
  public.captain_payment_breakdown(date, date), public.admin_payment_breakdown(date, date) from public, anon;
grant execute on function public.commerce_checkout_options(uuid), public.admin_save_checkout_settings(boolean, numeric, boolean),
  public.captain_payment_account(), public.admin_captain_payment_accounts(), public.admin_save_captain_payment_account(uuid, text, text),
  public.commerce_quote_order_v2(uuid, uuid, jsonb, jsonb), public.commerce_submit_order_v2(uuid, text, uuid, uuid, jsonb, jsonb, jsonb),
  public.commerce_order_payment_code(uuid), public.captain_confirm_payment(uuid, uuid), public.captain_change_payment_method(uuid, text, text, uuid),
  public.captain_payment_breakdown(date, date), public.admin_payment_breakdown(date, date) to authenticated;

notify pgrst, 'reload schema';
commit;
