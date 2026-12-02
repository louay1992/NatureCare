-- Shipping orders, part 6: time. A parcel with the company that nobody collected becomes "ready for pickup" after a number of days
-- and "time to get it back" after more days; both are set by the officer for each shipping area in his settings. The state is
-- derived from the hand-over time, never stored, so changing the days changes every open order at once.
begin;

create table naturecare_private.shipping_area_settings (
  captain_id uuid not null references public.captains(id), area_id uuid not null references public.delivery_areas(id),
  pickup_days integer not null check (pickup_days between 1 and 119), return_days integer not null check (return_days between 2 and 120),
  updated_at timestamptz not null default now(), primary key (captain_id, area_id), check (return_days > pickup_days)
);
alter table naturecare_private.shipping_area_settings enable row level security;
revoke all on naturecare_private.shipping_area_settings from public, anon, authenticated;

create function naturecare_private.shipping_days(p_order uuid) returns table(pickup_days integer, return_days integer)
language sql stable set search_path = '' as $$
  select coalesce(s.pickup_days, 7), coalesce(s.return_days, 14)
  from public.orders o left join naturecare_private.shipping_area_settings s on s.captain_id = o.captain_id and s.area_id = o.area_id where o.id = p_order
$$;

-- null while the parcel is not waiting at the company; otherwise the days it has waited and its state: null, 'pickup' or 'return'.
create function naturecare_private.shipping_due(p_order uuid) returns jsonb
language plpgsql stable set search_path = '' as $$
declare o public.orders; d record; days integer; st text;
begin
  select * into o from public.orders where id = p_order;
  if o.id is null or o.fulfillment_type <> 'shipping' or o.status <> 'in_delivery' or o.shipping_handed_at is null
    or o.shipping_stage not in ('handed_to_carrier','in_transit','arrived','delivery_failed','return_started') then return null; end if;
  select * into d from naturecare_private.shipping_days(p_order);
  days := greatest(0, floor(extract(epoch from now() - o.shipping_handed_at) / 86400))::int;
  st := case when o.shipping_stage = 'return_started' or days >= d.return_days then 'return' when days >= d.pickup_days then 'pickup' end;
  return jsonb_build_object('state', st, 'days', days, 'pickup_days', d.pickup_days, 'return_days', d.return_days);
end $$;

create function public.captain_shipping_due() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare me uuid := public.my_captain_id();
begin
  if me is null and not public.is_admin() then raise exception 'غير مسموح'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('order_id', x.id, 'state', x.d->>'state', 'days', (x.d->>'days')::int,
      'pickup_days', (x.d->>'pickup_days')::int, 'return_days', (x.d->>'return_days')::int))
    from (select o.id, naturecare_private.shipping_due(o.id) d from public.orders o
      where o.fulfillment_type = 'shipping' and o.status = 'in_delivery' and (o.captain_id = me or public.is_admin())) x
    where x.d is not null and x.d->>'state' is not null), '[]'::jsonb);
end $$;

