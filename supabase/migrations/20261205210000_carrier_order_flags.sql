-- Parcels lost or disputed with the shipping company (owner, 5 December 2026).
--
-- * The captain marks one of his shipping orders as lost (the company cannot find the parcel) or disputed (the company
--   and he disagree about it: it says the customer did not pay, the amount, the fee...), with what happened in his own
--   words. A mark is only for a parcel the company still holds or has not paid him yet (states in_flight, returning
--   and due of 20261205150000).
-- * A marked order keeps its place in view under its own state, «ضائع» or «متنازع عليه», and is not counted with the
--   ordinary unpaid parcels or the parcels on their way: captain_carrier_overview adds a «flagged» count per company
--   and in total, and captain_carrier_orders a filter for them. The amount shown is what the company would collect for
--   it, as before the mark.
-- * A mark moves no money: what he owes NatureCare, his balances and his ledger are untouched.
-- * It ends when he clears it (with a note), when the company pays the order (the payment closes it), or when the
--   parcel moves on (delivered, sent back, returned, cancelled). Ended marks are kept with how they ended.
begin;
set local lock_timeout = '5s';

create table public.captain_carrier_flags (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null references public.orders(id) on delete cascade,
  captain_id uuid not null references public.captains(id),
  kind text not null check (kind in ('lost', 'disputed')),
  note text not null check (length(note) between 1 and 300),
  -- The order's state when it was marked (in_flight, returning or due).
  base_state text not null,
  flagged_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolution_note text check (resolution_note is null or length(resolution_note) between 1 and 300)
);
create unique index captain_carrier_flags_active on public.captain_carrier_flags (order_id) where resolved_at is null;
create index captain_carrier_flags_captain on public.captain_carrier_flags (captain_id) where resolved_at is null;
alter table public.captain_carrier_flags enable row level security;
revoke all on public.captain_carrier_flags from public, anon, authenticated;
create policy subscription_required on public.captain_carrier_flags as restrictive to authenticated
  using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()));
create policy owner_runtime_required on public.captain_carrier_flags as restrictive to authenticated
  using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()));

-- 1) The state: the earlier one is kept as the base; an active mark shows over in_flight, returning and due -----------
alter function naturecare_private.carrier_order_state(public.orders) rename to carrier_order_base_state;

create function naturecare_private.carrier_order_state(o public.orders) returns text
language sql stable security definer set search_path = '' as $$
  select case when b.s in ('due', 'in_flight', 'returning') and f.kind is not null then f.kind else b.s end
  from (select naturecare_private.carrier_order_base_state(o) s) b
  left join public.captain_carrier_flags f on f.order_id = o.id and f.resolved_at is null
$$;
revoke all on function naturecare_private.carrier_order_state(public.orders) from public, anon, authenticated;

-- What the company would collect for the order in its base state (zero once it is paid or coming back).
create function naturecare_private.carrier_order_stake(o public.orders, p_base text) returns numeric
language sql stable security definer set search_path = '' as $$
  select case when p_base in ('in_flight', 'awaiting') then case when o.payment_method = 'shamcash_prepaid' then 0 else o.total end
    when p_base = 'returning' then 0 else coalesce(o.cod_amount, 0) end
$$;
revoke all on function naturecare_private.carrier_order_stake(public.orders, text) from public, anon, authenticated;

