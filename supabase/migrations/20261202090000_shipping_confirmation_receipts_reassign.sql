-- Shipping orders, part 5: the officer's real journey (docs/cod-shipping-orders.ar.md, docs/design/captain-shipping-ui.ar.md).
--
-- 1. A shipping order is never shipped at once. It is assigned to the officer, who first contacts the customer
--    (no answer / closed / note) and confirms the details and the amount; only then it is "ready to hand over".
-- 2. Handing the parcel to the company needs the waybill and a PHOTO of the shipping notice (private storage, same
--    intent -> upload -> confirm contract as the peer proofs). The marketer of the order can read it and share it.
-- 3. A new stage "arrived" (the parcel reached the company's destination).
-- 4. The officer's inventory at each company (pieces of his not-yet-delivered shipments, by product and company).
-- 5. Reassigning a parcel that the customer did not collect (and the company did not return) to a NEW confirmed order
--    with the same products, instead of paying for a return.
begin;

-- ───────────── stages and contact ─────────────
alter table public.orders drop constraint orders_shipping_stage_check;
alter table public.orders add constraint orders_shipping_stage_check check (shipping_stage in ('awaiting_confirmation','awaiting_handoff',
  'handed_to_carrier','in_transit','arrived','delivery_failed','delivered_by_carrier','return_started','return_received','reassigned'));
alter table public.orders
  add column shipping_contact text check (shipping_contact in ('no_answer','closed','other')),
  add column shipping_confirmed_at timestamptz,
  add column shipping_confirmed_total numeric(12,2),
  add column reassigned_from uuid references public.orders(id),
  add column reassigned_to uuid references public.orders(id),
  add column receipt_update_pending boolean not null default false;
-- Orders placed before the confirmation step were never confirmed with the customer.
update public.orders set shipping_stage = 'awaiting_confirmation' where fulfillment_type = 'shipping' and shipping_stage = 'awaiting_handoff';

create or replace function naturecare_private.trg_order_fulfillment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a public.delivery_areas;
begin
  if new.area_id is null then return new; end if;
  select * into a from public.delivery_areas where id = new.area_id;
  if a.id is not null and a.fulfillment_mode = 'shipping' then
    new.fulfillment_type := 'shipping';
    new.shipping_company_id := a.shipping_company_id;
    new.shipping_stage := 'awaiting_confirmation';
    new.officer_fee := a.officer_fee;
  end if;
  return new;
end $$;

create or replace function naturecare_private.trg_shipping_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.fulfillment_type <> 'shipping' then
    if new.fulfillment_type is distinct from old.fulfillment_type then raise exception 'نوع تنفيذ الطلب محفوظ'; end if;
    return new;
  end if;
  if row(new.fulfillment_type, new.shipping_company_id) is distinct from row(old.fulfillment_type, old.shipping_company_id) then
    raise exception 'نوع تنفيذ الطلب وشركة الشحن محفوظان'; end if;
  if new.status is distinct from old.status then
    if old.status = 'cancelled' and new.status in ('new','assigned') and old.shipping_stage <> 'reassigned' then
      new.shipping_stage := 'awaiting_confirmation'; new.waybill_no := null; new.shipping_handed_at := null;
      new.shipping_contact := null; new.shipping_confirmed_at := null; new.shipping_confirmed_total := null;
      new.return_loss_bearer := null; new.return_loss_amount := null; new.receipt_update_pending := false;
    elsif old.status = 'cancelled' and old.shipping_stage = 'reassigned' then
      raise exception 'الشحنة حُوّلت إلى طلب آخر؛ لا يمكن استرجاع هذا الطلب';
    elsif new.status in ('in_delivery','delivered','returned','no_answer','closed','other')
      and coalesce(current_setting('naturecare.shipping_op', true), '') <> 'on' then
      raise exception 'هذا طلب شحن؛ استخدم مسار الشحن (تأكيد الزبون، تسليم للشركة، رجوع)';
    end if;
  end if;
  return new;
end $$;

-- ───────────── contact and confirmation ─────────────
create function public.shipping_contact(p_order uuid, p_outcome text, p_note text default null, p_info_ok boolean default false, p_amount_ok boolean default false)
returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders := naturecare_private.shipping_order(p_order); n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if p_outcome not in ('no_answer','closed','other','confirmed','reopen','cancel') then raise exception 'نتيجة غير صالحة'; end if;
  if o.status in ('delivered','cancelled','returned') or o.shipping_stage not in ('awaiting_confirmation','awaiting_handoff') then
    raise exception 'لا يمكن تسجيل التواصل بعد تسليم الشحنة للشركة'; end if;
  perform set_config('naturecare.shipping_op', 'on', true);
  if p_outcome = 'cancel' then
    if n is null then raise exception 'اكتب سبب إلغاء الزبون'; end if;
    perform public.cancel_order(p_order, n);
    insert into public.order_events(order_id, status, note) values (p_order, 'cancelled', 'ألغى الزبون الطلب: ' || n);
  elsif p_outcome = 'confirmed' then
    if o.shipping_stage <> 'awaiting_confirmation' then raise exception 'الطلب مؤكّد مسبقاً'; end if;
    if not coalesce(p_info_ok, false) or not coalesce(p_amount_ok, false) then raise exception 'أكّد مع الزبون المعلومات والمبلغ معاً'; end if;
    update public.orders set status = 'assigned', shipping_stage = 'awaiting_handoff', shipping_contact = null, shipping_confirmed_at = now(),
      shipping_confirmed_total = items_total + delivery_fee, captain_note = coalesce(n, captain_note) where id = p_order;
    insert into public.order_events(order_id, status, note) values (p_order, 'assigned', 'أكّد الزبون المعلومات والمبلغ ' || (o.items_total + o.delivery_fee) || coalesce(' — ' || n, ''));
  elsif p_outcome = 'reopen' then
    if o.shipping_stage <> 'awaiting_handoff' then raise exception 'الطلب غير مؤكّد'; end if;
    if n is null then raise exception 'اكتب سبب إعادة التواصل مع الزبون'; end if;
    update public.orders set shipping_stage = 'awaiting_confirmation', shipping_confirmed_at = null, shipping_confirmed_total = null, captain_note = n where id = p_order;
    insert into public.order_events(order_id, status, note) values (p_order, 'assigned', 'أُعيد التواصل مع الزبون: ' || n);
  else
    if o.shipping_stage <> 'awaiting_confirmation' then raise exception 'الطلب مؤكّد مسبقاً؛ أعد فتح التأكيد أولاً'; end if;
    if p_outcome = 'other' and n is null then raise exception 'اكتب الملاحظة'; end if;
    update public.orders set status = p_outcome, shipping_contact = p_outcome, captain_note = n where id = p_order;
    insert into public.order_events(order_id, status, note) values (p_order, p_outcome, n);
  end if;
  perform set_config('naturecare.shipping_op', '', true);
end $$;

-- ───────────── the shipping notice photo ─────────────
create table naturecare_private.shipping_receipts (
  id uuid primary key, order_id uuid not null references public.orders(id), actor_id uuid not null, request_id uuid not null,
  object_name text not null unique, file_name text not null check (length(file_name) between 1 and 120),
  mime_type text not null check (mime_type in ('image/jpeg','image/png')), size_bytes integer not null check (size_bytes between 1 and 10485760),
  kind text not null check (kind in ('handoff','updated')), created_at timestamptz not null default clock_timestamp(), confirmed_at timestamptz,
  unique (actor_id, request_id)
);
create index shipping_receipts_order on naturecare_private.shipping_receipts (order_id, created_at);
alter table naturecare_private.shipping_receipts enable row level security;
revoke all on naturecare_private.shipping_receipts from public, anon, authenticated;

-- The officer of the order and the administration write and read; the marketer of the order only reads.
create function naturecare_private.shipping_receipt_member(p_order uuid, p_write boolean) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.orders o where o.id = p_order and o.fulfillment_type = 'shipping' and (
    public.is_admin() or coalesce(o.captain_id = public.my_captain_id(), false)
    or (not p_write and exists(select 1 from public.marketer_memberships m where m.id = o.membership_id and m.auth_user_id = auth.uid()))))
