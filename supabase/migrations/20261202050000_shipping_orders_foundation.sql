-- Shipping orders (cash on delivery through shipping companies). Design: docs/cod-shipping-orders.ar.md
--
-- * An area is either 'delivery' (the captain delivers and holds the cash) or 'shipping' (a shipping company delivers and
--   collects the cash). The area's captain of a shipping area is the shipping officer, so the existing assignment,
--   reservation and captain-app paths keep working unchanged.
-- * The type is stamped on the order when it is created and never changes with the area afterwards.
-- * A shipping order moves through its own stages through the functions below; the old order status stays coarse
--   (assigned -> in_delivery -> delivered | cancelled) so installed apps keep working.
-- * The cash is owed by the company, not the captain: owed_amount stays 0 (so custody, balances and statements are
--   untouched) and the expected amount is kept in cod_amount with cod_state.
-- * Marketer and team profit is credited when the company's money arrives (cod_state = 'settled'), not at delivery.
begin;

create table public.shipping_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(btrim(name)) between 1 and 120),
  active boolean not null default true,
  tracking_url text check (tracking_url is null or (tracking_url ~ '^https://[^[:space:]]+$' and position('{waybill}' in tracking_url) > 0)),
  remit_days integer not null default 7 check (remit_days between 0 and 90),
  cod_fee_percent numeric(5,2) not null default 0 check (cod_fee_percent between 0 and 100),
  cod_fee_flat numeric(12,2) not null default 0 check (cod_fee_flat between 0 and 9999999999.99),
  return_loss_bearer text not null default 'naturecare' check (return_loss_bearer in ('naturecare','captain')),
  notes text not null default '' check (length(notes) <= 1000),
  created_at timestamptz not null default now()
);
create unique index shipping_companies_name on public.shipping_companies (lower(btrim(name)));
alter table public.shipping_companies enable row level security;
revoke all on public.shipping_companies from public, anon, authenticated;
grant select on public.shipping_companies to authenticated;
create policy admin_read on public.shipping_companies for select to authenticated using ((select public.is_admin()));
create policy subscription_required on public.shipping_companies as restrictive to authenticated
  using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()));
create policy owner_runtime_required on public.shipping_companies as restrictive to authenticated
  using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()));

alter table public.delivery_areas
  add column fulfillment_mode text not null default 'delivery' check (fulfillment_mode in ('delivery','shipping')),
  add column shipping_company_id uuid references public.shipping_companies(id),
  add constraint delivery_areas_shipping_company check ((fulfillment_mode = 'shipping') = (shipping_company_id is not null));
create index delivery_areas_shipping_company on public.delivery_areas (shipping_company_id) where shipping_company_id is not null;

alter table public.orders
  add column fulfillment_type text not null default 'delivery' check (fulfillment_type in ('delivery','shipping')),
  add column shipping_company_id uuid references public.shipping_companies(id),
  add column waybill_no text check (waybill_no is null or length(btrim(waybill_no)) between 3 and 60),
  add column shipping_stage text check (shipping_stage in ('awaiting_handoff','handed_to_carrier','in_transit','delivery_failed',
    'delivered_by_carrier','return_started','return_received')),
  add column shipping_handed_at timestamptz,
  add column cod_amount numeric(12,2) check (cod_amount is null or cod_amount >= 0),
  add column cod_state text not null default 'not_due' check (cod_state in ('not_due','due_from_carrier','settled','written_off')),
  add column return_loss_bearer text check (return_loss_bearer in ('naturecare','captain')),
  add column return_loss_amount numeric(12,2) check (return_loss_amount is null or return_loss_amount >= 0),
  add constraint orders_shipping_shape check (
    (fulfillment_type = 'shipping' and shipping_company_id is not null and shipping_stage is not null)
    or (fulfillment_type = 'delivery' and shipping_company_id is null and shipping_stage is null and waybill_no is null
        and cod_state = 'not_due'));