-- One order as the captain's lists show it.
create function naturecare_private.carrier_order_json(o public.orders) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('id', o.id, 'order_no', o.order_no, 'customer_name', o.customer_name, 'customer_phone', o.customer_phone,
    'status', o.status, 'stage', o.shipping_stage, 'state', s.cs, 'waybill_no', o.waybill_no,
    'company_id', o.shipping_company_id, 'company_name', sc.name,
    'tracking_url', case when sc.tracking_url is not null and o.waybill_no is not null then replace(sc.tracking_url, '{waybill}', o.waybill_no) end,
    'province', pr.name, 'area', ar.name, 'total', o.total, 'items_total', o.items_total, 'owed_amount', o.owed_amount,
    'cod_amount', case when s.bs in ('in_flight', 'awaiting', 'returning') then naturecare_private.carrier_order_stake(o, s.bs) else o.cod_amount end,
    'expected_fee', naturecare_private.shipping_expected_fee(o.id), 'payment_method', o.payment_method,
    'handed_at', o.shipping_handed_at, 'delivered_at', o.delivered_at, 'created_at', o.created_at,
    'overdue', s.cs = 'due' and o.delivered_at < now() - make_interval(days => sc.remit_days),
    'payment', (select jsonb_build_object('id', cp.id, 'payment_no', cp.payment_no, 'received_on', cp.received_on, 'fee', i.fee)
      from public.captain_carrier_payment_items i join public.captain_carrier_payments cp on cp.id = i.payment_id where i.order_id = o.id),
    'flag', case when s.cs in ('lost', 'disputed') then (select jsonb_build_object('id', f.id, 'kind', f.kind, 'note', f.note,
        'base_state', s.bs, 'flagged_at', f.flagged_at, 'updated_at', f.updated_at)
      from public.captain_carrier_flags f where f.order_id = o.id and f.resolved_at is null) end)
  from (select naturecare_private.carrier_order_state(o) cs, naturecare_private.carrier_order_base_state(o) bs) s
  join public.shipping_companies sc on sc.id = o.shipping_company_id
  left join public.delivery_provinces pr on pr.id = o.province_id left join public.delivery_areas ar on ar.id = o.area_id
$$;
revoke all on function naturecare_private.carrier_order_json(public.orders) from public, anon, authenticated;

-- 2) Overview and lists ------------------------------------------------------------------------------------------------
create or replace function public.captain_carrier_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id();
begin
  if me is null then raise exception 'غير مسموح'; end if;
  return (with o as (
      select x.*, naturecare_private.carrier_order_state(x) st,
        naturecare_private.carrier_order_stake(x, naturecare_private.carrier_order_base_state(x)) stk from public.orders x
      where x.captain_id = me and x.fulfillment_type = 'shipping'),
    c as (
      select sc.* from public.shipping_companies sc
      where exists(select 1 from o where o.shipping_company_id = sc.id)
         or exists(select 1 from public.delivery_areas a where a.captain_id = me and a.fulfillment_mode = 'shipping' and a.shipping_company_id = sc.id)
         or exists(select 1 from public.captain_carrier_payments p where p.captain_id = me and p.company_id = sc.id)),
    s as (
      select c.id, c.name, c.active, c.tracking_url, c.remit_days,
        (select count(*) from o where o.shipping_company_id = c.id and o.st = 'due') due_count,
        (select coalesce(sum(o.cod_amount), 0) from o where o.shipping_company_id = c.id and o.st = 'due') due_total,
        (select coalesce(sum(naturecare_private.shipping_expected_fee(o.id)), 0) from o where o.shipping_company_id = c.id and o.st = 'due') due_fees,
        (select count(*) from o where o.shipping_company_id = c.id and o.st = 'due' and o.delivered_at < now() - make_interval(days => c.remit_days)) overdue,
        (select min(o.delivered_at) from o where o.shipping_company_id = c.id and o.st = 'due') oldest_due,
        (select count(*) from o where o.shipping_company_id = c.id and o.st = 'in_flight') flight_count,
        (select coalesce(sum(case when o.payment_method = 'shamcash_prepaid' then 0 else o.total end), 0) from o
          where o.shipping_company_id = c.id and o.st = 'in_flight') flight_total,
        (select count(*) from o where o.shipping_company_id = c.id and o.st = 'lost') lost_count,
        (select count(*) from o where o.shipping_company_id = c.id and o.st = 'disputed') disputed_count,
        (select coalesce(sum(o.stk), 0) from o
          where o.shipping_company_id = c.id and o.st in ('lost', 'disputed')) flagged_total,
        (select count(*) from public.captain_carrier_payments p where p.captain_id = me and p.company_id = c.id and p.voided_at is null) paid_count,
        (select count(*) from public.captain_carrier_payment_items i join public.captain_carrier_payments p on p.id = i.payment_id
          where p.captain_id = me and p.company_id = c.id and p.voided_at is null) paid_orders,
        (select coalesce(sum(p.received_amount), 0) from public.captain_carrier_payments p where p.captain_id = me and p.company_id = c.id and p.voided_at is null) paid_total,
        (select max(p.received_on) from public.captain_carrier_payments p where p.captain_id = me and p.company_id = c.id and p.voided_at is null) last_on
      from c)
    select jsonb_build_object('currency', naturecare_private.currency_label(), 'as_of', now(),
      'owed_to_company', naturecare_private.custody_scope_balance(me, 'shipping'),
      'totals', jsonb_build_object(
        'due', jsonb_build_object('count', coalesce(sum(due_count), 0), 'total', coalesce(sum(due_total), 0), 'fees', coalesce(sum(due_fees), 0),
          'net', coalesce(sum(due_total - due_fees), 0), 'overdue', coalesce(sum(overdue), 0)),
        'in_flight', jsonb_build_object('count', coalesce(sum(flight_count), 0), 'total', coalesce(sum(flight_total), 0)),
        'flagged', jsonb_build_object('count', coalesce(sum(lost_count + disputed_count), 0), 'lost', coalesce(sum(lost_count), 0),
          'disputed', coalesce(sum(disputed_count), 0), 'total', coalesce(sum(flagged_total), 0)),
        'received', jsonb_build_object('count', coalesce(sum(paid_orders), 0), 'payments', coalesce(sum(paid_count), 0),
          'total', coalesce(sum(paid_total), 0))),
      'companies', coalesce(jsonb_agg(jsonb_build_object('id', id, 'name', name, 'active', active, 'tracking_url', tracking_url,
          'remit_days', remit_days,
          'due', jsonb_build_object('count', due_count, 'total', due_total, 'fees', due_fees, 'net', due_total - due_fees,
            'overdue', overdue, 'oldest', oldest_due),
          'in_flight', jsonb_build_object('count', flight_count, 'total', flight_total),
          'flagged', jsonb_build_object('count', lost_count + disputed_count, 'lost', lost_count, 'disputed', disputed_count,
            'total', flagged_total),
          'received', jsonb_build_object('count', paid_orders, 'payments', paid_count, 'total', paid_total, 'last_on', last_on))
        order by (due_count > 0 or lost_count + disputed_count > 0) desc, name), '[]'::jsonb))
    from s);