$$;

create function public.shipping_receipt_intent(p_order uuid, p_request uuid, p_name text, p_mime text, p_size integer, p_kind text default 'handoff') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare actor uuid := public.current_business_auth_id(); r naturecare_private.shipping_receipts; name text := btrim(p_name); rid uuid; o public.orders;
begin
  if actor is null or not naturecare_private.shipping_receipt_member(p_order, true) then raise exception 'إشعار الشحن غير متاح لهذا الحساب'; end if;
  if p_request is null or name is null or length(name) not between 1 and 120 or name ~ '[[:cntrl:]]'
    or p_mime is null or p_mime not in ('image/jpeg','image/png') or p_size is null or p_size not between 1 and 10485760
    or p_kind not in ('handoff','updated') then raise exception 'صوّر الإشعار بصيغة JPEG أو PNG حتى 10MB'; end if;
  perform pg_advisory_xact_lock(hashtextextended('naturecare-shipping-receipt:' || actor || ':' || p_request, 0));
  select * into r from naturecare_private.shipping_receipts where actor_id = actor and request_id = p_request;
  if found then
    if r.order_id <> p_order or r.file_name <> name or r.mime_type <> p_mime or r.size_bytes <> p_size or r.kind <> p_kind then raise exception 'مرجع الصورة مستخدم لملف آخر'; end if;
  else
    select * into o from public.orders where id = p_order for update;
    if (select count(*) from naturecare_private.shipping_receipts where order_id = p_order) >= 10 then raise exception 'بلغ الطلب الحد الأقصى 10 صور'; end if;
    rid := gen_random_uuid();
    insert into naturecare_private.shipping_receipts(id, order_id, actor_id, request_id, object_name, file_name, mime_type, size_bytes, kind)
    values (rid, p_order, actor, p_request, p_order::text || '/' || rid::text, name, p_mime, p_size, p_kind) returning * into r;
  end if;
  return jsonb_build_object('id', r.id, 'bucket', 'shipping-receipts', 'path', r.object_name, 'confirmed', r.confirmed_at is not null);