create unique index orders_waybill on public.orders (shipping_company_id, lower(btrim(waybill_no))) where waybill_no is not null;
create index orders_shipping_open on public.orders (shipping_company_id, shipping_stage) where fulfillment_type = 'shipping';
create index orders_cod_due on public.orders (shipping_company_id) where cod_state = 'due_from_carrier';

-- ───────────── stamping the type at creation ─────────────
create function naturecare_private.trg_order_fulfillment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a public.delivery_areas;
begin
  if new.area_id is null then return new; end if;
  select * into a from public.delivery_areas where id = new.area_id;
  if a.id is not null and a.fulfillment_mode = 'shipping' then
    new.fulfillment_type := 'shipping';
    new.shipping_company_id := a.shipping_company_id;
    new.shipping_stage := 'awaiting_handoff';
  end if;
  return new;
end $$;
revoke all on function naturecare_private.trg_order_fulfillment() from public, anon, authenticated;
create trigger nc_order_fulfillment before insert on public.orders for each row execute function naturecare_private.trg_order_fulfillment();

-- Status moves of a shipping order go through the shipping functions only; a restored order starts its stages again.
create function naturecare_private.trg_shipping_guard() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if old.fulfillment_type <> 'shipping' then
    if new.fulfillment_type is distinct from old.fulfillment_type then raise exception 'نوع تنفيذ الطلب محفوظ'; end if;
    return new;
  end if;
  if row(new.fulfillment_type, new.shipping_company_id) is distinct from row(old.fulfillment_type, old.shipping_company_id) then
    raise exception 'نوع تنفيذ الطلب وشركة الشحن محفوظان'; end if;
  if new.status is distinct from old.status then
    if old.status = 'cancelled' and new.status in ('new','assigned') then
      new.shipping_stage := 'awaiting_handoff'; new.waybill_no := null; new.shipping_handed_at := null;
      new.return_loss_bearer := null; new.return_loss_amount := null;
    elsif new.status in ('in_delivery','delivered','returned','no_answer','closed','other')
      and coalesce(current_setting('naturecare.shipping_op', true), '') <> 'on' then
      raise exception 'هذا طلب شحن؛ استخدم مسار الشحن (تسليم للشركة، تسليم، رجوع)';
    end if;
  end if;
  return new;
end $$;
revoke all on function naturecare_private.trg_shipping_guard() from public, anon, authenticated;
create trigger nc_shipping_guard before update on public.orders for each row execute function naturecare_private.trg_shipping_guard();

-- ───────────── profit follows the company's money ─────────────
create or replace function naturecare_private.order_earnings() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  if new.order_source <> 'marketer_app' or new.status is not distinct from old.status then return new; end if;
  if new.status = 'delivered' then
    if new.fulfillment_type = 'shipping' then return new; end if;
    for r in select * from naturecare_private.order_shares(new.id) order by user_id, role loop
      perform naturecare_private.ledger_add(r.user_id, r.role, 'order_profit', r.amount, new.id, null,
        'تسليم طلب رقم ' || new.order_no, null, 'deliver:' || new.id || ':' || r.role || ':' || r.user_id);
    end loop;
  elsif new.status = 'returned' and old.status = 'delivered' then
    for r in select e.user_id, e.role, sum(e.amount) amount from naturecare_private.ledger_entries e
      where e.order_id = new.id and e.kind = 'order_profit' group by e.user_id, e.role order by e.user_id, e.role loop
      perform naturecare_private.ledger_add(r.user_id, r.role, 'order_return', -r.amount, new.id, null,
        'مرتجع طلب رقم ' || new.order_no, null, 'return:' || new.id || ':' || r.role || ':' || r.user_id);
    end loop;
  end if;
  return new;
end $$;