end $$;

-- p_filters: state (due | in_flight | returning | received | flagged | lost | disputed | all), company, search, offset.
-- The search is the one of 20261205150000 (order number, waybill, customer, phone in any of its forms).
create or replace function public.captain_carrier_orders(p_filters jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); f jsonb := coalesce(p_filters, '{}'::jsonb);
  st text := coalesce(nullif(f->>'state', ''), 'all'); co uuid := nullif(f->>'company', '')::uuid;
  q text := lower(btrim(regexp_replace(coalesce(f->>'search', ''), '[؜‎‏‪-‮⁦-⁩﻿]', '', 'g'))); qn text; off integer := greatest(coalesce((f->>'offset')::integer, 0), 0);
  qp text; qd text; total bigint; rows jsonb;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if st not in ('due','in_flight','returning','received','flagged','lost','disputed','all') then raise exception 'حالة غير صالحة'; end if;
  qn := btrim(ltrim(q, '#'));
  qd := regexp_replace(q, '\D', '', 'g');
  if q ~ '^\+?[0-9 ().-]+$' and length(qd) >= 4 then
    qp := case when q like '+%' or qd like '00%' or qd ~ '^963[0-9]{9}$' then public.norm_phone(q) else qd end;
  end if;
  with base as (
    select o.*, naturecare_private.carrier_order_state(o) cs from public.orders o
    where o.captain_id = me and o.fulfillment_type = 'shipping' and (co is null or o.shipping_company_id = co)
      and (q = '' or o.order_no::text = qn or strpos(lower(coalesce(o.waybill_no, '')), q) > 0
        or strpos(lower(coalesce(o.customer_name, '')), q) > 0 or strpos(coalesce(o.customer_phone, ''), q) > 0
        or (qp <> '' and strpos(public.norm_phone(o.customer_phone), qp) > 0)
        or (qp = qd and regexp_replace(translate(coalesce(o.customer_phone, ''), '٠١٢٣٤٥٦٧٨٩۰۱۲۳۴۵۶۷۸۹', '01234567890123456789'),
          '\D', '', 'g') ~ ('^(00)?' || qd)))),
  picked as (select * from base where st = 'all' or cs = st or (st = 'flagged' and cs in ('lost', 'disputed')))
  select (select count(*) from picked),
    coalesce((select jsonb_agg(naturecare_private.carrier_order_json(x) order by coalesce(x.delivered_at, x.shipping_handed_at, x.created_at) desc, x.order_no desc)
      from (select * from public.orders o where o.id in (select p.id from picked p
        order by coalesce(p.delivered_at, p.shipping_handed_at, p.created_at) desc, p.order_no desc limit 30 offset off)) x), '[]'::jsonb)
  into total, rows;
  return jsonb_build_object('total', total, 'offset', off, 'rows', rows);