end $$;

create function public.shipping_receipt_storage_access(p_path text, p_write boolean default false) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from naturecare_private.shipping_receipts r where r.object_name = p_path
    and naturecare_private.shipping_receipt_member(r.order_id, p_write)
    and case when p_write then r.actor_id = public.current_business_auth_id() and r.confirmed_at is null and r.created_at > now() - interval '24 hours'
      else r.confirmed_at is not null or r.actor_id = public.current_business_auth_id() end)
$$;

create function public.shipping_receipt_confirm(p_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r naturecare_private.shipping_receipts; stored boolean;
begin
  select * into r from naturecare_private.shipping_receipts where id = p_id for update;
  if r.id is null or r.actor_id is distinct from public.current_business_auth_id() or not naturecare_private.shipping_receipt_member(r.order_id, true) then
    raise exception 'الصورة غير متاحة لهذا الحساب'; end if;
  if r.confirmed_at is null then
    if to_regclass('storage.objects') is null then raise exception 'خدمة المرفقات غير متاحة في هذه البيئة'; end if;
    execute 'select exists(select 1 from storage.objects where bucket_id=$1 and name=$2 and (metadata->>''size'')::bigint=$3 and metadata->>''mimetype''=$4)'
      into stored using 'shipping-receipts', r.object_name, r.size_bytes, r.mime_type;
    if not stored then raise exception 'لم يكتمل رفع الصورة؛ أعد المحاولة بالصورة نفسها'; end if;
    update naturecare_private.shipping_receipts set confirmed_at = clock_timestamp() where id = p_id returning * into r;
    if r.kind = 'updated' then update public.orders set receipt_update_pending = false where id = r.order_id; end if;
  end if;
  return jsonb_build_object('id', r.id, 'kind', r.kind, 'bucket', 'shipping-receipts', 'path', r.object_name, 'created_at', r.confirmed_at);
end $$;

create function public.shipping_receipt_list(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not naturecare_private.shipping_receipt_member(p_order, false) then raise exception 'إشعار الشحن غير متاح لهذا الحساب'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'bucket', 'shipping-receipts', 'path', r.object_name,
    'mime_type', r.mime_type, 'created_at', r.confirmed_at) order by r.confirmed_at, r.id)
    from naturecare_private.shipping_receipts r where r.order_id = p_order and r.confirmed_at is not null), '[]'::jsonb);
end $$;