create function naturecare_private.shipping_settled_earnings() returns trigger
language plpgsql security definer set search_path = '' as $$
declare r record;
begin
  for r in select * from naturecare_private.order_shares(new.id) order by user_id, role loop
    perform naturecare_private.ledger_add(r.user_id, r.role, 'order_profit', r.amount, new.id, null,
      'استلام مبلغ طلب الشحن رقم ' || new.order_no, null, 'deliver:' || new.id || ':' || r.role || ':' || r.user_id);
  end loop;
  return new;
end $$;
revoke all on function naturecare_private.shipping_settled_earnings() from public, anon, authenticated;
create trigger nc_shipping_settled_earnings after update of cod_state on public.orders
  for each row when (new.order_source = 'marketer_app' and new.fulfillment_type = 'shipping'
    and new.cod_state = 'settled' and old.cod_state is distinct from 'settled') execute function naturecare_private.shipping_settled_earnings();

-- ───────────── administration: companies and area setup ─────────────
create function public.admin_save_shipping_company(p_id uuid, p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare cid uuid := coalesce(p_id, gen_random_uuid()); act boolean := coalesce((p_data->>'active')::boolean, true);
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if coalesce(length(btrim(p_data->>'name')), 0) not between 1 and 120 then raise exception 'اكتب اسم شركة الشحن'; end if;
  if p_id is not null and not act and exists(select 1 from public.delivery_areas where shipping_company_id = p_id) then
    raise exception 'الشركة مرتبطة بمناطق شحن؛ انقل مناطقها أولًا'; end if;
  begin
    insert into public.shipping_companies as s (id, name, active, tracking_url, remit_days, cod_fee_percent, cod_fee_flat, return_loss_bearer, notes)
    values (cid, btrim(p_data->>'name'), act, nullif(btrim(coalesce(p_data->>'tracking_url', '')), ''),
      coalesce((p_data->>'remit_days')::integer, 7), coalesce((p_data->>'cod_fee_percent')::numeric, 0),
      coalesce((p_data->>'cod_fee_flat')::numeric, 0), coalesce(p_data->>'return_loss_bearer', 'naturecare'), coalesce(p_data->>'notes', ''))
    on conflict (id) do update set name = excluded.name, active = excluded.active, tracking_url = excluded.tracking_url,
      remit_days = excluded.remit_days, cod_fee_percent = excluded.cod_fee_percent, cod_fee_flat = excluded.cod_fee_flat,
      return_loss_bearer = excluded.return_loss_bearer, notes = excluded.notes;
  exception when unique_violation then raise exception 'يوجد شركة شحن بهذا الاسم';
            when check_violation then raise exception 'راجع بيانات الشركة: الرابط يبدأ بـ https ويحوي {waybill}، والمدة والعمولة ضمن الحدود';
  end;
  return cid;
end $$;

-- p_areas null = every area of the province. Shipping needs a company and an active officer linked to a warehouse; the
-- officer becomes the captain of those areas. Switching back to delivery frees the areas that had an officer.
create function public.admin_set_fulfillment(p_province uuid, p_areas uuid[], p_mode text, p_company uuid, p_officer uuid) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_mode is null or p_mode not in ('delivery','shipping') then raise exception 'نوع التنفيذ غير صالح'; end if;
  if p_province is null and coalesce(cardinality(p_areas), 0) = 0 then raise exception 'اختر محافظة أو مناطق'; end if;
  perform pg_advisory_xact_lock(61372, 1);
  if p_mode = 'shipping' then
    if not exists(select 1 from public.shipping_companies where id = p_company and active) then raise exception 'اختر شركة شحن فعالة'; end if;
    if p_officer is null then raise exception 'اختر مسؤول الشحن'; end if;
  else
    p_company := null;
  end if;
  if p_officer is not null and not exists(select 1 from public.captains c where c.id = p_officer and c.active and c.warehouse_id is not null) then
    raise exception 'اختر كابتنًا فعالًا مرتبطًا بمستودع'; end if;
  perform 1 from public.delivery_areas a
    where (p_areas is not null and a.id = any(p_areas) and (p_province is null or a.province_id = p_province))
       or (p_areas is null and a.province_id = p_province) order by a.id for update;
  update public.delivery_areas a set fulfillment_mode = p_mode, shipping_company_id = p_company,
    captain_id = case when p_officer is not null then p_officer when a.fulfillment_mode = 'shipping' then null else a.captain_id end
  where (p_areas is not null and a.id = any(p_areas) and (p_province is null or a.province_id = p_province))
     or (p_areas is null and a.province_id = p_province);
  get diagnostics n = row_count;
  if n = 0 then raise exception 'لا توجد مناطق مطابقة'; end if;
  return n;
end $$;

-- ───────────── the officer's path ─────────────
create function naturecare_private.shipping_order(p_order uuid) returns public.orders
language plpgsql security definer set search_path = '' as $$
declare o public.orders;
begin
  select * into o from public.orders where id = p_order for update;
  if o.id is null then raise exception 'الطلب غير موجود'; end if;
  if not (public.is_admin() or coalesce(o.captain_id = public.my_captain_id(), false)) then raise exception 'غير مسموح'; end if;
  if o.fulfillment_type <> 'shipping' then raise exception 'هذا ليس طلب شحن'; end if;
  return o;
end $$;
revoke all on function naturecare_private.shipping_order(uuid) from public, anon, authenticated;

create function public.shipping_handoff(p_order uuid, p_waybill text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders := naturecare_private.shipping_order(p_order); w text := btrim(coalesce(p_waybill, '')); c text;
begin
  if o.shipping_stage <> 'awaiting_handoff' or o.status not in ('assigned','no_answer','closed','other') then
    raise exception 'لا يمكن تسليم هذا الطلب لشركة الشحن في حالته الحالية'; end if;
  if o.captain_id is null then raise exception 'أسند الطلب لمسؤول شحن أولًا'; end if;
  if length(w) not between 3 and 60 then raise exception 'اكتب رقم البوليصة (3 إلى 60 خانة)'; end if;
  if exists(select 1 from public.orders where shipping_company_id = o.shipping_company_id and lower(btrim(waybill_no)) = lower(w) and id <> o.id) then
    raise exception 'رقم البوليصة مستخدم لطلب آخر عند هذه الشركة'; end if;
  select name into c from public.shipping_companies where id = o.shipping_company_id;
  perform set_config('naturecare.shipping_op', 'on', true);
  update public.orders set status = 'in_delivery', shipping_stage = 'handed_to_carrier', waybill_no = w, shipping_handed_at = now(),
    captain_note = coalesce(nullif(btrim(p_note), ''), captain_note) where id = p_order;
  perform set_config('naturecare.shipping_op', '', true);
  insert into public.order_events(order_id, status, note) values (p_order, 'in_delivery', 'سُلّم لشركة الشحن ' || c || ' — بوليصة ' || w);
end $$;

create function public.shipping_progress(p_order uuid, p_stage text, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders := naturecare_private.shipping_order(p_order); n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if p_stage not in ('in_transit','delivery_failed') then raise exception 'مرحلة غير صالحة'; end if;
  if o.status <> 'in_delivery' or o.shipping_stage not in ('handed_to_carrier','in_transit','delivery_failed') then
    raise exception 'الطلب ليس عند شركة الشحن'; end if;
  if p_stage = 'delivery_failed' and n is null then raise exception 'اكتب سبب فشل المحاولة'; end if;
  update public.orders set shipping_stage = p_stage, captain_note = coalesce(n, captain_note) where id = p_order;
  insert into public.order_events(order_id, status, note)
  values (p_order, 'in_delivery', case p_stage when 'in_transit' then 'الشحنة في الطريق' else 'محاولة تسليم فاشلة: ' || n end
    || case when p_stage = 'in_transit' and n is not null then ' — ' || n else '' end);
end $$;

-- The company delivered and collected the cash: the company owes the amount; custody is not touched.
create function public.shipping_deliver(p_order uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders := naturecare_private.shipping_order(p_order); n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if o.status <> 'in_delivery' or o.shipping_stage not in ('handed_to_carrier','in_transit','delivery_failed') then
    raise exception 'الطلب ليس عند شركة الشحن'; end if;
  perform set_config('naturecare.shipping_op', 'on', true);
  update public.orders set status = 'delivered', delivered_at = now(), owed_amount = 0, cod_amount = items_total + delivery_fee,
    cod_state = 'due_from_carrier', shipping_stage = 'delivered_by_carrier', captain_note = coalesce(n, captain_note) where id = p_order;
  perform set_config('naturecare.shipping_op', '', true);
  insert into public.order_events(order_id, status, note) values (p_order, 'delivered', coalesce(n, 'استلمها الزبون ودفع لشركة الشحن'));
end $$;

create function public.shipping_start_return(p_order uuid, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders := naturecare_private.shipping_order(p_order); n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if o.status <> 'in_delivery' or o.shipping_stage not in ('handed_to_carrier','in_transit','delivery_failed') then
    raise exception 'لا يمكن بدء الرجوع في حالة الطلب الحالية'; end if;
  update public.orders set shipping_stage = 'return_started', captain_note = coalesce(n, captain_note) where id = p_order;
  insert into public.order_events(order_id, status, note) values (p_order, 'in_delivery', 'بدأ رجوع الشحنة' || coalesce(' — ' || n, ''));
end $$;

-- The returned parcel reached us: the order is cancelled (the reservation is released, so the stock is free again) and
-- who bears the loss (the company or the captain) is recorded with the amount. Posting it to the captain is the
-- settlement step.
create function public.shipping_receive_return(p_order uuid, p_bearer text, p_loss numeric default 0, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders := naturecare_private.shipping_order(p_order); n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if o.status <> 'in_delivery' or o.shipping_stage not in ('handed_to_carrier','in_transit','delivery_failed','return_started') then
    raise exception 'لا يمكن استلام مرتجع في حالة الطلب الحالية'; end if;
  if p_bearer is null or p_bearer not in ('naturecare','captain') then raise exception 'اختر من يتحمل الخسارة: الشركة أو الكابتن'; end if;
  if p_loss is null or p_loss < 0 or p_loss <> round(p_loss, 2) then raise exception 'مبلغ الخسارة غير صالح'; end if;
  perform public.cancel_order(p_order, coalesce(n, 'رجعت الشحنة من شركة الشحن'));
  update public.orders set shipping_stage = 'return_received', return_loss_bearer = p_bearer, return_loss_amount = p_loss where id = p_order;
  insert into public.order_events(order_id, status, note)
  values (p_order, 'cancelled', 'استُلم المرتجع. الخسارة ' || p_loss || ' على ' || case p_bearer when 'captain' then 'الكابتن' else 'الشركة' end);
end $$;

revoke all on function public.admin_save_shipping_company(uuid,jsonb), public.admin_set_fulfillment(uuid,uuid[],text,uuid,uuid),
  public.shipping_handoff(uuid,text,text), public.shipping_progress(uuid,text,text), public.shipping_deliver(uuid,text),
  public.shipping_start_return(uuid,text), public.shipping_receive_return(uuid,text,numeric,text) from public, anon;
grant execute on function public.admin_save_shipping_company(uuid,jsonb), public.admin_set_fulfillment(uuid,uuid[],text,uuid,uuid),
  public.shipping_handoff(uuid,text,text), public.shipping_progress(uuid,text,text), public.shipping_deliver(uuid,text),
  public.shipping_start_return(uuid,text), public.shipping_receive_return(uuid,text,numeric,text) to authenticated;

notify pgrst, 'reload schema';
commit;
