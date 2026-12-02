-- Marketer app (owner batch, 2 December 2026): the marketer edits or cancels her own ordinary order while it is still
-- waiting for a captain or assigned to one, and never once delivery has started («قيد التوصيل») or stock is reserved.
--  * Edit: quantities and removal of lines at their saved prices (no new products; a new product is a new order),
--    and the customer's name, phone, address and note. Totals are recomputed; any reservation follows the lines.
--  * Cancel: with a reason. The order is cancelled by the marketer (cancelled_by = 'marketer').
--  * Both are strict: the order must still be in the status the app showed (p_expected_status), otherwise the call
--    fails with SQLSTATE NC409 and the current status, so the app can say the order moved on meanwhile.
--  * Both are idempotent per request id: a resend after a lost answer returns the first result and changes nothing;
--    the same id with other data is refused.
--  * Each change is written to the order's events (the audit trail the console and both apps read) and the assigned
--    captain, if any, is notified. Pending captain proposals and price requests on edited lines are closed.
-- The offline queue of the app relies on commerce_submit_order, which is already idempotent per (actor, request id)
-- through public.order_submissions; nothing changes there.
begin;
set local lock_timeout = '5s';

-- 1) Who cancelled: the marketer joins the administration, the captain and the system.
alter table public.orders drop constraint if exists orders_cancelled_by_check;
alter table public.orders add constraint orders_cancelled_by_check check (cancelled_by in ('admin', 'captain', 'system', 'marketer'));
create or replace function naturecare_private.record_cancellation() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'cancelled' and old.status is distinct from 'cancelled' then
    new.cancelled_by := case when coalesce(current_setting('naturecare.cancel_actor', true), '') = 'marketer:' || old.id::text then 'marketer'
      when public.is_admin() then 'admin' when public.my_captain_id() is not null then 'captain' else 'system' end;
  elsif new.status is distinct from 'cancelled' then
    new.cancelled_by := null;
  end if;
  return new;
end $$;
revoke all on function naturecare_private.record_cancellation() from public, anon, authenticated;

-- 2) One result per request id and actor, so a resent edit or cancel is answered without acting twice.
create table naturecare_private.marketer_order_actions (
  actor_id uuid not null,
  request_id uuid not null,
  order_id uuid not null references public.orders(id) on delete cascade,
  kind text not null check (kind in ('edit', 'cancel')),
  fingerprint bytea not null,
  result jsonb not null,
  created_at timestamptz not null default now(),
  primary key (actor_id, request_id)
);
create index marketer_order_actions_order on naturecare_private.marketer_order_actions(order_id, created_at desc);
alter table naturecare_private.marketer_order_actions enable row level security;
revoke all on naturecare_private.marketer_order_actions from public, anon, authenticated;

create function naturecare_private.order_status_word(p_status text) returns text
language sql immutable set search_path = '' as $$
  select case p_status when 'new' then 'بانتظار الإسناد' when 'assigned' then 'أُسند للكابتن' when 'in_delivery' then 'قيد التوصيل'
    when 'no_answer' then 'لم يردّ الزبون' when 'closed' then 'مغلق' when 'other' then 'ملاحظة من الكابتن'
    when 'delivered' then 'تم التسليم' when 'cancelled' then 'ملغي' when 'returned' then 'مرتجع' else 'حالة أخرى' end
$$;

-- The order of the signed-in member, locked, and still open to her edit or cancel; otherwise a clear refusal.
create function naturecare_private.marketer_open_order(p_order uuid, p_expected text, p_member uuid) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null or o.membership_id is distinct from p_member then raise exception 'الطلب غير متاح'; end if;
  if o.order_source <> 'marketer_app' then raise exception 'يمكن تعديل الطلبات العادية فقط من التطبيق'; end if;
  if o.status not in ('new', 'assigned') or exists (select 1 from public.stock_reservations where order_id = o.id) then
    raise exception using errcode = 'NC409', message = 'لم يعد التعديل متاحاً: الطلب الآن «' || naturecare_private.order_status_word(o.status) || '»',
      detail = o.status;
  end if;
  if p_expected is distinct from o.status then
    raise exception using errcode = 'NC409', message = 'تغيّرت حالة الطلب إلى «' || naturecare_private.order_status_word(o.status) || '». راجعيه ثم أعيدي المحاولة.',
      detail = o.status;
  end if;
  return o;
end $$;