do $$begin
  if to_regclass('storage.buckets') is not null and to_regclass('storage.objects') is not null then
    execute $q$insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
      values('shipping-receipts','shipping-receipts',false,10485760,array['image/jpeg','image/png'])
      on conflict(id) do update set public=false,file_size_limit=excluded.file_size_limit,allowed_mime_types=excluded.allowed_mime_types$q$;
    execute $q$create policy nc_shipping_receipt_read on storage.objects for select to authenticated
      using(bucket_id='shipping-receipts' and public.shipping_receipt_storage_access(name,false))$q$;
    execute $q$create policy nc_shipping_receipt_insert on storage.objects for insert to authenticated
      with check(bucket_id='shipping-receipts' and public.shipping_receipt_storage_access(name,true))$q$;
    execute $q$create policy nc_shipping_receipt_read_guard on storage.objects as restrictive for select to authenticated
      using(bucket_id<>'shipping-receipts' or public.shipping_receipt_storage_access(name,false))$q$;
    execute $q$create policy nc_shipping_receipt_insert_guard on storage.objects as restrictive for insert to authenticated
      with check(bucket_id<>'shipping-receipts' or public.shipping_receipt_storage_access(name,true))$q$;
    execute $q$create policy nc_shipping_receipt_update_guard on storage.objects as restrictive for update to authenticated
      using(bucket_id<>'shipping-receipts') with check(bucket_id<>'shipping-receipts')$q$;
    execute $q$create policy nc_shipping_receipt_delete_guard on storage.objects as restrictive for delete to authenticated
      using(bucket_id<>'shipping-receipts')$q$;
    execute $q$create policy nc_shipping_receipt_anon_guard on storage.objects as restrictive for all to anon
      using(bucket_id<>'shipping-receipts') with check(bucket_id<>'shipping-receipts')$q$;
  end if;
end $$;

