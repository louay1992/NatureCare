-- A later change of a shipping order's payment method (owner, 2 December 2026):
--   «في حال اختيار طلب الشحن طريقة الدفع تبعه تكون شام كاش مسبقا، رسوم التحصيل لا تحسب … في حال تغيير طريقة الدفع للطلب
--    لاحقا تضاف رسوم التحصيل على الطلب. وأيضا مع ملاحظة تأكيد لمسؤول الشحن وإشعار للمسوقة بتم تغيير طريقة الدفع للطلب
--    وإضافة رسوم تحصيل بقيمة كذا.»
-- Prepaid shipping already carries a collection fee of 0 and the fee follows the method (20261202210000). This adds:
--   * captain_payment_method_quote: what a change would do to the order (fee and total before and after, and whether the
--     customer must agree to a new total), so the shipping officer confirms the amount before saving;
--   * the amount of the fee added or removed, and the new total, in the marketer's notice, the administration's alert and
--     the order's history;
--   * a confirmed order whose total changes goes back to the customer's confirmation: the customer agreed to the old total,
--     and the hand-off already refuses a total the customer did not agree to.
begin;

-- The collection fee a shipping order carries under a method: the company's bands on products and shipping for cash
-- to the company, nothing for Sham Cash prepaid. Null when the company has no bands.
create function naturecare_private.shipping_collection_for(o public.orders, p_method text) returns numeric
language sql stable set search_path = '' as $$
  select case when p_method = 'cash'
    then naturecare_private.shipping_fee_for(o.carrier_fee_rule -> 'tiers', o.items_total + o.delivery_fee) else 0 end
$$;

create or replace function naturecare_private.trg_shipping_collection_fee() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.shipping_stage in ('awaiting_confirmation','awaiting_handoff') then
    new.collection_fee := naturecare_private.shipping_collection_for(new, new.payment_method);
  end if;
  new.total := new.items_total + new.delivery_fee + coalesce(new.collection_fee, 0);
  return new;
end $$;

create function naturecare_private.money_text(p numeric) returns text language sql immutable set search_path = '' as $$
  select to_char(coalesce(p, 0), 'FM999,999,999,990') || ' ل.س'
$$;

-- What a change of method does to the order's amounts, before the officer saves it.
create function public.captain_payment_method_quote(p_order uuid, p_method text) returns jsonb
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
  follows := ship and o.order_source = 'marketer_app' and o.shipping_stage in ('awaiting_confirmation','awaiting_handoff');
  after := case when follows then naturecare_private.shipping_collection_for(o, p_method) else o.collection_fee end;
  total_after := case when follows then o.items_total + o.delivery_fee + coalesce(after, 0) else o.total end;
  return jsonb_build_object('order_id', o.id, 'method', p_method, 'method_label', naturecare_private.method_label(p_method, ship),
    'current_method', o.payment_method, 'shipping', ship, 'collection_before', o.collection_fee, 'collection_after', after,
    'total_before', o.total, 'total_after', total_after,
    'reconfirm', ship and o.shipping_stage = 'awaiting_handoff' and total_after is distinct from o.shipping_confirmed_total);
end $$;

-- The fee added or removed by a change, and the total it leaves, in words.
create function naturecare_private.collection_change_text(p_before numeric, p_after numeric, p_total numeric) returns text
language sql immutable set search_path = '' as $$
  select case
    when coalesce(p_before, 0) = coalesce(p_after, 0) then null
    when coalesce(p_before, 0) = 0 then 'أُضيفت رسوم تحصيل بقيمة ' || naturecare_private.money_text(p_after)
      || '، والإجمالي الآن ' || naturecare_private.money_text(p_total) || '.'
    when coalesce(p_after, 0) = 0 then 'أُلغيت رسوم التحصيل (' || naturecare_private.money_text(p_before)
      || ') لأن الدفع المسبق بشام كاش بلا رسوم تحصيل، والإجمالي الآن ' || naturecare_private.money_text(p_total) || '.'
    else 'تغيّرت رسوم التحصيل من ' || naturecare_private.money_text(p_before) || ' إلى ' || naturecare_private.money_text(p_after)
      || '، والإجمالي الآن ' || naturecare_private.money_text(p_total) || '.' end
$$;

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

revoke all on function naturecare_private.shipping_collection_for(public.orders, text), naturecare_private.money_text(numeric),
  naturecare_private.collection_change_text(numeric, numeric, numeric) from public, anon, authenticated;
revoke all on function public.captain_payment_method_quote(uuid, text) from public, anon;
grant execute on function public.captain_payment_method_quote(uuid, text) to authenticated;

notify pgrst, 'reload schema';
commit;
