-- Shipping orders, part 2: per-area fees, the officer's wage, company settlements (the cash that arrives), write-offs,
-- return-loss follow-up, and the read models of the console's Shipping section. Design: docs/cod-shipping-orders.ar.md
--
-- * Each area carries the customer's shipping fee (delivery_fee, as before) and the officer's wage per delivered shipping
--   order (officer_fee, saved on the order when it is created). The officer is paid by the company, not from the cash
--   he holds, so shipping orders no longer count as wages inside the captain's own statements.
-- * A settlement is one transfer from a company: it lists the orders it pays, each with the fee the company deducted,
--   and moves those orders to 'settled' (which is what credits the marketers' profit).
begin;

alter table public.delivery_areas add column officer_fee numeric(12,2) not null default 0 check (officer_fee between 0 and 9999999999.99);
alter table public.orders
  add column officer_fee numeric(12,2) check (officer_fee is null or officer_fee >= 0),
  add column officer_fee_paid_at timestamptz,
  add column return_reimbursed_at timestamptz;

create or replace function naturecare_private.trg_order_fulfillment() returns trigger
language plpgsql security definer set search_path = '' as $$
declare a public.delivery_areas;
begin
  if new.area_id is null then return new; end if;
  select * into a from public.delivery_areas where id = new.area_id;
  if a.id is not null and a.fulfillment_mode = 'shipping' then
    new.fulfillment_type := 'shipping';
    new.shipping_company_id := a.shipping_company_id;
    new.shipping_stage := 'awaiting_handoff';
    new.officer_fee := a.officer_fee;
  end if;
  return new;
end $$;

-- Shipping orders are not wages inside the captain's own statements (the company pays the officer; see officer fees).
do $$
declare f text; d text; n text; v text;
begin
  foreach f in array array['public.captain_account_overview(date,date)', 'naturecare_private.captain_account_overview_before_wallet(date,date)']
  loop
    d := pg_get_functiondef(f::regprocedure);
    n := regexp_replace(d, 'sum\(o\.delivery_fee\)', 'sum(case when o.fulfillment_type = ''shipping'' then 0 else o.delivery_fee end)', 'g');
    if n = d then raise exception 'no wage sum found in %', f; end if;
    execute n;
  end loop;
  d := pg_get_functiondef('public.captain_issue_statement(date,date,text)'::regprocedure);
  n := replace(d, 'and coalesce(o.delivery_fee, 0) <> 0', 'and coalesce(o.delivery_fee, 0) <> 0 and o.fulfillment_type = ''delivery''');
  if n = d then raise exception 'no wage line found in captain_issue_statement'; end if;
  execute n;
  v := pg_get_viewdef('public.captain_balances'::regclass, true);
  n := replace(v, 'sum(o.delivery_fee)', 'sum(CASE WHEN o.fulfillment_type = ''shipping'' THEN 0 ELSE o.delivery_fee END)');
  if n = v then raise exception 'no wage sum found in captain_balances'; end if;
  execute 'create or replace view public.captain_balances with (security_invoker = true) as ' || n;
end $$;

create table public.carrier_settlements (
  id uuid primary key default gen_random_uuid(),
  settlement_no bigint generated always as identity,
  request_id uuid not null unique,
  company_id uuid not null references public.shipping_companies(id),
  received_on date not null,
  received_amount numeric(14,2) not null check (received_amount >= 0),
  gross_amount numeric(14,2) not null,
  fees_total numeric(14,2) not null,
  expected_net numeric(14,2) not null,
  difference numeric(14,2) not null,
  note text check (note is null or length(note) <= 500),
  created_by text default (auth.jwt() ->> 'email'),
  created_at timestamptz not null default now()
);
create table public.carrier_settlement_items (
  settlement_id uuid not null references public.carrier_settlements(id) on delete cascade,
  order_id uuid not null unique references public.orders(id),
  cod_amount numeric(12,2) not null,
  fee numeric(12,2) not null check (fee >= 0),
  primary key (settlement_id, order_id)
);
create index carrier_settlements_company on public.carrier_settlements (company_id, created_at desc);
do $$declare t text; begin
  foreach t in array array['carrier_settlements','carrier_settlement_items'] loop
    execute format('alter table public.%I enable row level security', t);
    execute format('revoke all on public.%I from public, anon, authenticated', t);
    execute format('grant select on public.%I to authenticated', t);
    execute format('create policy admin_read on public.%I for select to authenticated using ((select public.is_admin()))', t);
    execute format('create policy subscription_required on public.%I as restrictive to authenticated using ((select public.subscription_is_current())) with check ((select public.subscription_is_current()))', t);
    execute format('create policy owner_runtime_required on public.%I as restrictive to authenticated using ((select public.owner_runtime_available())) with check ((select public.owner_runtime_available()))', t);
  end loop;
end $$;

-- Area setup with fees: the customer's shipping fee and the officer's wage per order are set with the type.
drop function public.admin_set_fulfillment(uuid, uuid[], text, uuid, uuid);
create function public.admin_set_fulfillment(p_province uuid, p_areas uuid[], p_mode text, p_company uuid, p_officer uuid,
  p_delivery_fee numeric default null, p_officer_fee numeric default null) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_mode is null or p_mode not in ('delivery','shipping') then raise exception 'نوع التنفيذ غير صالح'; end if;
  if p_province is null and coalesce(cardinality(p_areas), 0) = 0 then raise exception 'اختر محافظة أو مناطق'; end if;
  if p_delivery_fee is not null and (p_delivery_fee < 0 or p_delivery_fee <> round(p_delivery_fee, 2)) then raise exception 'أجرة الشحن غير صالحة'; end if;
  if p_officer_fee is not null and (p_officer_fee < 0 or p_officer_fee <> round(p_officer_fee, 2)) then raise exception 'أجر مسؤول الشحن غير صالح'; end if;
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
    captain_id = case when p_officer is not null then p_officer when a.fulfillment_mode = 'shipping' then null else a.captain_id end,
    delivery_fee = coalesce(p_delivery_fee, a.delivery_fee),
    officer_fee = case when p_mode = 'shipping' then coalesce(p_officer_fee, a.officer_fee) else 0 end
  where (p_areas is not null and a.id = any(p_areas) and (p_province is null or a.province_id = p_province))
     or (p_areas is null and a.province_id = p_province);
  get diagnostics n = row_count;
  if n = 0 then raise exception 'لا توجد مناطق مطابقة'; end if;
  return n;
end $$;

-- One transfer from a company. Each order is paid once; the fee is what the company deducted for it (the shipping
-- rate and the cash-on-delivery commission); left empty it is worked out from the company's saved rates.
create function public.admin_record_carrier_settlement(p_request uuid, p_company uuid, p_received_on date, p_received numeric,
  p_items jsonb, p_note text default null) returns uuid
language plpgsql security definer set search_path = '' as $$
declare s public.carrier_settlements; c public.shipping_companies; it record; o public.orders; fee numeric; sid uuid;
  gross numeric := 0; fees numeric := 0; n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if p_request is null then raise exception 'معرف العملية مطلوب'; end if;
  perform pg_advisory_xact_lock(hashtextextended('carrier-settlement:' || p_request::text, 0));
  select * into s from public.carrier_settlements where request_id = p_request;
  if s.id is not null then
    if s.company_id <> p_company then raise exception 'معرف العملية استُخدم لشركة أخرى'; end if;
    return s.id;
  end if;
  select * into c from public.shipping_companies where id = p_company;
  if c.id is null then raise exception 'شركة الشحن غير موجودة'; end if;
  if p_received is null or p_received < 0 or p_received <> round(p_received, 2) then raise exception 'المبلغ المستلم غير صالح'; end if;
  if p_received_on is null or p_received_on > current_date + 1 then raise exception 'تاريخ الاستلام غير صالح'; end if;
  if jsonb_typeof(p_items) is distinct from 'array' or jsonb_array_length(p_items) not between 1 and 500 then
    raise exception 'اختر من طلب إلى 500 طلب'; end if;
  if (select count(distinct value->>'order_id') from jsonb_array_elements(p_items)) <> jsonb_array_length(p_items) then
    raise exception 'طلب مكرر في الكشف'; end if;
  sid := gen_random_uuid();
  insert into public.carrier_settlements(id, request_id, company_id, received_on, received_amount, gross_amount, fees_total, expected_net, difference, note)
  values (sid, p_request, p_company, p_received_on, p_received, 0, 0, 0, 0, n);
  for it in select (value->>'order_id')::uuid oid, nullif(value->>'fee', '')::numeric f
    from jsonb_array_elements(p_items) order by (value->>'order_id')::uuid loop
    select * into o from public.orders where id = it.oid for update;
    if o.id is null or o.fulfillment_type <> 'shipping' or o.shipping_company_id <> p_company then
      raise exception 'الطلب % ليس طلب شحن لهذه الشركة', coalesce(o.order_no::text, '؟'); end if;
    if o.cod_state <> 'due_from_carrier' then raise exception 'الطلب % ليس مستحقاً على الشركة', o.order_no; end if;
    fee := coalesce(it.f, round(o.cod_amount * c.cod_fee_percent / 100 + c.cod_fee_flat, 2));
    if fee < 0 or fee <> round(fee, 2) or fee > o.cod_amount then raise exception 'رسوم الطلب % غير صالحة', o.order_no; end if;
    insert into public.carrier_settlement_items(settlement_id, order_id, cod_amount, fee) values (sid, o.id, o.cod_amount, fee);
    gross := gross + o.cod_amount; fees := fees + fee;
    update public.orders set cod_state = 'settled' where id = o.id;
  end loop;
  update public.carrier_settlements set gross_amount = gross, fees_total = fees, expected_net = gross - fees,
    difference = p_received - (gross - fees) where id = sid;
  insert into public.order_events(order_id, status, note)
  select i.order_id, 'delivered', 'استُلم مبلغ الطلب من شركة الشحن (كشف رقم ' || (select settlement_no from public.carrier_settlements where id = sid) || ')'
  from public.carrier_settlement_items i where i.settlement_id = sid;
  return sid;
end $$;

create function public.admin_write_off_shipping_order(p_order uuid, p_reason text) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders; r text := nullif(btrim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  if r is null then raise exception 'اكتب سبب الشطب'; end if;
  select * into o from public.orders where id = p_order for update;
  if o.id is null or o.fulfillment_type <> 'shipping' or o.cod_state <> 'due_from_carrier' then
    raise exception 'لا يمكن شطب هذا الطلب'; end if;
  update public.orders set cod_state = 'written_off' where id = p_order;
  insert into public.order_events(order_id, status, note) values (p_order, 'delivered', 'شُطب المبلغ المستحق على شركة الشحن: ' || r);
end $$;

create function public.admin_pay_officer_fees(p_orders uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  update public.orders set officer_fee_paid_at = now()
  where id = any(p_orders) and fulfillment_type = 'shipping' and shipping_stage = 'delivered_by_carrier'
    and coalesce(officer_fee, 0) > 0 and officer_fee_paid_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- The captain pays the return from his own pocket. When the loss falls on the company it reimburses him; the amount
-- is a payable the administrator pays and marks here. When it falls on the captain nothing is owed (information only).
create function public.admin_pay_return_reimbursements(p_orders uuid[]) returns integer
language plpgsql security definer set search_path = '' as $$
declare n integer;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  update public.orders set return_reimbursed_at = now()
  where id = any(p_orders) and fulfillment_type = 'shipping' and return_loss_bearer = 'naturecare'
    and coalesce(return_loss_amount, 0) > 0 and return_reimbursed_at is null;
  get diagnostics n = row_count;
  return n;
end $$;

-- ───────────── read models for the console ─────────────
create function public.admin_shipping_overview() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object(
    'companies', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name, 'active', c.active, 'tracking_url', c.tracking_url,
        'remit_days', c.remit_days, 'cod_fee_percent', c.cod_fee_percent, 'cod_fee_flat', c.cod_fee_flat,
        'return_loss_bearer', c.return_loss_bearer, 'notes', c.notes,
        'areas', (select count(*) from public.delivery_areas a where a.shipping_company_id = c.id),
        'in_flight', (select count(*) from public.orders o where o.shipping_company_id = c.id and o.status = 'in_delivery'),
        'due_count', (select count(*) from public.orders o where o.shipping_company_id = c.id and o.cod_state = 'due_from_carrier'),
        'due_total', coalesce((select sum(o.cod_amount) from public.orders o where o.shipping_company_id = c.id and o.cod_state = 'due_from_carrier'), 0),
        'overdue_count', (select count(*) from public.orders o where o.shipping_company_id = c.id and o.cod_state = 'due_from_carrier'
          and o.delivered_at < now() - make_interval(days => c.remit_days)),
        'oldest_due', (select min(o.delivered_at) from public.orders o where o.shipping_company_id = c.id and o.cod_state = 'due_from_carrier'))
        order by c.active desc, c.name) from public.shipping_companies c), '[]'::jsonb),
    'officer_fees', coalesce((select jsonb_agg(x) from (select o.captain_id, cp.name, count(*) orders, sum(o.officer_fee) total,
        jsonb_agg(o.id) order_ids from public.orders o join public.captains cp on cp.id = o.captain_id
        where o.fulfillment_type = 'shipping' and o.shipping_stage = 'delivered_by_carrier' and coalesce(o.officer_fee, 0) > 0
          and o.officer_fee_paid_at is null group by o.captain_id, cp.name order by cp.name) x), '[]'::jsonb),
    'return_losses', coalesce((select jsonb_agg(x) from (select o.captain_id, cp.name, count(*) orders, sum(o.return_loss_amount) total,
        jsonb_agg(o.id) order_ids from public.orders o join public.captains cp on cp.id = o.captain_id
        where o.fulfillment_type = 'shipping' and o.return_loss_bearer = 'captain' and coalesce(o.return_loss_amount, 0) > 0
          group by o.captain_id, cp.name order by cp.name) x), '[]'::jsonb),
    'reimbursements', coalesce((select jsonb_agg(x) from (select o.captain_id, cp.name, count(*) orders, sum(o.return_loss_amount) total,
        jsonb_agg(o.id) order_ids from public.orders o join public.captains cp on cp.id = o.captain_id
        where o.fulfillment_type = 'shipping' and o.return_loss_bearer = 'naturecare' and coalesce(o.return_loss_amount, 0) > 0
          and o.return_reimbursed_at is null group by o.captain_id, cp.name order by cp.name) x), '[]'::jsonb),
    'stages', coalesce((select jsonb_object_agg(k, v) from (select shipping_stage k, count(*) v from public.orders
        where fulfillment_type = 'shipping' group by shipping_stage) q), '{}'::jsonb));