-- ───────────── the steps: hand-over now needs the photo; a new "arrived" stage ─────────────
drop function public.shipping_handoff(uuid, text, text);
create function public.shipping_handoff(p_order uuid, p_waybill text, p_receipt uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders := naturecare_private.shipping_order(p_order); w text := btrim(coalesce(p_waybill, '')); c text;
begin
  if o.shipping_stage <> 'awaiting_handoff' or o.status not in ('assigned','no_answer','closed','other') then
    raise exception 'أكّد الطلب مع الزبون أولاً، ثم سلّمه للشركة'; end if;
  if o.captain_id is null then raise exception 'أسند الطلب لمسؤول شحن أولًا'; end if;
  if o.shipping_confirmed_total is distinct from o.items_total + o.delivery_fee then
    raise exception 'تغيّر المبلغ بعد التأكيد؛ أكّد المبلغ مع الزبون مجدداً'; end if;
  if length(w) not between 3 and 60 then raise exception 'اكتب رقم البوليصة (3 إلى 60 خانة)'; end if;
  if not exists(select 1 from naturecare_private.shipping_receipts r where r.id = p_receipt and r.order_id = p_order and r.kind = 'handoff' and r.confirmed_at is not null) then
    raise exception 'صوّر إشعار الشحن وارفعه قبل تأكيد التسليم للشركة'; end if;
  if exists(select 1 from public.orders where shipping_company_id = o.shipping_company_id and lower(btrim(waybill_no)) = lower(w) and id <> o.id) then
    raise exception 'رقم البوليصة مستخدم لطلب آخر عند هذه الشركة'; end if;
  select name into c from public.shipping_companies where id = o.shipping_company_id;
  perform set_config('naturecare.shipping_op', 'on', true);
  update public.orders set status = 'in_delivery', shipping_stage = 'handed_to_carrier', waybill_no = w, shipping_handed_at = now(),
    captain_note = coalesce(nullif(btrim(p_note), ''), captain_note) where id = p_order;
  perform set_config('naturecare.shipping_op', '', true);
  insert into public.order_events(order_id, status, note) values (p_order, 'in_delivery', 'سُلّم لشركة الشحن ' || c || ' — بوليصة ' || w);
end $$;

create or replace function public.shipping_progress(p_order uuid, p_stage text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders := naturecare_private.shipping_order(p_order); n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if p_stage not in ('in_transit','arrived','delivery_failed') then raise exception 'مرحلة غير صالحة'; end if;
  if o.status <> 'in_delivery' or o.shipping_stage not in ('handed_to_carrier','in_transit','arrived','delivery_failed') then
    raise exception 'الطلب ليس عند شركة الشحن'; end if;
  if p_stage = 'delivery_failed' and n is null then raise exception 'اكتب سبب فشل المحاولة'; end if;
  update public.orders set shipping_stage = p_stage, captain_note = coalesce(n, captain_note) where id = p_order;
  insert into public.order_events(order_id, status, note)
  values (p_order, 'in_delivery', case p_stage when 'in_transit' then 'الشحنة في الطريق' when 'arrived' then 'وصلت الشحنة إلى فرع الشركة في وجهة الزبون'
    else 'محاولة تسليم فاشلة: ' || n end || case when p_stage <> 'delivery_failed' and n is not null then ' — ' || n else '' end);
end $$;

create or replace function public.shipping_deliver(p_order uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders := naturecare_private.shipping_order(p_order); n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if o.status <> 'in_delivery' or o.shipping_stage not in ('handed_to_carrier','in_transit','arrived','delivery_failed') then
    raise exception 'الطلب ليس عند شركة الشحن'; end if;
  perform set_config('naturecare.shipping_op', 'on', true);
  update public.orders set status = 'delivered', delivered_at = now(), owed_amount = 0, cod_amount = items_total + delivery_fee,
    cod_state = 'due_from_carrier', shipping_stage = 'delivered_by_carrier', captain_note = coalesce(n, captain_note) where id = p_order;
  perform set_config('naturecare.shipping_op', '', true);
  insert into public.order_events(order_id, status, note) values (p_order, 'delivered', coalesce(n, 'استلمها الزبون ودفع لشركة الشحن'));
end $$;

create or replace function public.shipping_start_return(p_order uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders := naturecare_private.shipping_order(p_order); n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if o.status <> 'in_delivery' or o.shipping_stage not in ('handed_to_carrier','in_transit','arrived','delivery_failed') then
    raise exception 'لا يمكن بدء الرجوع في حالة الطلب الحالية'; end if;
  update public.orders set shipping_stage = 'return_started', captain_note = coalesce(n, captain_note) where id = p_order;
  insert into public.order_events(order_id, status, note) values (p_order, 'in_delivery', 'بدأ رجوع الشحنة' || coalesce(' — ' || n, ''));
end $$;

create or replace function public.shipping_receive_return(p_order uuid, p_bearer text, p_loss numeric default 0, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders := naturecare_private.shipping_order(p_order); n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if o.status <> 'in_delivery' or o.shipping_stage not in ('handed_to_carrier','in_transit','arrived','delivery_failed','return_started') then
    raise exception 'لا يمكن استلام مرتجع في حالة الطلب الحالية'; end if;
  if p_bearer is null or p_bearer not in ('naturecare','captain') then raise exception 'اختر من يتحمل الخسارة: الشركة أو الكابتن'; end if;
  if p_loss is null or p_loss < 0 or p_loss <> round(p_loss, 2) then raise exception 'مبلغ الخسارة غير صالح'; end if;
  perform public.cancel_order(p_order, coalesce(n, 'رجعت الشحنة من شركة الشحن'));
  update public.orders set shipping_stage = 'return_received', return_loss_bearer = p_bearer, return_loss_amount = p_loss where id = p_order;
  insert into public.order_events(order_id, status, note)
  values (p_order, 'cancelled', 'استُلم المرتجع. الخسارة ' || p_loss || ' على ' || case p_bearer when 'captain' then 'الكابتن' else 'الشركة' end);
end $$;

-- ───────────── the officer's inventory at the shipping companies ─────────────
-- Pieces of his shipments that are with a company and not delivered yet (not returned either): per company and product,
-- per product across companies, and the orders behind them. The administration sees every officer's.
create function public.captain_shipping_stock(p_company uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); adm boolean := public.is_admin();
begin
  if me is null and not adm then raise exception 'غير مسموح'; end if;
  return (with held as (
      select o.id order_id, o.order_no, o.customer_name, o.shipping_company_id company_id, o.shipping_stage stage, o.waybill_no, o.shipping_handed_at,
        i.product_id, p.name product_name, i.qty
      from public.orders o join public.order_items i on i.order_id = o.id join public.products p on p.id = i.product_id
      where o.fulfillment_type = 'shipping' and o.shipping_stage in ('handed_to_carrier','in_transit','arrived','delivery_failed','return_started')
        and o.status = 'in_delivery' and (adm or o.captain_id = me) and (p_company is null or o.shipping_company_id = p_company)),
    by_company_product as (select company_id, product_id, product_name, sum(qty)::int qty, count(distinct order_id)::int orders from held group by 1, 2, 3),
    by_company as (select company_id, sum(qty)::int pieces, count(distinct order_id)::int orders from held group by 1)
    select jsonb_build_object(
      'companies', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'pieces', bc.pieces, 'orders', bc.orders,
          'products', (select jsonb_agg(jsonb_build_object('product_id', x.product_id, 'name', x.product_name, 'qty', x.qty, 'orders', x.orders) order by x.product_name)
            from by_company_product x where x.company_id = c.id)) order by c.name)
        from by_company bc join public.shipping_companies c on c.id = bc.company_id), '[]'::jsonb),
      'by_product', coalesce((select jsonb_agg(jsonb_build_object('product_id', y.product_id, 'name', y.product_name, 'qty', y.qty, 'orders', y.orders,
          'companies', (select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'qty', z.qty) order by c.name)
            from by_company_product z join public.shipping_companies c on c.id = z.company_id where z.product_id = y.product_id)) order by y.product_name)
        from (select product_id, product_name, sum(qty)::int qty, count(distinct order_id)::int orders from held group by 1, 2) y), '[]'::jsonb),
      'orders', coalesce((select jsonb_agg(jsonb_build_object('order_id', h.order_id, 'order_no', h.order_no, 'customer_name', h.customer_name, 'company_id', h.company_id,
          'stage', h.stage, 'waybill_no', h.waybill_no, 'days', greatest(0, floor(extract(epoch from now() - h.shipping_handed_at) / 86400))::int,
          'items', h.items) order by h.shipping_handed_at)
        from (select order_id, order_no, customer_name, company_id, stage, waybill_no, shipping_handed_at,
            jsonb_agg(jsonb_build_object('product_id', product_id, 'name', product_name, 'qty', qty) order by product_name) items
          from held group by 1, 2, 3, 4, 5, 6, 7 limit 300) h), '[]'::jsonb)));