-- 3) Edit lines and customer details. p_items: [{product_id, qty}] for the lines to keep; p_customer: {name, phone, address, note}.
create function public.marketer_edit_order(p_request uuid, p_order uuid, p_expected_status text, p_items jsonb, p_customer jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); actor uuid := public.current_business_auth_id();
  previous naturecare_private.marketer_order_actions; o public.orders; it record; line public.order_items; product public.products;
  kept uuid[] := '{}'; removed record; summary text[] := '{}'; lines_changed boolean := false;
  v_name text := btrim(coalesce(p_customer->>'name', '')); v_phone text := btrim(coalesce(p_customer->>'phone', ''));
  v_address text := btrim(coalesce(p_customer->>'address', '')); v_note text := nullif(btrim(coalesce(p_customer->>'note', '')), '');
  t numeric; result jsonb;
  payload bytea := sha256(convert_to(jsonb_build_object('kind', 'edit', 'order', p_order, 'expected', p_expected_status,
    'items', p_items, 'customer', p_customer)::text, 'UTF8'));
begin
  if member is null or actor is null then raise exception 'يتطلب عضوية فعالة'; end if;
  if p_request is null then raise exception 'معرف العملية مطلوب'; end if;
  perform pg_advisory_xact_lock(hashtextextended('marketer-order-action:' || actor::text || ':' || p_request::text, 0));
  select * into previous from naturecare_private.marketer_order_actions where actor_id = actor and request_id = p_request;
  if previous.request_id is not null then
    if previous.fingerprint <> payload then raise exception 'معرف العملية استُخدم لبيانات مختلفة'; end if;
    return previous.result;
  end if;
  if jsonb_typeof(p_customer) is distinct from 'object' or length(v_name) not between 1 and 120 or length(v_phone) not between 7 and 24
    or length(v_address) not between 3 and 1000 or length(coalesce(v_note, '')) > 1000 then
    raise exception 'أكملي اسم الزبون ورقمه وعنوانه'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 100 then
    raise exception 'لإزالة كل المنتجات ألغي الطلب'; end if;
  if (select count(distinct value->>'product_id') from jsonb_array_elements(p_items)) <> jsonb_array_length(p_items) then
    raise exception 'وحّدي كميات المنتج المكرر'; end if;
  -- The same commerce locks as sending and the captain's edit, then the order itself.
  perform pg_advisory_xact_lock(61371, 1); perform pg_advisory_xact_lock(61372, 1);
  o := naturecare_private.marketer_open_order(p_order, p_expected_status, member);

  for it in select * from jsonb_to_recordset(p_items) as x(product_id uuid, qty numeric) order by product_id loop
    if it.qty is null or it.qty <> trunc(it.qty) or it.qty not between 1 and 10000 then
      raise exception 'الكمية يجب أن تكون عدداً صحيحاً من 1 إلى 10000'; end if;
    select * into line from public.order_items where order_id = p_order and product_id = it.product_id order by id limit 1;
    if line.id is null then raise exception 'إضافة منتج جديد تكون بطلب جديد؛ عدّلي كميات منتجات هذا الطلب فقط'; end if;
    select * into product from public.products where id = it.product_id;
    if product.max_order_qty is not null and it.qty > product.max_order_qty and it.qty > line.qty then
      raise exception 'الحد الأعلى لكمية % في الطلب %', product.name, product.max_order_qty; end if;
    if line.qty <> it.qty then
      update public.order_items set qty = it.qty::int where id = line.id;
      summary := summary || (coalesce(product.name, 'منتج') || ' ' || line.qty || '←' || it.qty::int);
      lines_changed := true;
    end if;
    kept := kept || line.id;
  end loop;
  for removed in select i.id, p.name, i.qty from public.order_items i left join public.products p on p.id = i.product_id
    where i.order_id = p_order and not (i.id = any(kept)) loop
    delete from public.order_items where id = removed.id;
    summary := summary || ('− ' || coalesce(removed.name, 'منتج') || ' ×' || removed.qty);
    lines_changed := true;
  end loop;

  if row(v_name, v_phone, v_address, v_note) is distinct from row(o.customer_name, o.customer_phone, o.customer_address, o.note) then
    update public.orders set customer_name = v_name, customer_phone = v_phone, customer_address = v_address, note = v_note where id = p_order;
    if v_name is distinct from o.customer_name then summary := summary || ('الاسم: ' || v_name); end if;
    if v_phone is distinct from o.customer_phone then summary := summary || ('الرقم: ' || v_phone); end if;
    if v_address is distinct from o.customer_address then summary := summary || ('العنوان: ' || left(v_address, 120)); end if;
    if v_note is distinct from o.note then summary := summary || ('الملاحظة: ' || coalesce(left(v_note, 120), 'حُذفت')); end if;
  end if;

  if lines_changed then
    perform naturecare_private.sync_order_reservation(p_order);
    t := naturecare_private.retotal_order(p_order);
    update public.price_requests set status = 'rejected', admin_note = 'أُلغي لأن المسوّقة عدّلت بنود الطلب', decided_at = now()
      where order_id = p_order and status = 'pending';
    update naturecare_private.order_edit_requests set status = 'expired', decided_at = now(), decision_note = 'عدّلت المسوّقة بنود الطلب'
      where order_id = p_order and status = 'pending';
  else
    t := o.total;
  end if;

  if cardinality(summary) > 0 then
    insert into public.order_events(order_id, status, note) values (p_order, o.status, 'عدّلت المسوّقة الطلب: ' || array_to_string(summary, '، '));
    if o.captain_id is not null then
      perform public.notify('captain', o.captain_id, 'order_revision', 'warning', 'عدّلت المسوّقة طلباً مسنداً إليك',
        'الطلب #' || o.order_no || ': ' || left(array_to_string(summary, '، '), 600), p_order);
    end if;
  end if;
  select jsonb_build_object('order_id', x.id, 'status', x.status, 'changed', cardinality(summary) > 0, 'summary', to_jsonb(summary),
    'items_total', x.items_total, 'delivery_fee', x.delivery_fee, 'total', x.total) into result from public.orders x where x.id = p_order;
  insert into naturecare_private.marketer_order_actions(actor_id, request_id, order_id, kind, fingerprint, result) values (actor, p_request, p_order, 'edit', payload, result);
  return result;