end $$;

create function public.admin_shipping_coverage() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object(
    'provinces', coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'active', p.active,
      'areas', coalesce((select jsonb_agg(jsonb_build_object('id', a.id, 'name', a.name, 'active', a.active, 'mode', a.fulfillment_mode,
        'company_id', a.shipping_company_id, 'captain_id', a.captain_id, 'captain_name', c.name,
        'delivery_fee', a.delivery_fee, 'officer_fee', a.officer_fee) order by a.name)
        from public.delivery_areas a left join public.captains c on c.id = a.captain_id where a.province_id = p.id), '[]'::jsonb))
      order by p.name) from public.delivery_provinces p), '[]'::jsonb),
    'captains', coalesce((select jsonb_agg(jsonb_build_object('id', c.id, 'name', c.name) order by c.name)
      from public.captains c where c.active and c.warehouse_id is not null), '[]'::jsonb));
end $$;

-- p_filters: company, stage, cod, search (order number, customer, phone, waybill), offset.
create function public.admin_shipping_orders(p_filters jsonb default '{}') returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare f jsonb := coalesce(p_filters, '{}'::jsonb); q text := nullif(btrim(coalesce(f->>'search', '')), '');
  off integer := greatest(coalesce((f->>'offset')::integer, 0), 0); total bigint; rows jsonb;
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  select count(*) into total from public.orders o
   where o.fulfillment_type = 'shipping'
     and (nullif(f->>'company', '') is null or o.shipping_company_id = (f->>'company')::uuid)
     and (nullif(f->>'stage', '') is null or o.shipping_stage = f->>'stage')
     and (nullif(f->>'cod', '') is null or o.cod_state = f->>'cod')
     and (q is null or o.order_no::text = q or o.customer_name ilike '%' || q || '%' or o.customer_phone like '%' || q || '%'
          or lower(o.waybill_no) = lower(q));
  select coalesce(jsonb_agg(x order by x.created_at desc, x.order_no desc), '[]'::jsonb) into rows from (
    select o.id, o.order_no, o.created_at, o.customer_name, o.customer_phone, o.status, o.shipping_stage stage, o.waybill_no,
      o.cod_state, o.cod_amount, o.items_total, o.delivery_fee, o.officer_fee, o.officer_fee_paid_at, o.shipping_handed_at, o.delivered_at,
      o.return_loss_bearer, o.return_loss_amount, o.shipping_company_id company_id, sc.name company_name,
      case when sc.tracking_url is not null and o.waybill_no is not null then replace(sc.tracking_url, '{waybill}', o.waybill_no) end tracking_url,
      cp.name officer_name, pr.name province, ar.name area
    from public.orders o join public.shipping_companies sc on sc.id = o.shipping_company_id
      left join public.captains cp on cp.id = o.captain_id left join public.delivery_provinces pr on pr.id = o.province_id
      left join public.delivery_areas ar on ar.id = o.area_id
    where o.fulfillment_type = 'shipping'
      and (nullif(f->>'company', '') is null or o.shipping_company_id = (f->>'company')::uuid)
      and (nullif(f->>'stage', '') is null or o.shipping_stage = f->>'stage')
      and (nullif(f->>'cod', '') is null or o.cod_state = f->>'cod')
      and (q is null or o.order_no::text = q or o.customer_name ilike '%' || q || '%' or o.customer_phone like '%' || q || '%'
           or lower(o.waybill_no) = lower(q))
    order by o.created_at desc, o.order_no desc limit 50 offset off) x;
  return jsonb_build_object('total', total, 'offset', off, 'rows', rows);