end $$;

-- ───────────── reassigning a parcel nobody collected to a new confirmed order ─────────────
create table naturecare_private.shipping_reassignments (
  id uuid primary key default gen_random_uuid(), source_id uuid not null references public.orders(id), target_id uuid not null unique references public.orders(id),
  company_id uuid not null references public.shipping_companies(id), actor_id uuid, saved_amount numeric(12,2) not null, note text,
  created_at timestamptz not null default now()
);
alter table naturecare_private.shipping_reassignments enable row level security;
revoke all on naturecare_private.shipping_reassignments from public, anon, authenticated;

create function naturecare_private.shipping_same_items(a uuid, b uuid) returns boolean
language sql stable set search_path = '' as $$
  select not exists(
    (select product_id, sum(qty) from public.order_items where order_id = a group by 1 except select product_id, sum(qty) from public.order_items where order_id = b group by 1)
    union all
    (select product_id, sum(qty) from public.order_items where order_id = b group by 1 except select product_id, sum(qty) from public.order_items where order_id = a group by 1))
$$;

-- A parcel at the company that nobody has collected, and a NEW order, confirmed with its customer, with the same products,
-- for the same officer and company in the same province. Seen from either side.
create function public.shipping_reassign_candidates(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders := naturecare_private.shipping_order(p_order);
  at_company text[] := array['handed_to_carrier','in_transit','arrived','delivery_failed','return_started'];
begin
  if o.shipping_stage = any(at_company) and o.status = 'in_delivery' then
    return jsonb_build_object('role', 'source', 'rows', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'order_no', t.order_no, 'customer_name', t.customer_name,
        'area', ar.name, 'same_area', t.area_id is not distinct from o.area_id, 'total', t.items_total + t.delivery_fee, 'confirmed_at', t.shipping_confirmed_at)
        order by (t.area_id is not distinct from o.area_id) desc, t.shipping_confirmed_at)
      from public.orders t left join public.delivery_areas ar on ar.id = t.area_id
      where t.id <> o.id and t.fulfillment_type = 'shipping' and t.shipping_stage = 'awaiting_handoff' and t.status = 'assigned'
        and t.captain_id = o.captain_id and t.shipping_company_id = o.shipping_company_id and t.province_id is not distinct from o.province_id
        and naturecare_private.shipping_same_items(o.id, t.id)), '[]'::jsonb));
  elsif o.shipping_stage = 'awaiting_handoff' and o.status = 'assigned' then
    return jsonb_build_object('role', 'target', 'rows', coalesce((select jsonb_agg(jsonb_build_object('id', s.id, 'order_no', s.order_no, 'customer_name', s.customer_name,
        'area', ar.name, 'same_area', s.area_id is not distinct from o.area_id, 'stage', s.shipping_stage, 'waybill_no', s.waybill_no,
        'days', greatest(0, floor(extract(epoch from now() - s.shipping_handed_at) / 86400))::int, 'total', s.items_total + s.delivery_fee)
        order by (s.area_id is not distinct from o.area_id) desc, (s.shipping_stage = 'delivery_failed') desc, s.shipping_handed_at)
      from public.orders s left join public.delivery_areas ar on ar.id = s.area_id
      where s.id <> o.id and s.fulfillment_type = 'shipping' and s.shipping_stage = any(at_company) and s.status = 'in_delivery'
        and s.captain_id = o.captain_id and s.shipping_company_id = o.shipping_company_id and s.province_id is not distinct from o.province_id
        and naturecare_private.shipping_same_items(o.id, s.id)), '[]'::jsonb));
  end if;
  return jsonb_build_object('role', 'none', 'rows', '[]'::jsonb);
