begin;

-- Keep the agent on the same live subscription and administrator rules as the console.
-- This is an exact, small snapshot. Free-text notes, addresses and contact details stay in the source screens.
create function public.admin_ai_order_snapshot(p_ref text, p_supply boolean default false) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  o public.orders;
  captain_warehouse uuid;
  main_warehouse public.warehouses;
  followup jsonb;
  decision jsonb;
  hold_items jsonb;
  reservations jsonb;
begin
  if public.is_admin() is distinct from true then raise exception 'غير مسموح' using errcode = '42501'; end if;

  if p_ref ~ '^[0-9]{1,19}$' then
    if p_ref::numeric > 9223372036854775807 then return null; end if;
    select * into o from public.orders where order_no = p_ref::bigint;
  elsif p_ref ~* '^[a-f0-9]{8}-([a-f0-9]{4}-){3}[a-f0-9]{12}$' then
    select * into o from public.orders where id = p_ref::uuid;
  end if;
  if o.id is null then return null; end if;

  if o.status not in ('delivered', 'cancelled', 'returned') then
    select jsonb_build_object('kind', f.kind, 'due_at', f.due_at, 'deliver_from', f.deliver_from,
      'deliver_to', f.deliver_to, 'confirmed', f.confirmed)
    into followup from naturecare_private.order_followups f
    where f.order_id = o.id and f.captain_id = o.captain_id and f.status = 'open'
    order by (f.kind = 'postpone') desc, f.due_at, f.id limit 1;

    select jsonb_build_object('id', d.id, 'reason', d.reason, 'at', d.created_at)
    into decision from naturecare_private.order_decisions d
    where d.order_id = o.id and d.captain_id = o.captain_id and d.status = 'open'
    order by d.created_at, d.id limit 1;
  end if;

  if p_supply then
    select c.warehouse_id into captain_warehouse from public.captains c where c.id = o.captain_id and c.active;
    select * into main_warehouse from public.warehouses where is_main order by name, id limit 1;
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
    'product_id', h.product_id, 'product', p.name, 'warehouse_id', h.warehouse_id, 'warehouse', w.name,
    'short', h.short, 'incoming', h.incoming, 'eta', h.eta, 'eta_basis', h.eta_basis,
    'source_available', case when main_warehouse.id is not null then greatest(0,
      (select coalesce(sum(s.qty), 0) from public.stock s where s.warehouse_id = main_warehouse.id and s.product_id = h.product_id) -
      (select coalesce(sum(r.qty), 0) from public.stock_reservations r where r.warehouse_id = main_warehouse.id and r.product_id = h.product_id)
    ) end,
    'transferable', coalesce(h.warehouse_id = captain_warehouse and h.warehouse_id <> main_warehouse.id
      and h.incoming = 0 and p.active and p.archived_at is null, false)
  ) order by h.warehouse_id, p.name, p.id), '[]'::jsonb)
  into hold_items from naturecare_private.stock_holds_open h
  join public.products p on p.id = h.product_id
  join public.warehouses w on w.id = h.warehouse_id
  where h.order_id = o.id;

  select jsonb_build_object('lines', count(*), 'units', coalesce(sum(r.qty), 0))
  into reservations from public.stock_reservations r where r.order_id = o.id;

  return jsonb_build_object('id', o.id, 'number', o.order_no::text, 'status', o.status,
    'status_at', coalesce(o.status_at, o.created_at), 'at', statement_timestamp(),
    'assigned', o.captain_id is not null, 'type', o.fulfillment_type, 'shipping_stage', o.shipping_stage,
    'decision', decision, 'followup', followup, 'holds', hold_items, 'reserved', reservations,
    'source', case when main_warehouse.id is not null then jsonb_build_object('id', main_warehouse.id, 'name', main_warehouse.name) end,
    'payment', case when o.fulfillment_type = 'shipping' then
      jsonb_build_object('method', 'carrier', 'status', o.cod_state, 'amount', o.cod_amount, 'currency', 'ل.س')
      when o.order_source = 'personal_wallet' then
      jsonb_build_object('method', 'wallet', 'status', (select p.state from naturecare_private.personal_orders p where p.order_id = o.id))
      else jsonb_build_object('method', o.payment_method, 'status', o.payment_status, 'paid_at', o.paid_at) end);
end $$;

-- Open a precise record in the existing captain decisions screen, including when it sits beyond the first page.
create function public.admin_decision_detail(p_id uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
begin
  if public.is_admin() is distinct from true then raise exception 'غير مسموح' using errcode = '42501'; end if;
  return (select naturecare_private.decision_json(d) || jsonb_build_object('captain', c.name,
    'customer', o.customer_name, 'total', o.total, 'order_status', o.status,
    'can_draft', d.status = 'open' and d.captain_id = o.captain_id and o.status not in ('delivered', 'cancelled', 'returned'))
    from naturecare_private.order_decisions d
    join public.captains c on c.id = d.captain_id
    join public.orders o on o.id = d.order_id
    where d.id = p_id);
end $$;

-- One atomic counter per environment and UTC calendar month. Reserve before making an outbound model call.
-- Only aggregated usage is recorded. Keep the current and previous month.
create table naturecare_private.admin_ai_usage_monthly (
  month date primary key,
  calls integer not null check (calls between 1 and 1000)
);
alter table naturecare_private.admin_ai_usage_monthly enable row level security;
revoke all on naturecare_private.admin_ai_usage_monthly from public, anon, authenticated;

create function public.admin_ai_reserve_model_call() returns boolean
language plpgsql volatile security definer set search_path = '' as $$
declare month_start date := date_trunc('month', now() at time zone 'UTC')::date;
begin
  if public.is_admin() is distinct from true then raise exception 'غير مسموح' using errcode = '42501'; end if;
  delete from naturecare_private.admin_ai_usage_monthly where month < month_start - interval '1 month';
  insert into naturecare_private.admin_ai_usage_monthly as usage (month, calls) values (month_start, 1)
  on conflict (month) do update set calls = usage.calls + 1 where usage.calls < 1000;
  return found;
end $$;

revoke all on function public.admin_ai_order_snapshot(text,boolean), public.admin_decision_detail(uuid),
  public.admin_ai_reserve_model_call() from public, anon;
grant execute on function public.admin_ai_order_snapshot(text,boolean), public.admin_decision_detail(uuid),
  public.admin_ai_reserve_model_call() to authenticated;
notify pgrst, 'reload schema';
commit;