end $$;

create function public.admin_shipping_settlements(p_company uuid default null, p_offset integer default 0) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'غير مسموح'; end if;
  return jsonb_build_object('rows', coalesce((select jsonb_agg(x) from (
    select s.id, s.settlement_no, s.company_id, c.name company_name, s.received_on, s.received_amount, s.gross_amount, s.fees_total,
      s.expected_net, s.difference, s.note, s.created_by, s.created_at,
      (select count(*) from public.carrier_settlement_items i where i.settlement_id = s.id) orders
    from public.carrier_settlements s join public.shipping_companies c on c.id = s.company_id
    where p_company is null or s.company_id = p_company order by s.created_at desc limit 50 offset greatest(coalesce(p_offset, 0), 0)) x), '[]'::jsonb));
end $$;

revoke all on function public.admin_set_fulfillment(uuid,uuid[],text,uuid,uuid,numeric,numeric), public.admin_record_carrier_settlement(uuid,uuid,date,numeric,jsonb,text),
  public.admin_write_off_shipping_order(uuid,text), public.admin_pay_officer_fees(uuid[]), public.admin_pay_return_reimbursements(uuid[]),
  public.admin_shipping_overview(), public.admin_shipping_coverage(), public.admin_shipping_orders(jsonb),
  public.admin_shipping_settlements(uuid,integer) from public, anon;
grant execute on function public.admin_set_fulfillment(uuid,uuid[],text,uuid,uuid,numeric,numeric), public.admin_record_carrier_settlement(uuid,uuid,date,numeric,jsonb,text),
  public.admin_write_off_shipping_order(uuid,text), public.admin_pay_officer_fees(uuid[]), public.admin_pay_return_reimbursements(uuid[]),
  public.admin_shipping_overview(), public.admin_shipping_coverage(), public.admin_shipping_orders(jsonb),
  public.admin_shipping_settlements(uuid,integer) to authenticated;

notify pgrst, 'reload schema';
commit;