end $$;

-- The old order is cancelled as "reassigned" (no return, no loss); the new order takes over the parcel: same waybill, same stage,
-- and the stock reserved for the first one moves to it. The notice must then be updated at the company and photographed again.
create function public.shipping_reassign(p_source uuid, p_target uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare a public.orders; b public.orders; n text := nullif(btrim(coalesce(p_note, '')), ''); w text; at_company text[] := array['handed_to_carrier','in_transit','arrived','delivery_failed','return_started'];
begin
  if p_source is null or p_target is null or p_source = p_target then raise exception 'اختر طلبين مختلفين'; end if;
  perform 1 from public.orders where id in (p_source, p_target) order by id for update;
  select * into a from public.orders where id = p_source; select * into b from public.orders where id = p_target;
  if a.id is null or b.id is null then raise exception 'الطلب غير موجود'; end if;
  if not (public.is_admin() or (coalesce(a.captain_id = public.my_captain_id(), false) and coalesce(b.captain_id = public.my_captain_id(), false))) then raise exception 'غير مسموح'; end if;
  if a.fulfillment_type <> 'shipping' or b.fulfillment_type <> 'shipping' then raise exception 'الطلبان يجب أن يكونا طلبي شحن'; end if;
  if a.status <> 'in_delivery' or not (a.shipping_stage = any(at_company)) then raise exception 'الشحنة ليست عند الشركة غير مستلمة'; end if;
  if b.status <> 'assigned' or b.shipping_stage <> 'awaiting_handoff' then raise exception 'الطلب الجديد يجب أن يكون مؤكّداً مع الزبون وجاهزاً للتسليم'; end if;
  if b.shipping_confirmed_total is distinct from b.items_total + b.delivery_fee then raise exception 'تغيّر مبلغ الطلب الجديد بعد التأكيد؛ أكّده مجدداً'; end if;
  if a.captain_id is distinct from b.captain_id or a.shipping_company_id is distinct from b.shipping_company_id or a.province_id is distinct from b.province_id then
    raise exception 'الطلبان يجب أن يكونا لمسؤول الشحن نفسه ولشركة الشحن نفسها وفي المحافظة نفسها'; end if;
  if not naturecare_private.shipping_same_items(a.id, b.id) then raise exception 'منتجات الطلبين وكمياتهما يجب أن تتطابق'; end if;
  w := a.waybill_no;
  perform set_config('naturecare.shipping_op', 'on', true);
  perform public.cancel_order(p_source, 'حُوّلت الشحنة إلى الطلب #' || b.order_no || coalesce(' — ' || n, ''));
  update public.orders set shipping_stage = 'reassigned', waybill_no = null, reassigned_to = p_target where id = p_source;
  update public.orders set status = 'in_delivery', shipping_stage = case a.shipping_stage when 'return_started' then 'arrived' else a.shipping_stage end,
    waybill_no = w, shipping_handed_at = a.shipping_handed_at, reassigned_from = p_source, receipt_update_pending = true where id = p_target;
  perform set_config('naturecare.shipping_op', '', true);
  insert into naturecare_private.shipping_reassignments(source_id, target_id, company_id, actor_id, saved_amount, note)
  values (p_source, p_target, a.shipping_company_id, public.current_business_auth_id(), a.items_total + a.delivery_fee, n);
  insert into public.order_events(order_id, status, note) values (p_source, 'cancelled', 'حُوّلت الشحنة (بوليصة ' || w || ') إلى الطلب #' || b.order_no || ' بدل إرجاعها' || coalesce(' — ' || n, ''));
  insert into public.order_events(order_id, status, note) values (p_target, 'in_delivery', 'استلم هذا الطلب الشحنة (بوليصة ' || w || ') من الطلب #' || a.order_no || '؛ حدّث اسم المستلم عند الشركة وصوّر الإشعار المعدّل');
end $$;

create function public.admin_shipping_reassignments() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('count', (select count(*) from naturecare_private.shipping_reassignments),
    'saved_total', coalesce((select sum(saved_amount) from naturecare_private.shipping_reassignments), 0),
    'rows', coalesce((select jsonb_agg(x) from (select r.created_at, r.saved_amount, c.name company, a.order_no source_no, a.customer_name source_customer,
        b.order_no target_no, b.customer_name target_customer from naturecare_private.shipping_reassignments r join public.shipping_companies c on c.id = r.company_id
        join public.orders a on a.id = r.source_id join public.orders b on b.id = r.target_id order by r.created_at desc limit 50) x), '[]'::jsonb));
end $$;

-- ───────────── what the marketer of an order sees ─────────────
create function public.marketer_shipping_notice(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders; c public.shipping_companies;
begin
  select * into o from public.orders where id = p_order and fulfillment_type = 'shipping';
  if o.id is null or not exists(select 1 from public.marketer_memberships m where m.id = o.membership_id and m.auth_user_id = auth.uid()) then raise exception 'غير مسموح'; end if;
  select * into c from public.shipping_companies where id = o.shipping_company_id;
  return jsonb_build_object('order_id', o.id, 'stage', o.shipping_stage, 'company', c.name, 'waybill_no', o.waybill_no,
    'tracking_url', case when c.tracking_url is not null and o.waybill_no is not null then replace(c.tracking_url, '{waybill}', o.waybill_no) end,
    'update_pending', o.receipt_update_pending, 'reassigned_from', o.reassigned_from is not null,
    'receipts', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'bucket', 'shipping-receipts', 'path', r.object_name, 'created_at', r.confirmed_at) order by r.confirmed_at)
      from naturecare_private.shipping_receipts r where r.order_id = o.id and r.confirmed_at is not null), '[]'::jsonb));