end $$;

-- 4) Cancel with a reason (3 to 300 characters).
create function public.marketer_cancel_order(p_request uuid, p_order uuid, p_expected_status text, p_reason text)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare member uuid := naturecare_private.member_id(); actor uuid := public.current_business_auth_id();
  previous naturecare_private.marketer_order_actions; o public.orders; reason text := btrim(coalesce(p_reason, '')); result jsonb;
  payload bytea := sha256(convert_to(jsonb_build_object('kind', 'cancel', 'order', p_order, 'expected', p_expected_status,
    'reason', p_reason)::text, 'UTF8'));
begin
  if member is null or actor is null then raise exception 'يتطلب عضوية فعالة'; end if;
  if p_request is null then raise exception 'معرف العملية مطلوب'; end if;
  perform pg_advisory_xact_lock(hashtextextended('marketer-order-action:' || actor::text || ':' || p_request::text, 0));
  select * into previous from naturecare_private.marketer_order_actions where actor_id = actor and request_id = p_request;
  if previous.request_id is not null then
    if previous.fingerprint <> payload then raise exception 'معرف العملية استُخدم لبيانات مختلفة'; end if;
    return previous.result;
  end if;
  if length(reason) not between 3 and 300 then raise exception 'اكتبي سبب الإلغاء (من 3 إلى 300 حرف)'; end if;
  perform pg_advisory_xact_lock(61371, 1); perform pg_advisory_xact_lock(61372, 1);
  o := naturecare_private.marketer_open_order(p_order, p_expected_status, member);
  perform set_config('naturecare.cancel_actor', 'marketer:' || o.id::text, true);
  update public.orders set status = 'cancelled' where id = p_order;
  perform set_config('naturecare.cancel_actor', '', true);
  update public.price_requests set status = 'rejected', admin_note = 'أُلغي مع إلغاء الطلب', decided_at = now()
    where order_id = p_order and status = 'pending';
  update naturecare_private.order_edit_requests set status = 'expired', decided_at = now(), decision_note = 'ألغت المسوّقة الطلب'
    where order_id = p_order and status = 'pending';
  insert into public.order_events(order_id, status, note) values (p_order, 'cancelled', 'ألغت المسوّقة الطلب — ' || reason);
  if o.captain_id is not null then
    perform public.notify('captain', o.captain_id, 'order_cancelled', 'warning', 'ألغت المسوّقة طلباً مسنداً إليك',
      'الطلب #' || o.order_no || ' أُلغي قبل بدء التوصيل. السبب: ' || left(reason, 300), p_order);
  end if;
  select jsonb_build_object('order_id', x.id, 'status', x.status, 'cancelled_by', x.cancelled_by, 'reason', reason)
    into result from public.orders x where x.id = p_order;
  insert into naturecare_private.marketer_order_actions(actor_id, request_id, order_id, kind, fingerprint, result) values (actor, p_request, p_order, 'cancel', payload, result);
  return result;
end $$;

-- 5) The marketer's timeline names her own edits and cancellations.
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
        when e.status = 'cancelled' and who = 'admin' then 'admin_cancel'
        when e.status = 'cancelled' and who = 'marketer' then 'marketer_cancel' else 'status' end)
    order by e.created_at, e.id)
    from (select x.*, row_number() over (order by x.created_at, x.id) n from public.order_events x where x.order_id = p_order) e), '[]'::jsonb);
end $$;

revoke all on function naturecare_private.order_status_word(text), naturecare_private.marketer_open_order(uuid, text, uuid) from public, anon, authenticated;
revoke all on function public.marketer_edit_order(uuid, uuid, text, jsonb, jsonb), public.marketer_cancel_order(uuid, uuid, text, text) from public, anon;
grant execute on function public.marketer_edit_order(uuid, uuid, text, jsonb, jsonb), public.marketer_cancel_order(uuid, uuid, text, text) to authenticated;

notify pgrst, 'reload schema';
commit;