end $$;

-- 3) Marking and clearing ----------------------------------------------------------------------------------------------
-- Marks one of his parcels lost or disputed. The same mark again (a reply that never arrived) answers with the order; a
-- different kind or note on a marked order changes its mark. Returns the order as his lists show it.
create function public.captain_flag_carrier_order(p_order uuid, p_kind text, p_note text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); o public.orders; n text := nullif(btrim(coalesce(p_note, '')), ''); bs text;
  f public.captain_carrier_flags;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if p_kind is null or p_kind not in ('lost', 'disputed') then raise exception 'نوع العلامة غير صالح'; end if;
  if n is null then raise exception 'اكتب ما حدث مع الطرد'; end if;
  if length(n) > 300 then raise exception 'الملاحظة أطول من 300 حرف'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.id is null or o.captain_id is distinct from me or o.fulfillment_type is distinct from 'shipping' then
    raise exception 'الطلب ليس ضمن طلبات شحنك'; end if;
  bs := naturecare_private.carrier_order_base_state(o);
  if bs not in ('due', 'in_flight', 'returning') then
    raise exception 'الطلب % لا يُعلَّم: العلامة لطرد عند الشركة أو لم تدفعه بعد', o.order_no; end if;
  select * into f from public.captain_carrier_flags where order_id = o.id and resolved_at is null;
  if f.id is null then
    insert into public.captain_carrier_flags(order_id, captain_id, kind, note, base_state) values (o.id, me, p_kind, n, bs);
  elsif f.kind <> p_kind or f.note <> n then
    update public.captain_carrier_flags set kind = p_kind, note = n, updated_at = now() where id = f.id;
  end if;
  return naturecare_private.carrier_order_json(o);
end $$;

-- Clears his mark (the parcel was found, the dispute ended), with what happened; the mark is kept as history.
create function public.captain_clear_carrier_flag(p_order uuid, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); o public.orders; n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if length(n) > 300 then raise exception 'الملاحظة أطول من 300 حرف'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.id is null or o.captain_id is distinct from me or o.fulfillment_type is distinct from 'shipping' then
    raise exception 'الطلب ليس ضمن طلبات شحنك'; end if;
  update public.captain_carrier_flags set resolved_at = now(), resolution_note = coalesce(n, 'أزال الكابتن العلامة')
  where order_id = o.id and resolved_at is null;
  if not found then raise exception 'الطلب غير معلّم'; end if;
  return naturecare_private.carrier_order_json(o);
end $$;

revoke all on function public.captain_flag_carrier_order(uuid, text, text) from public, anon;
grant execute on function public.captain_flag_carrier_order(uuid, text, text) to authenticated;
revoke all on function public.captain_clear_carrier_flag(uuid, text) from public, anon;
grant execute on function public.captain_clear_carrier_flag(uuid, text) to authenticated;

-- A parcel that moves on (delivered, sent back, returned, cancelled) ends its mark.
create function naturecare_private.trg_carrier_flag_moved() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  update public.captain_carrier_flags set resolved_at = now(), resolution_note = 'تغيّرت حالة الطرد'
  where order_id = new.id and resolved_at is null;
  return null;