end $$;

revoke all on function public.shipping_contact(uuid,text,text,boolean,boolean), public.shipping_receipt_intent(uuid,uuid,text,text,integer,text),
  public.shipping_receipt_storage_access(text,boolean), public.shipping_receipt_confirm(uuid), public.shipping_receipt_list(uuid),
  public.shipping_handoff(uuid,text,uuid,text), public.captain_shipping_stock(uuid), public.shipping_reassign_candidates(uuid),
  public.shipping_reassign(uuid,uuid,text), public.admin_shipping_reassignments(), public.marketer_shipping_notice(uuid) from public, anon;
grant execute on function public.shipping_contact(uuid,text,text,boolean,boolean), public.shipping_receipt_intent(uuid,uuid,text,text,integer,text),
  public.shipping_receipt_storage_access(text,boolean), public.shipping_receipt_confirm(uuid), public.shipping_receipt_list(uuid),
  public.shipping_handoff(uuid,text,uuid,text), public.captain_shipping_stock(uuid), public.shipping_reassign_candidates(uuid),
  public.shipping_reassign(uuid,uuid,text), public.admin_shipping_reassignments(), public.marketer_shipping_notice(uuid) to authenticated;
revoke all on function naturecare_private.shipping_receipt_member(uuid,boolean), naturecare_private.shipping_same_items(uuid,uuid) from public, anon, authenticated;

notify pgrst, 'reload schema';
commit;