-- The officer's days for each of his shipping areas; p_save = {areas:[{area_id,pickup_days,return_days}]} saves them first.
create function public.captain_shipping_settings(p_save jsonb default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare me uuid := public.my_captain_id(); it jsonb; p integer; r integer;
begin
  if me is null then raise exception 'غير مسموح'; end if;
  if p_save is not null then
    if jsonb_typeof(p_save->'areas') is distinct from 'array' then raise exception 'بيانات غير صالحة'; end if;
    for it in select value from jsonb_array_elements(p_save->'areas') loop
      p := (it->>'pickup_days')::int; r := (it->>'return_days')::int;
      if p is null or r is null or p < 1 or r <= p or r > 120 then raise exception 'أيام الاستلام يجب أن تسبق أيام الاسترجاع (من 1 إلى 120)'; end if;
      if not exists(select 1 from public.delivery_areas a where a.id = (it->>'area_id')::uuid and a.captain_id = me and a.fulfillment_mode = 'shipping') then
        raise exception 'منطقة غير تابعة لك'; end if;
      insert into naturecare_private.shipping_area_settings(captain_id, area_id, pickup_days, return_days) values (me, (it->>'area_id')::uuid, p, r)
      on conflict (captain_id, area_id) do update set pickup_days = excluded.pickup_days, return_days = excluded.return_days, updated_at = now();
    end loop;
  end if;
  return jsonb_build_object('defaults', jsonb_build_object('pickup_days', 7, 'return_days', 14),
    'areas', coalesce((select jsonb_agg(jsonb_build_object('area_id', a.id, 'name', a.name, 'province', pr.name,
        'pickup_days', coalesce(s.pickup_days, 7), 'return_days', coalesce(s.return_days, 14), 'is_default', s.area_id is null) order by pr.name, a.name)
      from public.delivery_areas a join public.delivery_provinces pr on pr.id = a.province_id
      left join naturecare_private.shipping_area_settings s on s.captain_id = me and s.area_id = a.id
      where a.captain_id = me and a.fulfillment_mode = 'shipping'), '[]'::jsonb));
end $$;

-- The marketer reads a plain outcome: the order was returned and the customer did not receive it. Loss amounts stay internal.
create or replace function public.shipping_receive_return(p_order uuid, p_bearer text, p_loss numeric default 0, p_note text default null) returns void
language plpgsql security definer set search_path = '' as $$
declare o public.orders := naturecare_private.shipping_order(p_order); n text := nullif(btrim(coalesce(p_note, '')), '');
begin
  if o.status <> 'in_delivery' or o.shipping_stage not in ('handed_to_carrier','in_transit','arrived','delivery_failed','return_started') then
    raise exception 'لا يمكن استلام مرتجع في حالة الطلب الحالية'; end if;
  if p_bearer is null or p_bearer not in ('naturecare','captain') then raise exception 'اختر من يتحمل الخسارة: الشركة أو الكابتن'; end if;
  if p_loss is null or p_loss < 0 or p_loss <> round(p_loss, 2) then raise exception 'مبلغ الخسارة غير صالح'; end if;
  perform public.cancel_order(p_order, coalesce(n, 'تم إرجاع الطلب: الزبون لم يستلم الشحنة'));
  update public.orders set shipping_stage = 'return_received', return_loss_bearer = p_bearer, return_loss_amount = p_loss where id = p_order;
  insert into public.order_events(order_id, status, note) values (p_order, 'cancelled', 'تم إرجاع الطلب: الزبون لم يستلم الشحنة');
end $$;

create or replace function public.marketer_shipping_notice(p_order uuid) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare o public.orders; c public.shipping_companies;
begin
  select * into o from public.orders where id = p_order and fulfillment_type = 'shipping';
  if o.id is null or not exists(select 1 from public.marketer_memberships m where m.id = o.membership_id and m.auth_user_id = auth.uid()) then raise exception 'غير مسموح'; end if;
  select * into c from public.shipping_companies where id = o.shipping_company_id;
  return jsonb_build_object('order_id', o.id, 'stage', o.shipping_stage, 'company', c.name, 'waybill_no', o.waybill_no,
    'tracking_url', case when c.tracking_url is not null and o.waybill_no is not null then replace(c.tracking_url, '{waybill}', o.waybill_no) end,
    'update_pending', o.receipt_update_pending, 'reassigned_from', o.reassigned_from is not null,
    'returned_unclaimed', o.shipping_stage = 'return_received',
    'receipts', coalesce((select jsonb_agg(jsonb_build_object('id', r.id, 'kind', r.kind, 'bucket', 'shipping-receipts', 'path', r.object_name, 'created_at', r.confirmed_at) order by r.confirmed_at)
      from naturecare_private.shipping_receipts r where r.order_id = o.id and r.confirmed_at is not null), '[]'::jsonb));
end $$;

-- The console list shows the same due state.
do $$
declare d text; n text;
begin
  d := pg_get_functiondef('public.admin_shipping_orders(jsonb)'::regprocedure);
  n := replace(d, 'o.return_loss_bearer, o.return_loss_amount,', 'o.return_loss_bearer, o.return_loss_amount, naturecare_private.shipping_due(o.id) due,');
  if n = d then raise exception 'admin_shipping_orders shape changed'; end if;
  execute n;
end $$;


-- Every shipping order of the marketer in one call, so her list can mark them without asking order by order.
create function public.marketer_shipping_orders() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('order_id', o.id, 'stage', o.shipping_stage, 'company', c.name, 'waybill_no', o.waybill_no,
      'has_notice', exists(select 1 from naturecare_private.shipping_receipts r where r.order_id = o.id and r.confirmed_at is not null),
      'update_pending', o.receipt_update_pending, 'returned_unclaimed', o.shipping_stage = 'return_received', 'reassigned', o.shipping_stage = 'reassigned')
    order by o.created_at desc), '[]'::jsonb)
  from (select * from public.orders where fulfillment_type = 'shipping' and membership_id in
      (select m.id from public.marketer_memberships m where m.auth_user_id = auth.uid()) order by created_at desc limit 300) o
  join public.shipping_companies c on c.id = o.shipping_company_id
$$;
revoke all on function public.marketer_shipping_orders() from public, anon;
grant execute on function public.marketer_shipping_orders() to authenticated;

revoke all on function naturecare_private.shipping_days(uuid), naturecare_private.shipping_due(uuid) from public, anon, authenticated;
revoke all on function public.captain_shipping_due(), public.captain_shipping_settings(jsonb) from public, anon;
grant execute on function public.captain_shipping_due(), public.captain_shipping_settings(jsonb) to authenticated;

notify pgrst, 'reload schema';
commit;