end $$;
revoke all on function naturecare_private.trg_carrier_flag_moved() from public, anon, authenticated;
create trigger nc_carrier_flag_moved after update of status, shipping_stage on public.orders
  for each row when (old.status is distinct from new.status or old.shipping_stage is distinct from new.shipping_stage)
  execute function naturecare_private.trg_carrier_flag_moved();

-- 4) A payment for an order the company had disputed or lost: accepted, and it ends the mark ------------------------
create or replace function public.captain_record_carrier_payment(p_request uuid, p_company uuid, p_received_on date, p_received numeric,
  p_items jsonb, p_note text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); s public.captain_carrier_payments; it record; o public.orders; fee numeric; pid uuid;
  gross numeric := 0; fees numeric := 0; n text := nullif(btrim(coalesce(p_note, '')), ''); cs text; pno bigint;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if p_request is null then raise exception 'معرف العملية مطلوب'; end if;
  perform pg_advisory_xact_lock(hashtextextended('captain-carrier-payment:' || me::text, 0));
  select * into s from public.captain_carrier_payments where captain_id = me and request_id = p_request;
  if s.id is not null then
    if s.company_id <> p_company then raise exception 'معرف العملية استُخدم لشركة أخرى'; end if;
    return naturecare_private.carrier_payment_json(s.id);
  end if;
  if not exists(select 1 from public.shipping_companies where id = p_company) then raise exception 'شركة الشحن غير موجودة'; end if;
  if p_received is null or p_received < 0 or p_received > 9999999999.99 or p_received <> round(p_received, 2) then
    raise exception 'المبلغ المقبوض غير صالح'; end if;
  if p_received_on is null or p_received_on > current_date + 1 or p_received_on < current_date - 400 then raise exception 'تاريخ القبض غير صالح'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 500 then
    raise exception 'اختر من طلب إلى 500 طلب'; end if;
  if (select count(distinct value->>'order_id') from jsonb_array_elements(p_items)) <> jsonb_array_length(p_items) then
    raise exception 'طلب مكرر في الدفعة'; end if;
  pid := gen_random_uuid();
  insert into public.captain_carrier_payments(id, request_id, captain_id, company_id, received_on, received_amount, note)
  values (pid, p_request, me, p_company, p_received_on, p_received, n);
  for it in select (value->>'order_id')::uuid oid, nullif(value->>'fee', '')::numeric f
    from jsonb_array_elements(p_items) order by (value->>'order_id')::uuid loop
    select * into o from public.orders where id = it.oid for update;
    if o.id is null or o.captain_id is distinct from me or o.fulfillment_type <> 'shipping' or o.shipping_company_id <> p_company then
      raise exception 'الطلب % ليس لهذه الشركة ضمن طلبات شحنك', coalesce(o.order_no::text, '؟'); end if;
    cs := naturecare_private.carrier_order_base_state(o);
    if cs = 'received' then raise exception 'الطلب % مقبوض من قبل', o.order_no; end if;
    if cs <> 'due' then raise exception 'الطلب % لم يُسلَّم للزبون بمبلغ تحصّله الشركة', o.order_no; end if;
    fee := coalesce(it.f, naturecare_private.shipping_expected_fee(o.id), 0);
    if fee < 0 or fee <> round(fee, 2) or fee > o.cod_amount then raise exception 'رسوم الطلب % غير صالحة', o.order_no; end if;
    insert into public.captain_carrier_payment_items(payment_id, order_id, cod_amount, fee) values (pid, o.id, o.cod_amount, fee);
    gross := gross + o.cod_amount; fees := fees + fee;
  end loop;
  update public.captain_carrier_payments set gross_amount = gross, fees_total = fees, expected_net = gross - fees,
    difference = p_received - (gross - fees) where id = pid returning payment_no into pno;
  update public.captain_carrier_flags fl set resolved_at = now(), resolution_note = 'قبضته في الدفعة #' || pno
  where fl.resolved_at is null and fl.order_id in (select i.order_id from public.captain_carrier_payment_items i where i.payment_id = pid);
  return naturecare_private.carrier_payment_json(pid);
end $$;

commit;
